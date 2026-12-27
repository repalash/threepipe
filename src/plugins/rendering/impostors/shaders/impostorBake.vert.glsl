// Bakes a view of the object into an impostor frame: positions and normals in the object's space (the scene of the
// bake is the object at the origin, modelMatrix is each mesh's matrix in it)
varying vec3 vObjPos;
varying vec3 vObjNormal;
varying vec2 vUv;
#ifdef USE_VERTEX_COLOR
attribute vec3 color;
varying vec3 vColor;
#endif

void main() {
    vec4 p = modelMatrix * vec4(position, 1.0);
    vObjPos = p.xyz;
    vObjNormal = normalize(transpose(inverse(mat3(modelMatrix))) * normal);
#ifdef USE_UV
    vUv = uv;
#else
    vUv = vec2(0.0);
#endif
#ifdef USE_VERTEX_COLOR
    vColor = color;
#endif
    gl_Position = projectionMatrix * viewMatrix * p;
}
