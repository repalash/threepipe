// A grammar asset (threepipe's, not part of the symbios-shape port): CGA text and a registry as JSON data, made into
// what a derivation and buildObject need.
//
// The text is the dialect of grammar.ts, one statement per line or over several: a statement starts on a line that
// begins with a name or `attr`, `const`, `style`; a line that begins with white space, `|`, `}`, `)`, `[` or `]` (after any
// comment), or inside a block comment, continues it. Comments are `//` and `/* … */` (over lines too). A few `// @…` comment lines describe the grammar for its generator module:
//
//     // @label Detailed villa          the module's label
//     // @doc A modern villa: …         its description
//     // @credit TheJanusStream, …      who made the grammar (and its licence)
//     // @size 20 x 16                  the default width and depth it starts from (metres; `@lot` is the same)
//     // @size 4.5 x 1.8 x 1.5          … and height: it starts from a box, not from flat ground
//     // @seed 99                       the default seed
//     // @root Car                      the rule it starts from (default: Start, or Lot)
//     // @param Floors 1..12 step 1 "Floors"   an attr's range, step and label in the panel
//     // @param width 20..40 step 0.5           the start's (`width`, `depth`, and `height` where its size has one)
//
// The registry: `{materials?: {<id>: {color: '#rrggbb', roughness?, metalness?, opacity?}}, meshes?: {<id>: 'stretch' |
// 'round'}, roundSegments?, defaultMaterial?: {color, …}, pieces?: {<id>: {url, fit?, rotate?, size?, offset?, key?}}}`.
// A material id is a `Mat("…")` of the grammar, a mesh id an `I("…")`: 'stretch' stretches its UVs to [0, 1] (once
// per face), 'round' renders it as an elliptical prism (registry.ts); a piece draws it as a model file of the
// catalog (pieces.ts), on its files host over https. Unknown keys and bad values are errors that name the field.

import type {GrammarFinal} from './sketch.js'
import {isShapeError} from './error.js'
import {type Statement, parseStatement} from './grammar.js'
import {Interpreter} from './interpreter.js'
import type {PieceSpec} from './pieces.js'
import {checkGenPiece, type GenPieceSpec, isGenPiece} from './pieces-gen.js'
import {type GrammarWeatherData, WEATHER_KEYS} from './weather.js'
import {ShapeRegistry} from './registry.js'

/** A grammar asset's error: `field` names what is wrong (`registry.materials.Brick.color`, `grammar:12`) */
export class GrammarAssetError extends Error {
    readonly field: string
    /** the error it comes from (a ShapeError of the parser, a JSON SyntaxError) */
    readonly cause: unknown

    constructor(field: string, message: string, options?: {cause?: unknown}) {
        super(`${field}: ${message}`)
        this.name = 'GrammarAssetError'
        this.field = field
        this.cause = options?.cause
    }
}

/** Whether `e` is a {@link GrammarAssetError} */
export function isGrammarAssetError(e: unknown): e is GrammarAssetError {
    return e instanceof Error && e.name === 'GrammarAssetError' && typeof (e as GrammarAssetError).field === 'string'
}

/** A material of the registry: PhysicalMaterial values */
export interface GrammarMaterialData {
    /** '#rrggbb' (sRGB) */
    color: string
    /** 0 to 1; default 1 (PhysicalMaterial's) */
    roughness?: number
    /** 0 to 1; default 0 */
    metalness?: number
    /** 0 to 1; below 1 the material is transparent */
    opacity?: number
    /** its weathering (weather.ts), applied by the module */
    weather?: GrammarWeatherData
}

/**
 * A material of the registry from the catalog: a threepipe material file (a `.pmat`, or a model whose first material
 * it is) on the catalog's files host, loaded through the viewer; or a texture of the catalog (an image: a `.png`,
 * `.jpg` or `.webp`), a material with it as its colour map (and, with `bump`, its bump map). The meshes' UVs are metres
 * (Bevy's, and the generated pieces'), so `scale` is the metres one repeat of its textures covers.
 */
