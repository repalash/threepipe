import {mxTypeSize} from './MxElement'
import {constNumber, isConst, type MxExpr} from './MxExpr'
import type {MxSurfaceMapping, MxTarget} from './surfaces'

/** A texture expression, see {@link MxExpr} */
export type MxTexExpr = Extract<MxExpr, {op: 'tex'}>

/**
 * A value as an affine function of texture channels: component `i` is `tex[ch[i]] * scale[i] + bias[i]`
 * (`ch[i]` -1 for a constant component). `grey` marks one channel read from a float image: a greyscale file, so any
 * channel of the texture has the value (MaterialX reads `.r`, a material map may read `.g` or `.a`).
 */
interface Lin {
    kind: 'lin'
    tex: MxTexExpr
    ch: number[]
    scale: number[]
    bias: number[]
    grey: boolean
    /** Relies on the texture values being in [0, 1] (a clamp was dropped): not so for a float texture (EXR) */
    unit: boolean
}
type Val = {kind: 'const', v: number[]} | Lin | {kind: 'opaque'}

const opaque: Val = {kind: 'opaque'}

/**
 * Colour spaces a texture can be sampled in by the GPU: sRGB (decoded) and linear. `none` and `data` are no-op colour
 * spaces (ColorManagementSystem::isReservedNoOpColorSpace), `raw` is their legacy name.
 * @returns undefined for a colour space that needs a conversion in the shader (`acescg`, `g22_ap1`, ...)
 */
export function texColorSpaceKind(cs: string | undefined, workingColorSpace = 'lin_rec709'): 'srgb' | 'linear' | undefined {
    if (!cs || cs === workingColorSpace || cs === 'raw' || cs === 'none' || cs === 'data') return 'linear'
    if (cs === 'srgb_texture') return 'srgb'
    return undefined
}

/** The texture transform of three.js (`offset`, `repeat`, `rotation` in radians, `center` 0) */
export interface MxThreeUvTransform {
    offset: [number, number]
    repeat: [number, number]
    rotation: number
}

/**
 * Decomposes a uv matrix (see {@link MxUvTransform}) into the transform of a three.js texture, whose matrix is
 * `Matrix3.setUvTransform(offset, repeat, rotation, center 0)`: `[sx c, sx s, tx; -sy s, sy c, ty]`.
 * @returns undefined when the matrix has a shear (a rotation after a non-uniform scale), which a texture can not save
 * (`Texture.toJSON` keeps offset, repeat, rotation and center, not the matrix)
 */
export function mxUvToThree(m: number[], eps = 1e-6): MxThreeUvTransform | undefined {
    const [a, b, tx, d, e, ty] = m
    const rotation = Math.atan2(b, a)
    const c = Math.cos(rotation), s = Math.sin(rotation)
    const sx = Math.hypot(a, b)
    const sy = e * c - d * s
    if (Math.abs(d + sy * s) > eps || Math.abs(e - sy * c) > eps) return undefined
    return {offset: [tx, ty], repeat: [sx, sy], rotation: Math.abs(rotation) < eps ? 0 : rotation}
}

function fit(arr: number[], size: number, fill: number): number[] {
    if (arr.length === size) return arr
    if (arr.length === 1) return new Array(size).fill(arr[0])
    return Array.from({length: size}, (_, i) => arr[i] ?? fill)
}

function fitLin(l: Lin, size: number): Lin | undefined {
    if (l.ch.length === size) return l
    if (l.ch.length !== 1) return undefined
    return {...l, ch: fit(l.ch, size, -1), scale: fit(l.scale, size, 0), bias: fit(l.bias, size, 0)}
}

function sameTex(a: Lin, b: Lin): boolean {
    return a.tex === b.tex && a.ch.length === b.ch.length && a.ch.every((c, i) => c === b.ch[i])
}

/**
 * Evaluates an expression as constant, affine in one texture ({@link Lin}), or opaque (needs generated GLSL).
 */
