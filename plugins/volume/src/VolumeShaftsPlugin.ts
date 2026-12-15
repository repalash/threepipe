import {
    Color,
    ExtendedShaderPass,
    HalfFloatType,
    ICamera,
    IPassID,
    IPipelinePass,
    IRenderManager,
    IScene,
    IWebGLRenderer,
    LinearFilter,
    LinearMipmapLinearFilter,
    MaterialExtension,
    Matrix3,
    Matrix4,
    onChange,
    PipelinePassPlugin,
    RGBAFormat,
    serialize,
    shaderReplaceString,
    ThreeViewer,
    uiFolderContainer,
    uiSlider,
    Vector2,
    Vector3,
    Vector4,
    WebGLRenderTarget,
} from 'threepipe'
import {findShadowLight, lightDirectionInWorld} from './lighting'
import type {VolumeObject} from './VolumeObject'
import {VolumeKernel} from './derived/VolumeKernel'
import {opacityKernelGLSL, opacityUniforms, setOpacityProgram, setOpacityUniforms} from './derived/opacityParams'
import type {LightCache} from './derived/LightCache'

// Cloud Lab (lovisdotio/cloud-lab, MIT), engine/trace.glsl `integrate`: the camera transmittance through the cloud and
// the distance of the cloud along the ray (`travel = first + T * limit`, the air before it), then the shafts: the air
// along the ray sampled toward the sun through the light cache, the shadowed length (`path`). At half the resolution,
// with fewer steps than the march, through the volume's hooks (its motion, `volWarp`, and its detail, `volSample`) as
// the march reads it: the openings of the cloud make the beams.
const airKernel = /* glsl */`
${opacityKernelGLSL}
uniform highp sampler3D uCache;
uniform mat4 uToTexture;      // world to the volume's texture coordinate
uniform mat4 uInvViewProj;
uniform vec3 uEye;
uniform mat3 uToUnits;        // a vector in texture coordinates to opacity unit distances
uniform vec3 uSunTex;         // one world unit toward the sun, in texture coordinates
uniform float uKm;            // km per world unit
uniform float uLimit;         // the air behind the cloud, world units (Cloud Lab's limit)
uniform float uMaxLength;     // the longest air path, world units (Cloud Lab's 23 km)
uniform float uNearFade;      // VolumeMaterial.nearFade, world units: the march thins the volume next to the camera
uniform float uFrame;
// interleaved gradient noise, a new offset each frame (averaged by ProgressivePlugin or TemporalAAPlugin)
float airNoise(vec2 p) {
    p += 5.588238 * mod(uFrame, 64.0);
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}
// the segment of a ray (origin o, direction d) inside the unit cube, in units of d; empty when x >= y
vec2 airBox(vec3 o, vec3 d) {
    vec3 inv = 1.0 / mix(vec3(1e-9), d, step(vec3(1e-9), abs(d)));
    vec3 a = -o * inv, b = (vec3(1.0) - o) * inv;
    vec3 lo = min(a, b), hi = max(a, b);
    return vec2(max(0.0, max(lo.x, max(lo.y, lo.z))), min(hi.x, min(hi.y, hi.z)));
}
vec4 kernel(ivec3 p) {
    vec2 uv = (vec2(p.xy) + 0.5) / vec2(uOutputSize.xy);
    vec4 far = uInvViewProj * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
    vec3 rd = normalize(far.xyz / far.w - uEye);
    float jitter = airNoise(vec2(p.xy));
    vec3 o = (uToTexture * vec4(uEye, 1.0)).xyz;
    vec3 d = mat3(uToTexture) * rd;   // texture coordinates per world unit along the ray
    vec2 hit = airBox(o, d);
    float T = 1.0, first = 0.0;
    if (hit.x < hit.y) {
        float dt = (hit.y - hit.x) / float(AIR_STEPS);
        float units = length(uToUnits * d) * dt;
        for (int i = 0; i < AIR_STEPS; i++) {
            float t = hit.x + (float(i) + jitter) * dt;
            float a = volOpacity(volWarp(o + d * t));
            // the near fade of the march (Cloud Lab computes its T and first from the faded extinction too)
            if (uNearFade > 0.0) a *= smoothstep(0.114 * uNearFade, uNearFade, t);
            float w = T * (1.0 - exp(-volOpticalDepth(a, units)));
            first += w * t;
            T -= w;
            if (T < 0.004) break;
        }
    }
    T *= smoothstep(0.004, 0.008, T);
    float len = min(uMaxLength, first + T * uLimit);
    float occluded = 0.0;
    for (int i = 0; i < SHAFT_SAMPLES; i++) {
        vec3 q = o + d * (len * (float(i) + jitter) / float(SHAFT_SAMPLES));
        vec2 toSun = airBox(q, uSunTex);
        if (toSun.x >= toSun.y) continue;
        float visibility = textureLod(uCache, volWarp(q + uSunTex * toSun.x), 0.0).r;
        occluded += (1.0 - visibility * visibility) * exp(-0.093 * toSun.x * uKm);
    }
    float path = occluded * len / float(SHAFT_SAMPLES);
    return vec4(T, len * uKm, path * uKm, 1.0);
}
`

