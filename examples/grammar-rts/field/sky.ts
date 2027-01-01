import {BackSide, Color, type ICamera, Mesh, ShaderMaterial, SphereGeometry, Vector3} from 'threepipe'
import {UNDER} from '../looklab/style.js'
import {YEAR} from '../motion/year.js'

// The sky behind the land: its colour from the horizon up by the hour, soft clouds that go with the wind, a glow where the sun goes
// down, stars. (The hours' colours after procedural-island-skills, MIT, Copyright (c) 2026 Proyecto 26; its stars small, so that they are not snow.)

/** hour: low over the horizon, high above, the glow about the sun */
const HOURS: [hour: number, low: string, high: string, glow: string][] = [
    [0, '#26366f', '#0d1738', '#2b3f68'], [4.4, '#2a3a74', '#101b42', '#4a4a78'], [5.4, '#8a7fa6', '#33539a', '#f3a26a'], [6.6, '#ecc4b4', '#4a8ad8', '#ffc98a'], [9, '#a4d2f4', '#2f7fe0', '#fff0cf'],
    [15, '#a0cff4', '#2c7bdf', '#f6eed8'], [17.2, '#ecc8b0', '#4a86d4', '#ffc27c'], [18.4, '#dd9f92', '#55619f', '#ffa564'], [19.2, '#7f6a9c', '#263473', '#c8747a'], [20.2, '#2c3c78', '#111c46', '#54508a'], [24, '#26366f', '#0d1738', '#2b3f68'],
]
const BY_DAY = [new Color(0.62, 0.78, 0.94), new Color(0.20, 0.42, 0.82)]
export class Sky {
    readonly mesh: Mesh
    readonly low = new Color()
    private _m: ShaderMaterial
    constructor() {
        this._m = new ShaderMaterial({
            name: 'Sky', side: BackSide, depthWrite: false, depthTest: true, fog: false, toneMapped: false,
            uniforms: {low: {value: this.low}, high: {value: new Color()}, glow: {value: new Color()}, sun: {value: new Vector3(0, 1, 0)}, stars: {value: 0}, labAir: YEAR.labAir, labAirMap: YEAR.labAirMap},
            vertexShader: 'varying vec3 vWay; void main() { vWay = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; gl_Position.z = p.w * 0.99999; }',
            fragmentShader: /* glsl */`
varying vec3 vWay; uniform vec3 low, high, glow, sun; uniform float stars; uniform vec4 labAir; uniform sampler2D labAirMap;
float skyHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
void main() {
    vec3 d = normalize(vWay);
    float up = max(d.y, 0.0), toSun = max(dot(d, sun), 0.0);
    vec3 c = mix(low, high, 1.0 - exp(-up * 3.4));
    c = mix(c, glow, 0.75 * pow(toSun, 5.0) * exp(-up * 3.0) + 0.35 * pow(toSun, 40.0));
    // clouds: a sheet far up, thinner towards the horizon
    vec2 q = d.xz / (d.y + 0.16) * 0.9 + labAir.x * vec2(0.004, 0.003);
    float n = texture2D(labAirMap, q * 0.11).r * 0.62 + texture2D(labAirMap, q * 0.37 + 0.3).r * 0.38;
    float veil = smoothstep(0.50, 0.78, n) * smoothstep(0.015, 0.16, d.y);
    c = mix(c, mix(low, glow, 0.35) * mix(1.12, 1.6, stars * 0.4), veil * mix(0.62, 0.22, stars));
    if (stars > 0.0 && d.y > 0.0) {
        vec3 cell = floor(d * 170.0), at = fract(d * 170.0) - 0.5;
        float h = skyHash(cell);
        if (h > 0.9965) c += vec3(0.80, 0.86, 1.0) * stars * (1.0 - veil) * smoothstep(0.02, 0.2, d.y) * smoothstep(0.34, 0.0, length(at)) * (0.35 + 1.1 * fract(h * 7919.0));
    }
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
}`,
        })
        this.mesh = new Mesh(new SphereGeometry(1, 48, 24), this._m)
        this.mesh.name = 'Sky'
        this.mesh.frustumCulled = false
        this.mesh.renderOrder = 900
        this.mesh.castShadow = this.mesh.receiveShadow = false
        this.mesh.userData.userSelectable = false
        this.mesh.userData.__keepShadowDef = true
        this.mesh.userData.bboxVisible = false
        this._m.userData.renderToGBuffer = this._m.userData.renderToDepth = false
        this._m.userData.disposeOnIdle = false
    }
    /** as it is at an hour; `sun`: the way to it (none: it is down) */
    at(hour: number, sun: Vector3 | null, night: number) {
        const k = Math.max(1, HOURS.findIndex(h => h[0] >= hour)), a = HOURS[k - 1], b = HOURS[k], t = (hour - a[0]) / (b[0] - a[0]), u = this._m.uniforms
        this.low.set(a[1]).lerp(new Color(b[1]), t)
        u.high.value.set(a[2]).lerp(new Color(b[2]), t)
        u.glow.value.set(a[3]).lerp(new Color(b[3]), t)
        if (sun) u.sun.value.copy(sun)
        u.stars.value = night
        UNDER.labHazeLow.value.copy(this.low)
        UNDER.labHazeGlow.value.copy(u.glow.value)
        // (the sea by day as it always was; towards evening it takes on what is above it)
        const day = Math.min(1, Math.max(0, Math.min(hour - 6.5, 17.2 - hour) / 1.5))
        UNDER.labSkyLow.value.copy(this.low).lerp(BY_DAY[0], day)
        UNDER.labSkyHigh.value.copy(u.high.value).lerp(BY_DAY[1], day)
    }
    /** (it goes with the eye: nobody comes nearer to it) */
    over(c: ICamera) { this.mesh.position.copy(c.position) }
}