export function evalLin(e: MxExpr, workingColorSpace = 'lin_rec709'): Val {
    const size = Math.max(1, mxTypeSize(e.type))
    switch (e.op) {
    case 'const': return {kind: 'const', v: e.v}
    case 'tex': {
        // a map reads uv channels 0 to 3 (uv, uv1, uv2, uv3) with a transform it can save
        if (!texColorSpaceKind(e.colorspace, workingColorSpace) || e.uv.channel > 3 || !mxUvToThree(e.uv.matrix)) return opaque
        const n = Math.max(1, Math.min(4, mxTypeSize(e.type)))
        return {kind: 'lin', tex: e, ch: Array.from({length: n}, (_, i) => i), scale: new Array(n).fill(1), bias: new Array(n).fill(0), grey: n === 1, unit: false}
    }
    case 'node': case 'geom': return opaque
    default: break
    }
    const args = e.args.map(a => evalLin(a, workingColorSpace))
    if (args.some(a => a.kind === 'opaque')) return opaque
    const lins = args.filter((a): a is Lin => a.kind === 'lin')
    switch (e.op) {
    case 'extract': {
        const a = args[0]
        const i = e.index ?? 0
        if (a.kind !== 'lin') return opaque
        return {kind: 'lin', tex: a.tex, ch: [a.ch[i] ?? -1], scale: [a.scale[i] ?? 0], bias: [a.bias[i] ?? 0], grey: a.grey, unit: a.unit}
    }
    case 'combine': {
        const tex = lins[0]?.tex
        if (!tex || lins.some(l => l.tex !== tex)) return opaque
        const ch: number[] = [], scale: number[] = [], bias: number[] = []
        for (const a of args) {
            if (a.kind === 'const') for (const x of a.v) { ch.push(-1); scale.push(0); bias.push(x) }
            else if (a.kind === 'lin') { ch.push(...a.ch); scale.push(...a.scale); bias.push(...a.bias) }
        }
        return {kind: 'lin', tex, ch: ch.slice(0, size), scale: scale.slice(0, size), bias: bias.slice(0, size), grey: false, unit: lins.some(l => l.unit)}
    }
    case 'add': case 'subtract': case 'multiply': case 'divide': {
        const [a, b] = args
        if (lins.length !== 1) return opaque
        const l = fitLin(lins[0], size)
        if (!l) return opaque
        const c = fit(((a.kind === 'const' ? a : b) as {v: number[]}).v, size, 0)
        const linFirst = a.kind === 'lin'
        switch (e.op) {
        case 'add': return {...l, bias: l.bias.map((x, i) => x + c[i])}
        case 'subtract': return linFirst ? {...l, bias: l.bias.map((x, i) => x - c[i])} : {...l, scale: l.scale.map(x => -x), bias: l.bias.map((x, i) => c[i] - x)}
        case 'multiply': return {...l, scale: l.scale.map((x, i) => x * c[i]), bias: l.bias.map((x, i) => x * c[i])}
        case 'divide': return linFirst && c.every(x => x !== 0) ? {...l, scale: l.scale.map((x, i) => x / c[i]), bias: l.bias.map((x, i) => x / c[i])} : opaque
        }
        return opaque
    }
    case 'mix': {
        const [bg, fg, tt] = args
        if (tt.kind !== 'const') return opaque
        const tv = fit(tt.v, size, 0)
        const parts = [bg, fg].map(p => p.kind === 'lin' ? fitLin(p, size) : p)
        if (parts.some(p => !p)) return opaque
        const [pb, pf] = parts as (Val)[]
        const term = (p: Val, w: number[]) => p.kind === 'const' ? {scale: new Array(size).fill(0), bias: fit(p.v, size, 0).map((x, i) => x * w[i])} : {scale: (p as Lin).scale.map((x, i) => x * w[i]), bias: (p as Lin).bias.map((x, i) => x * w[i])}
        const wb = tv.map(x => 1 - x)
        const a1 = term(pb, wb), a2 = term(pf, tv)
        const l = pb.kind === 'lin' ? pb : pf as Lin
        if (pb.kind === 'lin' && pf.kind === 'lin' && !sameTex(pb, pf)) return opaque
        return {kind: 'lin', tex: l.tex, ch: l.ch, scale: a1.scale.map((x, i) => x + a2.scale[i]), bias: a1.bias.map((x, i) => x + a2.bias[i]), grey: l.grey, unit: lins.some(x => x.unit)}
    }
    case 'clamp': {
        const [x, lo, hi] = args
        if (x.kind !== 'lin' || lo.kind !== 'const' || hi.kind !== 'const') return opaque
        // the value of an 8-bit texture is in [0, 1]: the clamp does nothing when the range of the value is inside
        // [lo, hi]. Marked `unit`: the loader generates it for a float texture, whose values are not bounded
        const ok = x.scale.every((s, i) => {
            const a = x.bias[i], b = x.bias[i] + s
            return Math.min(a, b) >= fit(lo.v, size, 0)[i] - 1e-6 && Math.max(a, b) <= fit(hi.v, size, 1)[i] + 1e-6
        })
        return ok ? {...x, unit: true} : opaque
    }
    case 'power': {
        const [x, p] = args
        return p.kind === 'const' && p.v.every(v => v === 1) ? x : opaque
    }
    default: return opaque
    }
}

