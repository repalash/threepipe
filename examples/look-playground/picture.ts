import {AScreenPassExtensionPlugin, Color, DataTexture, FloatType, NearestFilter, RedFormat, RepeatWrapping, Vector3, Vector4} from 'threepipe'
import {random} from './games/types.js'
import type {Effects} from './looks.js'

// The effects layer's work on the finished picture, after the tone curve: large dots, coloured fringes, lines, few
// colours, printed dots, paper, grain. Glow, blur and the curve itself are plugins of their own (stage.ts sets them).

/** Blue noise, 64 by 64: white noise, its low part taken away and its values spread evenly again, a few times over. A
 *  dither with it is a stipple with no pattern */
function blueNoise() {
    const n = 64, rand = random(5), a = Float32Array.from({length: n * n}, rand), kernel = [0.06, 0.25, 0.38, 0.25, 0.06]
    const order = Array.from(a.keys())
    for (let turn = 0; turn < 14; turn++) {
        const b = new Float32Array(n * n), c = new Float32Array(n * n)
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let k = -2; k <= 2; k++) b[x + y * n] += a[(x + k + n) % n + y * n] * kernel[k + 2]
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let k = -2; k <= 2; k++) c[x + y * n] += b[x + (y + k + n) % n * n] * kernel[k + 2]
        for (let i = 0; i < a.length; i++) a[i] -= c[i]
        order.sort((i, j) => a[i] - a[j]).forEach((i, k) => { a[i] = (k + 0.5) / a.length })
    }
    const t = new DataTexture(a, n, n, RedFormat, FloatType)
    t.wrapS = t.wrapT = RepeatWrapping
    t.minFilter = t.magFilter = NearestFilter
    t.needsUpdate = true
    return t
}

export class PicturePlugin extends AScreenPassExtensionPlugin {
    static readonly PluginType = 'LookPicture'
    enabled = true
    // after TonemapPlugin (-100): what it is given is what one sees
    priority = -200

    readonly extraUniforms = {
        /** dots across and down (as many as the screen has, when not coarse), 1 when coarse */
        picSize: {value: new Vector3(1, 1, 0)},
        /** line width in dots, strength, shake, time (steps of a twelfth) */
        picLine: {value: new Vector4()},
        picInk: {value: new Color()},
        /** depth of the scene in metres; where lines start to fade, and end */
        picDepth: {value: new Vector3(1, 0, 1)},
        /** levels, dither, how many colours in the ramp, printed dots */
        picFew: {value: new Vector4()},
        picRamp: {value: [0, 0, 0, 0].map(() => new Color())},
        /** paper, grain, vignette, fringe */
        picFilm: {value: new Vector4()},
        picScan: {value: 0},
        picTurned: {value: 0},
        picBlue: {value: blueNoise()},
        /** one beam: its two ends on the screen; half its width at each, how strong, how far off (metres) */
        picBeam: {value: new Vector4()},
        picBeamAt: {value: new Vector4()},
        /** shafts behind the scene: their way (x, y), how strong, how far off they start */
        picRays: {value: new Vector4()},
        picGlow: {value: new Color()},
        /** the darks' colour and the lights', by how much */
        picDarks: {value: new Vector4()},
        picLights: {value: new Color()},
    }

