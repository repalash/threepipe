// impostor: in place of normal_fragment_begin. The blended normal of the frames, in view space.
float faceDirection = 1.0;
vec3 normal = normalize(vImpToView * impNormal);
vec3 nonPerturbedNormal = normal;
