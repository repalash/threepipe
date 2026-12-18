// The largest alpha of each pixel of a frame over all the frames of an impostor atlas: the shape the cutout mesh must
// cover from any view (read back on the CPU)
precision highp float;
uniform sampler2D tAlbedo;
uniform float cell;
uniform float frames;
uniform float alphaCut;

layout(location = 0) out highp vec4 gMask;

void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    float a = 0.0;
    int n = int(frames);
    for (int j = 0; j < 64; j++) {
        if (j >= n) break;
        for (int i = 0; i < 64; i++) {
            if (i >= n) break;
            a = max(a, texelFetch(tAlbedo, ivec2(i, j) * int(cell) + p, 0).a);
        }
    }
    gMask = vec4(a >= alphaCut ? 1.0 : 0.0, 0.0, 0.0, 1.0);
}
