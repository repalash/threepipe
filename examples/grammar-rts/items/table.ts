// The table of everything the game is made of (items.json): each thing once, by what it is made of, from the base
// (materials, shapes) up to the game itself. What is `from` the table is drawn from here: the field (field/) takes its settings
// from its items. Things that name the same item share it: a change to it shows in all of them.

export const KINDS = {material: 'Materials', shape: 'Shapes', part: 'Parts', general: 'General things', style: 'Styles', movement: 'Movements', light: 'Light and view', thing: 'Things', place: 'Places', people: 'Peoples', age: 'Ages', technology: 'Technologies', rule: 'Rules', panel: 'Interface', sound: 'Sounds', game: 'The game'} as const
/** where an item stands; only Palash moves one: made or changed it is scratch, seen it is in the game but not ready, then final */
export const STAGES = {scratch: 'Scratch', 'not-ready': 'Not ready', final: 'Final'} as const
/** what draws it for now */
export const FROM = {table: 'Built from this table', scene: 'Still drawn by the cottage scene\'s own code', older: 'From the older game, to be made anew', later: 'Only in the older game\'s rules and page so far', none: 'Not made yet'} as const
export type Kind = keyof typeof KINDS
/** the types of what there is in the code */
export const TYPES = ['PBR material', 'Image material', 'Painted material', 'Colour', 'Light', 'Camera', 'Shape', 'Rule', 'Mesh', 'Instanced mesh', 'Animation', 'Movement', 'Data', 'Group', 'Panel', 'Page', 'Sound'] as const
/** what a material is made with */
export const SURFACES = {pbr: 'Full PBR', photo: 'Colour photo', painted: 'Painted'} as const
export type Stage = keyof typeof STAGES
export type Surface = keyof typeof SURFACES
/** a number with its range, one of a few choices, or a colour */
export type Setting = ({value: string, options: string[], label: string} | {value: number, min: number, max: number, step: number, label: string, unit?: string, /** does nothing while this other setting of the item is 0 */ with?: string} | {value: string, label: string}) & {/** seen only there: off in the item's own picture */ in?: 'game'} & {/** the heading it stands under (scales.ts) */ group?: string, /** what 0 is called */ none?: string, /** counts for nothing yet: from when it does */ waits?: string, /** does nothing while another choice of the item is this one */ unless?: {key: string, is: string, why: string}}
export interface Item {
    /** its name in small letters: what it belongs to, and with the last word what it is (tests/unit/grammar-rts/items.test.ts) */
    id: string
    name: string
    /** the id it had before Dec 27 2026: marks, settings and links made with it still count */
    was?: string
    kind: Kind
    from: keyof typeof FROM
    /** as Palash set it, once it is written back here from his marks (tools/ledger.mjs notes); none: scratch */
    stage?: Stage
    /** a material's: three photos of a surface (colour, bumps, roughness), one of its colour, or none */
    surface?: Surface
    /** where its photos are from: a catalog asset, a study */
    photo?: string
    /** in a sentence */
    says: string
    /** what one sees in its picture ({…}: numbers the page fills in) */
    see?: string
    made?: {item: string, count?: number}[]
    /** a variant: of which general thing, and its own numbers for that one's settings */
    of?: string
    set?: Record<string, number | string>
    settings?: Record<string, Setting>
    /** a rule's: what is done, step by step (sim/world.ts does just that; {…}: a number of its settings) */
    steps?: string[]
    /** what it is in the code: in words, the class if it is one object, and the file that makes it (from examples/grammar-rts, or an address) */
    code?: {type: typeof TYPES[number], is: string, object?: string, file: string}
    /** where it is in the cottage scene's code, until it is built from here */
    scene?: {material?: string, thing?: string, cottage?: 'house' | 'all'}
}

/** a variant's settings: those of its general thing (their names and ranges) with its own numbers in them, and any of its own */
export function spread(items: Item[]): Item[] {
    return items.map(i => {
        if (!i.of || !i.set) return i
        const g = items.find(o => o.id === i.of)
        if (!g?.settings) throw new Error(`items: ${i.id} is a variant of ${i.of}, which has no settings`)
        for (const k of Object.keys(i.set)) if (!g.settings[k]) throw new Error(`items: ${i.id} sets ${k}, which ${i.of} does not have`)
        return {...i, settings: {...Object.fromEntries(Object.entries(g.settings).map(([k, v]) => [k, {...v, value: i.set![k] ?? v.value} as Setting])), ...i.settings}}
    })
}

