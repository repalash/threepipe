import {BufferAttribute, BufferGeometry, type IMaterial, type Material, type MaterialExtension, Mesh, MeshDepthMaterial, RGBADepthPacking, Vector3} from 'threepipe'

// Pieces laid one after another by hand: a road's stones, a wall's. One mesh that grows; each piece has its own time to come, so
// that they turn up just behind the hand (pieces.ts does the same for a whole that is known beforehand).

const COME = /* glsl */`
attribute vec4 laid; attribute float laidHow; uniform float laidNow;
vec3 layAt(vec3 p) {
    float k = clamp((laidNow - laid.w) / 0.42, 0.0, 1.0);
    if (k >= 1.0) return p;
    if (k <= 0.0) return laid.xyz - vec3(0.0, 0.3, 0.0);
    vec3 d = p - laid.xyz;
    float u = k - 1.0, past = 1.0 + 2.70158 * u * u * u + 1.70158 * u * u;
    if (laidHow < 0.5) { float a = (1.0 - past) * 1.9, turn = laid.x * 3.1 + laid.z * 5.3, c = cos(a), s = sin(a); vec2 ax = vec2(cos(turn), sin(turn)); float along = dot(d.xz, ax), across = dot(d.xz, vec2(-ax.y, ax.x)); vec2 q = vec2(c * across - s * d.y, s * across + c * d.y); d = vec3(ax.x * along - ax.y * q.x, q.y, ax.y * along + ax.x * q.x); return laid.xyz + d * smoothstep(0.0, 0.4, k) + vec3(0.0, 0.34 * (1.0 - past) * 1.2, 0.0); }
    return laid.xyz + d * smoothstep(0.0, 0.35, k) + vec3(0.0, 0.85 * (1.0 - past), 0.0);
}
`
export class Laid {
    readonly mesh: Mesh
    private _u = {laidNow: {value: 0}}
    private _count = 0
    private _last = -99
    private _room = 0

