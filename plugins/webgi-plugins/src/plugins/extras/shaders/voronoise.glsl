#ifndef VORONOISE_HELPER
#define VORONOISE_HELPER

// Voronoise by Inigo Quilez, MIT License. https://iquilezles.org/articles/voronoise/
// needs hash3 from randomHelpers
float voronoise( in vec2 p, float u, float v )
{
    float k = 1.0+63.0*pow(max(0., 1.0-v),6.0);

    vec2 i = floor(p);
    vec2 f = fract(p);

    vec2 a = vec2(0.0,0.0);
    for( int y=-2; y<=2; y++ )
    for( int x=-2; x<=2; x++ )
    {
        vec2  g = vec2( x, y );
        vec3  o = hash3( i + g )*vec3(u,u,1.0);
        vec2  d = g - f + o.xy;
        float w = pow( max(0., 1.0-smoothstep(0.0,1.414,length(d))), k );
        a += vec2(o.z*w,w);
    }

    return a.x/a.y;
}

vec3 voronoise3(vec2 p, float u, float v)
{
    return vec3(
        voronoise(p, u, v),
        voronoise(p + vec2(0.435, 0.23), u, v),
        voronoise(p - vec2(0.83, 0.45), u, v)
    );
}

#endif
