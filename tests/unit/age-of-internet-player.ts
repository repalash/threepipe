import {
    beds, BUILDINGS, BuildingKind, canPay, canPlace, createGame, eraKinds, ERA_NEEDS, Game, idle, isSeen, middleOf, NodeKind, Order, people, SIZE,
    step, TECHS, TICKS, workersOn,
} from '../../examples/_age-of-internet/sim'

export const interns = (g: Game) => g.units.filter(u => u.kind === 'intern')
const nearest = (g: Game, kind: NodeKind) => {
    const h = middleOf(g.buildings[0]), d = (n: {x: number, y: number}) => Math.hypot(n.x * 1000 - h.x, n.y * 1000 - h.y)
    return g.nodes.filter(n => n.kind === kind && isSeen(g, n)).sort((a, b) => d(a) - d(b)).find(n => workersOn(g, n.id) < 4)
}
export const place = (g: Game, kind: BuildingKind) => {
    const h = middleOf(g.buildings[0]), {w, h: d} = BUILDINGS[kind]
    let best = {x: 0, y: 0}, far = Infinity
    for (let y = 0; y < SIZE - d; y++) for (let x = 0; x < SIZE - w; x++) {
        const e = Math.hypot((x + w / 2) * 1000 - h.x, (y + d / 2) * 1000 - h.y)
        if (e < far && canPlace(g, kind, x, y)) {
            best = {x, y}
            far = e
        }
    }
    return best
}
/** A plain player: one order a second, no idle hands for long */
export function play(seed: number, minutes: number) {
    const g = createGame(seed), sums: number[] = []
    while (g.era === 1 && g.tick < minutes * 60 * TICKS) {
        const orders: Order[] = []
        if (g.tick % TICKS === 0) {
            const count = (k: BuildingKind) => g.buildings.filter(b => b.kind === k).length, hand = idle(g)[0] ?? interns(g).find(u => u.job?.type === 'gather')
            const want: BuildingKind | undefined = beds(g) - people(g) < 2 && !g.buildings.some(b => !b.done) ? 'desks' : interns(g).length > 6 && !count('depot') ? 'depot' : interns(g).length > 8 && count('list') < 4 ? 'list' : undefined
            if (want && hand && canPay(g, BUILDINGS[want].cost)) orders.push({type: 'build', ids: [hand.id], kind: want, ...place(g, want)})
            else {
                const on = (r: string) => interns(g).filter(u => u.job && u.loadOf === r).length
                for (const u of idle(g).slice(0, 1)) {
                    const list = g.buildings.find(b => b.kind === 'list' && b.done && !workersOn(g, b.id))
                    const t = (on('users') < 5 ? nearest(g, 'club') ?? list : on('silicon') < 4 ? nearest(g, 'chips') : on('cash') < 2 ? nearest(g, 'cash') : list ?? nearest(g, 'club')) ?? nearest(g, 'chips')
                    if (t) orders.push({type: 'work', ids: [u.id], target: t.id})
                }
            }
            const garage = g.buildings[0]
            if (eraKinds(g) >= ERA_NEEDS && canPay(g, TECHS.era.cost)) orders.push({type: 'train', at: garage.id, what: 'era'})
            else if (!garage.queue.length && interns(g).length < 13 && people(g) < beds(g)) orders.push({type: 'train', at: garage.id, what: 'intern'})
            sums.push(g.stock.users * 7 + g.stock.silicon * 3 + g.stock.cash + g.units.reduce((a, u) => a + u.x + u.y, 0))
        }
        step(g, orders)
    }
    return {g, sums}
}
