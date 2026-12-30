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
    return Object.create(t, {get: {value: get}}) as Table
}
/** what is other in it than in the table: that is what is kept */
export function lookOf(t: Table, own: Table): Record<string, number> {
    const look: Record<string, number> = {Home: 1}
    for (const id of [PLOT, HOUSE]) for (const [k, s] of Object.entries(own.get(id).settings ?? {})) {
        const was = t.get(id).settings![k]
        if (s.value !== was.value) look[at(id, k)] = 'options' in s ? s.options.indexOf(s.value as string) : s.value as number
    }
    return look
}
/** how many squares it takes, across and deep (each two metres; its fence stands within them) */
export const homeSize = (t: Table, look: Record<string, number>): [number, number] => (['wide', 'deep'] as const).map(k => Math.max(4, Math.ceil((look[k] ?? t.number(madeBy(look)[0], k)) / 2 - 0.05))) as [number, number]
