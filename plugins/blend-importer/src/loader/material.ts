import type {Texture} from 'three'
import {decodeTGA} from './tga.js'
import {decodeTIFF, isTIFF} from './tiff'
import {flattenNodeTree} from './nodeTree'
import {Ctx} from './ctx'

// Material.blend_flag bit for the "Backface Culling" toggle (DNA_material_types.h: MA_BL_CULL_BACKFACE).
// The Python `use_backface_culling` property binds to this exact bit (rna_material.cc:1136).
const MA_BL_CULL_BACKFACE = 1 << 2
// Material.blend_method: alpha-clip cutout (DNA_material_types.h: MA_BM_CLIP). HASHED(4)/BLEND(5)/SOLID(0)
// map to alpha blend; only CLIP becomes an alpha test.
const MA_BM_CLIP = 3

// Faithful-ish port of Blender's glTF exporter material extraction (Principled BSDF -> glTF PBR),
// mapped onto three.js MeshPhysicalMaterial (which is glTF-first). Reference:
//   .repos/gltf-blender-io/addons/io_scene_gltf2/blender/exp/material/{pbr_metallic_roughness,materials,search_node_tree}.py
// We read the shader that feeds the active Material Output, take each property from its named socket
// (constant default or a packed Image Texture), and apply the same defaults/clamps the exporter uses.
// Only packed images load (external file-path images are skipped). Linear vs sRGB matches glTF convention:
// base color + emissive factors are linear (Blender scene-linear == three.js linear); base/emissive
// textures are sRGB, all other maps (roughness/metallic/normal) are linear.

// ── Node-tree helpers ───────────────────────────────────────────────
export function listBaseToArray(lb: any): any[] {
    const out: any[] = []
    if (!lb) return out
    let n = lb.first, guard = 0
    while (n && guard++ < 8192) { out.push(n); n = n.next }
    return out
}
export const idnameOf = (n: any): string => (n && typeof n.idname === 'string' ? n.idname : '')
const nameOf = (s: any): string => (s && typeof s.name === 'string' ? s.name : '')

export function socketByName(sockets: any[], ...names: string[]): any {
    for (const name of names) {
        const s = sockets.find(x => nameOf(x) === name)
        if (s) return s
    }
    return null
}
export function inputsOf(node: any): any[] { return node ? listBaseToArray(node.inputs) : [] }

// A socket's constant value (bNodeSocketValueRGBA/Float/Vector expose default_value.value).
export function socketConst(sock: any): any {
    const dv = sock && sock.default_value
    if (!dv) return undefined
    return dv.value !== undefined ? dv.value : rawSocketValue(dv, sock.type)
}

// Blender 2.80 and older write a socket's default value as raw bytes (`writedata`, no struct type), so the
// parser can't give it fields, and every unlinked color and factor read as missing: a plain red Principled
// BSDF came out white. Read it by the socket's type instead, with the bNodeSocketValue* layouts of
// DNA_node_types.h (the same from 2.6x to 5.x): Float/Int `{int subtype; value; min, max}`, Vector
// `{int subtype; float value[3]; ...}`, RGBA `{float value[4]}`, Boolean `{char value; ...}`.
const SOCK_FLOAT = 0, SOCK_VECTOR = 1, SOCK_RGBA = 2, SOCK_BOOLEAN = 4, SOCK_INT = 6 // eNodeSocketDatatype
function rawSocketValue(dv: any, type: unknown): number | number[] | undefined {
    const bf = dv.__blender_file__
    const at = dv.__data_address__
    const size = dv.__byte_length__
    if (!bf?.dv || typeof at !== 'number' || typeof size !== 'number') return undefined
    const le = bf.template?.endianess
    const floats = (offset: number, n: number) => {
        if (offset + n * 4 > size) return undefined
        const out: number[] = []
        for (let i = 0; i < n; i++) out.push(bf.dv.getFloat32(at + offset + i * 4, le))
        return out
    }
    switch (type) {
    case SOCK_FLOAT: return floats(4, 1)?.[0]
    case SOCK_VECTOR: return floats(4, 3)
    case SOCK_RGBA: return floats(0, 4)
    case SOCK_INT: return size >= 8 ? bf.dv.getInt32(at + 4, le) : undefined
    case SOCK_BOOLEAN: return size >= 1 ? bf.dv.getInt8(at) : undefined
    default: return undefined
    }
}
const num = (v: any): number | undefined => (typeof v === 'number' ? v : undefined)
const clamp01 = (c: number) => Math.max(0, Math.min(1, c))

// Follow the link into `socket`, hopping through Reroute nodes, and return the source node.
function nodeFeeding(links: any[], socket: any): any {
    if (!socket) return null
    let link = links.find(l => l.tosock === socket)
    let guard = 0
    while (link && idnameOf(link.fromnode).includes('Reroute') && guard++ < 32) {
        const re = inputsOf(link.fromnode)[0]
        link = links.find(l => l.tosock === re)
    }
    return link ? link.fromnode : null
}

// The link into `socket`, through Reroute nodes (as nodeFeeding, keeping the socket it comes from).
function linkFeeding(links: any[], socket: any): any {
    let link = socket ? links.find(l => l.tosock === socket) : undefined
    for (let guard = 0; link && idnameOf(link.fromnode).includes('Reroute') && guard < 32; guard++) {
        const re = inputsOf(link.fromnode)[0]
        link = links.find(l => l.tosock === re)
    }
    return link
}

