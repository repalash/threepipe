import {BufferAttribute, BufferGeometry, DataTexture, InterleavedBuffer, InterleavedBufferAttribute, Material, Matrix3, Mesh, Object3D} from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {TransmissionMediaTable, transmissionMediumKey} from './TransmissionMediaTable'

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
 * Glass-only ray tracing for the 'traced' refraction model (TransmissionPlugin): one BVH of every glass
 * mesh with that model, in world space, read by the transmission shader (three-mesh-bvh's shader BVH,
 * transmissionRefraction.glsl `transmissionExitTraced`). A pixel of glass refracts at its surface and the shader
 * follows the ray through every glass surface it meets (the inner walls of a vase, a thick bottom, the liquid in a
 * glass, the glass behind), with the index and the absorption of each material, until it leaves all glass; the screen
 * trace of the other models takes it from there.
 *
 * Per vertex, a texture holds the world normal and the material index ({@link normals}); per material, two texels hold
 * the index of refraction and the absorption ({@link media}). Rebuilt only when the glass set, a geometry, a transform
 * or a material changes ({@link update}); a static scene builds once.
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
    // an id for each buffer attribute seen: a replaced index, position or normal buffer changes the key
    private readonly _attributeIds = new WeakMap<BufferAttribute | InterleavedBuffer, number>()
    private _nextAttributeId = 0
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
     * Whether the BVH has the surfaces of `material`: visible (as the passes draw only visible materials) and
     * {@link isTracedMaterial}.
     */
    tracesMaterial(material: Material | undefined): boolean {
        return !!material && material.visible && this.isTracedMaterial(material)
    }

    /**
     * Whether `object` is in the BVH the shader reads (the meshes of the last {@link update}, when {@link ready}).
     */
    traces(object: Object3D): boolean {
        return this.ready && this._meshSet.has(object)
    }

    // what the BVH reads of a geometry: its buffers (which and their versions), groups and draw range
    private _geometryKey(geometry: BufferGeometry): string {
        const attribute = (a: BufferAttribute | InterleavedBufferAttribute | null | undefined) => {
            if (!a) return '-'
            const data = (a as InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as InterleavedBufferAttribute).data : a as BufferAttribute
            let id = this._attributeIds.get(data)
            if (id === undefined) this._attributeIds.set(data, id = this._nextAttributeId++)
            return id + '.' + data.version
        }
        const range = geometry.drawRange
        return geometry.uuid + ':' + attribute(geometry.index) + ',' + attribute(geometry.attributes.position) + ',' +
            attribute(geometry.attributes.normal) + ':' + geometry.groups.map(g => g.start + '+' + g.count + '>' + (g.materialIndex ?? 0)).join(',') +
            ':' + range.start + '+' + range.count
    }

    /**
     * Rebuilds the BVH when the traced meshes of `scene` (visible, with a traced material), their geometry, their world
     * transforms or their materials changed. Returns whether there is any traced glass.
     */
    update(scene: Object3D): boolean {
        this._meshes.length = 0
        scene.traverseVisible(o => {
            const m = o as Mesh
            if (!m.isMesh || !m.geometry?.attributes.position) return
            // the BVH is of the static geometry: instances, skinning and morphs are not traced (their rays leave the
            // glass at the first surface, as 'thin' after one refraction)
            if ((m as any).isInstancedMesh || (m as any).isSkinnedMesh || m.geometry.morphAttributes.position) return
            const mats = Array.isArray(m.material) ? m.material : [m.material]
            if (mats.some(mat => this.tracesMaterial(mat))) this._meshes.push(m)
        })
        this._meshSet.clear()
        for (const m of this._meshes) this._meshSet.add(m)
        // this runs before the render updates the world matrices (an animation moved the mesh since the last frame)
        for (const m of this._meshes) m.updateWorldMatrix(true, false)
        const key = this._meshes.map(m => {
            const mats = Array.isArray(m.material) ? m.material : [m.material]
            // which materials are traced too: on a mesh with several, another one can start or stop being traced
            return m.uuid + ':' + this._geometryKey(m.geometry) + ':' +
                m.matrixWorld.elements.map(e => e.toFixed(6)).join(',') + ':' +
                mats.map(mat => mat ? (this.tracesMaterial(mat) ? 't' : '-') + transmissionMediumKey(mat) : '').join('/')
        }).join('|')
        this.needsLib = !this.lib && this._meshes.length > 0
        if (!this.lib) return false
        if (key === this._key) return this._meshes.length > 0
        this._key = key
        this._build()
        return this._meshes.length > 0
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
            const groups = src.groups.length && Array.isArray(mesh.material) ? src.groups : [{start: 0, count: src.index ? src.index.count : src.attributes.position.count, materialIndex: 0}]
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
                const g = new BufferGeometry()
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
        if (!parts.length) { this.triangleCount = 0; return }
        const merged = mergeGeometries(parts)
        parts.forEach(p => p.dispose())
        if (!merged) { this.triangleCount = 0; return }
        this.triangleCount = merged.index!.count / 3
        // SAH: the glass meshes are few and detailed; the tracer walks the tree up to TRANSMISSION_TRACE_BOUNCES times a pixel.
        // targetLeafSize is the name from 0.9.11 (maxLeafTris before, deprecated); older versions use their default
        const bvh = new lib.MeshBVH(merged, {strategy: lib.SAH, targetLeafSize: 4})
        this.bvh.updateFrom(bvh)
        this.normals.updateFrom(merged.attributes.traceData as BufferAttribute)
        merged.dispose()
    }

    dispose(): void {
        this.bvh?.dispose()
        this.normals?.dispose()
        // made again by the next build
        this.bvh = undefined
        this.normals = undefined
        this.media.dispose()
        this._key = ''
    }
}
