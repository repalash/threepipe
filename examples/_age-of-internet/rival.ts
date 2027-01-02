/**
 * The other company. Somebody runs it like you run yours: with the same rules, the same orders, and only what they have found out about the field.
 * They get nothing for free. Nothing is remembered in here: what to do next follows from what is there, so that a saved game goes on the same way
 */
import {
    amount, baseOf, canPlace, clock, costOf, count, inStock, isA, onStands, STUFF, DAY, FIELD, Game, Good, goodsOf, HOMES, hourOf, isFound, isSeen, knowsPeople, LEVELS, MEADOWS, MM, NPCS, onPath, Order, PATHS, Point, RoleId, sides, SIGHTS, step, TICKS, whyNot, within,
} from './sim.js'

/** Points along all paths: whoever looks for something follows them */
const WAY: Point[] = PATHS.flatMap(line => line.slice(1).flatMap(([x, y], i) => {
    const [x0, y0] = line[i], n = Math.max(1, Math.ceil(Math.hypot(x - x0, y - y0) / (6 * MM)))
    return Array.from({length: n}, (_, k) => ({x: Math.round(x0 + (x - x0) * (k + 1) / n), y: Math.round(y0 + (y - y0) * (k + 1) / n)}))
}))
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
/** The nearest piece of a path that nobody of them has seen yet, with what lies beside it */
const BESIDE = [[0, 0], [0, -7], [0, 7], [-7, 0], [7, 0]]
export const unknown = (g: Game, from: Point) => WAY.filter(p => BESIDE.some(([x, y]) => {
    const o = {x: p.x + x * MM, y: p.y + y * MM}
    return within(o, FIELD) && !isSeen(g, o)
})).sort((a, b) => far(a, from) - far(b, from))[0]
/** Beside a path, where many people live or go for a walk, not too far away, and far from their other stands */
export function siteFor(g: Game): Point | undefined {
    const {mid} = baseOf(g), REACH = 40 * MM, lives = HOMES.map(h => h.house), all = [...new Map(HOMES.flatMap((h, i) => NPCS[i].building !== 'quarters' && isFound(g, h.house) ? [[h.house.x + ' ' + h.house.y, h.house] as const] : [])).values()]
    const worth = (p: Point) => lives.filter(o => far(o, p) < REACH).length + 3 * SIGHTS.filter(o => far(o, p) < REACH).length - far(p, mid) / (8 * MM)
    const house = all.filter(p => g.stands.every(s => far(s, p) > 45 * MM)).sort((a, b) => worth(b) - worth(a))[0], home = house && {house}
    if (!home) return
    const spots = Array.from({length: 40 * 40}, (_, i) => ({x: home.house.x + (i % 40 - 20) * MM, y: home.house.y + (Math.floor(i / 40) - 20) * MM})).sort((a, b) => far(a, home.house) - far(b, home.house))
    return spots.find(p => isSeen(g, p) && onPath({x: p.x, y: p.y + 3500}) && !onPath(p) && canPlace(g, p.x, p.y))
}
/** Open ground for another office, the nearest to where they live: the middle of a plot with nothing on it */
const officeFor = (g: Game, what: 'office' | 'hall' = 'office'): Point | undefined => MEADOWS.filter(p => isSeen(g, p) && canPlace(g, p.x, p.y, what)).sort((a, b) => far(a, baseOf(g).mid) - far(b, baseOf(g).mid))[0]
/** They began with nobody, and have hardly anybody yet */
const isAlone = (g: Game) => g.stage === 'garage' && g.workers.length < 3
/** As long as nobody else does it, the boss does: fetches parts until there are some of each, makes computers of them, and sells these until none is left */
function bossDoes(g: Game): RoleId {
    const u = g.you, t = g.tables[u.table], does = (k: RoleId) => g.workers.some(w => w.role === k), isStuck = u.job === 'stuck', parts = Math.min(...STUFF.map(k => count(g.places[k])))
    const sells = !does('seller') && g.stands.length > 0 && inStock(g) + onStands(g) + (u.holds && isA(u.holds.what, 'computers') ? 1 : 0) > 0
    if (u.role === 'seller' && sells) return 'seller'
    // what is begun gets finished
    if (does('collector') || u.role === 'builder' && !isStuck && (parts || t.work || t.ready || Object.keys(t.lies).length)) return 'builder'
    return sells ? 'seller' : parts > 1 && u.role !== 'builder' || u.role === 'collector' && isStuck ? 'builder' : 'collector'
}
/** What so many workers are, one after the other: each stand has a seller, and there are more builders than collectors */
function crew(g: Game): RoleId[] {
    const sells = g.stands.map((): RoleId => 'seller'), lays = g.age > 1 ? ['layer', 'layer'] as RoleId[] : []
    // the first ones: somebody sells and somebody collects, while the boss builds
    if (isAlone(g)) return ['seller', 'collector']
    const first: RoleId[] = ['collector', 'builder', ...sells.slice(0, 1), ...lays.slice(0, 1), 'builder', ...sells.slice(1, 2), ...lays.slice(1), 'collector', ...sells.slice(2), 'builder']
    return [...first, ...g.workers.map((_, i): RoleId => i % 3 ? 'builder' : 'collector')]
}

