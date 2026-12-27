import {Object3D, type ThreeViewer} from 'threepipe'
import {wholeFence} from '../board/garden.js'
import {both, box, circle, type Outline} from '../field/border.js'
import type {Field} from '../field/field.js'
import {People, Townsfolk} from '../field/people.js'
import {OF_GAME, PLACES, THERE} from './places.js'
import {hold, preview, stones} from './preview.js'
import type {Item, Table} from './table.js'

// The game so far: the field, and on it all that has left scratch, each at its place. Nothing here says what is in: the
// stages do (Palash moves them), and `sync` puts in and takes out by them. The places are the approved cottage scene's
// (looklab/scene.ts: its x + 1, its z - 3), the cottage on the flat of the land.

/** where a thing stands no grass grows through it */
const CLEAR: Record<string, (x: number, z: number) => [Outline, number]> = {
    'cottage': (x, z) => [box(x, z - 0.2, 7.9, 6.2), 5.2], 'garden-path': (x, z) => [box(x, z, 1.2, 4.7), 2.6], 'paved-lane': (x, z) => [box(x, z, 44, 2.3), 22.2], 'cabbage-bed': (x, z) => [box(x, z, 3.05, 1.95), 2],
    'water-barrel': (x, z) => [both(circle(x, z - 0.4, 0.36), circle(x, z + 0.4, 0.36)), 1], 'wood-pile': (x, z) => [box(x, z, 1.4, 1.45), 1.2], 'flower-pot': (x, z) => [circle(x, z, 0.28), 0.5],
}
/** what is longer in the game than in its own picture */
const WHOLE: Record<string, () => Promise<Object3D> | Object3D> = {'garden-fence': wholeFence, 'garden-path': () => stones(10, 1.12), 'paved-lane': () => stones(5, 44)}

export class Game {
    readonly root = new Object3D()
    private _things = new Map<string, Object3D>()
    private _turn = 0
    private _folk?: Townsfolk
    private _last = 0

    constructor(private _viewer: ThreeViewer, private _field: Field, private _table: Table, private _stage: (i: Item) => string) {
        this.root.name = 'Game'
        _viewer.scene.addObject(this.root as any, {addToRoot: true})
    }

    /** out of scratch */
    has(id: string) { return this._stage(this._table.get(id)) !== 'scratch' }

    /** what stands in the world now, out of scratch, and how many of each */
    get standing(): [id: string, count: number][] { return Object.entries(PLACES).filter(([id]) => !OF_GAME.includes(id) && this.has(id)).map(([id, at]) => [id, at.length]) }

    /** where in the game an item is seen: itself or, a part, in what is made of it; null: nowhere yet */
    seenIn(id: string): string | null {
        if (!this.has(id)) return null
        if (THERE.has(id) || PLACES[id]) return id
        for (const u of this._table.usedIn(id)) { const s = this.seenIn(u.id); if (s) return s }
        return null
    }

    /** where one of them is now (they walk about) */
    where(id: string): [number, number] | null { return id === 'villager' ? this._folk?.villagerAt ?? null : id === 'scout' ? this._folk?.scoutAt ?? null : null }

    /** the people a moment further; whether there are any */
    move(now: number): boolean {
        const dt = (now - this._last) / 1000
        this._last = now
        if (!this._folk || !this.root.visible) return false
        const any = this._folk.any
        this._folk.update(dt)
        return any
    }

    /** The field and its things by the stages, as they are now; `all` false: the field by itself, whatever its parts' stages; `world`: without what is the game's own */
    async sync(all: boolean, world = false) {
        const me = ++this._turn, f = this._field, inside = Object.keys(PLACES).filter(id => all && !(world && OF_GAME.includes(id)) && !['pond', 'villager', 'scout'].includes(id) && this.has(id))
        f.grass.root.visible = !all || this.has('grass-blades')
        f.grains.root.visible = !all || this.has('sand-grains')
        f.compose({sand: !all || this.has('sand-soil'), pond: all && this.has('pond')})
        for (const [id, o] of this._things) o.visible = inside.includes(id)
        f.clear(inside.flatMap(id => CLEAR[id] ? PLACES[id].map(([x, z]) => { const [of, reach] = CLEAR[id](x, z); return {of, about: [x, z, reach] as [number, number, number]} }) : []))
        const villagers = all && !world && this.has('villager'), scouts = all && !world && this.has('scout')
        if ((villagers || scouts) && !this._folk) {
            const p = new People(this._viewer)
            this._folk = new Townsfolk(p, this._table, (x, z) => f.land.height(x, z))
            this.root.add(p.root)
        }
        this._folk?.set(villagers, scouts)
        for (const id of inside) {
            if (!this._things.has(id)) {
                const one = await (WHOLE[id]?.() ?? preview(this._table.get(id)).then(p => p.object))
                if (this._things.has(id) || !one) continue
                const o = new Object3D()
                o.name = id
                PLACES[id].forEach(([, , turn], k) => { const c = k ? one.clone() : one; c.rotation.y = turn ?? 0; o.add(c) })
                o.traverse(c => { if ((c as any).isMesh) c.castShadow = c.receiveShadow = true })
                o.visible = me === this._turn
                this._things.set(id, o)
                this.root.add(o)
            }
            if (me !== this._turn) return
            // (on the ground as it is now)
            this._things.get(id)!.children.forEach((c, k) => { const [x, z] = PLACES[id][k]; c.position.set(x, f.land.height(x, z), z); hold(c) })
        }
        this.root.updateMatrixWorld(true)
    }
}
