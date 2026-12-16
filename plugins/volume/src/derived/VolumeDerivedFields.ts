import {getOrCall, IObject3D, IUniform, MaterialExtender, Matrix3, Matrix4, Object3D, Plane, Vector3, Vector4, WebGLRenderer} from 'threepipe'
import type {VolumeData} from '../VolumeData'
import type {VolumeDerivedContext, VolumeMaterial, VolumeMaterialExtension} from '../VolumeMaterial'
import {findShadowLight, lightDirectionInTexture, lightDirectionInWorld, worldDirectionInTexture} from '../lighting'
import {AmbientOcclusionVolume} from './AmbientOcclusionVolume'
import {EmptySpaceMap} from './EmptySpaceMap'
import {GradientField} from './GradientField'
import {LabelColorVolume} from './LabelColorVolume'
import {LightCache} from './LightCache'
import {LightVolume} from './LightVolume'
import {MinMaxBlocks} from './MinMaxBlocks'
import type {VolumeOpacityParams} from './opacityParams'

// a key of uniform values, for the cache of the lighting fields (textures by their uuid, and their version with
// `versions`: a VolumeData makes a new texture when its data changes, and its version also counts filter changes by
// the materials that share it)
function uniformsKey(values: Record<string, any>, versions: boolean) {
    const v = (x: any): string => x === null || x === undefined ? '' :
        typeof x === 'number' || typeof x === 'boolean' || typeof x === 'string' ? String(x) :
            x.isTexture ? x.uuid + (versions ? '@' + x.version : '') :
                typeof x.toArray === 'function' ? x.toArray().join(' ') :
                    Array.isArray(x) ? x.map(v).join(' ') : JSON.stringify(x)
    return Object.keys(values).sort().map(k => k + '=' + v(values[k])).join(';')
}

const _identity = new Matrix3().elements
function isIdentity(m: Matrix3) {
    return m.elements.every((v, i) => v === _identity[i])
}

/**
 * The GPU fields a {@link VolumeMaterial} builds and draws with, kept apart from its settings: per field the empty
 * space map (with the min/max blocks and the gradients cached on the field), per volume object the light (shadow) and
 * ambient occlusion volumes. Built by `VolumeMaterial.updateDerived` ({@link VolumePlugin}, before each frame), bound
 * to the march's uniforms for each draw ({@link bind}).
 *
 * @internal
 */
export class VolumeDerivedFields {
    constructor(readonly m: VolumeMaterial) {}

    // one map per field (a shared material can draw several)
    _emptySpace = new Map<VolumeData, EmptySpaceMap>()
    // the shadow and occlusion volumes of each volume object (they depend on its transform, its clip planes)
    _lightVolumes = new Map<IObject3D, LightVolume>()
    _aoVolumes = new Map<IObject3D, AmbientOcclusionVolume>()
    // the cloud light of each volume object (lightModel 'cloud'), instead of the two above
    _lightCaches = new Map<IObject3D, LightCache>()
    // the shadow light of each volume object (none: no shadow, as for a light at its centre); set by updateDerived
    _shadowLights = new Map<IObject3D, {type: number, index: number} | null>()
    // the field each volume object's lighting fields are built from
    _objectFields = new Map<IObject3D, VolumeData>()
    _lightingVersion = 0
    // the per-field caches are freed when their field is disposed (a field replaced on an object, a new generated volume)
    _fieldDisposeListeners = new Map<VolumeData, () => void>()
    // the colour volume of each label map, from the material's label table
    _labelVolumes = new Map<VolumeData, LabelColorVolume>()
    _hooksWarned = false
    _lightingPending = false
    _labelsPending = false

    _labelVolume(labels: VolumeData) {
        let lcv = this._labelVolumes.get(labels)
        if (!lcv) {
            this._labelVolumes.set(labels, lcv = new LabelColorVolume())
            this._watchField(labels)
        }
        // the table covers the largest id in the data (valueRange can be set narrower)
        const ids = labels.labelIds
        const maxId = ids.length ? ids[ids.length - 1] : 0
        lcv.setParams({source: labels, table: this.m.labels.texture(maxId), tableVersion: this.m.labels.version, smooth: this.m.labelSmoothing})
        return lcv
    }

