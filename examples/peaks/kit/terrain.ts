import {DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, LinearSRGBColorSpace, MaterialExtension, PhysicalMaterial, RepeatWrapping, SRGBColorSpace, UnsignedByteType, Vector3} from 'threepipe'
import {asset} from './assets.js'
import {clamp01} from './noise.js'

/**
 * A ground of up to four scanned layers (Poly Haven, CC0), blended per pixel by painted weights and the layers' own
 * height maps (sand fills the gaps between stones instead of a soft cross-fade). Layer 3 is projected from three axes,
 * for steep faces. The layers are packed into two texture arrays (albedo + roughness, normal + height).
 */

export interface TerrainLayer {
    /** Poly Haven texture id (https://polyhaven.com/textures), or a custom set of urls. */
    id: string
    /** Size of one texture tile in meters. */
    tile: number
    /** Multiplies the albedo (linear). */
    tint?: [number, number, number]
    /** Multiplies the roughness. */
    roughness?: number
    /** Normal strength. */
    normal?: number
}

/** GLSL hooks: `color` after the vertex colour, `normal` after the layers' normals, `head` their declarations. */
export interface TerrainShader {head?: string, color?: string, normal?: string, uniforms?: Record<string, {value: any}>}

const PH_TEX = 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg'

async function loadPixels(url: string, size: number): Promise<Uint8ClampedArray | undefined> {
    try {
        const res = await fetch(asset(url))
        if (!res.ok) throw new Error(res.status + ' ' + url)
        const bmp = await createImageBitmap(await res.blob())
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = size
        const ctx = canvas.getContext('2d', {willReadFrequently: true})!
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(bmp, 0, 0, size, size)
        bmp.close()
        return ctx.getImageData(0, 0, size, size).data
    } catch (e) {
        console.warn('terrain: could not load', url, e)
        return undefined
    }
}

/** Poly Haven texture set for a layer: diffuse, roughness, GL normal, displacement. */
async function loadLayer(l: TerrainLayer, res: string, size: number) {
    const base = `${PH_TEX}/${res}/${l.id}/${l.id}`
    const [diff, rough, nor, disp] = await Promise.all([
        loadPixels(`${base}_diff_${res}.jpg`, size),
        loadPixels(`${base}_rough_${res}.jpg`, size),
        loadPixels(`${base}_nor_gl_${res}.jpg`, size),
        loadPixels(`${base}_disp_${res}.jpg`, size),
    ])
    return {diff, rough, nor, disp}
}

function arrayTexture(data: Uint8Array, size: number, depth: number, srgb: boolean) {
    const t = new DataArrayTexture(data as any, size, size, depth)
    t.format = 1023 // RGBAFormat
    t.type = UnsignedByteType
    t.wrapS = t.wrapT = RepeatWrapping
    t.minFilter = LinearMipmapLinearFilter
    t.magFilter = LinearFilter
    t.generateMipmaps = true
    t.anisotropy = 8
    t.colorSpace = srgb ? SRGBColorSpace : LinearSRGBColorSpace
    t.needsUpdate = true
    return t
}

/**
 * A layer from a folder of our own (scans repacked as WebP, a quarter of the size): <id>_diff, <id>_nor and <id>_rh
 * (roughness in red, height in green) at 1k and 2k.
 */
async function loadPacked(folder: string, l: TerrainLayer, res: string, size: number) {
    const [diff, nor, rh] = await Promise.all(['diff', 'nor', 'rh'].map(k => loadPixels(`${folder}${l.id}_${k}_${res}.webp`, size)))
    return {diff, rough: rh, nor, disp: rh?.subarray(1)}
}

