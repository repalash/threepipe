import {
    AttachedBindMode,
    attributeState,
    type BufferAttribute,
    DataTexture,
    DoubleSide,
    FloatType,
    FullScreenQuad,
    type IWebGLRenderer,
    makeMeshProxy,
    type Mesh,
    NearestFilter,
    NoBlending,
    OrthographicCamera,
    posedSphere,
    RGBAFormat,
    Scene,
    ShaderMaterial,
    type SkinnedMesh,
    type Sphere,
    Vector2,
    type WebGLRenderer,
    WebGLRenderTarget,
} from 'threepipe'
import type {HairStrands} from './HairPlugin'
import verticesVert from './shaders/hairFollowVertices.vert.glsl'
import pointsFrag from './shaders/hairFollowPoints.frag.glsl'

const WIDTH = 2048

function dataTexture(count: number, fill: (data: Float32Array) => void) {
    const height = Math.max(1, Math.ceil(count / WIDTH)), data = new Float32Array(WIDTH * height * 4)
    fill(data)
    const t = new DataTexture(data, WIDTH, height, RGBAFormat, FloatType)
    t.minFilter = t.magFilter = NearestFilter
    t.needsUpdate = true
    return t
}
const FLOAT_TARGET = {type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false, depthBuffer: false} as const

interface Places {count: number, getX(i: number): number, getY(i: number): number, getZ(i: number): number}

/** The vertices of a mesh in its pose now, in a texture. All the hair on a mesh shares one */
class SurfacePose {
    private static _all = new WeakMap<Mesh, SurfacePose[]>()
    /** @param places the vertices at rest */
    static Of(surface: Mesh, places: Places) {
        const all = SurfacePose._all.get(surface) ?? []
        SurfacePose._all.set(surface, all)
        const key = attributeState(places as any)
        let pose = all.find(p => p._key.every((v, i) => v === key[i]))
        if (!pose) all.push(pose = new SurfacePose(surface, places, key))
        pose._users++
        return pose
    }

    readonly rest: DataTexture
    /** The vertices at rest. A copy: the attribute that they come from may change */
    readonly places: Places
    readonly target: WebGLRenderTarget
    /** Counts the changes of the pose */
    version = 0
    private _users = 0
    private _state: unknown[] = []
    private _material: ShaderMaterial
    private _proxy: Mesh
    private _scene = new Scene()
    private _camera = new OrthographicCamera()

    private constructor(readonly surface: Mesh, places: Places, private _key: unknown[]) {
        this.rest = dataTexture(places.count, d => {
            for (let i = 0; i < places.count; i++) {
                d[4 * i] = places.getX(i)
                d[4 * i + 1] = places.getY(i)
                d[4 * i + 2] = places.getZ(i)
                d[4 * i + 3] = 1
            }
        })
        const kept = this.rest.image.data as unknown as Float32Array
        this.places = {count: places.count, getX: i => kept[4 * i], getY: i => kept[4 * i + 1], getZ: i => kept[4 * i + 2]}
        const {width, height} = this.rest.image
        this.target = new WebGLRenderTarget(width, height, FLOAT_TARGET)
        this.target.texture.name = 'hairFollowVertices'
        this._material = new ShaderMaterial({
            uniforms: {size: {value: new Vector2(width, height)}}, vertexShader: verticesVert,
            fragmentShader: 'varying vec3 vPlace; void main() { gl_FragColor = vec4(vPlace, 1.); }',
            blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false, side: DoubleSide,
        })
        // the vertices as points: three.js draws what says that it is points, also with a skeleton. It is the geometry of the
        // mesh itself, so its morph targets are on the GPU only once
        const proxy = this._proxy = makeMeshProxy(surface, this._material)
        surface.geometry.addEventListener('dispose', this._refresh)
        ;(proxy as any).isMesh = false
        ;(proxy as any).isPoints = true
        proxy.matrixWorld.identity()
        this._scene.children.push(proxy)
        this._scene.matrixWorldAutoUpdate = false
    }

    private _refresh = () => { this._state = [] }

    /** Whether the vertices are not where they were at rest, by a morph target or another position */
    get moved() {
        const now = attributeState(this.surface.geometry.attributes.position as BufferAttribute)
        return !!this.surface.morphTargetInfluences?.some(w => w) || this._key.some((v, i) => v !== now[i])
    }

    update(renderer: IWebGLRenderer | WebGLRenderer) {
        const mesh = this.surface, skeleton = (mesh as SkinnedMesh).skeleton
        const state: unknown[] = [...attributeState(mesh.geometry.attributes.position as BufferAttribute), ...mesh.morphTargetInfluences ?? []]
        // the pose is relative to the mesh: a head that turns as a whole changes nothing here
        if (skeleton) {
            mesh.updateWorldMatrix(true, false)
            // three.js does this in the update of the scene, which comes later in the frame
            if ((mesh as SkinnedMesh).bindMode === AttachedBindMode) (mesh as SkinnedMesh).bindMatrixInverse.copy(mesh.matrixWorld).invert()
            for (const bone of skeleton.bones) {
                bone.updateWorldMatrix(true, false)
                state.push(...bone.matrixWorld.elements)
            }
            state.push(...mesh.matrixWorld.elements)
        }
        if (state.length === this._state.length && state.every((v, i) => v === this._state[i])) return
        this._state = state
        this.version++
        this._proxy.geometry = mesh.geometry
        this._proxy.morphTargetInfluences = mesh.morphTargetInfluences
        this._proxy.morphTargetDictionary = mesh.morphTargetDictionary
        renderer.setRenderTarget(this.target)
        renderer.render(this._scene, this._camera)
    }

