import {
    Color, DataTexture, DoubleSide, FloatType, InstancedBufferAttribute, InstancedMesh, type Material, type MaterialExtension, Matrix4, MeshDepthMaterial,
    NearestFilter, PhysicalMaterial, RGBADepthPacking, RGBAFormat,
} from 'threepipe'
import {type BakedClip, bakeClips, buildFigure, FIGURE_KINDS, type FigureKind, JOINTS, rowOf} from './figure-rig.js'

// The period figures (figure-rig.ts) on the GPU: one InstancedMesh a kind, every instance skinned in the vertex shader
// from the shared bone texture (a row a frame of every clip, three texels a joint: crowd.ts's technique, but rigid:
// one joint a vertex). Each instance carries its frame row, its item mask (tools, loads, hats, helmets, tabards) and
// its colours (skin, hair, coat with the owner's colour in it, cloth); a vertex takes its colour from its slot or its
// own. One draw a kind (and one in the shadow pass), whatever the crowd's size.

const PARS = /* glsl */`
uniform highp sampler2D figBones;
attribute vec3 aRig;
attribute vec2 aFig;
attribute vec3 aCoat;
attribute vec3 aSkin;
attribute vec3 aHair;
attribute vec3 aCloth;
varying float vFigPaper;
varying vec3 vFigTint;
mat4 figBone(int j, int y) {
    int x = j * 3;
    vec4 r0 = texelFetch(figBones, ivec2(x, y), 0), r1 = texelFetch(figBones, ivec2(x + 1, y), 0), r2 = texelFetch(figBones, ivec2(x + 2, y), 0);
    return mat4(vec4(r0.x, r1.x, r2.x, 0.0), vec4(r0.y, r1.y, r2.y, 0.0), vec4(r0.z, r1.z, r2.z, 0.0), vec4(r0.w, r1.w, r2.w, 1.0));
}
bool figShown() {
    int item = int(aRig.z + 0.5);
    return item == 0 || ((int(aFig.y + 0.5) >> (item - 1)) & 1) == 1;
}
`
/** The joint's matrix, or nothing (an item not shown collapses to a point) */
const SKIN = /* glsl */`
mat4 figM = figShown() ? figBone(int(aRig.x + 0.5), int(aFig.x + 0.5)) : mat4(0.0);
`
const COLOR = /* glsl */`
#if defined( USE_COLOR )
int figSlot = int(aRig.y + 0.5);
vFigPaper = aSkin.r > 1.5 ? 1.0 : 0.0;
// (in a sketch the coat keeps its colour: one sees whose they are)
vFigTint = vFigPaper > 0.5 && figSlot == 3 ? aCoat : vec3(1.0);
vColor = vFigPaper > 0.5 ? vec3(1.0) : color.rgb * (figSlot == 1 ? aSkin : figSlot == 2 ? aHair : figSlot == 3 ? aCoat : figSlot == 4 ? aCloth : vec3(1.0));
#endif
`

/**
 * A figure as a sketch, where `on` is 1: paper, a little shaded, an ink line where its surface turns away. (The lines of
 * generators/src/lib/grammar/sketch.ts are drawn along edges; a body has none.)
 */
export const paperAndInk = (fragment: string, on: string, tint = 'vec3(1.0)') => fragment.replace('#include <opaque_fragment>', /* glsl */`
if (${on} > 0.5) {
    float paperLit = clamp(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)) * 0.5, 0.0, 1.0);
    float paperTurn = abs(dot(normalize(normal), normalize(vViewPosition)));
    outgoingLight = mix(vec3(0.018, 0.052, 0.156), vec3(0.98, 0.965, 0.92) * ${tint} * mix(0.62, 1.0, paperLit), smoothstep(0.16, 0.4, paperTurn));
}
#include <opaque_fragment>`)
/** a figure's look that is drawn as a sketch: `skin` says so to the shader, no skin is that bright */
export const PAPER = new Color(2, 2, 2)

/** An instance's look: its items' mask and its colours (linear) */
export interface FigureLook {mask: number, coat: Color, skin: Color, hair: Color, cloth: Color}

