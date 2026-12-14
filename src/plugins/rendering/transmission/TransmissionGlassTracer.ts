import {BufferAttribute, BufferGeometry, Camera, DataTexture, FloatType, Material, Matrix3, Mesh, NearestFilter, Object3D, Plane, RGBAFormat} from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {TransmissionMediaTable, transmissionMediumKey} from './TransmissionMediaTable'
import {transmissionGeometryKey} from './TransmissionGeometryKey'

/**
 * The parts of three-mesh-bvh (0.9.5 or newer) that {@link TransmissionGlassTracer} uses. The module itself
 * (`import * as bvh from 'three-mesh-bvh'`, or `await import('three-mesh-bvh')`) fits this type.
 */
export interface TransmissionTracerBVHLib {
    MeshBVH: new (geometry: BufferGeometry, options?: {strategy?: number, targetLeafSize?: number}) => unknown
    MeshBVHUniformStruct: new () => {updateFrom(bvh: any): void, dispose(): void}
    FloatVertexAttributeTexture: new () => DataTexture & {updateFrom(attribute: BufferAttribute): void}
    SAH: number
    /** GLSL: the structs of the shader BVH */
    shaderStructs: string
    /** GLSL: the triangle test and bvhIntersectFirstHit of the shader BVH */
    shaderIntersectFunction: string
}

/**
 * Whether the alpha cut of `material` (`alphaTest`, `alphaHash`: three's alphatest and alphahash chunks) can discard a
 * part of its surface: with a map or an alpha map (their alpha, read per pixel), or an opacity under the cut (all of it).
 * Such a material is not traced ({@link TransmissionGlassTracer.tracesMaterial}): its glass is not met by the rays of the
 * other traced glass, and its own rays leave it at the first surface, as for the meshes the BVH leaves out (instances,
 * skinning, morphs).
 */
export function transmissionAlphaCutDiscards(material: Material): boolean {
    const m = material as Material & {map?: unknown, alphaMap?: unknown}
    const textured = !!m.map || !!m.alphaMap
    if (m.alphaTest > 0 && (textured || m.opacity < m.alphaTest)) return true
    return !!m.alphaHash && (textured || m.opacity < 1)
}

/**
 * Whether `material` moves its vertices with a displacement map (three's displacementmap chunk: a map, and a scale or
 * a bias). Such a material is not traced ({@link TransmissionGlassTracer.tracesMaterial}): the BVH has the positions of
 * the geometry, the render draws the displaced ones.
 */
export function transmissionDisplaces(material: Material): boolean {
    const m = material as Material & {displacementMap?: unknown, displacementScale?: number, displacementBias?: number}
    return !!m.displacementMap && (m.displacementScale !== 0 || !!m.displacementBias)
}

/**
 * The clipping of the renderer that {@link TransmissionGlassTracer.update} takes (a WebGLRenderer fits this type).
 */
export interface TransmissionTracerClipping {
    clippingPlanes: Plane[]
    localClippingEnabled: boolean
}

/**
 * Glass-only ray tracing for the 'traced' refraction model (TransmissionPlugin): one BVH of every glass
 * mesh with that model, in world space, read by the transmission shader (three-mesh-bvh's shader BVH,
 * transmissionRefraction.glsl `transmissionExitTraced`). A pixel of glass refracts at its surface and the shader
 * follows the ray through every glass surface it meets (the inner walls of a vase, a thick bottom, the liquid in a
 * glass, the glass behind), with the index and the absorption of each material, until it leaves all glass; the screen
 * trace of the other models takes it from there.
 *
 * Per vertex, a texture holds the world normal (the face normal for a flat-shaded material) and the material index
 * ({@link normals}); per material, two texels hold
 * the index of refraction and the absorption ({@link media}). Rebuilt only when the glass set, a geometry, a transform
 * or a material changes ({@link update}); a static scene builds once. The clipping planes of the traced materials are
 * in a texture of their own ({@link clipping}), updated on every {@link update}: the shader skips the hits they clip, as
 * the render discards those surfaces.
 *
 * Needs three-mesh-bvh ({@link lib}): given to the constructor or to {@link setLib}. Without it, {@link update} only
 * finds the traced meshes ({@link needsLib}), and the shader cannot trace ({@link ready}).
 */
