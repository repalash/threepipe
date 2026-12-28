/** The tables with a small field and nine people in three houses, for tests: the rules are the same on the big one. You start with no cash, and nobody works for you yet */
export function small(all: any) {
    const PLAN = ['HPT', 'YOC', 'HFH'], plots = (what: string) => all.plots(what, PLAN), {TRADES, LIVES} = all, trades = ['writer', 'puzzler', 'mapper', 'grower', 'none', 'grower', 'none', 'cafe', 'none']
    const NPCS = all.peopleOf(PLAN).map(({name, house, building, floor, family}: any, i: number) => {
        const trade = trades[i], t = TRADES[trade], l = LIVES[i * 3 % LIVES.length], turn = trades.slice(0, i).filter(k => k === trade).length
        return {...t, trade, name, house, building, floor, family, life: {...l, goes: t.goes ?? l.goes, out: t.turns ? [t.out[turn * 2]] : t.out ?? l.out}, place: t.runs ? plots('C')[0] : undefined, owns: {cash: 45 + i * 11 % 40, ...t.owns}}
    })
    for (const k of all.STUFF) Object.assign(all.PLACES[k], {room: 3, start: {[k]: 3}})
    // to buy something takes only cash here
    for (const o of [...Object.values(all.GOODS), ...Object.values(all.RESOURCES)] as any[]) delete o.takes
    for (const o of [...all.SIZES.stand, ...all.SIZES.office]) o.takes = {}
    for (const o of all.AGES) delete o.costs.chips
    Object.assign(all.PLACES.done, {room: 3, start: {}})
    for (const o of Object.values(all.STAGES) as any[]) o.workers = []
    // all of it is seen from the start
    all.VIEW.on = false
    all.PEOPLE.main.owns = {fed: 100, energy: 100}
    // nobody throws anything away at night: what is there is counted
    return {...all, PLAN, plots, NPCS, THROWN: 0}
}
