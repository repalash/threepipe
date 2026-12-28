/** The tables with a small field and nine people in three houses, for tests: the rules are the same on the big one. You start with less, and nobody works for you yet */
export function small(all: any) {
    const PLAN = ['HPT', 'YOC', 'HFH'], plots = (what: string) => all.plots(what, PLAN), {TRADES, LIVES} = all, trades = ['writer', 'puzzler', 'mapper', 'grower', 'none', 'grower', 'none', 'cafe', 'none']
    const NPCS = all.peopleOf(PLAN).map(({name, house, building, floor, family}: any, i: number) => {
        const trade = trades[i], t = TRADES[trade], l = LIVES[i * 3 % LIVES.length], turn = trades.slice(0, i).filter(k => k === trade).length
        return {...t, trade, name, house, building, floor, family, life: {...l, goes: t.goes ?? l.goes, out: t.turns ? [t.out[turn * 2]] : t.out ?? l.out}, place: t.runs ? plots('C')[0] : undefined, owns: {cash: 45 + i * 11 % 40, ...t.owns}}
    })
    Object.assign(all.PLACES.parts, {room: 3, start: {tv: 3}})
    Object.assign(all.PLACES.done, {room: 3, start: {}})
    // here a computer needs no program: that is tested on the big field
    Object.assign(all.PLACES.disks, {room: 3, start: {}})
    all.FLOWS.build.takes = {computerParts: 1, energy: 3}
    Object.assign(all.WORKERS, {most: 6, start: []})
    // all of it is seen from the start
    all.VIEW.on = false
    all.PEOPLE.main.owns = {apples: 4, fed: 50, energy: 90}
    return {...all, PLAN, plots, NPCS}
}
