// AreaLightShadowPlugin knows how much of the ambient light gets to a point
#ifdef AREA_SHADOW_LIGHTS
float skinAmbient = areaAmbient;
#else
float skinAmbient = -1.;
#endif
