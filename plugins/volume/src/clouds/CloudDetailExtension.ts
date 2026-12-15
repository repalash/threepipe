import {Data3DTexture, IMaterial, IUniform, LinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector3} from 'threepipe'
import type {VolumeMaterialExtension} from '../VolumeMaterial'
import {CLOUD_NOISE_SIZE, cloudCommonGLSL, cloudForms, CloudFormName, cloudNoiseTile} from './cloudLab'

let _cells: Data3DTexture | undefined

/**
 * Cloud Lab's noise tile ({@link cloudNoiseTile}) as a 3D texture with repeat wrapping, made once and shared.
 */
export function cloudNoiseTexture(): Data3DTexture {
    if (_cells) return _cells
    const t = new Data3DTexture(cloudNoiseTile(), CLOUD_NOISE_SIZE, CLOUD_NOISE_SIZE, CLOUD_NOISE_SIZE)
    t.format = RGBAFormat
    t.type = UnsignedByteType
    t.minFilter = t.magFilter = LinearFilter
    t.wrapS = t.wrapT = t.wrapR = RepeatWrapping
    t.name = 'cloud-noise'
    t.needsUpdate = true
    _cells = t
    return t
}

/**
 * GLSL of Cloud Lab's render-time detail (engine/trace.glsl `advect` and `boundary`), as the volume hooks `volWarp`
 * (the motion of the content) and `volSample` (the erosion near the surface, finer than the grid).
 */
export const cloudDetailGLSL = /* glsl */`
${cloudCommonGLSL}
uniform float uCloudTime;   // seconds, times the wind
uniform vec3 uCloudFlow;    // shear, lift, swirl
uniform float uCloudFine;   // 1: the finest octave of the erosion
// a three.js box coordinate (z toward the viewer) to km in Cloud Lab's coordinates (z away from it), and back
vec3 cloudKm(vec3 uvw) { return cloudWorld(vec3(uvw.xy, 1.0 - uvw.z)); }
vec3 cloudUvw(vec3 p) { vec3 c = cloudCoord(p); return vec3(c.xy, 1.0 - c.z); }

// The motion: a point is read from where the flow brings it (backward along a sheared streamline), at three scales;
// no fluid solver. Isolated clouds taper the displacement to nothing at the walls of the box.
vec3 cloudAdvect(vec3 p) {
    float h = cloudCoord(p).y;
    float seconds = uCloudTime;
    float t = seconds * 0.018;
    vec3 q = p;
    float drift = cloudBlanket() ? t * 1.6 : sin(t) * 0.84;
    q.x -= uCloudFlow.x * drift * (0.1 + h * h);
    float spin = uCloudFlow.z * (uCloudKind == 6 ? 0.74 : 0.23) * sin(t * 0.86) * (0.4 + 0.7 * h);
    if (uCloudKind == 6) spin += 0.074 * sin(0.007 * seconds + p.y * 0.25);
    q.xz = mat2(cos(spin), -sin(spin), sin(spin), cos(spin)) * q.xz;
    vec4 w = cloudNoise3(q * 0.126 + seconds * vec3(-0.0011, -0.00053, 0.00034));
    float billow = sin(t * 1.27 + 0.54 * q.x + 0.75 * q.z) - sin(0.54 * q.x + 0.75 * q.z);
    float layer = uCloudKind == 3 ? 0.33 : uCloudKind == 4 ? -0.52 : 1.0;
    q.y -= layer * uCloudFlow.y * (0.22 * sin(t * 1.67) * (0.5 + w.r) + 0.142 * billow) * smoothstep(0.05, 0.52, h);
    q += cloudTextureStrength() * (0.174 + 0.21 * uCloudFlow.z * sin(0.68 * t)) * (w.rgb - 0.5);
    q.x += 0.09 * sin(0.017 * seconds + 0.8 * p.y);
    if (cloudBlanket()) q.y += 0.34 * sin(q.x * 0.43 + q.z * 0.13 + seconds * 0.002);
    vec3 edge = abs(cloudCoord(p) - 0.5);
    float wall = cloudBlanket() ? edge.y : max(max(edge.x, edge.y), edge.z);
    return mix(q, p, smoothstep(0.396, 0.499, wall));
}

// The erosion: two or three octaves of the noise on the distance near the surface, moving slowly at their own speeds
float cloudBoundary(vec3 p, float d, bool fine) {
    vec3 scroll = uCloudTime * vec3(-0.0031, -0.0018, 0.00048);
    if (uCloudKind == 2) {
        p.y -= 0.24 * sin(0.75 * p.x + 0.48 * p.z + uCloudOffset.z * 4.0) + 0.13 * p.x - 0.019 * p.x * p.x;
        p *= vec3(0.082, 1.73, 0.62);
    }
    vec4 a = cloudNoise3(p * 1.48 + scroll);
    vec4 b = cloudNoise3(p * 3.84 + 0.047 * (a.brg - 0.5) + scroll * 1.72);
    float ripple = 0.207 * cloudCell(a) + 0.101 * (a.r - 0.5) + 0.096 * cloudCell(b);
    if (fine) {
        vec4 c = cloudNoise3(p * 9.5 + 0.052 * (b.rab - 0.5) + scroll * 2.96);
        ripple += 0.052 * cloudCell(c) + 0.029 * (c.r - 0.5);
    }
    return d + uCloudErosion * ripple * cloudTextureStrength();
}

vec3 volWarp(vec3 uvw) {
    return cloudUvw(cloudAdvect(cloudKm(uvw)));
}

// the stored value is the field plus 0.5 (generateCloudVolume); clear air far from a cloud and the inside are kept.
// volSampleDetail (classify.glsl): the cloud light's taps toward the sun read as Cloud Lab's scatter does, the first
// with the coarse erosion close to the surface (only when the fine octave is on, Cloud Lab's quality above 0), the
// second the stored field
float volSample(vec3 uvw) {
    float v = volReconstruct(volumeMap, uvw);
    float d = v - 0.5;
    if (volSampleDetail <= 0.0) return v;
    if (volSampleDetail < 1.0) return uCloudFine > 0.5 && abs(d) < 0.28 ? cloudBoundary(cloudKm(uvw), d, false) + 0.5 : v;
    float skirt = 0.15 * cloudTextureStrength() * min(1.48, uCloudErosion * 0.74);
    if (d < -skirt - 0.016 || d >= 0.39) return v;
    return cloudBoundary(cloudKm(uvw), d, uCloudFine > 0.5) + 0.5;
}
`