    parsFragmentSnippet = () => /* glsl */`
        uniform vec3 picSize, picInk, picDepth, picLights; uniform vec4 picLine, picFew, picFilm, picDarks, picBeam, picBeamAt, picRays; uniform vec3 picGlow; uniform float picTurned; uniform sampler2D picBlue; uniform vec3 picRamp[4]; uniform float picScan;
        float picHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float picNoise(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f); return mix(mix(picHash(i), picHash(i + vec2(1, 0)), u.x), mix(picHash(i + vec2(0, 1)), picHash(i + vec2(1, 1)), u.x), u.y); }
        vec2 picAt(vec2 uv) { return picSize.z > 0.5 ? (floor(uv * picSize.xy) + 0.5) / picSize.xy : uv; }
        float picBayer(vec2 p) { return texture2D(picBlue, (p + 0.5) / 64.0).r; }
        /* the usual one, 4 by 4 */
        float picGrid(vec2 p) { ivec2 i = ivec2(mod(p, 4.0)); int a = i.x ^ i.y; return (float(((a & 1) << 3) | ((i.y & 1) << 2) | (a & 2) | ((i.y & 2) >> 1)) + 0.5) / 16.0; }
        #ifdef HAS_GBUFFER
        float picEdge(vec2 uv, float wide) {
            vec2 t = wide / picSize.xy; float d0, d1, d2, d3, d4; vec3 n0, n1, n2, n3, n4;
            getDepthNormal(uv, d0, n0); getDepthNormal(uv + vec2(t.x, 0.0), d1, n1); getDepthNormal(uv - vec2(t.x, 0.0), d2, n2); getDepthNormal(uv + vec2(0.0, t.y), d3, n3); getDepthNormal(uv - vec2(0.0, t.y), d4, n4);
            // a step in depth (a plane has none, however steep it is seen), or a turn of the surface
            float bend = (abs(d1 + d2 - 2.0 * d0) + abs(d3 + d4 - 2.0 * d0)) * picDepth.x, turn = 2.0 - dot(n1, n2) - dot(n3, n4), near = min(d0, min(min(d1, d2), min(d3, d4)));
            float e = max(smoothstep(0.14, 0.34, bend), smoothstep(0.35, 0.95, turn));
            return e * (1.0 - smoothstep(picDepth.y, picDepth.z, near * picDepth.x));
        }
        #endif
    `
    protected _shaderPatch = /* glsl */`
        {
            vec3 c = clamp(diffuseColor.rgb, 0.0, 1.0); float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); vec2 dot_ = floor(vUv * picSize.xy); float edge_ = 0.0;
            // grade: a colour in the darks, another in the lights
            c = mix(c, c * mix(vec3(1.0), picLights * 1.15, l) + picDarks.rgb * (1.0 - l) * (1.0 - l) * 0.4, picDarks.a);
            #ifdef HAS_GBUFFER
            float off = getDepth(picAt(vUv)) * picDepth.x;
            if (picBeamAt.z > 0.0) {
                vec2 k = vec2(picSize.x / picSize.y, 1.0), a = picBeam.xy * k, d = picBeam.zw * k - a, p = picAt(vUv) * k - a; float t = dot(p, d) / dot(d, d), w = mix(picBeamAt.x, picBeamAt.y, clamp(t, 0.0, 1.0)), x = abs(dot(p, normalize(vec2(-d.y, d.x))));
                float m = (1.0 - smoothstep(w * 0.80, w * 1.12, x)) * (1.0 - smoothstep(0.90, 1.10, t)) * (1.0 - 0.35 * clamp(t, 0.0, 1.0));
                c += picGlow * m * picBeamAt.z * step(picBeamAt.w, off);
            }
            if (picRays.z > 0.0) {
                vec2 p = vUv * vec2(picSize.x / picSize.y, 1.0); float u = dot(p, vec2(-picRays.y, picRays.x)), v = dot(p, picRays.xy);
                float r = smoothstep(0.48, 0.86, picNoise(vec2(u * 5.0, picLine.w * 0.004 + 3.0)) * 0.7 + picNoise(vec2(u * 17.0, 9.0)) * 0.3) * smoothstep(0.05, 0.85, vUv.y) * (0.7 + 0.3 * picNoise(vec2(u * 9.0, v * 2.0)));
                c += picGlow * r * picRays.z * smoothstep(picRays.w, picRays.w + 9.0, off);
            }
            #endif
            // printed dots: the darker, the larger; one screen for the darks, a finer one for the middle tones
            if (picFew.w > 0.0) {
                vec2 q = mat2(0.7071, -0.7071, 0.7071, 0.7071) * (vUv * picSize.xy) / (picSize.y / 150.0); float s = sqrt(clamp(l, 0.0, 1.0));
                float r = length(fract(q) - 0.5), size = 0.72 * (1.0 - smoothstep(0.12, 0.86, s)), on = 1.0 - smoothstep(size - 0.1, size + 0.1, r);
                vec3 light = clamp(c * 1.3 + 0.03, 0.0, 1.0); c = mix(c, mix(light, c * vec3(0.42, 0.40, 0.55), on), picFew.w);
            }
            #ifdef HAS_GBUFFER
            if (picLine.x > 0.0) {
                vec2 shake = picLine.z * 2.6 * (vec2(picNoise(vUv * 26.0 + picLine.w * 7.0), picNoise(vUv * 26.0 + 40.0 + picLine.w * 5.0)) - 0.5) / picSize.xy * picSize.y / 700.0;
                float e = picEdge(picAt(vUv) + shake, picLine.x);
                if (picLine.z > 0.0) e *= 0.62 + 0.55 * picNoise(vUv * picSize.xy / 3.0 + picLine.w * 13.0);
                if (picTurned > 0.5) edge_ = clamp(e * picLine.y, 0.0, 1.0); else c = mix(c, picInk, clamp(e * picLine.y, 0.0, 1.0));
            }
            #endif
            // few colours, with a dither between them; worked out as the eye sees steps, not as light adds up
            if (picFew.x > 0.0) {
                vec3 s = pow(c, vec3(1.0 / 2.2)); float d = ((picTurned > 0.5 ? picBayer(dot_) : picGrid(dot_)) - 0.5) * picFew.y;
                if (picFew.z > 0.0) { float g = dot(s, vec3(0.30, 0.55, 0.15)); int i = int(clamp(floor(g * picFew.z + d), 0.0, picFew.z - 1.0));
                    // (a line is light where it is dark round it, dark where it is light)
                    if (picTurned > 0.5 && edge_ > 0.5) i = g > 0.62 ? 0 : 1;
                    c = picRamp[i]; }
                else c = pow(clamp(floor(s * (picFew.x - 1.0) + 0.5 + d) / (picFew.x - 1.0), 0.0, 1.0), vec3(2.2));
            }
            if (picFilm.x > 0.0) { vec2 q = vUv * picSize.xy * 1080.0 / picSize.y; float f = picNoise(q * vec2(0.55, 0.09)) + picNoise(q * vec2(0.08, 0.5) + 30.0) + 0.7 * picNoise(q * 0.9) - 1.35; c *= 1.0 + picFilm.x * 0.13 * f; }
            if (picFilm.y > 0.0) c += picFilm.y * 0.16 * (picHash(dot_ + picLine.w * 17.0) - 0.5) * sqrt(max(c, vec3(0.002)));
            if (picFilm.z > 0.0) { vec2 v = (vUv - 0.5) * 1.35; c *= 1.0 - picFilm.z * smoothstep(0.25, 1.0, dot(v, v)); }
            if (picScan > 0.0) { vec2 f = fract(vUv * picSize.xy); c *= 1.0 + picScan * (1.0 - 2.4 * abs(f.y - 0.5) - 0.3 * abs(f.x - 0.5)); }
            diffuseColor.rgb = max(c, 0.0);
        }
    `

