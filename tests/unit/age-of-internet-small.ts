/** The tables with a small field and nine people, for tests: a writer, a puzzler, a mapper, a grower, somebody without work, a grower, somebody without work, a café, and one more without work. The rules are the same on the big one */
export function small(all: any) {
    const PLAN = ['HPHFH', 'HYTHH', 'H.CHH']
    const NPCS = all.peopleOf(PLAN).map(({name, life, house, owns, ...n}: any, i: number) => i === 8 ? {...all.TRADES.none, trade: 'none', name, life, house, owns} : {...n, name, life, house, owns})
    return {...all, PLAN, plots: (what: string) => all.plots(what, PLAN), NPCS}
}