/** Packs the layers into two RGBA texture arrays: albedo + roughness, normal + height. */
export async function loadTerrainLayers(layers: TerrainLayer[], res: '1k' | '2k' = '1k', size = res === '2k' ? 2048 : 1024, folder?: string) {
    const n = Math.min(4, layers.length)
    // on a phone a layer at a time, to bound the number of decoded source images
    const load = (l: TerrainLayer) => folder ? loadPacked(folder, l, res, size) : loadLayer(l, res, size), all = size > 512 ? layers.slice(0, n).map(load) : undefined
    const px = size * size
    const albedo = new Uint8Array(px * 4 * 4)
    const normal = new Uint8Array(px * 4 * 4)
    for (let i = 0; i < 4; i++) {
        const L = i < n ? await (all?.[i] ?? load(layers[i])) : undefined
        const a = i * px * 4
        for (let p = 0; p < px; p++) {
            const o = p * 4
            albedo[a + o] = L?.diff ? L.diff[o] : 128
            albedo[a + o + 1] = L?.diff ? L.diff[o + 1] : 128
            albedo[a + o + 2] = L?.diff ? L.diff[o + 2] : 128
            albedo[a + o + 3] = L?.rough ? L.rough[o] : 200
            normal[a + o] = L?.nor ? L.nor[o] : 128
            normal[a + o + 1] = L?.nor ? L.nor[o + 1] : 128
            normal[a + o + 2] = L?.nor ? L.nor[o + 2] : 255
            normal[a + o + 3] = L?.disp ? L.disp[o] : 128
        }
    }
    return {albedo: arrayTexture(albedo, size, 4, true), normal: arrayTexture(normal, size, 4, false)}
}

const terrainVert = /* glsl */`
attribute vec4 splat;
varying vec4 vSplat;
varying vec3 vTerrainPos;
varying vec3 vTerrainNormal;
`

const terrainFrag = /* glsl */`
uniform highp sampler2DArray terrainAlbedo;
uniform highp sampler2DArray terrainNormal;
uniform vec4 terrainTile;
uniform vec4 terrainRough;
uniform vec4 terrainNormalScale;
uniform vec3 terrainTint[4];
uniform float terrainBlendDepth;
varying vec4 vSplat;
varying vec3 vTerrainPos;
varying vec3 vTerrainNormal;

vec3 terrainWorldNormal;
vec4 terrainW;

// Two samples of a layer at different scales and rotations, mixed by a low-frequency pattern: hides tiling. The
// reads take explicit gradients (of uv, so the filtering is that of an implicit read): they sit in branches on the
// layer weights, which differ between neighbouring pixels, where implicit derivatives are undefined.
vec4 terrainSample(highp sampler2DArray tex, vec2 uv, float layer, vec2 gx, vec2 gy) {
    vec4 a = textureGrad(tex, vec3(uv, layer), gx, gy);
    mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
    vec2 uv2 = r * uv * 0.43 + 0.37;
    vec4 b = textureGrad(tex, vec3(uv2, layer), r * gx * 0.43, r * gy * 0.43);
    float m = smoothstep(0.35, 0.65, 0.5 + 0.5 * sin(uv.x * 0.31 + 1.7 * sin(uv.y * 0.23)) * cos(uv.y * 0.27 - 1.3 * sin(uv.x * 0.19)));
    return mix(a, b, m * 0.6);
}

// Below this weight a triplanar projection is not read (it would change the result by less than 1/500).
#define TERRAIN_TRI_MIN 0.002

// Triplanar weights from the world normal, sharpened.
vec3 terrainTriW(vec3 n) {
    vec3 w = pow(abs(n), vec3(6.0));
    return w / (w.x + w.y + w.z);
}
`

/**
 * A PhysicalMaterial with the terrain splat extension. Albedo, roughness and normal come from the layer arrays;
 * the vertex color multiplies the albedo (tint).
 */