export class TransmissionGlassTracer {
    /**
     * three-mesh-bvh, see {@link TransmissionTracerBVHLib}.
     */
    lib?: TransmissionTracerBVHLib
    /**
     * The shader BVH (MeshBVHUniformStruct), after the first build.
     */
    bvh?: InstanceType<TransmissionTracerBVHLib['MeshBVHUniformStruct']>
    /**
     * Per vertex of the merged geometry: world normal (xyz) and the material index (w). After the first build.
     */
    normals?: InstanceType<TransmissionTracerBVHLib['FloatVertexAttributeTexture']>
    /**
     * The traced materials: their index (the w of {@link normals}) and their ior and absorption.
     */
    readonly media = new TransmissionMediaTable()
    /**
     * The texture of {@link media}.
     */
    get materials(): DataTexture {
        return this.media.texture
    }
    /**
     * The index of each traced material in {@link materials}.
     */
    get materialIndex(): Map<Material, number> {
        return this.media.index
    }
    /**
     * Per traced material (a row, at its index in {@link materials}): texel 0 (plane count, the count of the first planes
     * that each clip alone, 0, 0), then the planes in world space (normal, constant); a point is clipped by a plane where
     * its signed distance is negative. As three's clipping: the renderer's global planes and the material's own (with
     * `renderer.localClippingEnabled`) each clip alone, except the material's own with `clipIntersection`, which clip
     * only together. Set by {@link update} when given the renderer.
     */
    clipping = clippingTexture(1, 1)
    /**
     * Whether a traced material has a clipping plane ({@link clipping}): the shader tests its hits then.
     */
    clipped = false
    /**
     * The glass meshes of the current BVH and their triangle count.
     */
    meshCount = 0
    triangleCount = 0
    /**
     * Whether a material is traced: set by TransmissionPlugin (transmissive, 'traced' model).
     */
    isTracedMaterial: (material: Material) => boolean = () => false

    /**
     * True when the last {@link update} found traced glass but there is no {@link lib} to build its BVH.
     */
    needsLib = false

    private _key = ''
    private _clippingKey = ''
    private _meshes: Mesh[] = []
    private readonly _meshSet = new Set<Object3D>()

    constructor(lib?: TransmissionTracerBVHLib) {
        if (lib) this.setLib(lib)
    }

    /**
     * Sets three-mesh-bvh; the BVH is built on the next {@link update}.
     */
    setLib(lib: TransmissionTracerBVHLib): void {
        if (this.lib === lib) return
        this.lib = lib
        this._key = ''
    }

    /**
     * True when the shader can read the BVH: it was built ({@link bvh}, {@link normals}).
     */
    get ready(): boolean {
        return !!this.bvh && !!this.normals
    }

    /**
     * Whether the BVH has the surfaces of `material`: visible (as the passes draw only visible materials), with no alpha
     * cut that discards a part of its surface ({@link transmissionAlphaCutDiscards}: the BVH has whole triangles, the
     * shader does not read the material's alpha), no displacement ({@link transmissionDisplaces}), and
     * {@link isTracedMaterial}.
     */
    tracesMaterial(material: Material | undefined): boolean {
        return !!material && material.visible && !transmissionAlphaCutDiscards(material) && !transmissionDisplaces(material) &&
            this.isTracedMaterial(material)
    }

    /**
     * Whether `object` is in the BVH the shader reads (the meshes of the last {@link update}, when {@link ready}).
     */
    traces(object: Object3D): boolean {
        return this.ready && this._meshSet.has(object)
    }

