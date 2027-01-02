import {isMaterialRole, MATERIAL_ROLES, MaterialRole} from './roles'

/** What a pack is: pieces and rules that fit together, one finished thing, or how things look */
export const PACK_TYPES = ['kit', 'thing', 'look'] as const
/** The size class of an item by its largest side: under 0.3 m, 1.2 m, 4 m, 20 m, and larger (as the asset catalog's `size:`) */
export const PACK_SIZES = ['tiny', 'small', 'medium', 'large', 'huge'] as const

/** One thing of a pack that a game can make */
export interface PackItem {
    label?: string
    doc?: string
    /** a generator module (RuntimeGeneratorPlugin) in the pack's folder; its parameters are the item's settings */
    generator?: string
    /** or a model file in the pack's folder (glb) */
    model?: string
    /** the roles of its materials */
    roles: MaterialRole[]
    size: typeof PACK_SIZES[number]
    /** the most triangles it has, whatever its settings */
    triangles: number
    /** how far it goes below the ground, at most, as a part of its largest side (roots, a bridge over a gap); default 0 */
    sinks?: number
    /** the settings of its simple version, for far away */
    far?: Record<string, number | string | boolean>
}

/** How the materials of one role look */
export interface LookMaterial {
    /** '#rrggbb'; with `keep` it is multiplied into the texture */
    color?: string
    roughness?: number
    metalness?: number
    /** keep the textures of the material it dresses, and change only what is given here; default false: a plain surface */
    keep?: boolean
}

export interface PackLook {
    materials: Partial<Record<MaterialRole, LookMaterial>>
}

/** A pack's `pack.json` */
export interface PackManifest {
    /** small letters, digits and dashes */
    name: string
    /** major.minor.patch */
    version: string
    type: typeof PACK_TYPES[number]
    label: string
    doc?: string
    /** an SPDX expression */
    license: string
    authors: {name: string, role?: string, url?: string}[]
    /** the look it was made for, as codes of the Visual Styles guide: shapes S1 to S6, surfaces M1 to M8 */
    looks?: {shapes?: string[], surfaces?: string[]}
    /** of a kit or a thing */
    items?: Record<string, PackItem>
    /** of a look */
    look?: PackLook
}

/** What is wrong with a pack.json; `field` names it (`items.fallen-log.roles`) */
export class PackError extends Error {
    constructor(readonly field: string, message: string) {
        super(field + ': ' + message)
        this.name = 'PackError'
    }
}

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/, VERSION = /^\d+\.\d+\.\d+$/, COLOR = /^#[0-9a-f]{6}$/i
const show = (v: unknown) => JSON.stringify(v) ?? 'nothing'

/** A file of the pack: a path inside its folder, never out of it or on another host */
function checkPath(field: string, v: unknown, ext: RegExp) {
    if (typeof v !== 'string' || !/^[\w-][\w./-]*$/.test(v) || v.split('/').includes('..') || !ext.test(v)) throw new PackError(field, `${show(v)} is not a file of the pack (${ext.source.replace(/[\\$]/g, '')})`)
}

function checkKeys(field: string, v: unknown, keys: string[]): Record<string, any> {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new PackError(field || 'pack', show(v) + ' is not an object')
    for (const k of Object.keys(v)) if (!keys.includes(k)) throw new PackError((field && field + '.') + k, 'unknown key (one of ' + keys.join(', ') + ')')
    return v as any
}

