// impostor: after begin_vertex. The cutout mesh is in the sprite's plane (xy in -0.5..0.5 over the sphere's
// diameter), turned to face the camera, so the rest of the shader (instancing, world position, shadow coordinates,
// fog) sees a mesh in the object's space. The three frames of the view's triangle of the octahedral grid and their
// weights are the same for the whole object (from its center).
{
    #if defined(USE_INSTANCING)
    mat4 impModel = modelMatrix * instanceMatrix;
    #else
    mat4 impModel = modelMatrix;
    #endif
    mat4 impInv = inverse(impModel);
    vec3 impC = impSphere.xyz;
    vec3 impToCam;
    // orthographic (a directional light's shadow camera): from the projection matrix, as three.js's isPerspectiveMatrix
    // (its isOrthographic uniform is not set for the depth materials of the shadow maps)
    if (projectionMatrix[2][3] != -1.0) {
        // the camera's +z axis in the world, from the view matrix (its rotation is the inverse of the camera's)
        vec3 zw = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
        impToCam = normalize(mat3(impInv) * zw);
        vImpCam = vec4(impToCam, 0.0);
    } else {
        vec3 cam = (impInv * vec4(cameraPosition, 1.0)).xyz;
        impToCam = normalize(cam - impC);
        vImpCam = vec4(cam, 1.0);
    }
    vec3 impX, impY;
    impFrameBasis(impToCam, impX, impY);
    transformed = impC + (impX * position.x + impY * position.y) * (2.0 * impSphere.w);
    vImpPos = transformed;

    // the quad of the grid the view falls in, and the triangle of it: the current frame, the right or lower one by the
    // diagonal, the lower right one (Brucks 2018)
    float impN1 = impParams.x - 1.0;
    vec2 impGrid = impDirToGrid(impToCam) * impN1;
    vec2 impG0 = clamp(floor(impGrid), vec2(0.0), vec2(max(impN1 - 1.0, 0.0)));
    vec2 impF = clamp(impGrid - impG0, 0.0, 1.0);
    vImpFrame = vec3(impG0, impF.x > impF.y ? 1.0 : 0.0);
    vImpWeights = vec3(min(1.0 - impF.x, 1.0 - impF.y), abs(impF.x - impF.y), min(impF.x, impF.y));
    vImpToView = mat3(viewMatrix) * mat3(impModel);
}