    shaderExtender(shader: any, material: any, renderer: any) {
        super.shaderExtender(shader, material, renderer)
        // the picture is read a dot at a time, and red and blue a little apart
        const line = /vec4 diffuseColor\s*=\s*tDiffuseTexelToLinear\s*\(\s*texture2D\(\s*tDiffuse,\s*vUv\s*\)\s*\);/
        if (!line.test(shader.fragmentShader)) console.error('look playground: the screen shader reads its picture another way')
        shader.fragmentShader = shader.fragmentShader.replace(line, `
            vec2 picUv = picAt(vUv); vec4 diffuseColor = tDiffuseTexelToLinear(texture2D(tDiffuse, picUv));
            if (picFilm.w > 0.0) { vec2 off = (picUv - 0.5) * dot(picUv - 0.5, picUv - 0.5) * 0.022 * picFilm.w; diffuseColor.r = tDiffuseTexelToLinear(texture2D(tDiffuse, picUv + off)).r; diffuseColor.b = tDiffuseTexelToLinear(texture2D(tDiffuse, picUv - off)).b; }
        `)
    }

    /** Lays the effects on, for a screen of so many pixels */
    set(fx: Effects, ink: string, lines: number, width: number, height: number, depth: [number, number, number]) {
        const u = this.extraUniforms, h = fx.dots ? Math.min(fx.dots, height) : height
        u.picSize.value.set(Math.round(h * width / height), h, fx.dots ? 1 : 0)
        u.picLine.value.set(fx.line * lines <= 0 ? 0 : fx.dots ? 1 : Math.max(0.75, fx.line * lines * height / 1080 * 0.6), fx.lineK, fx.shake, u.picLine.value.w)
        u.picInk.value.set(fx.lineColour ?? ink)
        u.picDepth.value.set(...depth)
        u.picFew.value.set(fx.levels, fx.dither, fx.ramp?.length ?? 0, fx.print)
        fx.ramp?.forEach((c, i) => u.picRamp.value[i].set(c))
        u.picFilm.value.set(fx.paper, fx.grain, fx.vignette, fx.fringe)
        u.picScan.value = fx.scan
        u.picTurned.value = fx.turned ? 1 : 0
        const d = new Color(fx.darks)
        u.picDarks.value.set(d.r, d.g, d.b, fx.grade)
        u.picLights.value.set(fx.lights)
        this._viewer?.renderManager.screenPass.setDirty()
    }
    /** a number that changes with each redrawn picture: lines and grain follow it */
    tick(n: number) { this.extraUniforms.picLine.value.w = n % 61 }
}
