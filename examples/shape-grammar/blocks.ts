import {BoxGeometry, BufferGeometry, Color, CylinderGeometry, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, LatheGeometry, Matrix4, mergeGeometries, Object3D, PhysicalMaterial, Quaternion, Vector2, Vector3} from 'threepipe'
import type {Scope, ShapeModel, Trace} from './engine.js'
import type {Pose} from './motion.js'

// What the rules make, as blocks. A derivation keeps, for each piece, the rule that placed it and the box that rule was
// given, back to the first box (Interpreter.traces): a tree of boxes. A step of a story shows some of them whole, or their
// pieces.

/** A box of a rule. One with a `leaf` is a piece: the index of its terminal in the model */
export interface Node {/** its rule, and those that handed it the whole box */ rules: string[], /** the same, each with the variant that was taken */ uses: {rule: string, branch: number}[], box: Pose, up: Node | null, parts: Node[], leaf?: number, mesh?: string, material?: string}
export interface Derivation {root: Node, leaves: Node[]}

/** Some boxes: of a rule, whole; or the pieces under it (all, without one), of some kinds, but for what is under others */
export interface Pick {rule?: string, whole?: boolean, mesh?: string[], not?: string[]}

const THIN = 0.02
function boxOf(s: Scope): Pose {
    const q = new Quaternion(...s.rotation as [number, number, number, number]), size = new Vector3(...s.size as [number, number, number])
    const p = size.clone().multiplyScalar(0.5).applyQuaternion(q).add(new Vector3(...s.position as [number, number, number]))
    return {p, q, s: size.max(new Vector3(THIN, THIN, THIN))}
}
const same = (a: Pose, b: Pose) => a.p.distanceToSquared(b.p) < 1e-6 && a.s.distanceToSquared(b.s) < 1e-6

/** The tree of a derivation. A rule that hands its whole box on to one other rule is no box of its own */
export function derivation(model: ShapeModel, traces: readonly Trace[]): Derivation {
    const nodes = new Map<Trace, Node>(), leaves: Node[] = []
    const node = (t: Trace): Node => {
        let n = nodes.get(t)
        if (!n) {
            const up = t.up ? node(t.up) : null
            nodes.set(t, n = {rules: [t.rule], uses: [{rule: t.rule, branch: t.branch ?? -1}], box: boxOf(t.scope), up, parts: []})
            up?.parts.push(n)
        }
        return n
    }
    model.terminals.forEach((t, i) => {
        const up = node(traces[i]), leaf: Node = {rules: [], uses: [], box: boxOf(t.scope), up, parts: [], leaf: i, mesh: t.mesh_id, material: t.material?.id}
        up.parts.push(leaf)
        leaves.push(leaf)
    })
    let root = leaves[0]
    while (root.up) root = root.up
    const tidy = (n: Node) => {
        n.parts = n.parts.map(c => { while (c.parts.length === 1 && same(c.box, c.parts[0].box)) { c.parts[0].up = n; c.parts[0].rules.push(...c.rules); c.parts[0].uses.push(...c.uses); c = c.parts[0] } return c })
        n.parts.forEach(tidy)
    }
    tidy(root)
    return {root, leaves}
}

/** whether a box is under a rule (or is that rule's own) */
export const under = (n: Node, rules: readonly string[]) => { for (let u: Node | null = n; u; u = u.up) if (u.rules.some(k => rules.includes(k))) return true; return false }

export function picked({root}: Derivation, picks: readonly Pick[]): Node[] {
    const out = new Set<Node>()
    for (const {rule, whole, mesh, not = []} of picks) {
        const walk = (n: Node, inside: boolean) => {
            if (n.rules.some(k => not.includes(k))) return
            const here = inside || !rule || n.rules.includes(rule)
            if (whole ? n.rules.includes(rule!) : here && n.leaf !== undefined && (!mesh || mesh.includes(n.mesh!))) { out.add(n); return }
            for (const c of n.parts) walk(c, here)
        }
        walk(root, false)
    }
    return [...out]
}

/** A tree, a bush and a jar as plain as the blocks (a few round crowns on a trunk), in the unit box */
export function softShapes(): Record<string, BufferGeometry> {
    const crown = (x: number, y: number, z: number, r: number, tall = 1) => new IcosahedronGeometry(r, 1).scale(1, tall, 1).translate(x, y, z)
    const trunk = new CylinderGeometry(0.025, 0.045, 0.5, 6).translate(0, -0.25, 0).toNonIndexed()
    const whole = (l: BufferGeometry[]) => {
        const g = mergeGeometries(l)
        // (no edge lines on them)
        g.attributes.uv.array.fill(0.5)
        g.computeVertexNormals()
        return g
    }
    return {
        Tree: whole([trunk, crown(0, 0.2, 0, 0.3), crown(-0.2, 0.02, 0.1, 0.22, 0.8), crown(0.2, 0.06, -0.08, 0.24, 0.8), crown(0.05, 0.02, 0.22, 0.2, 0.8)]),
        Shrub: whole([crown(0, -0.02, 0, 0.36, 1.3), crown(-0.24, -0.2, 0.1, 0.24), crown(0.22, -0.18, 0.12, 0.26), crown(0.04, -0.2, -0.22, 0.26)]),
        Jar: whole([crown(0, -0.08, 0, 0.42), new CylinderGeometry(0.26, 0.2, 0.22, 12).translate(0, 0.39, 0).toNonIndexed()]),
    }
}

