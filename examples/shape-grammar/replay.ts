import {
    BoxGeometry, BufferGeometry, Color, InstancedBufferAttribute, InstancedMesh, Matrix4, Object3D, PhysicalMaterial, Quaternion, ThreeViewer, Vector3,
} from 'threepipe'
import type * as Grammar from '../../generators/src/lib/grammar/index.js'

// How a grammar makes a thing, played as it happened. A derivation keeps, for each piece, the rule that placed it and
// the box that rule was given, back to the first box (Interpreter.traces). Here that is a tree of boxes, shown one
// level at a time: each box is cut into the boxes of the next level, until each is a piece.

type Trace = Grammar.Trace
type Scope = Grammar.Scope

/** A box: its centre, its turn and its size (metres) */
interface Box {p: Vector3, q: Quaternion, s: Vector3}

/** A box of a rule. One with a `leaf` is a piece: the index of its terminal in the model */
export interface Node {rule: string, branch: number, box: Box, up: Node | null, parts: Node[], level: number, leaf?: number, mesh?: string}

/** A step: the boxes of one level, cut at once. The page tells of one rule of them, the one that does most: `rule`, by the variants its boxes took */
export interface Step {rule: string, branches: number[], nodes: Set<Node>}

export interface Derivation {root: Node, leaves: Node[], levels: number, steps: Step[]}

const THIN = 0.02
function boxOf(s: Scope): Box {
    const q = new Quaternion(...s.rotation as [number, number, number, number]), size = new Vector3(...s.size as [number, number, number])
    const p = size.clone().multiplyScalar(0.5).applyQuaternion(q).add(new Vector3(...s.position as [number, number, number]))
    return {p, q, s: size.max(new Vector3(THIN, THIN, THIN))}
}
const same = (a: Box, b: Box) => a.p.distanceToSquared(b.p) < 1e-6 && a.s.distanceToSquared(b.s) < 1e-6

/** The tree of a derivation. A rule that hands its whole box on to one other rule is no step of its own */
export function derivation(model: Grammar.ShapeModel, traces: readonly Trace[]): Derivation {
    const nodes = new Map<Trace, Node>(), leaves: Node[] = []
    const node = (t: Trace): Node => {
        let n = nodes.get(t)
        if (!n) {
            const up = t.up ? node(t.up) : null
            nodes.set(t, n = {rule: t.rule, branch: t.branch ?? 0, box: boxOf(t.scope), up, parts: [], level: 0})
            up?.parts.push(n)
        }
        return n
    }
    model.terminals.forEach((t, i) => {
        const up = node(traces[i]), leaf: Node = {rule: up.rule, branch: up.branch, box: boxOf(t.scope), up, parts: [], level: 0, leaf: i, mesh: t.mesh_id}
        up.parts.push(leaf)
        leaves.push(leaf)
    })
    let root = leaves[0]
    while (root.up) root = root.up
    // (a node with one part in the same place is that part)
    const tidy = (n: Node) => {
        n.parts = n.parts.map(c => { while (c.parts.length === 1 && same(c.box, c.parts[0].box)) { c.parts[0].up = n; c = c.parts[0] } return c })
        n.parts.forEach(tidy)
    }
    tidy(root)
    let levels = 0
    const at: Node[][] = []
    const walk = (n: Node, level: number) => {
        n.level = level
        levels = Math.max(levels, level)
        if (n.parts.length) (at[level] ??= []).push(n)
        for (const c of n.parts) walk(c, level + 1)
    }
    walk(root, 0)
    const steps = at.map(nodes => {
        const by = new Map<string, Node[]>()
        for (const n of nodes) by.set(n.rule, [...by.get(n.rule) ?? [], n])
        // what does most: many new boxes, and large ones
        const does = (l: Node[]) => l.reduce((v, n) => v + (n.parts.length > 1 ? n.parts.length : 0.1) * Math.cbrt(n.box.s.x * n.box.s.y * n.box.s.z + 0.05), 0)
        const [rule, l] = [...by].reduce((a, b) => does(b[1]) > does(a[1]) ? b : a)
        return {rule, branches: [...new Set(l.map(n => n.branch))], nodes: new Set(l)}
    })
    return {root, leaves, levels, steps}
}

const PLAIN = new Color('#fbf7ee'), LIT = new Color('#f0a35c')
/** the pieces' colours while they are boxes: one each, none of them loud */
const COLOURS = ['#e9a13b', '#5f9ea0', '#d9705a', '#7fa65a', '#8d7cc3', '#e3c04f', '#4f8fc9', '#c9779c', '#a98a62', '#59a987', '#d98a4a', '#7d8fa3'].map(c => new Color(c))
export const colourOf = (meshes: readonly string[], mesh: string) => COLOURS[Math.max(0, meshes.indexOf(mesh)) % COLOURS.length]