    _watchField(field: VolumeData) {
        if (this._fieldDisposeListeners.has(field)) return
        const listener = () => {
            field.events.removeEventListener('dispose', listener)
            this._fieldDisposeListeners.delete(field)
            this._emptySpace.get(field)?.dispose()
            this._emptySpace.delete(field)
            this._labelVolumes.get(field)?.dispose()
            this._labelVolumes.delete(field)
            // the light and occlusion volumes built from it
            for (const [object, f] of this._objectFields) if (f === field) this.release(object)
            this.m._fieldDisposed(field)
        }
        field.events.addEventListener('dispose', listener)
        this._fieldDisposeListeners.set(field, listener)
    }

    _usesEmptySpaceMap() {
        return this.m.mode === 'composite' || this.m.mode === 'xray' || this.m.mode === 'iso'
    }

    _usesMinMax() {
        // the maps know the transfer function, not the labels: with labels every sample is read (to do)
        return this.m.emptySpaceSkipping && this.m.mode !== 'average' && !(this.m.labelField && this.m.mode === 'composite')
    }

    _blocks(field: VolumeData) {
        const minMax = MinMaxBlocks.of(field, this.m.skipBlockSize, this.m._cubic() ? 2 : 1)
        let emptySpace = this._emptySpace.get(field)
        if (emptySpace && emptySpace.minMax !== minMax) {
            emptySpace.dispose()
            emptySpace = undefined
        }
        if (!emptySpace) {
            emptySpace = new EmptySpaceMap(minMax)
            this._emptySpace.set(field, emptySpace)
            this._watchField(field)
        }
        return {minMax, emptySpace}
    }

    // what counts as empty for the current settings; the map is invalidated when it changes
    _setEmptySpaceParams(field: VolumeData, emptySpace: EmptySpaceMap) {
        emptySpace.setParams({
            mode: this.m.mode === 'iso' ? 'iso' : 'transfer',
            valueMap: this.m._valueMap(field),
            iso: this.m._isoRaw(field),
            transferTexture: this.m.transferFunction.texture,
            valueScale: this.m.valueScale,
            logExponent: this.m.logExponent,
            margin: this._skipBounds()?.value ?? 0,
            // the path tracer's delta tracking reads the largest optical depth of each block
            majorant: this.m._pathTrace(),
        })
    }

    /**
     * How far the hooks of the material's extensions can change what the stored field shows
     * ({@link VolumeMaterialExtension.skipBounds}): `hooks` false without any; null when skipping must be off (a hook
     * with no bound, or a `volClassify` hook).
     */
    _skipBounds(): {hooks: boolean, value: number, offset: [number, number, number]} | null {
        const exts = (this.m.materialExtensions ?? []).filter(e => ['VOL_CUSTOM_SAMPLE', 'VOL_CUSTOM_WARP', 'VOL_CUSTOM_CLASSIFY']
            .some(n => getOrCall(e.extraDefines?.[n]))) as VolumeMaterialExtension[]
        if (!exts.length) return {hooks: false, value: 0, offset: [0, 0, 0]}
        let value = 0
        const offset: [number, number, number] = [0, 0, 0]
        for (const e of exts) {
            if (getOrCall(e.extraDefines?.VOL_CUSTOM_CLASSIFY)) return null
            const b = e.skipBounds?.()
            if (!b) return null
            value += b.value
            for (let i = 0; i < 3; i++) offset[i] += Math.abs(b.offset[i])
        }
        return {hooks: true, value, offset}
    }

    // the march skips with hooks only when they are bounded (VOL_SKIP_BOUNDED, read with the hooks' defines)
    _syncSkipDefine() {
        const b = this._skipBounds()
        const d = this.m.defines as Record<string, any>
        const want = !!b?.hooks
        if (!!d.VOL_SKIP_BOUNDED === want) return
        if (want) d.VOL_SKIP_BOUNDED = 1
        else delete d.VOL_SKIP_BOUNDED
        this.m.needsUpdate = true
    }

