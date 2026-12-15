import {Box2, Box3, BufferAttribute, BufferGeometry, Camera, Frustum, InterleavedBufferAttribute, Material, Matrix4, Object3D, Plane, Ray, SkinnedMesh, Sphere, Vector2, Vector3, Vector4} from 'three'
import {ConvexHull} from 'three/examples/jsm/math/ConvexHull.js'
import {transmissionGeometryKey} from './TransmissionGeometryKey'
import {displacementReach} from './TransmissionDisplacement'
import {transmissionDisplaces, type TransmissionTracerClipping} from './TransmissionGlassTracer'

/**
 * The order and the screen rectangles of the transmissive objects for the sorted transmission render of ExtendedRenderPass
 * (TransmissionPlugin.sortedTransmission): the objects are drawn one after the other, farthest first, and each one
 * samples the scene with the glass drawn before it (a refreshed copy), so a liquid in a glass and a glass behind
 * another are seen through the glass in front.
 *
 * The distance of an object is the distance from the camera to the nearest point of its bounding sphere: a liquid
 * inside a glass is nearer to its centre than the glass but its sphere is smaller, so it is drawn first (three's
 * order, the distance of the object's origin, has no order for the two).
 * Valid between {@link begin} and the end of the render; the caches are per frame.
 *
 * Each object is drawn over the scene as if it were in air, so an object inside another one (ice in water) gets the
 * medium around it from {@link outerIorOf}: the refraction at its surfaces is by the ratio of the two indices (ice in
 * water bends light by 1.31 / 1.333, almost not at all), and the outer object refracts it again when it is drawn.
 */
export class TransmissionSorter {
    private readonly _near = new Map<Object3D, number>()
    private readonly _posed = new Map<Object3D, Sphere>()
    private readonly _rects = new Map<Object3D, Box2>()
    private readonly _drawn: Box2[] = []
    private readonly _drawnObjects: Object3D[] = []
    private _objects: Object3D[] = []
    private readonly _projScreen = new Matrix4()
    private readonly _cameraPosition = new Vector3()
    private readonly _cameraDirection = new Vector3()
    private _orthographic = false

    private _containers = new Map<Object3D, Object3D | undefined>()
    private _containersKey = ''

    /**
     * Starts a frame: clears the caches and the rectangles drawn, and finds the objects of `scene` that contain
     * another one ({@link outerIorOf}) when the transmissive objects or their transforms changed.
     * `isVolume`: whether a material is a transmissive volume that can contain another object (thickness > 0).
     * `groupOf`: the objects whose rays pass through each other share a group ({@link groupOf}); undefined for none.
     * `clipping`: the clipping of the renderer (a WebGLRenderer fits); a volume does not contain an object where its
     * clipping cuts it away. Undefined: none.
     */
    begin(camera: Camera, scene: Object3D, isVolume: (material: Material) => boolean, groupOf?: (object: Object3D) => string | undefined,
        clipping?: TransmissionTracerClipping): void {
        this._near.clear()
        this._posed.clear()
        this._rects.clear()
        this._groups.clear()
        this._drawn.length = 0
        this._drawnObjects.length = 0
        this.refreshedObjects.length = 0
        camera.updateMatrixWorld()
        this._projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        this._cameraPosition.setFromMatrixPosition(camera.matrixWorld)
        camera.getWorldDirection(this._cameraDirection)
        this._orthographic = !!(camera as any).isOrthographicCamera
        const objects: Object3D[] = []
        collectTransmissive(scene, camera, objects)
        if (groupOf) for (const o of objects) {
            const group = groupOf(o)
            if (group !== undefined) this._groups.set(o, group)
        }
        // an instanced or batched mesh is drawn where its instances are: the bounds of all of them (in the mesh's space),
        // once a frame. A skinned mesh is drawn in its pose: its sphere in the current pose, for the distance, as three's
        // SkinnedMesh.computeBoundingSphere (its vertices skinned on the CPU) but kept here, so a boundingSphere set on the
        // mesh (for culling) stays; its rectangle is the whole screen ({@link rectOf})
        for (const o of objects) {
            const mesh = o as any
            if (hasOwnBounds(mesh)) {
                mesh.computeBoundingBox()
                mesh.computeBoundingSphere()
            } else if (mesh.isSkinnedMesh) this._posed.set(mesh, posedSphere(mesh, new Sphere()))
        }
        this._updateContainers(objects, isVolume, clipping)
        // the layers of the objects three draws (frustum culled as three)
        this._frustum.setFromProjectionMatrix(this._projScreen)
        this._objects = objects.filter(o => !o.frustumCulled || this._frustum.intersectsObject(o))
        this._updateLayers(this._objects)
    }

