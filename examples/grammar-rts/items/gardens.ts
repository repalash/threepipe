import type {Object3D} from 'threepipe'
import type {House, Person} from '../play/match.js'
import {isBridge, THINGS, type Things} from '../things/things.js'
import {SIZES} from './between.js'
import {Hens, type Yard} from './hens.js'
import {GARDENING} from '../sim/world.js'
import {isHome, NOT} from './own-home.js'
import type {Piece} from './plot.js'

// The gardens of a game's homes (between.ts says what stands in one): what steps aside there for something else, the hens in their yards, and
// what somebody who has nothing to do does there. Nothing of it is kept: it follows from the homes and from what stands about them.

/** how a home stands on the land */
export interface Stood {x: number, z: number, rot: number}
/** what is asked of the land */
export interface Ground {height(x: number, z: number): number, water(x: number, z: number): number | null, paved(x: number, z: number, r: number): boolean, /** how many stones of roads lie */ stones(): number}
/** what one does by it, as with the tool of that work (field/people.ts) */
const DOES: Record<string, string> = {'Bed': 'hoe', 'Kitchen bed': 'hoe', 'rows': 'hoe', 'pumpkins': 'hoe', 'heap': 'hoe', 'chop': 'chop', 'beans': 'pick', 'canes': 'pick', 'line': 'pick', 'fruit': 'pick', 'Apple tree': 'pick', 'border': 'pick'}
/** a place of the plot, on the land */
export const onLand = (h: Stood, x: number, z: number): [x: number, z: number] => { const a = -h.rot * Math.PI / 2, c = Math.cos(a), n = Math.sin(a); return [h.x + c * x + n * z, h.z - n * x + c * z] }
const between = (p: Piece) => p.name in SIZES && p.name !== 'hedge'

export class Gardens {
    readonly hens = new Hens()
    private _sign = ''
    private _looks = new Map<number, {of: Record<string, number>, aside: string, looks: Record<string, number>}>()
    private _spots: [x: number, z: number, r: number, does: string][] = []
    private _asked = -1e9
    constructor(private _things: Things, private _land: Ground, private _plan: (h: House) => Piece[]) {}
    get root(): Object3D { return this.hens.root }