export interface GrammarCatalogMaterialData {
    /** the catalog asset (`<source>/<name>`), for credits and relations */
    catalog: string
    /** its material file: an https URL on files.threepipe.org */
    url: string
    /** metres per repeat of its textures; default 1 */
    scale?: number
    /** a turn of its textures, degrees (a grain across the UVs' `u` turned along it) */
    rotate?: number
    /** '#rrggbb' (sRGB) multiplied into its colour */
    tint?: string
    /** '#rrggbb' (sRGB): the plain colour where the file is not loaded (a view of colours only); default the tint */
    color?: string
    /** its weathering (weather.ts), applied by the module */
    weather?: GrammarWeatherData
    /** an image's material: the image as its bump map too, this deep (metres); default none */
    bump?: number
    /** an image's material: its roughness; default 0.9 */
    roughness?: number
}

/** Whether a catalog material's file is an image (a texture of the catalog): the material is made with it as its map */
export function isImageUrl(url: string): boolean {
    return /\.(png|jpe?g|webp|avif)(\?|#|$)/i.test(url)
}

/** A grammar's registry as data */
export interface GrammarRegistryData {
    materials?: Record<string, GrammarMaterialData | GrammarCatalogMaterialData>
    meshes?: Record<string, 'stretch' | 'round'>
    /** the tessellation of round meshes (registry.ts clamps it to [3, 256]); default 24 */
    roundSegments?: number
    /** the material of terminals without a `Mat` or with one not in `materials` */
    defaultMaterial?: GrammarMaterialData
    /**
     * pieces: a mesh id drawn as a model file of a kit (pieces.ts), or as a mesh of a piece generator made for each
     * terminal's size (pieces-gen.ts), instead of a procedural mesh
     */
    pieces?: Record<string, PieceSpec | GenPieceSpec>
    /**
     * post stages run on the derived model after it is built (generators/src/stages): a stage's name, or its name and
     * options (`{"stage": "details", ...}`); the module checks the names it knows
     */
    post?: (string | {stage: string, [option: string]: unknown})[]
    /**
     * whether its design is finished (sketch.ts): `true`, or the ranges of the attrs it is finished for; without it,
     * a host that shows what is unfinished as a sketch (`show: 'auto'`) draws a sketch
     */
    final?: GrammarFinal
}

/** An attr's range in the panel, from a `// @param` line */
export interface GrammarParamSpec {
    min: number
    max: number
    step?: number
    label?: string
}

/** A parsed grammar: its statements and what they and its `// @…` lines declare */
export interface GrammarText {
    statements: Statement[]
    /** the declared attrs, in order, with their default values */
    attrs: {name: string, value: number}[]
    /** the styles, in order */
    styles: string[]
    /**
     * Each style as the values of every attr: the declared defaults, then the style's overrides (its `extends`
     * chain's first, as the interpreter flattens them)
     */
    stylePresets: Record<string, Record<string, number>>
    params: Record<string, GrammarParamSpec>
    /** the width and depth it starts from (`@size`, or `@lot`) */
    lot?: [number, number]
    /** the height it starts from, where its size has one; without, it starts from flat ground */
    height?: number
    seed?: number
    /** the rule it starts from: `@root`'s, else the rule `Lot` or `Start` there is (undefined: neither) */
    root?: string
    label?: string
    doc?: string
    credit?: string
    /** what it makes, to find it by (`building`, `furniture`) */
    tags?: string[]
}

const DIRECTIVES = ['label', 'doc', 'credit', 'tags', 'size', 'lot', 'seed', 'root', 'param']

/**
 * A text with its comments as spaces (newlines kept, `"…"` strings as they are, as the parser lexes them:
 * grammar.ts `comment`), for each line whether it starts inside a block comment, and the `// @…` lines (a `//`
 * comment that is the line's first text)
 */
function blankComments(text: string): {code: string[], inComment: boolean[], directives: {line: number, key: string, value: string}[]} {
    const out: string[] = []
    const inComment: boolean[] = []
    const directives: {line: number, key: string, value: string}[] = []
    let block = false, blockLine = 0
    text.split(/\r?\n/).forEach((line, i) => {
        inComment.push(block)
        let code = '', string = false
        for (let k = 0; k < line.length; k++) {
            const c = line[k]
            if (block) {
                if (c === '*' && line[k + 1] === '/') {
                    block = false
                    code += '  '
                    k++
                } else code += ' '
            } else if (string) {
                code += c
                if (c === '"') string = false
            } else if (c === '"') {
                string = true
                code += c
            } else if (c === '/' && line[k + 1] === '*') {
                block = true
                blockLine = i + 1
                code += '  '
                k++
            } else if (c === '/' && line[k + 1] === '/') {
                const d = code.trim() === '' && /^\/\/\s*@(\w+)\s*(.*?)\s*$/.exec(line.slice(k))
                if (d) directives.push({line: i + 1, key: d[1], value: d[2]})
                code += ' '.repeat(line.length - k)
                break
            } else code += c
        }
        out.push(code)
    })
    if (block) throw new GrammarAssetError(`grammar:${blockLine}`, 'a /* comment that is not closed')
    return {code: out, inComment, directives}
}

/** The steps a rule can have */
const STEPS = ['Align', 'Attach', 'Center', 'Comp', 'Extrude', 'Fit', 'I', 'Label', 'Mat', 'Mirror', 'Offset', 'Pick', 'Polygon', 'RegSnap', 'Repeat', 'Roof', 'Rotate', 'Scale', 'Scatter', 'ShapeL', 'ShapeU', 'Size', 'Split', 'SplitArea', 'Taper', 'Translate']
/** how many letters differ */
function apart(a: string, b: string): number {
    const row = Array.from({length: b.length + 1}, (_, i) => i)
    for (let i = 1; i <= a.length; i++) {
        let before = row[0]
        row[0] = i
        for (let j = 1; j <= b.length; j++) {
            const up = row[j]
            row[j] = Math.min(up + 1, row[j - 1] + 1, before + (a[i - 1] === b[j - 1] ? 0 : 1))
            before = up
        }
    }
    return row[b.length]
}

/** What is likely meant by a rule that does not parse, in words; undefined where that is not clear (the parser's own message then) */
function mistake(src: string): string | undefined {
    const name = /^\s*([A-Za-z_]\w*)/.exec(src)?.[1]
    if (!name || /^(attr|const|style)$/.test(name)) return
    if (!src.includes('-->')) return /->|=>|→/.test(src) ? `a rule's arrow has two dashes: ${name} --> …` : `a rule is written ${name} --> its steps`
    const count = (c: string) => src.split(c).length - 1
    for (const [a, b] of ['{}', '()', '[]']) if (count(a) !== count(b)) return `${name}: ${count(a) > count(b) ? `a ${a} is not closed with ${b}` : `a ${b} too many`}`
    // steps where only names of rules can be
    for (const [, body] of src.matchAll(/\{([^{}]*)\}/g)) for (const slot of body.split('|')) {
        const what = slot.replace(/^[^:]*:/, '').trim(), step = /^([A-Z]\w*)\s*\(/.exec(what)?.[1], after = what.replace(/^\w+\s*(\([^]*\))?/, '').trim()
        if (step && STEPS.includes(step) || after && !after.startsWith('}')) return `${name}: between { and } only names of rules can stand. Give \`${what}\` a rule of its own, and put its name here`
    }
    // a word that is no step is a rule, and a rule is the last thing
    const steps = src.slice(src.indexOf('-->') + 3).replace(/\{[^]*\}/g, '').replace(/"[^"]*"/g, '')
    for (const [, word] of steps.matchAll(/([A-Z]\w*)(?=\s*\([^()]*\)\s*[A-Z])/g)) if (!STEPS.includes(word)) {
        const near = STEPS.find(k => apart(k.toLowerCase(), word.toLowerCase()) <= 2)
        return `${name}: ${word} is no step${near ? ` (${near}?)` : ''}, so it is taken for another rule, and nothing can come after that`
    }
    // two names of rules in a row
    for (const [, a, b] of bare(src).matchAll(/\b([A-Z]\w*)\s+(?=([A-Z]\w*))/g)) if (!STEPS.includes(a) && !STEPS.includes(b)) {
        return `${name}: nothing can come after the name of a rule (${a}). For both from the same box: [ ${a} ] [ ${b} ]`
    }
}

/** A rule's body without its strings and what is in brackets */
function bare(src: string): string {
    let s = src.slice(src.indexOf('-->') + 3).replace(/"[^"]*"/g, ''), before
    do { before = s; s = s.replace(/\([^()]*\)|\{[^{}]*\}/g, '') } while (s !== before)
    return s
}

/** The statements of a CGA text and its `// @…` lines; a statement that does not parse is an error with its line */
export function parseGrammarText(text: string): GrammarText {
    const out: GrammarText = {statements: [], attrs: [], styles: [], stylePresets: {}, params: {}}
    const {code, inComment, directives} = blankComments(text)
    for (const d of directives) parseDirective(out, d.key, d.value, d.line)
    // the statements: from a line that starts one to the next. A line continues the statement before when it starts
    // with white space, inside a block comment, or (after comments) with `|`, `}`, `)`, `[` or `]`. Comments are blanks here.
    const starts: {line: number, src: string[]}[] = []
    const raws = text.split(/\r?\n/)
    code.forEach((line, i) => {
        const lead = line.trimStart()
        if (lead === '') return
        if (starts.length && (inComment[i] || /^\s/.test(raws[i]) || /^[|})[\]]/.test(lead))) starts[starts.length - 1].src.push(line)
        else starts.push({line: i + 1, src: [line]})
    })
    const flats = new Map<string, Map<string, number>>(), styleLines = new Map<string, number>()
    for (const {line, src} of starts) {
        let stmt: Statement
        try {
            stmt = parseStatement(src.join('\n'))
        } catch (e) {
            if (isShapeError(e)) throw new GrammarAssetError(`grammar:${line}`, mistake(src.join('\n')) ?? e.message, {cause: e})
            throw e
        }
        out.statements.push(stmt)
        if ('Attr' in stmt) out.attrs.push({name: stmt.Attr.name, value: stmt.Attr.value})
        else if ('Style' in stmt) {
            const {name, extends: base, overrides} = stmt.Style
            const flat = new Map<string, number>()
            if (base !== null) {
                const b = flats.get(base)
                if (!b) throw new GrammarAssetError(`grammar:${line}`, `style ${name} extends unknown style ${base}`)
                for (const [k, v] of b) flat.set(k, v)
            }
            for (const [k, v] of overrides) flat.set(k, v)
            flats.set(name, flat)
            styleLines.set(name, line)
            out.styles.push(name)
        }
    }
    // a style is a preset of the attr sliders: it may set only attrs
    for (const [name, flat] of flats) {
        const preset: Record<string, number> = Object.fromEntries(out.attrs.map(a => [a.name, a.value]))
        for (const [k, v] of flat) {
            if (!(k in preset)) throw new GrammarAssetError(`grammar:${styleLines.get(name)}`, `style ${name} sets ${k}, which is not an attr`)
            preset[k] = v
        }
        out.stylePresets[name] = preset
    }
    const rules = new Set(out.statements.flatMap(s => 'Rule' in s ? [s.Rule.name] : []))
    out.root ??= ['Lot', 'Start'].find(r => rules.has(r))
    // a @param is of an attr, or of the start's size; its default (the attr's value, the @size's) in its range
    for (const [name, spec] of Object.entries(out.params)) {
        const side = name === 'width' ? (out.lot ?? [16, 16])[0] : name === 'depth' ? (out.lot ?? [16, 16])[1] : name === 'height' ? out.height : undefined
        const attr = out.attrs.find(a => a.name === name)
        if (side === undefined && !attr) throw new GrammarAssetError(`grammar: @param ${name}`, `there is no attr ${name}`)
        const value: number = side ?? attr!.value
        if (value < spec.min || value > spec.max) {
            throw new GrammarAssetError(`grammar: @param ${name}`, `the default ${value} is outside ${spec.min}..${spec.max}`)
        }
    }
    return out
}

