/**
 * The other company. Somebody runs it like you run yours: with the same rules, the same orders, and only what they have found out about the field.
 * They get nothing for free. Nothing is remembered in here: what to do next follows from what is there, so that a saved game goes on the same way
 */
import {
    Act, amount, baseOf, can, canCode, canPlace, count, FLOWS, forSale, Game, hired, HOMES, hourOf, isFound, isOutdated, isSeen, Job, clock, DAY, agePrice, BETTER, betterNow, knowsHeap, knowsPeople, LEVELS, Make, MM, nextAge, NPCS, onPath, Order, PATHS, Point, postsLeft, priceOf, sides, step, TICKS,
} from './sim.js'

/** Points along all paths: whoever looks for something follows them */
const WAY: Point[] = PATHS.flatMap(line => line.slice(1).flatMap(([x, y], i) => {
    const [x0, y0] = line[i], n = Math.max(1, Math.ceil(Math.hypot(x - x0, y - y0) / (6 * MM)))
    return Array.from({length: n}, (_, k) => ({x: Math.round(x0 + (x - x0) * (k + 1) / n), y: Math.round(y0 + (y - y0) * (k + 1) / n)}))
}))
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
/** The nearest piece of a path that nobody of them has seen yet */
const unknown = (g: Game, from: Point) => WAY.filter(p => !isSeen(g, p)).sort((a, b) => far(a, from) - far(b, from))[0]
/** Beside a path, near the first home that they have found: people walk past there */
function siteFor(g: Game): Point | undefined {
    const home = HOMES.filter((h, i) => NPCS[i].building !== 'quarters' && isFound(g, h.house)).sort((a, b) => far(a.house, baseOf(g).mid) - far(b.house, baseOf(g).mid))[0]
    if (!home) return
    const spots = Array.from({length: 40 * 40}, (_, i) => ({x: home.house.x + (i % 40 - 20) * MM, y: home.house.y + (Math.floor(i / 40) - 20) * MM})).sort((a, b) => far(a, home.house) - far(b, home.house))
    return spots.find(p => isSeen(g, p) && onPath({x: p.x, y: p.y + 3500}) && !onPath(p) && canPlace(p.x, p.y, g.side)) ?? spots.find(p => isSeen(g, p) && canPlace(p.x, p.y, g.side))
}

/** What they want done now */
export function think(g: Game): Order[] {
    const {every, workers, spare, from} = LEVELS[g.level], u = g.you, hour = hourOf(g), crew = hired(g), cash = amount(u.has, 'money'), out: Order[] = []
    if (!every || g.over || (g.tick + g.side * 7) % (every * TICKS)) return out
    const knows = (id: Job) => amount(u.has, (FLOWS[id] as Make).teaches!) > 0, room = (place: 'disks' | 'rack') => count(g.places[place] ?? [])
    // one of them looks for what is out there, by day, once there is something to sell
    const next = unknown(g, baseOf(g).mid), scout = next && g.stand?.open && crew.length > 1 && hour > 8 && hour < 15 ? crew[crew.length - 1] : undefined
    if (scout && !scout.away && !scout.path.length && !scout.todo.length) {
        const to = unknown(g, scout) ?? next
        out.push({type: 'go', ...to, who: scout.id})
    }
    // the first fills the stand, and the others make what people want, or connect them
    crew.forEach((w, i) => {
        if (w === scout) return
        const job: Job = !i ? g.stand?.open && knows('stock') ? 'stock' : 'build' : g.age > 1 && knows('connect') && i % 2 ? 'connect' : g.age && knows('desktop') ? 'desktop' : i === 2 && knows('code') && room('disks') + room('rack') < 3 ? 'code' : 'build'
        if (w.task?.job !== job) out.push({type: 'task', who: w.id, job})
    })
    // who runs it does what nobody else can do: hires, goes to the next age, does everything for the first time, and sells
    if (u.todo.some(w => !w.routine)) return out
    const later = nextAge(g), day = clock(g) / DAY, wages = 2 * (FLOWS.shop as Act).gives.cash! * crew.length, enough = BETTER.filter(k => amount(u.has, k)).length >= 2 * (g.age + 1), better = g.earned > 100 && !(later && enough) ? betterNow(g).find(k => cash >= priceOf(k) * 1.4 + wages + spare) : undefined
    if (u.open.includes('canHire') && crew.length + count(g.places.posts) < Math.min(workers, 4 + 2 * g.age) && postsLeft(g) > 0 && cash >= 60 + spare + 3 * (FLOWS.shop as Act).gives.cash! * (crew.length + 1)) out.push({type: 'post'})
    // something better, as long as it does not cost too much of what there is
    else if (better && u.job !== 'improve') out.push({type: 'improve', what: better})
    else if (later && day >= from * (g.age + 1) && u.job !== 'advance' && (g.plan || cash >= agePrice(g) + spare) && can(g, {type: 'advance'})) out.push({type: 'advance'})
    else if (!knowsPeople(g) || !knowsHeap(g)) {
        const to = unknown(g, u)
        if (!u.path.length && to) out.push({type: 'go', ...to})
    } else if (!g.stand) {
        const at = siteFor(g)
        if (at) out.push({type: 'stand', ...at})
    } else if (!g.stand.open) out.push({type: 'stand'})
    else {
        const firsts = (['desktop', 'wire', 'connect'] as const).find(id => !knows(id) && can(g, {type: id})), empty = !g.places.stand.some(k => k && !isOutdated(g, k))
        if (firsts) out.push({type: firsts, once: true})
        else if (!knows('code') && g.earned > 60 && canCode(g)) out.push({type: 'code', once: true})
        else {
            const job = empty && can(g, {type: 'stock'}) ? 'stock' : forSale(g) && can(g, {type: 'tend'}) && hour >= 7.5 && hour < 21 ? 'tend' : undefined
            if (job && u.task?.job !== job && u.job !== job) out.push({type: job})
        }
    }
    return out
}
/** A tick with everybody in it: your orders, and what the others want */
export const play = (g: Game, orders: Order[] = []) => step(g, orders, ...sides(g).slice(1).map(think))