    /**
     * The transmissive objects three draws in this frame (visible, in the camera's layers, frustum culled as three).
     */
    get objects(): readonly Object3D[] {
        return this._objects
    }

    /**
     * The objects drawn since the refresh before the last one {@link refreshRect} returned: the glass the last refresh
     * added to the scene.
     */
    readonly refreshedObjects: Object3D[] = []

    /**
     * The layer of `object` in this frame: 0 for an object with no farther object overlapping it on the screen, else
     * one more than the highest layer of those. The objects of a layer do not overlap, so they are drawn without a
     * refresh between them and their back faces fit in one target; the layers are drawn in order (glass behind glass,
     * a liquid in a glass, ice in the liquid: 0, 1, 2), so the chain is made again only between layers.
     */
    layerOf(object: Object3D): number {
        return this._layers.get(object) ?? 0
    }

    /**
     * The number of layers in this frame ({@link layerOf}).
     */
    get layerCount(): number {
        return this._layerCount
    }

    /**
     * The group of `object` in this frame: the objects of a group follow the ray through each other in their shader (the
     * 'traced' glass of the BVH, the 'peeled' glass of the layers), so one is not refreshed into the scene another one
     * samples, which would count it twice: two of a group overlapping on the screen are in the same layer
     * ({@link layerOf}), and one drawn after another does not refresh ({@link refreshRect}). Glass of another group, or
     * of none, between them still refreshes (and the refresh has all the glass drawn so far).
     */
    groupOf(object: Object3D): string | undefined {
        return this._groups.get(object)
    }

    // whether the rays of `a` pass through `b` (the same group)
    private _sameGroup(a: Object3D, b: Object3D): boolean {
        const group = this._groups.get(a)
        return group !== undefined && group === this._groups.get(b)
    }

    private readonly _groups = new Map<Object3D, string>()
    private readonly _frustum = new Frustum()
    private readonly _layers = new Map<Object3D, number>()
    private _layerCount = 0

    private _updateLayers(objects: Object3D[]) {
        this._layers.clear()
        this._layerCount = 0
        const sorted = objects.slice().sort((a, b) => this.nearDistanceOf(b) - this.nearDistanceOf(a))
        for (let i = 0; i < sorted.length; i++) {
            const rect = this.rectOf(sorted[i])
            let layer = 0
            for (let j = 0; j < i; j++) {
                const l = this._layers.get(sorted[j])!
                if (l >= layer && !this._sameGroup(sorted[i], sorted[j]) && this.rectOf(sorted[j]).intersectsBox(rect)) layer = l + 1
            }
            this._layers.set(sorted[i], layer)
            this._layerCount = Math.max(this._layerCount, layer + 1)
        }
    }

    /**
     * The index of refraction of the medium around `object`: the ior of the smallest transmissive volume that contains
     * the centre of its bounding sphere and is larger than it (a liquid in a glass is in the hollow of the glass, not
     * in its walls, so it is in air), 1 when there is none.
     */
    outerIorOf(object: Object3D): number {
        const container = this._containers.get(object)
        const material = container ? volumeMaterialOf(container, this._isVolume) : undefined
        return (material as any)?.ior ?? 1
    }

    private _isVolume: (material: Material) => boolean = () => false