    constructor(name: string, from: Material, /** 0: turned up out of the ground; 1: set down from above */ private _how: number, /** so many corners there is room for at first */ room = 6000) {
        const own = from.clone() as Material & IMaterial, was = from as Material & IMaterial
        for (const e of [...own.materialExtensions ?? []]) own.unregisterMaterialExtensions?.([e])
        own.registerMaterialExtensions?.([...was.materialExtensions ?? [], {
            extraUniforms: this._u, isCompatible: () => true, computeCacheKey: 'motion-laid-1', priority: -20, parsVertexSnippet: COME, parsFragmentSnippet: '',
            shaderExtender: (s: {vertexShader: string}) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = layAt(transformed);') },
        } as unknown as MaterialExtension])
        own.name = name
        own.userData = {...own.userData, disposeOnIdle: false}
        const depth = new MeshDepthMaterial({depthPacking: RGBADepthPacking})
        depth.onBeforeCompile = s => { Object.assign(s.uniforms, this._u); s.vertexShader = COME + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = layAt(transformed);') }
        this.mesh = new Mesh(new BufferGeometry(), own)
        this.mesh.name = name
        this.mesh.castShadow = this.mesh.receiveShadow = true
        this.mesh.userData.__keepShadowDef = true
        this.mesh.userData.userSelectable = false
        this.mesh.frustumCulled = false
        this.mesh.visible = false
        this.mesh.customDepthMaterial = depth
        this._more(room)
    }

    private _more(n: number) {
        const g = new BufferGeometry(), old = this.mesh.geometry
        for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['uv', 2], ['laid', 4], ['laidHow', 1]] as const) {
            const a = new Float32Array(n * size), was = old.attributes[name]
            if (was) a.set((was.array as Float32Array).subarray(0, this._count * size))
            g.setAttribute(name, new BufferAttribute(a, size))
        }
        g.setDrawRange(0, this._count)
        old.dispose()
        this.mesh.geometry = g
        this._room = n
    }

    /** one piece: flat faces (corners in turn, seen from outside), its tone, when it comes (seconds of `now`) */
    add(faces: {at: Vector3[], tone: number}[], when: number) {
        const n = faces.reduce((s, f) => s + (f.at.length - 2) * 3, 0), mid = new Vector3()
        if (this._count + n > this._room) this._more(Math.max(this._room * 2, this._count + n))
        let m = 0
        for (const f of faces) for (const v of f.at) { mid.add(v); m++ }
        mid.multiplyScalar(1 / m)
        const {position: p, normal: q, color: c, uv, laid, laidHow} = this.mesh.geometry.attributes, a = new Vector3(), b = new Vector3(), o = new Vector3(), from = this._count
        for (const {at, tone} of faces) {
            o.set(0, 0, 0)
            for (let k = 1; k + 1 < at.length; k++) o.add(a.subVectors(at[k], at[0]).cross(b.subVectors(at[k + 1], at[0])))
            o.normalize()
            const turned = o.dot(a.subVectors(at[0], mid)) < 0
            if (turned) o.negate()
            for (let k = 1; k + 1 < at.length; k++) for (const v of turned ? [at[0], at[k + 1], at[k]] : [at[0], at[k], at[k + 1]]) {
                const i = this._count++
                p.setXYZ(i, v.x, v.y, v.z)
                q.setXYZ(i, o.x, o.y, o.z)
                c.setXYZ(i, tone, tone, tone)
                uv.setXY(i, v.x * 0.8, v.z * 0.8 + v.y * 0.8)
                laid.setXYZW(i, mid.x, mid.y, mid.z, when)
                laidHow.setX(i, this._how)
            }
        }
        // (right after the last one it is sent with it: a thousand stones by themselves were six thousand messages to the graphics card)
        for (const t of [p, q, c, uv, laid, laidHow] as BufferAttribute[]) { const l = t.updateRanges.at(-1); if (l && l.start + l.count === from * t.itemSize) l.count += n * t.itemSize; else t.addUpdateRange(from * t.itemSize, n * t.itemSize); t.needsUpdate = true }
        this.mesh.geometry.setDrawRange(0, this._count)
        this.mesh.visible = true
        this._last = Math.max(this._last, when)
    }
    /** how far each corner is over the ground, as the ground lies now: before it is moved */
    private _over = new Float32Array(0)
    private _known = -1
    hold(height: (x: number, z: number) => number) {
        if (this._known === this._count) return
        const p = this.mesh.geometry.attributes.position.array
        this._over = new Float32Array(this._count)
        for (let k = 0; k < this._count; k++) this._over[k] = p[k * 3 + 1] - height(p[k * 3], p[k * 3 + 2])
        this._known = this._count
    }
    /** the ground moved there: what lies on it goes with it */
    lift([x0, z0, x1, z1]: [number, number, number, number], height: (x: number, z: number) => number) {
        if (this._known !== this._count || !this._count) return
        const {position, laid} = this.mesh.geometry.attributes as Record<string, BufferAttribute>, p = position.array as Float32Array, l = laid.array as Float32Array
        let a = -1, b = -1
        for (let k = 0; k < this._count; k++) {
            const x = p[k * 3], z = p[k * 3 + 2]
            if (x < x0 || x > x1 || z < z0 || z > z1) continue
            const y = height(x, z) + this._over[k]
            l[k * 4 + 1] += y - p[k * 3 + 1]
            p[k * 3 + 1] = y
            if (a < 0) a = k
            b = k
        }
        if (a >= 0) for (const t of [position, laid]) { t.addUpdateRange(a * t.itemSize, (b - a + 1) * t.itemSize); t.needsUpdate = true }
    }
    /** how many corners there are; and only so many of the first again */
    get count() { return this._count }
    cut(count: number) { this._count = count; this._known = -1; this.mesh.geometry.setDrawRange(0, count); this.mesh.visible = count > 0 }
    clear() { for (const t of Object.values(this.mesh.geometry.attributes) as BufferAttribute[]) t.clearUpdateRanges(); this._known = -1; this._count = 0; this._last = -99; this.mesh.geometry.setDrawRange(0, 0); this.mesh.visible = false }
    /** whether any is still coming */
    step(now: number): boolean { this._u.laidNow.value = now; return this.mesh.visible && now < this._last + 0.5 }
}