/** A map of a material: the texture, its slot and the factor (or scale) the binder set */
export interface MxMapBinding {
    /** The target the map gives */
    target: MxTarget
    slot: string
    tex: MxTexExpr
    /**
     * The map reads a channel of the texture other than the one MaterialX reads (`.r` of a float image): the loader
     * gives the texture with its red channel in r, g and b (see `MaterialXLoader.GreyRGBA`), or generates the target
     * when it can't read the pixels.
     */
    grey?: boolean
    /**
     * The value relies on the texture being in [0, 1] (a clamp of it was dropped): the loader generates the target
     * when the texture is a float one (an EXR), whose values are not bounded.
     */
    unit?: boolean
}

/**
 * How a material gets its values: properties (numbers, `[r, g, b]` colours, `[x, y]` vectors), maps, and the targets
 * that need generated GLSL (Stage 2).
 */
export interface MxMaterialPlan {
    kind: 'physical' | 'unlit'
    params: Record<string, number | number[] | boolean>
    maps: MxMapBinding[]
    /** The targets that are not a constant or a map: generated by the material extension */
    generated: Partial<Record<MxTarget, MxExpr>>
    /**
     * The colour is already multiplied by the opacity (`surface_unlit`): blend with (One, OneMinusSrcAlpha).
     * Not the `premultipliedAlpha` of three.js, which would multiply the colour by the alpha again in the shader.
     */
    premultipliedAlpha?: boolean
}

interface Slot {
    prop: string
    map?: string
    /** the channel a map reads (0 r, 1 g, 2 b, 3 a) for a scalar slot; colour maps read rgb */
    ch?: number
    /** for a feature that is off at 0 in three.js (USE_CLEARCOAT, ...): the value that turns it on for a generated target */
    enable?: number
    color?: boolean
}

const slots: Partial<Record<MxTarget, Slot>> = {
    color: {prop: 'color', map: 'map', color: true},
    emissive: {prop: 'emissive', map: 'emissiveMap', color: true},
    specularColor: {prop: 'specularColor', map: 'specularColorMap', color: true},
    sheenColor: {prop: 'sheenColor', map: 'sheenColorMap', color: true},
    attenuationColor: {prop: 'attenuationColor', color: true},
    roughness: {prop: 'roughness', map: 'roughnessMap', ch: 1},
    metalness: {prop: 'metalness', map: 'metalnessMap', ch: 2},
    opacity: {prop: 'opacity', map: 'alphaMap', ch: 1},
    transmission: {prop: 'transmission', map: 'transmissionMap', ch: 0, enable: 1},
    thickness: {prop: 'thickness', map: 'thicknessMap', ch: 1},
    clearcoat: {prop: 'clearcoat', map: 'clearcoatMap', ch: 0, enable: 1},
    clearcoatRoughness: {prop: 'clearcoatRoughness', map: 'clearcoatRoughnessMap', ch: 1},
    iridescence: {prop: 'iridescence', map: 'iridescenceMap', ch: 0, enable: 1},
    sheenRoughness: {prop: 'sheenRoughness', map: 'sheenRoughnessMap', ch: 3},
    specularIntensity: {prop: 'specularIntensity', map: 'specularIntensityMap', ch: 3},
    ior: {prop: 'ior'},
    iridescenceIOR: {prop: 'iridescenceIOR'},
    attenuationDistance: {prop: 'attenuationDistance'},
    dispersion: {prop: 'dispersion', enable: 1},
    anisotropy: {prop: 'anisotropy', enable: 1},
    anisotropyRotation: {prop: 'anisotropyRotation'},
}

