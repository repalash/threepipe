/** The rival. It sees the fight and answers with the same orders a player sends: no other way in, so it can't cheat. */
import {Crowd, CROWD_RADIUS, Draft, DRAFT, Fight, Kind, KINDS, Order, otherSide, Side, Unit} from './sim.js'

export type Level = 'easy' | 'normal' | 'hard'
/** Ticks between two looks at the map */
const LOOK: Record<Level, number> = {easy: 40, normal: 18, hard: 3}
/** The kind that beats each kind */
export const COUNTER: Record<Kind, Kind> = {sales: 'open', ads: 'sales', open: 'ads'}

/** A small seeded random (mulberry32): the rival's choices can be played again too */
export function random(seed: number): () => number {
    let a = seed >>> 0
    return () => {
        a = a + 0x6D2B79F5 >>> 0
        let t = Math.imul(a ^ a >>> 15, 1 | a)
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
        return ((t ^ t >>> 14) >>> 0) / 4294967296
    }
}

const DRAFTS: Draft[] = [
    {sales: 4, ads: 4, open: 4}, {sales: 6, ads: 4, open: 2}, {sales: 2, ads: 6, open: 4}, {sales: 3, ads: 3, open: 6},
    {sales: 7, ads: 0, open: 5}, {sales: 0, ads: 7, open: 5}, {sales: 5, ads: 6, open: 1},
]

/** Its army for a round. On hard it remembers what the other side brought last time and leans against it */
export function draft(level: Level, rand: () => number, lastSeen?: Draft): Draft {
    if (level === 'easy' || !lastSeen || rand() < (level === 'hard' ? 0.35 : 0.65)) return {...DRAFTS[Math.floor(rand() * DRAFTS.length)]}
    const most = KINDS.reduce((a, b) => lastSeen[b] > lastSeen[a] ? b : a)
    const main = COUNTER[most], d: Draft = {sales: 2, ads: 2, open: 2}
    d[main] += DRAFT - 6
    return d
}

const dist = (a: {x: number, y: number}, b: {x: number, y: number}) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2)
const middle = (us: Unit[]) => ({x: Math.round(us.reduce((s, u) => s + u.x, 0) / us.length), y: Math.round(us.reduce((s, u) => s + u.y, 0) / us.length)})
const nearest = <T extends {x: number, y: number}>(to: {x: number, y: number}, us: T[]) => us.reduce<T | undefined>((a, b) => !a || dist(b, to) < dist(a, to) ? b : a, undefined)

export class Rival {
    /** The crowd its army is on the way to */
    private _goal?: Crowd

    constructor(readonly side: Side, readonly level: Level, private _rand: () => number) {}

