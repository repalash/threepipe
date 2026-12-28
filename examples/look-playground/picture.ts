import {AScreenPassExtensionPlugin, Color, Vector3, Vector4} from 'threepipe'
import type {Effects} from './looks.js'

// The effects layer's work on the finished picture, after the tone curve: large dots, coloured fringes, lines, few
// colours, printed dots, paper, grain. Glow, blur and the curve itself are plugins of their own (stage.ts sets them).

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
        /** the darks' colour and the lights', by how much */
        picDarks: {value: new Vector4()},
        picLights: {value: new Color()},
    }

    parsFragmentSnippet = () => /* glsl */`
        uniform vec3 picSize, picInk, picDepth, picLights; uniform vec4 picLine, picFew, picFilm, picDarks; uniform vec3 picRamp[4]; uniform float picScan;
        float picHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float picNoise(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f); return mix(mix(picHash(i), picHash(i + vec2(1, 0)), u.x), mix(picHash(i + vec2(0, 1)), picHash(i + vec2(1, 1)), u.x), u.y); }
        vec2 picAt(vec2 uv) { return picSize.z > 0.5 ? (floor(uv * picSize.xy) + 0.5) / picSize.xy : uv; }
        /* ordered dither, 4 by 4 (Bayer) */
        float picBayer(vec2 p) { ivec2 i = ivec2(mod(p, 4.0)); int x = i.x, y = i.y, v = 0; int a = x ^ y; v = ((a & 1) << 3) | ((y & 1) << 2) | ((a & 2)) | ((y & 2) >> 1); return (float(v) + 0.5) / 16.0; }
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
            vec3 c = clamp(diffuseColor.rgb, 0.0, 1.0); float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); vec2 dot_ = floor(vUv * picSize.xy);
            // grade: a colour in the darks, another in the lights
            c = mix(c, c * mix(vec3(1.0), picLights * 1.15, l) + picDarks.rgb * (1.0 - l) * (1.0 - l) * 0.4, picDarks.a);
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
                c = mix(c, picInk, clamp(e * picLine.y, 0.0, 1.0));
            }
            #endif
            // few colours, with a dither between them; worked out as the eye sees steps, not as light adds up
            if (picFew.x > 0.0) {
                vec3 s = pow(c, vec3(1.0 / 2.2)); float d = (picBayer(dot_) - 0.5) * picFew.y;
                if (picFew.z > 0.0) { float g = dot(s, vec3(0.30, 0.55, 0.15)); int i = int(clamp(floor(g * picFew.z + d), 0.0, picFew.z - 1.0)); c = picRamp[i]; }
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
        const d = new Color(fx.darks)
        u.picDarks.value.set(d.r, d.g, d.b, fx.grade)
        u.picLights.value.set(fx.lights)
        this._viewer?.renderManager.screenPass.setDirty()
    }
    /** a number that changes with each redrawn picture: lines and grain follow it */
    tick(n: number) { this.extraUniforms.picLine.value.w = n % 61 }
}
