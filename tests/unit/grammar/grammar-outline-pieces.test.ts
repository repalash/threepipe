/** Generated pieces on a plot that is no rectangle: what stands on a triangle stays a triangle. */
import {beforeAll, expect, test} from 'vitest'
import {grammarModule} from '../../../generators/src/model-grammar.js'

let tp: typeof import('threepipe')
beforeAll(async() => { tp = await import('threepipe') }, 60_000)

/** the area of a built thing seen from above: of its triangles that face up */
async function area(registry: object, footprint: string): Promise<number> {
    const mod = grammarModule('// @lot 10 x 10\nLot --> Extrude(3) I("Mass")', registry, {name: 'mass'})
    const {object} = await mod.generate({params: {width: 10, depth: 10, footprint}, seed: 0, provided: {threepipe: tp}} as any) as {object: import('threepipe').Object3D}
    let sum = 0
    object.updateMatrixWorld(true)
    object.traverse((o: any) => {
        if (!o.isMesh) return
        const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, p = g.attributes.position, m = new tp.Matrix4(), v = [0, 1, 2].map(() => new tp.Vector3())
        for (let i = 0; i < (o.isInstancedMesh ? o.count : 1); i++) {
            if (o.isInstancedMesh) o.getMatrixAt(i, m); else m.identity()
            m.premultiply(o.matrixWorld)
            for (let t = 0; t < p.count; t += 3) {
                v.forEach((q, k) => q.fromBufferAttribute(p, t + k).applyMatrix4(m))
                sum += Math.max(0, v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).y) / 2
            }
        }
    })
    return sum
}

test('a bevelled mass on a triangle covers the triangle, not the box round it', async() => {
    const triangle = '[[0,0],[10,0],[0,10]]', plain = await area({}, triangle)
    expect(plain).toBeCloseTo(50, 3)
    expect(await area({pieces: {Mass: {gen: 'bevel'}}}, triangle)).toBeCloseTo(plain, 3)
    // (on a rectangle it is the generated piece)
    expect(await area({pieces: {Mass: {gen: 'bevel', radius: 0.2}}}, '')).toBeGreaterThan(95)
})
