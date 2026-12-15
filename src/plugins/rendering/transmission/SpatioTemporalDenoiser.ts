import {
    GLSL3,
    HalfFloatType,
    LinearSRGBColorSpace,
    Material,
    Matrix4,
    NearestFilter,
    NoColorSpace,
    Texture,
    TextureDataType,
    UnsignedByteType,
    Vector2,
    WebGLRenderer,
    WebGLRenderTarget,
} from 'three'
import {FullScreenQuad} from 'three/examples/jsm/postprocessing/Pass.js'
import {ExtendedShaderMaterial, ICamera} from '../../../core'
import {RenderManager} from '../../../rendering'
import {serialize} from 'ts-browser-helpers'
import {uiDropdown, uiFolderContainer, uiSlider, uiToggle} from 'uiconfig.js'
import {shaderUtils} from '../../../utils'
import cameraHelpers from '../../../utils/shaders/cameraHelpers.glsl'
import unpackGbuffer from '../../pipeline/shaders/GBufferPlugin.unpack.glsl'
import temporalAccumulate from '../shaders/temporalAccumulate.glsl'
import atrousFilter from '../shaders/atrousFilter.glsl'
import reflectionPrefilter from '../shaders/reflectionPrefilter.glsl'

// The G-buffer unpack (tNormalDepth, getDepthNormal) and the camera helpers, as threepipe's G-buffer extension and
// <cameraHelpers> give them; <packing> first, which cameraHelpers.glsl then does not include again.
const commonPars = `
#include <packing>
#ifndef THREE_PACKING_INCLUDED
#define THREE_PACKING_INCLUDED
#endif
${cameraHelpers}
${unpackGbuffer}
`

/**
 * Denoises a noisy screen-space signal (rgb + a) over time and space, after SVGF (Schied et al., "Spatiotemporal
 * Variance-Guided Filtering", HPG 2017):
 * 1. temporal accumulation with reprojection (camera matrices; a velocity buffer is not used yet), where the
 *    history survives only on the same surface (tangent plane and normal tests against the last frame's normal-depth);
 * 2. a variance-guided edge-avoiding a-trous filter, strong where the history is short and weak where it is long.
 * Optional: a temporal gradient of the signal (A-SVGF), and a reflection mode for SSR.
 *
 * The shaders are temporalAccumulate.glsl, atrousFilter.glsl and reflectionPrefilter.glsl. The surface the denoiser
 * follows is the texture given to {@link render} as `normalDepth`, in the packing of the G-buffer's depth-normal
 * material: the G-buffer for SSGI and SSR, the glass surfaces for TransmissionPlugin.
 */
@uiFolderContainer('Denoiser')
export class SpatioTemporalDenoiser {
    @uiToggle('Temporal')
    @serialize() temporalEnabled = true

    /**
     * History length cap (frames) while the camera or the scene changes. Longer is smoother, shorter reacts faster.
     */
    @uiSlider('History (motion)', [1, 128], 1)
    @serialize() maxHistory = 16

    /**
     * History length cap (frames) while nothing changes, so a still image converges.
     */
    @uiSlider('History (still)', [1, 1024], 1)
    @serialize() maxHistoryStill = 256

    /**
     * History length (frames) that the motion history keeps on the first still frame. 0 keeps the whole history.
     */
    @uiSlider('History kept on stop', [0, 64], 1)
    @serialize() historyOnStop = 0

    /**
     * Shortens the history where new samples clearly disagree with it. 0 turns it off.
     */
    @uiSlider('Anti-lag', [0, 2], 0.01)
    @serialize() antiLag = 1

    /**
     * Uses the temporal gradient (when the signal provides one) to move and shorten the history. 0 turns it off.
     */
    @uiSlider('Gradient anti-lag', [0, 2], 0.01)
    @serialize() gradientAntiLag = 1

    @uiSlider('Gradient threshold', [0, 0.9], 0.01)
    @serialize() gradientThreshold = 0.1