    /** What of a plot has no room there: something that was put down stands in its place, or, before the fence, a road, water, a slope, another lot */
    aside(pieces: readonly Piece[], h: Stood, lots: readonly {x: number, z: number, wide: number, deep: number}[]): string[] {
        const out: string[] = [], put = this._things.all.filter(o => o.id !== this._things.air && !isBridge(o.item) && Math.hypot(o.x - h.x, o.z - h.z) < 60), fence = pieces.filter(p => p.name === 'Fence'), front = fence.length ? Math.min(...fence.map(p => p.z)) : -1e9, level = this._land.height(h.x, h.z), odd = h.rot % 2 === 1
        for (const p of pieces) {
            if (!between(p) || p.y) continue
            const [x, z] = onLand(h, p.x, p.z), w = (odd ? p.deep : p.wide) / 2, d = (odd ? p.wide : p.deep) / 2
            const hit = put.some(o => { const r = (THINGS[o.item]?.wide ?? 1) * 0.72; return Math.abs(o.x - x) < w + r && Math.abs(o.z - z) < d + r })
            if (hit || p.z < front - 0.2 && (this._land.water(x, z) !== null || Math.abs(this._land.height(x, z) - level) > 0.4 || this._land.paved(x, z, 0.3) || lots.some(l => Math.abs(l.x - x) < l.wide / 2 + w - 0.3 && Math.abs(l.z - z) < l.deep / 2 + d - 0.3))) out.push(p.id!)
        }
        return out
    }
    /** how a home looks now: its own numbers, and what steps aside */
    looks(h: House): Record<string, number> | null { const l = this._looks.get(h.id); return l && l.of === h.looks ? l.looks : h.looks }
    /** Some times a second: whether any home looks other than it did */
    look(homes: readonly House[], now: number): boolean {
        if (now - this._asked < 250) return false
        this._asked = now
        const sign = `${homes.map(h => [h.id, h.x, h.z, h.rot, h.looks ? Object.values(h.looks).join(' ') : '']).join()}|${this._things.all.map(o => o.id === this._things.air ? '' : [o.item, o.x.toFixed(1), o.z.toFixed(1)]).join()}|${this._land.stones()}`
        if (sign === this._sign) return false
        this._sign = sign
        let other = false
        const was = this._looks
        this._looks = new Map()
        for (const h of homes) if (isHome(h.looks) && h.looks) {
            const aside = this.aside(this._plan(h), h, homes.filter(o => o !== h && Math.hypot(o.x - h.x, o.z - h.z) < 60)), key = aside.join(), old = was.get(h.id)
            if (old?.of === h.looks && old.aside === key) { this._looks.set(h.id, old); continue }
            if ((old?.aside ?? '') !== key) other = true
            this._looks.set(h.id, {of: h.looks, aside: key, looks: aside.length ? {...h.looks, ...Object.fromEntries(aside.map(k => [NOT + k, 1]))} : h.looks})
        }
        return other
    }
    /** the plots as they are now: where hens are, and where there is something to do */
    set(plots: readonly {id: string, at: Stood, pieces: readonly Piece[]}[]) {
        const yards: Yard[] = []
        this._spots = []
        for (const {id, at, pieces} of plots) {
            const turn = -at.rot * Math.PI / 2
            for (const p of pieces) { const does = DOES[p.name]; if (does) { const [x, z] = onLand(at, p.x, p.z); this._spots.push([x, z, Math.max(p.wide, p.deep) / 2 + 0.9, does]) } }
            const coop = pieces.find(p => p.name === 'coop'), fence = pieces.filter(p => p.name === 'Fence' || p.name === 'hedge')
            if (!coop) continue
            // (they keep inside the fence, or, without one, near their house)
            const x1 = fence.length ? Math.max(...fence.map(p => p.x)) : coop.x + 5, x0 = fence.length ? -x1 : coop.x - 5, z1 = fence.length ? Math.max(...fence.map(p => p.z)) : coop.z + 4, z0 = fence.length ? Math.min(...fence.map(p => p.z)) : coop.z - 6, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, [x, z] = onLand(at, mx, mz)
            yards.push({id, x, z, turn, wide: (x1 - x0) / 2 - 0.35, deep: (z1 - z0) / 2 - 0.35, home: [coop.x - mx, coop.z - 0.75 - mz], many: 3 + (coop.look ?? 0), full: pieces.filter(p => !['Fence', 'hedge', 'Path', 'nest', 'arch', 'line', 'wild', 'Bush', 'Tree', 'Apple tree', 'fruit'].includes(p.name)).map(p => { const less = p.name === 'House' ? 0.5 : 0; return [p.x - mx, p.z - mz, p.wide / 2 - less, p.name === 'coop' ? p.deep / 2 - 0.5 : p.deep / 2 - less] as const})})
        }
        // (and about a hen house somebody put down by itself)
        for (const o of this._things.all) if (o.item === 'hen-house' && o.id !== this._things.air) yards.push({id: 's' + o.id, x: o.x, z: o.z, turn: o.turn, wide: 3.4, deep: 3.4, full: [[0, -0.35, 0.75, 0.6]], home: [0, 0.75], many: 3 + o.seed % 4})
        this.hens.set(yards)
    }
    /** What one does who was put into a garden: what is by them there. It is only to be seen */
    busy(p: Person): {work: string, angle: number} | null {
        if (p.why !== GARDENING || p.doing !== 'stand' || p.kind !== 'villager') return null
        let best: {work: string, angle: number} | null = null, near = Infinity
        for (const [x, z, r, work] of this._spots) { const d = Math.hypot(p.x - x, p.z - z); if (d < r && d < near) { near = d; best = {work, angle: Math.atan2(x - p.x, z - p.z)} } }
        return best
    }
}