// Cloud Lab, engine/trace.glsl, after `integrate`: the shadowed air darkens the image, the lit air scatters sunlight
// toward the eye, most looking at the sun. Linear, before the accumulation and the tone mapping.
const shaftsFrag = /* glsl */`
varying vec2 vUv;
uniform sampler2D tAir;           // r: camera transmittance, g: the air length, b: its shadowed length (km)
uniform vec3 uSunWorld;           // toward the sun, world, unit
uniform vec3 uSunColor;           // the sun's radiance (Cloud Lab's direct)
uniform vec3 uEye;
uniform mat4 uInvViewProj;
uniform float uRays;
uniform float uHaze;
void main() {
    vec4 color = tDiffuseTexelToLinear(texture2D(tDiffuse, vUv));
    vec4 far = uInvViewProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
    vec3 rd = normalize(far.xyz / far.w - uEye);
    vec3 air = texture2D(tAir, vUv).rgb;
    float path = air.b;
    float strength = uRays * uHaze * path;
    float forward = pow(max(0.0, dot(rd, uSunWorld)), 8.0);
    color.rgb *= exp(-min(1.37, strength * (0.079 + forward * 0.103) * (0.66 + 0.34 * air.r)));
    color.rgb += uSunColor * uRays * uHaze * (0.0003 + 0.0056 * forward) * max(0.0, air.g - path) * exp(-0.086 * path);
    gl_FragColor = color;
    #include <colorspace_fragment>
}
`

const shaftsVert = /* glsl */`
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

// Cloud Lab, engine/index.mjs `lightShafts` (its finishing pass): beams from the sun through the openings of the
// cloud, read from the camera transmittance (blurred by its mips), added on the display image as Cloud Lab does
// (`image + beams * (1 - image)`, on the gamma encoded colour), after the tone mapping.
const beamsPars = /* glsl */`
uniform sampler2D tVolumeAir;
uniform vec2 uBeamsEmitter;       // the sun on the screen, 0 to 1
uniform vec3 uBeamsColor;         // 0: no beams
uniform float uBeamsLod;          // mip of tVolumeAir for Cloud Lab's level at full resolution
uniform vec2 uBeamsResolution;
vec3 volumeBeams(vec2 uv, float noise) {
    vec2 ray = uBeamsEmitter - uv;
    float r = length(ray * vec2(uBeamsResolution.x / uBeamsResolution.y, 1.0));
    if (uBeamsColor.r + uBeamsColor.g + uBeamsColor.b <= 0.0 || r > 0.96) return vec3(0.0);
    float stop = min(0.99, 0.41 / max(r, 0.001));
    float flux = 0.0;
    for (int i = 0; i < 22; i++) {
        float t = (float(i) + noise) / 22.0;
        vec2 p = uv + ray * (t * stop);
        float aperture = textureLod(tVolumeAir, p, uBeamsLod).r;
        float base = textureLod(tVolumeAir, p, uBeamsLod + 4.0).r;
        flux += max(0.0, aperture - 0.83 * base) * (0.4 + t);
    }
    return uBeamsColor * (flux / 22.0) * exp(-4.6 * r) * (1.0 - smoothstep(0.68, 0.96, r));
}
vec3 volumeBeamsEncode(vec3 c) {
    c = max(c, 0.0);
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}
vec3 volumeBeamsDecode(vec3 c) {
    return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}