    /**
     * The extensions that replace `volSample` or `volClassify`, for the lighting kernels: none (undefined) when no
     * extension does (or each that does has `lightingKernels: 'base'`), null when one does without
     * {@link VolumeMaterialExtension.lightingKernels} (the shadow and
     * occlusion volumes are then not built: they would not match what is drawn).
     */
    _kernelExtensions(): VolumeMaterialExtension[] | null | undefined {
        // an extension with lightingKernels 'base' leaves the kernels to the stored field
        const exts = (this.m.materialExtensions ?? []).filter(e => (e as VolumeMaterialExtension).lightingKernels !== 'base' &&
            (getOrCall(e.extraDefines?.VOL_CUSTOM_SAMPLE) || getOrCall(e.extraDefines?.VOL_CUSTOM_CLASSIFY))) as VolumeMaterialExtension[]
        if (!exts.length) return undefined
        if (exts.some(e => !e.lightingKernels)) {
            if (!this._hooksWarned) console.warn('VolumeMaterial: an extension replaces volSample or volClassify without lightingKernels: shadows and ambient occlusion are not drawn', this.m.name)
            this._hooksWarned = true
            return null
        }
        return exts
    }

    /**
     * The extensions that replace a hook (`volSample`, `volWarp`, `volClassify`) and whose code works in the kernels
     * (with `lightingKernels`, `'base'` too): the volume as it is drawn, for passes that trace it, such as the air of
     * `VolumeShaftsPlugin`.
     */
    _drawnExtensions(): VolumeMaterialExtension[] {
        return (this.m.materialExtensions ?? []).filter(e => (e as VolumeMaterialExtension).lightingKernels &&
            ['VOL_CUSTOM_SAMPLE', 'VOL_CUSTOM_WARP', 'VOL_CUSTOM_CLASSIFY'].some(n => getOrCall(e.extraDefines?.[n]))) as VolumeMaterialExtension[]
    }

    _opacityParams(field: VolumeData, object?: IObject3D, renderer?: WebGLRenderer): VolumeOpacityParams {
        const classify = this.m._classifyValues(field, object)
        const extensions = this._kernelExtensions() ?? undefined
        const md = this.m.defines
        const defines: Record<string, number | string> = {VOL_TF_WIDTH: md.VOL_TF_WIDTH, VOL_VALUE_SCALE: md.VOL_VALUE_SCALE ?? 0, ...this.m._samplingDefines(field)}
        // the labels, with the mode classify.glsl reads them in (composite only): another mode with no labels does not
        // build the fields again
        if (md.VOL_LABELS) {
            defines.VOL_LABELS = 1
            defines.VOLUME_MODE = md.VOLUME_MODE
        }
        for (const e of extensions ?? []) for (const n of ['VOL_CUSTOM_SAMPLE', 'VOL_CUSTOM_CLASSIFY']) if (getOrCall(e.extraDefines?.[n])) defines[n] = 1
        // the data texture by its uuid and the filter the material reads it with; the transfer function and the
        // extensions' uniforms by their values and versions
        // the label colours by the build count of their volume
        const labels = this.m.resolveLabelField(object)
        const key = [uniformsKey(classify, false), classify.transferMap.version, field.linearFor(this.m.interpolate) ? 'linear' : 'nearest',
            labels ? this._labelVolumes.get(labels)?.version ?? '' : '',
            JSON.stringify(defines),
            ...(extensions ?? []).map(e => MaterialExtender.CacheKeyForExtension(this.m, e) + ':' + (e.updateVersion ?? 0) + ':' +
                uniformsKey(Object.fromEntries(Object.entries(e.extraUniforms ?? {}).map(([n, u]) => [n, (getOrCall(u) as IUniform)?.value])), true)),
        ].join('|')
        return {
            classify, defines, extensions, key,
            clip: object && renderer ? this._textureClipPlanes(object, renderer) : undefined,
            mode: this.m.mode === 'iso' ? 'iso' : 'transfer',
            iso: this.m._isoRaw(field),
            density: this.m.density,
            unitScale: this._unitScale(field),
            // undefined for a square box (most volumes), so their key is unchanged
            shear: object && !isIdentity(this.m._boxShear(object)) ? this.m._boxShear(object).toArray() : undefined,
        }
    }

    /**
     * Length of one texel of the field's texture along each axis, in opacity unit distances.
     */
    _unitScale(field: VolumeData): [number, number, number] {
        const unit = this.m._opacityUnit(field)
        const p = field.physicalSize
        const t = field.textureSize
        return [p[0] / t[0] / unit, p[1] / t[1] / unit, p[2] / t[2] / unit]
    }

