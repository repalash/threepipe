import {
    FloatType,
    GLSL3,
    HalfFloatType,
    LinearSRGBColorSpace,
    Matrix4,
    NearestFilter,
    NoColorSpace,
    Texture,
    TextureDataType,
    UnsignedByteType,
    Vector2,
    Vector3,
    WebGLRenderTarget,
} from 'three'
import {onChange2, serialize} from 'ts-browser-helpers'
import {uiDropdown, uiFolderContainer, uiSlider, uiToggle} from 'uiconfig.js'
import {ICamera, IRenderManager, IWebGLRenderer} from '../core'
import {MaterialExtension} from '../materials'
import {shaderUtils} from '../utils/shaders'
import {renderableHdrType} from '../three/utils/texture'
import {ExtendedShaderPass} from './ExtendedShaderPass'
import cameraHelpers from '../utils/shaders/cameraHelpers.glsl'
import unpackGbuffer from '../plugins/pipeline/shaders/GBufferPlugin.unpack.glsl'
import temporalAccumulate from './shaders/temporalAccumulate.glsl'
import atrousFilter from './shaders/atrousFilter.glsl'
import reflectionPrefilter from './shaders/reflectionPrefilter.glsl'

// The depth and normal unpack of the G-buffer (tNormalDepth, getDepthNormal) and the camera helpers; <packing> first,
// which cameraHelpers.glsl then does not include again. tNormalDepth is the normalDepth texture given to render().
const commonPars = `
#include <packing>
#ifndef THREE_PACKING_INCLUDED
#define THREE_PACKING_INCLUDED
#endif
${cameraHelpers}
${unpackGbuffer}
`

/**
 * Denoises a noisy screen-space signal (rgb + a) over time and space, after SVGF
 * (Schied et al., "Spatiotemporal Variance-Guided Filtering", HPG 2017):
 * 1. temporal accumulation with reprojection (velocity buffer, or camera matrices without one), where the
 *    history survives only on the same surface (tangent plane and normal tests against the last frame's G-buffer);
 * 2. a variance-guided edge-avoiding a-trous filter, strong where the history is short and weak where it is long.
 *
 * Optional: a temporal gradient of the signal (A-SVGF), which moves and shortens the history where the light changed,
 * so the result follows moving lights within a few frames.
 *
 * The surface the history follows is the texture given to {@link render} as `normalDepth`, in the packing of the
 * G-buffer's depth and normal: the G-buffer for SSGI and SSR (webgi-plugins), the glass surfaces for TransmissionPlugin.
 * Each camera that renders through it keeps its own history (two ping-pong targets, a copy of its last normal-depth and
 * its last matrices), so several cameras in one frame (virtual cameras) each accumulate over their own frames. The
 * scratch targets of the spatial filter are shared.
 */
@uiFolderContainer('Denoiser')
export class SpatioTemporalDenoiser {
    /**
     * Accumulates over frames (off: each frame is filtered on its own).
     */
    @uiToggle('Temporal')
    @onChange2(SpatioTemporalDenoiser.prototype._settingChanged)
    @serialize() temporalEnabled = true

    /**
     * History length cap (frames) while the camera or the scene changes. Longer is smoother, shorter reacts faster to lighting changes.
     */
    @uiSlider('History (motion)', [1, 128], 1)
    @onChange2(SpatioTemporalDenoiser.prototype._settingChanged)
    @serialize() maxHistory = 16

    /**
     * History length cap (frames) while nothing changes, so a still image converges.
     */
    @uiSlider('History (still)', [1, 1024], 1)
    @onChange2(SpatioTemporalDenoiser.prototype._settingChanged)
    @serialize() maxHistoryStill = 256

    /**
     * History length (frames) that the motion history keeps on the first still frame, so the still image converges
     * to its own samples instead of keeping a part of the motion history (with its lag) for hundreds of frames.
     * 0 keeps the whole history. Default: 4 in reflection mode (reflections lag in motion), 0 otherwise.
     */
    @uiSlider('History kept on stop', [0, 64], 1)
    @onChange2(SpatioTemporalDenoiser.prototype._settingChanged)
    @serialize() historyOnStop = 0

    /**
     * Shortens the history where new samples clearly disagree with it (moving lights and shadows). 0 turns it off.
     */
    @uiSlider('Anti-lag', [0, 2], 0.01)
    @onChange2(SpatioTemporalDenoiser.prototype._settingChanged)
    @serialize() antiLag = 1