    // The containment only changes with the objects, their geometry (its buffers and topology: transmissionGeometryKey),
    // their transforms (and instances, the pose of a skinned mesh, the reach of a displacement: what moves their
    // spheres), which ones are volumes and the clipping (not the camera): it is found again only then. A centre is inside a closed mesh when the rays from it cross the mesh an odd number of times, and not cut away
    // there by the clipping of the volume's material. An instanced or batched mesh is not a container (the test is of the
    // base geometry).
    private _updateContainers(objects: Object3D[], isVolume: (material: Material) => boolean, clipping?: TransmissionTracerClipping) {
        this._isVolume = isVolume
        const local = !!clipping?.localClippingEnabled
        const global = clipping?.clippingPlanes ?? []
        const key = planesKey(global) + (local ? 'l' : '') + '|' + objects.map(o => {
            const mesh = o as any
            // which materials are volumes: with several, the surfaces of the groups of the others are not walls. A
            // material array ('[') has walls in its groups only, a single material in the whole geometry: [mat] is not mat
            const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as (Material | undefined)[]
            return o.uuid + transmissionGeometryKey(mesh.geometry) + (Array.isArray(mesh.material) ? '[' : '') + mats.map(m => m && wallOf(m, isVolume) ?
                'v' + (transmissionDisplaces(m) ? 'd' : '') + (local && m.clippingPlanes?.length ? (m.clipIntersection ? 'i' : 'u') + planesKey(m.clippingPlanes) : '') : '-').join('') +
                (mesh.isInstancedMesh ? mesh.instanceMatrix.version + '.' + mesh.count : '') +
                (mesh.isBatchedMesh ? sphereKey(mesh.boundingSphere) : '') + (mesh.isSkinnedMesh ? sphereKey(this._posed.get(o)) : '') +
                'r' + displacementReach(o) + ':' + o.matrixWorld.elements.join(',')
        }).join(';')
        if (key === this._containersKey) return
        this._containersKey = key
        this._containers.clear()
        // a mesh of instances, and one the GPU deforms (skinned, morphed, walls with a displacement map), as the tracer:
        // its position buffer is not its shape, so it contains nothing
        const volumes = objects.filter(o => !hasOwnBounds(o) && !deformed(o, isVolume) && volumeMaterialOf(o, isVolume))
        for (const object of objects) {
            const sphere = this._worldSphere(object)
            if (!sphere) continue
            const center = sphere.center.clone()
            const radius = sphere.radius
            let best: Object3D | undefined
            let bestRadius = Infinity
            for (const volume of volumes) {
                if (volume === object) continue
                const s = this._worldSphere(volume)
                if (!s || s.radius <= radius || s.radius >= bestRadius || !s.containsPoint(center)) continue
                const r = s.radius
                if (isInsideMesh(volume, center, isVolume) && keptAt(volume, center, isVolume, global, local)) {
                    best = volume
                    bestRadius = r
                }
            }
            this._containers.set(object, best)
        }
    }

    /**
     * The sort of three's transmissive list (WebGLRenderer.setTransparentSort): groupOrder, then renderOrder as three,
     * then the layer ({@link layerOf}), then the farthest object first ({@link nearDistanceOf}), then the id.
     */
    readonly sort = (a: RenderItem, b: RenderItem): number => {
        if (a.groupOrder !== b.groupOrder) return a.groupOrder - b.groupOrder
        if (a.renderOrder !== b.renderOrder) return a.renderOrder - b.renderOrder
        const layer = this.layerOf(a.object) - this.layerOf(b.object)
        if (layer !== 0) return layer
        const d = this.nearDistanceOf(b.object) - this.nearDistanceOf(a.object)
        return d !== 0 ? d : a.id - b.id
    }

