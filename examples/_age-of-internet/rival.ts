/**
 * The other company. Somebody runs it like you run yours: with the same rules, the same orders, and only what they have found out about the field.
 * They get nothing for free. Nothing is remembered in here: what to do next follows from what is there, so that a saved game goes on the same way
 */
import {
    amount, baseOf, canPlace, clock, costOf, DAY, Game, Good, goodsOf, HOMES, hourOf, isFound, isSeen, knowsPeople, LEVELS, MEADOWS, MM, NPCS, onPath, Order, PATHS, Point, RoleId, sides, step, TICKS, whyNot,
} from './sim.js'

/** Points along all paths: whoever looks for something follows them */
const WAY: Point[] = PATHS.flatMap(line => line.slice(1).flatMap(([x, y], i) => {
    const [x0, y0] = line[i], n = Math.max(1, Math.ceil(Math.hypot(x - x0, y - y0) / (6 * MM)))
    return Array.from({length: n}, (_, k) => ({x: Math.round(x0 + (x - x0) * (k + 1) / n), y: Math.round(y0 + (y - y0) * (k + 1) / n)}))
}))
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
/** The nearest piece of a path that nobody of them has seen yet */
const unknown = (g: Game, from: Point) => WAY.filter(p => !isSeen(g, p)).sort((a, b) => far(a, from) - far(b, from))[0]
/** Beside a path, near a home that they have found and that is far from their other stands: people walk past there */
export function siteFor(g: Game): Point | undefined {
    const {mid} = baseOf(g), lonely = (p: Point) => g.stands.every(s => far(s, p) > 45 * MM)
    const home = HOMES.filter((h, i) => NPCS[i].building !== 'quarters' && isFound(g, h.house) && lonely(h.house)).sort((a, b) => far(a.house, mid) - far(b.house, mid))[0]
    if (!home) return
    const spots = Array.from({length: 40 * 40}, (_, i) => ({x: home.house.x + (i % 40 - 20) * MM, y: home.house.y + (Math.floor(i / 40) - 20) * MM})).sort((a, b) => far(a, home.house) - far(b, home.house))
    return spots.find(p => isSeen(g, p) && onPath({x: p.x, y: p.y + 3500}) && !onPath(p) && canPlace(g, p.x, p.y))
}
/** Open ground for another office, the nearest to where they live: the middle of a plot with nothing on it */
const officeFor = (g: Game): Point | undefined => MEADOWS.filter(p => isSeen(g, p) && canPlace(g, p.x, p.y, 'office')).sort((a, b) => far(a, baseOf(g).mid) - far(b, baseOf(g).mid))[0]
/** What so many workers are, one after the other: each stand has a seller, and there are more builders than collectors */
function crew(g: Game): RoleId[] {
    const sells = g.stands.map((): RoleId => 'seller'), lays = g.age > 1 ? ['layer', 'layer'] as RoleId[] : []
    return ['collector', 'builder', ...sells.slice(0, 1), ...lays.slice(0, 1), 'builder', ...sells.slice(1, 2), ...lays.slice(1), 'collector', ...sells.slice(2), 'builder', 'collector', 'builder', 'builder', 'collector', 'builder', 'builder']
}

/** What they want done now */
export function think(g: Game): Order[] {
    const {every, workers, stands, offices, spare, from} = LEVELS[g.level], u = g.you, hour = hourOf(g), out: Order[] = []
    if (!every || g.over || hour < 8 || hour >= 18 || (g.tick + g.side * 7) % (every * TICKS)) return out
    // who runs it looks for what is out there, until all of it is found
    if (!u.path.length) {
        const to = unknown(g, u)
        if (to) out.push({type: 'go', ...to})
        else if (!u.role) out.push({type: 'role', role: 'builder'})
    }
    const roles = crew(g)
    g.workers.forEach((w, i) => {
        if (w.role !== roles[i]) out.push({type: 'role', who: w.id, role: roles[i]})
    })
    if (!knowsPeople(g)) return out
    // one thing at a time: a stand first, then people and better things in turn, and the next age as soon as it can be paid
    const cash = amount(u.has, 'money'), all = goodsOf(g), better = all.filter(k => !['worker', 'stand', 'office', 'age'].includes(k)), can = (k: Good, more = spare) => all.includes(k) && !whyNot(g, k) && cash >= costOf(g, k) + more
    const early = clock(g) / DAY < from * (g.age + 1), site = g.stands.length < Math.min(stands, 1 + g.age) && can('stand', g.stands.length ? spare : 0) ? siteFor(g) : undefined
    // another office when there is no table left
    const floor = !site && g.stands.length > 1 && g.offices.length < offices && !all.includes('worker') && g.workers.length < workers && can('office') ? officeFor(g) : undefined
    const what: Good | undefined = site ? 'stand' : floor ? 'office' : !g.stands.length ? undefined : g.workers.length < Math.min(workers, 5 + 2 * g.age + 4 * (g.offices.length - 1)) && can('worker') ? 'worker' : !early && can('age') ? 'age' : better.find(k => can(k, spare + (early || !all.includes('age') ? 0 : 60)))
    if (what) out.push({type: 'buy', what, ...site ?? floor})
    return out
}
/** A tick with everybody in it: your orders, and what the others want */
export const play = (g: Game, orders: Order[] = []) => step(g, orders, ...sides(g).slice(1).map(think))
