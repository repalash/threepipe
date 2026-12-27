import {type BatchedMesh, Box3, BufferGeometry, Float32BufferAttribute, type IMaterial, type InstancedMesh, type Material, type MaterialExtension, Matrix4, Mesh, MeshDepthMaterial, Object3D, RGBADepthPacking, Vector3} from 'threepipe'

// Things that come piece by piece (MOTION.md). Any building is taken as the pieces it is made of: a stone, a post, a slate. Each
// knows when it comes (0 … 1 of the whole), and how: let down from above, grown up from its foot, turned over into its place. That
// lies in the mesh; one number, how far the whole thing is, moves them all on the graphics card. So it can stop half way, run on
// quicker, or go back.

/** how a piece comes */
export const HOW = {drop: 0, grow: 1, turn: 2, open: 3} as const
/** when, by what it belongs to: from … to of the whole */
export const STAGES = {base: [0, 0.17], frame: [0.12, 0.46], wall: [0.36, 0.62], roof: [0.58, 0.88], done: [0.80, 1]} as const
export type Stage = keyof typeof STAGES
export interface ComingLike {
    /** how much of the whole one piece takes to come (0 … 1) */
    span: number
    /** metres it is let down from */
    high: number
    /** how much it goes past its place and back (0: not at all) */
    spring: number
}
export const COMING: ComingLike = {span: 0.05, high: 1.1, spring: 1}

/** in GLSL: `comes`: a piece's middle (or foot), and 2 × how + when; moves `p` as far as the whole is */
export const COMES = /* glsl */`
uniform float comesClock; uniform vec3 comesLike;
vec3 comeTo(vec3 p, vec4 comes) {
    float how = floor(comes.w * 0.5), when = (comes.w - how * 2.0) * (1.0 - comesLike.x), k = clamp((comesClock - when) / comesLike.x, 0.0, 1.0);
    if (k >= 1.0) return p;
    if (k <= 0.0) return comes.xyz;
    vec3 d = p - comes.xyz;
    float u = k - 1.0, over = 1.70158 * comesLike.z, past = 1.0 + (over + 1.0) * u * u * u + over * u * u, soft = 1.0 - u * u * (1.0 - k * 0.0);
    if (how < 0.5) return comes.xyz + d * smoothstep(0.0, 0.35, k) + vec3(0.0, comesLike.y * (1.0 - past), 0.0);
    if (how < 1.5) return comes.xyz + d * vec3(mix(0.7, 1.0, soft), past, mix(0.7, 1.0, soft));
    if (how < 2.5) { float a = (1.0 - past) * 2.1, c = cos(a), s = sin(a); d *= smoothstep(0.0, 0.3, k); return comes.xyz + vec3(d.x, c * d.y - s * d.z, s * d.y + c * d.z) + vec3(0.0, 0.32 * comesLike.y * (1.0 - past), 0.0); }
    return comes.xyz + d * past;
}
`
const uniformsOf = (like: ComingLike) => ({comesClock: {value: 0}, comesLike: {value: new Vector3(like.span, like.high, like.spring)}})
export type ComesUniforms = ReturnType<typeof uniformsOf>

const roofs = /slate|thatch|tile|straw|shingle|turf|roof/i, late = /glass|paint|gold|glow|cloth|banner|flower|leaf|leaves|bloom|iron|moss/i, first = /stone|brick|plinth|cobble/i

