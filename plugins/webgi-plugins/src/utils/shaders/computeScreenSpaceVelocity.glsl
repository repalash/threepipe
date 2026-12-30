
uniform mat4 lastProjectionViewMatrix;
uniform mat4 currentProjectionViewMatrix;

// from where a point was on the last frame's screen, or beside it, to where it is now
vec2 computeScreenSpaceMotion(const in vec3 worldPosition) {
    vec4 currentPositionClip = currentProjectionViewMatrix * vec4(worldPosition, 1.0);
    vec4 prevPositionClip = lastProjectionViewMatrix * vec4(worldPosition, 1.0);

    vec2 currentPositionNDC = currentPositionClip.xy / currentPositionClip.w;
    vec2 prevPositionNDC = prevPositionClip.xy / prevPositionClip.w;

    return 0.5 * (currentPositionNDC - prevPositionNDC);
}

// the same, none for a point that was beside the screen
vec2 computeScreenSpaceVelocity(const in vec3 worldPosition) {
    vec4 prevPositionClip = lastProjectionViewMatrix * vec4(worldPosition, 1.0);
    vec2 prevPositionNDC = prevPositionClip.xy / prevPositionClip.w;
    if (any(greaterThanEqual(abs(prevPositionNDC), vec2(1.0)))) return vec2(0.0);
    return computeScreenSpaceMotion(worldPosition);
}
