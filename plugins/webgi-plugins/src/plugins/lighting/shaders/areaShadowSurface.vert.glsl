// A mesh in its pose, laid out in its UVs
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
uniform vec4 uvTransform; // scale, offset
varying vec3 vPlace;
varying vec3 vSurface;
void main() {
    #include <beginnormal_vertex>
    #include <morphnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>
    vPlace = (modelMatrix * vec4(transformed, 1.)).xyz;
    vSurface = mat3(modelMatrix) * objectNormal;
    gl_Position = vec4((AREA_SHADOW_UV * uvTransform.xy + uvTransform.zw) * 2. - 1., 0., 1.);
}
