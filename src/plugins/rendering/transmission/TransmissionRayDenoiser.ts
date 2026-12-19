import {
    GLSL3,
    HalfFloatType,
    LinearSRGBColorSpace,
    Material,
    Matrix4,
    NearestFilter,
    Texture,
    Vector2,
    WebGLRenderer,
    WebGLRenderTarget,
} from 'three'
import {FullScreenQuad} from 'three/examples/jsm/postprocessing/Pass.js'
import {ExtendedShaderMaterial, ICamera} from '../../../core'
import {RenderManager} from '../../../rendering'
import {serialize} from 'ts-browser-helpers'
import {uiFolderContainer, uiSlider, uiToggle} from 'uiconfig.js'
import {shaderUtils} from '../../../utils'
import cameraHelpers from '../../../utils/shaders/cameraHelpers.glsl'
import blueNoiseHelpers from '../../../utils/shaders/blueNoiseHelpers.glsl'
import unpackGbuffer from '../../pipeline/shaders/GBufferPlugin.unpack.glsl'
import transmissionBtdf from '../shaders/transmissionBtdf.glsl'
import transmissionRayCommon from '../shaders/transmissionRayCommon.glsl'
import transmissionRaySpatial from '../shaders/transmissionRaySpatial.glsl'
import transmissionRayTemporal from '../shaders/transmissionRayTemporal.glsl'
import transmissionRayBilateral from '../shaders/transmissionRayBilateral.glsl'

// The G-buffer unpack (tNormalDepth, getDepthNormal), the camera helpers (projection, depthToViewZ), the blue noise, the
// lobe of the glass and the helpers of the passes; <packing> first, which cameraHelpers.glsl then does not include again.
const pars = `
#include <packing>
#ifndef THREE_PACKING_INCLUDED
#define THREE_PACKING_INCLUDED
#endif
${cameraHelpers}
${unpackGbuffer}
${blueNoiseHelpers}
${transmissionBtdf}
${transmissionRayCommon}
`

/**
 * The denoiser of the real-time rough glass of TransmissionPlugin (TransmissionDenoisePass), after EEVEE's ray denoiser
 * (Blender): one ray of the glass's lobe per pixel (the raw pass) becomes the light of the lobe in three passes:
 * 1. spatial ray reuse (Stachowiak, "Stochastic Screen-Space Reflections", SIGGRAPH 2015): each pixel takes up to 16
 *    rays of its neighbours as rays of its own lobe, weighted by the density of its lobe for their direction over the
 *    density they were sampled with, averaged in log space (transmissionRaySpatial.glsl);
 * 2. temporal: the history reprojected at the glass and at the hit, weighted by and clamped to the statistics of the new
 *    light around the pixel (transmissionRayTemporal.glsl);
 * 3. bilateral: where it is still noisy, a small average along the glass (transmissionRayBilateral.glsl).
 * In a still frame (nothing changed since the last one) the passes keep what converges to the light of the lobe, where
 * EEVEE's choices bias it: the averages are of the light itself (EEVEE's log space darkens small bright lights), and the
 * temporal pass keeps the plain running mean of the frames since the view stopped (no clamp, no share that follows the
 * noise, both of which narrow a blur). In motion they are EEVEE's.
 * The raw pass writes the ray of each pixel: its light, direction, distance and density, the exit point and the lobe
 * (see transmissionRefraction.glsl, transmissionRawRay).
 */
@uiFolderContainer('Denoiser')
export class TransmissionRayDenoiser {
    /**
     * Spatial ray reuse (step 1); off: each pixel's own ray.
     */
    @uiToggle('Ray reuse')
    @serialize() spatialEnabled = true

    /**
     * Temporal accumulation (step 2).
     */
    @uiToggle('Temporal')
    @serialize() temporalEnabled = true

    /**
     * Bilateral filter (step 3).
     */
    @uiToggle('Bilateral')
    @serialize() bilateralEnabled = true

    /**
     * The largest share of the history in the temporal blend (EEVEE: 0.97). An image changes over about
     * 1 / (1 - historyMax) frames.
     */
    @uiSlider('History', [0, 0.99], 0.01)
    @serialize() historyMax = 0.97

    /**
     * The largest radius of the ray reuse, in pixels (EEVEE: 7).
     */
    @uiSlider('Reuse radius', [1, 16], 1)
    @serialize() maxRadius = 7

    /**
     * How fast the weight of a neighbour falls off its distance from the tangent plane of the glass, relative to the view
     * depth (EEVEE's plane weight, which is in world units).
     */
    @uiSlider('Plane weight', [100, 100000], 100)
    @serialize() planeScale = 10000

    readonly spatialMaterial: ExtendedShaderMaterial
    readonly temporalMaterial: ExtendedShaderMaterial
    readonly bilateralMaterial: ExtendedShaderMaterial

