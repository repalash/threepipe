import {Vector3} from 'threepipe'
import type {House} from '../play/match.js'

// The towns of a land and their names. Each has one from the start, by its number, and the player can give it another; from
// far off it stands over the town, so that one finds it.

const NAMES = ['Millbrook', 'Larkfield', 'Honeybourne', 'Fairhaven', 'Oakham', 'Thornbury', 'Brightwater', 'Applewick', 'Merrow', 'Goldenford', 'Willowby', 'Sunmere', 'Hazelton', 'Kingsferry', 'Rosedale', 'Copperhill', 'Swanley', 'Barleycross', 'Foxholt', 'Marigold Green', 'Stonebridge', 'Elderbrook', 'Penny Cross', 'Windmere']
/** the longest that is kept */
export const LONGEST = 24
/** a name for a town, by a number; none that another has already */
export function nameFor(seed: number, taken: (string | undefined)[] = []): string {
    for (let k = 0; k < NAMES.length; k++) { const n = NAMES[(Math.abs(Math.round(seed)) + k) % NAMES.length]; if (!taken.includes(n)) return n }
    return NAMES[0]
}
/** the player's towns and what each is called (`land`: which land it is: the first town's name goes by it) */
export function townsOf(houses: Pick<House, 'type' | 'owner' | 'id' | 'name' | 'x' | 'z' | 'done'>[], land: number): {id: number, name: string, x: number, z: number}[] {
    const all = houses.filter(h => h.type === 'hall' && !h.owner), named = all.map(h => h.name)
    return all.map(h => ({id: h.id, name: h.name ?? nameFor(land, named), x: h.x, z: h.z}))
}

/** from so many metres on a town's name is seen over it; and how high */
const FROM = 95, UP = 21

export class TownNames {
    private _root = document.createElement('div')
    private _signs = new Map<number, HTMLElement>()
    private _at = new Vector3()
    constructor(over: HTMLElement) { this._root.className = 't-names'; over.append(this._root) }
    /** each frame; `towns`: none, or one alone, needs no sign */
    step(towns: ReturnType<typeof townsOf>, camera: {position: Vector3}, canvas: HTMLElement, height: (x: number, z: number) => number, far: number) {
        const on = towns.length > 1 && far > FROM
        this._root.hidden = !on
        if (!on) return
        const w = canvas.clientWidth, h = canvas.clientHeight, seen = new Set(towns.map(t => t.id))
        for (const [id, e] of this._signs) if (!seen.has(id)) { e.remove(); this._signs.delete(id) }
        for (const t of towns) {
            let e = this._signs.get(t.id)
            if (!e) { this._signs.set(t.id, e = document.createElement('span')); this._root.append(e) }
            if (e.textContent !== t.name) e.textContent = t.name
            const p = this._at.set(t.x, height(t.x, t.z) + UP, t.z).project(camera as never), out = p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1
            e.hidden = out
            if (!out) e.style.transform = `translate(${((p.x + 1) / 2 * w).toFixed(1)}px, ${((1 - p.y) / 2 * h).toFixed(1)}px) translate(-50%, -100%)`
        }
    }
}