const KNOWN = new Set(['position', 'normal', 'color', 'uv', 'weather'])
interface Bit {of: number, from: number, to: number, stage?: Stage, group?: number}
/** all of an object's triangles in its own space, by material, with the bits they are of */
function gathered(o: Object3D) {
    const out = new Map<Material, {p: number[], n: number[], c: number[], uv: number[], w: number[], bits: Bit[], name: string, /** what else its material reads */ more: Map<string, {size: number, list: number[]}>}>(), back = o.matrixWorld.clone().invert(), v = new Vector3(), m4 = new Matrix4(), nm = new Matrix4()
    o.updateMatrixWorld(true)
    back.copy(o.matrixWorld).invert()
    const take = (mesh: Mesh, matrix: Matrix4, start: number, count: number, whole: boolean, tint?: number[]) => {
        const mat = mesh.material as Material, g = mesh.geometry, {position: p, normal: n, color: c, uv, weather: w} = g.attributes, ix = g.index
        let d = out.get(mat)
        if (!d) out.set(mat, d = {p: [], n: [], c: [], uv: [], w: [], bits: [], name: mat.name || mesh.name, more: new Map()})
        nm.extractRotation(matrix)
        const others = Object.keys(g.attributes).filter(a => !KNOWN.has(a))
        for (const a of others) if (!d.more.has(a)) d.more.set(a, {size: g.attributes[a].itemSize, list: new Array(d.p.length / 3 * g.attributes[a].itemSize).fill(0)})
        const from = d.p.length / 3, laid = g.userData.pieces as {at: number, stage: Stage, group: number}[] | undefined
        for (let i = start; i < start + count; i++) {
            const k = ix ? ix.getX(i) : i
            v.fromBufferAttribute(p, k).applyMatrix4(matrix)
            d.p.push(v.x, v.y, v.z)
            if (n) v.fromBufferAttribute(n, k).applyMatrix4(nm).normalize(); else v.set(0, 1, 0)
            d.n.push(v.x, v.y, v.z)
            d.c.push((c ? c.getX(k) : 1) * (tint?.[0] ?? 1), (c ? c.getY(k) : 1) * (tint?.[1] ?? 1), (c ? c.getZ(k) : 1) * (tint?.[2] ?? 1))
            d.uv.push(uv ? uv.getX(k) : 0, uv ? uv.getY(k) : 0)
            d.w.push(w ? w.getX(k) : 0, w ? w.getY(k) : 0)
            for (const [a, own] of d.more) for (let q = 0; q < own.size; q++) own.list.push(g.attributes[a]?.getComponent(k, q) ?? 0)
        }
        if (laid) laid.forEach((q, i) => d.bits.push({of: 0, from: from + q.at, to: from + (laid[i + 1]?.at ?? count), stage: q.stage, group: q.group}))
        else if (whole) d.bits.push({of: 0, from, to: from + count})
        else islands(d.p, from, count).forEach(b => d.bits.push(b))
    }
    o.traverse(c => {
        const m = c as Mesh & {isInstancedMesh?: boolean, isBatchedMesh?: boolean}
        if (!m.isMesh || !m.visible || Array.isArray(m.material)) return
        const rel = back.clone().multiply(m.matrixWorld)
        if (m.isBatchedMesh) {
            const b = m as unknown as BatchedMesh & {_drawInfo: {active: boolean, geometryIndex: number}[], _drawRanges: {start: number, count: number}[]}
            b._drawInfo.forEach((q, i) => { if (!q.active) return; b.getMatrixAt(i, m4); const r = b._drawRanges[q.geometryIndex]; take(m, m4.premultiply(rel), r.start, r.count, b._drawInfo.length > 12) })
        } else if (m.isInstancedMesh) {
            const b = m as unknown as InstancedMesh, all = b.geometry.index?.count ?? b.geometry.attributes.position.count, t = b.instanceColor
            for (let i = 0; i < b.count; i++) { b.getMatrixAt(i, m4); take(m, m4.premultiply(rel), 0, all, true, t ? [t.getX(i), t.getY(i), t.getZ(i)] : undefined) }
        } else { const all = m.geometry.index?.count ?? m.geometry.attributes.position.count, r = m.geometry.drawRange; take(m, rel, r.start, Math.min(all - r.start, r.count), false) }
    })
    return out
}

/** triangles that hang together, by their corners: a bit each (in the order they lie; a bit that is in two places is two) */
function islands(p: number[], from: number, count: number): Bit[] {
    const up = new Int32Array(count).map((_, k) => k), at = new Map<string, number>(), root = (k: number) => { while (up[k] !== k) k = up[k] = up[up[k]]; return k }
    for (let i = 0; i < count; i++) {
        const k = (from + i) * 3, key = Math.round(p[k] * 500) + ',' + Math.round(p[k + 1] * 500) + ',' + Math.round(p[k + 2] * 500), o = at.get(key)
        if (o === undefined) at.set(key, i); else up[root(i)] = root(o)
        if (i % 3) up[root(i)] = root(i - i % 3)
    }
    const out: Bit[] = []
    let last = -1
    for (let i = 0; i < count; i += 3) { const r = root(i); if (r !== last) { out.push({of: 0, from: from + i, to: from + i + 3, group: -2 - r}); last = r } else out[out.length - 1].to = from + i + 3 }
    return out
}