    /**
     * Uses the temporal gradient (the measured change of the light, when the signal provides one) to move the history
     * to the new light and to shorten it where the light changed a lot. 0 turns it off (SSGI then also skips computing
     * the gradient).
     */
    @uiSlider('Gradient anti-lag', [0, 2], 0.01)
    @onChange2(SpatioTemporalDenoiser.prototype._settingChanged)
    @serialize() gradientAntiLag = 1

    /**
     * Relative change of the light below which the gradient anti-lag keeps the history (residual flicker, jitter).
     */
    @uiSlider('Gradient threshold', [0, 0.9], 0.01)
    @onChange2(SpatioTemporalDenoiser.prototype._settingChanged)
    @serialize() gradientThreshold = 0.1

    /**
     * Reflection mode only: clamps the history to the 3x3 mean +- this many standard deviations of the new samples on
     * changing frames, so a reflection that left a pixel does not linger. 0 turns it off.
     */
    @uiSlider('History clamp (reflections)', [0, 4], 0.05, (that: SpatioTemporalDenoiser)=>({hidden: ()=>!that.reflection}))
    @onChange2(SpatioTemporalDenoiser.prototype._settingChanged)
    @serialize() historyClamp = 1.5

    /**
     * Reflection mode only: shortens the history of glossy reflections in motion, in proportion to the parallax (in
     * pixels per frame) between the surface and the reflected point, divided by the size of the reflection lobe on screen
     * (both in pixels, so it does not depend on the resolution). 0 turns it off. Default: 2 in reflection mode.
     */
    @uiSlider('Parallax history (reflections)', [0, 32], 0.5, (that: SpatioTemporalDenoiser)=>({hidden: ()=>!that.reflection}))
    @onChange2(SpatioTemporalDenoiser.prototype._settingChanged)
    @serialize() parallaxHistory = 0

    /**
     * Reflection mode only: on changing frames, the raw reflections are blurred over the size of their lobe on screen
     * (roughness^2 x hit distance) before the temporal pass, and the history is clamped against that low-noise
     * neighborhood (as the AMD FidelityFX reflection denoiser does). This scales the lobe size; 0 turns it off.
     * Still frames use the raw reflections, so a still image converges without this blur. On a rough metal test floor at
     * 960x540 in a camera orbit, 0.5 flickered least (frame-to-frame flicker of fine detail 0.71, without the
     * prefilter 1.02) and blurred less than 1.
     */
    @uiSlider('Prefilter radius (reflections)', [0, 4], 0.05, (that: SpatioTemporalDenoiser)=>({hidden: ()=>!that.reflection}))
    @onChange2(SpatioTemporalDenoiser.prototype._settingChanged)
    @serialize() prefilterRadius = 0.5

    /**
     * Reflection mode only: upper bound of the prefilter radius, as a fraction of the screen height.
     */
    @uiSlider('Prefilter max radius (reflections)', [0, 0.1], 0.001, (that: SpatioTemporalDenoiser)=>({hidden: ()=>!that.reflection}))
    @onChange2(SpatioTemporalDenoiser.prototype._settingChanged)
    @serialize() prefilterMaxRadius = 0.03

    /**
     * Reflection mode only: the prefilter pass (undefined otherwise).
     */
    readonly prefilterPass?: ExtendedShaderPass

    /**
     * Reflection mode only: r = hit distance of the reflection rays (view units, 0: no hit), g = roughness. Set before
     * each {@link render}.
     */
    reflectionData?: Texture

    /**
     * Iterations of the spatial a-trous filter, at steps of 1, 2, 4... pixels. 0 turns it off.
     */
    @uiSlider('Spatial iterations', [0, 5], 1)
    @onChange2(SpatioTemporalDenoiser.prototype._settingChanged)
    @serialize() spatialIterations = 4

    /**
     * Kernel radius of each spatial iteration: 1 is 3x3 (cheaper), 2 is 5x5.
     */
    @uiSlider('Spatial kernel radius', [1, 2], 1)
    @onChange2(SpatioTemporalDenoiser.prototype._settingChanged)
    @serialize() spatialRadius = 1

    /**
     * Spatial filter: luminance edge, in standard deviations of the temporal noise (higher: smoother, softer edges).
     */
    @uiSlider('Luminance tolerance', [0.1, 16], 0.1)
    @onChange2(SpatioTemporalDenoiser.prototype._settingChanged)
    @serialize() phiLuminance = 4