    /**
     * The part of the screen to refresh before `object` is drawn, in uv (0 to 1), or undefined: when its rectangle
     * overlaps one of the objects drawn since the last refresh (but those of its group, {@link groupOf}), the union of
     * those (the only pixels that changed). Then records `object` as drawn (after the refresh, when there is one).
     * Undefined for the next material groups of an object drawn since the last refresh (each group is a draw).
     */
    refreshRect(object: Object3D): Box2 | undefined {
        const rect = this.rectOf(object)
        let dirty: Box2 | undefined
        // another material group of an object drawn since the last refresh (one draw per group): nothing new to add
        if (this._drawnObjects.includes(object)) return undefined
        // glass of the same group is met by the ray of `object` itself ({@link groupOf})
        if (this._drawn.some((r, i) => !this._sameGroup(object, this._drawnObjects[i]) && r.intersectsBox(rect))) {
            dirty = this._dirty.makeEmpty()
            for (const r of this._drawn) dirty.union(r)
            // NDC to uv
            dirty.min.addScalar(1).multiplyScalar(0.5)
            dirty.max.addScalar(1).multiplyScalar(0.5)
            this._drawn.length = 0
            this.refreshedObjects.length = 0
            this.refreshedObjects.push(...this._drawnObjects)
            this._drawnObjects.length = 0
        }
        this._drawn.push(rect)
        this._drawnObjects.push(object)
        return dirty
    }

    private readonly _dirty = new Box2()

    /**
     * The distance from the camera to the nearest point of the bounding sphere of `object` (0 inside it). For an
     * orthographic camera, the depth of that point along the view direction (the rays are parallel: an object to the
     * side is not farther), negative in front of the camera plane.
     */
    nearDistanceOf(object: Object3D): number {
        let d = this._near.get(object)
        if (d === undefined) {
            const sphere = this._worldSphere(object)
            d = !sphere ? 0 : this._orthographic
                ? tempVec3.subVectors(sphere.center, this._cameraPosition).dot(this._cameraDirection) - sphere.radius
                : Math.max(0, sphere.center.distanceTo(this._cameraPosition) - sphere.radius)
            this._near.set(object, d)
        }
        return d
    }

    /**
     * The rectangle of `object` on the screen, in NDC (-1 to 1): the projection of the convex hull of its vertices
     * ({@link transmissionHullPoints}: as tight as the mesh's own outline, so glass next to glass does not count as
     * overlapping), else of its bounding box (an instanced or batched mesh: of all its instances; a displaced one: grown
     * by the reach of its displacement); the whole screen when it crosses the camera plane, or with skinning or morph
     * targets.
     */
    rectOf(object: Object3D): Box2 {
        let rect = this._rects.get(object)
        if (!rect) {
            rect = new Box2()
            const geometry = (object as any).geometry as BufferGeometry | undefined
            if (geometry && !geometry.boundingBox) geometry.computeBoundingBox()
            const o = object as any
            const ownBox: Box3 | null | undefined = hasOwnBounds(o) ? o.boundingBox : geometry?.boundingBox
            // skinning and morph targets move the vertices out of the box of the geometry: the whole screen
            if (!ownBox || o.isSkinnedMesh || o.morphTargetInfluences?.length) rect.set(fullMin, fullMax)
            else {
                tempMatrix.multiplyMatrices(this._projScreen, object.matrixWorld)
                const reach = displacementReach(object)
                // the hull is of the vertices of the geometry: not of all the instances, nor of the displaced surface
                const hull = !hasOwnBounds(o) && reach === 0 && geometry ? transmissionHullPoints(geometry) : undefined
                if (hull) {
                    for (let i = 0; i < hull.length; i += 3) {
                        tempVec4.set(hull[i], hull[i + 1], hull[i + 2], 1).applyMatrix4(tempMatrix)
                        if (tempVec4.w <= 0) {
                            rect.set(fullMin, fullMax)
                            break
                        }
                        rect.expandByPoint(tempVec2.set(tempVec4.x / tempVec4.w, tempVec4.y / tempVec4.w))
                    }
                } else {
                    const box = tempBox.copy(ownBox).expandByScalar(reach)
                    for (let i = 0; i < 8; i++) {
                        tempVec4.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z, 1)
                            .applyMatrix4(tempMatrix)
                        if (tempVec4.w <= 0) {
                            rect.set(fullMin, fullMax)
                            break
                        }
                        rect.expandByPoint(tempVec2.set(tempVec4.x / tempVec4.w, tempVec4.y / tempVec4.w))
                    }
                }
            }
            this._rects.set(object, rect)
        }
        return rect
    }

    // the bounding sphere of `object` in world space: of all its instances for an instanced or batched mesh, in its
    // pose for a skinned mesh (begin computes both), grown by the reach of its displacement
    private _worldSphere(object: Object3D): Sphere | undefined {
        const o = object as any
        const geometry = o.geometry
        if (!geometry) return undefined
        const own = hasOwnBounds(o)
        const posed = this._posed.get(object)
        if (!own && !posed && !geometry.boundingSphere) geometry.computeBoundingSphere()
        const sphere: Sphere | null | undefined = posed ?? (own ? o.boundingSphere : geometry.boundingSphere)
        if (!sphere) return undefined
        tempSphere.copy(sphere)
        tempSphere.radius += displacementReach(object)
        return tempSphere.applyMatrix4(object.matrixWorld)
    }
}

