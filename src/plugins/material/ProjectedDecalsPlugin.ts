import {Matrix3, Matrix4, Object3D, Raycaster, Texture, Vector2, Vector3, Vector4} from 'three'
import {uiButton, uiDropdown, uiFolderContainer, uiSlider, uiToggle} from 'uiconfig.js'
import {JSUndoManager, onChange} from 'ts-browser-helpers'
import {AViewerPluginSync, ThreeViewer} from '../../viewer'
import {IMaterial, IObject3D, Object3D2, PhysicalMaterial} from '../../core'
import {MaterialExtension} from '../../materials'
import {shaderReplaceString} from '../../utils'
import {PickingPlugin, PickingPluginEventMap} from '../interaction/PickingPlugin'
import type {UndoManagerPlugin} from '../interaction/UndoManagerPlugin'
import type {HotspotLayout, HotspotRect} from '../geometry/helpers/HotspotUV'
import {HotspotUVPlugin} from '../geometry/HotspotUVPlugin'
import {frontSurfaceHit, surfaceMatrix} from '../geometry/helpers/Decals'
import {Object3DWidgetsPlugin} from '../extras/Object3DWidgetsPlugin'
import {DecalProjectorHelper} from '../../three/widgets/DecalProjectorHelper'

/** The settings of a projector, in `object.userData.projectedDecal` */
export interface ProjectedDecalSettings {
    /** Index of the rectangle of the atlas layout. Default 0. */
    rect?: number
    /** Opacity, 0–1. Default 1. */
    opacity?: number
    /** Surfaces turned more than this angle (degrees) from the projector get no decal (with a soft edge). Default 70. */
    maxAngle?: number
    /** Roughness where the decal is (wet paint, a stain), or -1 to keep the surface's. Default -1. */
    roughness?: number
    /**
     * Drawn by {@link ScreenSpaceDecalsPlugin} over the lit image (any opaque surface, not lit) instead of in the
     * materials. Default false.
     */
    screen?: boolean
    /** In screen mode: `'alpha'` paints over the lit color, `'multiply'` darkens it (dirt, stains). Default `'alpha'`. */
    blend?: 'alpha' | 'multiply'
}

/** Projectors drawn per material: 5 vec4 uniforms each */
export const MAX_PROJECTED_DECALS = 16

/**
 * The uniforms of one projector: the rows of the world → box matrix (the box is -0.5..0.5 on each axis), the atlas
 * rectangle as an offset and a scale of the UV, and the settings.
 */
export function packProjectedDecal(matrixWorld: Matrix4, rect: HotspotRect, flipY: boolean, settings: ProjectedDecalSettings, out: {rows: Vector4[], uv: Vector4, params: Vector4}) {
    const inv = new Matrix4().copy(matrixWorld).invert().elements // column major
    for (let r = 0; r < 3; r++) out.rows[r].set(inv[r], inv[4 + r], inv[8 + r], inv[12 + r])
    // uv = offset + (box xy + 0.5) * scale; the rectangle is from the top left of the image
    if (flipY) out.uv.set(rect.x, 1 - rect.y - rect.h, rect.w, rect.h)
    else out.uv.set(rect.x, rect.y + rect.h, rect.w, -rect.h)
    out.params.set(settings.opacity ?? 1, Math.cos((settings.maxAngle ?? 70) * Math.PI / 180), settings.roughness ?? -1, settings.blend === 'multiply' ? 1 : 0)
    return out
}

/**
 * Sets the position, quaternion and scale of `object` to `world` in the space of `parent`. Returns whether that is
 * exact: false when it would need shear, which they cannot hold.
 */
export function decomposeIn(object: Object3D, world: Matrix4, parent: Object3D): boolean {
    const local = new Matrix4(), check = new Matrix4()
    parent.updateWorldMatrix(true, false)
    local.copy(parent.matrixWorld).invert().multiply(world)
    local.decompose(object.position, object.quaternion, object.scale)
    check.compose(object.position, object.quaternion, object.scale)
    // the 3x3 part only, against its own size: the translation is always kept, and a far position must not hide shear
    let size = 0, error = 0
    for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) {
        size = Math.max(size, Math.abs(local.elements[i]))
        error = Math.max(error, Math.abs(local.elements[i] - check.elements[i]))
    }
    return error <= 1e-6 * size
}