    /**
     * Reflection mode only: clamps the history to the 3x3 mean +- this many standard deviations of the new samples on
     * changing frames. 0 turns it off.
     */
    @uiSlider('History clamp (reflections)', [0, 4], 0.05)
    @serialize() historyClamp = 1.5

    /**
     * Reflection mode only: shortens the history of glossy reflections in motion by the surface/reflection parallax.
     */
    @uiSlider('Parallax history (reflections)', [0, 32], 0.5)
    @serialize() parallaxHistory = 0

    /**
     * Reflection mode only: blur radius of the raw reflections before the temporal pass on changing frames (x lobe).
     */
    @uiSlider('Prefilter radius (reflections)', [0, 4], 0.05)
    @serialize() prefilterRadius = 0.5

    @uiSlider('Prefilter max radius (reflections)', [0, 0.1], 0.001)
    @serialize() prefilterMaxRadius = 0.03

    /**
     * Reflection mode only: r = hit distance of the reflection rays (view units, 0: no hit), g = roughness. Set before
     * each {@link render}.
     */
    reflectionData?: Texture

    @uiSlider('Spatial iterations', [0, 5], 1)
    @serialize() spatialIterations = 4

    /**
     * Kernel radius of each spatial iteration: 1 is 3x3 (cheaper), 2 is 5x5.
     */
    @uiSlider('Spatial kernel radius', [1, 2], 1)
    @serialize() spatialRadius = 1

    @uiSlider('Luminance tolerance', [0.1, 16], 0.1)
    @serialize() phiLuminance = 4

    @uiSlider('Normal sharpness', [1, 256], 1)
    @serialize() phiNormal = 64

    @uiSlider('Depth tolerance', [0.1, 8], 0.1)
    @serialize() phiDepth = 1

    /**
     * Shows an intermediate buffer instead of the denoised result.
     */
    @uiDropdown('Debug view', ['None', 'Raw', 'Temporal', 'History length', 'Variance'].map((label, value) => ({label, value})))
        debugView = 0

    readonly temporalMaterial: ExtendedShaderMaterial
    readonly atrousMaterial: ExtendedShaderMaterial
    readonly debugMaterial: ExtendedShaderMaterial
    readonly prefilterMaterial?: ExtendedShaderMaterial

    private readonly _quad = new FullScreenQuad()
    private _history: WebGLRenderTarget[] = []
    private _prevNormalDepth?: WebGLRenderTarget
    private _scratch?: WebGLRenderTarget
    private _prefiltered?: WebGLRenderTarget
    private _current = 0
    private _hasHistory = false
    private _lastCameraUuid = ''
    private readonly _lastSize = new Vector2()

    private readonly _prevInverseView = new Matrix4()
    private readonly _prevProjection = new Matrix4()
    private readonly _lastProjectionView = new Matrix4()
    private readonly _prevNearFar = new Vector2()
    private _lastStatic = false

    /**
     * @param _renderer - the renderer, for the targets and the blits
     * @param bufferType - type of the history targets
     * @param sizeMultiplier - size of the targets relative to the render size
     * @param reflection - reflection mode (for SSR); needs {@link reflectionData}
     */
    constructor(private readonly _renderer: RenderManager, public readonly bufferType: TextureDataType = HalfFloatType,
                public readonly sizeMultiplier = 1, public readonly reflection = false) {
        this.temporalMaterial = new ExtendedShaderMaterial({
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
                cameraPositionWorld: {value: null},
                inverseViewMatrix: {value: new Matrix4()},
                lastProjectionViewMatrix: {value: this._lastProjectionView},
                prevInverseViewMatrix: {value: this._prevInverseView},
                prevProjection: {value: this._prevProjection},
                prevCameraNearFar: {value: this._prevNearFar},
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
                ...reflection ? {['REFLECTION_MODE']: 1} : {},
            },
            depthTest: false,
            depthWrite: false,
        }, ['tRaw', 'tHistColor', 'tHistMoments'])
        if (reflection) {
            this.maxHistory = 16
            this.parallaxHistory = 2
            this.historyOnStop = 4
        }