    release() {
        if (--this._users > 0) return
        const all = SurfacePose._all.get(this.surface)
        all?.splice(all.indexOf(this), 1)
        this.surface.geometry.removeEventListener('dispose', this._refresh)
        this.target.dispose()
        this.rest.dispose()
        this._material.dispose()
    }
}

/**
 * Hair that moves with the skin it grows on, for a mesh with a skeleton or morph targets: the vertices of the mesh as they
 * are now are drawn into a texture, then every point of every strand moves and turns with the triangle of its root, into
 * another one, which all that draws the hair reads. It runs only when the pose changes.
 */
export class HairFollow {
    private _pose: SurfacePose
    private _quad: FullScreenQuad
    private _textures: DataTexture[]
    /** The longest way from the root of a strand to one of its points */
    private _reach = 0
    /** The points of the strands as they are now */
    readonly target: WebGLRenderTarget
    /** Counts the changes of the pose */
    version = 0
    private _drawn = -1
    /** Around the strands at rest */
    private _still?: Sphere

    /**
     * @param strands `row`: the number of points, when all strands have as many
     * @param shape the positions of the vertices that the strands were made for, when the mesh has others by now
     */
    constructor(readonly surface: Mesh, points: DataTexture, strands: Pick<HairStrands, 'counts' | 'triangles'> & {row?: number}, shape?: Places) {
        const {counts, triangles, row = 0} = strands
        if (!triangles) throw new Error('HairFollow: the strands need `triangles`, the triangle of the mesh that each one grows on')
        const g = surface.geometry, index = g.index, n = counts.length
        this._pose = SurfacePose.Of(surface, shape ?? g.attributes.position as any)
        // for each strand the vertices of its triangle, for each point its strand and the first point of that
        const roots = dataTexture(n, d => {
            for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) d[4 * i + k] = index ? index.getX(3 * triangles[i] + k) : 3 * triangles[i] + k
        })
        const p = points.image.data as unknown as Float32Array
        let total = 0, reach = 0
        for (let i = 0, first = 0; i < n; first += counts[i++]) {
            const o = 4 * first, x = p[o], y = p[o + 1], z = p[o + 2]
            total += counts[i]
            for (let k = o + 4, end = o + 4 * counts[i]; k < end; k += 4) reach = Math.max(reach, (p[k] - x) * (p[k] - x) + (p[k + 1] - y) * (p[k + 1] - y) + (p[k + 2] - z) * (p[k + 2] - z))
        }
        this._reach = Math.sqrt(reach)
        const owner = dataTexture(row ? 1 : total, d => {
            if (row) return
            for (let i = 0, first = 0; i < n; first += counts[i++]) {
                for (let j = 0; j < counts[i]; j++) {
                    d[4 * (first + j)] = i
                    d[4 * (first + j) + 1] = first
                }
            }
        })
        this._textures = [roots, owner]
        this.target = new WebGLRenderTarget(points.image.width, points.image.height, FLOAT_TARGET)
        this.target.texture.name = 'hairPoints'
        this._quad = new FullScreenQuad(new ShaderMaterial({
            uniforms: {tPoints: {value: points}, tRest: {value: this._pose.rest}, tNow: {value: this._pose.target.texture}, tRoots: {value: roots}, tOwner: {value: owner}, row: {value: row}},
            vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: pointsFrag,
            blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false,
        }))
    }

    /** The positions of the vertices that the strands were made for */
    get shape() { return this._pose.places }

    /**
     * @param bounds the sphere around the hair at rest. It is set to one around the hair in its pose
     * @returns whether the hair moved
     */
    update(renderer: IWebGLRenderer | WebGLRenderer, bounds?: Sphere | null): boolean {
        const last = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel()
        const autoClear = renderer.autoClear, xr = renderer.xr.enabled, shadows = renderer.shadowMap.autoUpdate
        renderer.autoClear = false
        renderer.xr.enabled = false
        renderer.shadowMap.autoUpdate = false
        const pose = this._pose
        pose.update(renderer)
        const moved = pose.version !== this._drawn
        if (moved) {
            this._drawn = pose.version
            this.version++
            if (bounds) {
                this._still ??= bounds.clone()
                if ((this.surface as SkinnedMesh).skeleton || pose.moved) posedSphere(this.surface, bounds).radius += this._reach
                else bounds.copy(this._still)
            }
            renderer.setRenderTarget(this.target)
            this._quad.render(renderer as WebGLRenderer)
        }
        renderer.shadowMap.autoUpdate = shadows
        renderer.xr.enabled = xr
        renderer.autoClear = autoClear
        if (renderer.getRenderTarget() !== last) renderer.setRenderTarget(last, face, mip)
        return moved
    }

    dispose() {
        this._pose.release()
        this.target.dispose()
        ;(this._quad.material as ShaderMaterial).dispose()
        this._quad.dispose()
        for (const t of this._textures) t.dispose()
    }
}