    /**
     * Spatial filter: exponent of the normal similarity (higher: keeps creases sharper).
     */
    @uiSlider('Normal sharpness', [1, 256], 1)
    @onChange2(SpatioTemporalDenoiser.prototype._settingChanged)
    @serialize() phiNormal = 64

    /**
     * Spatial filter: depth edge, in pixel footprints along the surface (higher: blurs across depth steps).
     */
    @uiSlider('Depth tolerance', [0.1, 8], 0.1)
    @onChange2(SpatioTemporalDenoiser.prototype._settingChanged)
    @serialize() phiDepth = 1

    /**
     * Shows an intermediate buffer instead of the denoised result.
     */
    @uiDropdown('Debug view', ['None', 'Raw', 'Temporal', 'History length', 'Variance'].map((label, value) => ({label, value})))
    @onChange2(SpatioTemporalDenoiser.prototype._settingChanged)
        debugView = 0

    /**
     * The anti-lag also tests each color channel, so a change of color that keeps the luminance shortens the history.
     * For a dense signal, where every pixel has a sample (TransmissionPlugin's rough glass); off for a sparse one (SSGI),
     * where the noise of a 3x3 window of few hits is too low and the test drops the history in motion. Not used in
     * reflection mode, which clamps the history per channel.
     */
    channelAntiLag = false

    /**
     * Called when a setting changes, so the owner renders a new frame (SSGIPluginPass marks the viewer dirty).
     */
    onChange?: () => void

    private _settingChanged() {
        this.onChange?.()
    }

    readonly temporalPass: ExtendedShaderPass
    readonly atrousPass: ExtendedShaderPass
    readonly debugPass: ExtendedShaderPass

    // history of each camera, by camera uuid
    private _views = new Map<string, DenoiserView>()
    private _scratch?: WebGLRenderTarget
    private _scratch2?: WebGLRenderTarget
    private _prefiltered?: WebGLRenderTarget