const eps = 1e-6

function binding(target: MxTarget, slot: string, v: Lin, grey: boolean): MxMapBinding {
    const b: MxMapBinding = {target, slot, tex: v.tex}
    if (grey) b.grey = true
    if (v.unit) b.unit = true
    return b
}

/** Options of {@link planMaterial} */
export interface MxPlanOptions {
    /** @default 'lin_rec709' */
    workingColorSpace?: string
    /**
     * Targets to generate even when they are a map: a greyscale read of a texture whose pixels can't be read, a dropped
     * clamp of a float texture (see {@link MxMapBinding})
     */
    generate?: MxTarget[]
}

/**
 * Whether a map reading channel `ch` (0 r, 1 g, 2 b, 3 a) has the value of one channel of a lin: the same channel, or
 * any of r, g, b of a greyscale file (not alpha, which is 1 in a greyscale image).
 * @returns undefined when it can't, else whether it relies on the file being greyscale
 */
function readsChannel(v: Lin, ch: number): {grey: boolean} | undefined {
    if (v.ch.length !== 1) return undefined
    if (v.ch[0] === ch) return {grey: false}
    if (v.grey && v.ch[0] === 0 && ch <= 2) return {grey: true}
    return undefined
}

/** One channel of a lin that a map reading channel `ch` can use, with bias 0 */
function scalarMap(v: Lin, ch: number): {scale: number, grey: boolean} | undefined {
    if (v.ch.length !== 1 || Math.abs(v.bias[0]) > eps) return undefined
    const r = readsChannel(v, ch)
    return r && {scale: v.scale[0], grey: r.grey}
}

/** rgb of a lin a colour map can use: channels 0, 1, 2 (or one grey channel), bias 0 */
function colorMap(v: Lin): {scale: number[], grey: boolean} | undefined {
    const l = v.ch.length === 1 ? fitLin(v, 3) : v
    if (!l || l.ch.length < 3 || l.bias.slice(0, 3).some(b => Math.abs(b) > eps)) return undefined
    const greyOk = v.grey && l.ch.slice(0, 3).every(c => c === 0)
    if (!greyOk && !(l.ch[0] === 0 && l.ch[1] === 1 && l.ch[2] === 2)) return undefined
    return {scale: l.scale.slice(0, 3), grey: greyOk}
}

/**
 * Turns the targets of a surface mapping into a {@link MxMaterialPlan}: every target that is a constant becomes a
 * property, every target that is one texture times a factor becomes a map and the factor (with the texture transform
 * and the colour space set by the loader), every other target is left for generated GLSL.
 */
