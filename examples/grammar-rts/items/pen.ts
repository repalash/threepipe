import {BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, Object3D, UnlitMaterial} from 'threepipe'

// The brush as a pen line on the ground: one sees where it is and how wide, and still sees what one shapes. It lies on the land as it
// is at that moment, a little out of round, as a hand draws. (After the ring of Shadeland, MIT, https://github.com/xikhar/shadeland.)

const N = 132, TAU = Math.PI * 2
interface Line {mesh: Mesh, p: BufferAttribute, wide: number, seed: number, dash: number}

export class Pen {
    readonly root = new Object3D()
    private _lines: Line[] = []
    /** `height`: of the land, or of water that lies over it */
    constructor(private _height: (x: number, z: number) => number) {
        this.root.name = 'Pen'
        // (light under dark: it shows on any ground)
        this._lines.push(this._line('#fbf4e3', 0.85, 3.6, 0.13, 0, 1), this._line('#24382e', 0.95, 1.2, 0.13, 0, 2), this._line('#fbf4e3', 0.75, 1.9, 0.61, 26, 1))
        this.hide()
    }
    private _line(colour: string, opacity: number, wide: number, seed: number, dash: number, order: number): Line {
        const g = new BufferGeometry(), p = new BufferAttribute(new Float32Array((N + 1) * 6), 3), idx: number[] = []
        for (let k = 0; k < N; k++) if (!dash || k * dash * 2 / N % 2 < 1) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 2, k * 2 + 1, k * 2 + 3)
        g.setAttribute('position', p)
        g.setIndex(idx)
        g.userData.disposeOnIdle = false
        const m = new UnlitMaterial({color: new Color(colour), transparent: true, opacity, depthTest: false, depthWrite: false, side: DoubleSide}), mesh = new Mesh(g, m as any)
        mesh.name = 'Pen line'
        mesh.renderOrder = 895 + order
        mesh.frustumCulled = false
        mesh.castShadow = mesh.receiveShadow = false
        mesh.userData.__keepShadowDef = true
        mesh.userData.userSelectable = false
        this.root.add(mesh)
        return {mesh, p, wide, seed, dash}
    }
    hide() { this.root.visible = false }
    /** `dot`: metres a dot of the screen covers there; `tint`: what it brings, else ink */
    draw(x: number, z: number, r: number, dot: number, tint?: string) {
        this.root.visible = true
        this._lines[2].mesh.visible = !tint
        this._lines.forEach((l, n) => {
            const a = l.p.array as Float32Array, q = l.dash ? r * 0.5 : r, w = l.wide * dot * (tint && n === 0 ? 0.85 : 0.5)
            for (let k = 0; k <= N; k++) {
                const t = k / N * TAU, u = t + l.seed * TAU, d = q * (1 + 0.012 * Math.sin(u * 2 + l.seed * 40) + 0.007 * Math.sin(u * 5 + l.seed * 17)), press = l.dash ? 1 : 0.75 + 0.35 * Math.sin(u * 3 + 1), c = Math.cos(u), s = Math.sin(u)
                for (const m of [0, 1]) { const e = d + (m ? w : -w) * press, px = x + c * e, pz = z + s * e, o = (k * 2 + m) * 3; a[o] = px; a[o + 1] = this._height(px, pz) + 0.05; a[o + 2] = pz }
            }
            l.p.needsUpdate = true
            if (n === 0) (l.mesh.material as unknown as UnlitMaterial).color.set(tint ?? '#fbf4e3')
        })
    }
}
