import {Bone, BufferAttribute, BufferGeometry, Color, Euler, Matrix3, Matrix4, Mesh, mergeGeometries, Object3D, PhysicalMaterial, Quaternion, Skeleton, SkinnedMesh, Vector3} from 'threepipe'

/**
 * A few shared materials whose colour comes from the vertices: a model of many coloured parts draws in one call per
 * material kind instead of one per colour (the frame is CPU-bound by draw calls long before the GPU is busy).
 */
export function palette() {
    const make = (name: string, o: Partial<{roughness: number, metalness: number, clearcoat: number, clearcoatRoughness: number}>) => {
        const m = new PhysicalMaterial({color: '#ffffff', roughness: o.roughness ?? 0.7, metalness: o.metalness ?? 0, clearcoat: o.clearcoat ?? 0, clearcoatRoughness: o.clearcoatRoughness ?? 0.1})
        m.vertexColors = true
        m.name = name
        return m
    }
    return {
        /** Clear-coated paint (body, helmet, painted rims). */
        paint: make('paint', {roughness: 0.36, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.04}),
        /** Matte dielectrics: plastic, rubber, leather, cloth, skin, wood, straw. */
        matte: make('matte', {roughness: 0.75}),
        /** Bare metal: chrome, steel, springs. */
        metal: make('metal', {roughness: 0.22, metalness: 1}),
    }
}
export type Palette = ReturnType<typeof palette>

const _c = new Color()

/** Linear rgb of an sRGB hex colour. */
export const rgb = (hex: string): [number, number, number] => {
    _c.set(hex)
    return [_c.r, _c.g, _c.b]
}

/**
 * Collects geometry per material with a transform (and a colour for vertex-coloured materials) each, then merges it
 * into one mesh per material.
 */
/** A part's look: a material, and its colour when the material takes vertex colours. */
export interface Part {
    mat: PhysicalMaterial
    color?: string
}

export class Batch {
    private _parts = new Map<PhysicalMaterial, BufferGeometry[]>()
    /** The bone the parts added next follow (skinned batches only, see buildSkinned()). */
    bone = 0

    /** skinned: every part gets a bone (rigid skinning), so a model of many moving parts draws in one call per material. */
    constructor(readonly skinned = false) {}

