import {BoxGeometry, BufferAttribute, BufferGeometry, Color, Mesh, Object3D, PhysicalMaterial, SphereGeometry, SpotLight2, ThreeViewer} from 'threepipe'
import type {Sim} from '../physics/sim.js'

/** A car's lamps in the chassis frame: headlamp lenses and tail lamps, [x, y, z] each. */
export interface Lamps {head: [number, number, number][], tail: [number, number, number][]}

const glowMat = (color: string, name: string) => {
    const m = new PhysicalMaterial({color: '#000000', roughness: 0.4, metalness: 0, emissive: color})
    m.name = name
    return m
}

/**
 * The jeep's lamps: two headlights (spot lights without shadows, aimed down the road ahead), glowing headlamp
 * lenses and tail lamps that brighten on the brake. The lenses' glow feeds the bloom. The lights stay in the scene
 * for every stage (a light added or removed recompiles every lit material), at the stage's strength (0 off).
 */
export class CarLights {
    private _root = new Object3D()
    private _spots: SpotLight2[] = []
    private _head: Mesh
    private _tail: Mesh
    strength = 0
    /** Whether the headlights cast light (two spot lights on every lit pixel): off in daylight, where nothing shows them. */
    get beams() { return this._spots[0]?.visible ?? false }
    set beams(on: boolean) { for (const s of this._spots) s.visible = on }

    constructor(readonly viewer: ThreeViewer, lamps: Lamps) {
        this._root.name = 'Car lights'
        this._head = new Mesh(new BufferGeometry(), glowMat('#fff1d6', 'Headlamp glow'))
        this._tail = new Mesh(new BufferGeometry(), glowMat('#ff2a14', 'Tail lamp glow'))
        for (const m of [this._head, this._tail]) {
            m.castShadow = false
            m.userData.__keepShadowDef = true
            m.receiveShadow = false
            this._root.add(m)
        }
        for (let i = 0; i < 2; i++) {
            const s = new SpotLight2(new Color('#ffe6bf'), 0, 34, 0.42, 0.65, 1.4)
            s.castShadow = false
            this._root.add(s, s.target)
            this._spots.push(s)
        }
        this.setLamps(lamps)
        viewer.scene.addObject(this._root as any)
    }

    /** The lamps of a car (chassis frame): the glowing lenses and where the two spots sit. */
    setLamps(l: Lamps) {
        const lens = new SphereGeometry(0.085, 14, 8), tl = new BoxGeometry(0.03, 0.1, 0.09)
        this._head.geometry.dispose()
        this._tail.geometry.dispose()
        this._head.geometry = merge(l.head.map(([x, y, z]) => lens.clone().translate(x + 0.02, y, z)))
        this._tail.geometry = merge(l.tail.map(([x, y, z]) => tl.clone().translate(x, y, z)))
        this._spots.forEach((s, i) => {
            const [x, y, z] = l.head[Math.min(i, l.head.length - 1)]
            s.position.set(x + 0.06, y, z)
            s.target.position.set(x + 7, y - 2, z * 2)
        })
    }

    /** The lamps follow the chassis; `brake` lights the tail lamps up; `dark` (0..1) adds strength in a tunnel. */
    update(sim: Sim, brake: boolean, dark = 0) {
        const v = sim.vehicle, p = sim.pose(v.chassis)
        this._root.position.set(p.x, p.y, 0)
        this._root.rotation.set(0, 0, p.angle)
        const on = v.crashed ? 0 : Math.min(1.5, this.strength + dark)
        for (const s of this._spots) s.intensity = 70 * on
        ;(this._head.material as PhysicalMaterial).emissiveIntensity = v.crashed ? 0 : 1.5 + 5 * on
        ;(this._tail.material as PhysicalMaterial).emissiveIntensity = v.crashed ? 0 : (brake ? 7 : 1.2 + 2 * on)
    }

    dispose() {
        this._root.removeFromParent()
    }
}

/** Merged non-indexed geometry of a few parts (position and normal). */
function merge(gs: BufferGeometry[]) {
    const parts = gs.map(g => g.index ? g.toNonIndexed() : g)
    const n = parts.reduce((a, g) => a + g.attributes.position.count, 0)
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3)
    let o = 0
    for (const g of parts) {
        pos.set(g.attributes.position.array as Float32Array, o * 3)
        nor.set(g.attributes.normal.array as Float32Array, o * 3)
        o += g.attributes.position.count
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(pos, 3))
    g.setAttribute('normal', new BufferAttribute(nor, 3))
    return g
}
