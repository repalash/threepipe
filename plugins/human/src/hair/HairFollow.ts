import {
    AttachedBindMode,
    type BufferAttribute,
    BufferGeometry,
    DataTexture,
    DoubleSide,
    FloatType,
    FullScreenQuad,
    type IWebGLRenderer,
    type Mesh,
    NearestFilter,
    NoBlending,
    OrthographicCamera,
    RGBAFormat,
    Scene,
    ShaderMaterial,
    type SkinnedMesh,
    type Sphere,
    Vector2,
    Vector3,
    type WebGLRenderer,
    WebGLRenderTarget,
} from 'threepipe'
import {makeMeshProxy} from '../utils/meshProxy'
import {posedSphere} from '../utils/posedSphere'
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

/**
 * Hair that moves with the skin it grows on, for a mesh with a skeleton or morph targets: the vertices of the mesh as they
 * are now are drawn into a texture, then every point of every strand moves and turns with the triangle of its root, into
 * another one, which all that draws the hair reads. It runs only when the pose changes.
 */
export class HairFollow {
    private _vertices: WebGLRenderTarget
    private _verticesMaterial: ShaderMaterial
    private _scene = new Scene()
    private _camera = new OrthographicCamera()
    private _quad: FullScreenQuad
    private _textures: DataTexture[]
    private _state: unknown[] = []
    /** The longest way from the root of a strand to one of its points */
    private _reach = 0
    /** The points of the strands as they are now */
    readonly target: WebGLRenderTarget
    /** Counts the changes of the pose */
    version = 0

    /** @param shape the positions of the vertices that the strands were made for, when the mesh has others by now */
    constructor(readonly surface: Mesh, points: DataTexture, strands: Pick<HairStrands, 'counts' | 'triangles'>, shape?: {count: number, getX(i: number): number, getY(i: number): number, getZ(i: number): number}) {
        const {counts, triangles} = strands
        if (!triangles) throw new Error('HairFollow: the strands need `triangles`, the triangle of the mesh that each one grows on')
        const g = surface.geometry, position = shape ?? g.attributes.position, index = g.index
        const rest = dataTexture(position.count, d => {
            for (let i = 0; i < position.count; i++) d.set([position.getX(i), position.getY(i), position.getZ(i), 1], 4 * i)
        })
        // for each strand the vertices of its triangle, for each point its strand and the first point of that
        const roots = dataTexture(counts.length, d => {
            for (let i = 0; i < counts.length; i++) for (let k = 0; k < 3; k++) d[4 * i + k] = index ? index.getX(3 * triangles[i] + k) : 3 * triangles[i] + k
        })
        const p = points.image.data as unknown as Float32Array, root = new Vector3(), at = new Vector3()
        let total = 0
        // eslint-disable-next-line typescript/prefer-for-of -- an array-like
        for (let i = 0; i < counts.length; i++) total += counts[i]
        const owner = dataTexture(total, d => {
            for (let i = 0, first = 0; i < counts.length; first += counts[i++]) {
                root.fromArray(p, 4 * first)
                for (let j = 0; j < counts[i]; j++) {
                    d.set([i, first], 4 * (first + j))
                    this._reach = Math.max(this._reach, at.fromArray(p, 4 * (first + j)).distanceTo(root))
                }
            }
        })
        this._textures = [rest, roots, owner]
        const {width, height} = rest.image
        this._vertices = new WebGLRenderTarget(width, height, FLOAT_TARGET)
        this._vertices.texture.name = 'hairFollowVertices'
        this.target = new WebGLRenderTarget(points.image.width, points.image.height, FLOAT_TARGET)
        this.target.texture.name = 'hairPoints'

        this._verticesMaterial = new ShaderMaterial({
            uniforms: {size: {value: new Vector2(width, height)}}, vertexShader: verticesVert,
            fragmentShader: 'varying vec3 vPlace; void main() { gl_FragColor = vec4(vPlace, 1.); }',
            blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false, side: DoubleSide,
        })
        const proxy = this._proxy = makeMeshProxy(surface, this._verticesMaterial)
        // each vertex once, as a point: three.js draws what says that it is points, also with a skeleton
        const vertices = new BufferGeometry()
        for (const name in g.attributes) vertices.setAttribute(name, g.attributes[name])
        vertices.morphAttributes = g.morphAttributes
        vertices.morphTargetsRelative = g.morphTargetsRelative
        proxy.geometry = vertices
        // the morph targets of a mesh are in a texture that three.js makes again only after this
        surface.geometry.addEventListener('dispose', this._refresh)
        ;(proxy as any).isMesh = false
        ;(proxy as any).isPoints = true
        proxy.matrixWorld.identity()
        this._scene.children.push(proxy)
        this._scene.matrixWorldAutoUpdate = false
        this._quad = new FullScreenQuad(new ShaderMaterial({
            uniforms: {tPoints: {value: points}, tRest: {value: rest}, tNow: {value: this._vertices.texture}, tRoots: {value: roots}, tOwner: {value: owner}},
            vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: pointsFrag,
            blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false,
        }))
    }

    private readonly _proxy: Mesh
    private _refresh = () => {
        this._proxy.geometry.dispose()
        this._state = []
    }

    /**
     * @param bounds is set to a sphere around the hair in its pose, for a mesh with a skeleton
     * @returns whether the hair moved
     */
    update(renderer: IWebGLRenderer | WebGLRenderer, bounds?: Sphere | null): boolean {
        const mesh = this.surface, skeleton = (mesh as SkinnedMesh).skeleton
        const state: unknown[] = [mesh.geometry.attributes.position, (mesh.geometry.attributes.position as BufferAttribute).version, ...mesh.morphTargetInfluences ?? []]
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
        if (state.length === this._state.length && state.every((v, i) => v === this._state[i])) return false
        this._state = state
        this.version++
        if (skeleton && bounds) posedSphere(mesh as SkinnedMesh, bounds).radius += this._reach
        // the mesh may have others by now
        const from = mesh.geometry, to = this._proxy.geometry
        for (const name in from.attributes) if (to.attributes[name] !== from.attributes[name]) to.setAttribute(name, from.attributes[name])
        to.morphAttributes = from.morphAttributes
        this._proxy.morphTargetInfluences = mesh.morphTargetInfluences
        this._proxy.morphTargetDictionary = mesh.morphTargetDictionary
        const last = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel()
        const autoClear = renderer.autoClear, xr = renderer.xr.enabled, shadows = renderer.shadowMap.autoUpdate
        renderer.autoClear = false
        renderer.xr.enabled = false
        renderer.shadowMap.autoUpdate = false
        renderer.setRenderTarget(this._vertices)
        renderer.render(this._scene, this._camera)
        renderer.setRenderTarget(this.target)
        this._quad.render(renderer as WebGLRenderer)
        renderer.shadowMap.autoUpdate = shadows
        renderer.xr.enabled = xr
        renderer.autoClear = autoClear
        renderer.setRenderTarget(last, face, mip)
        return true
    }

    dispose() {
        this._vertices.dispose()
        this.target.dispose()
        this._verticesMaterial.dispose()
        ;(this._quad.material as ShaderMaterial).dispose()
        this._quad.dispose()
        this.surface.geometry.removeEventListener('dispose', this._refresh)
        this._proxy.geometry.dispose()
        for (const t of this._textures) t.dispose()
    }
}
