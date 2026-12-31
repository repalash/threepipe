import {beforeAll, expect, it} from 'vitest'
import {BufferAttribute, PlaneGeometry} from 'three'

let tp: typeof import('threepipe')
beforeAll(async() => { tp = await import('threepipe') })

it('geometryState changes with each attribute, the index and the morph targets', () => {
    const g = new PlaneGeometry(1, 1), n = g.attributes.position.count
    g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(4 * n), 4))
    g.morphAttributes.position = [new BufferAttribute(new Float32Array(3 * n), 3)]
    let last = tp.geometryState(g as any)
    const changed = () => {
        const now = tp.geometryState(g as any), other = now.length !== last.length || now.some((v, i) => v !== last[i])
        last = now
        return other
    }
    expect(changed()).toBe(false)
    for (const a of [...Object.values(g.attributes), g.index!, g.morphAttributes.position[0]] as BufferAttribute[]) {
        a.needsUpdate = true
        expect(changed()).toBe(true)
        expect(changed()).toBe(false)
    }
    g.setAttribute('uv1', g.attributes.uv)
    expect(changed()).toBe(true)
})
