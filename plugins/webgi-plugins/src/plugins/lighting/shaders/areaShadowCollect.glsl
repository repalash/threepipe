// Shadows that are collected over frames: `areaShadowNew` lists the views that were drawn just now, with the light of each
uniform vec2 areaShadowNew[AREA_SHADOW_NEW];
uniform int areaShadowNewCount;
// adds what the new views see to `sum`, and how much they count to `count`: the first three area lights, the ambient light in alpha
void areaShadowCollect(const in vec3 p, const in vec3 surface, const in bool strand, inout vec4 sum, inout vec4 count) {
    for (int i = 0; i < areaShadowNewCount; i++) {
        int k = int(areaShadowNew[i].x + 0.5), light = int(areaShadowNew[i].y + 0.5);
        bool ambient = light == AREA_SHADOW_LIGHTS;
        if (light > 2 && !ambient) continue;
        // away from the light: the last row of the matrix of a point, the third one of a direction
        vec3 d = vec3(texelFetch(areaShadowViews, ivec2(0, k), 0)[ambient ? 2 : 3], texelFetch(areaShadowViews, ivec2(1, k), 0)[ambient ? 2 : 3], texelFetch(areaShadowViews, ivec2(2, k), 0)[ambient ? 2 : 3]);
        d = normalize(d);
        float w = 1.;
        // a diffuse surface sees the ambient light by the cosine, 1/4 on average over all directions
        if (ambient && !strand) w = 4. * max(dot(surface, -d), 0.);
        if (w <= 0.) continue;
        // a strand has no surface: a step towards the light keeps it from shading itself
        float v = w * areaShadowView(k, p, strand ? -d : surface);
        if (ambient) { sum.a += v; count.a += w; }
        else if (light == 0) { sum.r += v; count.r += w; }
        else if (light == 1) { sum.g += v; count.g += w; }
        else { sum.b += v; count.b += w; }
    }
}
