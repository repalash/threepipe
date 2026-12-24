import {
    BackSide,
    BoxGeometry,
    CubeCamera,
    CubeReflectionMapping,
    CubeRefractionMapping,
    HalfFloatType,
    IUniform,
    LinearMipmapLinearFilter,
    LinearSRGBColorSpace,
    MathUtils,
    Mesh,
    NoBlending,
    ShaderChunk,
    ShaderMaterial,
    Texture,
    WebGLCubeRenderTarget,
    WebGLRenderer,
} from 'threepipe'
import {lodToRoughness} from './shaders'

// Smaller inputs are upsampled so that every map has enough mip levels.
const MIN_SIZE = 256
// Log2 of the face size of the roughest level. Smaller faces can't represent the diffuse irradiance that is stored in it.
const LOD_MIN = 3
// Integrate a small source mip for the rough levels to avoid sampling noise.
const INTEGRATION_SIZE = 16
const INTEGRATION_LEVELS = 3

/**
 * Filters an equirectangular or cube environment map for image-based lighting: a cube map whose mip levels hold the
 * radiance filtered with the GGX lobe of increasing roughness, from a mirror at level 0 to roughness 1 (which is also the
 * diffuse irradiance / PI) at level `maxLod`.
 *
 * Port of PMREMGenerator and CubeMapGenerator of three.js r188 (MIT) to the three.js of threepipe, whose own
 * PMREMGenerator has approximate Gaussian blurs. Remove it when threepipe has three.js r187 or later, whose
 * own maps are cube maps with this filter.
 */
export class GGXEnvMapGenerator {
    private _camera = new CubeCamera(1, 10, null as any)
    private _box = new Mesh(new BoxGeometry(5, 5, 5))
    private _equirect = equirectMaterial()
    private _cube = cubemapMaterial()
    private _ggx: ShaderMaterial
    private _integration = integrationMaterial()

    /**
     * @param _renderer - the renderer
     * @param samples - GGX samples for each texel of the sharp levels. three.js has 256; 1024 is closer to the exact
     * result at low roughness for maps with small bright lights, and takes four times as long.
     */
    constructor(private _renderer: WebGLRenderer, readonly samples = 256) {
        this._ggx = ggxMaterial(samples)
    }

    /** The last level of a filtered map with this face size. The levels after it are only there for the texture to be complete. */
    static MaxLod(size: number) {
        return Math.log2(size) - LOD_MIN
    }

    /** The face size for a source map: a quarter of the width of an equirectangular one, a power of two, at least 256. */
    static Size(texture: Texture) {
        const width = isCubeMap(texture) ? texture.image?.[0]?.width ?? texture.image?.[0]?.image?.width : texture.image?.width / 4
        return Math.max(MIN_SIZE, MathUtils.floorPowerOfTwo(Math.max(1, width || 1)))
    }

    /** Filters the map. The target is the caller's to dispose; pass one of the same size to use it again. */
    generate(texture: Texture, target?: WebGLCubeRenderTarget): WebGLCubeRenderTarget {
        const size = GGXEnvMapGenerator.Size(texture)
        const maxLod = GGXEnvMapGenerator.MaxLod(size)
        const source = new WebGLCubeRenderTarget(size, targetOptions(true))
        if (!target || target.width !== size) {
            target?.dispose()
            target = new WebGLCubeRenderTarget(size, targetOptions(false))
            target.texture.name = 'GGXEnvMap'
            const mipmaps: any[] = []
            for (let lod = 0; size >> lod > 0; lod++) mipmaps.push({width: size >> lod, height: size >> lod})
            target.texture.mipmaps = mipmaps
        }

        const copy = isCubeMap(texture) ? this._cube : this._equirect
        copy.uniforms.envMap.value = texture
        if (copy === this._cube) copy.uniforms.flipEnvMap.value = (texture as any).isRenderTargetTexture ? 1 : -1
        this._render(source, 0, copy)

        const ggx = this._ggx.uniforms
        ggx.envMap.value = source.texture
        const integration = this._integration.uniforms
        integration.envMap.value = source.texture
        integration.sourceLod.value = Math.log2(size / INTEGRATION_SIZE)

        for (let lod = 0; lod <= maxLod; lod++) {
            const roughness = lodToRoughness(lod, maxLod)
            if (lod > maxLod - INTEGRATION_LEVELS) {
                integration.roughness.value = roughness
                this._render(target, lod, this._integration)
            } else {
                // For V = N, pdf( L ) = D( H ) / 4. Match the source texel solid angle to 1 / ( samples * pdf ), with a
                // half-mip bias to reduce sampling noise. The shader supplies log2 of the GGX denominator.
                ggx.roughness.value = roughness
                ggx.lodBias.value = roughness > 0 ? Math.log2(size) + 0.5 * Math.log2(6 / (this.samples * Math.pow(roughness, 4))) + 0.5 : 0
                this._render(target, lod, this._ggx)
            }
        }

        source.dispose()
        for (const m of [copy, this._ggx, this._integration]) m.uniforms.envMap.value = null
        return target
    }

