import {describe, expect, it} from 'vitest'
import {PerspectiveCamera, Vector3} from 'three'
import {createEyeGeometry, createEyeTissueGeometry, EYE, eyeCorner, eyeDistance, eyeLids} from '../../plugins/human/src'
import {lensPoint, PortraitCameraPlugin, shiftLens} from '../../plugins/webgi-plugins/src'

describe('eye shape', () => {
    it('has the tip of the cornea in front and the sclera behind', () => {
        expect(eyeDistance(new Vector3(0, 0, EYE.tip) as any)).toBeCloseTo(0, 2)
        expect(eyeDistance(new Vector3(0, 0, -EYE.radius) as any)).toBeCloseTo(0, 5)
        expect(eyeDistance(new Vector3(0, 0, 5) as any)).toBeLessThan(0)
        expect(eyeDistance(new Vector3(0, 0, 14) as any)).toBeGreaterThan(0)
    })

    it('makes a mesh on the surface, scaled to the radius, that faces out', () => {
        const g = createEyeGeometry(0.0116, 48), p = g.getAttribute('position'), n = g.getAttribute('normal'), i = g.getIndex()!
        const v = new Vector3(), a = new Vector3(), b = new Vector3(), c = new Vector3(), k = EYE.radius / 0.0116
        let front = 0
        for (let j = 0; j < p.count; j++) {
            v.set(p.getX(j), p.getY(j), p.getZ(j)).multiplyScalar(k)
            expect(Math.abs(eyeDistance(v as any))).toBeLessThan(0.01)
            front = Math.max(front, v.z)
            expect(v.x * n.getX(j) + v.y * n.getY(j) + v.z * n.getZ(j)).toBeGreaterThan(0)
        }
        expect(front).toBeCloseTo(EYE.tip, 1)
        for (let j = 0; j < i.count; j += 3) {
            [a, b, c].forEach((q, m) => q.set(p.getX(i.getX(j + m)), p.getY(i.getX(j + m)), p.getZ(i.getX(j + m))).multiplyScalar(k))
            const area = b.clone().sub(a).cross(c.clone().sub(a))
            if (area.length() > 1e-6) expect(area.dot(a.clone().add(b).add(c))).toBeGreaterThan(0)
        }
    })
})