function parseDirective(out: GrammarText, key: string, value: string, line: number) {
    const field = `grammar:${line} @${key}`
    if (!DIRECTIVES.includes(key)) throw new GrammarAssetError(field, `unknown (one of ${DIRECTIVES.map(d => '@' + d).join(', ')})`)
    const number = (s: string) => {
        const v = Number(s)
        if (s.trim() === '' || !Number.isFinite(v)) throw new GrammarAssetError(field, `${JSON.stringify(s)} is not a number`)
        return v
    }
    if (key === 'label' || key === 'doc' || key === 'credit') out[key] = value
    else if (key === 'tags') out.tags = value.split(',').map(t => t.trim()).filter(Boolean)
    else if (key === 'root') {
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) throw new GrammarAssetError(field, `${JSON.stringify(value)} is not a rule name`)
        out.root = value
    } else if (key === 'seed') {
        const v = number(value)
        if (!Number.isInteger(v) || v < 0) throw new GrammarAssetError(field, `${value} is not a whole number ≥ 0`)
        out.seed = v
    } else if (key === 'lot' || key === 'size') {
        const m = /^(\S+)\s*x\s*(\S+?)(?:\s*x\s*(\S+))?$/.exec(value)
        if (!m) throw new GrammarAssetError(field, `${JSON.stringify(value)} is not "<width> x <depth>" or "<width> x <depth> x <height>"`)
        const [w, d, h] = m.slice(1).map(s => s === undefined ? undefined : number(s))
        if (w! <= 0 || d! <= 0 || h !== undefined && h <= 0) throw new GrammarAssetError(field, 'the width, depth and height are > 0')
        out.lot = [w!, d!]
        out.height = h
    } else {
        // @param Name min..max [step s] ["Label"]
        const m = /^([A-Za-z_][A-Za-z0-9_]*)\s+(\S+?)\.\.(\S+)(?:\s+step\s+(\S+))?(?:\s+"([^"]*)")?$/.exec(value)
        if (!m) throw new GrammarAssetError(field, `${JSON.stringify(value)} is not "<attr> <min>..<max> [step <s>] ["<label>"]"`)
        const spec: GrammarParamSpec = {min: number(m[2]), max: number(m[3])}
        if (spec.min > spec.max) throw new GrammarAssetError(field, `min ${spec.min} > max ${spec.max}`)
        if (m[4] !== undefined) {
            spec.step = number(m[4])
            if (spec.step <= 0) throw new GrammarAssetError(field, 'the step is > 0')
        }
        if (m[5] !== undefined) spec.label = m[5]
        out.params[m[1]] = spec
    }
}