    /**
     * Rebuilds the BVH when the traced meshes of `scene` (visible, on the layers of `camera`, the camera of the render, with a
     * traced material), their geometry, their world transforms or their materials changed, and sets {@link clipping} from
     * the clipping of `renderer` (the renderer of the render, without it: none) and of the materials. Returns whether
     * there is any traced glass.
     */
    update(scene: Object3D, camera: Camera, renderer?: TransmissionTracerClipping): boolean {
        this._meshes.length = 0
        scene.traverseVisible(o => {
            const m = o as Mesh
            // as the render: a mesh on no layer of the camera is not drawn, and its glass is not met
            if (!m.isMesh || !m.geometry?.attributes.position || !m.layers.test(camera.layers)) return
            // the BVH is of the static geometry: instances, batches, skinning and morphs are not traced (their rays leave
            // the glass at the first surface, as 'thin' after one refraction)
            const d = m as Mesh & {isInstancedMesh?: boolean, isBatchedMesh?: boolean, isSkinnedMesh?: boolean}
            if (d.isInstancedMesh || d.isBatchedMesh || d.isSkinnedMesh || m.geometry.morphAttributes.position) return
            const mats = Array.isArray(m.material) ? m.material : [m.material]
            if (mats.some(mat => this.tracesMaterial(mat))) this._meshes.push(m)
        })
        this._meshSet.clear()
        for (const m of this._meshes) this._meshSet.add(m)
        // this runs before the render updates the world matrices (an animation moved the mesh since the last frame)
        for (const m of this._meshes) m.updateWorldMatrix(true, false)
        const key = this._meshes.map(m => {
            const mats = Array.isArray(m.material) ? m.material : [m.material]
            // which materials are traced too: on a mesh with several, another one can start or stop being traced. A
            // material array ('[') draws the groups only, a single material the whole geometry: [mat] is not mat
            return m.uuid + ':' + transmissionGeometryKey(m.geometry) + (Array.isArray(m.material) ? '[' : '') + ':' +
                m.matrixWorld.elements.map(e => e.toFixed(6)).join(',') + ':' +
                mats.map(mat => mat ? (this.tracesMaterial(mat) ? 't' : '-') + ((mat as any).flatShading ? 'f' : '') + transmissionMediumKey(mat) : '').join('/')
        }).join('|')
        this.needsLib = !this.lib && this._meshes.length > 0
        if (!this.lib) return false
        if (key !== this._key) {
            this._key = key
            this._build()
        }
        this._updateClipping(renderer)
        return this._meshes.length > 0
    }

    // the planes of each traced material in world space, as three clips (WebGLClipping): the global planes and the
    // material's own each clip alone, or the material's own only together with clipIntersection
    private _updateClipping(renderer?: TransmissionTracerClipping) {
        const global = renderer?.clippingPlanes ?? []
        const local = renderer?.localClippingEnabled === true
        const rows: {planes: Plane[], alone: number}[] = []
        for (const [mat, i] of this.materialIndex) {
            const own = local && mat.clippingPlanes ? mat.clippingPlanes : []
            const intersection = mat.clipIntersection && own.length > 0
            rows[i] = {planes: [...global, ...own], alone: global.length + (intersection ? 0 : own.length)}
        }
        const width = 1 + Math.max(0, ...rows.map(r => r?.planes.length ?? 0))
        const height = Math.max(1, rows.length)
        const data = new Float32Array(width * height * 4)
        rows.forEach((r, i) => {
            if (!r) return
            data[i * width * 4] = r.planes.length
            data[i * width * 4 + 1] = r.alone
            r.planes.forEach((p, k) => {
                const o = (i * width + 1 + k) * 4
                data[o] = p.normal.x; data[o + 1] = p.normal.y; data[o + 2] = p.normal.z; data[o + 3] = p.constant
            })
        })
        this.clipped = width > 1
        const key = width + ':' + data.join(',')
        if (key === this._clippingKey) return
        this._clippingKey = key
        if (this.clipping.image.width !== width || this.clipping.image.height !== height) {
            this.clipping.dispose()
            this.clipping = clippingTexture(width, height)
        }
        const texels = this.clipping.image.data as unknown as Float32Array
        texels.set(data)
        this.clipping.needsUpdate = true
    }

