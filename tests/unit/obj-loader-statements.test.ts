/**
 * OBJLoader2 and MTLLoader2 against three.js's later loader changes (r152 to r187): l and p statements (#35006), vertex
 * colours to the working colour space (#29448), displacement maps in an MTL (#30508).
 */
import {describe, expect, it} from 'vitest'
import {BufferGeometry, Color, LineSegments, Loader, LoadingManager, MeshPhongMaterial, Points, SRGBColorSpace, Texture} from 'three'
import {OBJLoader2} from '../../src/assetmanager/import/OBJLoader2'
import {MTLLoader2} from '../../src/assetmanager/import/MTLLoader2'

const positions = (g: BufferGeometry) => Array.from(g.getAttribute('position').array as Float32Array)

describe('OBJLoader2 statements', () => {
    it('reads an l statement as a polyline: segments 1-2, 2-3', async() => {
        const group = await new OBJLoader2(new LoadingManager()).parse('v 0 0 0\nv 1 0 0\nv 1 1 0\nl 1 2 3\n')
        const line = group.children[0] as LineSegments
        expect(line).toBeInstanceOf(LineSegments)
        expect(positions(line.geometry)).toEqual([0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0])
    })

    it('splits l and p statements on any white space', async() => {
        // one object is one kind of geometry (the last statement's), so each statement in its own file
        const line = (await new OBJLoader2(new LoadingManager()).parse('v 0 0 0\nv 1 0 0\nv 1 1 0\nl 1  2\n')).children[0] as LineSegments
        const points = (await new OBJLoader2(new LoadingManager()).parse('v 0 0 0\nv 1 0 0\nv 1 1 0\np 1\t 3\n')).children[0] as Points
        expect(line).toBeInstanceOf(LineSegments)
        expect(positions(line.geometry)).toEqual([0, 0, 0, 1, 0, 0])
        expect(points).toBeInstanceOf(Points)
        expect(positions(points.geometry)).toEqual([0, 0, 0, 1, 1, 0])
    })

    it('reads vertex colours as sRGB, into the working colour space', async() => {
        const group = await new OBJLoader2(new LoadingManager()).parse('v 0 0 0 0.5 0.25 1\nv 1 0 0 0.5 0.25 1\nv 0 1 0 0.5 0.25 1\nf 1 2 3\n')
        const mesh = group.children[0] as any
        const colors = Array.from(mesh.geometry.getAttribute('color').array as Float32Array).slice(0, 3)
        const expected = new Color().setRGB(0.5, 0.25, 1, SRGBColorSpace)
        colors.forEach((v, i) => expect(v).toBeCloseTo([expected.r, expected.g, expected.b][i], 6))
    })
})

describe('MTLLoader2 displacement maps', () => {
    it('reads disp with -mm as the displacement map, its bias and scale', async() => {
        const texture = new Texture()
        // a loader for .png that answers at once (no image is fetched in Node)
        const load = (_url: string, onLoad: (t: Texture) => void) => { setTimeout(() => onLoad(texture)); return texture }
        const manager = new LoadingManager().addHandler(/\.png$/, {load} as unknown as Loader)
        const material = await new MTLLoader2(manager).parse('newmtl rock\ndisp -mm 0.1 2 height.png\n', '/').create('rock') as MeshPhongMaterial
        expect(material.displacementMap).toBe(texture)
        expect(material.displacementBias).toBe(0.1)
        expect(material.displacementScale).toBe(2)
    })
})