// An instanced or batched mesh: its own bounds (computeBoundingBox, computeBoundingSphere) are of all its instances, the
// bounds of its geometry are of one instance (instanced) or of the untransformed geometries (batched).
function deformed(object: Object3D, isVolume: (material: Material) => boolean): boolean {
    const o = object as Object3D & {isSkinnedMesh?: boolean, geometry?: BufferGeometry, material?: Material | Material[]}
    if (o.isSkinnedMesh || o.geometry?.morphAttributes.position) return true
    return transmissionDrawnMaterials(o).some(m => wallOf(m, isVolume) && transmissionDisplaces(m))
}

// the bounding sphere of a skinned mesh in its current pose, in the mesh's space (three's SkinnedMesh.computeBoundingSphere)
function posedSphere(mesh: SkinnedMesh, target: Sphere): Sphere {
    target.makeEmpty()
    const position = mesh.geometry.getAttribute('position')
    for (let i = 0; i < position.count; i++) target.expandByPoint(mesh.getVertexPosition(i, tempVec3))
    return target
}

function hasOwnBounds(object: Object3D): boolean {
    const o = object as Object3D & {isInstancedMesh?: boolean, isBatchedMesh?: boolean}
    return !!o.isInstancedMesh || !!o.isBatchedMesh
}

// some point is off the line through the first point and the one farthest from it, by more than a millionth of their distance
function offOneLine(vertices: Vector3[]): boolean {
    const a = vertices[0]
    let b = a, far = 0
    for (const v of vertices) {
        const d = v.distanceToSquared(a)
        if (d > far) {
            far = d
            b = v
        }
    }
    if (!(far > 0)) return false
    const ab = new Vector3().subVectors(b, a)
    const ap = new Vector3()
    let off = 0 // |ab|² times the squared distance to the line
    for (const v of vertices) off = Math.max(off, ap.subVectors(v, a).cross(ab).lengthSq())
    return off > 1e-12 * far * far
}

const hulls = new WeakMap<BufferGeometry, {attribute: BufferAttribute | InterleavedBufferAttribute, version: number, points: Float32Array | undefined}>()

/**
 * The vertices of the convex hull of the positions of `geometry` (x, y, z, in the geometry's space; three's
 * ConvexHull), for the screen rectangle of an object in the sorted transmission render (TransmissionSorter.rectOf):
 * its projection is as tight as the outline of the mesh, where the box of a round object reaches out at its corners.
 * Kept per geometry until its positions change. Undefined when there is no hull: fewer than four points, all in one
 * plane, or positions only on the GPU (GLBufferAttribute); the rectangle of the box is used then.
 */