/** What they want done now */
export function think(g: Game): Order[] {
    const {every, workers, stands, offices, spare, from} = LEVELS[g.level], u = g.you, hour = hourOf(g), out: Order[] = []
    if (!every || g.over || hour < 8 || hour >= 18) return out
    // who runs it looks for what is out there, until all of it is found
    if (!u.path.length && !((g.tick + g.side * 7) % Math.ceil(every * TICKS / 9))) {
        const to = isAlone(g) && knowsPeople(g) ? undefined : unknown(g, u)
        if (to) out.push({type: 'go', ...to})
        else {
            const role = isAlone(g) ? bossDoes(g) : u.role ?? 'builder'
            if (u.role !== role) out.push({type: 'role', role})
        }
    }
    if ((g.tick + g.side * 7) % (every * TICKS)) return out
    const roles = crew(g), isFull = !g.halls.some(h => h.racks.includes(undefined))
    // the first builders work for the server hall, as long as there is room in it
    let forHall = isFull ? 0 : Math.ceil(roles.slice(0, g.workers.length).filter(k => k === 'builder').length / 2)
    g.workers.forEach((w, i) => {
        const role = roles[i], at = role === 'builder' && forHall-- > 0 ? 0 : undefined
        if (w.role !== role || role === 'builder' && w.first !== at) out.push({type: 'role', who: w.id, role, at})
    })
    if (!knowsPeople(g)) return out
    // one thing at a time: a stand first, then people and better things in turn, and the next age as soon as it can be paid
    // they set something aside already
    if (g.saving) return out
    const cash = amount(u.has, 'money'), all = goodsOf(g), better = all.filter(k => !['worker', 'stand', 'office', 'hall', 'age'].includes(k)), can = (k: Good, more = spare, at?: number) => (at !== undefined || all.includes(k)) && !whyNot(g, k, at) && cash >= costOf(g, k, at) + more
    const early = clock(g) / DAY < from * (g.age + 1), site = g.stands.length < Math.min(stands, 1 + g.age) && can('stand', g.stands.length ? spare : 0) ? siteFor(g) : undefined
    // when there is no table left a bigger office, or another one. And bigger stands when there is nothing else to buy
    const full = !site && (g.stands.length > 1 || g.stands.length && !g.offices[0].level) && !all.includes('worker') && g.workers.length < workers
    const floor = full && g.offices.length < offices && can('office') ? officeFor(g) : undefined, grown = full && !floor ? g.offices.findIndex((_, k) => can('office', isAlone(g) ? 0 : spare, k)) : -1
    // the search machine is worth more than all else
    const hall = can('hall') ? officeFor(g, 'hall') : undefined
    if (hall) return [...out, {type: 'buy', what: 'hall', ...hall}]
    // so they save for it first
    if (all.includes('hall') && officeFor(g, 'hall')) return out
    if (g.halls.length && isFull && can('hall', spare, 0)) return [...out, {type: 'buy', what: 'hall', at: 0}]
    const what: Good | undefined = site ? 'stand' : floor || grown >= 0 ? 'office' : !g.stands.length ? undefined : g.workers.length < Math.min(workers, 5 + 2 * g.age + 4 * (g.offices.length - 1) + 3 * g.offices.reduce((n, o) => n + Math.max(0, o.level - 1), 0)) && can('worker', isAlone(g) ? 0 : spare) ? 'worker' : !early && can('age') ? 'age' : better.find(k => can(k, spare + (early || !all.includes('age') ? 0 : 60)))
    const stand = what || all.includes('age') ? -1 : g.stands.findIndex((_, k) => can('stand', spare + 60, k))
    if (stand >= 0) out.push({type: 'buy', what: 'stand', at: stand})
    else if (what) out.push({type: 'buy', what, ...site ?? floor ?? (grown >= 0 ? {at: grown} : {})})
    return out
}
/** A tick with everybody in it: your orders, and what the others want */
export const play = (g: Game, orders: Order[] = []) => step(g, orders, ...sides(g).slice(1).map(think))