    _usesShadows() {
        return this.m.shading !== 'none' && this.m.shadows && !this._usesCloud() && !this.m._pathTrace()
    }

    _usesAO() {
        return this.m.shading !== 'none' && this.m.ambientOcclusion && !this._usesCloud() && !this.m._pathTrace()
    }

    _usesCloud() {
        return this.m._cloudLight()
    }

    /**
     * Builds the cloud light of a volume object: from its shadow light, else from straight above (the sky and the
     * fill are still drawn).
     */
    _updateLightCache(renderer: WebGLRenderer, budget: number, field: VolumeData, context: VolumeDerivedContext): number {
        const object = context.object!
        const found = context.scene ? findShadowLight(context.scene, context.camera) : undefined
        const box = this._boxSize(object)
        const shear = this.m._boxShear(object)
        const up = new Vector3(0, 1, 0)
        let sunWorld = found ? lightDirectionInWorld(found.light, object) : up.clone()
        // a point light at the centre has no direction: lit from above, the light drawn as a standard one
        const hasSun = !!found && sunWorld.lengthSq() > 1e-12
        if (!hasSun) sunWorld = up.clone()
        this._shadowLights.set(object, hasSun ? {type: found!.type, index: found!.index} : null)
        const sideWorld = new Vector3(sunWorld.x, 0.001, sunWorld.z).normalize()
        let lc = this._lightCaches.get(object)
        if (!lc) this._lightCaches.set(object, lc = new LightCache())
        lc.setParams({
            ...this._opacityParams(field, object, renderer),
            lightDirection: worldDirectionInTexture(sunWorld, object, box, shear),
            upDirection: worldDirectionInTexture(up, object, box, shear),
            sideDirection: worldDirectionInTexture(sideWorld, object, box, shear),
            sourceSize: field.textureSize,
            scale: this.m.lightingResolution,
        })
        const v = lc.version
        const spent = budget > 0 ? lc.update(renderer, budget) : 0
        if (lc.version !== v) this._lightingVersion++
        if (!lc.ready) this._lightingPending = true
        return spent
    }

    /**
     * The height along world up in the box of a volume object, 0 at its lowest corner and 1 at its highest, as a
     * function of the texture coordinate: `dot(uvw, xyz) + w`.
     */
    _heightInBox(object: IObject3D, out: Vector4) {
        object.updateWorldMatrix(true, false)
        const box = this._boxSize(object)
        const toWorld = new Matrix3().setFromMatrix4(object.matrixWorld).multiply(this.m._boxShear(object))
        const a = [0, 1, 2].map(i => {
            const e = new Vector3()
            e.setComponent(i, box.getComponent(i))
            return e.applyMatrix3(toWorld).y
        })
        const lo = a.reduce((m, x) => m + Math.min(x, 0), 0)
        const hi = a.reduce((m, x) => m + Math.max(x, 0), 0)
        const range = hi - lo > 1e-12 ? hi - lo : 1
        return out.set(a[0] / range, a[1] / range, a[2] / range, -lo / range)
    }

    /**
     * Picks the shadow light and builds the light and ambient occlusion volumes.
     */
    _updateLighting(renderer: WebGLRenderer, budget: number, field: VolumeData, context: VolumeDerivedContext): number {
        let spent = 0
        this._lightingPending = false
        const object = context.object
        if (object) {
            this._shadowLights.set(object, null)
            // the field its light and occlusion volumes are built from: they go when it is disposed
            this._objectFields.set(object, field)
            this._watchField(field)
        }
        // hooks the kernels cannot follow: no shadow or occlusion volume (drawn without them)
        if (this._kernelExtensions() === null) return spent
        if (this._usesCloud() && object) return spent + this._updateLightCache(renderer, budget - spent, field, context)
        if (this._usesShadows() && context.scene && object) {
            const found = findShadowLight(context.scene, context.camera)
            const dir = found && lightDirectionInTexture(found.light, object, this._boxSize(object), this.m._boxShear(object))
            // a light at the centre of the volume has no direction to sweep along: it is drawn without shadows
            if (found && dir && dir.lengthSq() > 1e-12) {
                this._shadowLights.set(object, {type: found.type, index: found.index})
                let lv = this._lightVolumes.get(object)
                if (!lv) this._lightVolumes.set(object, lv = new LightVolume())
                lv.setParams({
                    ...this._opacityParams(field, object, renderer),
                    lightDirection: dir,
                    sourceSize: field.textureSize,
                    scale: this.m.lightingResolution,
                })
                const v = lv.version
                if (budget - spent > 0) spent += lv.update(renderer, budget - spent)
                if (lv.version !== v) this._lightingVersion++
                if (!lv.ready) this._lightingPending = true
            }
        }
        // per volume object, as the light volume: its opacity depends on the volume too (its clip planes, later its
        // labels and the shear of its box)
        if (this._usesAO() && object) {
            let ao = this._aoVolumes.get(object)
            if (!ao) this._aoVolumes.set(object, ao = new AmbientOcclusionVolume())
            ao.setParams({
                ...this._opacityParams(field, object, renderer),
                sourceSize: field.textureSize,
                dataSize: [field.xLength, field.yLength, field.zLength],
                scale: this.m.lightingResolution,
                radius: this.m.aoRadius,
            })
            const v = ao.version
            if (budget - spent > 0) spent += ao.update(renderer, budget - spent)
            if (ao.version !== v) this._lightingVersion++
            if (!ao.ready) this._lightingPending = true
        }
        return spent
    }

