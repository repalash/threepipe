import {type Material, Mesh, Object3D, type PhysicalMaterial} from 'threepipe'
import {type HandLike, Held} from '../motion/hand.js'
import type {Kind} from '../play/match.js'

// What hangs from the pointer in the sandbox before it is put down: somebody, who kicks their legs; a tree, a bush, a stone. Let
// go, it falls, gives a little where it lands, and stands: from then on it is drawn with all others. (A building: buildings.ts.)

/** somebody in the air: `id` 0 is not in the game yet */
export interface Air {id: number, kind: Kind, owner: number, angle: number, root: Object3D, /** its feet are not on the ground yet */ up: boolean, can: boolean}
/** what can hang; a plant with what it is made of, and which part of the land it is (none: not there yet) */
export type Hung = {kind: Kind, owner: number, id?: number} | {parts: {geometry: any, material: Material}[], size: number, part?: number}
const PERSON: HandLike = {lift: 1.15, pull: 120, calm: 12, swing: 0.085, most: 0.5, top: 1.6}, PLANT: HandLike = {lift: 1.5, pull: 90, calm: 14, swing: 0.045, most: 0.3}

interface One {what: Hung, held: Held, angle: number, can: boolean, key: string}
export class Hanging {
    readonly root = new Object3D()
    private _hand: One | null = null
    private _falls: (One & {done(): void})[] = []

    constructor(private _ground: (x: number, z: number) => number, private _red: Material) { this.root.name = 'Hanging' }

    private _one(what: Hung, key: string): One {
        const held = new Held(this._ground, 'kind' in what ? PERSON : PLANT)
        if ('parts' in what) for (const p of what.parts) {
            const m = new Mesh(p.geometry, p.material as PhysicalMaterial)
            m.castShadow = m.receiveShadow = true
            m.userData.__keepShadowDef = true
            m.userData.userSelectable = false
            m.userData.own = m.material
            m.scale.setScalar(what.size)
            held.root.add(m)
        }
        this.root.add(held.root)
        return {what, held, angle: 0, can: true, key}
    }
    /** which parts of the land are in the air (they are not drawn at their place) */
    get parts(): Set<number> { return new Set([this._hand, ...this._falls].flatMap(o => o && 'parts' in o.what && o.what.part !== undefined ? [o.what.part] : [])) }
    get people(): Air[] {
        return [this._hand, ...this._falls].flatMap(o => { if (!o || !('kind' in o.what)) return []; const {kind, owner, id = 0} = o.what; return [{id, kind, owner, angle: o.angle, root: o.held.root, up: o.held.state !== 'stands', can: o.can}] })
    }
    /** this hangs there now (null: nothing does); `key`: another thing than before has another */
    hold(what: Hung | null, key = '', x = 0, z = 0, angle = 0, can = true) {
        if (!what) { this._hand?.held.root.removeFromParent(); this._hand = null; return }
        if (this._hand?.key !== key) { this._hand?.held.root.removeFromParent(); this._hand = this._one(what, key); this._hand.held.take(x, z) } else this._hand.held.to(x, z)
        this._turned(this._hand, angle, can)
    }
    private _turned(o: One, angle: number, can: boolean) {
        o.angle = angle
        o.can = can
        if ('parts' in o.what) for (const m of o.held.root.children as Mesh[]) { m.rotation.y = angle; (m as any).material = can ? m.userData.own : this._red }
    }
    /** what hangs is let go of there; it is this one of the game now; `done` when it stands */
    letGo(x: number, z: number, is: {id?: number, part?: number}, done: () => void) {
        const o = this._hand
        if (!o) { done(); return }
        this._hand = null
        Object.assign(o.what, is)
        o.held.down(x, z, () => this.landed(o.what, x, z))
        this._falls.push({...o, done})
    }
    /** one falls by itself, from so high */
    fall(what: Hung, x: number, z: number, angle: number, up: number, done: () => void) {
        const o = this._one(what, '')
        this._turned(o, angle, true)
        o.held.take(x, z, up)
        o.held.down(x, z, () => this.landed(what, x, z))
        this._falls.push({...o, done})
    }
    private _left: Object3D[] = []
    /** the wood draws those that have landed */
    swept() { for (const o of this._left) o.removeFromParent(); this._left = [] }
    landed: (what: Hung, x: number, z: number) => void = () => { /* the page's */ }
    /** where the hand is that holds something (null: it holds nothing) */
    get at(): readonly [x: number, z: number] | null { return this._hand?.held.at ?? null }
    get any() { return !!this._hand || !!this._falls.length }
    /** a moment on; whether anything moves */
    step(dt: number): boolean {
        let moves = !!this._hand && this._hand.held.step(dt)
        for (const o of [...this._falls]) {
            moves = true
            // (a plant is seen here until the wood draws it: else there is nothing for a moment)
            if (!o.held.step(dt)) { this._falls = this._falls.filter(q => q !== o); /* (things are drawn by themselves at once: things/things.ts) */ if ('kind' in o.what || (o.what.part ?? 0) < -1) o.held.root.removeFromParent(); else this._left.push(o.held.root); o.done() }
        }
        return moves
    }
}