// MA_RAMP_* (DNA_material_types.h), the Mix node's blend types this evaluates
const MA_RAMP_BLEND = 0, MA_RAMP_MULT = 2
/**
 * The constant a socket carries: its own value when unlinked, an RGB or Value node's, or a Mix node's (Mix or
 * Multiply, `ramp_blend` in `BLI_math_color_blend`) on constant inputs. Blender's exporter reads a material with its
 * constant nodes folded this way (`InlineShaderNodes`), so a colour mixed from constants, or one passed into a node
 * group and mixed there, gives its value. Undefined for anything else (a texture, another node).
 */
export function constantOf(links: any[], socket: any, depth = 0): any {
    const link = linkFeeding(links, socket)
    if (!link) return socketConst(socket)
    if (depth > 16) return undefined
    const node = link.fromnode, id = idnameOf(node)
    if (id === 'ShaderNodeRGB' || id === 'ShaderNodeValue') return socketConst(link.fromsock)
    let fac: any, a: any, b: any, blend: number, clampFac: boolean
    const ins = inputsOf(node)
    const byId = (identifier: string) => ins.find(x => x.identifier === identifier)
    if (id === 'ShaderNodeMix') {
        const st = node.storage ?? {}
        // Result_Float / Result_Vector / Result_Color: the inputs of that type
        const kind = String(link.fromsock?.identifier ?? '').replace('Result_', '')
        if (!['Float', 'Vector', 'Color'].includes(kind)) return undefined
        fac = constantOf(links, byId('Factor_Float'), depth + 1)
        a = constantOf(links, byId('A_' + kind), depth + 1)
        b = constantOf(links, byId('B_' + kind), depth + 1)
        blend = kind === 'Color' ? st.blend_type ?? MA_RAMP_BLEND : MA_RAMP_BLEND
        clampFac = !!st.clamp_factor
    } else if (id === 'ShaderNodeMixRGB') {
        fac = constantOf(links, byId('Fac') ?? ins[0], depth + 1)
        a = constantOf(links, byId('Color1') ?? ins[1], depth + 1)
        b = constantOf(links, byId('Color2') ?? ins[2], depth + 1)
        blend = node.custom1 ?? MA_RAMP_BLEND
        clampFac = true
    } else return undefined
    // colours and vectors read as typed arrays
    const list = (v: any) => v && typeof v === 'object' && typeof v.length === 'number' ? Array.from(v as ArrayLike<number>) : v
    a = list(a)
    b = list(b)
    if (typeof fac !== 'number' || a === undefined || b === undefined) return undefined
    const f = clampFac ? clamp01(fac) : fac
    const one = (x: number, y: number) => blend === MA_RAMP_MULT ? x * (1 - f + f * y) : x * (1 - f) + y * f
    if (blend !== MA_RAMP_BLEND && blend !== MA_RAMP_MULT) return undefined
    if (typeof a === 'number' && typeof b === 'number') return one(a, b)
    if (Array.isArray(a) && Array.isArray(b)) return a.map((x: number, i: number) => i < 3 ? one(x, b[i]) : x)
    return undefined
}

// ── Packed image -> three.js Texture ────────────────────────────────
function imageMime(b: Uint8Array): string | null {
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png'
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
    if (b[0] === 0x42 && b[1] === 0x4d) return 'image/bmp'
    if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return 'image/webp'
    return null
}
// The number of colour components in a JPEG's frame header (SOFn): 1 grey, 3 colour, 4 CMYK or YCCK; 0 if not found.
export function jpegComponents(b: Uint8Array): number {
    let i = 2
    while (i + 9 < b.length) {
        if (b[i] !== 0xff) return 0
        const marker = b[i + 1]
        if (marker === 0xff) { i++; continue } // fill byte
        if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { i += 2; continue } // no length
        if (marker === 0xda || marker === 0xd9) return 0 // scan data before any frame header
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return b[i + 9]
        i += 2 + ((b[i + 2] << 8) | b[i + 3])
    }
    return 0
}
const imageName = (img: any): string => (typeof img?.aname === 'string' ? img.aname : '') || (typeof img?.name === 'string' ? img.name : '') || 'blendTexture'

// ── Downsizing (Ctx.maxTextureSize) ───────────────────────────────
function makeCanvas(width: number, height: number): any {
    if (typeof document !== 'undefined') {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        return canvas
    }
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height)
    return null
}

// `image` (an <img>, canvas or ImageBitmap) drawn at most `max` pixels on its longest side, keeping its aspect
// ratio, or undefined when it is small enough already (or there is no canvas to draw on). With `always`, drawn
// even when it is small enough, at its own size.
function downsized(image: any, max: number | undefined, always = false): any {
    const w = image.naturalWidth || image.width, h = image.naturalHeight || image.height
    if (!(w > 0 && h > 0)) return undefined
    const shrink = !!max && max > 0 && Math.max(w, h) > max
    if (!shrink && !always) return undefined
    const scale = shrink ? max! / Math.max(w, h) : 1
    const width = Math.max(1, Math.round(w * scale)), height = Math.max(1, Math.round(h * scale))
    const canvas = makeCanvas(width, height)
    const c2d = canvas && canvas.getContext('2d')
    if (!c2d) return undefined
    c2d.imageSmoothingEnabled = true
    c2d.imageSmoothingQuality = 'high'
    c2d.drawImage(image, 0, 0, width, height)
    return canvas
}

