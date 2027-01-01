import type {Item, Setting, Table} from './table.js'

// A home one has put down and shaped by its grips: the cottage plot, with numbers of its own. They are kept with the building (its
// `look`): the plot's by their names, the house's with `h.` before them, a choice as which one it is. What one has not touched is
// as the table has it, so a better cottage is better everywhere.

/** the plot, and the house that stands on it */
export const PLOT = 'cottage-plot', HOUSE = 'cottage'
export const isHome = (look?: Record<string, number> | null): boolean => !!look?.Home
/** another town's middle: the town centre's plot with the town hall on it, put there by hand, in the same way (`Home` says which of the two) */
export const TOWN = 2
export const isTown = (look?: Record<string, number> | null): boolean => look?.Home === TOWN
/** the items it is made by: in its own table they are the plot and the house */
const madeBy = (look: Record<string, number>): [plot: string, house: string] => isTown(look) ? ['town-centre', 'town-hall'] : [PLOT, HOUSE]
const at = (id: string, key: string) => id === PLOT ? key : 'h.' + key

/** before the name of a thing on its plot: it was taken away (between.ts) */
export const NOT = 'not.'
/** the table as that home sees it: its own numbers in it (put there by its grips too) */
export function homeTable(t: Table, look: Record<string, number>): Table {
    const own = new Map<string, Item>()
    const by = madeBy(look)
    for (const [n, id] of [PLOT, HOUSE].entries()) {
        const i = t.get(by[n]), settings: Record<string, Setting> = {}
        for (const [k, s] of Object.entries(i.settings ?? {})) {
            const v = look[at(id, k)]
            settings[k] = {...s, ...v === undefined ? {} : {value: 'options' in s ? s.options[Math.min(s.options.length - 1, Math.max(0, v))] : v}} as Setting
        }
        own.set(id, {...i, settings})
        own.set(by[n], own.get(id)!)
    }
    const get = (id: string) => own.get(id) ?? t.get(id)
    // (what was taken away from its garden, or stands in the way of something else)
    const not = Object.keys(look).filter(k => look[k] && k.startsWith(NOT)).map(k => k.slice(NOT.length)).sort()
    return Object.create(t, {get: {value: get}, not: {value: not, writable: true}}) as Table
}
/** what is other in it than in the table: that is what is kept */
export function lookOf(t: Table, own: Table): Record<string, number> {
    const look: Record<string, number> = {Home: own.get(PLOT).id === PLOT ? 1 : TOWN}, by = madeBy(look)
    for (const [n, id] of [PLOT, HOUSE].entries()) for (const [k, s] of Object.entries(own.get(id).settings ?? {})) {
        const was = t.get(by[n]).settings![k]
        if (s.value !== was.value) look[at(id, k)] = 'options' in s ? s.options.indexOf(s.value as string) : s.value as number
    }
    for (const k of own.not ?? []) look[NOT + k] = 1
    return look
}
interface Num {value: number, min: number, max: number}
/** how large its plot is, before a pull */
export interface Lot {wide: number, deep: number, square: number}
export const lotOf = (own: Table): Lot => ({wide: own.number(PLOT, 'wide'), deep: own.number(PLOT, 'deep'), square: own.number(PLOT, 'square')})
/** One of its numbers is pulled, its plot being `from` as it began. The house always has room on its plot, with a way round it: a
 * larger house pushes the fence out, and gives it back as it is pulled in again; a larger square takes nothing from the yards behind it */
export function pulled(own: Table, from: Lot, of: string, key: string, v: number | string) {
    const plot = own.get(PLOT).settings!, [wide, deep, square] = ['wide', 'deep', 'square'].map(k => plot[k] as unknown as Num)
    wide.value = from.wide
    deep.value = from.deep
    const other = key === 'garden' && own.choice(of, key) !== v
    own.get(of).settings![key].value = v as never
    // (another kind of garden is a new one: what was taken out of the old one is not missing in it. The grammar's own pieces begin with a capital)
    if (other && own.not) own.not = own.not.filter(k => /^[A-Z]/.test(k))
    if (of === own.get(PLOT).id && key === 'square') deep.value = from.deep - from.square + square.value
    const up = (n: number, least: number) => Math.max(n, Math.ceil(least * 2) / 2)
    wide.value = up(wide.value, own.number(HOUSE, 'width') + 3.6)
    deep.value = up(deep.value, own.number(HOUSE, 'depth') + 4.1 + square.value)
}
/** the squares a new town may have before its gate, so deep (metres), the largest first: it takes the first that the land there has room for */
const SQUARES = [12, 9, 6, 0]
/** a new town with each of them: its plot is as much deeper */
export const townsWith = (t: Table, seed: number): Record<string, number>[] => SQUARES.map(s => ({Home: TOWN, seed, ...s ? {square: s, deep: t.number(madeBy({Home: TOWN})[0], 'deep') + s} : {}}))
/** how many squares it takes, across and deep (each two metres; its fence stands within them) */
export const homeSize = (t: Table, look: Record<string, number>): [number, number] => (['wide', 'deep'] as const).map(k => Math.max(4, Math.ceil((look[k] ?? t.number(madeBy(look)[0], k)) / 2 - 0.05))) as [number, number]