/**
 * What {@link generateCloudVolume} made a cloud from, for {@link CloudDetailExtension}.
 */
export interface CloudLabInfo {
    form: CloudFormName
    seed: number
    erosion: number
    /** The offset of the noise for the seed. */
    offset: [number, number, number]
}

/**
 * Cloud Lab's render-time detail for a cloud made by {@link generateCloudVolume} (lovisdotio/cloud-lab, MIT): the
 * erosion near the surface, finer than the voxels (two or three octaves of its noise added to the distance, 5 m features
 * on a 72 m grid), and the motion of the cloud ({@link time}, {@link wind}, {@link shear}, {@link lift}, {@link swirl}),
 * which moves its light with it. A material extension: it replaces the volume hooks `volSample` and `volWarp`; the
 * lighting fields are built from the stored cloud (`lightingKernels: 'base'`), as Cloud Lab's light cache is.
 *
 * Empty space skipping is off with it (the detail and the motion change what is empty): use a higher sampling rate
 * instead, as Cloud Lab steps every 45 m (`samplingRate` 1.6 for its 72 m voxels).
 *
 * ```ts
 * const data = generateCloudVolume(renderer, {form: 'cumulus', seed: 18})
 * const cloud = new VolumeObject(data)
 * applyCloudMaterial(cloud.material, 'cumulus')
 * const detail = new CloudDetailExtension(data.cloudLab)
 * cloud.material.registerMaterialExtensions([detail])
 * viewer.addEventListener('preFrame', e => { detail.time += e.deltaTime / 1000; viewer.setDirty() })
 * ```
 *
 * @category Procedural
 */
export class CloudDetailExtension implements VolumeMaterialExtension {
    readonly isCloudDetailExtension = true
    readonly uuid = 'CloudDetailExtension'
    readonly lightingKernels = 'base' as const
    readonly extraDefines = {VOL_CUSTOM_SAMPLE: 1, VOL_CUSTOM_WARP: 1}
    readonly parsFragmentSnippet = cloudDetailGLSL
    readonly computeCacheKey = 'CloudDetailExtension'