function setDownsized(texture: Texture, ctx: Ctx) {
    if (ctx.downsizedMipmaps !== false) return
    texture.generateMipmaps = false
    texture.minFilter = ctx.LinearFilter
}

// A packed TGA (Blender packs whatever file the image came from): decoded here, since browsers can't.
function tgaTexture(bytes: Uint8Array, img: any, srgb: boolean, ctx: Ctx): Texture | null {
    let tga
    try {
        tga = decodeTGA(bytes.buffer as ArrayBuffer)
    } catch (e) {
        return null
    }
    let texture: Texture
    const full = ctx.maxTextureSize && Math.max(tga.width, tga.height) > ctx.maxTextureSize ? makeCanvas(tga.width, tga.height) : null
    const small = full && (() => {
        full.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(tga.data.buffer, tga.data.byteOffset, tga.data.byteLength), tga.width, tga.height), 0, 0)
        return downsized(full, ctx.maxTextureSize)
    })()
    if (small) {
        // rows top-down like an image, so the texture's default flipY is right
        texture = new ctx.Texture(small)
        setDownsized(texture, ctx)
    } else {
        texture = new ctx.DataTexture(tga.data, tga.width, tga.height)
        // Rows are top-down like an image, so upload flipped like one; DataTexture defaults to Nearest, no mips.
        texture.flipY = true
        texture.generateMipmaps = true
        texture.minFilter = ctx.LinearMipmapLinearFilter
        texture.magFilter = ctx.LinearFilter
    }
    if (srgb) ctx.setSRGB(texture)
    texture.name = imageName(img)
    texture.needsUpdate = true
    return texture
}

// A packed TIFF (Blender reads them; browsers don't): decoded by UTIF.js, loaded on demand, then drawn to a canvas so
// the textures take it as they take an <img> (Ctx.maxTextureSize, mipmaps, flipped on upload). Like the <img> path,
// the users get the image when it is decoded; null where there is no canvas (Node).
function tiffTexture(bytes: Uint8Array, img: any, srgb: boolean, ctx: Ctx, entry: PackedImage): Texture | null {
    if (!makeCanvas(1, 1)?.getContext?.('2d') || typeof ImageData === 'undefined') return null // no 2D canvas: not decodable here
    const texture = new ctx.Texture()
    if (srgb) ctx.setSRGB(texture)
    texture.name = imageName(img)
    const decode = async() => {
        try {
            const tiff = await decodeTIFF(bytes.buffer as ArrayBuffer)
            const full = makeCanvas(tiff.width, tiff.height)
            full.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(tiff.data.buffer, tiff.data.byteOffset, tiff.width * tiff.height * 4), tiff.width, tiff.height), 0, 0)
            const small = downsized(full, ctx.maxTextureSize)
            for (const t of entry.users) {
                t.image = small ?? full
                if (small) setDownsized(t, ctx)
                t.needsUpdate = true
            }
            entry.loaded = true
        } catch (e) {
            if (ctx.onTextureIssue) ctx.onTextureIssue('packed-unsupported', imageName(img))
        }
    }
    const decoded = ctx.maxTextureSize && ctx.maxTextureSize > 0
        ? ctx.decodeQueue = (ctx.decodeQueue || Promise.resolve()).then(decode)
        : decode()
    if (ctx.onPending) ctx.onPending(decoded)
    return texture
}

// Load the packed image of an Image Texture node. `srgb` for color maps (base/emissive); false for data maps.
// Returns undefined when the image isn't packed, null when it is but can't be decoded here.
//
// Each packed image is decoded once per import and color space, into a texture kept in `ctx.packedImages` that no
// material uses: each node using the image gets a clone, which shares the image (and, on three r138+, the upload to
// the GPU) but has its own wrap and UV transform. Cloning the first node's texture instead passed its Mapping on to
// the next node. It used to be decoded again for every use: 44 decodes for 37 images in Blender's Mr Elephant demo.
interface PackedImage {texture: Texture | null | undefined, users: Texture[], loaded: boolean}
function packedTexture(imageNode: any, srgb: boolean, ctx: Ctx): Texture | null | undefined {
    const img = imageNode && imageNode.id
    if (!img) return undefined
    if (!ctx.packedImages) ctx.packedImages = new Map()
    let byColorSpace: Record<string, PackedImage> = ctx.packedImages.get(img)
    if (!byColorSpace) ctx.packedImages.set(img, byColorSpace = {})
    const key = srgb ? 'srgb' : 'linear'
    let entry = byColorSpace[key]
    if (!entry) {
        entry = byColorSpace[key] = {texture: undefined, users: [], loaded: false}
        entry.texture = decodePacked(img, srgb, ctx, entry)
        if (entry.texture) entry.users.push(entry.texture)
    }
    if (!entry.texture) return entry.texture
    const clone = entry.texture.clone()
    entry.users.push(clone)
    if (entry.loaded) clone.needsUpdate = true
    return clone
}