`

const beamsPatch = /* glsl */`
{
    float beamsNoise = fract(52.982 * fract(dot(gl_FragCoord.yx, vec2(0.06711056, 0.00583715))));
    vec3 beamsImage = volumeBeamsEncode(diffuseColor.rgb);
    beamsImage += volumeBeams(vUv, beamsNoise) * (1.0 - min(beamsImage, 1.0));
    diffuseColor.rgb = volumeBeamsDecode(beamsImage);
}
`

/**
 * The half resolution air of {@link VolumeShaftsPlugin}: the camera transmittance through the volume, the length of
 * air before it and the shadowed share of that, made each frame before the shafts are drawn.
 */
export class VolumeShaftsPass extends ExtendedShaderPass implements IPipelinePass<'volumeShafts'> {
    readonly passId = 'volumeShafts'
    after: IPassID[] = ['render']
    // before the accumulation, which averages its noise, and the image effects
    before: IPassID[] = ['progressive', 'taa', 'bloom', 'screen']
    required: IPassID[] = ['render']

    readonly air: VolumeKernel
    airTarget?: WebGLRenderTarget
    /**
     * Set before each frame: false draws nothing (no cloud or no sun), the image passes on unchanged.
     */
    active = false

    constructor(samples = 16, airSteps = 48) {
        super({
            vertexShader: shaftsVert,
            fragmentShader: shaftsFrag,
            uniforms: {
                tDiffuse: {value: null},
                tAir: {value: null},
                uSunWorld: {value: new Vector3()},
                uSunColor: {value: new Color()},
                uEye: {value: new Vector3()},
                uInvViewProj: {value: new Matrix4()},
                uRays: {value: 1},
                uHaze: {value: 1},
            },
        }, 'tDiffuse')
        this.air = new VolumeKernel({
            name: 'VolumeShaftsAir',
            fragment: airKernel,
            defines: {SHAFT_SAMPLES: samples, AIR_STEPS: airSteps},
            uniforms: {
                ...opacityUniforms(),
                uCache: {value: null},
                uToTexture: {value: new Matrix4()},
                uInvViewProj: {value: new Matrix4()},
                uEye: {value: new Vector3()},
                uToUnits: {value: new Matrix3()},
                uSunTex: {value: new Vector3()},
                uKm: {value: 1},
                uLimit: {value: 1},
                uMaxLength: {value: 23},
                uNearFade: {value: 0},
                uFrame: {value: 0},
            },
        })
    }

    render(renderer: IWebGLRenderer, writeBuffer?: WebGLRenderTarget | null, readBuffer?: WebGLRenderTarget, deltaTime?: number, maskActive?: boolean) {
        // nothing to draw: no swap, the next pass reads the same buffer
        this.needsSwap = this.enabled && this.active && !!this.airTarget
        if (!this.needsSwap) return
        this.air.run(renderer, this.airTarget!)
        this.material.uniforms.tAir.value = this.airTarget!.texture
        super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive)
    }

    dispose() {
        this.air.dispose()
        super.dispose()
    }
}

/**
 * Light shafts around a cloud ({@link VolumeMaterial.lightModel} `'cloud'`), as Cloud Lab draws them
 * (lovisdotio/cloud-lab, MIT): along each view ray, the air in the cloud's shadow (read from its {@link LightCache})
 * darkens the image and the lit air scatters sunlight toward the eye, most when looking toward the sun ({@link rays},
 * {@link haze}); and beams from the sun through the openings of the cloud, on the display image ({@link beams}). The
 * air is traced at half resolution, through the volume's motion (`volWarp`, as {@link CloudDetailExtension} moves it).
 * A pass after the scene, before the accumulation (which averages its noise) and the image effects, and an extension
 * of the screen pass after the tone mapping. One volume: {@link volume}, else the first volume with a cloud light.
 * For perspective cameras (the rays start at the eye). Meshes do not cut the shafts yet (no depth is read).
 *
 * @category Plugins
 */
@uiFolderContainer('Volume Shafts')
export class VolumeShaftsPlugin extends PipelinePassPlugin<VolumeShaftsPass, 'volumeShafts'> {
    readonly passId = 'volumeShafts'
    public static readonly PluginType = 'VolumeShaftsPlugin'

    /**
     * The volume whose shadow makes the shafts; undefined: the first volume with a cloud light.
     */
    volume?: VolumeObject

    /**
     * Strength of the shafts and beams (Cloud Lab's `rays`, 0 to 3).
     */
    @uiSlider('Rays', [0, 3], 0.01)
    @onChange(VolumeShaftsPlugin.prototype.setDirty)
    @serialize() rays = 1

    /**
     * Density of the air for the shafts (Cloud Lab's `haze` times the light's `mist`, 0 to 2.5).
     */
    @uiSlider('Haze', [0, 2.5], 0.01)
    @onChange(VolumeShaftsPlugin.prototype.setDirty)
    @serialize() haze = 1

    /**
     * Strength of the beams through the openings, a screen effect (Cloud Lab's `haze` times the light's `halo`, 0 to
     * 3); 0 removes them from the screen pass.
     */
    @uiSlider('Beams', [0, 3], 0.01)
    @onChange(VolumeShaftsPlugin.prototype.setDirty)
    @serialize() beams = 1

    /**
     * Kilometres per world unit: the constants are Cloud Lab's, per km. 1 for scenes in km (the clouds of
     * `generateCloudVolume`), 0.001 for scenes in metres.
     */
    @serialize() kmPerUnit = 1

    /**
     * The longest air path along a view ray, in km (Cloud Lab's 23).
     */
    @serialize() maxDistance = 23

    constructor(enabled = true) {
        super()
        this.enabled = enabled
    }

    protected _createPass() {
        return new VolumeShaftsPass()
    }

    // the beams, in the screen pass after the tone mapping (TonemapPlugin's priority is -100)
    private _beamsUniforms = {
        tVolumeAir: {value: null as any},
        uBeamsEmitter: {value: new Vector2(0.5, 0.5)},
        uBeamsColor: {value: new Color(0, 0, 0)},
        uBeamsLod: {value: 0},
        uBeamsResolution: {value: new Vector2(1, 1)},
    }
    private _beamsOn() {
        return !this.isDisabled() && this.beams > 0
    }
    private _beamsWere = false
    readonly beamsExtension: MaterialExtension = {
        priority: -110,
        extraUniforms: this._beamsUniforms,
        parsFragmentSnippet: () => this._beamsOn() ? beamsPars : '',
        shaderExtender: (shader) => {
            if (!this._beamsOn()) return
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#glMarker', '\n' + beamsPatch + '\n', {prepend: true})
        },
        computeCacheKey: () => this._beamsOn() ? '1' : '0',
        isCompatible: () => true,
    }

    // the screen pass compiles again only when the beams are switched on or off
    private _beamsChanged() {
        // setDirty runs while the decorated fields are set in the constructor, before this one exists
        if (!this.beamsExtension) return
        const on = this._beamsOn()
        if (on !== this._beamsWere) {
            this._beamsWere = on
            this.beamsExtension.setDirty?.()
            this._viewer?.renderManager.screenPass.setDirty()
        }
    }

    setDirty() {
        super.setDirty()
        this._beamsChanged()
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        viewer.renderManager.screenPass.material.registerMaterialExtensions([this.beamsExtension])
        this._beamsWere = this._beamsOn()
    }

    onRemove(viewer: ThreeViewer) {
        viewer.renderManager.screenPass.material.unregisterMaterialExtensions([this.beamsExtension])
        if (this._pass?.airTarget) viewer.renderManager.disposeTarget(this._pass.airTarget)
        if (this._pass) this._pass.airTarget = undefined
        super.onRemove(viewer)
    }

    private _cloudVolume(): VolumeObject | undefined {
        if (this.volume) return this.volume
        let found: VolumeObject | undefined
        this._viewer?.scene.traverseVisible((o: any) => {
            if (!found && o.isVolumeObject && o.material?._cloudLight?.()) found = o
        })
        return found
    }

    private _airTarget(rm: IRenderManager) {
        const pass = this._pass!
        if (!pass.airTarget) {
            const t = (rm as any).createTarget({sizeMultiplier: 0.5, type: HalfFloatType, format: RGBAFormat, depthBuffer: false}) as WebGLRenderTarget
            t.texture.name = 'volume-shafts-air'
            t.texture.minFilter = LinearMipmapLinearFilter
            t.texture.magFilter = LinearFilter
            t.texture.generateMipmaps = true
            pass.airTarget = t
        }
        return pass.airTarget
    }

    private _toTexture = new Matrix4()
    private _m = new Matrix4()
    private _invViewProj = new Matrix4()
    private _v4 = new Vector4()
    private _m3 = new Matrix3()

    protected _beforeRender(scene?: IScene, camera?: ICamera, renderManager?: IRenderManager): boolean {
        const beams = this._beamsUniforms
        beams.uBeamsColor.value.setRGB(0, 0, 0)
        if (this._pass) this._pass.active = false
        if (!super._beforeRender(scene, camera, renderManager) || !this._pass || !camera || !scene || !renderManager) return false
        const o = this._cloudVolume()
        const m = o?.material as any
        const derived = m?._derived
        const lc = o && derived?._lightCaches?.get(o) as LightCache | undefined
        const found = o && findShadowLight(scene as any, camera as any)
        const params = lc?.params
        // nothing to draw: the pass stays enabled (so this runs each frame) and passes the image on
        if (!o || !lc?.texture || !params || !found || this.rays <= 0) return false
        const pass = this._pass
        const air = pass.air
        const u = air.uniforms
        const target = this._airTarget(renderManager)
        // the voxel model of the volume as drawn: with the hooks of its extensions (lightingKernels 'base' too)
        const p = {...params, extensions: derived._drawnExtensions() as MaterialExtension[]}
        setOpacityProgram([air], p)
        setOpacityUniforms(u, p)
        // world to texture: the box is centred on the object, of its geometry's size, slanted by its shear
        o.updateWorldMatrix(true, false)
        const box = derived._boxSize(o) as Vector3
        this._toTexture.copy(o.matrixWorld)
            .multiply(this._m.setFromMatrix3(m._boxShear(o)))
            .multiply(this._m.makeScale(box.x, box.y, box.z))
            .multiply(this._m.makeTranslation(-0.5, -0.5, -0.5))
            .invert()
        u.uToTexture.value.copy(this._toTexture)
        const sun = lightDirectionInWorld(found.light, o)
        // one world unit along the sun, in texture coordinates (the linear part)
        u.uSunTex.value.copy(sun).applyMatrix4(this._m.copy(this._toTexture).setPosition(0, 0, 0))
        u.uCache.value = lc.texture
        // a texture vector to opacity units: the texture's size in them, slanted by the shear
        const toUnits = u.uToUnits.value as Matrix3
        toUnits.set(params.sourceSize[0] * params.unitScale[0], 0, 0, 0, params.sourceSize[1] * params.unitScale[1], 0, 0, 0, params.sourceSize[2] * params.unitScale[2])
        if (params.shear) toUnits.premultiply(this._m3.fromArray(params.shear))
        camera.updateMatrixWorld()
        const eye = new Vector3().setFromMatrixPosition(camera.matrixWorld)
        u.uEye.value.copy(eye)
        this._invViewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert()
        u.uInvViewProj.value.copy(this._invViewProj)
        const km = this.kmPerUnit > 0 ? this.kmPerUnit : 1
        u.uKm.value = km
        u.uMaxLength.value = this.maxDistance / km
        // Cloud Lab's limit: the air to a little past the cloud's centre
        const centre = new Vector3().setFromMatrixPosition(o.matrixWorld)
        const span = box.clone().multiply(new Vector3().setFromMatrixScale(o.matrixWorld)).length()
        u.uLimit.value = Math.max(eye.distanceTo(centre) + 0.54 * span, 1 / km)
        u.uFrame.value = renderManager.totalFrameCount ?? 0
        // as the march draws it: composite mode only
        u.uNearFade.value = m.mode === 'composite' ? m.nearFade ?? 0 : 0

        const s = pass.material.uniforms
        s.uSunWorld.value.copy(sun)
        const l = found.light as any
        s.uSunColor.value.copy(l.color).multiplyScalar((l.intensity ?? 1) / (4 * Math.PI))
        s.uEye.value.copy(eye)
        s.uInvViewProj.value.copy(this._invViewProj)
        s.uRays.value = this.rays
        s.uHaze.value = this.haze

        // the beams: from where the sun is on the screen, fading out at its edges (Cloud Lab's emitter and energy)
        beams.tVolumeAir.value = target.texture
        const v = this._v4.set(sun.x, sun.y, sun.z, 0).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix)
        if (this.beams > 0 && v.w > 1e-6) {
            const ex = (v.x / v.w) * 0.5 + 0.5, ey = (v.y / v.w) * 0.5 + 0.5
            beams.uBeamsEmitter.value.set(ex, ey)
            const edge = Math.min(ex, ey, 1 - ex, 1 - ey)
            const energy = Math.min(1, Math.max(0, edge * 8)) * this.rays * this.beams
            const c = s.uSunColor.value
            beams.uBeamsColor.value.setRGB(Math.sqrt(c.r), Math.sqrt(c.g), Math.sqrt(c.b)).multiplyScalar(energy * 1.54)
        }
        const h = target.height || 1
        const full = h / 0.5
        beams.uBeamsLod.value = Math.max(0, Math.min(3, Math.log2(full * 0.0018)) - Math.log2(full / h))
        beams.uBeamsResolution.value.set(target.width, target.height)
        pass.active = true
        return true
    }
}