export function terrainMaterial(layers: TerrainLayer[], textures: {albedo: DataArrayTexture, normal: DataArrayTexture}, hooks: TerrainShader = {}) {
    const m = new PhysicalMaterial({color: '#ffffff', roughness: 1, metalness: 0})
    m.vertexColors = true
    m.name = 'Terrain'
    const pad = <T>(f: (l: TerrainLayer) => T, d: T) => [0, 1, 2, 3].map(i => layers[i] ? f(layers[i]) : d)
    const tiles = pad(l => 1 / l.tile, 1)
    const rough = pad(l => l.roughness ?? 1, 1)
    const nrm = pad(l => l.normal ?? 1, 1)
    const tints = pad(l => new Vector3(...l.tint ?? [1, 1, 1]), new Vector3(1, 1, 1))
    const uniforms = {
        terrainAlbedo: {value: textures.albedo},
        terrainNormal: {value: textures.normal},
        terrainTile: {value: tiles},
        terrainRough: {value: rough},
        terrainNormalScale: {value: nrm},
        terrainTint: {value: tints},
        terrainBlendDepth: {value: 0.25},
        ...hooks.uniforms,
    }
    let hookKey = 0
    if (hooks.head || hooks.color || hooks.normal) for (const s of [hooks.head, hooks.color, hooks.normal].join('|')) hookKey = (Math.imul(hookKey, 31) + s.charCodeAt(0)) | 0
    const ext: MaterialExtension = {
        extraUniforms: uniforms as any,
        parsVertexSnippet: terrainVert,
        parsFragmentSnippet: terrainFrag + (hooks.head ?? ''),
        shaderExtender: (shader) => {
            shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
    vSplat = splat;
    vTerrainPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
    vTerrainNormal = normalize(mat3(modelMatrix) * objectNormal);
`)
            shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
    terrainWorldNormal = normalize(vTerrainNormal);
    vec2 tuv = vTerrainPos.xz;
    vec3 tw3 = terrainTriW(terrainWorldNormal);
    vec3 tgx = dFdx(vTerrainPos), tgy = dFdy(vTerrainPos);
    // The painted weights first: a layer without weight at a pixel can never win the height blend below and adds
    // nothing, so it is not read (most pixels have one or two layers; the triplanar cliff layer alone is 12 reads).
    vec4 tw = max(vSplat, vec4(0.0));
    tw /= max(1e-4, tw.x + tw.y + tw.z + tw.w);
    // Layers without weight never win (they could, by their height map alone, and leave no weight at all).
    vec4 tpresent = step(vec4(1e-3), tw);
    vec4 tA[4];
    vec4 tN[4];
    for (int i = 0; i < 3; i++) {
        tA[i] = vec4(0.5, 0.5, 0.5, 0.8);
        tN[i] = vec4(0.5, 0.5, 1.0, 0.5);
        if (tpresent[i] > 0.0) {
            float s = terrainTile[i];
            tA[i] = terrainSample(terrainAlbedo, tuv * s, float(i), tgx.xz * s, tgy.xz * s);
            tN[i] = terrainSample(terrainNormal, tuv * s, float(i), tgx.xz * s, tgy.xz * s);
        }
    }
    tA[3] = vec4(0.5, 0.5, 0.5, 0.8);
    tN[3] = vec4(0.5, 0.5, 1.0, 0.5);
    if (tpresent.w > 0.0) {
        // Layer 3 (cliffs): triplanar.
        float s = terrainTile[3];
        vec4 a3 = vec4(0.0), n3 = vec4(0.0);
        if (tw3.x > TERRAIN_TRI_MIN) {
            a3 += terrainSample(terrainAlbedo, vTerrainPos.zy * s, 3.0, tgx.zy * s, tgy.zy * s) * tw3.x;
            n3 += terrainSample(terrainNormal, vTerrainPos.zy * s, 3.0, tgx.zy * s, tgy.zy * s) * tw3.x;
        }
        if (tw3.y > TERRAIN_TRI_MIN) {
            a3 += terrainSample(terrainAlbedo, vTerrainPos.xz * s, 3.0, tgx.xz * s, tgy.xz * s) * tw3.y;
            n3 += terrainSample(terrainNormal, vTerrainPos.xz * s, 3.0, tgx.xz * s, tgy.xz * s) * tw3.y;
        }
        if (tw3.z > TERRAIN_TRI_MIN) {
            a3 += terrainSample(terrainAlbedo, vTerrainPos.xy * s, 3.0, tgx.xy * s, tgy.xy * s) * tw3.z;
            n3 += terrainSample(terrainNormal, vTerrainPos.xy * s, 3.0, tgx.xy * s, tgy.xy * s) * tw3.z;
        }
        tA[3] = a3;
        // Keep the projected normals apart for the normal step below.
        tN[3] = vec4(0.5, 0.5, 1.0, n3.a);
    }
    // Height blending: a layer wins where its own height map stands above the others.
    vec4 th = vec4(tN[0].a, tN[1].a, tN[2].a, tN[3].a) + tw * 1.5 - (1.0 - tpresent) * 10.0;
    float tmax = max(max(th.x, th.y), max(th.z, th.w));
    tw = max(th - (tmax - terrainBlendDepth), vec4(0.0)) * tpresent;
    tw /= max(1e-4, tw.x + tw.y + tw.z + tw.w);
    terrainW = tw;
    vec3 talb = vec3(0.0);
    float trough = 0.0;
    for (int i = 0; i < 4; i++) {
        talb += tA[i].rgb * terrainTint[i] * tw[i];
        trough += tA[i].a * terrainRough[i] * tw[i];
    }
    diffuseColor.rgb *= talb;
`)
            shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
    #ifdef TERRAIN_NAN_DEBUG
    if (any(isnan(gl_FragColor)) || any(isinf(gl_FragColor))) gl_FragColor = vec4(100.0, 0.0, 100.0, 1.0);
    #endif
`)
            shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
    float roughnessFactor = roughness * trough;
`)
            shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `
    {
        // Whiteout-blended planar normals for layers 0-2 (projected on xz), triplanar for layer 3, in world space.
        vec3 n = terrainWorldNormal;
        vec3 wn = vec3(0.0);
        for (int i = 0; i < 3; i++) {
            if (tw[i] <= 0.0) continue; // 0 * NaN is NaN: skip, do not weight
            vec3 t = tN[i].xyz * 2.0 - 1.0;
            t.xy *= terrainNormalScale[i];
            vec3 ny = vec3(t.x + n.x, abs(n.y) * t.z, -t.y + n.z);
            wn += ny * (tw[i] * inversesqrt(max(dot(ny, ny), 1e-8)));
        }
        if (tw.w > 0.0) {
            float s = terrainTile[3];
            float ns = terrainNormalScale[3];
            vec3 tri = vec3(0.0);
            if (tw3.x > TERRAIN_TRI_MIN) {
                vec3 tx = textureGrad(terrainNormal, vec3(vTerrainPos.zy * s, 3.0), tgx.zy * s, tgy.zy * s).xyz * 2.0 - 1.0;
                tx.xy *= ns;
                vec3 nX = vec3(n.x * tx.z, tx.y + n.y, tx.x + n.z);
                nX.x = abs(nX.x) * sign(n.x);
                tri += nX * tw3.x;
            }
            if (tw3.y > TERRAIN_TRI_MIN) {
                vec3 ty = textureGrad(terrainNormal, vec3(vTerrainPos.xz * s, 3.0), tgx.xz * s, tgy.xz * s).xyz * 2.0 - 1.0;
                ty.xy *= ns;
                vec3 nY = vec3(ty.x + n.x, n.y * ty.z, -ty.y + n.z);
                nY.y = abs(nY.y) * sign(n.y);
                tri += nY * tw3.y;
            }
            if (tw3.z > TERRAIN_TRI_MIN) {
                vec3 tz = textureGrad(terrainNormal, vec3(vTerrainPos.xy * s, 3.0), tgx.xy * s, tgy.xy * s).xyz * 2.0 - 1.0;
                tz.xy *= ns;
                vec3 nZ = vec3(tz.x + n.x, tz.y + n.y, n.z * tz.z);
                nZ.z = abs(nZ.z) * sign(n.z);
                tri += nZ * tw3.z;
            }
            wn += tri * (tw.w * inversesqrt(max(dot(tri, tri), 1e-8)));
        }
        normal = normalize((viewMatrix * vec4(normalize(wn + n * 1e-3), 0.0)).xyz);
    }
${hooks.normal ? `    {\n${hooks.normal}\n    }\n` : ''}`)
            if (hooks.color) shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    {
${hooks.color}
    }
`)
        },
        computeCacheKey: () => 'terrain-splat-2' + (hookKey ? '-' + hookKey.toString(36) : ''),
        // Only the terrain's own PhysicalMaterial: passes that render the object with a ShaderMaterial of their own
        // (G-buffer, depth) would get the varyings without the vertex code that writes them.
        isCompatible: (material) => (material as PhysicalMaterial).isPhysicalMaterial === true,
    }
    m.registerMaterialExtensions([ext])
    m.userData.terrainUniforms = uniforms
    return m
}

/** Sum of weights helper for paint rules: sets layer i to v and scales the others by (1 - v). */
export function blendLayer(w: number[], i: number, v: number) {
    v = clamp01(v)
    for (let k = 0; k < w.length; k++) w[k] *= 1 - v
    w[i] += v
}