export function planMaterial(mapping: MxSurfaceMapping, options: MxPlanOptions = {}): MxMaterialPlan {
    const workingColorSpace = options.workingColorSpace ?? 'lin_rec709'
    const plan: MxMaterialPlan = {kind: mapping.kind, params: {}, maps: [], generated: {}}
    const p = plan.params
    if (mapping.transparent) p.transparent = true
    if (mapping.alphaTest !== undefined) p.alphaTest = mapping.alphaTest
    if (mapping.premultipliedAlpha) plan.premultipliedAlpha = true
    const tg = mapping.targets

    for (const [target, expr] of Object.entries(tg) as [MxTarget, MxExpr][]) {
        if (!expr) continue
        const v = evalLin(expr, workingColorSpace)
        if (options.generate?.includes(target)) {
            plan.generated[target] = expr
            const enable = slots[target]?.enable
            if (enable !== undefined) p[slots[target]!.prop] = enable
            continue
        }
        if (target === 'normal' || target === 'clearcoatNormal') {
            const map = target === 'normal' ? 'normalMap' : 'clearcoatNormalMap'
            const scaleProp = target === 'normal' ? 'normalScale' : 'clearcoatNormalScale'
            const n = expr.op === 'normalmap' ? evalLin(expr.args[0], workingColorSpace) : opaque
            const s = expr.op === 'normalmap' ? expr.args[1] : undefined
            const cm = n.kind === 'lin' ? colorMap(n) : undefined
            if (n.kind === 'lin' && cm && cm.scale.every(x => Math.abs(x - 1) < eps) && isConst(s)) {
                plan.maps.push(binding(target, map, n, cm.grey))
                p[scaleProp] = s.v.length >= 2 ? [s.v[0], s.v[1]] : [s.v[0], s.v[0]]
            } else plan.generated[target] = expr
            continue
        }
        if (target === 'displacement') {
            if (v.kind === 'lin' && readsChannel(v, 0)) {
                plan.maps.push(binding(target, 'displacementMap', v, false))
                p.displacementScale = v.scale[0]
                p.displacementBias = v.bias[0]
            } else if (v.kind !== 'const' || Math.abs(v.v[0]) > eps) plan.generated[target] = expr
            continue
        }
        if (target === 'ao') {
            // three.js: ao = 1 + aoMapIntensity * (tex.r - 1), so tex * s + (1 - s)
            if (v.kind === 'lin' && readsChannel(v, 0) && Math.abs(v.bias[0] - (1 - v.scale[0])) < eps) {
                plan.maps.push(binding(target, 'aoMap', v, false))
                p.aoMapIntensity = v.scale[0]
            } else if (!(v.kind === 'const' && Math.abs(v.v[0] - 1) < eps)) plan.generated[target] = expr
            continue
        }
        if (target === 'iridescenceThickness') {
            // three.js: thickness = mix(range[0], range[1], tex.g)
            if (v.kind === 'const') p.iridescenceThicknessRange = [v.v[0], v.v[0]]
            else if (v.kind === 'lin' && readsChannel(v, 1)) {
                plan.maps.push(binding(target, 'iridescenceThicknessMap', v, readsChannel(v, 1)!.grey))
                p.iridescenceThicknessRange = [v.bias[0], v.bias[0] + v.scale[0]]
            } else plan.generated[target] = expr
            continue
        }
        const slot = slots[target]
        if (!slot) continue
        if (v.kind === 'const') {
            p[slot.prop] = slot.color ? fit(v.v, 3, 0).slice(0, 3) : v.v[0]
            continue
        }
        if (v.kind === 'lin' && slot.map) {
            if (slot.color) {
                const s = colorMap(v)
                if (s) {
                    plan.maps.push(binding(target, slot.map, v, s.grey))
                    p[slot.prop] = s.scale
                    continue
                }
            } else if (slot.ch !== undefined) {
                const s = scalarMap(v, slot.ch)
                if (s) {
                    plan.maps.push(binding(target, slot.map, v, s.grey))
                    p[slot.prop] = s.scale
                    continue
                }
            }
        }
        plan.generated[target] = expr
        if (slot.enable !== undefined) p[slot.prop] = slot.enable
    }
    // the sheen of three.js is a weight and a colour; MaterialX sheen colours carry the weight
    if (tg.sheenColor) p.sheen = 1
    if (tg.emissive && !plan.generated.emissive) p.emissiveIntensity = 1
    return plan
}

/** The number of a constant target, for tests and messages */
export function targetConst(mapping: MxSurfaceMapping, target: MxTarget): number | undefined {
    return constNumber(mapping.targets[target])
}
