import type {DepthOfFieldPlugin} from '@threepipe/webgi-plugins'

/**
 * A macro lens on DepthOfFieldPlugin (to go into the plugin when it is final). Two changes:
 * - a band around the focus is fully sharp (`sharp` metres each way), then the blur grows over the plugin's depthRange;
 *   the plugin's blur starts at the focal point itself, so a subject with any depth is soft;
 * - the blur gathers a fixed golden-angle spiral from the centre out, each sample by its own blur size, and what lies
 *   behind the centre is held to twice the centre's size, so the background does not bleed over a sharp edge. It has
 *   no noise (the plugin turns 16 samples at random per pixel). Written after the method of Dennis Gustafsson,
 *   "Bokeh depth of field in a single pass" (2018).
 */
export function macroLens(dof: DepthOfFieldPlugin, o: {sharp: number, radius?: number, taps?: number}) {
    const pass = dof.pass as any, TAPS = o.taps ?? 80
    if (!pass || pass.userData?.macro) return
    pass.userData = {...pass.userData, macro: true}
    const coc = /\(\s*depth\s*-\s*focalDepthRange\.x\s*\)\s*\/\s*focalDepthRange\.y/
    for (const m of [pass.computeCocMaterial, pass.material]) {
        if (!coc.test(m.fragmentShader)) throw new Error('macroLens: the depth of field shader changed')
        m.fragmentShader = m.fragmentShader.replace(coc, `(sign(depth - focalDepthRange.x) * max(0.0, abs(depth - focalDepthRange.x) - ${o.sharp.toFixed(2)})) / focalDepthRange.y`)
        m.needsUpdate = true
    }
    const blur = pass.dofBlurMaterial
    blur.uniforms.blurRadius.value = o.radius ?? 20
    blur.fragmentShader = /* glsl */`
varying vec2 vUv;
uniform vec2 colorTextureSize;
uniform float blurRadius;
void main() {
    // the centre: its colour, and its signed blur size in pixels (negative: nearer than the focus)
    vec4 centre = colorTextureTexelToLinear(texture2D(colorTexture, vUv));
    float c0 = (centre.a * 2.0 - 1.0) * blurRadius, s0 = abs(c0);
    vec3 sum = min(centre.rgb, vec3(24.0));
    float total = 1.0;
    for (int i = 1; i < ${TAPS}; i++) {
        float r = blurRadius * sqrt(float(i) / ${TAPS}.0), a = float(i) * 2.39996323;
        vec4 s = colorTextureTexelToLinear(texture2D(colorTexture, vUv + vec2(cos(a), sin(a)) * r / colorTextureSize));
        float c = (s.a * 2.0 - 1.0) * blurRadius, size = abs(c);
        if (c > c0) size = min(size, s0 * 2.0);
        // in when this sample's disc reaches the centre
        float m = smoothstep(r - 1.0, r + 1.0, size);
        sum += mix(sum / total, min(s.rgb, vec3(24.0)), m);
        total += 1.0;
    }
    gl_FragColor = vec4(sum / total, 1.0);
    #include <colorspace_fragment>
}`
    blur.needsUpdate = true
}
