import {describe, expect, it} from 'vitest'
import {PerspectiveCamera, Vector3} from 'three'
import {createEyeGeometry, createEyeTissueGeometry, EYE, eyeDistance} from '../../plugins/human/src'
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
            let side = 0, wide = 0
            for (let i = 0; i < p.count; i++) {
                const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
                if (Math.abs(x) < 9) expect(Math.hypot(x, y, z)).toBeLessThan(11.6) // the radius of the ball
                if (Math.abs(x) > wide) { wide = Math.abs(x); side = Math.sign(x) }
                // it faces away from the middle of its part
                const c = i < p.count / 2 ? [0, 0, 0] : [13 * nose, -1.3, 5.2]
                expect((x - c[0]) * n.getX(i) + (y - c[1]) * n.getY(i) + (z - c[2]) * n.getZ(i)).toBeGreaterThan(0)
            }
            expect(wide).toBeGreaterThan(14)
            expect(side).toBe(nose)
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