/** An interpreter of the grammar's statements (a fresh one: `derive` reads its attrs, style and seed) */
export function grammarInterpreter(grammar: GrammarText): Interpreter {
    const interp = new Interpreter()
    for (const s of grammar.statements) interp.addStatement(s)
    return interp
}

const COLOR = /^#[0-9a-fA-F]{6}$/

function checkKeys(field: string, value: unknown, keys: string[]): Record<string, unknown> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new GrammarAssetError(field, 'is not an object')
    for (const k of Object.keys(value)) {
        if (!keys.includes(k)) throw new GrammarAssetError(`${field}.${k}`, `unknown key (one of ${keys.join(', ')})`)
    }
    return value as Record<string, unknown>
}

/** Whether a registry material is a catalog one */
export function isCatalogMaterial(m: GrammarMaterialData | GrammarCatalogMaterialData): m is GrammarCatalogMaterialData {
    return 'catalog' in m
}

/** An https URL on the catalog's files host, or an error naming the field */
function checkFileUrl(field: string, value: unknown): void {
    let url: URL | undefined
    try {
        url = typeof value === 'string' ? new URL(value) : undefined
    } catch {
        url = undefined
    }
    if (!url || url.protocol !== 'https:' || url.hostname !== PIECE_HOST) {
        throw new GrammarAssetError(field, `${JSON.stringify(value)} is not an https URL on ${PIECE_HOST}`)
    }
}