describe('tissue beside the eye', () => {
    it('lies behind the ball in the middle and reaches past it at the sides, with the bump at the nose', () => {
        for (const nose of [1, -1] as const) {
            const g = createEyeTissueGeometry(11.6, nose), p = g.getAttribute('position'), n = g.getAttribute('normal')
            const out = {[1]: 0, [-1]: 0} as Record<number, number>
            let wide = 0
            for (let i = 0; i < p.count; i++) {
                const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
                if (Math.abs(x) < 9) expect(Math.hypot(x, y, z)).toBeLessThan(11.6) // the radius of the ball
                wide = Math.max(wide, Math.abs(x))
                if (Math.abs(x) > 12.5 && Math.abs(x) < 13.5) out[Math.sign(x)] = Math.max(out[Math.sign(x)], z)
                // it faces away from the middle of its part
                const c = i < p.count / 2 ? [0, 0, 0] : [12.7 * nose, -1.1, 4.3]
                expect((x - c[0]) * n.getX(i) + (y - c[1]) * n.getY(i) + (z - c[2]) * n.getZ(i)).toBeGreaterThan(0)
            }
            expect(wide).toBeGreaterThan(14)
            expect(out[nose]).toBeGreaterThan(out[-nose] + 1)
        }
    })

    it('finds where the lids touch the ball, also when they are lower', () => {
        // skin around the ball, that goes in where the eye is open: 21 mm wide, from 4 mm above to 3 below, and moved to the side
        const n = 160, position: number[] = [], index: number[] = [], center = [0.03, 0.02, 0.07], down: number[] = []
        for (let i = 0; i <= n; i++) {
            for (let j = 0; j <= n; j++) {
                const x = (i / n - 0.5) * 26, y = (j / n - 0.5) * 18, arch = Math.sqrt(Math.max(0, 1 - (x / 10.5) ** 2)), inside = y < 4 * arch && y > -3 * arch, r = inside ? 11 : 13
                position.push(...[x, y, Math.sqrt(Math.max(1, r * r - x * x - y * y))].map((v, k) => center[k] + v / 1000))
                down.push(0, y > 0 ? -0.001 : 0, 0)
                if (i < n && j < n) index.push(i * (n + 1) + j, (i + 1) * (n + 1) + j, i * (n + 1) + j + 1, i * (n + 1) + j + 1, (i + 1) * (n + 1) + j, (i + 1) * (n + 1) + j + 1)
            }
        }
        const lids = eyeLids(position, index, center)!, at = (x: number) => Math.round((x / 13 + 1) / 2 * 23)
        expect(lids).toHaveLength(48)
        expect(lids[2 * at(0)]).toBeCloseTo(4, 0)
        expect(lids[2 * at(0) + 1]).toBeCloseTo(-3, 0)
        expect(lids[2 * at(8)]).toBeLessThan(3.2)
        for (let i = 0; i < 24; i++) expect(lids[2 * i]).toBeGreaterThanOrEqual(lids[2 * i + 1])
        expect(lids[0] - lids[1]).toBeLessThan(0.7) // closed beyond the corners
        const low = eyeLids(position, index, center, 0.0116, [{by: down, amount: 1}])!
        expect(low[2 * at(0)]).toBeCloseTo(lids[2 * at(0)] - 1, 0)
        expect(eyeLids(position, index, [1, 1, 1])).toBeUndefined()
    })
})

describe('eyeCorner', () => {
    /** Skin in front of an eye with a groove from the ball to the nose, `deep` mm below its edges at z = 11 */
    const skin = (deep: number) => {
        const position: number[] = [], index: number[] = [], n = 81
        for (let j = 0; j < n; j++) {
            for (let i = 0; i < n; i++) {
                const x = 4 + 0.25 * i, y = -10 + 0.2 * j
                position.push(1e-3 * x, 1e-3 * y, 1e-3 * (11 - deep * Math.max(0, 1 - Math.abs(y + 2) / 2)))
            }
        }
        for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) index.push(j * n + i, j * n + i + 1, j * n + n + i, j * n + i + 1, j * n + n + i + 1, j * n + n + i)
        return eyeCorner(position, index, [0, 0, 0], 1)!
    }
    it('finds the groove, and stays below the edges of the lids', () => {
        for (const deep of [2, 4, 7]) {
            const c = skin(deep)
            for (let i = 0; i < c.length; i += 3) {
                expect(c[i]).toBeCloseTo(-2, 0)
                expect(c[i + 1] + c[i + 2]).toBeLessThan(11 - 1.2)
                if (deep > 2) expect(c[i + 1]).toBeGreaterThan(11 - deep)
            }
        }
    })
    it('makes tissue there that faces out, on both sides', () => {
        const corner = skin(5)
        for (const nose of [1, -1] as const) {
            const g = createEyeTissueGeometry(0.0116, nose, 24, corner), p = g.getAttribute('position'), n = g.getAttribute('normal')
            let seen = 0
            for (let i = 0; i < p.count; i++) if (p.getX(i) * nose > 0.0115 && p.getX(i) * nose < 0.0135 && Math.abs(p.getY(i) + 0.002) < 0.001 && p.getZ(i) > 0.0055) {
                seen++
                expect(n.getZ(i)).toBeGreaterThan(0.5)
            }
            expect(seen).toBeGreaterThan(20)
        }
    })
})

