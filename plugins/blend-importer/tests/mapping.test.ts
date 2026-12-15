/**
 * The Mapping node as a UV transform, as Blender computes it (node_shader_mapping.cc): Point R(S v) + L,
 * Texture R⁻¹(v - L) / S, Vector R(S v).
 */
import {describe, expect, it} from 'vitest'
import * as THREE from 'threepipe'
import {mappingUvTransform, setUvTransform} from '../src/loader/material'

const POINT = 0, TEXTURE = 1, VECTOR = 2, NORMAL = 3
const apply = (m: number[], [u, v]: number[]) => [m[0] * u + m[1] * v + m[2], m[3] * u + m[4] * v + m[5]]
const q = Math.PI / 2

// three's UV transform of a texture, on (u, v)
function threeUv(tex: THREE.Texture, [u, v]: number[]) {
    if (tex.matrixAutoUpdate) tex.updateMatrix()
    const p = new THREE.Vector3(u, v, 1).applyMatrix3(tex.matrix)
    return [p.x, p.y]
}

describe('Mapping node', () => {
    it('rotates as Blender: a quarter turn takes (u, v) to (-v, u)', () => {
        const r = apply(mappingUvTransform(POINT, [0, 0, 0], [0, 0, q], [1, 1, 1])!, [1, 0])
        expect(r[0]).toBeCloseTo(0)
        expect(r[1]).toBeCloseTo(1)
    })

    it('scales before rotating (Point)', () => {
        // (1, 0) scaled by (2, 1) -> (2, 0), turned -> (0, 2), moved by (0.5, 0)
        const r = apply(mappingUvTransform(POINT, [0.5, 0, 0], [0, 0, q], [2, 1, 1])!, [1, 0])
        expect(r[0]).toBeCloseTo(0.5)
        expect(r[1]).toBeCloseTo(2)
    })

    it('inverts Point with Texture', () => {
        const loc = [0.3, -0.2, 0], rot = [0, 0, 0.7], scl = [2, 3, 1]
        const p = mappingUvTransform(POINT, loc, rot, scl)!, t = mappingUvTransform(TEXTURE, loc, rot, scl)!
        const r = apply(t, apply(p, [0.25, 0.75]))
        expect(r[0]).toBeCloseTo(0.25)
        expect(r[1]).toBeCloseTo(0.75)
    })

    it('ignores Location with Vector, and has no UV transform for Normal', () => {
        expect(mappingUvTransform(VECTOR, [1, 1, 0], [0, 0, 0], [1, 1, 1])).toEqual([1, 0, 0, 0, 1, 0])
        expect(mappingUvTransform(NORMAL, [0, 0, 0], [0, 0, 0], [1, 1, 1])).toBeNull()
    })

    for (const [name, rot, scl] of [
        ['a uniform scale and a turn', [0, 0, 0.7], [2, 2, 1]],
        ['a non-uniform scale', [0, 0, 0], [2, 3, 1]],
        ['a non-uniform scale and a quarter turn', [0, 0, q], [2, 3, 1]],
        ['a non-uniform scale and a turn (the texture matrix)', [0, 0, 0.7], [2, 3, 1]],
        ['a zero X scale and a quarter turn (zero first row)', [0, 0, q], [2, 0, 1]],
        ['a zero X scale', [0, 0, 0], [0, 3, 1]],
        ['a zero Y scale and a turn', [0, 0, 0.7], [2, 0, 1]],
    ] as [string, number[], number[]][]) {
        it(`gives three's texture the same transform: ${name}`, () => {
            const m = mappingUvTransform(POINT, [0.1, 0.2, 0], rot, scl)!
            const tex = new THREE.Texture()
            setUvTransform(tex, m)
            for (const uv of [[0, 0], [1, 0], [0, 1], [0.3, 0.8]]) {
                const a = threeUv(tex, uv), b = apply(m, uv)
                expect(a[0]).toBeCloseTo(b[0], 5)
                expect(a[1]).toBeCloseTo(b[1], 5)
            }
        })
    }
})
