import {AddEquation, CanvasTexture, CustomBlending, OneFactor, ZeroFactor, Color, InstancedMesh, Matrix4, PlaneGeometry, Quaternion, ThreeViewer, UnlitMaterial, Vector3} from 'threepipe'
import {rng} from '../track/procedural.js'

const CELL = 9, COUNT = 14

/** Light shafts between the trunks: soft additive cards along the sun's direction, one per cell of the track, drifting. */
export class Shafts {
    readonly mesh: InstancedMesh
    private readonly _q = new Quaternion()
    constructor(readonly viewer: ThreeViewer, sun: Vector3, o: {color: string, strength: number}) {
        const c = document.createElement('canvas')
        c.width = 128; c.height = 256
        const g = c.getContext('2d')!, img = g.createImageData(128, 256)
        for (let y = 0; y < 256; y++) for (let x = 0; x < 128; x++) {
            const u = x / 127 * 2 - 1, v = y / 255
            const streaks = 0.62 + 0.22 * Math.sin(u * 9 + 1) + 0.16 * Math.sin(u * 23 + 2)
            const a = (1 - u * u) ** 2 * streaks * Math.min(1, v / 0.25) * (1 - v) ** 0.8
            img.data.set([255 * a, 255 * a, 255 * a, 255], (y * 128 + x) * 4)
        }
        g.putImageData(img, 0, 0)
        const m = new UnlitMaterial({map: new CanvasTexture(c), color: new Color(o.color).multiplyScalar(o.strength), transparent: true, depthWrite: false, side: 2} as any)
        // adds light and leaves the frame's alpha alone (the transparent pass is put over the scene by its alpha)
        Object.assign(m, {blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor})
        m.name = 'Light shaft'
        ;(m as any).fog = false
        m.userData.renderToGBuffer = false
        m.userData.renderToDepth = false
        this.mesh = new InstancedMesh(new PlaneGeometry(1, 1), m, COUNT)
        this.mesh.name = 'Light shafts'
        this.mesh.frustumCulled = false
        this.mesh.userData.__keepShadowDef = true
        this.mesh.renderOrder = 5
        // the card's long side along the sun's direction as the side camera sees it
        this._q.setFromAxisAngle(new Vector3(0, 0, 1), Math.atan2(sun.y, sun.x) - Math.PI / 2)
        viewer.scene.addObject(this.mesh as any)
    }

    update(x: number, y: number, t: number) {
        const i0 = Math.floor(x / CELL) - COUNT / 2, M = new Matrix4(), p = new Vector3(), s = new Vector3()
        for (let k = 0; k < COUNT; k++) {
            const i = i0 + k, r = rng(i * 31 + 7), on = r() < 0.7 ? 1 : 0
            p.set((i + r()) * CELL + 0.4 * Math.sin(t * 0.15 + i), y + 5 + 3 * r(), -7 - 22 * r())
            s.set((2.5 + 5 * r()) * on, 26 + 10 * r(), 1)
            this.mesh.setMatrixAt(k, M.compose(p, this._q, s))
        }
        this.mesh.instanceMatrix.needsUpdate = true
    }

    dispose() {
        this.mesh.removeFromParent()
        this.mesh.geometry.dispose()
    }
}