/** before the low windows of each side of a thing: where its light falls */
export function lightsOf(p: ArrayLike<number>, floor: {x: number, z: number, wide: number, deep: number}): Vector3[] {
    const sides = [0, 1, 2, 3].map(() => ({at: new Vector3(), n: 0}))
    for (let k = 0; k < p.length; k += 3) {
        if (p[k + 1] > 4.2) continue
        const a = (p[k] - floor.x) / floor.wide, b = (p[k + 2] - floor.z) / floor.deep, s = sides[Math.abs(a) > Math.abs(b) ? a > 0 ? 0 : 1 : b > 0 ? 2 : 3]
        s.at.x += p[k]
        s.at.y += p[k + 1]
        s.at.z += p[k + 2]
        s.n++
    }
    return sides.flatMap(({at, n}, k) => { if (!n) return []; at.multiplyScalar(1 / n); at.y = Math.min(at.y, 2); if (k < 2) at.x += k ? -1.1 : 1.1; else at.z += k > 2 ? -1.1 : 1.1; return [at] })
}
/** the same of a thing as it stands: about its own middle, in its own space */
export function lightsIn(o: Object3D): Vector3[] {
    const p: number[] = [], v = new Vector3(), m4 = new Matrix4(), back = new Matrix4(), whole = new Box3(), one = new Box3()
    o.updateWorldMatrix(true, true)
    back.copy(o.matrixWorld).invert()
    o.traverse(c => {
        const m = c as InstancedMesh
        if (!m.isMesh) return
        const at = m.geometry.attributes.position, glass = /glass/i.test((m.material as Material).name)
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox()
        for (let i = 0; i < (m.isInstancedMesh ? m.count : 1); i++) {
            if (m.isInstancedMesh) m.getMatrixAt(i, m4); else m4.identity()
            m4.premultiply(m.matrixWorld).premultiply(back)
            whole.union(one.copy(m.geometry.boundingBox!).applyMatrix4(m4))
            if (glass) for (let k = 0; k < at.count; k += 3) p.push(...v.fromBufferAttribute(at, k).applyMatrix4(m4).toArray())
        }
    })
    if (!p.length) return []
    const mid = whole.getCenter(new Vector3()), size = whole.getSize(new Vector3())
    return lightsOf(p, {x: mid.x, z: mid.z, wide: size.x, deep: size.z})
}
interface Land {when: number, x: number, y: number, z: number, wide: number}
/** Something that can be put up piece by piece. `at(0 … 1)`: so far is it; `whole`: how many pieces */
export class Coming {
    readonly root = new Object3D()
    readonly pieces: number
    /** where the pieces land, in the order they do: for dust, and for sound */
    readonly lands: Land[] = []
    /** the top of its chimney, if it has one */
    chimney: Vector3 | null = null
    /** in the evening light falls out here: before the low windows of each side */
    lights: Vector3[] = []
    /** how wide and deep it is, and its middle */
    readonly floor = {x: 0, z: 0, wide: 1, deep: 1}
    /** the ground it covers, in cells of 0.3 m */
    private _covers = new Set<string>()
    /** as an outline (field/border.ts): over 0 where it stands */
    foot = (x: number, z: number) => this._covers.has(Math.floor(x / 0.3) + ',' + Math.floor(z / 0.3)) ? 0.3 : -0.3
    private _u: ComesUniforms
    private _mats: Material[] = []

    private _mine = true

