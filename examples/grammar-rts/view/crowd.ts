import {
    AnimationMixer, type AnimationClip, DataTexture, FloatType, InstancedBufferAttribute, InstancedMesh, type Material, type MaterialExtension, Matrix4,
    MeshDepthMaterial, NearestFilter, Object3D, RGBADepthPacking, RGBAFormat, type SkinnedMesh, type ThreeViewer, Vector3, Box3,
} from 'threepipe'

// A crowd of one skinned model (a horse, an animal): every instance skinned on the GPU from baked bone matrices.
// three.js has no instanced skinning, so the model's clips are sampled at 30 frames a second into a float texture
// (a row per frame, three texels per bone: the rows of each bone's skinning matrix, the bind pose to the model's
// space), and one InstancedMesh draws them all: a vertex shader blends four bones per vertex (the model's own skin
// weights: smooth skinning, not a part per bone) read from the row each instance plays. One draw call for the crowd
// (and one in the shadow pass), whatever its size; the texture is the clips' frames × bones × 48 bytes.

const FPS = 30

/** The shader's skinning, given the bone texture and the instance's frame row */
const PARS = /* glsl */`
uniform highp sampler2D crowdBones;
attribute float aCrowdFrame;
attribute vec4 skinIndex;
attribute vec4 skinWeight;
mat4 crowdBone(float i) {
    int x = int(i) * 3, y = int(aCrowdFrame);
    vec4 r0 = texelFetch(crowdBones, ivec2(x, y), 0), r1 = texelFetch(crowdBones, ivec2(x + 1, y), 0), r2 = texelFetch(crowdBones, ivec2(x + 2, y), 0);
    return mat4(vec4(r0.x, r1.x, r2.x, 0.0), vec4(r0.y, r1.y, r2.y, 0.0), vec4(r0.z, r1.z, r2.z, 0.0), vec4(r0.w, r1.w, r2.w, 1.0));
}
`
const SKIN = /* glsl */`
mat4 crowdM = crowdBone(skinIndex.x) * skinWeight.x + crowdBone(skinIndex.y) * skinWeight.y + crowdBone(skinIndex.z) * skinWeight.z + crowdBone(skinIndex.w) * skinWeight.w;
`

interface Baked {start: number, frames: number, duration: number, seats: Float32Array}

export class SkinnedCrowd {
    readonly mesh: InstancedMesh
    private _frame: InstancedBufferAttribute
    private _clips = new Map<string, Baked>()
    private _n = 0
    private _m = new Matrix4()

    private constructor(mesh: InstancedMesh, frame: InstancedBufferAttribute, clips: Map<string, Baked>) {
        this.mesh = mesh
        this._frame = frame
        this._clips = clips
    }