    // the lighting fields of one volume object are still being built (one not updated yet is too)
    _lightingPendingFor(object: IObject3D) {
        if (this._kernelExtensions() === null) return false // not built
        if (this._usesCloud()) return !this._lightCaches.get(object)?.ready
        if (this._usesShadows()) {
            if (!this._shadowLights.has(object)) return true
            if (this._shadowLights.get(object) && !this._lightVolumes.get(object)?.ready) return true
        }
        if (this._usesAO()) {
            // the entry of the last build for the object: a per object entry left from clipping is not the one drawn
            const ao = this._aoVolumes.get(object)
            if (!ao?.ready) return true
        }
        return false
    }

    // local clipping is on for this material: the clip planes cut the volume (three.js applies them per object)
    _clipActive(renderer?: WebGLRenderer) {
        if (!renderer || !this.m.clipping) return false
        // the global planes of the renderer, and the planes of the material with local clipping
        return !!renderer.clippingPlanes?.length || renderer.localClippingEnabled && !!this.m.clippingPlanes?.length
    }

    /**
     * The clip planes of the material in the texture coordinates of the volume (0..1 over the box), so the lighting
     * fields leave out what the march leaves out. Undefined without local clipping.
     */
    _textureClipPlanes(object: IObject3D, renderer: WebGLRenderer): VolumeOpacityParams['clip'] {
        if (!this._clipActive(renderer)) return undefined
        object.updateWorldMatrix(true, false)
        const size = this._boxSize(object)
        // texture coordinate -> world: the box is centred on the object, size `size`, slanted by its shear
        const toWorld = new Matrix4().copy(object.matrixWorld).multiply(new Matrix4().setFromMatrix3(this.m._boxShear(object)))
            .multiply(new Matrix4().makeScale(size.x, size.y, size.z))
            .multiply(new Matrix4().makeTranslation(-0.5, -0.5, -0.5))
        const toTexture = toWorld.clone().invert()
        const planes: number[] = []
        const add = (list: Plane[]) => {
            for (const p of list) {
                const q = p.clone().applyMatrix4(toTexture)
                planes.push(q.normal.x, q.normal.y, q.normal.z, q.constant)
            }
        }
        // as three.js: the global planes each cut on their own, then the material's, all of them with clipIntersection
        const global = renderer.clippingPlanes ?? []
        add(global)
        const local = renderer.localClippingEnabled ? this.m.clippingPlanes ?? [] : []
        add(local)
        return {planes, intersection: this.m.clipIntersection, unionCount: this.m.clipIntersection ? global.length : global.length + local.length}
    }

    _boxSize(object: IObject3D): Vector3 {
        const p = (object as any).geometry?.parameters
        return p && p.width !== undefined ? new Vector3(p.width, p.height, p.depth) : new Vector3(1, 1, 1)
    }