    /** of a thing; or of another one like it, that has its shapes already */
    constructor(o: Object3D | Coming, like = COMING) {
        this._u = uniformsOf(like)
        this.root.name = 'Coming'
        if (o instanceof Coming) { this._mine = false; this.pieces = o.pieces; this.lands = o.lands; this.chimney = o.chimney; this.lights = o.lights; this.floor = o.floor; this._covers = o._covers; this._like(o); return }
        const all = gathered(o), lo = new Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate()
        for (const {p} of all.values()) for (let k = 0; k < p.length; k += 3) { lo.x = Math.min(lo.x, p[k]); lo.y = Math.min(lo.y, p[k + 1]); lo.z = Math.min(lo.z, p[k + 2]); hi.x = Math.max(hi.x, p[k]); hi.y = Math.max(hi.y, p[k + 1]); hi.z = Math.max(hi.z, p[k + 2]) }
        const size = hi.clone().sub(lo).max(new Vector3(0.01, 0.01, 0.01)), groups = new Map<string, {lo: Vector3, hi: Vector3, stage: Stage, big: number}>()
        Object.assign(this.floor, {x: (lo.x + hi.x) / 2, z: (lo.z + hi.z) / 2, wide: size.x, deep: size.z})
        for (const {p, name} of all.values()) if (/brick|chimney/i.test(name)) {
            let top = this.chimney?.y ?? lo.y + size.y * 0.6, n = 0
            for (let k = 1; k < p.length; k += 3) if (p[k] > top + 0.001) { top = p[k]; n = 1 }
            if (!n) continue
            const mid = this.chimney = new Vector3(0, top, 0)
            n = 0
            for (let k = 0; k < p.length; k += 3) if (p[k + 1] > top - 0.12) { mid.x += p[k]; mid.z += p[k + 2]; n++ }
            mid.x /= n
            mid.z /= n
        }
        for (const {p, name} of all.values()) if (/glass/i.test(name)) this.lights = lightsOf(p, this.floor)
        for (const {p} of all.values()) for (let k = 0; k < p.length; k += 9) {
            if (Math.min(p[k + 1], p[k + 4], p[k + 7]) > lo.y + 0.45) continue
            const n = Math.min(60, Math.ceil(Math.max(Math.hypot(p[k + 3] - p[k], p[k + 5] - p[k + 2]), Math.hypot(p[k + 6] - p[k], p[k + 8] - p[k + 2]), Math.hypot(p[k + 6] - p[k + 3], p[k + 8] - p[k + 5])) / 0.25) || 1)
            for (let a = 0; a <= n; a++) for (let b = 0; b <= n - a; b++) { const u = a / n, v = b / n, w = 1 - u - v; this._covers.add(Math.floor((p[k] * w + p[k + 3] * u + p[k + 6] * v) / 0.3) + ',' + Math.floor((p[k + 2] * w + p[k + 5] * u + p[k + 8] * v) / 0.3)) }
        }
        let mats = 0
        const keyed = [...all.values()].map(d => { const id = mats++; return {...d, key: (b: Bit, i: number) => b.group === undefined ? id + ':' + i : b.group < -1 ? id + 'i' + b.group : 'g' + b.group} })
        // each piece: how large it is, what it is of
        for (const d of keyed) d.bits.forEach((b, i) => {
            const k = d.key(b, i)
            let g = groups.get(k)
            if (!g) groups.set(k, g = {lo: new Vector3(Infinity, Infinity, Infinity), hi: new Vector3(-Infinity, -Infinity, -Infinity), stage: b.stage ?? 'done', big: 0})
            for (let q = b.from * 3; q < b.to * 3; q += 3) { g.lo.x = Math.min(g.lo.x, d.p[q]); g.lo.y = Math.min(g.lo.y, d.p[q + 1]); g.lo.z = Math.min(g.lo.z, d.p[q + 2]); g.hi.x = Math.max(g.hi.x, d.p[q]); g.hi.y = Math.max(g.hi.y, d.p[q + 1]); g.hi.z = Math.max(g.hi.z, d.p[q + 2]) }
            if (b.stage) return
            const up = (g.lo.y - lo.y) / size.y
            g.stage = roofs.test(d.name) ? 'roof' : late.test(d.name) ? 'done' : first.test(d.name) && up < 0.3 ? 'base' : /lime|plaster|daub|wattle/i.test(d.name) ? 'wall' : up > 0.6 ? 'roof' : 'frame'
        })
        const times = new Map<string, [mid: Vector3, w: number]>()
        for (const [k, g] of groups) {
            const s = g.hi.clone().sub(g.lo), mid = g.lo.clone().addScaledVector(s, 0.5), wide = Math.max(s.x, s.z), u = (mid.x - lo.x) / size.x, w = (mid.z - lo.z) / size.z, y = (g.lo.y - lo.y) / size.y
            const chance = Math.abs(Math.sin(mid.x * 12.9 + mid.y * 78.2 + mid.z * 37.7) * 43758.5) % 1
            // stones and posts go up as they stand on each other; a roof is laid in rows from its eaves, each from one end to the other
            const on = g.stage === 'roof' ? 0.78 * Math.min(1, Math.max(0, (y - 0.35) / 0.65)) + 0.18 * u : g.stage === 'done' ? 0.5 * y + 0.3 * u + 0.2 * chance : 0.74 * Math.min(1, y * (g.stage === 'base' ? 5 : 1.4)) + 0.16 * (u + w) / 2 + 0.10 * chance
            const [a, b] = STAGES[g.stage], when = a + (b - a) * Math.min(1, on)
            const how = g.stage === 'wall' || s.y > 2.2 && g.stage === 'frame' ? HOW.grow : g.stage === 'roof' && wide < 0.8 ? HOW.turn : g.stage === 'done' && s.y > 0.5 ? HOW.open : HOW.drop
            if (how === HOW.grow) mid.y = g.lo.y
            times.set(k, [mid, how * 2 + Math.min(0.999, when)])
            this.lands.push({when: when * (1 - like.span) + like.span * 0.6, x: mid.x, y: g.lo.y, z: mid.z, wide})
        }
        this.lands.sort((a, b) => a.when - b.when)
        this.pieces = groups.size
        const mat = new Map<Material, Material>(), depth = this._depth()
        ;[...all.keys()].forEach((m, i) => {
            const d = keyed[i], n = d.p.length / 3, comes = new Float32Array(n * 4)
            d.bits.forEach((b, j) => { const [mid, w] = times.get(d.key(b, j))!; for (let k = b.from; k < b.to; k++) comes.set([mid.x, mid.y, mid.z, w], k * 4) })
            const g = new BufferGeometry()
            for (const [name, list, size_] of [['position', d.p, 3], ['normal', d.n, 3], ['color', d.c, 3], ['uv', d.uv, 2], ['weather', d.w, 2], ['comes', comes, 4]] as const) g.setAttribute(name, new Float32BufferAttribute(list, size_))
            for (const [a, own] of d.more) g.setAttribute(a, new Float32BufferAttribute(own.list, own.size))
            g.userData.disposeOnIdle = false
            this._mesh(d.name, g, this._own(m, mat), depth, m)
        })
    }

