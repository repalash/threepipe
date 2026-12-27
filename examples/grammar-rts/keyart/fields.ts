import {BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, Object3D, PhysicalMaterial} from 'threepipe'
import {TILE} from '../sim/defs.js'
import {heightAt} from '../sim/map.js'
import type {Building, World} from '../sim/world.js'

// The key art's fields: ploughed land in ridges and furrows, sown in rows of wheat or barley by how ripe the field
// is, the crop as geometry (stalks in clumps along each ridge, every stalk a thin blade with an ear at its top: wheat a
// plump upright ear, barley a nodding one with long awns), in place of the game's field grammar (planks in rows).
// The furrows run along the field's longer side. Ripeness by field: ripe wheat (gold), ripe barley (pale straw),
// green (spring), stubble (cut, a few sheaves standing).

const {sin, cos, PI, min, floor} = Math
const tau = 2 * PI

function random(seed: number) {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6D2B79F5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

class Buf {
    p: number[] = []
    c: number[] = []
    n: number[] = []
    tri(a: number[], b: number[], c: number[], col: number[], nrm: number[]) {
        this.p.push(...a, ...b, ...c)
        for (const k of [0.7, 1, 0.9]) { this.c.push(col[0] * k, col[1] * k, col[2] * k); this.n.push(nrm[0], nrm[1], nrm[2]) }
    }
    mesh(name: string, m: PhysicalMaterial) {
        const g = new BufferGeometry()
        g.setAttribute('position', new Float32BufferAttribute(this.p, 3))
        g.setAttribute('normal', new Float32BufferAttribute(this.n, 3))
        g.setAttribute('color', new Float32BufferAttribute(this.c, 3))
        g.computeBoundingSphere()
        const mesh = new Mesh(g, m)
        mesh.name = name
        mesh.castShadow = true
        mesh.receiveShadow = true
        return mesh
    }
}

type Kind = 'wheat' | 'barley' | 'green' | 'stubble'
const CROPS: Record<Kind, {stalk: number[], ear: number[], h: [number, number], awn: number, nod: number}> = {
    wheat: {stalk: [0.62, 0.48, 0.2], ear: [0.78, 0.56, 0.22], h: [0.85, 1.05], awn: 0.02, nod: 0.15},
    barley: {stalk: [0.66, 0.58, 0.32], ear: [0.8, 0.7, 0.42], h: [0.7, 0.85], awn: 0.12, nod: 0.9},
    green: {stalk: [0.2, 0.36, 0.08], ear: [0.3, 0.44, 0.12], h: [0.45, 0.65], awn: 0.03, nod: 0.1},
    stubble: {stalk: [0.66, 0.55, 0.3], ear: [0.66, 0.55, 0.3], h: [0.08, 0.14], awn: 0, nod: 0},
}

export class Fields {
    readonly root = new Object3D()
    stalks = 0
    private _soil = new Buf()
    private _crop = new Buf()
    private _soilMat: PhysicalMaterial
    private _cropMat: PhysicalMaterial

    constructor(private _world: World) {
        this.root.name = 'Key-art fields'
        this._soilMat = new PhysicalMaterial({color: '#ffffff', vertexColors: true, roughness: 0.97})
        this._soilMat.name = 'Ploughed soil'
        this._cropMat = new PhysicalMaterial({color: '#ffffff', vertexColors: true, roughness: 0.8, side: DoubleSide, emissive: new Color('#1b1606')})
        this._cropMat.name = 'Crop'
    }

    /** the kind a field shows (by its id: mostly ripe wheat, some barley, a green field, a cut one) */
    kindOf(b: Building): Kind {
        const r = (b.id * 7919) % 20
        return r < 10 ? 'wheat' : r < 15 ? 'barley' : r < 18 ? 'green' : 'stubble'
    }

    add(b: Building) {
        const m = this._world.map
        const x0 = b.tx * TILE + 0.5, z0 = b.tz * TILE + 0.5, x1 = (b.tx + b.w) * TILE - 0.5, z1 = (b.tz + b.h) * TILE - 0.5
        const inside = (x: number, z: number) => {
            if (x < x0 || x > x1 || z < z0 || z > z1) return false
            const o = b.outline
            if (!o) return true
            let c = false
            for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
                if ((o[i][1] > z) !== (o[j][1] > z) && x < (o[j][0] - o[i][0]) * (z - o[i][1]) / (o[j][1] - o[i][1]) + o[i][0]) c = !c
            }
            return c
        }
        const along = (x1 - x0) >= (z1 - z0)
        const rand = random(b.id * 13 + 5)
        const kind = this.kindOf(b), crop = CROPS[kind]
        // ridges 0.6 m apart across the field, the soil a strip a ridge in 0.2 m steps across and 0.5 m along
        const across = along ? z1 - z0 : x1 - x0, len = along ? x1 - x0 : z1 - z0
        const P = (u: number, v: number) => along ? [x0 + u, z0 + v] : [x0 + v, z0 + u]
        const ridge = (v: number) => 0.07 * (0.5 + 0.5 * cos(tau * v / 0.6))
        const soilTone = (u: number, v: number) => {
            const k = 0.78 + 0.22 * sin(u * 0.7 + v * 0.3) * sin(v * 1.3 - u * 0.2) + (rand() - 0.5) * 0.08
            const furrow = 0.72 + 0.28 * (ridge(v) / 0.07)
            return [0.30 * k * furrow, 0.22 * k * furrow, 0.15 * k * furrow]
        }
        for (let v = 0; v < across - 1e-3; v += 0.15) for (let u = 0; u < len - 1e-3; u += 0.5) {
            const v1 = min(across, v + 0.15), u1 = min(len, u + 0.5)
            const [ax, az] = P(u, v), [bx, bz] = P(u1, v), [cx, cz] = P(u1, v1), [dx, dz] = P(u, v1)
            if (!inside((ax + cx) / 2, (az + cz) / 2)) continue
            const y = (x: number, z: number, vv: number) => heightAt(m, x, z) + 0.03 + ridge(vv)
            const A = [ax, y(ax, az, v), az], B = [bx, y(bx, bz, v), bz], C = [cx, y(cx, cz, v1), cz], D = [dx, y(dx, dz, v1), dz]
            const slope = (ridge(v1) - ridge(v)) / 0.15
            const nrm = along ? [0, 1, -slope] : [-slope, 1, 0]
            const l = Math.hypot(nrm[0], nrm[1], nrm[2])
            const nn = nrm.map(q => q / l)
            const tone = soilTone(u, v)
            // (both windings face up: wound by the axis)
            if (along) { this._soil.tri(A, D, C, tone, nn); this._soil.tri(A, C, B, tone, nn) } else { this._soil.tri(A, B, C, tone, nn); this._soil.tri(A, C, D, tone, nn) }
        }
        // the crop: clumps every ~0.16 m along each ridge's crest, 6-9 stalks a clump
        const lean = rand() * tau
        for (let v = 0.3; v < across; v += 0.6) for (let u = 0.1; u < len; u += 0.16 + rand() * 0.05) {
            const [cx, cz] = P(u + (rand() - 0.5) * 0.06, v + (rand() - 0.5) * 0.1)
            if (!inside(cx, cz)) continue
            // a thinner crop at the headlands (the field's ends) and the odd gap
            const edge = min(u, len - u, v, across - v)
            if (edge < 0.6 && rand() < 0.5) continue
            if (kind === 'stubble' && rand() < 0.3) continue
            const y0 = heightAt(m, cx, cz) + 0.03 + 0.07
            const n = 6 + floor(rand() * 4)
            const patch = 0.92 + 0.16 * sin(u * 0.4 + v * 0.9 + b.id)
            for (let j = 0; j < n; j++) {
                const a = rand() * tau, r = rand() * 0.05
                const sx = cx + cos(a) * r, sz = cz + sin(a) * r
                const h = (crop.h[0] + rand() * (crop.h[1] - crop.h[0])) * patch * min(1, 0.75 + edge)
                const tilt = 0.08 + rand() * 0.1, ta = lean + (rand() - 0.5) * 1.6
                const tx = sx + cos(ta) * h * tilt, tz = sz + sin(ta) * h * tilt
                const w = 0.007, px = -sin(ta) * w, pz = cos(ta) * w
                const tone = 0.85 + rand() * 0.3
                const sc = crop.stalk.map(c => c * tone * patch)
                const nrm = [cos(ta) * 0.3, 0.9, sin(ta) * 0.3]
                this._crop.tri([sx - px, y0, sz - pz], [tx, y0 + h, tz], [sx + px, y0, sz + pz], sc, nrm)
                this.stalks++
                if (kind === 'stubble') continue
                // the ear: a spindle of two crossed diamonds along the stalk's top (barley nods over)
                const el = kind === 'barley' ? 0.07 : 0.085, ew = kind === 'barley' ? 0.011 : 0.016
                const nod = crop.nod * (0.6 + rand() * 0.6)
                const ex = tx + cos(ta) * el * nod, ez = tz + sin(ta) * el * nod, ey = y0 + h + el * (1 - nod * 0.6)
                const ec = crop.ear.map(c => c * tone)
                const mx = (tx + ex) / 2, mz = (tz + ez) / 2, my = (y0 + h + ey) / 2
                for (const [qx, qz] of [[-sin(ta), cos(ta)], [cos(ta), sin(ta)]]) {
                    const L = [mx - qx * ew, my, mz - qz * ew], R = [mx + qx * ew, my, mz + qz * ew]
                    this._crop.tri([tx, y0 + h - 0.01, tz], R, L, ec, nrm)
                    this._crop.tri(L, R, [ex, ey, ez], ec, nrm)
                }
                if (crop.awn > 0.05) {
                    // barley's awns: three long hairs from the ear's tip
                    for (let k = 0; k < 3; k++) {
                        const aa = ta + (k - 1) * 0.5, al = crop.awn * (0.7 + rand() * 0.5)
                        this._crop.tri([ex - 0.002, ey, ez], [ex + cos(aa) * al * 0.8, ey + al * (0.4 - nod * 0.5), ez + sin(aa) * al * 0.8], [ex + 0.002, ey, ez], ec, nrm)
                    }
                }
            }
        }
    }

    finish() {
        if (this._soil.p.length) this.root.add(this._soil.mesh('Ploughed land', this._soilMat))
        if (this._crop.p.length) this.root.add(this._crop.mesh('Crop', this._cropMat))
    }
}
