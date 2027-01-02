/** The others round the one (examples/shape-grammar/many.ts), and what a click on a piece finds (pick.ts, blocks.ts). */
import {readFileSync} from 'node:fs'
import {expect, test} from 'vitest'
import {BoxGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Object3D, Quaternion, Vector3} from 'three'
import * as grammar from '../../../generators/src/lib/grammar/index.js'
import {derivation} from '../../../examples/shape-grammar/blocks.js'
import {above, FALL, others, pack, Trees} from '../../../examples/shape-grammar/many.js'
import {poseOf} from '../../../examples/shape-grammar/motion.js'
import {hit, lineage} from '../../../examples/shape-grammar/pick.js'

const text = (name: string) => readFileSync(new URL(`../../../generators/grammars/${name}.cga`, import.meta.url), 'utf8')
let seed = 4
const random = () => (seed = seed * 16807 % 2147483647) / 2147483647

test.each(['ruins', 'cottage', 'rocket'])('%s: two dozen others, each within the sliders, on its steps, apart from the rest, and it derives', name => {
    const g = grammar.parseGrammarText(text(name)), now = {...Object.fromEntries(g.attrs.map(a => [a.name, a.value])), width: g.lot![0], depth: g.lot![1]}, list = others(g.params as any, now, 24, random)
    expect(list).toHaveLength(24)
    for (const o of list) {
        for (const [k, v] of Object.entries(o.params)) {
            const {min, max, step = 0.05} = g.params[k]
            expect(v, k).toBeGreaterThanOrEqual(min!)
            expect(v, k).toBeLessThanOrEqual(max!)
            expect(Math.abs((v - min!) / step - Math.round((v - min!) / step)), `${k} ${v}`).toBeLessThan(1e-3)
        }
        for (const q of [...list.filter(p => p !== o), {at: new Vector3(), params: {width: g.params.width.max!, depth: g.params.depth.max!}}]) expect(Math.abs(o.at.x - q.at.x) >= (o.params.width + q.params.width) / 2 || Math.abs(o.at.z - q.at.z) >= (o.params.depth + q.params.depth) / 2).toBe(true)
        const i = grammar.grammarInterpreter(g)
        i.seed = o.seed
        for (const a of g.attrs) i.setAttr(a.name, o.params[a.name])
        expect(i.derive(grammar.scopeNew([0, 0, 0], [0, 0, 0, 1], [o.params.width, 0, o.params.depth]), g.root!).terminals.length).toBeGreaterThan(20)
    }
})

test('they come down braking, and stay', () => {
    const o = {seed: 0, params: {}, at: new Vector3(), size: new Vector3(), lands: 3}
    expect(above(o, 3 - FALL - 0.01)).toBe(null)
    let last = Infinity
    for (let t = 3 - FALL; t < 3; t += 0.05) { const y = above(o, t)!; expect(y).toBeLessThan(last); last = y }
    expect(above(o, 3)).toBe(0)
    expect(above(o, 9)).toBe(0)
})

test('packed, a thing is one mesh for each material, everything where it was; large models are drawn together', () => {
    const a = new MeshBasicMaterial(), b = new MeshBasicMaterial(), thing = new Object3D(), many = new InstancedMesh(new BoxGeometry(), a, 3), trees = new Trees()
    for (let i = 0; i < 3; i++) many.setMatrixAt(i, new Matrix4().makeTranslation(i * 2, 0, 0))
    thing.add(many, new Mesh(new BoxGeometry(2, 1, 1), a), new Mesh(new BoxGeometry(1, 1, 1).translate(0, 5, 0), b), new Mesh(new BoxGeometry(1, 1, 1, 40, 40, 40), b))
    thing.position.set(7, 0, 0)
    const out = pack(thing as any, trees)
    expect(out.children).toHaveLength(2)
    const box = (out.children[0] as Mesh).geometry
    box.computeBoundingBox()
    expect(box.boundingBox!.min.toArray()).toEqual([-1, -0.5, -0.5])
    expect(box.boundingBox!.max.toArray()).toEqual([4.5, 0.5, 0.5])
    expect(trees.object.children).toHaveLength(1)
    out.position.set(0, 3, 0)
    trees.place()
    const at = new Matrix4(), mesh = trees.object.children[0] as InstancedMesh
    mesh.getMatrixAt(0, at)
    expect(mesh.count).toBe(1)
    expect(new Vector3().setFromMatrixPosition(at).toArray()).toEqual([0, 3, 0])
})

test('a ray meets a turned box where it stands, and a piece knows its rules up to the first', () => {
    const o = poseOf(new Vector3(0, 0, -5), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 4), new Vector3(2, 2, 2))
    expect(hit(new Vector3(), new Vector3(0, 0, -1), o)).toBeCloseTo(5 - Math.SQRT2, 6)
    expect(hit(new Vector3(3, 0, 0), new Vector3(0, 0, -1), o)).toBe(Infinity)
    const g = grammar.parseGrammarText(text('rocket')), i = grammar.grammarInterpreter(g)
    i.traces = []
    const tree = derivation(i.derive(grammar.scopeNew([0, 0, 0], [0, 0, 0, 1], [g.lot![0], 0, g.lot![1]]), g.root!) as any, i.traces as any)
    for (const n of tree.leaves) {
        const way = lineage(n)
        expect(way.at(-1)!.rule).toBe('Start')
        for (const {rule, branch} of way) expect(grammar.explainRules(text('rocket'), [{rule, branch}])[0]?.says.length, rule).toBeGreaterThan(0)
    }
})