    add(g: BufferGeometry, part: PhysicalMaterial | Part, pos: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0], scale: number | [number, number, number] = 1, color?: string) {
        const isPart = !(part as PhysicalMaterial).isMaterial
        const m = isPart ? (part as Part).mat : part as PhysicalMaterial
        if (isPart) color = color ?? (part as Part).color
        const s = typeof scale === 'number' ? new Vector3(scale, scale, scale) : new Vector3(...scale)
        const mat = new Matrix4().compose(new Vector3(...pos), new Quaternion().setFromEuler(new Euler(...rot)), s)
        const geo = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(mat)
        // the merge needs the same attributes on every part
        const keep = ['position', 'normal', 'uv', 'color']
        for (const k of Object.keys(geo.attributes)) if (!keep.includes(k)) geo.deleteAttribute(k)
        if (!geo.attributes.normal) geo.computeVertexNormals()
        const n = geo.attributes.position.count
        if (this.skinned) {
            const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4)
            for (let i = 0; i < n; i++) { si[i * 4] = this.bone; sw[i * 4] = 1 }
            geo.setAttribute('skinIndex', new BufferAttribute(si, 4))
            geo.setAttribute('skinWeight', new BufferAttribute(sw, 4))
        }
        if (!geo.attributes.uv) {
            const p = geo.attributes.position
            const uv = new Float32Array(n * 2)
            for (let i = 0; i < n; i++) { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getY(i) }
            geo.setAttribute('uv', new BufferAttribute(uv, 2))
        }
        if (m.vertexColors && (color || !geo.attributes.color)) {
            const [r, gg, b] = rgb(color ?? '#ffffff')
            const c = new Float32Array(n * 3)
            for (let i = 0; i < n; i++) c.set([r, gg, b], i * 3)
            geo.setAttribute('color', new BufferAttribute(c, 3))
        } else if (!m.vertexColors && geo.attributes.color) geo.deleteAttribute('color')
        let list = this._parts.get(m)
        if (!list) this._parts.set(m, list = [])
        list.push(geo)
        return this
    }

    /** Adds every part of another batch, transformed (a sub-assembly such as the spare wheel). */
    addBatch(b: Batch, pos: [number, number, number], rot: [number, number, number] = [0, 0, 0]) {
        for (const [m, list] of b._parts) for (const g of list) this.add(g, m, pos, rot)
        return this
    }

    /** Merged geometry per material. */
    geometries() {
        const out = new Map<PhysicalMaterial, BufferGeometry>()
        for (const [m, list] of this._parts) {
            const g = mergeGeometries(list, false)
            if (g) out.set(m, g)
        }
        return out
    }

    /**
     * One skinned mesh per material, all on one skeleton of `count` bones that are children of the returned root.
     * A part's vertices are in its bone's frame; set a bone's `matrix` to place the part relative to the root
     * (the root carries the model's world transform, so the velocity buffer sees the model move).
     */
    buildSkinned(name: string, count: number) {
        const root = new Object3D()
        root.name = name
        const bones: Bone[] = []
        for (let i = 0; i < count; i++) {
            const b = new Bone()
            b.name = name + ' bone ' + i
            b.matrixAutoUpdate = false
            root.add(b)
            bones.push(b)
        }
        const skeleton = new Skeleton(bones, bones.map(() => new Matrix4()))
        for (const [m, g] of this.geometries()) {
            const mesh = new SkinnedMesh(g, m)
            mesh.name = name + ':' + m.name
            mesh.bind(skeleton, new Matrix4())
            mesh.frustumCulled = false
            mesh.castShadow = true
            mesh.receiveShadow = true
            root.add(mesh)
        }
        return {root, bones, skeleton}
    }

    /** Merged meshes in a group. */
    build(name: string, castShadow = true) {
        const root = new Object3D()
        root.name = name
        for (const [m, g] of this.geometries()) {
            g.computeBoundingSphere()
            const mesh = new Mesh(g, m)
            mesh.name = name + ':' + m.name
            mesh.castShadow = castShadow
            mesh.receiveShadow = true
            root.add(mesh)
        }
        return root
    }
}

/**
 * Several moving parts in one mesh: each part is a base geometry (with its colour) that a matrix places every frame;
 * the vertices are transformed on the CPU into one buffer (a few thousand vertices: cheaper than a draw call each).
 */
export class DynamicParts {
    readonly mesh: Mesh
    private _base: {pos: Float32Array, nor: Float32Array, offset: number}[] = []
    private _pos: BufferAttribute
    private _nor: BufferAttribute
    private _nm = new Matrix3()

    /** Parts: a geometry and a colour, or a geometry with its own vertex colours (no `color`). */
    constructor(parts: {geometry: BufferGeometry, color?: string}[], material: PhysicalMaterial, name: string) {
        const geos: BufferGeometry[] = []
        let offset = 0
        for (const p of parts) {
            const g = p.geometry.index ? p.geometry.toNonIndexed() : p.geometry.clone()
            for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k)
            const n = g.attributes.position.count
            const own = p.geometry.attributes.color
            if (own && !p.color) g.setAttribute('color', (p.geometry.index ? p.geometry.toNonIndexed() : p.geometry).attributes.color.clone())
            else {
                const [r, gg, b] = rgb(p.color ?? '#ffffff')
                const c = new Float32Array(n * 3)
                for (let i = 0; i < n; i++) c.set([r, gg, b], i * 3)
                g.setAttribute('color', new BufferAttribute(c, 3))
            }
            this._base.push({pos: (g.attributes.position.array as Float32Array).slice(), nor: (g.attributes.normal.array as Float32Array).slice(), offset})
            offset += n
            geos.push(g)
        }
        const geo = mergeGeometries(geos)!
        this._pos = geo.attributes.position as BufferAttribute
        this._nor = geo.attributes.normal as BufferAttribute
        this._pos.setUsage?.(35048) // DynamicDrawUsage
        this._nor.setUsage?.(35048)
        this.mesh = new Mesh(geo, material)
        this.mesh.name = name
        this.mesh.frustumCulled = false
        this.mesh.castShadow = true
        this.mesh.receiveShadow = true
    }

    /** Places part i with a matrix (world space; the mesh itself stays at the origin). */
    set(i: number, m: Matrix4) {
        const b = this._base[i], P = this._pos.array as Float32Array, N = this._nor.array as Float32Array
        const e = m.elements
        this._nm.getNormalMatrix(m)
        const n = this._nm.elements
        for (let k = 0, o = b.offset * 3; k < b.pos.length; k += 3, o += 3) {
            const x = b.pos[k], y = b.pos[k + 1], z = b.pos[k + 2]
            P[o] = e[0] * x + e[4] * y + e[8] * z + e[12]
            P[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]
            P[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]
            const nx = b.nor[k], ny = b.nor[k + 1], nz = b.nor[k + 2]
            let ax = n[0] * nx + n[3] * ny + n[6] * nz, ay = n[1] * nx + n[4] * ny + n[7] * nz, az = n[2] * nx + n[5] * ny + n[8] * nz
            const l = 1 / Math.max(1e-6, Math.sqrt(ax * ax + ay * ay + az * az))
            ax *= l; ay *= l; az *= l
            N[o] = ax; N[o + 1] = ay; N[o + 2] = az
        }
    }

    commit() {
        this._pos.needsUpdate = true
        this._nor.needsUpdate = true
    }
}