    /**
     * @param bufferType - type of the history targets
     * @param sizeMultiplier - size of the targets relative to the render size
     * @param reflection - reflection mode (for SSR): glossy reflections are reprojected with the reflected point, the
     * history is clamped to the neighborhood, and the spatial filter is limited by the roughness. Needs {@link reflectionData}.
     */
    constructor(public readonly bufferType: TextureDataType = HalfFloatType, public readonly sizeMultiplier = 1, public readonly reflection = false) {
        this.temporalPass = new ExtendedShaderPass({
            glslVersion: GLSL3,
            vertexShader: shaderUtils.defaultVertex,
            fragmentShader: commonPars + temporalAccumulate,
            uniforms: {
                tRaw: {value: null},
                tHistColor: {value: null},
                tHistMoments: {value: null},
                tPrevNormalDepth: {value: null},
                tNormalDepth: {value: null},
                screenSize: {value: new Vector2()},
                projection: {value: new Matrix4()},
                cameraNearFar: {value: new Vector2(0.1, 1000)},
                cameraPositionWorld: {value: new Vector3()},
                inverseViewMatrix: {value: new Matrix4()},
                lastProjectionViewMatrix: {value: new Matrix4()},
                prevInverseViewMatrix: {value: new Matrix4()},
                prevProjection: {value: new Matrix4()},
                prevCameraNearFar: {value: new Vector2()},
                historyValid: {value: false},
                staticFrame: {value: false},
                maxHistory: {value: 16},
                momentsAlphaMin: {value: 0.2},
                planeTolerance: {value: 0.03},
                normalTolerance: {value: 0.8},
                antiLag: {value: 1},
                tGradient: {value: null},
                hasGradient: {value: false},
                gradientAntiLag: {value: 1},
                gradientThreshold: {value: 0.1},
                tReflectionData: {value: null},
                historyClamp: {value: 1.5},
                parallaxHistory: {value: 0},
                historyCap: {value: 1e9},
            },
            defines: {
                ['PERSPECTIVE_CAMERA']: 1,
                ['BYTE_HISTORY']: 0, // set in render
                ['CHANNEL_ANTI_LAG']: 0, // set in render
                ...reflection ? {['REFLECTION_MODE']: 1} : {},
            },
        }, 'tRaw', 'tHistColor', 'tHistMoments')
        this.temporalPass.clear = false
        if (reflection) {
            // With the prefilter, the history clamp works on a low-noise neighborhood, so a 16-frame history keeps the
            // reflections steady in motion (32 measured no better); the parallax term shortens it where a glossy
            // reflection and its surface move apart.
            this.maxHistory = 16
            this.parallaxHistory = 2
            this.historyOnStop = 4
        }

        this.atrousPass = new ExtendedShaderPass({
            vertexShader: shaderUtils.defaultVertex,
            fragmentShader: commonPars + atrousFilter,
            uniforms: {
                tColor: {value: null},
                tMoments: {value: null},
                tNormalDepth: {value: null},
                screenSize: {value: new Vector2()},
                projection: {value: new Matrix4()},
                cameraNearFar: {value: new Vector2(0.1, 1000)},
                cameraPositionWorld: {value: new Vector3()},
                stepSize: {value: 1},
                phiLuminance: {value: 4},
                phiNormal: {value: 64},
                phiDepth: {value: 1},
                tReflectionData: {value: null},
            },
            defines: {
                ['PERSPECTIVE_CAMERA']: 1,
                ['ATROUS_RADIUS']: 1,
                ...reflection ? {['REFLECTION_MODE']: 1} : {},
            },
        }, 'tColor', 'tMoments')
        this.atrousPass.clear = false

        this.debugPass = new ExtendedShaderPass({
            vertexShader: shaderUtils.defaultVertex,
            fragmentShader: `
varying vec2 vUv;
uniform int mode;
uniform float maxHistory;
uniform bool byteHistory;
void main() {
    vec4 c = tColorTexelToLinear(texture2D(tColor, vUv));
    vec4 m = tMomentsTexelToLinear(texture2D(tMoments, vUv));
    // an 8-bit history stores the history length / 255 (see temporalAccumulate.glsl)
    if (mode == 3) c = vec4(vec3(m.b * (byteHistory ? 255.0 : 1.0) / maxHistory), 0.0);
    else if (mode == 4) c = vec4(vec3(sqrt(m.a) * 4.0), 0.0);
    gl_FragColor = c;
}`,
            uniforms: {
                tColor: {value: null},
                tMoments: {value: null},
                mode: {value: 0},
                maxHistory: {value: 16},
                byteHistory: {value: false},
            },
        }, 'tColor', 'tMoments')
        this.debugPass.clear = false

        if (reflection) {
            this.prefilterPass = new ExtendedShaderPass({
                glslVersion: GLSL3,
                vertexShader: shaderUtils.defaultVertex,
                fragmentShader: commonPars + reflectionPrefilter,
                uniforms: {
                    tRaw: {value: null},
                    tReflectionData: {value: null},
                    tNormalDepth: {value: null},
                    screenSize: {value: new Vector2()},
                    projection: {value: new Matrix4()},
                    cameraNearFar: {value: new Vector2(0.1, 1000)},
                    cameraPositionWorld: {value: new Vector3()},
                    frameIndex: {value: 0},
                    radiusScale: {value: 1},
                    maxRadius: {value: 16},
                },
                defines: {
                    ['PERSPECTIVE_CAMERA']: 1,
                },
            }, 'tRaw')
            this.prefilterPass.clear = false
        }
    }

    private get _passes() {
        return [this.temporalPass, this.atrousPass, this.debugPass, ...this.prefilterPass ? [this.prefilterPass] : []]
    }

    /**
     * Registers the velocity buffer unpack extension on the temporal pass (or removes it with undefined): the history is
     * then reprojected with the velocity buffer (webgi-plugins' VelocityBufferPlugin.unpackExtension), else with the
     * camera matrices.
     */
    setVelocityUnpackExtension(extension: MaterialExtension|undefined, old?: MaterialExtension) {
        if (old) this.temporalPass.material.unregisterMaterialExtensions([old])
        if (extension) this.temporalPass.material.registerMaterialExtensions([extension])
    }

    // The type of the history and scratch targets: bufferType, or for half float 8 bits on a device that cannot render it.
    private _type(renderManager: IRenderManager): TextureDataType {
        return this.bufferType === HalfFloatType ? renderableHdrType(renderManager.renderer) : this.bufferType
    }