    private _like(o: Coming) {
        const mat = new Map<Material, Material>(), depth = this._depth()
        for (const m of o.root.children as Mesh[]) this._mesh(m.name, m.geometry, this._own(o._from.get(m)!, mat), depth, o._from.get(m)!)
    }
    private _from = new Map<Mesh, Material>()
    private _depth() {
        const depth = new MeshDepthMaterial({depthPacking: RGBADepthPacking})
        depth.onBeforeCompile = s => { Object.assign(s.uniforms, this._u); s.vertexShader = 'attribute vec4 comes;\n' + COMES + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = comeTo(transformed, comes);') }
        this._mats.push(depth)
        return depth
    }
    private _mesh(name: string, g: BufferGeometry, m: Material, depth: Material, from: Material) {
        const mesh = new Mesh(g, m)
        mesh.name = name
        mesh.castShadow = mesh.receiveShadow = true
        mesh.userData.__keepShadowDef = true
        mesh.userData.userSelectable = false
        mesh.frustumCulled = false
        mesh.customDepthMaterial = depth as MeshDepthMaterial
        this._from.set(mesh, from)
        this.root.add(mesh)
    }

    /** the material, with its pieces moved: one of this thing's own, as it is not as far as another */
    private _own(m: Material, made: Map<Material, Material>): Material {
        const was = made.get(m)
        if (was) return was
        const own = m.clone() as Material & IMaterial, from = m as Material & IMaterial
        for (const e of [...own.materialExtensions ?? []]) own.unregisterMaterialExtensions?.([e])
        own.registerMaterialExtensions?.([...from.materialExtensions ?? [], {
            extraUniforms: this._u, isCompatible: () => true, computeCacheKey: 'motion-comes-1', priority: -20, parsVertexSnippet: 'attribute vec4 comes;' + COMES, parsFragmentSnippet: '',
            shaderExtender: (s: {vertexShader: string}) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = comeTo(transformed, comes);') },
        } as unknown as MaterialExtension])
        own.name = m.name
        // (what is not there yet must not cast shade in corners)
        own.userData = {...own.userData, renderToGBuffer: false, disposeOnIdle: false}
        made.set(m, own)
        this._mats.push(own)
        return own
    }

    get clock() { return this._u.comesClock.value }
    at(k: number) { this._u.comesClock.value = Math.min(1.001, Math.max(0, k)) }
    /** what lands between two times */
    between(a: number, b: number) { return this.lands.filter(l => l.when > a && l.when <= b) }
    dispose() { this.root.removeFromParent(); if (this._mine) for (const c of this.root.children as Mesh[]) c.geometry.dispose(); for (const m of this._mats) m.dispose() }
}