    dispose() {
        for (const m of [this._equirect, this._cube, this._ggx, this._integration]) m.dispose()
        this._box.geometry.dispose()
    }

    private _render(target: WebGLCubeRenderTarget, lod: number, material: ShaderMaterial) {
        this._box.material = material
        this._camera.renderTarget = target
        this._camera.activeMipmapLevel = lod
        // WebGLRenderer uses the target viewport without scaling it to the active mip
        target.viewport.set(0, 0, target.width >> lod, target.width >> lod)
        this._camera.update(this._renderer, this._box as any)
        target.viewport.set(0, 0, target.width, target.width)
    }
}

function isCubeMap(texture: Texture) {
    return texture.mapping === CubeReflectionMapping || texture.mapping === CubeRefractionMapping
}

const targetOptions = (generateMipmaps: boolean) => ({
    minFilter: LinearMipmapLinearFilter,
    generateMipmaps,
    type: HalfFloatType,
    colorSpace: LinearSRGBColorSpace,
    depthBuffer: false,
})

function cubeMaterial(name: string, uniforms: Record<string, IUniform>, fragmentShader: string) {
    return new ShaderMaterial({
        name, uniforms, fragmentShader,
        vertexShader: ShaderChunk.cube_vert,
        side: BackSide,
        blending: NoBlending,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
    })
}

function equirectMaterial() {
    return cubeMaterial('GGXEnvMapEquirect', {envMap: {value: null}}, /* glsl */`

varying vec3 vWorldDirection;

uniform sampler2D envMap;

#include <common>

void main() {

    // Average four subpixel samples to preserve small, bright features.
    vec3 direction = normalize( vWorldDirection );
    vec3 dx = dFdx( direction ) * 0.25;
    vec3 dy = dFdy( direction ) * 0.25;

    vec3 color = textureLod( envMap, equirectUv( normalize( direction - dx - dy ) ), 0.0 ).rgb;
    color += textureLod( envMap, equirectUv( normalize( direction + dx - dy ) ), 0.0 ).rgb;
    color += textureLod( envMap, equirectUv( normalize( direction - dx + dy ) ), 0.0 ).rgb;
    color += textureLod( envMap, equirectUv( normalize( direction + dx + dy ) ), 0.0 ).rgb;
    gl_FragColor = vec4( color * 0.25, 1.0 );

}
`)
}

function cubemapMaterial() {
    return cubeMaterial('GGXEnvMapCube', {envMap: {value: null}, flipEnvMap: {value: -1}}, /* glsl */`

varying vec3 vWorldDirection;

uniform samplerCube envMap;
uniform float flipEnvMap;

void main() {

    gl_FragColor = vec4( textureLod( envMap, vec3( flipEnvMap * vWorldDirection.x, vWorldDirection.yz ), 0.0 ).rgb, 1.0 );

}
`)
}