export function transmissionHullPoints(geometry: BufferGeometry): Float32Array | undefined {
    const attribute = geometry.getAttribute('position') as BufferAttribute | InterleavedBufferAttribute | undefined
    // positions only on the GPU (GLBufferAttribute) have no values to read: no hull, the box is used
    if (!attribute || (attribute as {isGLBufferAttribute?: boolean}).isGLBufferAttribute) return undefined
    const version = (attribute as InterleavedBufferAttribute).isInterleavedBufferAttribute ? (attribute as InterleavedBufferAttribute).data.version : (attribute as BufferAttribute).version
    const cached = hulls.get(geometry)
    if (cached && cached.attribute === attribute && cached.version === version) return cached.points
    const vertices: Vector3[] = []
    for (let i = 0; i < attribute.count; i++) vertices.push(new Vector3().fromBufferAttribute(attribute, i))
    // points on one line, or all at one point: three's QuickHull throws (no point is off its first line), no hull
    if (vertices.length < 4 || !offOneLine(vertices)) {
        hulls.set(geometry, {attribute, version, points: undefined})
        return undefined
    }
    const hull = new ConvexHull().setFromPoints(vertices)
    // points in one plane: QuickHull starts from a flat tetrahedron whose faces have an area, and adds no point to it,
    // so its vertices can miss a corner. No hull when its volume (divergence theorem: the sum of area * the signed
    // distance of each face to the origin, / 3) is none for its area: thinner than a millionth of its size.
    let volume = 0, area = 0
    for (const face of hull.faces) {
        volume += face.area * face.constant / 3
        area += face.area
    }
    const unique = new Set<Vector3>()
    for (const face of hull.faces) {
        if (!(3 * volume > 1e-6 * area * Math.sqrt(area))) break
        let edge = face.edge
        do {
            unique.add(edge.head().point)
            edge = edge.next
        } while (edge !== face.edge)
    }
    let points: Float32Array | undefined
    if (unique.size >= 4) {
        points = new Float32Array(unique.size * 3)
        let i = 0
        for (const p of unique) {
            points[i++] = p.x
            points[i++] = p.y
            points[i++] = p.z
        }
    }
    hulls.set(geometry, {attribute, version, points})
    return points
}

// the bounds of the instances of a batched mesh in the key of the containers: they change with the instances
function sphereKey(sphere: Sphere | null | undefined): string {
    return sphere ? sphere.center.toArray().join(',') + ',' + sphere.radius : ''
}

// The visible transmissive meshes (visibility and layers as three, not the frustum: a container can be out of view).
function collectTransmissive(object: Object3D, camera: Camera, out: Object3D[]) {
    if (!object.visible) return
    const o = object as any
    if (o.isMesh && o.geometry && object.layers.test(camera.layers)) {
        const material = o.material as Material | Material[] | undefined
        if (material && (Array.isArray(material) ? material : [material]).some(m => m.visible && (m as any).transmission > 0)) out.push(object)
    }
    for (const child of object.children) collectTransmissive(child, camera, out)
}

/**
 * The materials the renderer draws `object` with: a single material, or those of the groups of a material array that
 * have triangles within the draw range (as WebGLRenderer.renderBufferDirect), in the order of the groups. An entry of
 * the array that no group draws has no surface.
 */
export function transmissionDrawnMaterials(object: Object3D): Material[] {
    const material = (object as any).material as Material | Material[] | undefined
    if (!Array.isArray(material)) return material ? [material] : []
    const geometry = (object as any).geometry as BufferGeometry | undefined
    const position = geometry?.getAttribute('position')
    if (!geometry || !position) return []
    const count = geometry.index ? geometry.index.count : position.count
    const range = geometry.drawRange
    const out: Material[] = []
    for (const group of geometry.groups) {
        const m = material[group.materialIndex ?? 0]
        const start = Math.max(group.start, range.start, 0)
        const end = Math.min(group.start + group.count, range.start + range.count, count)
        if (m && end > start && !out.includes(m)) out.push(m)
    }
    return out
}

// the material of the walls of `object` as a volume: the first drawn one that is a wall
function volumeMaterialOf(object: Object3D, isVolume: (material: Material) => boolean): Material | undefined {
    return transmissionDrawnMaterials(object).find(m => wallOf(m, isVolume))
}

// Whether the surfaces of `material` are walls of a volume (`isVolume`) that can contain another object: visible, and
// not wholly cut away by its alpha cut (alphaTest above its opacity, which the map's alpha only lowers, or alphaHash
// at opacity 0), as the renderer discards them. A cut by the map's alpha is per pixel: the walls are kept.
function wallOf(material: Material, isVolume: (material: Material) => boolean): boolean {
    if (!material.visible || !isVolume(material)) return false
    if (material.alphaTest > 0 && material.opacity < material.alphaTest) return false
    return !(material.alphaHash && material.opacity <= 0)
}