const CATALOG_KEY = /^[^/\s]+\/[^/\s]+$/

function checkWeather(field: string, value: unknown): void {
    const w = checkKeys(field, value, Object.keys(WEATHER_KEYS))
    for (const [k, v] of Object.entries(w)) {
        const kind = WEATHER_KEYS[k as keyof GrammarWeatherData]
        const bad = kind === 'colour' ? typeof v !== 'string' || !COLOR.test(v)
            : typeof v !== 'number' || !Number.isFinite(v) || (kind === 'strength' || kind === 'fraction' ? v < 0 || v > 1 : kind === 'metres' ? v <= 0 || v > 100 : Math.abs(v) > 1e4)
        if (bad) {
            const what = {colour: 'a \'#rrggbb\' colour', strength: 'a number from 0 to 1', fraction: 'a number from 0 to 1', metres: 'a number > 0 (metres)', height: 'a height (metres)'}[kind]
            throw new GrammarAssetError(`${field}.${k}`, `${JSON.stringify(v)} is not ${what}`)
        }
    }
}

function checkCatalogMaterial(field: string, value: unknown): GrammarCatalogMaterialData {
    const m = checkKeys(field, value, ['catalog', 'url', 'scale', 'rotate', 'tint', 'color', 'weather', 'bump', 'roughness'])
    if (m.weather !== undefined) checkWeather(`${field}.weather`, m.weather)
    if (typeof m.catalog !== 'string' || !CATALOG_KEY.test(m.catalog)) throw new GrammarAssetError(`${field}.catalog`, `${JSON.stringify(m.catalog)} is not a catalog key <source>/<name>`)
    checkFileUrl(`${field}.url`, m.url)
    // (an image's own: its bump and roughness; a material file has its own)
    for (const k of ['bump', 'roughness'] as const) {
        if (m[k] === undefined) continue
        if (!isImageUrl(m.url as string)) throw new GrammarAssetError(`${field}.${k}`, `only a material made from an image takes ${k} (the material file has its own)`)
        if (typeof m[k] !== 'number' || !(m[k] as number >= 0 && m[k] as number <= 1)) throw new GrammarAssetError(`${field}.${k}`, `${JSON.stringify(m[k])} is not a number from 0 to 1`)
    }
    if (m.scale !== undefined && (typeof m.scale !== 'number' || !(m.scale > 0 && m.scale <= 1000))) {
        throw new GrammarAssetError(`${field}.scale`, `${JSON.stringify(m.scale)} is not a number > 0 (metres per repeat)`)
    }
    if (m.rotate !== undefined && (typeof m.rotate !== 'number' || !Number.isFinite(m.rotate))) {
        throw new GrammarAssetError(`${field}.rotate`, `${JSON.stringify(m.rotate)} is not a number (degrees)`)
    }
    for (const k of ['tint', 'color'] as const) {
        if (m[k] !== undefined && (typeof m[k] !== 'string' || !COLOR.test(m[k] as string))) throw new GrammarAssetError(`${field}.${k}`, `${JSON.stringify(m[k])} is not a '#rrggbb' colour`)
    }
    return m as unknown as GrammarCatalogMaterialData
}