function decodePacked(img: any, srgb: boolean, ctx: Ctx, entry: PackedImage): Texture | null | undefined {
    const pf = img.packedfile || (img.packedfiles && img.packedfiles.first && img.packedfiles.first.packedfile)
    const block = pf && pf.data
    const size = pf && typeof pf.size === 'number' ? pf.size : 0
    if (!block || block.__data_address__ === undefined || size <= 0) return undefined
    // Bounds-check before constructing the view: a stale/corrupt PackedFile.size or address would otherwise
    // make `new Uint8Array(buffer, offset, size)` throw a RangeError that bubbles up and fails the whole
    // import. Skip the one bad texture instead.
    const buf = block.__blender_file__.byte.buffer
    if (block.__data_address__ + size > buf.byteLength) return null
    const bytes = new Uint8Array(buf, block.__data_address__, size).slice()
    const mime = imageMime(bytes)
    // A CMYK JPEG decodes in an <img>, but WebKit refuses to upload one to WebGL ("texSubImage2D: bad image
    // data"): it goes through a canvas, which holds RGBA.
    const viaCanvas = mime === 'image/jpeg' && jpegComponents(bytes) === 4
    if (!mime && isTIFF(bytes)) return tiffTexture(bytes, img, srgb, ctx, entry)
    if (!mime) {
        const tga = /\.tga$/i.test(String(img.name ?? '')) || /\.tga$/i.test(imageName(img)) ? tgaTexture(bytes, img, srgb, ctx) : null
        if (!tga && ctx.onTextureIssue) ctx.onTextureIssue('packed-unsupported', imageName(img))
        entry.loaded = !!tga
        return tga
    }
    if (typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof Image === 'undefined') return null
    const el = new Image()
    const texture = new ctx.Texture(el)
    if (srgb) ctx.setSRGB(texture)
    texture.name = imageName(img)
    const decode = () => new Promise<void>((resolve) => {
        const url = URL.createObjectURL(new Blob([bytes], {type: mime}))
        el.onload = () => {
            URL.revokeObjectURL(url)
            // Shrunk to Ctx.maxTextureSize: the textures get the small canvas and the full-size <img> is let go.
            const small = downsized(el, ctx.maxTextureSize)
            const drawn = small ?? (viaCanvas ? downsized(el, 0, true) : undefined)
            for (const t of entry.users) {
                if (drawn) t.image = drawn
                if (small) setDownsized(t, ctx)
                t.needsUpdate = true
            }
            entry.loaded = true
            resolve()
        }
        el.onerror = () => {
            URL.revokeObjectURL(url)
            if (ctx.onTextureIssue) ctx.onTextureIssue('packed-unsupported', imageName(img))
            resolve()
        }
        el.src = url
    })
    // With a size cap, one image at a time, so only one is ever in memory at full size; without, all at once.
    const decoded = ctx.maxTextureSize && ctx.maxTextureSize > 0
        ? ctx.decodeQueue = (ctx.decodeQueue || Promise.resolve()).then(decode)
        : decode()
    if (ctx.onPending) ctx.onPending(decoded)
    return texture
}
// Image source enum (DNA_image_types.h): GENERATED = 4, VIEWER = 5 have no backing file.
const IMA_SRC_GENERATED = 4, IMA_SRC_VIEWER = 5
// Resolve an Image Texture node's image to a Texture: packed bytes if embedded, else an external file
// load through threepipe's pipeline (ctx.loadExternalTexture, when provided). External images reference a
// file by path in `Image.name` (e.g. "//tex/wood.png"). `source` is usually IMA_SRC_FILE (1), but some
// files store 0 for a file reference that wasn't loaded at save time — so treat any non-packed image with
// a path as external, excluding only GENERATED/VIEWER (which have no real file).
// Map the Image Texture node's "Extension" (NodeTexImage.extension) to a three.js wrap mode. Blender's
// DEFAULT is Repeat (0) — three.js defaults to ClampToEdge, so without this any mesh whose UVs fall outside
// [0,1] (very common: tiled materials, the Poly Haven preview sphere whose unwrap spans U[-0.5,1.5]) clamps
// to the edge texel and smears it into stripes instead of tiling. SHD_IMAGE_EXTENSION_*: 0 Repeat, 1 Extend,
// 2 Clip, 3 Mirror.
function applyWrap(tex: Texture | null, imageNode: any, ctx: Ctx): Texture | null {
    if (!tex) return tex
    const ext = imageNode?.storage?.extension
    tex.wrapS = tex.wrapT = ext === 1 || ext === 2 ? ctx.ClampToEdgeWrapping : ext === 3 ? ctx.MirroredRepeatWrapping : ctx.RepeatWrapping
    // No needsUpdate: the texture hasn't been uploaded yet (an image still decoding, or a placeholder),
    // and flagging one without image data makes three warn on every frame.
    return tex
}
// Mapping node types (bNode.custom1) - DNA_node_types.h NODE_MAPPING_TYPE_*.
const NODE_MAPPING_TYPE_POINT = 0, NODE_MAPPING_TYPE_TEXTURE = 1, NODE_MAPPING_TYPE_VECTOR = 2

/**
 * The UV transform of a Mapping node, as Blender computes it (node_shader_mapping.cc), on a UV (u, v, 0):
 * Point `R(S v) + L`, Texture `R⁻¹(v - L) / S`, Vector `R(S v)`, with R the XYZ Euler rotation (Rz Ry Rx).
 * Returns the 2D affine map `[a, b, tx, c, d, ty]`: u' = a u + b v + tx, v' = c u + d v + ty. Null for a Normal
 * mapping, which isn't a UV transform.
 */