    /**
     * Builds the fields for `field` (drawn on `context.object`), spending at most `budget` texture reads. Returns the
     * reads spent.
     */
    update(renderer: WebGLRenderer, budget: number, field: VolumeData, context: VolumeDerivedContext): number {
        let spent = 0
        this._syncSkipDefine()
        this._labelsPending = false
        const labels = this.m.resolveLabelField(context.object)
        if (labels) {
            const lcv = this._labelVolume(labels)
            const v = lcv.version
            if (budget - spent > 0) spent += lcv.update(renderer, budget - spent)
            // the lighting fields read the label opacity: build them again with the new colour volume
            if (lcv.version !== v) this._lightingVersion++
            if (!lcv.ready) this._labelsPending = true
        }
        spent += this._updateLighting(renderer, budget - spent, field, context)
        if (this._usesMinMax()) {
            const {minMax, emptySpace} = this._blocks(field)
            spent += minMax.update(renderer, budget - spent)
            if (this._usesEmptySpaceMap() && minMax.ready) {
                this._setEmptySpaceParams(field, emptySpace)
                if (budget - spent > 0) spent += emptySpace.update(renderer, budget - spent)
            }
        }
        if (this.m.gradientTexture && budget - spent > 0) spent += GradientField.of(field).update(renderer, budget - spent)
        return spent
    }

    /**
     * The fields the march reads for this draw: those that are ready, for `field` on `object`.
     */
    bind(u: Record<string, IUniform>, object: Object3D, field: VolumeData | undefined) {
        u.uSkipReady.value = 0
        u.uMajorantReady.value = 0
        u.uMinMaxReady.value = 0
        u.uGradientReady.value = 0
        u.uLightReady.value = 0
        u.uAOReady.value = 0
        u.uCloudReady.value = 0
        const lc = this._usesCloud() && this._kernelExtensions() !== null ? this._lightCaches.get(object as IObject3D) : undefined
        if (lc?.texture) {
            u.uCloudCache.value = lc.texture
            u.uCloudSunStep.value.copy(lc.sunStep.step)
            u.uCloudSunUnits.value = lc.sunStep.units
            u.uCloudUpStep.value.copy(lc.upStep)
            this._heightInBox(object as IObject3D, u.uCloudHeight.value)
            const sun = this._shadowLights.get(object as IObject3D)
            u.uCloudLightType.value = sun?.type ?? 0
            u.uCloudLightIndex.value = sun?.index ?? 0
            u.uCloudReady.value = 1
        }
        const lv = this._lightVolumes.get(object as IObject3D)
        const shadowLight = this._shadowLights.get(object as IObject3D)
        if (this._usesShadows() && shadowLight && lv?.texture) {
            u.uLightMap.value = lv.texture
            u.uLightPerm.value.copy(lv.texturePermutation)
            u.uLightOffset.value.copy(lv.textureOffset)
            u.uShadowLightType.value = shadowLight.type
            u.uShadowLightIndex.value = shadowLight.index
            u.uLightReady.value = 1
        }
        // (none built when the kernels cannot follow the material's hooks; an occlusion built before is not drawn)
        const ao = this._kernelExtensions() !== null ? this._aoVolumes.get(object as IObject3D) : undefined
        if (this._usesAO() && ao?.texture) {
            u.uAOMap.value = ao.texture
            // about 1.5 voxels of the occlusion volume
            u.uAOBias.value = 1.5 / Math.max(0.05, this.m.lightingResolution)
            u.uAOReady.value = 1
        }
        if (!field) return
        if (this._usesMinMax()) {
            const {minMax, emptySpace} = this._blocks(field)
            const [gx, gy, gz] = minMax.size
            u.uBlockGrid.value.set(gx, gy, gz)
            u.uBlockSize.value = minMax.blockSize
            // the blocks the hooks can move content across: the skip distance is that much shorter
            const bounds = this._skipBounds()
            const t = field.textureSize
            u.uSkipDilation.value = bounds ? Math.ceil(Math.max(...bounds.offset.map((o, i) => o * t[i])) / minMax.blockSize) : 0
            u.uOpenEnds.value = minMax.openEnds ? 1 : 0
            u.uOpenExtent.value.fromArray(field.textureExtent)
            if (minMax.ready) {
                u.uMinMaxMap.value = minMax.texture
                u.uMinMaxReady.value = 1
            }
            // the settings may have changed since the plugin last built the map (its budget may have run out before
            // this material): check them here, so a stale map is never used
            if (this._usesEmptySpaceMap()) this._setEmptySpaceParams(field, emptySpace)
            if (this._usesEmptySpaceMap() && emptySpace.ready) {
                u.uSkipMap.value = emptySpace.texture
                u.uSkipReady.value = 1
                // the block majorants know the transfer function: not with a volClassify hook
                const majorant = bounds ? emptySpace.majorantTexture : undefined
                u.uMajorantMap.value = majorant ?? null
                u.uMajorantReady.value = majorant ? 1 : 0
            }
        }
        if (this.m.gradientTexture) {
            const g = GradientField.of(field)
            if (g.ready) {
                u.uGradientMap.value = g.texture
                u.uGradientReady.value = 1
            }
        }
    }