/**
 * Many transformed copies of a few small base geometries written straight into one buffer (no per-copy clone or
 * merge): pebbles, stones, roots. `add` takes a base (non-indexed position/normal arrays), a colour and a matrix.
 */
export class FastBatch {
    private _pos = new Float32Array(3 * 4096)
    private _nor = new Float32Array(3 * 4096)
    private _col = new Float32Array(3 * 4096)
    private _n = 0
    private _nm = new Matrix3()

    static base(g: BufferGeometry) {
        const n = g.index ? g.toNonIndexed() : g
        if (!n.attributes.normal) n.computeVertexNormals()
        return {pos: n.attributes.position.array as Float32Array, nor: n.attributes.normal.array as Float32Array}
    }

    private _grow(need: number) {
        if (need <= this._pos.length) return
        let size = this._pos.length
        while (size < need) size *= 2
        for (const k of ['_pos', '_nor', '_col'] as const) {
            const a = new Float32Array(size)
            a.set(this[k])
            this[k] = a
        }
    }

    add(b: {pos: Float32Array, nor: Float32Array}, color: [number, number, number], m: Matrix4) {
        const e = m.elements
        this._nm.getNormalMatrix(m)
        const q = this._nm.elements
        this._grow(this._n + b.pos.length)
        const P = this._pos, N = this._nor, C = this._col
        let o = this._n
        for (let k = 0; k < b.pos.length; k += 3, o += 3) {
            const x = b.pos[k], y = b.pos[k + 1], z = b.pos[k + 2]
            P[o] = e[0] * x + e[4] * y + e[8] * z + e[12]
            P[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]
            P[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]
            const nx = b.nor[k], ny = b.nor[k + 1], nz = b.nor[k + 2]
            const ax = q[0] * nx + q[3] * ny + q[6] * nz, ay = q[1] * nx + q[4] * ny + q[7] * nz, az = q[2] * nx + q[5] * ny + q[8] * nz
            const l = 1 / Math.max(1e-6, Math.sqrt(ax * ax + ay * ay + az * az))
            N[o] = ax * l; N[o + 1] = ay * l; N[o + 2] = az * l
            C[o] = color[0]; C[o + 1] = color[1]; C[o + 2] = color[2]
        }
        this._n = o
    }

    mesh(material: PhysicalMaterial, name: string) {
        const g = new BufferGeometry()
        g.setAttribute('position', new BufferAttribute(this._pos.slice(0, this._n), 3))
        g.setAttribute('normal', new BufferAttribute(this._nor.slice(0, this._n), 3))
        g.setAttribute('color', new BufferAttribute(this._col.slice(0, this._n), 3))
        g.computeBoundingSphere()
        const m = new Mesh(g, material)
        m.name = name
        m.castShadow = true
        m.receiveShadow = true
        return m
    }
}