export function mappingUvTransform(type: number, loc: number[], rot: number[], scl: number[]): number[] | null {
    const [cx, cy, cz] = rot.map(Math.cos), [sx, sy, sz] = rot.map(Math.sin)
    // eul_to_mat3 (Rz * Ry * Rx), row-major
    const R = [
        [cy * cz, sx * sy * cz - cx * sz, cx * sy * cz + sx * sz],
        [cy * sz, sx * sy * sz + cx * cz, cx * sy * sz - sx * cz],
        [-sy, sx * cy, cx * cy],
    ]
    if (type === NODE_MAPPING_TYPE_POINT || type === NODE_MAPPING_TYPE_VECTOR) {
        const t = type === NODE_MAPPING_TYPE_POINT ? loc : [0, 0, 0]
        return [R[0][0] * scl[0], R[0][1] * scl[1], t[0], R[1][0] * scl[0], R[1][1] * scl[1], t[1]]
    }
    if (type === NODE_MAPPING_TYPE_TEXTURE) {
        // Rᵀ (v - L) / S (Blender's safe divide: 0 for a zero scale)
        const inv = (x: number) => x === 0 ? 0 : 1 / x
        const row = (i: number) => {
            const k = inv(scl[i])
            return [R[0][i] * k, R[1][i] * k, -(R[0][i] * loc[0] + R[1][i] * loc[1] + R[2][i] * loc[2]) * k]
        }
        return [...row(0), ...row(1)]
    }
    return null
}

// Apply a Mapping node feeding the Image Texture's "Vector" input to the texture's UV transform. three's
// repeat/rotation/offset is `S R(-θ) uv + offset`: Blender's map goes there when its rows are orthogonal (no
// rotation, a uniform scale, or a quarter turn), else it is set as the texture's matrix (matrixAutoUpdate off).
function applyMapping(tex: Texture | null, imageNode: any, links: any[]): Texture | null {
    if (!tex || !links) return tex
    const src = nodeFeeding(links, socketByName(inputsOf(imageNode), 'Vector'))
    if (!src || !idnameOf(src).includes('Mapping')) return tex
    const inp = inputsOf(src)
    const vec = (name: string, d: number) => {
        const v = socketConst(socketByName(inp, name))
        return [0, 1, 2].map(i => num(v?.[i]) ?? d)
    }
    const m = mappingUvTransform(src.custom1 ?? NODE_MAPPING_TYPE_POINT, vec('Location', 0), vec('Rotation', 0), vec('Scale', 1))
    if (m) setUvTransform(tex, m)
    return tex
}

// Give a texture the UV transform `[a, b, tx, c, d, ty]` (see mappingUvTransform). No re-upload needed: a uniform.
export function setUvTransform(tex: Texture, [a, b, tx, c, d, ty]: number[]): void {
    if (Math.abs(a * c + b * d) < 1e-9) {
        // three's rows are sx(cos θ, sin θ) and sy(-sin θ, cos θ): take θ from the longer row, since the other
        // can be (near) zero, e.g. a zero X scale with a quarter turn.
        const angle = Math.hypot(a, b) >= Math.hypot(c, d) ? Math.atan2(b, a) : Math.atan2(-c, d)
        const cos = Math.cos(angle), sin = Math.sin(angle)
        tex.repeat.set(a * cos + b * sin, d * cos - c * sin)
        tex.rotation = angle
        tex.offset.set(tx, ty)
        tex.center.set(0, 0)
    } else {
        tex.matrixAutoUpdate = false
        tex.matrix.set(a, b, tx, c, d, ty, 0, 0, 1)
    }
}
function imageNodeTexture(imageNode: any, srgb: boolean, ctx: Ctx, links: any[] = []): Texture | null {
    const packed = packedTexture(imageNode, srgb, ctx)
    if (packed) return applyMapping(applyWrap(packed, imageNode, ctx), imageNode, links)
    // Packed but undecodable (reported above): don't also try the path, which usually isn't there.
    if (packed === null) return null
    const img = imageNode && imageNode.id
    if (img && img.source !== IMA_SRC_GENERATED && img.source !== IMA_SRC_VIEWER
        && typeof img.name === 'string' && img.name && ctx.loadExternalTexture) {
        return applyMapping(applyWrap(ctx.loadExternalTexture(img.name, srgb), imageNode, ctx), imageNode, links)
    }
    return null
}
// Pass-through nodes whose linked inputs we follow when hunting for the Image Texture feeding a socket.
// (The exporter's get_texture_node_from_socket walks the graph; these cover the common colour/value relays:
// Normal Map, Separate Color/RGB/XYZ, Mix/MixRGB, Math/MapRange, Gamma/Bright-Contrast/Hue-Sat/Invert/Curves,
// Color Ramp.) Tracing through Separate Color back to a packed ORM image and assigning it as
// roughnessMap/metalnessMap is correct because three.js samples roughness from .g and metalness from .b.
const PASS_THROUGH_NODES = ['NormalMap', 'SeparateColor', 'SeparateRGB', 'SeparateXYZ', 'MixRGB', 'Mix',
    'Math', 'MapRange', 'Gamma', 'BrightContrast', 'HueSaturation', 'Invert', 'RGBCurve', 'CurveRGB', 'ValToRGB']

