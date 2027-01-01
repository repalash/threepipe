import {Color, type ICamera, Mesh, PlaneGeometry, ShaderMaterial, Vector3} from 'threepipe'
import {UNDER} from '../looklab/style.js'
import {YEAR, YEAR_GLSL} from '../motion/year.js'

// Clouds under the eye, when one looks from high up: each floats over its own shadow (motion/year.ts `yearCloud`: the same picture of noise, moved
// by the same wind, seen along the sun's way). One flat sheet; the clouds in it have a height, found along the way one looks in a few steps.
// From near they are not there: they would hide what one works on.

/** how high their flat undersides are, how high they rise over that (metres) */
const HIGH = 165, THICK = 58
/** the eye so high over the land: none yet, all there */
const FROM = [300, 560] as const
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }

export class Clouds {
    readonly mesh: Mesh
    private _m: ShaderMaterial
    constructor() {
        this._m = new ShaderMaterial({
            name: 'Clouds', transparent: true, depthWrite: false, depthTest: true, fog: false, toneMapped: false,
            uniforms: {labYear: YEAR.labYear, labPeaks: YEAR.labPeaks, labAir: YEAR.labAir, labGarden: YEAR.labGarden, labAirMap: YEAR.labAirMap, sun: UNDER.labSunDir, labHaze: UNDER.labHaze, low: UNDER.labHazeLow, glow: UNDER.labHazeGlow, much: {value: 0}, lit: {value: new Color()}, shade: {value: new Color()}, town: {value: new Vector3()}},
            vertexShader: 'varying vec3 at; void main() { vec4 w = modelMatrix * vec4(position, 1.0); at = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
            fragmentShader: YEAR_GLSL + /* glsl */`
varying vec3 at; uniform vec3 sun, labHaze, low, glow, lit, shade, town; uniform float much;
/* how much of a cloud is over a place, whatever its height (0: none): the middle of what lies in shadow below */
float cover(vec2 q) { return (texture2D(labAirMap, q * 0.011 / 16.0).r + 0.07 * (texture2D(labAirMap, q * 0.0027).r - 0.5) - 0.704) * 6.0; }
/* how thick it is at a height (0 its underside, 1 its top): flat below, heaped above, made of a few large round heads. It thins out to nothing at its
   rim, over more than the way between two looks: so the looks are not seen */
float thick(float c, vec2 q, float h) {
    float heap = h < 0.25 ? (0.25 - h) * 2.6 : (h - 0.25) * 1.15;
    return c - heap * heap * 1.1 + (texture2D(labAirMap, q * 0.0042 + vec2(0.37, 0.61) * h * 0.22).g - 0.5) * 0.85 - 0.06;
}
void main() {
    vec3 way = normalize(at - cameraPosition);
    if (way.y > -0.02) discard;
    // (never before the town one looks at: on the way there it gets smaller, till nothing is left of it)
    vec2 land = cameraPosition.xz + way.xz * (cameraPosition.y / -way.y);
    float less = town.z > 0.0 ? 2.2 * (1.0 - smoothstep(town.z * 0.6, town.z * 2.0 + 90.0, distance(land, town.xy))) : 0.0;
    if (less > 2.0) discard;
    float far = length(at - cameraPosition), long_ = ${THICK.toFixed(1)} / -way.y, open = 1.0, sunny = 0.0;
    vec2 off = -sun.xz / max(0.25, sun.y) * ${HIGH.toFixed(1)} - vec2(0.8, 0.6) * labAir.x * 0.8, toSun = sun.xz / max(0.25, sun.y) * ${THICK.toFixed(1)} * 0.26;
    // (most of the sky is empty: one look tells)
    if (cover((at + way * long_ * 0.5).xz + off) < -0.8) discard;
    for (int k = 0; k < 16; k++) {
        float t = (float(k) + 0.5) / 16.0, h = 1.0 - t;
        vec2 q = (at + way * long_ * t).xz + off;
        float d = thick(cover(q) - less, q, h);
        if (d <= 0.0) continue;
        // how much of it lies on the way to the sun: its light
        float over = max(0.0, thick(cover(q + toSun) - less, q + toSun, h + 0.26)), sees = exp(-over * 2.2) * mix(0.55, 1.0, h), a = 1.0 - exp(-d * d * long_ / 16.0 * 0.9);
        sunny += open * a * sees;
        open *= 1.0 - a;
        if (open < 0.03) break;
    }
    float there = 1.0 - open;
    if (there < 0.01) discard;
    vec3 c = mix(shade, lit, clamp(sunny / there * 1.12, 0.0, 1.0));
    float glows = max(0.0, dot(way, sun)), hazed = max(0.0, far - labHaze.x) / labHaze.y;
    c = mix(c, mix(low, glow, 0.75 * pow(glows, 5.0)), labHaze.z * (1.0 - exp(-hazed * sqrt(hazed))));
    gl_FragColor = vec4(c, much * there * (1.0 - smoothstep(2600.0, 3800.0, far)));
    #include <colorspace_fragment>
}`,
        })
        const g = new PlaneGeometry(1, 1)
        g.rotateX(-Math.PI / 2)
        this.mesh = new Mesh(g, this._m)
        this.mesh.name = 'Clouds'
        this.mesh.frustumCulled = false
        this.mesh.renderOrder = 950
        this.mesh.castShadow = this.mesh.receiveShadow = false
        Object.assign(this.mesh.userData, {userSelectable: false, bboxVisible: false, __keepShadowDef: true})
        Object.assign(this._m.userData, {renderToGBuffer: false, renderToDepth: false, disposeOnIdle: false})
        this.mesh.visible = false
    }
    /** their light, by the day's: the sun's colour, the sky's above and at the horizon, how much it is night (0 … 1), how high the sun stands (0 … 1) */
    at(sun: Color, above: Color, low: Color, night: number, high: number) {
        const u = this._m.uniforms
        // (towards evening the sky's own colour lies on them, at night the moon's)
        u.lit.value.copy(sun).lerp(new Color(1, 1, 1), 0.3 + 0.35 * high).lerp(low, 0.45 * (1 - high)).multiplyScalar(0.72 + 0.36 * high).lerp(new Color(0.085, 0.125, 0.33), night)
        u.shade.value.copy(above).lerp(new Color(0.62, 0.66, 0.92), 0.5).lerp(low, 0.4 * (1 - high)).multiplyScalar(0.52 + 0.32 * high).lerp(new Color(0.03, 0.045, 0.15), night)
    }
    /** the town one looks at: its middle, how far round it stands (metres; 0: there is none) */
    get town(): Vector3 { return this._m.uniforms.town.value }
    /** as the eye stands now; `on`: this land has a sky. `cover`: the clouds' shadows are there at all (0 … 1) */
    over(c: ICamera, on: boolean, cover: number) {
        const much = on ? smooth(FROM[0], FROM[1], c.position.y) * Math.min(1, cover * 8) * 0.94 : 0, u = this._m.uniforms
        this.mesh.visible = much > 0.003
        if (!this.mesh.visible) return
        u.much.value = much
        this.mesh.position.set(c.position.x, HIGH + THICK, c.position.z)
        this.mesh.scale.setScalar(8000)
    }
}