/**
 * Sets the position, quaternion and scale of `object` so that its world matrix is `world` under `parent`, and returns
 * the parent it goes in: `parent`, or the nearest of its ancestors where that is exact. Under a parent whose scale is
 * not uniform, a box turned against the parent's axes would need shear in its local matrix, which position,
 * quaternion and scale cannot hold (the box would stretch and turn when its matrix is next updated).
 * The walk stops at `top` (included), where the object must stay to be found (for projectors, the model root: it is
 * what the plugin draws from and what is saved). Without an ancestor where it is exact, the last one tried (the
 * closest it can be there); without a parent, none (the world matrix as is).
 */
export function placeInParent(object: Object3D, world: Matrix4, parent?: Object3D | null, top?: Object3D | null): Object3D | undefined {
    let candidate: Object3D | null | undefined = parent
    let last: Object3D | undefined
    while (candidate) {
        if (decomposeIn(object, world, candidate)) return candidate
        last = candidate
        candidate = candidate === top ? null : candidate.parent
    }
    if (last) return last // decomposed in its space above, the closest it can be
    world.decompose(object.position, object.quaternion, object.scale)
    return undefined
}

/**
 * Projected Decals Plugin
 *
 * Decals projected in the material, no geometry: each projector is a box in the scene (an object with
 * `userData.projectedDecal`, its world matrix is the box, -0.5..0.5 scaled), and every `PhysicalMaterial` inside a box
 * shows a rectangle of the decal atlas, blended into its color (and roughness) before the lighting, so decals are lit
 * like the surface. Moving a projector is free: nothing is rebuilt. Up to {@link MAX_PROJECTED_DECALS} projectors.
 *
 * The projection math (a projector matrix, a facing test against the surface normal, alpha blending into the
 * diffuse color) follows three-projected-material by Marco Fugaro (MIT, https://github.com/marcofugaro/three-projected-material),
 * here with box projectors, an atlas and a material extension, so the meshes keep their own materials.
 *
 * The atlas is a texture with alpha and a layout (as {@link HotspotUVPlugin}): {@link setAtlas}, or
 * {@link useMaterial} with the material of {@link DecalsPlugin}. A material opts out with
 * `userData.projectedDecals = false`. Projectors with `screen: true` are drawn by {@link ScreenSpaceDecalsPlugin} instead.
 * With {@link Object3DWidgetsPlugin}, each projector shows its box (a
 * {@link DecalProjectorHelper}); a click on it selects the projector, to move, turn or scale it.
 *
 * @category Plugins
 */
@uiFolderContainer('Projected Decals')
export class ProjectedDecalsPlugin extends AViewerPluginSync {
    public static readonly PluginType = 'ProjectedDecalsPlugin'

    /** Off: no decals, the materials are compiled again without the decal code */
    @uiToggle('Enabled')
    @onChange(ProjectedDecalsPlugin.prototype.setDirty)
        enabled = true
    toJSON: any = undefined

    /** The decal atlas: a texture with alpha */
    atlas: Texture | null = null
    /** The rectangles of the atlas */
    layout: HotspotLayout = {rects: [{x: 0, y: 0, w: 1, h: 1}]}

    /** New projectors: width in world units (the height follows the rectangle) */
    @uiSlider('Decal size', [0.05, 5], 0.05)
        decalSize = 0.6

    /** New projectors: turn around the surface normal, degrees */
    @uiSlider('Decal rotation', [-180, 180], 1)
        decalRotation = 0

    /** New projectors: the rectangle of the atlas */
    @uiDropdown('Decal', undefined, (that: ProjectedDecalsPlugin) => ({
        children: [() => that.layout.rects.map((r, i) => ({label: r.name ?? String(i), value: i}))],
    }))
        decalRect = 0

    /** While on, a click on a surface adds a projector there (with {@link PickingPlugin}) instead of selecting */
    @uiToggle('Place projectors')
        placing = false

    undoManager?: JSUndoManager

    private _rows = Array.from({length: MAX_PROJECTED_DECALS * 3}, () => new Vector4())
    private _uvs = Array.from({length: MAX_PROJECTED_DECALS}, () => new Vector4())
    private _params = Array.from({length: MAX_PROJECTED_DECALS}, () => new Vector4())
    private _uniforms = {
        projectedDecalRows: {value: this._rows},
        projectedDecalUv: {value: this._uvs},
        projectedDecalParams: {value: this._params},
        projectedDecalCount: {value: 0},
        projectedDecalAtlas: {value: null as Texture | null},
    }
    private _warned = false