function ggxMaterial(samples: number) {
    return cubeMaterial('GGXEnvMapConvolution', {envMap: {value: null}, roughness: {value: 0}, lodBias: {value: 0}}, /* glsl */`

#define GGX_SAMPLES ${Math.round(samples)}u

varying vec3 vWorldDirection;

uniform samplerCube envMap;
uniform float roughness;
uniform float lodBias;

#include <common>

// Van der Corput radical inverse
float radicalInverse_VdC( uint bits ) {

    bits = ( bits << 16u ) | ( bits >> 16u );
    bits = ( ( bits & 0x55555555u ) << 1u ) | ( ( bits & 0xAAAAAAAAu ) >> 1u );
    bits = ( ( bits & 0x33333333u ) << 2u ) | ( ( bits & 0xCCCCCCCCu ) >> 2u );
    bits = ( ( bits & 0x0F0F0F0Fu ) << 4u ) | ( ( bits & 0xF0F0F0F0u ) >> 4u );
    bits = ( ( bits & 0x00FF00FFu ) << 8u ) | ( ( bits & 0xFF00FF00u ) >> 8u );
    return float( bits ) * 2.3283064365386963e-10; // / 0x100000000

}

// Hammersley sequence
vec2 hammersley( uint i, uint N ) {

    return vec2( float( i ) / float( N ), radicalInverse_VdC( i ) );

}

void main() {

    vec3 N = normalize( vWorldDirection );

    // For very low roughness, just sample the environment directly
    if ( roughness < 0.001 ) {

        gl_FragColor = vec4( textureLod( envMap, N, 0.0 ).rgb, 1.0 );
        return;

    }

    float alpha = roughness * roughness;
    float alpha2 = alpha * alpha;

    // Tangent space basis for VNDF sampling
    vec3 up = abs( N.z ) < 0.999 ? vec3( 0.0, 0.0, 1.0 ) : vec3( 1.0, 0.0, 0.0 );
    vec3 tangent = normalize( cross( up, N ) );
    vec3 bitangent = cross( N, tangent );

    vec3 prefilteredColor = vec3( 0.0 );
    float totalWeight = 0.0;

    for ( uint i = 0u; i < GGX_SAMPLES; i ++ ) {

        vec2 Xi = hammersley( i, GGX_SAMPLES );

        // With V = N, sample the reflected direction directly.
        float invQ = 1.0 / ( 1.0 - Xi.x + alpha2 * Xi.x );
        float NdotL = ( 1.0 - Xi.x - alpha2 * Xi.x ) * invQ;

        if ( NdotL > 0.0 ) {

            float phi = 2.0 * PI * Xi.y;
            float sinTheta = 2.0 * alpha * sqrt( Xi.x * ( 1.0 - Xi.x ) ) * invQ;
            vec3 L = N * NdotL + ( tangent * cos( phi ) + bitangent * sin( phi ) ) * sinTheta;

            // Match the source mip to the sample's solid angle. The terms
            // independent of the sample are precomputed in lodBias.
            float d = alpha2 * invQ;
            float lod = max( log2( d ) + lodBias, 0.0 );

            // Weight by NdotL for the split-sum approximation
            prefilteredColor += textureLod( envMap, L, lod ).rgb * NdotL;
            totalWeight += NdotL;

        }

    }

    gl_FragColor = vec4( prefilteredColor / totalWeight, 1.0 );

}
`)
}

function integrationMaterial() {
    return cubeMaterial('GGXEnvMapIntegration', {
        envMap: {value: null}, roughness: {value: 0}, sourceLod: {value: 0},
        sourceSize: {value: INTEGRATION_SIZE}, // a uniform so the loops aren't unrolled
    }, /* glsl */`

varying vec3 vWorldDirection;

uniform samplerCube envMap;
uniform float roughness;
uniform float sourceLod;
uniform int sourceSize;

void main() {

    vec3 N = normalize( vWorldDirection );

    float alpha = roughness * roughness;
    float alpha2 = alpha * alpha;

    float texelSize = 2.0 / float( sourceSize );

    vec3 prefilteredColor = vec3( 0.0 );
    float totalWeight = 0.0;

    // Pair opposite texels: only the one in N's hemisphere contributes.
    for ( int face = 0; face < 3; face ++ ) {

        for ( int y = 0; y < sourceSize; y ++ ) {

            for ( int x = 0; x < sourceSize; x ++ ) {

                vec2 uv = ( vec2( x, y ) + 0.5 ) * texelSize - 1.0;
                vec3 texelDirection = face == 0 ? vec3( 1.0, uv ) : ( face == 1 ? vec3( uv.x, 1.0, uv.y ) : vec3( uv, 1.0 ) );

                float invDistance = inversesqrt( 1.0 + dot( uv, uv ) );
                float NdotL = dot( N, texelDirection );
                texelDirection *= NdotL < 0.0 ? - 1.0 : 1.0;
                NdotL = abs( NdotL ) * invDistance;

                // With V = N, NdotH squared is ( 1 + NdotL ) / 2. Common factors
                // in the GGX distribution and texel solid angle cancel when normalized.
                float d = 1.0 + alpha2 + ( alpha2 - 1.0 ) * NdotL;
                float weight = NdotL * invDistance * invDistance * invDistance / ( d * d );

                prefilteredColor += textureLod( envMap, texelDirection, sourceLod ).rgb * weight;
                totalWeight += weight;

            }

        }

    }

    gl_FragColor = vec4( prefilteredColor / totalWeight, 1.0 );

}
`)
}
