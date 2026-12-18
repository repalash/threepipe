// One step of dilation of an impostor atlas: a pixel without a colour takes the average of its neighbours that have one
// (in its frame only, `step` pixels away), so filtering and mip maps do not pull in black at the edges of the cut. Its
// alpha stays below the cut: 1/255 marks it as filled for the next step.
precision highp float;
uniform sampler2D tAlbedo;
uniform sampler2D tNormalDepth;
uniform float cell;
uniform float step;

layout(location = 0) out highp vec4 gAlbedo;
layout(location = 1) out highp vec4 gNormalDepth;

void main() {
    ivec2 size = textureSize(tAlbedo, 0);
    ivec2 p = ivec2(gl_FragCoord.xy);
    vec4 a = texelFetch(tAlbedo, p, 0);
    vec4 nd = texelFetch(tNormalDepth, p, 0);
    if (a.a > 0.0) {
        gAlbedo = a;
        gNormalDepth = nd;
        return;
    }
    ivec2 frame = p / int(cell);
    vec4 sumA = vec4(0.0);
    vec4 sumN = vec4(0.0);
    float count = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        if (x == 0 && y == 0) continue;
        ivec2 q = p + ivec2(x, y) * int(step);
        if (q.x < 0 || q.y < 0 || q.x >= size.x || q.y >= size.y || q / int(cell) != frame) continue;
        vec4 qa = texelFetch(tAlbedo, q, 0);
        if (qa.a <= 0.0) continue;
        sumA += vec4(qa.rgb, 1.0);
        sumN += texelFetch(tNormalDepth, q, 0);
        count += 1.0;
    }
    if (count > 0.0) {
        gAlbedo = vec4(sumA.rgb / count, 1.0 / 255.0);
        gNormalDepth = sumN / count;
    } else {
        gAlbedo = vec4(0.0);
        gNormalDepth = vec4(0.5, 0.5, 0.5, 0.5);
    }
}