// the planes (normal and constant) in the key of the containers: a plane edited in place changes it
function planesKey(planes: readonly Plane[]): string {
    return planes.map(p => p.normal.toArray().join(',') + ',' + p.constant).join(';')
}

// Whether a volume material of `object` keeps `point` (world space): not cut away by the clipping planes of the
// renderer (`global`, any of them) nor by its own (with `local`: any of them, or all with clipIntersection), as three
// clips (a point is cut away where dot(normal, point) + constant < 0).
function keptAt(object: Object3D, point: Vector3, isVolume: (material: Material) => boolean, global: readonly Plane[], local: boolean): boolean {
    if (global.some(p => p.distanceToPoint(point) < 0)) return false
    return transmissionDrawnMaterials(object).some(m => {
        if (!wallOf(m, isVolume)) return false
        const own = local ? m.clippingPlanes ?? [] : []
        if (!own.length) return true
        return m.clipIntersection ? !own.every(p => p.distanceToPoint(point) < 0) : !own.some(p => p.distanceToPoint(point) < 0)
    })
}

// Directions of the parity rays, not along the axes nor the diagonals (the edges and the vertices of modelled meshes).
const insideRays = [new Vector3(0.48, 0.71, 0.52), new Vector3(-0.63, 0.29, -0.72), new Vector3(0.21, -0.86, 0.47)].map(v => v.normalize())

// Whether `point` (world space) is inside the closed mesh `object`: at least two of the three rays from it cross its
// triangles an odd number of times (the base geometry: morph targets and skinning are not applied). Only the triangles
// the renderer draws with a volume material (`isVolume`, visible): the groups of those materials within the draw range,
// as WebGLRenderer.renderBufferDirect.
function isInsideMesh(object: Object3D, point: Vector3, isVolume: (material: Material) => boolean): boolean {
    const geometry = (object as any).geometry as BufferGeometry
    const position = geometry.getAttribute('position')
    if (!position) return false
    const index = geometry.getIndex()
    const count = index ? index.count : position.count
    const material = (object as any).material as Material | Material[] | undefined
    const materials = Array.isArray(material) ? material : [material]
    // a material array draws the groups only (none: nothing), a single material the whole geometry
    const groups = Array.isArray(material) ? geometry.groups : [{start: 0, count, materialIndex: 0}]
    tempInverse.copy(object.matrixWorld).invert()
    const origin = tempOrigin.copy(point).applyMatrix4(tempInverse)
    // one pass over the triangles for the three rays
    const crossings = [0, 0, 0]
    for (const group of groups) {
        const m = materials[group.materialIndex ?? 0]
        if (!m || !wallOf(m, isVolume)) continue
        const start = Math.max(group.start, geometry.drawRange.start, 0)
        const end = Math.min(group.start + group.count, geometry.drawRange.start + geometry.drawRange.count, count)
        for (let i = start; i + 2 < end; i += 3) {
            tempA.fromBufferAttribute(position, index ? index.getX(i) : i)
            tempB.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1)
            tempC.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2)
            for (let r = 0; r < 3; r++) {
                tempRay.set(origin, insideRays[r])
                if (tempRay.intersectTriangle(tempA, tempB, tempC, false, tempHit)) crossings[r]++
            }
        }
    }
    const votes = crossings.filter(c => c % 2 === 1).length
    return votes >= 2
}
const tempInverse = new Matrix4()
const tempOrigin = new Vector3()
const tempRay = new Ray()
const tempA = new Vector3()
const tempB = new Vector3()
const tempC = new Vector3()
const tempHit = new Vector3()

/**
 * The fields of three's render items (WebGLRenderLists) used by {@link TransmissionSorter.sort}.
 */
interface RenderItem {
    id: number
    object: Object3D
    groupOrder: number
    renderOrder: number
}

const tempSphere = new Sphere()
const tempBox = new Box3()
const tempMatrix = new Matrix4()
const tempVec4 = new Vector4()
const tempVec2 = new Vector2()
const tempVec3 = new Vector3()
const fullMin = new Vector2(-1, -1)
const fullMax = new Vector2(1, 1)
