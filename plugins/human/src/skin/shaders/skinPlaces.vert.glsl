// A mesh in its pose, laid out in its UVs
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
uniform vec4 skinUvTransform;
#ifdef RAISED_UV
uniform sampler2D raisedMap; // the displacement of the material
uniform mat3 raisedTransform;
uniform vec2 raisedBy; // scale, bias
#endif
varying vec3 vPlace;
varying vec3 vSurface;
varying vec2 vColorUv;
void main() {
    #include <beginnormal_vertex>
    #include <morphnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>
    #ifdef RAISED_UV
    transformed += normalize(objectNormal) * (texture2D(raisedMap, (raisedTransform * vec3(RAISED_UV, 1.)).xy).x * raisedBy.x + raisedBy.y);
    #endif
    vPlace = (modelMatrix * vec4(transformed, 1.)).xyz;
    vSurface = transpose(inverse(mat3(modelMatrix))) * objectNormal;
    vColorUv = COLOR_UV;
    gl_Position = vec4((SKIN_UV * skinUvTransform.xy + skinUvTransform.zw) * 2. - 1., 0., 1.);
}