    /**
     * Whether a field for `field` (drawn on `object`, else the last one) is still being built.
     */
    isPending(object: Object3D | null | undefined, field: VolumeData): boolean {
        if (this._usesMinMax()) {
            const {minMax, emptySpace} = this._blocks(field)
            if (!minMax.ready) return true
            if (this._usesEmptySpaceMap()) {
                // the current settings first: a map built for others is not ready (the volume may have had no budget
                // this frame, so updateDerived did not set them)
                this._setEmptySpaceParams(field, emptySpace)
                if (!emptySpace.ready) return true
            }
        }
        if (object ? this._lightingPendingFor(object as IObject3D) : this._lightingPending) return true
        if (object) {
            // the colour volume of this object's label map
            const labels = this.m.resolveLabelField(object)
            if (labels && !this._labelVolumes.get(labels)?.ready) return true
        } else if (this._labelsPending) return true
        return this.m.gradientTexture && !GradientField.of(field).ready
    }

    /**
     * Build everything again (the maps cached on the fields are invalidated by the material).
     */
    invalidate() {
        for (const [field, map] of this._emptySpace) {
            map.invalidate()
            field.invalidateDerived()
        }
        for (const v of this._lightVolumes.values()) v.invalidate()
        for (const v of this._aoVolumes.values()) v.invalidate()
        for (const v of this._lightCaches.values()) v.invalidate()
        for (const v of this._labelVolumes.values()) v.invalidate()
    }

    /**
     * The empty space maps are made again (another block size).
     */
    resetBlocks() {
        for (const m of this._emptySpace.values()) m.dispose()
        this._emptySpace.clear()
    }

    /**
     * Frees what was built for a volume object: it no longer uses the material, left the scene, was disposed, or its
     * field was disposed. Built again when it is drawn again.
     */
    release(object: Object3D) {
        this._lightVolumes.get(object as IObject3D)?.dispose()
        this._lightVolumes.delete(object as IObject3D)
        this._aoVolumes.get(object as IObject3D)?.dispose()
        this._aoVolumes.delete(object as IObject3D)
        this._lightCaches.get(object as IObject3D)?.dispose()
        this._lightCaches.delete(object as IObject3D)
        this._shadowLights.delete(object as IObject3D)
        this._objectFields.delete(object as IObject3D)
    }

    /**
     * Increments when a lighting field finished building and the image changes.
     */
    get lightingVersion() {
        return this._lightingVersion
    }

    /**
     * Bytes on the GPU of the fields kept here (the maps cached on a field are counted by the field).
     */
    get gpuBytes(): number {
        let b = 0
        for (const m of this._emptySpace.values()) b += m.gpuBytes
        for (const v of this._lightVolumes.values()) b += v.gpuBytes
        for (const v of this._aoVolumes.values()) b += v.gpuBytes
        for (const v of this._lightCaches.values()) b += v.gpuBytes
        for (const v of this._labelVolumes.values()) b += v.gpuBytes
        return b
    }

    dispose() {
        this.resetBlocks()
        for (const v of this._lightVolumes.values()) v.dispose()
        for (const v of this._aoVolumes.values()) v.dispose()
        for (const v of this._lightCaches.values()) v.dispose()
        this._lightVolumes.clear()
        this._aoVolumes.clear()
        this._lightCaches.clear()
        this._shadowLights.clear()
        for (const v of this._labelVolumes.values()) v.dispose()
        this._labelVolumes.clear()
        this._objectFields.clear()
        for (const [field, listener] of this._fieldDisposeListeners) field.events.removeEventListener('dispose', listener)
        this._fieldDisposeListeners.clear()
    }
}