// The Image Texture node feeding a socket — directly, or through the pass-through relays above (recursively).
// Was: only hopped a single Normal Map node, so packed-ORM, mix and group-relayed textures were missed.
function imageNodeFeeding(links: any[], socket: any, depth = 0): any {
    if (depth > 10) return null
    const src = nodeFeeding(links, socket)
    if (!src) return null
    const id = idnameOf(src)
    if (id.includes('TexImage')) return src
    if (!PASS_THROUGH_NODES.some(p => id.includes(p))) return null // unknown node → stop (don't grab a stray image)
    for (const link of links) {
        if (link.tonode === src && carriesValue(id, link.tosock)) { const r = imageNodeFeeding(links, link.tosock, depth + 1); if (r) return r }
    }
    return null
}
// The inputs of a pass-through node that carry the value through: a Normal Map node's Color (not its Strength), and
// not the Factor of a Mix, Hue/Saturation, Invert or RGB Curves node, which is a mask. Others: any input (a Color
// Ramp's is its Fac; a Math or Map Range node passes any).
function carriesValue(nodeId: string, socket: any): boolean {
    const name = String(socket?.name ?? socket?.identifier ?? '')
    if (nodeId.includes('NormalMap')) return name === 'Color'
    if (nodeId.includes('ValToRGB') || nodeId.includes('Math') || nodeId.includes('MapRange')) return true
    return name !== 'Fac' && name !== 'Factor'
}
// Trace a socket to its Image Texture node and load it.
function textureFromSocket(links: any[], socket: any, srgb: boolean, ctx: Ctx): Texture | null {
    const src = imageNodeFeeding(links, socket)
    return src ? imageNodeTexture(src, srgb, ctx, links) : null
}

// ── Surface shader resolution ───────────────────────────────────────
// Prefer the Principled BSDF feeding the active Material Output (matches the exporter's
// check_if_is_linked_to_active_output); fall back to any Principled in the tree.
function resolveShaders(nodes: any[], links: any[]): {principled: any, emission: any, surface: any} {
    const outputs = nodes.filter(n => idnameOf(n).includes('OutputMaterial'))
    const activeOut = outputs.find(n => n.is_active_output) || outputs[0]
    let principled: any = null, emission: any = null, surface: any = null
    if (activeOut) {
        let surf = nodeFeeding(links, socketByName(inputsOf(activeOut), 'Surface'))
        surface = surf
        // hop through a single Mix/Add Shader to find a Principled, best-effort
        let guard = 0
        while (surf && !idnameOf(surf).includes('BsdfPrincipled') && guard++ < 4) {
            if (idnameOf(surf).includes('Emission') && !emission) emission = surf
            const next = inputsOf(surf).map(s => nodeFeeding(links, s)).find(n => n && idnameOf(n).includes('BsdfPrincipled'))
            if (!next) break
            surf = next
        }
        if (surf && idnameOf(surf).includes('BsdfPrincipled')) principled = surf
    }
    // Fall back to any Principled in the tree, unless the output is driven by a different shader we map
    // ourselves (Emission/Background/Diffuse) — a stray Principled elsewhere would be the wrong surface.
    if (!principled && !(surface && SELF_MAPPED.test(idnameOf(surface)))) principled = nodes.find(n => idnameOf(n).includes('BsdfPrincipled'))
    if (!emission) emission = nodes.find(n => idnameOf(n) === 'ShaderNodeEmission')
    return {principled, emission, surface}
}
const SELF_MAPPED = /^ShaderNode(Emission|Background|BsdfDiffuse)$/

/**
 * Emission or Background straight into the output: the surface shows exactly Color x Strength with no
 * lighting. Like Blender's glTF exporter (KHR_materials_unlit for "shadeless" materials), use an unlit
 * material, with the colour texture as its map.
 */
function createUnlitMaterial(mat: any, surface: any, links: any[], ctx: Ctx) {
    const material = new ctx.MeshBasicMaterial()
    material.side = typeof mat.blend_flag === 'number' && mat.blend_flag & MA_BL_CULL_BACKFACE ? ctx.FrontSide : ctx.DoubleSide
    const inp = inputsOf(surface)
    const colSock = socketByName(inp, 'Color')
    const tex = textureFromSocket(links, colSock, true, ctx)
    const strength = num(socketConst(socketByName(inp, 'Strength'))) ?? 1
    const c = tex ? [1, 1, 1] : socketConst(colSock) || [1, 1, 1]
    material.color.setRGB(c[0] * strength, c[1] * strength, c[2] * strength)
    if (tex) material.map = tex
    return material
}

/**
 * Build a PhysicalMaterial from a Blender material, following Blender's glTF exporter mapping.
 */