const smooth = (x: number) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x) }

/** The boxes of a derivation at any moment between its first box (0) and its pieces (`levels`) */
export class Replay {
    readonly object = new Object3D()
    private _mesh?: InstancedMesh
    /** the pieces that are no box (a gable, a column): each its own shape */
    private _shapes = new Map<Node, InstancedMesh>()
    private _material = new PhysicalMaterial({color: '#ffffff', roughness: 0.85, metalness: 0})
    tree?: Derivation
    meshes: string[] = []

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
    set(tree: Derivation, meshes: string[], shapes: Map<Node, BufferGeometry>) {
        this.tree = tree
        this.meshes = meshes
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

    /**
     * Draws the moment `t`. `gone` is how far each piece's box has given way to the piece itself (0 to 1, by leaf)
     * @returns the boxes shown
     */
    at(t: number, gone?: (leaf: Node) => number, lit?: Set<Node>): number {
        const tree = this.tree, mesh = this._mesh
        if (!tree || !mesh) return 0
        const level = Math.min(tree.levels, Math.floor(t)), f = t - level
        // the cut: at once along the parent's own size; then the parts come apart a little, and close again
        const grow = smooth(f / 0.7), gap = Math.sin(Math.PI * Math.min(1, f)) * 0.16
        const m = new Matrix4(), p = new Vector3(), s = new Vector3(), lo = new Vector3(), hi = new Vector3(), c = new Color()
        let k = 0, seen = 0
        for (const o of this._shapes.values()) o.visible = false
        const put = (n: Node, from: Node | null) => {
            const {box} = n
            p.copy(box.p); s.copy(box.s)
            if (from && f < 1) {
                // it starts as what of it was in its parent's box already (a wall pulled up starts flat)
                const turned = box.q.angleTo(from.box.q) > 1e-3
                if (!turned) {
                    const inv = box.q.clone().invert(), a = box.p.clone().applyQuaternion(inv), b = from.box.p.clone().applyQuaternion(inv)
                    lo.copy(a).addScaledVector(box.s, -0.5).max(b.clone().addScaledVector(from.box.s, -0.5))
                    hi.copy(a).addScaledVector(box.s, 0.5).min(b.clone().addScaledVector(from.box.s, 0.5))
                    hi.max(lo.clone().addScalar(THIN))
                    p.copy(lo).add(hi).multiplyScalar(0.5).applyQuaternion(box.q).lerp(box.p, grow)
                    s.copy(hi).sub(lo).lerp(box.s, grow)
                } else s.multiplyScalar(Math.max(0.02, grow))
                p.addScaledVector(p.clone().sub(from.box.p), gap)
            }
            const g = n.leaf !== undefined && gone ? gone(n) : 0
            if (g >= 1) return
            if (g > 0) s.multiplyScalar(1 - g)
            // (a hair apart, so that two boxes side by side read as two)
            s.addScalar(-Math.min(0.012, Math.min(s.x, s.y, s.z) * 0.2))
            const own = n.leaf !== undefined ? colourOf(this.meshes, n.mesh!) : PLAIN
            c.copy(own)
            if (from && f < 1) c.lerpColors(PLAIN, own, grow)
            // the boxes the told rule cuts stand out, the others step back
            if (lit) { if (lit.has(n) || from && lit.has(from)) c.lerp(LIT, n.leaf !== undefined ? 0.25 * (1 - grow) : 0.55 * (1 - 0.35 * grow)); else c.lerp(PLAIN, 0.45) }
            seen++
            m.compose(p, box.q, s)
            const shape = this._shapes.get(n)
            if (shape) { shape.visible = true; shape.setMatrixAt(0, m); shape.setColorAt(0, c); shape.instanceMatrix.needsUpdate = shape.instanceColor!.needsUpdate = true } else { mesh.setMatrixAt(k, m); mesh.setColorAt(k++, c) }
        }
        const walk = (n: Node) => {
            if (n.level === level || !n.parts.length) { if (f > 0 && n.parts.length) for (const q of n.parts) put(q, n); else put(n, null) } else for (const q of n.parts) walk(q)
        }
        walk(tree.root)
        mesh.count = k
        mesh.instanceMatrix.needsUpdate = true
        mesh.instanceColor!.needsUpdate = true
        this._viewer.setDirty()
        return seen
    }
}