function checkMaterial(field: string, value: unknown, catalog = false): GrammarMaterialData | GrammarCatalogMaterialData {
    if (catalog && typeof value === 'object' && value !== null && 'catalog' in value) return checkCatalogMaterial(field, value)
    const m = checkKeys(field, value, catalog ? ['color', 'roughness', 'metalness', 'opacity', 'weather'] : ['color', 'roughness', 'metalness', 'opacity'])
    if (m.weather !== undefined) checkWeather(`${field}.weather`, m.weather)
    if (typeof m.color !== 'string' || !COLOR.test(m.color)) throw new GrammarAssetError(`${field}.color`, `${JSON.stringify(m.color)} is not a '#rrggbb' colour`)
    for (const k of ['roughness', 'metalness', 'opacity'] as const) {
        const v = m[k]
        if (v !== undefined && (typeof v !== 'number' || !(v >= 0 && v <= 1))) throw new GrammarAssetError(`${field}.${k}`, `${JSON.stringify(v)} is not a number from 0 to 1`)
    }
    return m as unknown as GrammarMaterialData
}

/** A registry's JSON text (or its value), checked: unknown keys and bad values are errors naming the field */
export function parseGrammarRegistry(json: string | unknown): GrammarRegistryData {
    let value = json
    if (typeof json === 'string') {
        try {
            value = json.trim() === '' ? {} : JSON.parse(json)
        } catch (e) {
            throw new GrammarAssetError('registry', `not JSON (${(e as Error).message})`, {cause: e})
        }
    }
    const r = checkKeys('registry', value, ['materials', 'meshes', 'roundSegments', 'defaultMaterial', 'pieces', 'post', 'final'])
    if (r.materials !== undefined) {
        const ms = checkKeys('registry.materials', r.materials, Object.keys(r.materials as object))
        for (const [id, m] of Object.entries(ms)) checkMaterial(`registry.materials.${id}`, m, true)
    }
    if (r.meshes !== undefined) {
        const ms = checkKeys('registry.meshes', r.meshes, Object.keys(r.meshes as object))
        for (const [id, mode] of Object.entries(ms)) {
            if (mode !== 'stretch' && mode !== 'round') throw new GrammarAssetError(`registry.meshes.${id}`, `${JSON.stringify(mode)} is not 'stretch' or 'round'`)
        }
    }
    if (r.roundSegments !== undefined && (typeof r.roundSegments !== 'number' || !Number.isInteger(r.roundSegments) || r.roundSegments < 0)) {
        throw new GrammarAssetError('registry.roundSegments', `${JSON.stringify(r.roundSegments)} is not a whole number ≥ 0`)
    }
    if (r.defaultMaterial !== undefined) checkMaterial('registry.defaultMaterial', r.defaultMaterial)
    if (r.pieces !== undefined) {
        const ps = checkKeys('registry.pieces', r.pieces, Object.keys(r.pieces as object))
        for (const [id, p] of Object.entries(ps)) checkPiece(`registry.pieces.${id}`, p)
    }
    if (r.post !== undefined) {
        if (!Array.isArray(r.post)) throw new GrammarAssetError('registry.post', 'is not an array of stages')
        r.post.forEach((e, i) => {
            const ok = typeof e === 'string' ? e.length > 0
                : typeof e === 'object' && e !== null && !Array.isArray(e) && typeof (e as {stage?: unknown}).stage === 'string'
            if (!ok) throw new GrammarAssetError(`registry.post.${i}`, `${JSON.stringify(e)} is not a stage name or {"stage": <name>, ...options}`)
        })
    }
    if (r.final !== undefined && typeof r.final !== 'boolean') {
        const f = checkKeys('registry.final', r.final, Object.keys(Object(r.final)))
        for (const [k, v] of Object.entries(f)) {
            if (!Array.isArray(v) || v.length !== 2 || !v.every(x => typeof x === 'number' && Number.isFinite(x))) {
                throw new GrammarAssetError(`registry.final.${k}`, `${JSON.stringify(v)} is not [min, max]`)
            }
        }
    }
    return r as GrammarRegistryData
}

