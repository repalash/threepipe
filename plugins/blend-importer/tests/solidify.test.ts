/**
 * The Solidify modifier (Simple mode), checked against Blender's MOD_solidify_extrude.cc: which shell takes which
 * offset, the rim only on open edges of the mesh (not at UV seams), rim winding and UVs, normals kept.
 */
import {describe, expect, it} from 'vitest'
import * as THREE from 'threepipe'
import {solidifyGeometry} from '../src/loader/solidify'
import {createCtx} from '../src/loader/ctx'

const ctx = createCtx(THREE)
const RIM = 1, FLIP = 1 << 5, NOSHELL = 1 << 6

// A unit quad at z = 0 facing +z, split along x = 0.5 into two quads; `seam` splits the middle vertices (a UV seam).
function plane(seam = false) {
    const p = [0, 0, 0, 0.5, 0, 0, 0.5, 1, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0]
    const uv = [0, 0, 0.5, 0, 0.5, 1, 0, 1, 1, 0, 1, 1]
    let index = [0, 1, 2, 0, 2, 3, 1, 4, 5, 1, 5, 2]
    if (seam) { // copies of 1 and 2 (6 and 7) for the right half, with other UVs
        p.push(0.5, 0, 0, 0.5, 1, 0)
        uv.push(0.6, 0, 0.6, 1)
        index = [0, 1, 2, 0, 2, 3, 6, 4, 5, 6, 5, 7]
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3))
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(p.length).map((_, i) => i % 3 === 2 ? 1 : 0), 3))
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2))
    g.setIndex(index)
    return g
}

function triangles(g: any, from = 0, to = g.index.count) {
    const out: {c: THREE.Vector3, n: THREE.Vector3, v: number[]}[] = []
    const p = (i: number) => new THREE.Vector3().fromBufferAttribute(g.attributes.position, i)
    for (let t = from; t < to; t += 3) {
        const v = [g.index.array[t], g.index.array[t + 1], g.index.array[t + 2]]
        const [a, b, c] = v.map(p)
        out.push({c: a.clone().add(b).add(c).divideScalar(3), n: b.clone().sub(a).cross(c.clone().sub(a)).normalize(), v})
    }
    return out
}

describe('Solidify', () => {
    it('moves the copy back by the thickness, the mesh stays (offset -1)', () => {
        const out = solidifyGeometry(plane(), {offset: 0.1, offset_fac: -1, flag: RIM}, ctx)
        const z = out.attributes.position.array
        expect(z[2]).toBeCloseTo(0) // shell A: the mesh
        expect(z[6 * 3 + 2]).toBeCloseTo(-0.1) // shell B: its copy
    })

    it('makes a closed solid facing out, rim included', () => {
        const out = solidifyGeometry(plane(), {offset: 0.1, offset_fac: -1, flag: RIM}, ctx)
        const center = new THREE.Vector3(0.5, 0.5, -0.05)
        const tris = triangles(out)
        expect(tris).toHaveLength(8 + 6 * 2) // two shells of 4 triangles, 6 open edges
        for (const t of tris) expect(t.n.dot(t.c.clone().sub(center))).toBeGreaterThan(0)
        // the rim's flat normals are the face normals
        const rim = triangles(out, 24)
        for (const t of rim) {
            const n = new THREE.Vector3().fromBufferAttribute(out.attributes.normal, t.v[0])
            expect(n.dot(t.n)).toBeCloseTo(1, 5)
        }
    })

    it('faces in with Flip Normals', () => {
        const out = solidifyGeometry(plane(), {offset: 0.1, offset_fac: -1, flag: RIM | FLIP}, ctx)
        expect(out.attributes.position.array[2]).toBeCloseTo(-0.1) // the mesh takes ofs_orig
        const center = new THREE.Vector3(0.5, 0.5, -0.05)
        for (const t of triangles(out)) expect(t.n.dot(t.c.clone().sub(center))).toBeLessThan(0)
    })

    it('puts no rim at a UV seam, and gives the rim the UVs of its edge', () => {
        const out = solidifyGeometry(plane(true), {offset: 0.1, offset_fac: -1, flag: RIM}, ctx)
        const n = 8
        expect((out.index.count - 2 * 12) / 6).toBe(6) // the seam edge isn't open
        const rim = triangles(out, 24)
        const uv = (v: number) => [out.attributes.uv.array[v * 2], out.attributes.uv.array[v * 2 + 1]]
        // every rim vertex has the UV of the shell vertex at its place
        for (const t of rim) for (const v of t.v) {
            const p = new THREE.Vector3().fromBufferAttribute(out.attributes.position, v)
            const src = [...Array(2 * n).keys()].filter(s => new THREE.Vector3().fromBufferAttribute(out.attributes.position, s).distanceTo(p) < 1e-6)
            expect(src.some(s => uv(s)[0] === uv(v)[0] && uv(s)[1] === uv(v)[1])).toBe(true)
        }
    })

    it('keeps the input normals, reversed on the copy', () => {
        const out = solidifyGeometry(plane(), {offset: 0.1, offset_fac: -1, flag: RIM}, ctx)
        expect(out.attributes.normal.array[2]).toBe(1)
        expect(out.attributes.normal.array[6 * 3 + 2]).toBe(-1)
    })

    it('makes only the rim with Only Rim', () => {
        const out = solidifyGeometry(plane(), {offset: 0.1, offset_fac: -1, flag: RIM | NOSHELL}, ctx)
        expect(out.index.count).toBe(6 * 6)
    })

    it('centres the solid on the mesh with offset 0', () => {
        const out = solidifyGeometry(plane(), {offset: 0.2, offset_fac: 0, flag: RIM}, ctx)
        const z = [out.attributes.position.array[2], out.attributes.position.array[6 * 3 + 2]].sort()
        expect(z[0]).toBeCloseTo(-0.1)
        expect(z[1]).toBeCloseTo(0.1)
    })
})