    private readonly _quad = new FullScreenQuad()
    private _spatial?: WebGLRenderTarget
    // the history of each camera, by camera uuid (as SpatioTemporalDenoiser)
    private readonly _views = new Map<string, TransmissionRayView>()

    constructor(private readonly _renderer: RenderManager) {
        const common = {
            screenSize: {value: new Vector2()},
            projection: {value: new Matrix4()},
            cameraNearFar: {value: new Vector2(0.1, 1000)},
            cameraPositionWorld: {value: null},
            tNormalDepth: {value: null},
        }
        this.spatialMaterial = new ExtendedShaderMaterial({
            glslVersion: GLSL3,
            vertexShader: shaderUtils.defaultVertex,
            fragmentShader: pars + transmissionRaySpatial,
            uniforms: {
                ...common,
                tRaw: {value: null},
                tRawRay: {value: null},
                tRawExit: {value: null},
                tRawLobe: {value: null},
                frameIndex: {value: 0},
                blueNoiseTexture: {value: null},
                exitAlphaScale: {value: 1},
                maxRadius: {value: 7},
                planeScale: {value: 10000},
                rayLog: {value: true},
            },
            defines: {['PERSPECTIVE_CAMERA']: 1},
            depthTest: false,
            depthWrite: false,
        }, [])
        this.temporalMaterial = new ExtendedShaderMaterial({
            glslVersion: GLSL3,
            vertexShader: shaderUtils.defaultVertex,
            fragmentShader: pars + transmissionRayTemporal,
            uniforms: {
                ...common,
                tSpatial: {value: null},
                tHit: {value: null},
                tHistory: {value: null},
                tHistoryVariance: {value: null},
                inverseViewMatrix: {value: new Matrix4()},
                lastProjectionViewMatrix: {value: new Matrix4()},
                historyValid: {value: false},
                staticFrame: {value: false},
                historyMax: {value: 0.97},
                maxFrames: {value: 2048},
            },
            defines: {['PERSPECTIVE_CAMERA']: 1},
            depthTest: false,
            depthWrite: false,
        }, [])
        this.bilateralMaterial = new ExtendedShaderMaterial({
            vertexShader: shaderUtils.defaultVertex,
            fragmentShader: pars + transmissionRayBilateral,
            uniforms: {
                ...common,
                tTemporal: {value: null},
                tVariance: {value: null},
                tRaw: {value: null},
                tRawExit: {value: null},
                frameIndex: {value: 0},
                blueNoiseTexture: {value: null},
                exitAlphaScale: {value: 1},
                planeScale: {value: 10000},
                rayLog: {value: true},
            },
            defines: {['PERSPECTIVE_CAMERA']: 1},
            depthTest: false,
            depthWrite: false,
        }, [])
    }

    /**
     * Frames the history covers, about (EEVEE's blend): for the blur each raw sample keeps (TransmissionPlugin.sampleState).
     */
    get historyLength(): number {
        return this.temporalEnabled ? 1 / Math.max(0.01, 1 - this.historyMax) : 1
    }

    private _target(name: string, textureCount: number): WebGLRenderTarget {
        const t = this._renderer.createTarget<WebGLRenderTarget>({
            depthBuffer: false,
            type: HalfFloatType,
            textureCount,
            minFilter: NearestFilter,
            magFilter: NearestFilter,
            generateMipmaps: false,
            colorSpace: LinearSRGBColorSpace,
        })
        if (textureCount > 1) t.textures.forEach((tex, i) => tex.name = name + i)
        else t.texture.name = name
        return t
    }

    private _createView(): TransmissionRayView {
        return {
            history: [this._target('transmissionRayHistoryA', 2), this._target('transmissionRayHistoryB', 2)],
            current: 0, hasHistory: false, size: new Vector2(), lastProjectionView: new Matrix4(),
        }
    }

    /**
     * Clears the history, so the next frame starts without temporal data.
     * @param camera - only the history of this camera; all cameras without it
     */
    reset(camera?: ICamera) {
        if (camera) {
            const view = this._views.get(camera.uuid)
            if (view) view.hasHistory = false
        } else this._views.forEach(v => v.hasHistory = false)
    }

    /**
     * Frees the history of a camera (for example one that stopped rendering). It starts over if the camera renders again.
     */
    disposeView(camera: ICamera | string) {
        const uuid = typeof camera === 'string' ? camera : camera.uuid
        const view = this._views.get(uuid)
        if (!view) return
        this._disposeView(view)
        this._views.delete(uuid)
    }

    private _disposeView(view: TransmissionRayView) {
        for (const t of view.history) this._renderer.disposeTarget(t as any)
    }

    /**
     * Uuids of the cameras that have a history.
     */
    get viewCameras(): string[] {
        return [...this._views.keys()]
    }

    private _draw(renderer: WebGLRenderer, material: Material, target: WebGLRenderTarget) {
        renderer.setRenderTarget(target)
        this._quad.material = material
        this._quad.render(renderer)
    }