        this.atrousMaterial = new ExtendedShaderMaterial({
            vertexShader: shaderUtils.defaultVertex,
            fragmentShader: commonPars + atrousFilter,
            uniforms: {
                tColor: {value: null},
                tMoments: {value: null},
                tNormalDepth: {value: null},
                screenSize: {value: new Vector2()},
                projection: {value: new Matrix4()},
                cameraNearFar: {value: new Vector2(0.1, 1000)},
                cameraPositionWorld: {value: null},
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
            depthTest: false,
            depthWrite: false,
        }, ['tColor', 'tMoments'])

        this.debugMaterial = new ExtendedShaderMaterial({
            vertexShader: shaderUtils.defaultVertex,
            fragmentShader: `
varying vec2 vUv;
uniform int mode;
uniform float maxHistory;
void main() {
    vec4 c = tColorTexelToLinear(texture2D(tColor, vUv));
    vec4 m = tMomentsTexelToLinear(texture2D(tMoments, vUv));
    if (mode == 3) c = vec4(vec3(m.b / maxHistory), 0.0);
    else if (mode == 4) c = vec4(vec3(sqrt(m.a) * 4.0), 0.0);
    gl_FragColor = c;
}`,
            uniforms: {
                tColor: {value: null},
                tMoments: {value: null},
                mode: {value: 0},
                maxHistory: {value: 16},
            },
            depthTest: false,
            depthWrite: false,
        }, ['tColor', 'tMoments'])

        if (reflection) {
            this.prefilterMaterial = new ExtendedShaderMaterial({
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
                    cameraPositionWorld: {value: null},
                    frameIndex: {value: 0},
                    radiusScale: {value: 1},
                    maxRadius: {value: 16},
                },
                defines: {
                    ['PERSPECTIVE_CAMERA']: 1,
                },
                depthTest: false,
                depthWrite: false,
            }, ['tRaw'])
        }
    }

    private _createTargets() {
        if (this._history.length) return
        const r = this._renderer
        for (let i = 0; i < 2; i++) {
            const t = r.createTarget<WebGLRenderTarget>({
                depthBuffer: false,
                type: this.bufferType,
                sizeMultiplier: this.sizeMultiplier,
                textureCount: 2,
                minFilter: NearestFilter,
                magFilter: NearestFilter,
                generateMipmaps: false,
                colorSpace: LinearSRGBColorSpace,
            })
            t.textures[0].name = 'denoiserHistoryColor' + i
            t.textures[1].name = 'denoiserHistoryMoments' + i
            this._history.push(t)
        }
        this._prevNormalDepth = r.createTarget<WebGLRenderTarget>({
            depthBuffer: false,
            type: UnsignedByteType,
            sizeMultiplier: this.sizeMultiplier,
            minFilter: NearestFilter,
            magFilter: NearestFilter,
            generateMipmaps: false,
            colorSpace: NoColorSpace,
        })
        this._prevNormalDepth.texture.name = 'denoiserPrevNormalDepth'
        // Ping-pong partner of the output in the spatial filter (not the raw target, which can have more textures).
        this._scratch = r.createTarget<WebGLRenderTarget>({
            depthBuffer: false,
            type: this.bufferType,
            sizeMultiplier: this.sizeMultiplier,
            minFilter: NearestFilter,
            magFilter: NearestFilter,
            generateMipmaps: false,
            colorSpace: LinearSRGBColorSpace,
        })
        this._scratch.texture.name = 'denoiserScratch'
        if (this.prefilterMaterial) {
            this._prefiltered = r.createTarget<WebGLRenderTarget>({
                depthBuffer: false,
                type: HalfFloatType,
                sizeMultiplier: this.sizeMultiplier,
                textureCount: 2,
                minFilter: NearestFilter,
                magFilter: NearestFilter,
                generateMipmaps: false,
                colorSpace: LinearSRGBColorSpace,
            })
            this._prefiltered.textures[0].name = 'reflectionPrefiltered'
            this._prefiltered.textures[1].name = 'reflectionPrefilteredData'
        }
        this._hasHistory = false
    }

    /**
     * Clears the history, so the next frame starts without temporal data.
     */
    reset() {
        this._hasHistory = false
    }

    /**
     * Last accumulated (not spatially filtered) signal.
     */
    get historyTexture(): Texture | undefined {
        return this._history[this._current ^ 1]?.textures[0]
    }

    private _draw(renderer: WebGLRenderer, material: Material, target: WebGLRenderTarget) {
        renderer.setRenderTarget(target)
        this._quad.material = material
        this._quad.render(renderer)
    }

    // the camera uniforms (projection, cameraNearFar, cameraPositionWorld) and the size of the signal
    private _setCommon(material: ExtendedShaderMaterial, camera: ICamera, normalDepth: Texture, w: number, h: number) {
        camera.updateShaderProperties(material as any)
        material.uniforms.tNormalDepth.value = normalDepth
        material.uniforms.screenSize?.value.set(w, h)
    }

    /**
     * @param renderer
     * @param raw - noisy input (texture 0)
     * @param output - receives the denoised signal
     * @param normalDepth - this frame's normal-depth texture of the surfaces the signal is on (the G-buffer's
     * packing), copied for the next frame
     * @param camera - the camera that rendered it
     * @param staticFrame - true when nothing changed since the last frame, so no reprojection is needed
     * @param spatial - false skips the spatial filter (the output is the temporal accumulation)
     * @param gradient - temporal gradient of the signal: rgb = change since the last frame in the units of raw, a = level
     * @param useHistory - false ignores the history for this frame (it is written as usual)
     * @returns whether a valid history existed at the start of this frame
     */
    render(renderer: WebGLRenderer, raw: WebGLRenderTarget, output: WebGLRenderTarget, normalDepth: Texture, camera: ICamera,
        staticFrame: boolean, spatial = true, gradient?: Texture, useHistory = true): boolean {
        this._createTargets()
        const lastTarget = renderer.getRenderTarget()
        const cur = this._history[this._current]
        const prev = this._history[this._current ^ 1]
        const prevND = this._prevNormalDepth!

        const w = raw.width, h = raw.height
        if (this._lastSize.x !== w || this._lastSize.y !== h || camera.uuid !== this._lastCameraUuid) {
            this._hasHistory = false
            this._lastSize.set(w, h)
            this._lastCameraUuid = camera.uuid
        }

        // Reflection prefilter, on changing frames only.
        let temporalInput = raw
        let reflectionData = this.reflectionData
        if (this.prefilterMaterial && this._prefiltered && this.prefilterRadius > 0 && !staticFrame && reflectionData) {
            const pu = this.prefilterMaterial.uniforms
            this._setCommon(this.prefilterMaterial, camera, normalDepth, w, h)
            pu.tRaw.value = raw.texture
            pu.tReflectionData.value = reflectionData
            pu.frameIndex.value = this._renderer.totalFrameCount % 4096
            pu.radiusScale.value = this.prefilterRadius
            pu.maxRadius.value = Math.max(1, this.prefilterMaxRadius * this._prefiltered.height)
            this._draw(renderer, this.prefilterMaterial, this._prefiltered)
            temporalInput = this._prefiltered
            reflectionData = this._prefiltered.textures[1]
        }

        // Temporal
        const tm = this.temporalMaterial
        const tu = tm.uniforms
        this._setCommon(tm, camera, normalDepth, w, h)
        tu.tRaw.value = temporalInput.texture
        tu.inverseViewMatrix.value.copy(camera.cameraObject.matrixWorld)
        tu.tHistColor.value = prev.textures[0]
        tu.tHistMoments.value = prev.textures[1]
        tu.tPrevNormalDepth.value = prevND.texture
        const hadHistory = this._hasHistory
        tu.historyValid.value = hadHistory && this.temporalEnabled && useHistory
        tu.staticFrame.value = staticFrame
        tu.maxHistory.value = Math.max(1, staticFrame ? Math.max(this.maxHistory, this.maxHistoryStill) : this.maxHistory)
        tu.historyCap.value = staticFrame && !this._lastStatic && this.historyOnStop > 0 ? this.historyOnStop : 1e9
        this._lastStatic = staticFrame
        tu.antiLag.value = this.antiLag
        tu.tGradient.value = gradient ?? null
        tu.hasGradient.value = !!gradient
        tu.gradientAntiLag.value = this.gradientAntiLag
        tu.gradientThreshold.value = Math.min(0.95, Math.max(0, this.gradientThreshold))
        tu.tReflectionData.value = reflectionData ?? null
        tu.historyClamp.value = this.historyClamp
        tu.parallaxHistory.value = this.parallaxHistory
        this._draw(renderer, tm, cur)

        if (this.debugView > 0) {
            const du = this.debugMaterial.uniforms
            du.mode.value = this.debugView
            du.maxHistory.value = tu.maxHistory.value
            du.tColor.value = (this.debugView === 1 ? raw : cur).texture
            du.tMoments.value = cur.textures[1]
            this._draw(renderer, this.debugMaterial, output)
        } else if (!spatial || this.spatialIterations < 1 || !this._scratch) {
            this._renderer.blit(output, {source: cur.textures[0]})
        } else {
            // Ping-pong between the scratch target and the output, ending on the output.
            const am = this.atrousMaterial
            const au = am.uniforms
            this._setCommon(am, camera, normalDepth, w, h)
            au.tMoments.value = cur.textures[1]
            au.phiLuminance.value = this.phiLuminance
            au.phiNormal.value = this.phiNormal
            au.phiDepth.value = this.phiDepth
            au.tReflectionData.value = reflectionData ?? null
            const radius = this.spatialRadius > 1.5 ? 2 : 1
            if (am.defines.ATROUS_RADIUS !== radius) {
                am.defines.ATROUS_RADIUS = radius
                am.needsUpdate = true
            }
            const n = Math.round(this.spatialIterations)
            let input: WebGLRenderTarget = cur
            for (let i = 0; i < n; i++) {
                const out = (n - 1 - i) % 2 === 0 ? output : this._scratch
                au.stepSize.value = 1 << i
                au.tColor.value = input.textures[0]
                this._draw(renderer, am, out)
                input = out
            }
        }

        // State for the next frame.
        this._renderer.blit(prevND, {source: normalDepth})
        const cam = camera.cameraObject
        this._prevInverseView.copy(cam.matrixWorld)
        this._prevProjection.copy(cam.projectionMatrix)
        this._lastProjectionView.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
        this._prevNearFar.copy(tu.cameraNearFar.value)
        this._current ^= 1
        this._hasHistory = true
        renderer.setRenderTarget(lastTarget)
        return hadHistory
    }

    dispose() {
        const r = this._renderer
        for (const t of this._history) r.disposeTarget(t as any)
        if (this._prevNormalDepth) r.disposeTarget(this._prevNormalDepth as any)
        if (this._scratch) r.disposeTarget(this._scratch as any)
        if (this._prefiltered) r.disposeTarget(this._prefiltered as any)
        this._prefiltered = undefined
        this._history = []
        this._prevNormalDepth = undefined
        this._scratch = undefined
        this._hasHistory = false
        this.temporalMaterial.dispose()
        this.atrousMaterial.dispose()
        this.debugMaterial.dispose()
        this.prefilterMaterial?.dispose()
        this._quad.dispose()
    }
}
