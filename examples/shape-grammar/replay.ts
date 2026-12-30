import {
    BoxGeometry, BufferGeometry, Color, InstancedBufferAttribute, InstancedMesh, Matrix4, Object3D, PhysicalMaterial, Quaternion, ThreeViewer, Vector3,
} from 'threepipe'
import type {Scope, ShapeModel, Trace} from './engine.js'
import {type Pose} from './motion.js'

// How a grammar makes a thing, played as it happened. A derivation keeps, for each piece, the rule that placed it and
// the box that rule was given, back to the first box (Interpreter.traces). Here that is a tree of boxes, shown one
// level at a time: each box is cut into the boxes of the next level, until each is a piece.

/** A box of a rule. One with a `leaf` is a piece: the index of its terminal in the model */
export interface Node {/** its rule, and those that handed it the whole box */ rules: string[], box: Pose, up: Node | null, parts: Node[], leaf?: number, mesh?: string}

export interface Derivation {root: Node, leaves: Node[]}

const THIN = 0.02
export function boxOf(s: Scope): Pose {
    const q = new Quaternion(...s.rotation as [number, number, number, number]), size = new Vector3(...s.size as [number, number, number])
    const p = size.clone().multiplyScalar(0.5).applyQuaternion(q).add(new Vector3(...s.position as [number, number, number]))
    return {p, q, s: size.max(new Vector3(THIN, THIN, THIN))}
}
const same = (a: Pose, b: Pose) => a.p.distanceToSquared(b.p) < 1e-6 && a.s.distanceToSquared(b.s) < 1e-6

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

/** Draws boxes: any number of them, each where and in the colour it is said to be */
const matrix = new Matrix4(), size = new Vector3()

export class Replay {
    readonly object = new Object3D()
    private _mesh?: InstancedMesh
    /** the pieces that are no box (a gable, a column): each its own shape */
    private _shapes = new Map<Node, InstancedMesh>()
    private _material = new PhysicalMaterial({color: '#ffffff', roughness: 0.85, metalness: 0})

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

    /** Room for `most` boxes; `shapes`: the shape of a piece that is no box, in the unit box */
    set(shapes: Map<Node, BufferGeometry>, most: number) {
        for (const o of this._shapes.values()) { o.removeFromParent(); o.dispose() }
        this._shapes = new Map([...shapes].map(([n, g]) => {
            const o = new InstancedMesh(g, this._material, 1)
            o.instanceColor = new InstancedBufferAttribute(new Float32Array(3), 3)
            o.castShadow = o.receiveShadow = true
            o.frustumCulled = false
            this.object.add(o)
            return [n, o]
        }))
        if (!this._mesh || this._mesh.instanceMatrix.count < most) {
            this._mesh?.removeFromParent()
            this._mesh?.dispose()
            const m = this._mesh = new InstancedMesh(new BoxGeometry(), this._material, Math.ceil(most * 1.5) + 8)
            m.instanceColor = new InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * 3), 3)
            m.castShadow = m.receiveShadow = true
            m.frustumCulled = false
            this.object.add(m)
        }
    }

    /** The boxes of a stage: of each branch, the one of a rule in `whole`, else its pieces; none of what is under a rule in `without` */
    stage(tree: Derivation, whole: readonly string[], without: readonly string[] = []): Node[] {
        const out: Node[] = [], walk = (n: Node) => {
            if (n.rules.some(q => without.includes(q))) return
            if (n.leaf !== undefined || n.rules.some(q => whole.includes(q))) out.push(n)
            else n.parts.forEach(walk)
        }
        walk(tree.root)
        return out
    }

    private _k = 0
    /** A frame of boxes: `begin`, a `put` for each, `end` */
    begin() {
        this._k = 0
        for (const o of this._shapes.values()) o.visible = false
    }
    put(n: Node, {p, q, s}: Pose, color: Color) {
        const mesh = this._mesh, shape = this._shapes.get(n)
        if (!mesh) return
        // (a hair apart, so that two boxes side by side read as two)
        size.copy(s).addScalar(-Math.min(0.03, Math.min(s.x, s.y, s.z) * 0.12))
        matrix.compose(p, q, size)
        if (shape) { shape.visible = true; shape.setMatrixAt(0, matrix); shape.setColorAt(0, color); shape.instanceMatrix.needsUpdate = shape.instanceColor!.needsUpdate = true; return }
        if (this._k >= mesh.instanceMatrix.count) return
        mesh.setMatrixAt(this._k, matrix)
        mesh.setColorAt(this._k++, color)
    }
    end() {
        if (!this._mesh) return
        this._mesh.count = this._k
        this._mesh.instanceMatrix.needsUpdate = true
        this._mesh.instanceColor!.needsUpdate = true
        this._viewer.setDirty()
    }
}