    private _build() {
        const lib = this.lib
        if (!lib) return
        this.bvh ??= new lib.MeshBVHUniformStruct()
        this.normals ??= new lib.FloatVertexAttributeTexture()
        // the traced materials in the order they are met (the indices in the geometry)
        const traced: Material[] = []
        for (const mesh of this._meshes) {
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
            for (const mat of mats) if (this.tracesMaterial(mat)) traced.push(mat)
        }
        this.media.update(traced)
        const parts: BufferGeometry[] = []
        const normalMatrix = new Matrix3()
        for (const mesh of this._meshes) {
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
            const src = mesh.geometry
            // as WebGLRenderer: a material array draws the groups only (none: nothing), a single material the whole geometry
            const groups = Array.isArray(mesh.material) ? src.groups : [{start: 0, count: src.index ? src.index.count : src.attributes.position.count, materialIndex: 0}]
            normalMatrix.getNormalMatrix(mesh.matrixWorld)
            // a mirrored transform (negative determinant) turns the triangles inside out in world space: their winding
            // is reversed again, as the shader tells entering from leaving by the side of the hit face
            const mirrored = mesh.matrixWorld.determinant() < 0
            // without normals: the vertex normals of the source triangles (its index), before the groups take their part
            let normal = src.attributes.normal
            if (!normal) {
                const withNormals = new BufferGeometry()
                withNormals.setAttribute('position', src.attributes.position)
                if (src.index) withNormals.setIndex(src.index)
                withNormals.computeVertexNormals()
                normal = withNormals.attributes.normal
            }
            for (const group of groups) {
                const mat = mats[group.materialIndex ?? 0]
                if (!this.tracesMaterial(mat)) continue
                let g = new BufferGeometry()
                g.setAttribute('position', src.attributes.position.clone())
                g.setAttribute('normal', normal.clone())
                // the triangles the renderer draws: the group within the draw range (WebGLRenderer.renderBufferDirect)
                const start = Math.max(group.start, src.drawRange.start, 0)
                const end = Math.min(group.start + group.count, src.drawRange.start + src.drawRange.count,
                    src.index ? src.index.count : src.attributes.position.count)
                if (end <= start) continue
                const indices = src.index ? Array.from({length: end - start}, (_, i) => src.index!.getX(start + i)) :
                    Array.from({length: end - start}, (_, i) => start + i)
                if (mirrored) for (let i = 0; i + 2 < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]]
                g.setIndex(indices)
                g.applyMatrix4(mesh.matrixWorld) // positions and normals to world space
                if ((mat as any).flatShading) {
                    // flat shaded: the face normals, as the material shades it (FLAT_SHADED), from the world winding
                    // (outward: a mirrored mesh's is reversed above)
                    const faces = g.toNonIndexed()
                    g.dispose()
                    faces.computeVertexNormals()
                    faces.setIndex(Array.from({length: faces.attributes.position.count}, (_, i) => i))
                    g = faces
                }
                const n = g.attributes.normal, count = n.count
                const data = new Float32Array(count * 4), index = this.materialIndex.get(mat)!
                for (let i = 0; i < count; i++) {
                    data[i * 4] = n.getX(i); data[i * 4 + 1] = n.getY(i); data[i * 4 + 2] = n.getZ(i); data[i * 4 + 3] = index
                }
                g.setAttribute('traceData', new BufferAttribute(data, 4))
                g.deleteAttribute('normal')
                parts.push(g)
            }
        }
        this.meshCount = this._meshes.length
        if (!parts.length) { this._clearBVH(); return }
        const merged = mergeGeometries(parts)
        parts.forEach(p => p.dispose())
        if (!merged) { this._clearBVH(); return }
        this.triangleCount = merged.index!.count / 3
        // SAH: the glass meshes are few and detailed; the tracer walks the tree up to TRANSMISSION_TRACE_BOUNCES times a pixel.
        // targetLeafSize is the name from 0.9.11 (maxLeafTris before, deprecated); older versions use their default
        const bvh = new lib.MeshBVH(merged, {strategy: lib.SAH, targetLeafSize: 4})
        this.bvh.updateFrom(bvh)
        this.normals.updateFrom(merged.attributes.traceData as BufferAttribute)
        merged.dispose()
    }

    // No traced triangles: the uploaded BVH and normals are released (not {@link ready}), so no shader traces the
    // surfaces of a build before; made again by the next build.
    private _clearBVH() {
        this.bvh?.dispose()
        this.normals?.dispose()
        this.bvh = undefined
        this.normals = undefined
        this.triangleCount = 0
    }

    dispose(): void {
        this._clearBVH()
        this.media.dispose()
        this.clipping.dispose()
        this.clipped = false
        this._key = ''
        this._clippingKey = ''
    }
}

function clippingTexture(width: number, height: number) {
    const texture = new DataTexture(new Float32Array(width * height * 4), width, height, RGBAFormat, FloatType)
    texture.minFilter = texture.magFilter = NearestFilter
    return texture
}