    private _setCommon(material: ExtendedShaderMaterial, camera: ICamera, normalDepth: Texture, w: number, h: number) {
        camera.updateShaderProperties(material as any)
        material.uniforms.tNormalDepth.value = normalDepth
        material.uniforms.screenSize.value.set(w, h)
    }

    /**
     * @param renderer
     * @param raw - the raw pass: 4 textures (the light, the ray, the exit, the lobe), see transmissionRaySpatial.glsl
     * @param output - receives the denoised light
     * @param normalDepth - this frame's glass surfaces (the G-buffer's packing)
     * @param camera - the camera that rendered them
     * @param staticFrame - true when nothing changed since the last frame (no reprojection)
     * @param exitAlphaScale - TransmissionPlugin.sampleRoughnessScale (the raw pass's alpha over the material's)
     */
    render(renderer: WebGLRenderer, raw: WebGLRenderTarget, output: WebGLRenderTarget, normalDepth: Texture, camera: ICamera,
        staticFrame: boolean, exitAlphaScale: number): void {
        if (!this._spatial) this._spatial = this._target('transmissionRaySpatial', 2)
        let view = this._views.get(camera.uuid)
        if (!view) {
            view = this._createView()
            this._views.set(camera.uuid, view)
        }
        const lastTarget = renderer.getRenderTarget()
        const w = raw.width, h = raw.height
        if (view.size.x !== w || view.size.y !== h) {
            view.hasHistory = false
            view.size.set(w, h)
        }
        const frame = this._renderer.totalFrameCount % 4096
        const spatial = this._spatial!

        // 1. spatial ray reuse
        const sm = this.spatialMaterial, su = sm.uniforms
        this._setCommon(sm, camera, normalDepth, w, h)
        su.tRaw.value = raw.textures[0]
        su.tRawRay.value = raw.textures[1]
        su.tRawExit.value = raw.textures[2]
        su.tRawLobe.value = raw.textures[3]
        su.frameIndex.value = frame
        su.blueNoiseTexture.value = this._renderer.blueNoiseTexture
        su.exitAlphaScale.value = exitAlphaScale
        su.maxRadius.value = this.spatialEnabled ? this.maxRadius : 0
        su.planeScale.value = this.planeScale
        // log space in motion (EEVEE), the light itself in a still frame (it converges to the lobe's light)
        su.rayLog.value = !staticFrame
        this._draw(renderer, sm, spatial)

        // 2. temporal
        const cur = view.history[view.current], prev = view.history[view.current ^ 1]
        const tm = this.temporalMaterial, tu = tm.uniforms
        this._setCommon(tm, camera, normalDepth, w, h)
        tu.tSpatial.value = spatial.textures[0]
        tu.tHit.value = spatial.textures[1]
        tu.tHistory.value = prev.textures[0]
        tu.tHistoryVariance.value = prev.textures[1]
        tu.inverseViewMatrix.value.copy(camera.cameraObject.matrixWorld)
        tu.lastProjectionViewMatrix.value.copy(view.lastProjectionView)
        tu.historyValid.value = view.hasHistory && this.temporalEnabled
        tu.staticFrame.value = staticFrame
        tu.historyMax.value = this.historyMax
        this._draw(renderer, tm, cur)

        // 3. bilateral
        if (this.bilateralEnabled) {
            const bm = this.bilateralMaterial, bu = bm.uniforms
            this._setCommon(bm, camera, normalDepth, w, h)
            bu.tTemporal.value = cur.textures[0]
            bu.tVariance.value = cur.textures[1]
            bu.tRaw.value = raw.textures[0]
            bu.tRawExit.value = raw.textures[2]
            bu.frameIndex.value = frame
            bu.blueNoiseTexture.value = this._renderer.blueNoiseTexture
            bu.exitAlphaScale.value = exitAlphaScale
            bu.planeScale.value = this.planeScale
            bu.rayLog.value = !staticFrame
            this._draw(renderer, bm, output)
        } else this._renderer.blit(output, {source: cur.textures[0]})

        // state for the next frame
        const cam = camera.cameraObject
        view.lastProjectionView.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
        view.current ^= 1
        view.hasHistory = true
        renderer.setRenderTarget(lastTarget)
    }

    dispose() {
        const r = this._renderer
        if (this._spatial) r.disposeTarget(this._spatial as any)
        this._views.forEach(v => this._disposeView(v))
        this._views.clear()
        this._spatial = undefined
        this.spatialMaterial.dispose()
        this.temporalMaterial.dispose()
        this.bilateralMaterial.dispose()
        this._quad.dispose()
    }
}

// The history of one camera.
interface TransmissionRayView {
    history: WebGLRenderTarget[] // ping-pong: [current] is written this frame, the other one is read
    current: number
    hasHistory: boolean
    size: Vector2 // size of the raw target in the last frame
    lastProjectionView: Matrix4 // the camera's projection-view matrix in the last frame (the reprojection)
}