/** The host of the catalog's files: a piece's file is there (a content-addressed `a/` folder, or threepipe's `p/`) */
export const PIECE_HOST = 'files.threepipe.org'

function checkPiece(field: string, value: unknown) {
    if (typeof value === 'object' && value !== null && !Array.isArray(value) && isGenPiece(value)) {
        const e = checkGenPiece(value as Record<string, unknown>)
        if (e) throw new GrammarAssetError(`${field}.${e.key}`, e.message)
        return
    }
    const p = checkKeys(field, value, ['url', 'fit', 'rotate', 'size', 'offset', 'key'])
    checkFileUrl(`${field}.url`, p.url)
    if (p.fit !== undefined && p.fit !== 'stretch' && p.fit !== 'fit' && p.fit !== 'tile') {
        throw new GrammarAssetError(`${field}.fit`, `${JSON.stringify(p.fit)} is not 'stretch', 'fit' or 'tile'`)
    }
    if (p.rotate !== undefined && (typeof p.rotate !== 'number' || !Number.isFinite(p.rotate))) {
        throw new GrammarAssetError(`${field}.rotate`, `${JSON.stringify(p.rotate)} is not a number (degrees)`)
    }
    const vector = (k: 'size' | 'offset', positive: boolean) => {
        const v = p[k]
        if (v === undefined) return
        if (!Array.isArray(v) || v.length !== 3 || !v.every(x => typeof x === 'number' && Number.isFinite(x) && (!positive || x > 0))) {
            throw new GrammarAssetError(`${field}.${k}`, `${JSON.stringify(v)} is not [x, y, z]${positive ? ' of numbers > 0' : ''}`)
        }
    }
    vector('size', true)
    vector('offset', false)
    if (p.key !== undefined && (typeof p.key !== 'string' || !CATALOG_KEY.test(p.key))) {
        throw new GrammarAssetError(`${field}.key`, `${JSON.stringify(p.key)} is not a catalog key <source>/<name>`)
    }
}