    private _createView(renderManager: IRenderManager): DenoiserView {
        const history: WebGLRenderTarget[] = []
        for (let i = 0; i < 2; i++) {
            const t = renderManager.createTarget<WebGLRenderTarget>({
                depthBuffer: false,
                type: this._type(renderManager),
                sizeMultiplier: this.sizeMultiplier,
                textureCount: 2,
                minFilter: NearestFilter,
                magFilter: NearestFilter,
                generateMipmaps: false,
                colorSpace: LinearSRGBColorSpace,
            })
            t.textures[0].name = 'denoiserHistoryColor' + i
            t.textures[1].name = 'denoiserHistoryMoments' + i
            history.push(t)
        }
        const prevNormalDepth = renderManager.createTarget<WebGLRenderTarget>({
            depthBuffer: false,
            type: UnsignedByteType,
            sizeMultiplier: this.sizeMultiplier,
            minFilter: NearestFilter,
            magFilter: NearestFilter,
            generateMipmaps: false,
            colorSpace: NoColorSpace,
        })
        prevNormalDepth.texture.name = 'denoiserPrevNormalDepth'
        return {
            history, prevNormalDepth, current: 0, hasHistory: false, lastStatic: false, size: new Vector2(),
            prevInverseView: new Matrix4(), prevProjection: new Matrix4(), lastProjectionView: new Matrix4(), prevNearFar: new Vector2(),
        }
    }

    private _createScratch(renderManager: IRenderManager) {
        if (this._scratch) return
        // Ping-pong partner of the output in the spatial filter. Not the raw target: it can have more than one texture
        // (the SSGI trace writes its gradient there), and WebGL refuses draws that leave an attached texture unwritten.
        this._scratch = renderManager.createTarget<WebGLRenderTarget>({
            depthBuffer: false,
            type: this._type(renderManager),
            sizeMultiplier: this.sizeMultiplier,
            minFilter: NearestFilter,
            magFilter: NearestFilter,
            generateMipmaps: false,
            colorSpace: LinearSRGBColorSpace,
        })
        this._scratch.texture.name = 'denoiserScratch'
    }