    readonly materialExtension: MaterialExtension = {
        parsVertexSnippet: (_, material) => this._active(material) ? 'varying vec3 vProjectedDecalWorld;\n' : '',
        parsFragmentSnippet: (_, material) => this._active(material) ? `
varying vec3 vProjectedDecalWorld;
uniform vec4 projectedDecalRows[${MAX_PROJECTED_DECALS * 3}];
uniform vec4 projectedDecalUv[${MAX_PROJECTED_DECALS}];
uniform vec4 projectedDecalParams[${MAX_PROJECTED_DECALS}];
uniform int projectedDecalCount;
uniform sampler2D projectedDecalAtlas;
` : '',
        shaderExtender: (shader, material) => {
            if (!this._active(material)) return
            // the world position, after skinning, morphs, batching and instancing (as worldpos_vertex)
            shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <project_vertex>', `
{
    vec4 projectedDecalPos = vec4(transformed, 1.0);
    #ifdef USE_BATCHING
    projectedDecalPos = batchingMatrix * projectedDecalPos;
    #endif
    #ifdef USE_INSTANCING
    projectedDecalPos = instanceMatrix * projectedDecalPos;
    #endif
    vProjectedDecalWorld = (modelMatrix * projectedDecalPos).xyz;
}
`, {append: true})
            // into the color and roughness, after the normal maps and before the lighting
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#glMarker beforeAccumulation', `
{
    vec3 projectedDecalNormal = normalize((vec4(normal, 0.0) * viewMatrix).xyz); // world space
    vec4 projectedDecalWorld = vec4(vProjectedDecalWorld, 1.0);
    for (int i = 0; i < ${MAX_PROJECTED_DECALS}; i++) {
        if (i >= projectedDecalCount) break;
        vec4 r2 = projectedDecalRows[i * 3 + 2];
        vec3 p = vec3(dot(projectedDecalRows[i * 3], projectedDecalWorld), dot(projectedDecalRows[i * 3 + 1], projectedDecalWorld), dot(r2, projectedDecalWorld));
        if (any(greaterThan(abs(p), vec3(0.5)))) continue;
        vec4 params = projectedDecalParams[i];
        // facing the projector (its +z, the third row of the inverse matrix), with a soft edge; softer toward the ends of the box
        // the soft edge stays inside the cosines a surface can have, so a narrow maxAngle still reaches full opacity
        float facingStart = min(params.y, 0.999);
        float facing = smoothstep(facingStart, min(facingStart + 0.15, 1.0), dot(projectedDecalNormal, normalize(r2.xyz)));
        float depthFade = 1.0 - smoothstep(0.4, 0.5, abs(p.z));
        vec4 uvRect = projectedDecalUv[i];
        vec4 decal = texture2D(projectedDecalAtlas, uvRect.xy + (p.xy + 0.5) * uvRect.zw);
        float a = decal.a * params.x * facing * depthFade;
        diffuseColor.rgb = mix(diffuseColor.rgb, decal.rgb, a);
        if (params.z >= 0.0) roughnessFactor = mix(roughnessFactor, params.z, a);
    }
}
`, {prepend: true})
        },
        extraUniforms: {},
        computeCacheKey: (material) => this._active(material) ? '1' : '0',
        isCompatible: (material) => !!(material as PhysicalMaterial).isPhysicalMaterial,
    }

    constructor() {
        super()
        Object.assign(this.materialExtension.extraUniforms!, this._uniforms)
    }

    private _active(material?: IMaterial) {
        return !this.isDisabled() && !!this.atlas && material?.userData?.projectedDecals !== false // isDisabled: enabled and disable(key)
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        viewer.assetManager.materials.registerMaterialExtension(this.materialExtension)
        viewer.addEventListener('preRender', this._preRender)
        viewer.forPlugin<UndoManagerPlugin>('UndoManagerPlugin', (um) => {
            this.undoManager = um.undoManager
        }, () => this.undoManager = undefined, this)
        // the boxes of the projectors, as widgets (not saved, a click selects the projector)
        viewer.forPlugin(Object3DWidgetsPlugin, (widgets) => {
            if (!widgets.helpers.includes(DecalProjectorHelper)) widgets.helpers.push(DecalProjectorHelper)
            // the projectors already in the scene (saved ones, or added before either plugin) get their box now
            viewer.scene.modelRoot.traverse((o: IObject3D) => {
                if (o.userData.projectedDecal) widgets.refreshObject(o)
            })
        }, (widgets) => {
            const i = widgets.helpers.indexOf(DecalProjectorHelper)
            if (i >= 0) widgets.helpers.splice(i, 1)
        }, this)
        viewer.forPlugin(PickingPlugin, (picking) => {
            picking.addEventListener('hitObject', this._onHit)
        }, (picking) => {
            picking.removeEventListener('hitObject', this._onHit)
        }, this)
    }

    onRemove(viewer: ThreeViewer) {
        viewer.assetManager.materials.unregisterMaterialExtension(this.materialExtension)
        viewer.removeEventListener('preRender', this._preRender)
        super.onRemove(viewer)
    }

    /** The decal atlas: a texture with alpha, and its rectangles */
    setAtlas(atlas: Texture | null, layout?: HotspotLayout) {
        this.atlas = atlas
        if (layout) this.layout = JSON.parse(JSON.stringify(layout))
        this._uniforms.projectedDecalAtlas.value = atlas
        this.setDirty()
    }

    /** The atlas of a decal material (its `map` and `userData.hotspotLayout`), for example the one of DecalsPlugin */
    useMaterial(material: IMaterial) {
        const layout = material.userData?.[HotspotUVPlugin.LAYOUT_KEY] as HotspotLayout | undefined
        this.setAtlas((material as PhysicalMaterial).map ?? null, layout)
    }

    /** Marks the materials to compile again (the shader code depends on `enabled` and the atlas) */
    setDirty() {
        this.materialExtension?.setDirty?.() // undefined while the fields are set up (enabled is set first)
        this._viewer?.setDirty()
    }

    /**
     * Adds a projector at a world point, facing along the surface normal (+z of the box points out of the surface).
     * @returns the projector object, added to the scene's model root
     */
    addProjector(point: Vector3, normal: Vector3, settings: ProjectedDecalSettings & {size?: number, rotation?: number, depth?: number, trackUndo?: boolean, parent?: IObject3D} = {}): IObject3D {
        const rectIndex = settings.rect ?? this.decalRect
        const rect = this.layout.rects[rectIndex] ?? {x: 0, y: 0, w: 1, h: 1}
        const width = settings.size ?? this.decalSize
        const image = this.atlas?.image as {width?: number, height?: number} | undefined
        const imageAspect = image?.width && image.height ? image.width / image.height : 1
        const height = width * rect.h / (rect.w * imageAspect)
        const z = normal.clone().normalize()
        const upHint = Math.abs(z.y) > 0.99 ? new Vector3(0, 0, -1) : new Vector3(0, 1, 0)
        const x = new Vector3().crossVectors(upHint, z).normalize()
        const y = new Vector3().crossVectors(z, x)
        const angle = settings.rotation ?? this.decalRotation * Math.PI / 180
        const xr = x.clone().multiplyScalar(Math.cos(angle)).addScaledVector(y, Math.sin(angle))
        const yr = new Vector3().crossVectors(z, xr)

        const projector = new Object3D2()
        projector.name = 'Decal projector ' + (rect.name ?? rectIndex)
        // the box in world space, then in the space of its parent (the model root can have its own transform, as with modelRootScale)
        const depth = settings.depth ?? Math.max(width, height) * 0.5
        const world = new Matrix4().makeBasis(xr.multiplyScalar(width), yr.multiplyScalar(height), z.clone().multiplyScalar(depth)).setPosition(point)
        const requested = settings.parent ?? this._viewer?.scene.modelRoot
        const modelRoot = this._viewer?.scene.modelRoot
        // not above the model root: projectors are drawn from it and saved with it
        const root = placeInParent(projector, world, requested, modelRoot)
        if (root !== requested) console.warn('ProjectedDecalsPlugin: the projector box would be sheared in the space of its parent (a scale that is not uniform with a turn), it is added to', root?.name || root?.type, 'instead')
        else if (root && !decomposeIn(projector, world, root)) console.warn('ProjectedDecalsPlugin: the model root\'s scale is not uniform, the projector box is the closest one without shear')
        projector.userData.projectedDecal = {
            rect: rectIndex, opacity: settings.opacity ?? 1, maxAngle: settings.maxAngle ?? 70, roughness: settings.roughness ?? -1,
            ...settings.screen ? {screen: true, blend: settings.blend ?? 'alpha'} : {},
        } as ProjectedDecalSettings

        const command = {
            redo: () => root?.add(projector),
            undo: () => projector.removeFromParent(),
        }
        command.redo()
        if (settings.trackUndo !== false) this.undoManager?.record(command)
        this._viewer?.setDirty()
        return projector
    }

    /** Removes every projector of the scene */
    @uiButton('Remove all projectors', {sendArgs: false})
    removeAll(trackUndo = true) {
        const projectors = this.projectors(true) // hidden ones too, or they come back when shown and are saved
        const parents = projectors.map(p => p.parent!)
        const command = {
            redo: () => projectors.forEach(p => p.removeFromParent()),
            undo: () => projectors.forEach((p, i) => parents[i].add(p)),
        }
        command.redo()
        if (projectors.length && trackUndo) this.undoManager?.record(command)
        this._viewer?.setDirty()
        return projectors.length
    }

    /** The visible projectors of the scene */
    /** The projectors of the scene: the visible ones (drawn), or all of them with `includeHidden` (to remove or save) */
    projectors(includeHidden = false): IObject3D[] {
        const list: IObject3D[] = []
        const collect = (o: IObject3D) => {
            if (o.userData.projectedDecal) list.push(o)
        }
        const root = this._viewer?.scene.modelRoot
        if (includeHidden) root?.traverse(collect)
        else root?.traverseVisible(collect)
        return list
    }

    private _preRender = () => {
        const viewer = this._viewer
        if (!viewer || !this._active({userData: {}} as IMaterial)) {
            this._uniforms.projectedDecalCount.value = 0
            return
        }
        const projectors = this.projectors().filter(o => !(o.userData.projectedDecal as ProjectedDecalSettings).screen) // screen ones: ScreenSpaceDecalsPlugin
        if (projectors.length > MAX_PROJECTED_DECALS && !this._warned) {
            this._warned = true
            viewer.console.warn(`ProjectedDecalsPlugin: ${projectors.length} projectors, only the first ${MAX_PROJECTED_DECALS} are drawn`)
        }
        const count = Math.min(projectors.length, MAX_PROJECTED_DECALS)
        const flipY = this.atlas?.flipY ?? true
        for (let i = 0; i < count; i++) {
            const o = projectors[i]
            o.updateWorldMatrix(true, false)
            const settings = o.userData.projectedDecal as ProjectedDecalSettings
            const rect = this.layout.rects[settings.rect ?? 0] ?? {x: 0, y: 0, w: 1, h: 1}
            packProjectedDecal(o.matrixWorld, rect, flipY, settings, {rows: this._rows.slice(i * 3, i * 3 + 3), uv: this._uvs[i], params: this._params[i]})
        }
        this._uniforms.projectedDecalCount.value = count
    }

    private _raycaster = new Raycaster()

    /** The frontmost visible mesh under the pointer, see {@link frontSurfaceHit} */
    private _frontHit(mouse: Vector2) {
        const viewer = this._viewer
        return viewer ? frontSurfaceHit(this._raycaster, viewer.scene.mainCamera, viewer.scene.modelRoot, mouse) : undefined
    }

    private _onHit = (e: PickingPluginEventMap['hitObject']) => {
        if (!this.placing || this.isDisabled() || !this.atlas || e.kind !== 'select') return // clicks only, not hover
        // the frontmost surface, not the picker's hit (it can cycle past the selected object, or give none)
        const hit = this._frontHit(e.intersects.mouse)
        if (!hit?.face) return
        // the face normal in world space: with the normal matrix of the surface (the instance's for an InstancedMesh),
        // right under a scale that is not uniform
        const normal = hit.face.normal.clone().applyMatrix3(new Matrix3().getNormalMatrix(surfaceMatrix(hit.object, hit.instanceId))).normalize()
        this.addProjector(hit.point, normal)
        e.intersects.consumed = true // a projector, not a selection
    }
}