/** The parts of the three.js (or threepipe) namespace a registry's materials need */
export interface GrammarMaterialNamespace {
    PhysicalMaterial: new (parameters?: Record<string, unknown>) => {color: {setStyle(style: string, colorSpace?: string): unknown}}
    SRGBColorSpace: string
}

/**
 * The registry of a grammar's data, and the material callback of buildObject: a threepipe PhysicalMaterial per
 * material id, made when a terminal first uses it (each call makes new ones: they belong to the built object); a
 * catalog material is the loaded one in `catalogMaterials` (by material id), else its plain colour. Each piece with its
 * loaded model in `pieces` is a registered mesh (registry.rs `register_mesh`); a generated piece is not registered (it
 * stays procedural: buildObject's `pieceMesh` gives its mesh).
 */
export function grammarRegistry<S, M>(data: GrammarRegistryData, THREE: GrammarMaterialNamespace, pieces?: ReadonlyMap<string, S>,
    catalogMaterials?: ReadonlyMap<string, M>): {
    registry: ShapeRegistry<S, M>
    material: (id: string) => M | undefined
} {
    const registry = new ShapeRegistry<S, M>()
    for (const id of Object.keys(data.pieces ?? {})) {
        const asset = pieces?.get(id)
        if (asset !== undefined) registry.registerMesh(id, asset)
    }
    for (const [id, mode] of Object.entries(data.meshes ?? {})) {
        if (mode === 'stretch') registry.registerStretchMesh(id)
        else registry.registerRoundMesh(id)
    }
    if (data.roundSegments !== undefined) registry.setRoundSegments(data.roundSegments)
    const make = (m: GrammarMaterialData, name: string): M => {
        const opacity = m.opacity ?? 1
        const mat = new THREE.PhysicalMaterial({
            name, roughness: m.roughness ?? 1, metalness: m.metalness ?? 0, opacity, transparent: opacity < 1,
        })
        mat.color.setStyle(m.color, THREE.SRGBColorSpace)
        return mat as unknown as M
    }
    if (data.defaultMaterial) registry.defaultMaterial = make(data.defaultMaterial, 'default')
    const made = new Map<string, M>()
    const material = (id: string): M | undefined => {
        const m = data.materials?.[id]
        if (!m) return undefined
        if (isCatalogMaterial(m)) {
            const loaded = catalogMaterials?.get(id)
            if (loaded !== undefined) return loaded
        }
        let mat = made.get(id)
        // a catalog material not loaded: its plain colour
        if (!mat) made.set(id, mat = make(isCatalogMaterial(m) ? {color: m.color ?? m.tint ?? '#808080'} : m, id))
        return mat
    }
    return {registry, material}
}
