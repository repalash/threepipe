import {affords, BUILDINGS, BuildingKind, canPay, canPlace, createGame, ERA_USERS, Game, idle, isSeen, jobless, middleOf, Order, people, room, SIZE, step, TECHS, TICKS, users, workersOn} from '../../examples/_age-of-internet/sim'

export const interns = (g: Game) => g.units.filter(u => u.kind === 'intern')
const far = (g: Game, n: {x: number, y: number}) => Math.hypot(n.x * 1000 - middleOf(g.buildings[0]).x, n.y * 1000 - middleOf(g.buildings[0]).y)
export const heap = (g: Game) => g.heaps.filter(n => isSeen(g, n) && workersOn(g, n.id) < 5).sort((a, b) => far(g, a) - far(g, b))[0]
export const known = (g: Game, kind: string) => g.places.filter(p => p.kind === kind && isSeen(g, p)).sort((a, b) => far(g, a) - far(g, b))[0]
export const place = (g: Game, kind: BuildingKind) => {
    const {w, h} = BUILDINGS[kind]
    let best = {x: 0, y: 0}, d = Infinity
    for (let y = 0; y < SIZE - h; y++) for (let x = 0; x < SIZE - w; x++) if (far(g, {x: x + w / 2, y: y + h / 2}) < d && canPlace(g, kind, x, y)) {
        best = {x, y}
        d = far(g, {x: x + w / 2, y: y + h / 2})
    }
    return best
}

/** The street beside the nearest block that nobody of yours has seen the middle of (mm) */
const dark = (g: Game, u: {x: number, y: number}) => {
    const all = Array.from({length: 16}, (_, i) => ({x: (i % 4 * 20 + 11) * 1000, y: ((i >> 2) * 20 + 1) * 1000})).filter(c => !g.seen[(c.y / 1000 + 8) * SIZE + c.x / 1000])
    return all.sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y))[0]
}

/** A plain player: one order a second. `log` gets what happened */
export function play(seed: number, minutes: number, log?: (text: string) => void) {
    const g = createGame(seed), sums: number[] = []
    while (g.era === 1 && g.tick < minutes * 60 * TICKS) {
        const orders: Order[] = []
        if (g.tick % TICKS === 0) {
            const garage = g.buildings[0], count = (k: BuildingKind) => g.buildings.filter(b => b.kind === k).length, couriers = g.units.filter(u => u.kind === 'courier')
            const on = (r: string) => interns(g).filter(u => (u.job?.type === 'gather' || u.job?.type === 'deliver') && u.loadOf === r).length
            const want: BuildingKind | undefined = room(g) - people(g) < 1 && !g.buildings.some(b => !b.done) ? 'office' : !count('work') && users(g) >= 4 ? 'work' : !count('store') && users(g) > 9 ? 'store' : undefined
            const hand = idle(g)[0] ?? interns(g).find(u => u.job?.type === 'gather')
            if (want && hand && canPay(g, BUILDINGS[want].cost)) orders.push({type: 'build', ids: [hand.id], kind: want, ...place(g, want)})
            else for (const u of idle(g).slice(0, 1)) {
                const t = on('pizza') < (g.stock.pizza < 25 ? 1 : 0) ? known(g, 'pizzeria') : heap(g)
                if (t) orders.push({type: 'work', ids: [u.id], target: t.id})
            }
            if (g.stock.pizza > 60) for (const u of interns(g)) if (u.loadOf === 'pizza' && u.job?.type === 'gather' && !u.load) orders.push({type: 'work', ids: [u.id], target: heap(g)?.id ?? 0})
            if (users(g) >= ERA_USERS && canPay(g, TECHS.era.cost)) orders.push({type: 'train', at: garage.id, what: 'era'})
            else if (!garage.queue.length && people(g) < room(g) && jobless(g).length) {
                const what = couriers.length < 2 && users(g) > 3 ? 'courier' : interns(g).length < 9 ? 'intern' : undefined
                if (what && canPay(g, what === 'courier' ? {pizza: 10, cash: 100} : {pizza: 10})) orders.push({type: 'train', at: garage.id, what})
            }
            for (const u of couriers) {
                const buyers = g.places.some(p => isSeen(g, p) && affords(p) > 0)
                // sells what there is; else sees more of the city
                if (g.computers && buyers && u.job?.type !== 'sell') orders.push({type: 'work', ids: [u.id], target: g.places.find(p => isSeen(g, p) && affords(p) > 0)!.id})
                else if ((!buyers || !g.computers || !heap(g)) && !u.computers && !u.cash && (!u.job || u.job.type === 'sell' && u.job.leg === 'fetch')) {
                    const to = dark(g, u)
                    if (to) orders.push({type: 'go', ids: [u.id], ...to})
                }
            }
            sums.push(g.stock.parts * 7 + g.stock.cash * 3 + g.stock.pizza + g.units.reduce((a, u) => a + u.x + u.y, 0) + g.citizens.reduce((a, c) => a + c.x, 0))
        }
        step(g, orders)
        if (log) for (const e of g.events) {
            const t = `${(g.tick / TICKS / 60).toFixed(1)}m `
            if (e.type === 'sold') log(t + `sold ${e.n} to ${e.place.name} for ${e.cash}`)
            else if (e.type === 'user' && e.place.kind === 'house') log(t + `${e.place.name} got a computer`)
            else if (e.type === 'finished') log(t + 'built ' + e.building.kind)
            else if (e.type === 'refused') log(t + 'no: ' + e.why)
            else if (e.type === 'hired') log(t + 'hired ' + e.unit.kind)
        }
    }
    return {g, sums}
}
