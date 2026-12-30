import {
    BoxGeometry, BufferGeometry, Color, InstancedBufferAttribute, InstancedMesh, Matrix4, Object3D, PhysicalMaterial, Quaternion, ThreeViewer, Vector3,
} from 'threepipe'
import type {Scope, ShapeModel, Trace} from './engine.js'

// How a grammar makes a thing, played as it happened. A derivation keeps, for each piece, the rule that placed it and
// the box that rule was given, back to the first box (Interpreter.traces). Here that is a tree of boxes, shown one
// level at a time: each box is cut into the boxes of the next level, until each is a piece.

/** A box: its centre, its turn and its size (metres) */
interface Box {p: Vector3, q: Quaternion, s: Vector3}

/** A box of a rule. One with a `leaf` is a piece: the index of its terminal in the model */
export interface Node {/** its rule, and those that handed it the whole box */ rules: string[], box: Box, up: Node | null, parts: Node[], leaf?: number, mesh?: string}

export interface Derivation {root: Node, leaves: Node[]}

const THIN = 0.02
function boxOf(s: Scope): Box {
    const q = new Quaternion(...s.rotation as [number, number, number, number]), size = new Vector3(...s.size as [number, number, number])
    const p = size.clone().multiplyScalar(0.5).applyQuaternion(q).add(new Vector3(...s.position as [number, number, number]))
    return {p, q, s: size.max(new Vector3(THIN, THIN, THIN))}
}
const same = (a: Box, b: Box) => a.p.distanceToSquared(b.p) < 1e-6 && a.s.distanceToSquared(b.s) < 1e-6

/** The tree of a derivation. A rule that hands its whole box on to one other rule is no step of its own */
export function derivation(model: ShapeModel, traces: readonly Trace[]): Derivation {
    const nodes = new Map<Trace, Node>(), leaves: Node[] = []
    const node = (t: Trace): Node => {
        let n = nodes.get(t)
        if (!n) {
            const up = t.up ? node(t.up) : null
            nodes.set(t, n = {rules: [t.rule], box: boxOf(t.scope), up, parts: []})
            up?.parts.push(n)
        }
        return n
    }
    model.terminals.forEach((t, i) => {
        const up = node(traces[i]), leaf: Node = {rules: [], box: boxOf(t.scope), up, parts: [], leaf: i, mesh: t.mesh_id}
        up.parts.push(leaf)
        leaves.push(leaf)
    })
    let root = leaves[0]
    while (root.up) root = root.up
    // (a node with one part in the same place is that part)
    const tidy = (n: Node) => {
        n.parts = n.parts.map(c => { while (c.parts.length === 1 && same(c.box, c.parts[0].box)) { c.parts[0].up = n; c.parts[0].rules.push(...c.rules); c = c.parts[0] } return c })
        n.parts.forEach(tidy)
    }
    tidy(root)
    return {root, leaves}
}

/** a box, and one that this step made */
const PLAIN = new Color('#fbf7ee'), NEW = new Color('#f29b5b')
const smooth = (x: number) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x) }

/** The boxes of a derivation at any moment between its first box (0) and its pieces (`levels`) */
export class Replay {
    readonly object = new Object3D()
    private _mesh?: InstancedMesh
    /** the pieces that are no box (a gable, a column): each its own shape */
    private _shapes = new Map<Node, InstancedMesh>()
    private _material = new PhysicalMaterial({color: '#ffffff', roughness: 0.85, metalness: 0})
    tree?: Derivation

    constructor(private readonly _viewer: ThreeViewer) {
        this.object.name = 'Boxes of the rules'
        // a fine line along each box's edges, as wide at any distance
        this._material.registerMaterialExtensions([{
            shaderExtender: shader => {
                // (the passes for depth and shadows have no colour to draw a line in)
                if (!shader.fragmentShader.includes('#include <color_fragment>') || !shader.vertexShader.includes('#include <begin_vertex>')) return
                shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFaceUv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFaceUv = uv;')
                shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFaceUv;')
                    .replace('#include <color_fragment>', '#include <color_fragment>\nvec2 edgeAt = min(vFaceUv, 1. - vFaceUv) / max(fwidth(vFaceUv), vec2(1e-5)); diffuseColor.rgb *= mix(.42, 1., smoothstep(.4, 1.5, min(edgeAt.x, edgeAt.y)));')
            },
            computeCacheKey: 'box-edges',
            isCompatible: () => true,
        }])
    }