    think(f: Fight): Order[] {
        if ((f.tick + 5) % LOOK[this.level] || f.winner !== -1) return []
        const side = this.side, mine = f.units.filter(u => u.side === side), theirs = f.units.filter(u => u.side !== side)
        if (!mine.length || !theirs.length) return []
        const orders: Order[] = [], of = (us: Unit[], kind: Kind) => us.filter(u => u.kind === kind)
        const go = (us: Unit[], to: {x: number, y: number}, fight = true) => {
            // only those that are not already on it: an order again and again would keep them from fighting
            const ids = us.filter(u => dist({x: u.toX, y: u.toY}, to) > 3500 || u.order === 'idle' && dist(u, to) > 4500 || !fight && u.order !== 'move').map(u => u.id)
            if (ids.length) orders.push({type: 'go', side, ids, x: Math.round(to.x), y: Math.round(to.y), fight})
        }

        // the next hire: against what the other side has most of
        const count = (us: Unit[], k: Kind) => of(us, k).length
        const most = KINDS.reduce((a, b) => count(theirs, b) > count(theirs, a) ? b : a)
        const want = this.level === 'easy' ? KINDS[Math.floor(this._rand() * 3)] : COUNTER[most]
        if (f.hire[side].kind !== want && (this.level !== 'easy' || this._rand() < 0.1)) orders.push({type: 'hire', side, kind: want})

        const open = of(mine, 'open'), ads = of(mine, 'ads'), sales = of(mine, 'sales')
        const enemyAds = of(theirs, 'ads'), enemyOpen = of(theirs, 'open')
        const centre = middle(mine)

        // easy: each kind goes its own way, to a crowd of its choice, and hits what it meets
        if (this.level === 'easy') {
            for (const [i, us] of [open, ads, sales].entries()) {
                if (us.length && (us.every(u => u.order === 'idle') || this._rand() < 0.08)) go(us, f.crowds[(i + Math.floor(this._rand() * 3)) % 3])
            }
            return orders
        }

        // one crowd for the whole army: near, not ours, not too many of them there
        const worth = f.crowds.map(c => {
            const at = (us: Unit[]) => us.filter(u => dist(u, c) < CROWD_RADIUS * 2).length
            return (c.owner === side ? 2 : c.owner === otherSide(side) ? 8 : 7) - dist(centre, c) / 3000 - Math.max(0, at(theirs) - mine.length) * 0.5 +
                (c.owner === side && at(theirs) ? 6 : 0) + (c === this._goal ? 1.5 : 0)
        })
        const goal = this._goal = f.crowds[worth.indexOf(Math.max(...worth))]
        const home = side ? 1 : -1
        const contact = mine.some(u => theirs.some(t => dist(u, t) < 10500))

        const hands = this.level === 'hard' && contact ? this._hands(sales, theirs) : undefined
        if (hands) {
            orders.push(...hands)
            const busy = new Set(hands.flatMap(o => 'ids' in o ? o.ids : []))
            sales.splice(0, sales.length, ...sales.filter(u => !busy.has(u.id) && !this._running.has(u.id)))
            if ((f.tick + 5) % LOOK.normal) return orders
        }
        if (open.length) go(open, goal)
        if (ads.length) {
            go(ads, {x: goal.x + home * 3000, y: goal.y})
        }
        if (sales.length) {
            // the ad crew with the fewest open sourcers around it, once the armies meet; before that, behind the others
            const guards = (t: Unit) => enemyOpen.filter(u => dist(u, t) < 3200).length
            const prey = enemyAds.length ? enemyAds.reduce((a, b) => guards(b) * 2500 + dist(middle(sales), b) < guards(a) * 2500 + dist(middle(sales), a) ? b : a) : undefined
            const free = f.crowds.filter(c => c.owner !== side && theirs.filter(u => dist(u, c) < 7000).length * 2 < sales.length)
            if (prey && contact) {
                const ids = sales.filter(u => u.order !== 'attack').map(u => u.id)
                if (ids.length) orders.push({type: 'attack', side, ids, target: prey.id})
            } else if (!enemyAds.length && this.level === 'hard' && free.length) go(sales, nearest(middle(sales), free)!)
            else go(sales, {x: goal.x + home * (contact ? 0 : 4500), y: goal.y})
        }
        return orders
    }

    /** Sales reps on their way out of a brawl */
    private _running = new Set<number>()

    /** What quick hands do: sales reps ride out after a hit and come back at a run, so that every hit is a charge */
    private _hands(sales: Unit[], theirs: Unit[]): Order[] {
        const orders: Order[] = [], side = this.side
        for (const u of sales) {
            const t = nearest(u, theirs)
            if (!t) continue
            const running = this._running.has(u.id), d = Math.max(1, dist(u, t))
            if (!running && u.run === 0 && u.wait > 9 && d < 2600) {
                this._running.add(u.id)
                orders.push({type: 'go', side, ids: [u.id], x: Math.round(u.x + (u.x - t.x) / d * 6200), y: Math.round(u.y + (u.y - t.y) / d * 6200)})
            } else if (running && u.order !== 'move') {
                this._running.delete(u.id)
                orders.push({type: 'attack', side, ids: [u.id], target: (nearest(u, theirs.filter(e => e.kind === 'ads')) ?? t).id})
            }
        }
        return orders
    }
}