    private _createPrefiltered(renderManager: IRenderManager) {
        if (this._prefiltered) return this._prefiltered
        // the prefiltered reflections and their smoothed hit distance and roughness
        this._prefiltered = renderManager.createTarget<WebGLRenderTarget>({
            depthBuffer: false,
            type: this._type(renderManager),
            sizeMultiplier: this.sizeMultiplier,
            textureCount: 2,
            minFilter: NearestFilter,
            magFilter: NearestFilter,
            generateMipmaps: false,
            colorSpace: LinearSRGBColorSpace,
        })
        this._prefiltered.textures[0].name = 'reflectionPrefiltered'
        this._prefiltered.textures[1].name = 'reflectionPrefilteredData'
        return this._prefiltered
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
    disposeView(camera: ICamera|string, renderManager?: IRenderManager) {
        const uuid = typeof camera === 'string' ? camera : camera.uuid
        const view = this._views.get(uuid)
        if (!view) return
        this._disposeView(view, renderManager)
        this._views.delete(uuid)
    }

    private _disposeView(view: DenoiserView, renderManager?: IRenderManager) {
        for (const t of view.history) renderManager?.disposeTarget(t)
        renderManager?.disposeTarget(view.prevNormalDepth)
    }

    /**
     * Uuids of the cameras that have a history.
     */
    get viewCameras(): string[] {
        return [...this._views.keys()]
    }

    /**
     * Last accumulated (not spatially filtered) signal of a camera.
     */
    getHistoryTexture(camera: ICamera): Texture|undefined {
        const view = this._views.get(camera.uuid)
        return view?.history[view.current ^ 1]?.textures[0]
    }

    /**
     * @param renderer
     * @param raw - noisy input (texture 0)
     * @param output - receives the denoised signal
     * @param normalDepth - this frame's depth and normal of the surfaces the signal is on (the G-buffer's packing): the
     * filters follow it, and it is copied for the next frame
     * @param camera - the camera that rendered the G-buffer
     * @param staticFrame - true when nothing changed since the last frame, so no reprojection is needed
     * @param spatial - false skips the spatial filter (the output is the temporal accumulation)
     * @param gradient - temporal gradient of the signal: rgb = change since the last frame in the units of raw, a = level
     * @param useHistory - false ignores the history for this frame (it is written as usual, so the next frame can use it)
     * @returns whether a valid history of this camera existed at the start of this frame (false on its first frame,
     * after a reset or a resize)
     */
    render(renderer: IWebGLRenderer, raw: WebGLRenderTarget, output: WebGLRenderTarget, normalDepth: Texture, camera: ICamera, staticFrame: boolean, spatial = true, gradient?: Texture, useHistory = true): boolean {
        const rm = renderer.renderManager
        const lastTarget = renderer.getRenderTarget()
        let view = this._views.get(camera.uuid)
        if (!view) {
            view = this._createView(rm)
            this._views.set(camera.uuid, view)
        }
        const cur = view.history[view.current]
        const prev = view.history[view.current ^ 1]
        const prevND = view.prevNormalDepth
        // An 8-bit history cannot hold values above 1: the moments and the history length are stored scaled.
        const byteHistory = cur.texture.type === UnsignedByteType
        const channelAntiLag = this.channelAntiLag ? 1 : 0
        if (this.temporalPass.material.defines.CHANNEL_ANTI_LAG !== channelAntiLag) {
            this.temporalPass.material.defines.CHANNEL_ANTI_LAG = channelAntiLag
            this.temporalPass.material.needsUpdate = true
        }
        if (this.temporalPass.material.defines.BYTE_HISTORY !== (byteHistory ? 1 : 0)) {
            this.temporalPass.material.defines.BYTE_HISTORY = byteHistory ? 1 : 0
            this.temporalPass.material.needsUpdate = true
        }

        const w = raw.width, h = raw.height
        if (view.size.x !== w || view.size.y !== h) {
            view.hasHistory = false
            view.size.set(w, h)
        }

        // Reflection prefilter, on changing frames only: the temporal pass then accumulates and clamps against a
        // low-noise signal. Still frames accumulate the raw reflections, so a still image converges without the blur.
        let temporalInput = raw
        let reflectionData = this.reflectionData
        if (this.prefilterPass && this.prefilterRadius > 0 && !staticFrame && reflectionData) {
            const prefiltered = this._createPrefiltered(rm)
            const pu = this.prefilterPass.uniforms
            camera.updateShaderProperties(this.prefilterPass.material)
            pu.tReflectionData.value = reflectionData
            pu.tNormalDepth.value = normalDepth
            // the rotation of the sample spiral: the same in every moving frame with stableNoise (see SSReflectionPluginPass)
            pu.frameIndex.value = ((rm as {stableNoise?: boolean}).stableNoise ? rm.frameCount : rm.totalFrameCount) % 4096
            pu.radiusScale.value = this.prefilterRadius
            pu.maxRadius.value = Math.max(1, this.prefilterMaxRadius * prefiltered.height)
            this.prefilterPass.material.uniformsNeedUpdate = true
            this.prefilterPass.render(renderer, prefiltered, raw)
            temporalInput = prefiltered
            reflectionData = prefiltered.textures[1]
        }

        // Temporal
        const tu = this.temporalPass.uniforms
        camera.updateShaderProperties(this.temporalPass.material)
        tu.inverseViewMatrix.value.copy(camera.matrixWorld)
        tu.tHistColor.value = prev.textures[0]
        tu.tHistMoments.value = prev.textures[1]
        tu.tPrevNormalDepth.value = prevND.texture
        tu.tNormalDepth.value = normalDepth
        tu.lastProjectionViewMatrix.value.copy(view.lastProjectionView)
        tu.prevInverseViewMatrix.value.copy(view.prevInverseView)
        tu.prevProjection.value.copy(view.prevProjection)
        tu.prevCameraNearFar.value.copy(view.prevNearFar)
        const hadHistory = view.hasHistory
        tu.historyValid.value = hadHistory && this.temporalEnabled && useHistory
        tu.staticFrame.value = staticFrame
        const maxHistory = Math.max(1, staticFrame ? Math.max(this.maxHistory, this.maxHistoryStill) : this.maxHistory)
        // an 8-bit history counts up to 255 frames
        tu.maxHistory.value = byteHistory ? Math.min(255, maxHistory) : maxHistory
        tu.historyCap.value = staticFrame && !view.lastStatic && this.historyOnStop > 0 ? this.historyOnStop : 1e9
        view.lastStatic = staticFrame
        tu.antiLag.value = this.antiLag
        tu.tGradient.value = gradient ?? null
        tu.hasGradient.value = !!gradient
        tu.gradientAntiLag.value = this.gradientAntiLag
        tu.gradientThreshold.value = Math.min(0.95, Math.max(0, this.gradientThreshold))
        tu.tReflectionData.value = reflectionData ?? null
        tu.historyClamp.value = this.historyClamp
        tu.parallaxHistory.value = this.parallaxHistory
        this.temporalPass.material.uniformsNeedUpdate = true
        this.temporalPass.render(renderer, cur, temporalInput)

        if (this.debugView > 0) {
            const du = this.debugPass.uniforms
            du.mode.value = this.debugView
            du.maxHistory.value = tu.maxHistory.value
            du.byteHistory.value = byteHistory
            du.tMoments.value = cur.textures[1]
            this.debugPass.material.uniformsNeedUpdate = true
            this.debugPass.render(renderer, output, this.debugView === 1 ? raw : cur)
        } else if (!spatial || this.spatialIterations < 1) {
            rm.blit(output, {source: cur.textures[0], respectColorSpace: false})
        } else {
            // Ping-pong between the scratch target and the output (or a second scratch target), ending on the output.
            this._createScratch(rm)
            const scratch = this._scratch!
            const au = this.atrousPass.uniforms
            camera.updateShaderProperties(this.atrousPass.material)
            au.tMoments.value = cur.textures[1]
            au.tNormalDepth.value = normalDepth
            au.phiLuminance.value = this.phiLuminance
            au.phiNormal.value = this.phiNormal
            au.phiDepth.value = this.phiDepth
            au.tReflectionData.value = reflectionData ?? null
            const radius = this.spatialRadius > 1.5 ? 2 : 1
            if (this.atrousPass.material.defines.ATROUS_RADIUS !== radius) {
                this.atrousPass.material.defines.ATROUS_RADIUS = radius
                this.atrousPass.material.needsUpdate = true
            }
            const n = Math.round(this.spatialIterations)
            // An 8-bit output would clamp and round the iterations it holds: then they ping-pong between two scratch
            // targets and only the last one writes the output.
            const outType = output.texture.type
            const hdrOutput = outType === HalfFloatType || outType === FloatType
            let scratch2: WebGLRenderTarget | undefined
            if (!hdrOutput && n > 1) {
                scratch2 = this._scratch2 ??= rm.createTarget<WebGLRenderTarget>({
                    depthBuffer: false,
                    type: scratch.texture.type,
                    sizeMultiplier: this.sizeMultiplier,
                    minFilter: NearestFilter,
                    magFilter: NearestFilter,
                    generateMipmaps: false,
                    colorSpace: LinearSRGBColorSpace,
                })
                scratch2.texture.name = 'denoiserScratch2'
            }
            let input: WebGLRenderTarget = cur
            for (let i = 0; i < n; i++) {
                const out = i === n - 1 ? output : scratch2 ? i % 2 === 0 ? scratch : scratch2 : (n - 1 - i) % 2 === 0 ? output : scratch
                au.stepSize.value = 1 << i
                this.atrousPass.material.uniformsNeedUpdate = true
                this.atrousPass.render(renderer, out, input)
                input = out
            }
        }

        // State for the next frame.
        rm.blit(prevND, {source: normalDepth, respectColorSpace: false})
        view.prevInverseView.copy(camera.matrixWorld)
        view.prevProjection.copy(camera.projectionMatrix)
        view.lastProjectionView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        view.prevNearFar.copy(tu.cameraNearFar.value)
        view.current ^= 1
        view.hasHistory = true
        renderer.setRenderTarget(lastTarget)
        return hadHistory
    }

    dispose(renderManager?: IRenderManager) {
        this._views.forEach(v => this._disposeView(v, renderManager))
        this._views.clear()
        if (this._scratch) renderManager?.disposeTarget(this._scratch)
        if (this._scratch2) renderManager?.disposeTarget(this._scratch2)
        if (this._prefiltered) renderManager?.disposeTarget(this._prefiltered)
        this._scratch = undefined
        this._scratch2 = undefined
        this._prefiltered = undefined
        this._passes.forEach(p => p.dispose())
    }
}

// The history of one camera.
interface DenoiserView {
    history: WebGLRenderTarget[] // ping-pong: [current] is written this frame, the other one is read
    prevNormalDepth: WebGLRenderTarget // the camera's last G-buffer depth and normal
    current: number
    hasHistory: boolean
    lastStatic: boolean // whether its last frame was a still frame
    size: Vector2 // size of the raw target in the last frame
    prevInverseView: Matrix4
    prevProjection: Matrix4
    lastProjectionView: Matrix4
    prevNearFar: Vector2
}
