uniform float cavityCutoff;
uniform vec3 cavityColor;
uniform float cavityRoughness;
uniform float cavityMetalness;
uniform float cavityScale;
uniform float cavityStepSize;

// Curvature from the change of the normal between neighbouring pixels: positive on edges, negative in cavities.
// Idea from the screen space curvature shader by Evan Wallace, https://madebyevan.com/shaders/curvature/
float getScreenSpaceCurvature(in vec3 viewPosition, in vec3 n) {
    return 8. * cavityStepSize * (cross(n, dFdx(n)).y - cross(n, dFdy(n)).x) / length(viewPosition);
}