describe('lens of the portrait camera', () => {
    const camera = new PerspectiveCamera(20, 1.5, 0.1, 100)
    camera.updateProjectionMatrix()
    const project = (m: any, p: Vector3) => p.clone().applyMatrix4(m)

    it('keeps what is at the focus distance in place, and moves what is behind as a lens does', () => {
        const focus = 1.5, aperture = 0.01, m = shiftLens(camera.projectionMatrix.clone() as any, 0.6, -0.8, aperture, focus)
        for (const [x, y] of [[0, 0], [0.2, -0.1]]) {
            const p = new Vector3(x, y, -focus)
            expect(project(m, p).distanceTo(project(camera.projectionMatrix, p))).toBeLessThan(1e-6)
        }
        // the same ray from the point of the lens: at depth z it is off by aperture * (z / focus - 1)
        const z = 3, q = project(m, new Vector3(0, 0, -z)), e = camera.projectionMatrix.elements
        expect(q.x).toBeCloseTo(e[0] * 0.6 * aperture * (z / focus - 1) / z, 8)
        expect(q.y).toBeCloseTo(e[5] * -0.8 * aperture * (z / focus - 1) / z, 8)
    })

    it('spreads the points evenly over the lens', () => {
        const p = Array.from({length: 64}, (_, i) => lensPoint(i + 1))
        for (const [x, y] of p) expect(Math.hypot(x, y)).toBeLessThanOrEqual(1)
        expect(Math.hypot(p.reduce((t, v) => t + v[0], 0) / 64, p.reduce((t, v) => t + v[1], 0) / 64)).toBeLessThan(0.05)
        const inner = p.filter(([x, y]) => Math.hypot(x, y) < Math.SQRT1_2).length
        expect(Math.abs(inner - 32)).toBeLessThanOrEqual(3)
    })

    it('leaves the camera as it was after a render, also when SSAAPlugin takes its jitter out first', () => {
        const c = new PerspectiveCamera(20, 1.5, 0.1, 100) as any
        c.target = new Vector3(0, 0, -1.5)
        c.updateProjectionMatrix()
        const before = c.projectionMatrix.toArray()
        const plugin = new PortraitCameraPlugin() as any
        plugin.aperture = 0.01
        plugin._viewer = {renderManager: {frameCount: 3, screenPass: {setDirty: () => {}}}, scene: {mainCamera: c}, setDirty: () => {}}
        c.setViewOffset(300, 200, 0.4, -0.3, 300, 200)
        plugin._openLens()
        expect(c.projectionMatrix.toArray()).not.toEqual(before)
        c.clearViewOffset()
        plugin._closeLens()
        expect(c.projectionMatrix.toArray()).toEqual(before)
    })
})

describe('eyes in a file', () => {
    const save = async(eye: any) => {
        const {eyeGLTFExtension} = await import('../../plugins/human/src'), def: any = {}, textures: unknown[] = []
        const writer = {extensionsUsed: {}, processTexture: (t: unknown) => textures.push(t) - 1, checkEmptyMap: () => true, applyTextureTransform: () => undefined}
        ;(eyeGLTFExtension.export(writer as any) as any).writeMaterial({userData: {_eye: eye}}, def)
        return {saved: def.extensions['WEBGI_materials_eye'], textures}
    }

    it('have only the numbers of what was made from them, but a picture that someone brought', async() => {
        const {createIrisMaps, createScleraMap} = await import('../../plugins/human/src'), {Texture} = await import('three'), size = 64
        const iris = {seed: 3, size}, made = createIrisMaps(iris), own = new Texture()
        const plain = await save({iris, irisMap: made.irisMap, irisHeightMap: made.irisHeightMap, sclera: {size}, scleraMap: createScleraMap({size})})
        expect(plain.textures).toEqual([])
        expect(Object.keys(plain.saved).sort()).toEqual(['iris', 'sclera'])
        const brought = await save({iris, irisMap: own, sclera: {size}, scleraMap: own})
        expect(brought.textures).toEqual([own, own])
        expect(brought.saved).toMatchObject({iris, irisMap: {index: 0}, scleraMap: {index: 1}})
    })
})