export class Table {
    /** of a home one has shaped: what on its plot was taken away (own-home.ts) */
    not?: readonly string[]

    readonly items = new Map<string, Item>()
    private _users = new Map<string, Item[]>()

    constructor(data: {items: Item[]}) {
        const fail = (s: string) => { throw new Error('items: ' + s) }
        for (const i of spread(data.items)) {
            if (!/^[a-z][a-z0-9-]*$/.test(i.id)) fail(`${i.id} is not an id`)
            if (this.items.has(i.id)) fail(`${i.id} is there twice`)
            if (!KINDS[i.kind]) fail(`${i.id}: no kind ${i.kind}`)
            if (!FROM[i.from]) fail(`${i.id}: not from ${i.from}`)
            if (i.kind === 'material' ? !SURFACES[i.surface!] || (i.surface === 'painted') !== !i.photo : i.surface || i.photo) fail(`${i.id}: a material says what it is made with, and where its photos are from`)
            if (i.stage && !STAGES[i.stage]) fail(`${i.id}: no stage ${i.stage}`)
            for (const [k, s] of Object.entries(i.settings ?? {})) {
                if ('options' in s ? !s.options.includes(s.value) : typeof s.value === 'string' ? !/^#[0-9a-f]{6}$/.test(s.value) : !('min' in s) || !(s.min <= s.value && s.value <= s.max && s.step > 0)) fail(`${i.id}.${k}: ${JSON.stringify(s)}`)
            }
            if (i.made?.length && !i.see) fail(`${i.id}: what is made of others says what one sees of it`)
            if (!i.code !== (i.from === 'none')) fail(`${i.id}: what is made says what it is in the code`)
            if (i.code && !TYPES.includes(i.code.type)) fail(`${i.id}: no type ${i.code.type}`)
            this.items.set(i.id, i)
            this._users.set(i.id, [])
        }
        for (const i of data.items) for (const m of i.made ?? []) (this._users.get(m.item) ?? fail(`${i.id} is made of ${m.item}, which is not there`) as never).push(i)
        for (const i of data.items) this.level(i.id)
    }

    get(id: string): Item {
        const i = this.items.get(id)
        if (!i) throw new Error('items: no ' + id)
        return i
    }

    /** made of nothing else: a primitive, where taking things apart ends. (One of the older game's is none: it is only not taken apart) */
    leaf(id: string): boolean { const i = this.get(id); return !i.made?.length && i.from !== 'older' }

    /** its parts that are still scratch: with any, it stays scratch too. `stage` says where an item stands now */
    waitsFor(id: string, stage: (i: Item) => Stage = i => i.stage ?? 'scratch'): Item[] {
        return (this.get(id).made ?? []).map(m => this.get(m.item)).filter(i => stage(i) === 'scratch')
    }

    /** all that it is in, all the way up */
    above(id: string, out = new Set<string>()): Set<string> {
        for (const u of this.usedIn(id)) if (!out.has(u.id)) { out.add(u.id); this.above(u.id, out) }
        return out
    }

    /** the variants of a general thing */
    variants(id: string): Item[] { return [...this.items.values()].filter(i => i.of === id) }

    /** the item of an id, or of one it had before */
    find(id: string): Item | undefined { return this.items.get(id) ?? [...this.items.values()].find(i => i.was === id) }

    /** what it is a part of */
    usedIn(id: string): Item[] { return this._users.get(id) ?? [] }

    private _levels = new Map<string, number>()
    /** how far it is from the base: 0 made of nothing else, else one more than the highest it is made of */
    level(id: string, above: string[] = []): number {
        if (above.includes(id)) throw new Error('items: a ring: ' + [...above, id].join(' > '))
        let l = this._levels.get(id)
        if (l === undefined) {
            l = Math.max(-1, ...(this.get(id).made ?? []).map(m => this.level(m.item, [...above, id]))) + 1
            this._levels.set(id, l)
        }
        return l
    }

    number(id: string, key: string): number { return this._value(id, key, 'number') as number }
    colour(id: string, key: string): string { return this._value(id, key, 'string') as string }
    choice(id: string, key: string): string { return this._value(id, key, 'string') as string }
    private _value(id: string, key: string, type: string) {
        const v = this.get(id).settings?.[key]?.value
        if (typeof v !== type) throw new Error(`items: ${id} has no ${key}`)
        return v
    }
}

export const loadTable = async() => new Table(await fetch(new URL('./items.json', import.meta.url).href).then(async r => r.json()))
