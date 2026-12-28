// The vertices of a mesh in its pose now, one texel for each
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
uniform vec2 size;
varying vec3 vPlace;
void main() {
    #include <morphinstance_vertex>
    #include <skinbase_vertex>
    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>
    vPlace = transformed;
    int i = gl_VertexID, w = int(size.x);
    gl_Position = vec4((vec2(i % w, i / w) + 0.5) / size * 2. - 1., 0., 1.);
    gl_PointSize = 1.;
}