    /** `shapes`: the shape of a piece that is no box, in the unit box */
    set(tree: Derivation, shapes: Map<Node, BufferGeometry>) {
        this.tree = tree
        for (const o of this._shapes.values()) { o.removeFromParent(); o.dispose() }
        this._shapes = new Map([...shapes].map(([n, g]) => {
            const o = new InstancedMesh(g, this._material, 1)
            o.instanceColor = new InstancedBufferAttribute(new Float32Array(3), 3)
            o.castShadow = o.receiveShadow = true
            o.frustumCulled = false
            this.object.add(o)
            return [n, o]
        }))
        const most = Math.max(1, tree.leaves.length)
        if (!this._mesh || this._mesh.instanceMatrix.count < most) {
            this._mesh?.removeFromParent()
            this._mesh?.dispose()
            const m = this._mesh = new InstancedMesh(new BoxGeometry(), this._material, Math.ceil(most * 1.5))
            m.instanceColor = new InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * 3), 3)
            m.castShadow = m.receiveShadow = true
            m.frustumCulled = false
            this.object.add(m)
        }
    }

    /** The boxes of a stage: of each branch, the one of a rule in `whole`, else its pieces; none of what is under a rule in `without` */
    stage(whole: readonly string[], without: readonly string[] = []): Node[] {
        const out: Node[] = [], walk = (n: Node) => {
            if (n.rules.some(q => without.includes(q))) return
            if (n.leaf !== undefined || n.rules.some(q => whole.includes(q))) out.push(n)
            else n.parts.forEach(walk)
        }
        if (this.tree) walk(this.tree.root)
        return out
    }

    /**
     * Draws the way from one stage to the next, `f` from 0 to 1: a box that is cut comes apart into its parts; one that
     * was not there rises. `gone` is how far each piece's box has given way to the piece itself (0 to 1)
     * @returns how many boxes there are
     */
    draw(from: readonly Node[], to: readonly Node[], f: number, gone?: (leaf: Node) => number): number {
        const mesh = this._mesh
        if (!mesh) return 0
        const before = new Set(from), grow = smooth(f / 0.85), gap = Math.sin(Math.PI * Math.min(1, f)) * 0.1
        const m = new Matrix4(), p = new Vector3(), s = new Vector3(), lo = new Vector3(), hi = new Vector3(), c = new Color()
        for (const o of this._shapes.values()) o.visible = false
        let k = 0
        for (const n of to) {
            const {box} = n, was = before.has(n)
            let cut: Node | null = null
            if (!was) for (let u = n.up; u && !cut; u = u.up) if (before.has(u)) cut = u
            p.copy(box.p); s.copy(box.s)
            if (!was && f < 1) {
                if (cut && box.q.angleTo(cut.box.q) < 1e-3) {
                    // it starts as what of it was in the box that is cut
                    const inv = box.q.clone().invert(), a = box.p.clone().applyQuaternion(inv), b = cut.box.p.clone().applyQuaternion(inv)
                    lo.copy(a).addScaledVector(box.s, -0.5).max(b.clone().addScaledVector(cut.box.s, -0.5))
                    hi.copy(a).addScaledVector(box.s, 0.5).min(b.clone().addScaledVector(cut.box.s, 0.5))
                    hi.max(lo.clone().addScalar(THIN))
                    p.copy(lo).add(hi).multiplyScalar(0.5).applyQuaternion(box.q).lerp(box.p, grow)
                    s.copy(hi).sub(lo).lerp(box.s, grow)
                    p.addScaledVector(p.clone().sub(cut.box.p), gap)
                } else {
                    s.y *= Math.max(0.01, grow)
                    p.y -= (box.s.y - s.y) / 2
                }
            }
            const g = n.leaf !== undefined && gone ? gone(n) : 0
            if (g >= 1) continue
            s.multiplyScalar(1 - g)
            // (a hair apart, so that two boxes side by side read as two)
            s.addScalar(-Math.min(0.03, Math.min(s.x, s.y, s.z) * 0.12))
            c.copy(PLAIN)
            if (!was) c.lerp(NEW, 1 - 0.55 * smooth((f - 0.6) / 0.4))
            m.compose(p, box.q, s)
            const shape = this._shapes.get(n)
            if (shape) { shape.visible = true; shape.setMatrixAt(0, m); shape.setColorAt(0, c); shape.instanceMatrix.needsUpdate = shape.instanceColor!.needsUpdate = true } else { mesh.setMatrixAt(k, m); mesh.setColorAt(k++, c) }
        }
        mesh.count = k
        mesh.instanceMatrix.needsUpdate = true
        mesh.instanceColor!.needsUpdate = true
        this._viewer.setDirty()
        return to.length
    }
}
