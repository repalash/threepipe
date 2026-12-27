import {BoxGeometry, CylinderGeometry, type Material, Mesh, Object3D} from 'threepipe'

// Four posts and a rope from each to the next: where something will be, before it is there (a terrace, a building).

export class Marks {
    readonly root = new Object3D()
    private static _post = new CylinderGeometry(0.07, 0.07, 1, 8).translate(0, 0.5, 0)
    private static _line = new BoxGeometry(1, 0.045, 0.045)

    constructor(wood: Material, rope: Material) {
        this.root.name = 'Marks'
        for (let k = 0; k < 8; k++) {
            const m = new Mesh(k < 4 ? Marks._post : Marks._line, k < 4 ? wood : rope)
            m.geometry.userData.disposeOnIdle = false
            m.castShadow = true
            m.userData.__keepShadowDef = true
            m.userData.userSelectable = false
            this.root.add(m)
        }
    }
    /** its corners in turn, each on the ground (x, y, z); the rope at `level`, or as high over the ground as given */
    set(at: [x: number, y: number, z: number][], level: number | null, over = 0.55) {
        const high = (k: number) => level ?? at[k % 4][1] + over
        at.forEach(([x, y, z], k) => {
            const [u, , w] = at[(k + 1) % 4], post = this.root.children[k], line = this.root.children[k + 4], long = Math.hypot(u - x, w - z), rise = high(k + 1) - high(k)
            post.position.set(x, y - 0.1, z)
            post.scale.set(1, Math.max(0.35, high(k) - y + 0.3), 1)
            line.position.set((x + u) / 2, high(k) + rise / 2, (z + w) / 2)
            line.rotation.set(0, Math.atan2(z - w, u - x), Math.atan2(rise, long))
            line.scale.x = Math.hypot(long, rise)
        })
    }
}