    /**
     * The model (a GLB with one skinned mesh) and its clips (GLBs with an animation each, on bones of the same names),
     * baked; `height` the model's height in metres (it stands on y = 0, centred, facing +z: turned so its `front`
     * bone is ahead of its `back` bone); `seat` the bone a rider sits on (its place per frame kept for them)
     */
    static async load(viewer: ThreeViewer, model: string, clips: Record<string, string>, o: {height: number, max: number, front: string, back: string, seat?: string, prepare?: (m: Material) => void}): Promise<SkinnedCrowd> {
        const scene = await viewer.import(model) as Object3D
        let sm: SkinnedMesh | undefined
        scene.traverse(c => { if (!sm && (c as SkinnedMesh).isSkinnedMesh) sm = c as SkinnedMesh })
        if (!sm) throw new Error('crowd: no skinned mesh in ' + model)
        const skin = sm
        const anims = new Map<string, AnimationClip>()
        await Promise.all(Object.entries(clips).map(async([name, url]) => {
            const o2 = await viewer.import(url) as Object3D & {animations?: AnimationClip[]}
            const a = o2?.animations?.[0] ?? (o2 as any)?.userData?.animations?.[0]
            if (a) anims.set(name, a)
            else console.warn('crowd: no clip in', url)
        }))
        scene.updateMatrixWorld(true)
        const bones = skin.skeleton.bones, B = bones.length
        const rootInv = new Matrix4().copy(scene.matrixWorld).invert()
        const skinM = (i: number, out: Matrix4) => out.copy(rootInv).multiply(skin.matrixWorld).multiply(skin.bindMatrixInverse).multiply(bones[i].matrixWorld).multiply(skin.skeleton.boneInverses[i]).multiply(skin.bindMatrix)
        // the model's frame: facing +z (its front bone ahead), standing on y = 0, centred, `height` tall
        const at = (name: string) => { const b = bones.find(x => x.name === name); return b ? new Vector3().setFromMatrixPosition(new Matrix4().copy(rootInv).multiply(b.matrixWorld)) : new Vector3() }
        const ahead = at(o.front).sub(at(o.back)).setY(0)
        const turn = new Matrix4().makeRotationY(Math.atan2(ahead.x, ahead.z))
        const box = new Box3().setFromBufferAttribute(skin.geometry.attributes.position as any)
        box.applyMatrix4(new Matrix4().copy(rootInv).multiply(skin.matrixWorld)).applyMatrix4(turn)
        const k = o.height / Math.max(1e-6, box.max.y - box.min.y)
        const F = new Matrix4().makeScale(k, k, k).multiply(new Matrix4().makeTranslation(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2)).multiply(turn)
        // the clips' frames, one row each
        const mixer = new AnimationMixer(scene)
        const baked = new Map<string, Baked>()
        let rows = 0
        for (const [name, a] of anims) {
            const frames = Math.max(1, Math.ceil(a.duration * FPS))
            baked.set(name, {start: rows, frames, duration: a.duration, seats: new Float32Array(frames * 3)})
            rows += frames
        }
        const data = new Float32Array(Math.max(1, rows) * B * 3 * 4)
        const m = new Matrix4(), seatBone = o.seat ? bones.findIndex(b => b.name === o.seat) : -1
        for (const [name, a] of anims) {
            const bk = baked.get(name)!
            mixer.stopAllAction()
            const action = mixer.clipAction(a)
            action.play()
            for (let f = 0; f < bk.frames; f++) {
                mixer.setTime(f / FPS)
                scene.updateMatrixWorld(true)
                const row = bk.start + f
                for (let i = 0; i < B; i++) {
                    m.multiplyMatrices(F, skinM(i, m))
                    const e = m.elements, base = (row * B * 3 + i * 3) * 4
                    for (let r = 0; r < 3; r++) { data[base + r * 4] = e[r]; data[base + r * 4 + 1] = e[r + 4]; data[base + r * 4 + 2] = e[r + 8]; data[base + r * 4 + 3] = e[r + 12] }
                }
                if (seatBone >= 0) {
                    const p = new Vector3().setFromMatrixPosition(new Matrix4().multiplyMatrices(F, new Matrix4().copy(rootInv).multiply(bones[seatBone].matrixWorld)))
                    bk.seats.set([p.x, p.y, p.z], f * 3)
                }
            }
            action.stop()
            mixer.uncacheClip(a)
        }
        const tex = new DataTexture(data, B * 3, Math.max(1, rows), RGBAFormat, FloatType)
        tex.magFilter = tex.minFilter = NearestFilter
        tex.generateMipmaps = false
        tex.needsUpdate = true
        tex.userData.disposeOnIdle = false
        // the instanced mesh: the model's geometry (its skin indices and weights kept), its material skinned by the texture
        const geometry = skin.geometry
        geometry.userData.disposeOnIdle = false
        const frame = new InstancedBufferAttribute(new Float32Array(o.max), 1)
        geometry.setAttribute('aCrowdFrame', frame)
        const material = ((Array.isArray(skin.material) ? skin.material[0] : skin.material) as any).clone() as Material
        material.name = 'Crowd ' + (skin.name || 'model')
        material.userData.disposeOnIdle = false
        const uniforms = {crowdBones: {value: tex}}
        ;(material as any).registerMaterialExtensions?.([{
            extraUniforms: uniforms,
            parsVertexSnippet: PARS,
            shaderExtender: (shader: {vertexShader: string}) => {
                shader.vertexShader = shader.vertexShader
                    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + SKIN + 'objectNormal = normalize((crowdM * vec4(objectNormal, 0.0)).xyz);')
                    .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = (crowdM * vec4(transformed, 1.0)).xyz;')
            },
            computeCacheKey: 'rts-crowd-1',
            isCompatible: () => true,
        } as MaterialExtension])
        o.prepare?.(material)
        const mesh = new InstancedMesh(geometry, material, o.max)
        mesh.name = material.name
        mesh.count = 0
        mesh.frustumCulled = false
        mesh.castShadow = true
        mesh.receiveShadow = true
        mesh.userData.userSelectable = false
        // the shadow: the same skinning in a depth material
        const depth = new MeshDepthMaterial({depthPacking: RGBADepthPacking})
        depth.onBeforeCompile = shader => {
            shader.uniforms.crowdBones = uniforms.crowdBones
            shader.vertexShader = PARS + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SKIN + 'transformed = (crowdM * vec4(transformed, 1.0)).xyz;')
        }
        mesh.customDepthMaterial = depth
        return new SkinnedCrowd(mesh, frame, baked)
    }

    has(clip: string) { return this._clips.has(clip) }

    private _row(clip: string, t: number, loop: boolean): [Baked, number] | null {
        const b = this._clips.get(clip) ?? this._clips.values().next().value
        if (!b) return null
        const f = Math.floor(t * FPS)
        return [b, loop ? ((f % b.frames) + b.frames) % b.frames : Math.min(b.frames - 1, Math.max(0, f))]
    }

    /** One instance this frame: its matrix (place, turn, scale), the clip it plays and how far (s) */
    push(matrix: Matrix4, clip: string, t: number, loop = true) {
        if (this._n >= this.mesh.instanceMatrix.count) return
        const r = this._row(clip, t, loop)
        if (!r) return
        this.mesh.setMatrixAt(this._n, matrix)
        this._frame.setX(this._n, r[0].start + r[1])
        this._n++
    }

    /** Where the seat bone is in the model's frame for a clip at time t (for a rider) */
    seat(clip: string, t: number, loop = true, out = new Vector3()): Vector3 {
        const r = this._row(clip, t, loop)
        if (!r) return out.set(0, 1, 0)
        return out.fromArray(r[0].seats, r[1] * 3)
    }

    /** The frame's instances drawn (the count set, the buffers marked) */
    flush() {
        this.mesh.count = this._n
        this.mesh.instanceMatrix.needsUpdate = true
        this._frame.needsUpdate = true
        this._n = 0
        void this._m
    }
}