class KindMesh {
    mesh: InstancedMesh
    private _n = 0
    private _fig!: InstancedBufferAttribute
    private _cols!: InstancedBufferAttribute[]
    constructor(private _make: (capacity: number) => InstancedMesh, capacity: number) {
        this.mesh = this._build(capacity)
    }
    private _build(capacity: number) {
        const m = this._make(capacity)
        const g = m.geometry
        this._fig = new InstancedBufferAttribute(new Float32Array(capacity * 2), 2)
        this._cols = ['aCoat', 'aSkin', 'aHair', 'aCloth'].map(() => new InstancedBufferAttribute(new Float32Array(capacity * 3), 3))
        g.setAttribute('aFig', this._fig)
        ;['aCoat', 'aSkin', 'aHair', 'aCloth'].forEach((k, i) => g.setAttribute(k, this._cols[i]))
        return m
    }
    push(matrix: Matrix4, row: number, look: FigureLook) {
        if (this._n >= this.mesh.instanceMatrix.count) {
            // room for twice as many: a new mesh on a copy of the geometry, the old one's instances kept
            const old = this.mesh, oldFig = this._fig, oldCols = this._cols
            const parent = old.parent
            this.mesh = this._build(old.instanceMatrix.count * 2)
            ;(this.mesh.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array as Float32Array)
            ;(this._fig.array as Float32Array).set(oldFig.array as Float32Array)
            this._cols.forEach((c, i) => (c.array as Float32Array).set(oldCols[i].array as Float32Array))
            old.removeFromParent()
            parent?.add(this.mesh)
        }
        const i = this._n++
        this.mesh.setMatrixAt(i, matrix)
        this._fig.setXY(i, row, look.mask)
        const c = [look.coat, look.skin, look.hair, look.cloth]
        for (let k = 0; k < 4; k++) this._cols[k].setXYZ(i, c[k].r, c[k].g, c[k].b)
    }
    flush() {
        this.mesh.count = this._n
        this.mesh.instanceMatrix.needsUpdate = true
        this._fig.needsUpdate = true
        for (const c of this._cols) c.needsUpdate = true
        this._n = 0
    }
}

export class FigureCrowds {
    readonly meshes: InstancedMesh[] = []
    private _kinds = new Map<FigureKind, KindMesh>()
    /** the lighter figures for the distant view (half-round garments, no small details) */
    private _far = new Map<FigureKind, KindMesh>()
    private _clips: Map<string, BakedClip>
    readonly texture: DataTexture
    readonly triangles = new Map<FigureKind, number>()

    /** The kinds' geometries and the clips' texture; `prepare` extends each material (the war fog) */
    constructor(prepare: (m: Material) => void, capacity = 64) {
        const {clips, rows, data} = bakeClips()
        this._clips = clips
        const tex = new DataTexture(data, JOINTS * 3, rows, RGBAFormat, FloatType)
        tex.magFilter = tex.minFilter = NearestFilter
        tex.generateMipmaps = false
        tex.needsUpdate = true
        tex.userData.disposeOnIdle = false
        this.texture = tex
        const uniforms = {figBones: {value: tex}}
        const material = new PhysicalMaterial({vertexColors: true, roughness: 0.86, metalness: 0, side: DoubleSide})
        material.name = 'Figures'
        material.userData.disposeOnIdle = false
        ;(material as any).registerMaterialExtensions?.([{
            extraUniforms: uniforms,
            parsVertexSnippet: PARS,
            parsFragmentSnippet: 'varying float vFigPaper;\nvarying vec3 vFigTint;\n',
            shaderExtender: (shader: {vertexShader: string, fragmentShader: string}) => {
                shader.fragmentShader = paperAndInk(shader.fragmentShader, 'vFigPaper', 'vFigTint')
                shader.vertexShader = shader.vertexShader
                    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + SKIN + 'objectNormal = mat3(figM) * objectNormal;')
                    .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = (figM * vec4(transformed, 1.0)).xyz;')
                    .replace('#include <color_vertex>', COLOR)
            },
            computeCacheKey: 'rts-figures-3',
            isCompatible: () => true,
        } as MaterialExtension])
        prepare(material)
        const depth = new MeshDepthMaterial({depthPacking: RGBADepthPacking})
        depth.onBeforeCompile = shader => {
            shader.uniforms.figBones = uniforms.figBones
            shader.vertexShader = PARS + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SKIN + 'transformed = (figM * vec4(transformed, 1.0)).xyz;')
        }
        depth.userData.disposeOnIdle = false
        for (const far of [false, true]) for (const kind of FIGURE_KINDS) {
            const geometry = buildFigure(kind, far)
            geometry.userData.disposeOnIdle = false
            if (!far) this.triangles.set(kind, geometry.index!.count / 3)
            const make = (n: number) => {
                const g = geometry.clone()
                g.userData.disposeOnIdle = false
                const m = new InstancedMesh(g, material, n)
                m.name = 'Figures ' + kind + (far ? ' far' : '')
                m.count = 0
                m.frustumCulled = false
                m.castShadow = m.receiveShadow = true
                m.customDepthMaterial = depth
                m.userData.userSelectable = false
                this.meshes.push(m)
                return m
            }
            ;(far ? this._far : this._kinds).set(kind, new KindMesh(make, capacity))
        }
    }

    has(clip: string) { return this._clips.has(clip) }

    /** The frame row of a clip at t seconds of it */
    row(clip: string, t: number): number {
        const b = this._clips.get(clip) ?? this._clips.get('idle')!
        return rowOf(b, t)
    }

    /** One figure this frame: its matrix (its feet's place, turn and size), its frame row and its look */
    push(kind: FigureKind, matrix: Matrix4, row: number, look: FigureLook, far = false) {
        (far ? this._far : this._kinds).get(kind)!.push(matrix, row, look)
    }

    /** The meshes in use (a mesh grown for more room replaces its old one) */
    get live(): InstancedMesh[] { return [...this._kinds.values(), ...this._far.values()].map(k => k.mesh) }

    flush() { for (const k of [...this._kinds.values(), ...this._far.values()]) k.flush() }
}