export function createMaterial(mat: any, ctx: Ctx) {
    const material = new ctx.MeshPhysicalMaterial()

    // Blender materials default to backface culling OFF, i.e. they render double-sided. The glTF exporter
    // maps this directly: doubleSided = not use_backface_culling (materials.py:289). three.js defaults to
    // FrontSide, so without this most thin/open geometry (planes, leaves, interiors) is invisible from
    // behind. Only the explicit "Backface Culling" toggle (MA_BL_CULL_BACKFACE) forces single-sided.
    material.side = (typeof mat.blend_flag === 'number' && (mat.blend_flag & MA_BL_CULL_BACKFACE)) ? ctx.FrontSide : ctx.DoubleSide

    // node groups opened, as the glTF exporter reads a material (InlineShaderNodes): a Principled BSDF inside a group,
    // and a texture reaching it through the group's inputs, are found as in a flat tree
    const {nodes, links} = mat.nodetree ? flattenNodeTree(mat.nodetree) : {nodes: [] as any[], links: [] as any[]}
    const {principled, emission, surface} = resolveShaders(nodes, links)
    const surfaceType = idnameOf(surface)
    if (!principled && (surfaceType === 'ShaderNodeEmission' || surfaceType === 'ShaderNodeBackground')) {
        material.dispose()
        return createUnlitMaterial(mat, surface, links, ctx)
    }

    let applied = false
    if (principled) {
        const inp = inputsOf(principled)
        applied = true

        // Base color: texture takes precedence; factor (clamped) otherwise. (pbr_metallic_roughness.py:73)
        const baseSock = socketByName(inp, 'Base Color', 'BaseColor')
        const baseImgNode = imageNodeFeeding(links, baseSock)
        const baseTex = baseImgNode ? imageNodeTexture(baseImgNode, true, ctx, links) : null
        if (baseTex) {
            material.map = baseTex
            material.color.setRGB(1, 1, 1)
        } else {
            const base = constantOf(links, baseSock) ?? socketConst(baseSock)
            if (base && base.length >= 3) material.color.setRGB(clamp01(base[0]), clamp01(base[1]), clamp01(base[2]))
        }

        // Roughness / Metallic (factor or grayscale map; three.js reads G/B but greyscale maps work).
        const roughSock = socketByName(inp, 'Roughness')
        const roughTex = textureFromSocket(links, roughSock, false, ctx)
        if (roughTex) material.roughnessMap = roughTex
        else { const r = num(constantOf(links, roughSock) ?? socketConst(roughSock)); if (r !== undefined) material.roughness = r }
        const metalSock = socketByName(inp, 'Metallic')
        const metalTex = textureFromSocket(links, metalSock, false, ctx)
        // three.js multiplies the map by the factor (default 0), so use 1 like the white base color above.
        if (metalTex) { material.metalnessMap = metalTex; material.metalness = 1 }
        else { const m = num(constantOf(links, metalSock) ?? socketConst(metalSock)); if (m !== undefined) material.metalness = m }

        // Normal map + strength (materials.py:376; Normal Map node "Strength").
        const normSrc = nodeFeeding(links, socketByName(inp, 'Normal'))
        if (normSrc) {
            const normTex = textureFromSocket(links, socketByName(inp, 'Normal'), false, ctx)
            if (normTex) {
                material.normalMap = normTex
                const strength = num(socketConst(socketByName(inputsOf(normSrc), 'Strength')))
                if (strength !== undefined && material.normalScale) material.normalScale.set(strength, strength)
            }
        }

        // Alpha -> opacity (constant) or alphaMap (texture), plus the alpha *mode* from the material's
        // Eevee blend_method. Only applied when the material actually has an alpha input, so opaque
        // materials are never made see-through (notably the default material, which reports HASHED but
        // is fully opaque at alpha=1). Mode mapping is the canonical glTF one: CLIP -> alpha test
        // (cutout, using alpha_threshold); HASHED/BLEND/SOLID -> alpha blend. The 4.2+ glTF exporter
        // derives this from the node graph, but blend_method is the authoritative stored value for <=4.1
        // and a usable hint after (gather_alpha_info — search_node_tree.py).
        const alphaSock = socketByName(inp, 'Alpha')
        const alphaImgNode = imageNodeFeeding(links, alphaSock)
        // If Alpha comes from the SAME image as Base Color (the common cutout setup: Image.Color -> Base
        // Color, Image.Alpha -> Alpha), three.js material.map (RGBA) already supplies per-pixel opacity from
        // the texture's alpha channel. A separate material.alphaMap would instead read the GREEN channel
        // (three.js samples alphaMap.g), giving wrong cutouts — so only use a distinct alphaMap when the
        // alpha image differs from the base image.
        const alphaFromBase = !!(alphaImgNode && baseImgNode && alphaImgNode === baseImgNode)
        const alphaTex = (alphaImgNode && !alphaFromBase) ? imageNodeTexture(alphaImgNode, false, ctx, links) : null
        const alphaC = num(socketConst(alphaSock))
        const hasAlpha = !!alphaTex || alphaFromBase || (alphaC !== undefined && alphaC < 1.0)
        if (alphaTex) material.alphaMap = alphaTex
        else if (!alphaFromBase && alphaC !== undefined && alphaC < 1.0) material.opacity = alphaC
        if (hasAlpha) {
            if (mat.blend_method === MA_BM_CLIP) {
                const thr = num(mat.alpha_threshold)
                material.alphaTest = thr !== undefined && thr > 0 ? thr : 0.5
            } else material.transparent = true
        }

        // IOR (extensions/ior.py — default 1.5).
        const ior = num(socketConst(socketByName(inp, 'IOR')))
        if (ior !== undefined && (material as any).ior !== undefined) (material as any).ior = ior

        // Transmission (extensions/transmission.py — "Transmission Weight"/"Transmission").
        const trans = num(socketConst(socketByName(inp, 'Transmission Weight', 'Transmission')))
        if (trans !== undefined && trans > 0 && (material as any).transmission !== undefined) {
            (material as any).transmission = trans
        }

        // Clearcoat / Coat (extensions/clearcoat.py — "Coat Weight"/"Clearcoat", roughness default 0.03).
        const coat = num(socketConst(socketByName(inp, 'Coat Weight', 'Clearcoat')))
        if (coat !== undefined && coat > 0 && (material as any).clearcoat !== undefined) {
            (material as any).clearcoat = coat
            const cr = num(socketConst(socketByName(inp, 'Coat Roughness', 'Clearcoat Roughness')))
            if (cr !== undefined) (material as any).clearcoatRoughness = cr
        }

        // Sheen (extensions/sheen.py — "Sheen Weight"/"Sheen" gates; color + roughness).
        const sheen = num(socketConst(socketByName(inp, 'Sheen Weight', 'Sheen')))
        if (sheen !== undefined && sheen > 0 && typeof (material as any).sheen === 'number') {
            (material as any).sheen = sheen
            const stint = socketConst(socketByName(inp, 'Sheen Tint'))
            if (stint && stint.length >= 3 && (material as any).sheenColor) (material as any).sheenColor.setRGB(stint[0], stint[1], stint[2])
            const sr = num(socketConst(socketByName(inp, 'Sheen Roughness')))
            if (sr !== undefined) (material as any).sheenRoughness = sr
        }

        // Specular IOR Level -> specularIntensity (extensions/specular.py — factor is ×2, three.js range 0..1).
        const spec = num(socketConst(socketByName(inp, 'Specular IOR Level', 'Specular')))
        if (spec !== undefined && (material as any).specularIntensity !== undefined) {
            (material as any).specularIntensity = Math.min(1, spec * 2)
        }
    }

    // Displacement: Material Output "Displacement" <- Displacement node <- Height image. three.js
    // `displacementMap` moves vertices along the normal (needs tessellated geometry); we also drive
    // `bumpMap` from the same height so the relief is visible on coarse meshes, but only when there is no
    // normal map (bump + normal would double-perturb). Scale comes from the Displacement node, clamped.
    const matOutput = nodes.find(n => idnameOf(n).includes('OutputMaterial') && n.is_active_output)
        || nodes.find(n => idnameOf(n).includes('OutputMaterial'))
    const dispNode = matOutput ? nodeFeeding(links, socketByName(inputsOf(matOutput), 'Displacement')) : null
    if (dispNode && idnameOf(dispNode).includes('Displacement')) {
        const heightTex = textureFromSocket(links, socketByName(inputsOf(dispNode), 'Height'), false, ctx)
        if (heightTex) {
            const scale = num(socketConst(socketByName(inputsOf(dispNode), 'Scale')))
            const s = scale !== undefined && scale > 0 ? scale : 1
            const mid = num(socketConst(socketByName(inputsOf(dispNode), 'Midlevel')))
            if ((material as any).displacementMap !== undefined) {
                (material as any).displacementMap = heightTex
                ;(material as any).displacementScale = s
                ;(material as any).displacementBias = -(mid ?? 0.5) * s
            }
            // Bump fallback for un-tessellated meshes — only when the material has no normal map.
            if (!material.normalMap && (material as any).bumpMap !== undefined) {
                (material as any).bumpMap = heightTex
                ;(material as any).bumpScale = s
            }
        }
    }

    // Emission: dedicated Emission node "Color"/"Strength", else Principled "Emission Color"/"Emission".
    const emSock = emission ? socketByName(inputsOf(emission), 'Color')
        : (principled ? socketByName(inputsOf(principled), 'Emission Color', 'Emission') : null)
    const emStrSock = emission ? socketByName(inputsOf(emission), 'Strength')
        : (principled ? socketByName(inputsOf(principled), 'Emission Strength') : null)
    const emTex = textureFromSocket(links, emSock, true, ctx)
    if (emTex) material.emissiveMap = emTex
    let emCol = socketConst(emSock)
    // When a texture drives emission, the Emission Color factor multiplies it. Blender's default factor is
    // black [0,0,0] (and stays black even with a texture linked), which would zero out the map — so treat a
    // missing/short/all-black factor as white so the emissive map is actually visible.
    if (emTex && (!emCol || emCol.length < 3 || (!emCol[0] && !emCol[1] && !emCol[2]))) emCol = [1, 1, 1]
    if (emCol && emCol.length >= 3 && (emCol[0] || emCol[1] || emCol[2] || emTex)) {
        const f = [emCol[0], emCol[1], emCol[2]]
        const strength = num(socketConst(emStrSock))
        if (typeof strength === 'number') for (let i = 0; i < 3; i++) f[i] *= strength
        // Split intensity from color like the exporter (materials.py:149): keep color <=1, push the rest into intensity.
        const peak = Math.max(f[0], f[1], f[2])
        if (peak > 1) { material.emissiveIntensity = peak; material.emissive.setRGB(f[0] / peak, f[1] / peak, f[2] / peak) }
        else material.emissive.setRGB(f[0], f[1], f[2])
    }

    if (!applied && surfaceType === 'ShaderNodeBsdfDiffuse') {
        // Diffuse BSDF: a fully rough dielectric with no specular highlight.
        applied = true
        const colSock = socketByName(inputsOf(surface), 'Color')
        const tex = textureFromSocket(links, colSock, true, ctx)
        if (tex) { material.map = tex; material.color.setRGB(1, 1, 1) } else {
            const c = socketConst(colSock)
            if (c && c.length >= 3) material.color.setRGB(clamp01(c[0]), clamp01(c[1]), clamp01(c[2]))
        }
        material.roughness = 1
        material.metalness = 0
        if ((material as any).specularIntensity !== undefined) (material as any).specularIntensity = 0
    }

    if (!applied) {
        // Legacy fallback — Blender material's viewport diffuse color (often just 0.8 grey).
        if (mat.r !== undefined) material.color.setRGB(mat.r, mat.g, mat.b)
        material.roughness = mat.roughness !== undefined ? mat.roughness : 0.4
        material.metalness = mat.metallic !== undefined ? mat.metallic : 0.0
    }

    return material
}
