import {Color, IcosahedronGeometry, type IMaterial, InstancedMesh, type MaterialExtension, Matrix4, PhysicalMaterial, Quaternion, Vector3} from 'threepipe'
import {dressMaterial, KIND} from '../looklab/style.js'

// Dust and smoke: small round clouds that swell, drift and are gone, thick in the middle and nothing at the edge. All of a
// page's in one draw.

interface Puff {x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, born: number, life: number, still: boolean}
const MANY = 700
const SOFT = /* glsl */`
float puff = abs(dot(normalize(vNormal), normalize(vViewPosition)));
outgoingLight = mix(outgoingLight, diffuseColor.rgb * (ambientLightColor * 0.5 + 0.35 * length(outgoingLight)), 0.35);
diffuseColor.a *= 0.60 * pow(smoothstep(0.10, 1.0, puff), 1.8);
#include <opaque_fragment>
`
export class Puffs {
    readonly mesh: InstancedMesh
    private _all: Puff[] = []
    private _now = 0

    constructor() {
        const m = new PhysicalMaterial({color: '#ffffff', roughness: 1, transparent: true, depthWrite: false})
        m.name = 'Dust'
        m.userData.disposeOnIdle = false
        m.userData.renderToGBuffer = false
        dressMaterial(m as unknown as IMaterial, {kind: KIND.plain})
        ;(m as unknown as IMaterial).registerMaterialExtensions?.([{
            isCompatible: () => true, computeCacheKey: 'motion-puff-2', priority: -20,
            // (light goes through it: its shade is never dark)
            shaderExtender: (h: {fragmentShader: string}) => {
                h.fragmentShader = h.fragmentShader.replace('#include <opaque_fragment>', SOFT)
            },
        } as unknown as MaterialExtension])
        const mesh = this.mesh = new InstancedMesh(new IcosahedronGeometry(1, 2), m, MANY)
        mesh.name = 'Puffs'
        mesh.count = 0
        mesh.frustumCulled = false
        mesh.castShadow = false
        mesh.receiveShadow = true
        mesh.userData.__keepShadowDef = true
        mesh.userData.userSelectable = false
        for (let k = 0; k < MANY; k++) mesh.setColorAt(k, new Color(1, 1, 1))
    }

    /** one: where, how large it gets (metres), which way it goes; `still`: it rises slowly, as smoke does */
    add(x: number, y: number, z: number, size: number, vx = 0, vz = 0, colour = '#efe0c4', {life = 0.7, vy = 0.5, wait = 0, still = false} = {}) {
        if (this._all.length >= MANY) this._all.shift()
        this._all.push({x, y, z, vx, vy, vz, size, born: this._now + wait, life, still})
        ;(this._all[this._all.length - 1] as any).colour = colour
    }
    /** a ring of dust out from under something so wide and deep */
    ring(x: number, y: number, z: number, wide: number, deep: number, turn = 0, much = 1, colour?: string) {
        const round = 2 * (wide + deep), n = Math.round(Math.min(140, round * 2.6) * much), c = Math.cos(turn), s = Math.sin(turn)
        for (let k = 0; k < n; k++) {
            let at = (k + Math.random()) / n * round, a = 0, b = 0, ox = 0, oz = 0
            if (at < wide) { a = at - wide / 2; b = -deep / 2; oz = -1 } else if ((at -= wide) < deep) { a = wide / 2; b = at - deep / 2; ox = 1 } else if ((at -= deep) < wide) { a = wide / 2 - at; b = deep / 2; oz = 1 } else { at -= wide; a = -wide / 2; b = deep / 2 - at; ox = -1 }
            const go = 0.7 + Math.random() * 2.1
            this.add(x + c * a + s * b, y + 0.08, z - s * a + c * b, 0.18 + Math.random() ** 2 * 0.42, (c * ox + s * oz) * go, (c * oz - s * ox) * go, colour, {life: 0.45 + Math.random() * 0.5, vy: 0.35 + Math.random() * 0.5, wait: Math.random() * 0.05})
        }
    }

    /** a moment on; whether there are any */
    step(dt: number): boolean {
        this._now += dt
        this._all = this._all.filter(p => this._now - p.born < p.life)
        const m = new Matrix4(), q = new Quaternion(), at = new Vector3(), s = new Vector3(), tint = new Color()
        this._all.forEach((p, i) => {
            const t = Math.max(0, this._now - p.born), k = t / p.life, slow = p.still ? t : (1 - Math.exp(-3.2 * t)) / 3.2
            at.set(p.x + p.vx * slow, p.y + p.vy * (p.still ? t : slow * 1.2), p.z + p.vz * slow)
            // (up in a moment, away slowly)
            const size = p.size * Math.min(1, k * 5) * Math.sqrt(Math.max(0, 1 - k * k))
            this.mesh.setMatrixAt(i, m.compose(at, q, s.set(size, size * 0.86, size)))
            this.mesh.setColorAt(i, tint.set((p as any).colour))
        })
        this.mesh.count = this._all.length
        this.mesh.visible = !!this._all.length
        this.mesh.instanceMatrix.needsUpdate = true
        if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
        return !!this._all.length
    }
}