    /**
     * Seconds of the cloud's motion (Cloud Lab's time); the motion runs at {@link wind} times it.
     */
    time = 0
    /**
     * Speed of the motion: 0 freezes it (the detail stays), about 0 to 24.
     */
    wind = 1
    /**
     * Signed horizontal transport, stronger at the top, about -2 to 2.
     */
    shear = 0.36
    /**
     * Convection, about 0 to 2.
     */
    lift = 0.55
    /**
     * Rotation and small eddies, about 0 to 2.
     */
    swirl = 0.32
    /**
     * Edge breakup and porosity (also used to make the cloud), about 0.25 to 2.2.
     */
    erosion: number
    /**
     * The finest octave of the erosion (Cloud Lab's quality 1 and 2). Off is a little faster.
     */
    fine = true
    /**
     * The cloud form and the noise offset of its seed.
     */
    form: CloudFormName
    offset: [number, number, number]

    readonly extraUniforms: Record<string, IUniform>

    constructor(cloud: Partial<CloudLabInfo> = {}) {
        this.form = cloud.form ?? 'cumulus'
        this.offset = cloud.offset ?? [0, 0, 0]
        this.erosion = cloud.erosion ?? 1.38
        this.extraUniforms = {
            uCloudCells: {value: cloudNoiseTexture()},
            uCloudSpan: {value: new Vector3()},
            uCloudOrigin: {value: new Vector3()},
            uCloudOffset: {value: new Vector3()},
            uCloudErosion: {value: 1},
            uCloudKind: {value: 0},
            uCloudTime: {value: 0},
            uCloudFlow: {value: new Vector3()},
            uCloudFine: {value: 1},
        }
        this.updateUniforms()
    }

    /**
     * How far the detail can change the stored cloud now, so empty space skipping stays on with it. The erosion moves
     * the field by at most the sum of its octaves' weights times the erosion (the noise is 0 to 1, `cloudCell` within
     * -0.485 and 0.515). The motion reads a point at most the sum of its terms away at the current time (the drift, the
     * turn about the centre, the lift, the noise warp, the sway; each with the bound of its sine at this time), so the
     * march skips by the motion of this frame, not the largest over all time. A deck (stratocumulus, sea) drifts without
     * end: no bound.
     */
    skipBounds = (): {value: number, offset: [number, number, number]} | undefined => {
        const f = cloudForms[this.form]
        if (f.kind === 5 || f.kind === 7) return undefined
        const strength = f.kind === 3 ? 0.132 : f.kind === 2 ? 0.55 : f.kind === 4 ? 0.305 : 1
        const ripple = 0.207 * 0.515 + 0.101 * 0.5 + 0.096 * 0.515 + (this.fine ? 0.052 * 0.515 + 0.029 * 0.5 : 0)
        const value = Math.abs(this.erosion) * strength * ripple
        // as cloudAdvect, with h (0 to 1) at its largest
        const t = this.time * this.wind * 0.018
        const abs = Math.abs, sin = (x: number) => abs(Math.sin(x))
        const drift = abs(this.shear) * 0.84 * sin(t) * 1.1
        const angle = abs(this.swirl) * (f.kind === 6 ? 0.74 : 0.23) * sin(t * 0.86) * 1.1 + (f.kind === 6 ? 0.074 : 0)
        const radius = 0.5 * Math.hypot(f.span[0], f.span[2]) + drift
        const turn = 2 * Math.sin(Math.min(Math.PI, angle) / 2) * radius
        // sin(a + b) - sin(b) is at most 2 |sin(a / 2)|
        const lift = abs(this.lift) * (f.kind === 4 ? 0.52 : 1) * (0.22 * sin(t * 1.67) * 1.5 + 0.142 * 2 * sin(t * 1.27 / 2))
        const warp = strength * (0.174 + 0.21 * abs(this.swirl) * sin(0.68 * t)) * 0.5
        const km = [drift + turn + warp + 0.09, lift + warp, turn + warp]
        return {value, offset: [km[0] / f.span[0], km[1] / f.span[1], km[2] / f.span[2]]}
    }

    isCompatible(material: IMaterial) {
        return !!(material as any).isVolumeMaterial
    }

    /**
     * Copies the settings into the uniforms; also done before each draw.
     */
    updateUniforms() {
        const f = cloudForms[this.form]
        const u = this.extraUniforms
        u.uCloudSpan.value.fromArray(f.span)
        u.uCloudOrigin.value.set(0, f.center, 0)
        u.uCloudOffset.value.fromArray(this.offset)
        u.uCloudErosion.value = this.erosion
        u.uCloudKind.value = f.kind
        u.uCloudTime.value = this.time * this.wind
        u.uCloudFlow.value.set(this.shear, this.lift, this.swirl)
        u.uCloudFine.value = this.fine ? 1 : 0
    }

    onObjectRender = () => this.updateUniforms()
}