/** What is round, by how its piece is made: a post, a nozzle, a nose, along any axis (fluted ones are carved out of a square block) */
export function roundShape({gen, axis, outline, flutes}: {gen?: string, axis?: string, outline?: string, flutes?: number}): BufferGeometry | undefined {
    const lines: Record<string, [number, number][]> = {nose: [[0.5, -0.5], [0.49, -0.35], [0.45, -0.14], [0.37, 0.08], [0.25, 0.29], [0.12, 0.44], [0, 0.5]], nozzle: [[0.5, -0.5], [0.41, -0.2], [0.32, 0.1], [0.25, 0.35], [0.23, 0.5], [0, 0.5]]}
    const g = gen === 'post' && !flutes ? new CylinderGeometry(0.5, 0.5, 1, 32) : gen === 'turned' && outline && lines[outline] ? new LatheGeometry(lines[outline].map(([x, y]) => new Vector2(x, y)), 32) : undefined
    if (!g) return
    g.attributes.uv.array.fill(0.5)
    return axis === 'x' ? g.rotateZ(-Math.PI / 2) : axis === 'z' ? g.rotateX(Math.PI / 2) : g
}

const matrix = new Matrix4(), size = new Vector3()

/** Draws blocks: any number of them, each where and in the colour it is said to be */
export class Blocks extends Object3D {
    private _mesh?: InstancedMesh
    /** the pieces that are no box (a gable, a round pool): each its own shape */
    private _shapes = new Map<Node, InstancedMesh>()
    private _material = new PhysicalMaterial({color: '#ffffff', roughness: 0.92, metalness: 0})
    private _k = 0

    constructor() {
        super()
        this.name = 'Blocks'
        // a fine line along each block's edges, as wide at any distance
        this._material.registerMaterialExtensions([{
            shaderExtender: shader => {
                // (the passes for depth and shadows have no colour to draw a line in)
                if (!shader.fragmentShader.includes('#include <color_fragment>') || !shader.vertexShader.includes('#include <begin_vertex>')) return
                shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFaceUv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFaceUv = uv;')
                shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFaceUv;')
                    .replace('#include <color_fragment>', '#include <color_fragment>\nvec2 edgeAt = min(vFaceUv, 1. - vFaceUv) / max(fwidth(vFaceUv), vec2(1e-5)); diffuseColor.rgb *= mix(.55, 1., smoothstep(.4, 1.6, min(edgeAt.x, edgeAt.y)));')
            },
            computeCacheKey: 'block-edges',
            isCompatible: () => true,
        }])
    }

    /** Room for `most` blocks; `shapes`: the shape of a piece that is no box, in the unit box */
    room(shapes: Map<Node, BufferGeometry>, most: number) {
        const make = (g: BufferGeometry, n: number) => {
            const o = new InstancedMesh(g, this._material, n)
            o.instanceColor = new InstancedBufferAttribute(new Float32Array(n * 3), 3)
            o.castShadow = o.receiveShadow = true
            o.frustumCulled = false
            this.add(o)
            return o
        }
        for (const [n, o] of this._shapes) if (!shapes.has(n)) { o.removeFromParent(); o.dispose(); this._shapes.delete(n) }
        for (const [n, g] of shapes) if (!this._shapes.has(n)) this._shapes.set(n, make(g, 1))
        if (!this._mesh || this._mesh.instanceMatrix.count < most) {
            this._mesh?.removeFromParent()
            this._mesh?.dispose()
            this._mesh = make(new BoxGeometry(), Math.ceil(most * 1.5) + 16)
        }
    }

    /** A frame of blocks: `begin`, a `put` for each, `end` */
    begin() {
        this._k = 0
        for (const o of this._shapes.values()) o.visible = false
    }
    put(n: Node | null, {p, q, s}: Pose, color: Color) {
        const mesh = this._mesh, shape = n && this._shapes.get(n)
        if (!mesh) return
        // (a saw's width apart, so that two blocks side by side read as two)
        size.copy(s).addScalar(-Math.min(0.028, Math.min(s.x, s.y, s.z) * 0.12))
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
    }
}