function checkItem(field: string, v: unknown) {
    const i = checkKeys(field, v, ['label', 'doc', 'generator', 'model', 'roles', 'size', 'triangles', 'sinks', 'far'])
    if (!i.generator === !i.model) throw new PackError(field, 'has either a generator or a model')
    if (i.generator) checkPath(field + '.generator', i.generator, /\.js$/)
    else checkPath(field + '.model', i.model, /\.glb$/)
    if (!Array.isArray(i.roles)) throw new PackError(field + '.roles', show(i.roles) + ' is not a list of roles')
    for (const r of i.roles) if (!isMaterialRole(r)) throw new PackError(field + '.roles', `${show(r)} is not a role (one of ${MATERIAL_ROLES.join(', ')})`)
    if (!PACK_SIZES.includes(i.size)) throw new PackError(field + '.size', `${show(i.size)} is not a size (one of ${PACK_SIZES.join(', ')})`)
    if (!(Number.isInteger(i.triangles) && i.triangles > 0)) throw new PackError(field + '.triangles', show(i.triangles) + ' is not a whole number over 0')
    if (i.sinks !== undefined && !(i.sinks >= 0 && i.sinks <= 1)) throw new PackError(field + '.sinks', show(i.sinks) + ' is not a number from 0 to 1')
    if (i.far !== undefined) {
        if (!i.generator) throw new PackError(field + '.far', 'only an item with a generator has settings')
        checkKeys(field + '.far', i.far, Object.keys(i.far ?? {}))
    }
}

/** A pack.json, its text or its value, checked: what is missing, unknown or wrong is an error that names the field */
export function parsePack(json: unknown): PackManifest {
    let value = json
    if (typeof json === 'string') {
        try {
            value = JSON.parse(json)
        } catch (e) {
            throw new PackError('pack', `not JSON (${(e as Error).message})`)
        }
    }
    const p = checkKeys('', value, ['name', 'version', 'type', 'label', 'doc', 'license', 'authors', 'looks', 'items', 'look'])
    if (typeof p.name !== 'string' || !NAME.test(p.name)) throw new PackError('name', show(p.name) + ' is not a name of small letters, digits and dashes')
    if (typeof p.version !== 'string' || !VERSION.test(p.version)) throw new PackError('version', show(p.version) + ' is not a version like 1.0.0')
    if (!PACK_TYPES.includes(p.type)) throw new PackError('type', `${show(p.type)} is not a type (one of ${PACK_TYPES.join(', ')})`)
    for (const k of ['label', 'license']) if (typeof p[k] !== 'string' || !p[k].trim()) throw new PackError(k, 'is missing')
    if (!Array.isArray(p.authors) || !p.authors.length || p.authors.some((a: any) => typeof a?.name !== 'string' || !a.name.trim())) throw new PackError('authors', 'names nobody ([{"name": "…"}])')
    if (p.looks !== undefined) {
        const l = checkKeys('looks', p.looks, ['shapes', 'surfaces'])
        for (const [k, code] of [['shapes', /^S[1-6]$/], ['surfaces', /^M[1-8]$/]] as const) {
            if (l[k] !== undefined && (!Array.isArray(l[k]) || l[k].some((c: unknown) => typeof c !== 'string' || !code.test(c)))) throw new PackError('looks.' + k, `${show(l[k])} is not a list of codes like ${k === 'shapes' ? 'S1' : 'M6'}`)
        }
    }
    if (p.type === 'look') {
        if (p.items !== undefined) throw new PackError('items', 'a look has no items')
        const m = checkKeys('look.materials', checkKeys('look', p.look, ['materials']).materials, [...MATERIAL_ROLES])
        for (const [role, v] of Object.entries(m)) {
            const f = 'look.materials.' + role, l = checkKeys(f, v, ['color', 'roughness', 'metalness', 'keep'])
            if (l.color !== undefined && !(typeof l.color === 'string' && COLOR.test(l.color))) throw new PackError(f + '.color', show(l.color) + ' is not a \'#rrggbb\' colour')
            for (const k of ['roughness', 'metalness']) if (l[k] !== undefined && !(l[k] >= 0 && l[k] <= 1)) throw new PackError(f + '.' + k, show(l[k]) + ' is not a number from 0 to 1')
            if (!l.keep && !l.color) throw new PackError(f + '.color', 'is missing (or "keep": true, for the material\'s own)')
        }
    } else {
        if (p.look !== undefined) throw new PackError('look', `a ${p.type} has no look`)
        const items = checkKeys('items', p.items, Object.keys(p.items ?? {}))
        if (!Object.keys(items).length) throw new PackError('items', 'has none')
        for (const [name, item] of Object.entries(items)) {
            if (!NAME.test(name)) throw new PackError('items.' + name, 'is not a name of small letters, digits and dashes')
            checkItem('items.' + name, item)
        }
    }
    return p as PackManifest
}
