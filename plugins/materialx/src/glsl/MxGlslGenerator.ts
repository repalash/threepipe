import {type MxElement, mxTypeSize} from '../MxElement'
import type {MxNode} from '../MxGraph'
import {type MxAddressMode, type MxExpr, MxLifter} from '../MxExpr'
import type {MxTarget} from '../surfaces'
import {texColorSpaceKind} from '../MxBinder'

/**
 * The texture coordinates of MaterialX from a uv attribute: (0, 0) at the bottom left of the images. Flipped in V when
 * `mx_uv_top_left` is 1, set by the material extension for each mesh whose geometry has its uv origin at the top left
 * (glTF), as MaterialXView flips the uvs of glTF meshes (`CgltfLoader.cpp`).
 */
export const MX_TEXCOORD_GLSL = `uniform float mx_uv_top_left;
vec2 mx_texcoord( vec2 uv ) {
    return mx_uv_top_left > 0.5 ? vec2( uv.x, 1.0 - uv.y ) : uv;
}`

/** A texture sampled by the generated code: one `sampler2D` uniform */
export interface MxGlslSampler {
    /** The uniform name */
    name: string
    /** The file name of the document (with its `fileprefix`) */
    file: string
    /** The colour space of the file for a color3/color4 image, see {@link texColorSpaceKind} */
    colorspace: string | undefined
    uaddress: MxAddressMode
    vaddress: MxAddressMode
    filter: string
}

/** The generated GLSL of the targets of a material, see {@link MxGlslGenerator} */
export interface MxGlslProgram {
    /** Uniforms, varyings and the functions of the nodes, for the fragment shader (before `main`) */
    fragmentPars: string
    /** Statements computing the targets into `mx_out_<target>` variables (in `main`, before `map_fragment`) */
    fragmentMain: string
    /** Attributes and varyings, for the vertex shader (before `main`) */
    vertexPars: string
    /** Statements setting the varyings (in `main`, after `worldpos_vertex`) */
    vertexMain: string
    /** The targets computed, with the GLSL type of their `mx_out_<target>` variable */
    targets: Partial<Record<MxTarget, 'float' | 'vec3'>>
    samplers: MxGlslSampler[]
    /** A `float mx_time` uniform is used (seconds) */
    usesTime: boolean
    /** A `float mx_frame` uniform is used */
    usesFrame: boolean
    /** A `mat4 modelMatrix` uniform is used in the fragment shader (transform nodes) */
    usesModelMatrix: boolean
    /** Nodes that could not be generated, their value is zero */
    unsupported: string[]
}

const glslTypes: Record<string, string> = {
    float: 'float', integer: 'int', boolean: 'bool', color3: 'vec3', color4: 'vec4', vector2: 'vec2', vector3: 'vec3',
    vector4: 'vec4', matrix33: 'mat3', matrix44: 'mat4', string: 'int', filename: 'sampler2D',
}

/** The GLSL type of a MaterialX type */
export function mxGlslType(type: string): string {
    const t = glslTypes[type]
    if (!t) throw new Error(`MaterialX: type "${type}" has no GLSL type`)
    return t
}

/** A float literal: always with a decimal point or an exponent */
export function mxGlslFloat(x: number): string {
    if (!Number.isFinite(x)) return x > 0 ? '3.402823e38' : x < 0 ? '-3.402823e38' : '0.0'
    const s = String(+x.toPrecision(9))
    return /[.e]/.test(s) ? s : s + '.0'
}

/** A literal of a MaterialX type, components in document order (as GlslSyntax: `mat3(...)` takes them in that order) */
export function mxGlslValue(type: string, v: number[]): string {
    switch (type) {
    case 'float': return mxGlslFloat(v[0] ?? 0)
    case 'integer': case 'string': return String(Math.round(v[0] ?? 0))
    case 'boolean': return v[0] ? 'true' : 'false'
    default: {
        const size = mxTypeSize(type)
        const comps = Array.from({length: size}, (_, i) => mxGlslFloat(v.length === 1 ? v[0] : v[i] ?? 0))
        return `${mxGlslType(type)}(${comps.join(', ')})`
    }
    }
}

/** The GLSL files every program has (GlslShaderGenerator::emitPixelStage) */
const preludeFiles = ['stdlib/genglsl/lib/mx_math.glsl']

/** The space enumeration of position, normal, tangent and bitangent (stdlib_defs.mtlx) */
const spaces = ['model', 'object', 'world']

/**
 * Generates GLSL for material targets from the MaterialX `genglsl` node library, as MaterialX ShaderGen does
 * (`SourceCodeNode`, the `MaterialXGenHw` nodes): inline `sourcecode` with `{{input}}` tokens, functions from files with
 * their `#include`s (each file once) and the `$texSampler*`/`$fileTransformUv` tokens, string enumerations as their
 * index, filenames as `sampler2D` uniforms, and the geometric nodes (position, normal, tangent, bitangent, texcoord,
 * geomcolor) as varyings. Nodes implemented by a nodegraph are inlined by the {@link MxLifter}, which also folds
 * constants.
 *
 * Every variable is prefixed with `mx`, the uniforms `mx_tex<N>`, `mx_time`, `mx_frame`.
 */
export class MxGlslGenerator {
    readonly lifter: MxLifter
    private _lines: string[] = []
    private _vars = new Map<MxExpr, string>()
    private _nodeOutputs = new Map<string, Record<string, string>>()
    private _files: string[] = []
    private _fileSet = new Set<string>()
    private _samplers: MxGlslSampler[] = []
    private _geom = new Set<string>()
    private _counter = 0
    private _usesTime = false
    private _usesFrame = false
    private _usesModelMatrix = false
    private _unsupported = new Set<string>()

    /**
     * For `MeshBasicMaterial` (`UnlitMaterial`): its vertex shader has no `transformedNormal` (without an envmap or
     * skinning), the world normal is computed from the `normal` attribute.
     */
    readonly unlit: boolean

    constructor(lifter: MxLifter, options: {unlit?: boolean} = {}) {
        this.lifter = lifter
        this.unlit = !!options.unlit
    }

    get doc() {
        return this.lifter.graph.doc
    }

    /** Generates the GLSL of targets (the `generated` part of a {@link MxMaterialPlan}) */
    generate(targets: Partial<Record<MxTarget, MxExpr>>): MxGlslProgram {
        for (const f of preludeFiles) this._addFile(f)
        const outTypes: MxGlslProgram['targets'] = {}
        const outLines: string[] = []
        for (const [target, expr] of Object.entries(targets) as [MxTarget, MxExpr][]) {
            if (!expr || target === 'displacement') continue
            const vec = targetIsVector(target)
            const glsl = this.emit(expr)
            const t = vec ? 'vec3' : 'float'
            outTypes[target] = t
            outLines.push(`${t} mx_out_${target} = ${cast(glsl, expr.type, vec ? 'vector3' : 'float')};`)
        }
        return {
            fragmentPars: this._fragmentPars(),
            fragmentMain: [...this._geomPrologue(), ...this._lines, ...outLines].join('\n'),
            vertexPars: this._vertexPars(),
            vertexMain: this._vertexMain(),
            targets: outTypes,
            samplers: this._samplers,
            usesTime: this._usesTime,
            usesFrame: this._usesFrame,
            usesModelMatrix: this._usesModelMatrix,
            unsupported: [...this._unsupported],
        }
    }

    private _var(prefix = 'mx'): string {
        return `${prefix}${this._counter++}`
    }

    private _declare(type: string, code: string): string {
        const v = this._var()
        this._lines.push(`${mxGlslType(type)} ${v} = ${code};`)
        return v
    }

    /** The GLSL of an expression: a literal or a variable */
    emit(e: MxExpr): string {
        if (e.op === 'const') return mxGlslValue(e.type, e.v)
        const done = this._vars.get(e)
        if (done) return done
        let res: string
        switch (e.op) {
        case 'geom': res = this._geomprop(e.geomprop, e.type); break
        case 'tex': {
            res = this._nodeOutput(e.node, 'out')
            if (e.colorspace && !texColorSpaceKind(e.colorspace, this.lifter.workingColorSpace)) {
                // a colour space the GPU does not decode (the texture is raw): the cmlib transform of the sample, which
                // reads this texture as the raw sample
                this._vars.set(e, res)
                res = this.emit(this.lifter.convertColorSpace(e, e.colorspace))
            }
            break
        }
        case 'node': {
            res = this._nodeOutput(e.node, e.output)
            const cs = this._rawImageColorSpace(e.node)
            if (cs) {
                // an image node with procedural texture coordinates (not a tex), same as a tex above
                this._vars.set(e, res)
                res = this.emit(this.lifter.convertColorSpace(e, cs))
            }
            break
        }
        default: res = this._declare(e.type, this._op(e)); break
        }
        this._vars.set(e, res)
        return res
    }

    private _op(e: Extract<MxExpr, {args: MxExpr[]}>): string {
        const a = e.args.map(x => this.emit(x))
        const types = e.args.map(x => x.type)
        const to = (i: number) => cast(a[i], types[i], e.type)
        switch (e.op) {
        case 'add': return `${a[0]} + ${a[1]}`
        case 'subtract': return `${a[0]} - ${a[1]}`
        case 'multiply': return `${a[0]} * ${a[1]}`
        case 'divide': return `${a[0]} / ${a[1]}`
        case 'power': return `pow(${to(0)}, ${to(1)})` // as ND_power_<type>FA: pow(in1, vecN(in2))
        case 'min': return `min(${a[0]}, ${a[1]})`
        case 'max': return `max(${a[0]}, ${a[1]})`
        case 'clamp': return `clamp(${a[0]}, ${a[1]}, ${a[2]})`
        case 'mix': return `mix(${to(0)}, ${to(1)}, ${a[2]})`
        case 'dot': return `dot(${a[0]}, ${a[1]})`
        case 'extract': return mxTypeSize(types[0]) <= 1 ? a[0] : `${a[0]}[${e.index ?? 0}]`
        case 'combine': return `${mxGlslType(e.type)}(${a.join(', ')})`
        case 'ifgreater': return `(${a[0]} > ${a[1]}) ? ${a[2]} : ${a[3]}`
        case 'ifgreatereq': return `(${a[0]} >= ${a[1]}) ? ${a[2]} : ${a[3]}`
        case 'ifequal': return `(${a[0]} == ${a[1]}) ? ${a[2]} : ${a[3]}`
        case 'sin': case 'cos': case 'abs': case 'sqrt': return `${e.op}(${a[0]})`
        // ND_floor_integer, ND_ceil_integer: int(floor(in))
        case 'floor': case 'ceil': return e.type === 'integer' && types[0] !== 'integer' ? `int(${e.op}(${a[0]}))` : `${e.op}(${a[0]})`
        case 'oneminus': return `1.0 - ${a[0]}`
        case 'normalmap': {
            this._addFile('stdlib/genglsl/mx_normalmap.glsl')
            const out = this._var()
            const scale = mxTypeSize(types[1]) === 2 ? a[1] : `vec2(${cast(a[1], types[1], 'float')})`
            this._lines.push(`vec3 ${out};`)
            this._lines.push(`mx_normalmap_vector2(${cast(a[0], types[0], 'vector3')}, ${scale}, ${this._geom3('Nworld')}, ${this._geom3('Tworld')}, ${this._geom3('Bworld')}, ${out});`)
            return out
        }
        }
        throw new Error(`MaterialX: operator ${e.op} has no GLSL`)
    }

    /**
     * The colour space of the file of a color3/color4 image node when the GPU does not decode it (the texture is raw), as
     * ShaderGen's addColorTransformNode
     */
    private _rawImageColorSpace(node: MxNode): string | undefined {
        if (node.category !== 'image') return undefined
        const type = node.outputType('out') || node.type
        const file = node.input('file')
        const cs = (type === 'color3' || type === 'color4') && file?.kind === 'filename' ? file.colorspace : undefined
        return cs && !texColorSpaceKind(cs, this.lifter.workingColorSpace) ? cs : undefined
    }

    /** The variable of an output of a node, emitting the node once */
    private _nodeOutput(node: MxNode, output: string): string {
        let outs = this._nodeOutputs.get(node.id)
        if (!outs) {
            outs = this._emitNode(node)
            this._nodeOutputs.set(node.id, outs)
        }
        return outs[output] ?? outs.out ?? Object.values(outs)[0]
    }

    private _zeroOutputs(node: MxNode, reason: string): Record<string, string> {
        this._unsupported.add(`${node.category} (${reason})`)
        this.doc.warn(`node "${node.id}" (${node.category}) can not be generated: ${reason}, its value is zero`, node.element)
        return Object.fromEntries(node.outputs.map(o => [o.name, mxGlslValue(o.type, [0])]))
    }

    private _emitNode(node: MxNode): Record<string, string> {
        if (!node.nodedef) return this._zeroOutputs(node, 'no nodedef')
        const native = this._emitNative(node)
        if (native) return native
        const impl = this.doc.getGlslImpl(node.nodedef)
        if (!impl) {
            // a nodegraph implementation the lifter did not reduce (an output of a multi-output graph, a cycle, ...)
            const impls = node.outputs.map(o => this.lifter.graph.getImplementationOutput(node, o.name))
            if (impls.every(Boolean)) return Object.fromEntries(node.outputs.map((o, i) => [o.name, this.emit(this.lifter.source(impls[i]!))]))
            return this._zeroOutputs(node, 'no genglsl implementation')
        }
        const decls = this.doc.getNodedefInputs(node.nodedef)
        const source = impl.attrs.sourcecode
        if (source !== undefined && !impl.attrs.function) {
            // SourceCodeNode inline: {{input}} tokens, newlines removed
            const code = source.replace(/\n/g, '').replace(/\{\{([^}]+)\}\}/g, (_, name: string) => {
                const decl = decls.find(d => d.name === name)
                if (!decl) throw new Error(`MaterialX: no input "${name}" on ${node.nodedef!.name}`)
                return this._input(node, decl)
            })
            const out = node.outputs[0]
            return {[out.name]: this._declare(out.type, code)}
        }
        const fn = impl.attrs.function
        const file = impl.attrs.file
        if (!fn || !file || this.doc.library.glsl[file] === undefined) return this._zeroOutputs(node, 'no GLSL source')
        this._addFile(file)
        const args = decls.map(d => this._input(node, d))
        if (node.category === 'image') args.push('vec2(1.0, 1.0)', 'vec2(0.0, 0.0)') // HwImageNode: uv_scale, uv_offset
        const outs: Record<string, string> = {}
        for (const o of node.outputs) {
            const v = this._var()
            this._lines.push(`${mxGlslType(o.type)} ${v} = ${mxGlslValue(o.type, [0])};`)
            outs[o.name] = v
            args.push(v)
        }
        this._lines.push(`${fn}(${args.join(', ')});`)
        return outs
    }

    /** The GLSL argument for an input of a node: a value, a variable, an enumeration index or a sampler */
    private _input(node: MxNode, decl: MxElement): string {
        const type = decl.attrs.type
        if (type === 'filename') return this._sampler(node, decl.name)
        if (type === 'string') {
            const src = node.input(decl.name)
            const value = src?.kind === 'value' ? src.value : decl.attrs.value ?? ''
            const names = (decl.attrs.enum ?? '').split(',').map(s => s.trim())
            const i = decl.attrs.enum ? names.indexOf(value) : -1
            if (decl.attrs.enum && value && i < 0) this.doc.warn(`"${value}" is not a value of ${decl.name} (${decl.attrs.enum})`, node.element)
            return String(Math.max(0, i))
        }
        const e = this.lifter.input(node, decl.name)
        return cast(this.emit(e), e.type, type)
    }

    private _stringInput(node: MxNode, name: string): string {
        const src = node.input(name)
        return src?.kind === 'value' ? src.value : ''
    }

    private _sampler(node: MxNode, input: string): string {
        const src = node.input(input)
        const file = src?.kind === 'filename' ? src.uri : ''
        const type = node.outputType('out') || node.type
        const colorspace = (type === 'color3' || type === 'color4') && src?.kind === 'filename' ? src.colorspace : undefined
        const mode = (n: string): MxAddressMode => {
            const v = this._stringInput(node, n) as MxAddressMode
            return ['constant', 'clamp', 'periodic', 'mirror'].includes(v) ? v : 'periodic'
        }
        const s = {file, colorspace, uaddress: mode('uaddressmode'), vaddress: mode('vaddressmode'), filter: this._stringInput(node, 'filtertype') || 'linear'}
        const same = this._samplers.find(x => x.file === s.file && x.colorspace === s.colorspace && x.uaddress === s.uaddress && x.vaddress === s.vaddress && x.filter === s.filter)
        if (same) return same.name
        const name = `mx_tex${this._samplers.length}`
        this._samplers.push({name, ...s})
        return name
    }

    /** The nodes of MaterialXGenHw/Nodes */
    private _emitNative(node: MxNode): Record<string, string> | undefined {
        const out = node.outputs[0]
        const space = () => {
            const s = this._stringInput(node, 'space') || node.nodedef && this.doc.getNodedefInput(node.nodedef, 'space')?.attrs.value || 'object'
            return spaces.indexOf(s) === 2 ? 'world' : 'object'
        }
        const one = (code: string) => ({[out.name]: this._declare(out.type, code)})
        switch (node.category) {
        case 'position': return one(this._geom3(space() === 'world' ? 'Pworld' : 'Pobject'))
        case 'normal': return one(this._geom3(space() === 'world' ? 'Nworld' : 'Nobject'))
        case 'tangent': return one(this._geom3(space() === 'world' ? 'Tworld' : 'Tobject'))
        case 'bitangent': return one(this._geom3(space() === 'world' ? 'Bworld' : 'Bobject'))
        case 'texcoord': {
            const index = Math.round((this.lifter.input(node, 'index') as {v?: number[]}).v?.[0] ?? 0)
            const uv = this._texcoord(index)
            return one(out.type === 'vector3' ? `vec3(${uv}, 0.0)` : uv)
        }
        case 'geomcolor': {
            const index = Math.round((this.lifter.input(node, 'index') as {v?: number[]}).v?.[0] ?? 0)
            const c = this._color(index)
            return one(out.type === 'float' ? `${c}.r` : out.type === 'color3' ? `${c}.rgb` : c)
        }
        case 'geompropvalue': case 'geompropvalueuniform': {
            // a named primvar of the geometry: not read from three.js geometries yet, its default is used
            const name = this._stringInput(node, 'geomprop')
            this.doc.warn(`geompropvalue "${name}" is not read from the geometry, its default is used`, node.element)
            return one(this.emit(this.lifter.input(node, 'default')))
        }
        case 'time': this._usesTime = true; return one('mx_time')
        case 'frame': this._usesFrame = true; return one('mx_frame')
        case 'transformpoint': case 'transformvector': case 'transformnormal': {
            // HwTransformNode: the values as given, the nodedef defaults are empty (no matrix, a pass-through)
            const str = (n: string) => this._stringInput(node, n) || node.nodedef && this.doc.getNodedefInput(node.nodedef, n)?.attrs.value || ''
            const from = str('fromspace')
            const to = str('tospace')
            const inE = this.lifter.input(node, 'in')
            const v = cast(this.emit(inE), inE.type, 'vector3')
            const w = node.category === 'transformpoint' ? '1.0' : '0.0'
            const toWorld = (from === 'model' || from === 'object') && to === 'world'
            const toObject = from === 'world' && (to === 'model' || to === 'object')
            let m = ''
            if (toWorld || toObject) {
                this._usesModelMatrix = true
                // HwTransformNode: world matrix and its inverse; for normals the inverse transpose and the transpose
                if (node.category === 'transformnormal') m = toWorld ? 'transpose(inverse(modelMatrix))' : 'transpose(modelMatrix)'
                else m = toWorld ? 'modelMatrix' : 'inverse(modelMatrix)'
            }
            const code = m ? `(${m} * vec4(${v}, ${w})).xyz` : `(vec4(${v}, ${w})).xyz`
            return one(node.category === 'transformnormal' ? `normalize(${code})` : code)
        }
        default: return undefined
        }
    }

    // region geometry

    /** A geomprop (a `geompropdef` like `Nworld`, `UV0`) */
    private _geomprop(gp: MxElement, type: string): string {
        const a = gp.attrs
        const world = a.space === 'world'
        let code: string
        switch (a.geomprop) {
        case 'position': code = this._geom3(world ? 'Pworld' : 'Pobject'); break
        case 'normal': code = this._geom3(world ? 'Nworld' : 'Nobject'); break
        case 'tangent': code = this._geom3(world ? 'Tworld' : 'Tobject'); break
        case 'bitangent': code = this._geom3(world ? 'Bworld' : 'Bobject'); break
        case 'texcoord': code = this._texcoord(Number(a.index ?? 0) || 0); return type === 'vector3' ? `vec3(${code}, 0.0)` : code
        case 'geomcolor': code = this._color(Number(a.index ?? 0) || 0); return type === 'float' ? `${code}.r` : type === 'color3' ? `${code}.rgb` : code
        default:
            this.doc.warn(`geomprop "${a.geomprop}" (${gp.name}) is not supported, its value is zero`, gp)
            return mxGlslValue(type, [0])
        }
        return code
    }

    private _geom3(name: 'Pobject' | 'Pworld' | 'Nobject' | 'Nworld' | 'Tobject' | 'Tworld' | 'Bobject' | 'Bworld'): string {
        this._geom.add(name)
        // the tangent frames are computed in the prologue from the positions, normals and uv0
        if (name[0] === 'T' || name[0] === 'B') {
            const sp = name.slice(1)
            this._geom.add('P' + sp).add('N' + sp).add('uv0')
        }
        return `mx_${name}`
    }

    private _texcoord(i: number): string {
        if (i < 0 || i > 3) {
            this.doc.warn(`texcoord index ${i} is not supported (0 to 3), uv0 is used`)
            i = 0
        }
        this._geom.add('uv' + i)
        return `mxv_uv${i}`
    }

    private _color(i: number): string {
        if (i !== 0) this.doc.warn(`geomcolor index ${i} is not supported, the vertex colour (index 0) is used`)
        this._geom.add('color0')
        return 'mxv_color0'
    }

    /** Fragment statements for the geometric values: normalized varyings and the tangent frames */
    private _geomPrologue(): string[] {
        const g = this._geom
        const lines: string[] = []
        for (const sp of ['object', 'world']) {
            const S = sp === 'world' ? 'world' : 'object'
            if (g.has('P' + S)) lines.push(`vec3 mx_P${S} = mxv_P${S};`)
            if (g.has('N' + S)) lines.push(`vec3 mx_N${S} = normalize(mxv_N${S});`)
            if (g.has('T' + S) || g.has('B' + S)) {
                // MaterialX reads the tangent stream; without one (three.js uses it only for its normal maps) the frame is
                // made from the derivatives of the position and uv0, as three.js getTangentFrame (normalmap_pars_fragment)
                lines.push(
                    `vec3 mx_T${S}, mx_B${S};`,
                    '#ifdef USE_TANGENT',
                    `mx_T${S} = normalize(mxv_T${S});`,
                    `mx_B${S} = normalize(cross(mx_N${S}, mx_T${S}) * mxv_tangentW);`,
                    '#else',
                    `mx_tangent_frame(mx_P${S}, mx_N${S}, mxv_uv0, mx_T${S}, mx_B${S});`,
                    '#endif',
                )
            }
        }
        return lines
    }

    private _varyings(): string[] {
        const g = this._geom
        const v: string[] = []
        for (const n of ['Pobject', 'Pworld', 'Nobject', 'Nworld']) if (g.has(n)) v.push(`varying vec3 mxv_${n};`)
        const tangents = ['Tobject', 'Tworld', 'Bobject', 'Bworld'].filter(n => g.has(n))
        if (tangents.length) {
            v.push('#ifdef USE_TANGENT')
            if (g.has('Tobject') || g.has('Bobject')) v.push('varying vec3 mxv_Tobject;')
            if (g.has('Tworld') || g.has('Bworld')) v.push('varying vec3 mxv_Tworld;')
            v.push('varying float mxv_tangentW;', '#endif')
        }
        for (let i = 0; i < 4; i++) if (g.has('uv' + i)) v.push(`varying vec2 mxv_uv${i};`)
        if (g.has('color0')) v.push('varying vec4 mxv_color0;')
        return v
    }

    private _fragmentPars(): string {
        const lines: string[] = ['// MaterialX (genglsl)', ...this._varyings()]
        for (const s of this._samplers) lines.push(`uniform sampler2D ${s.name};`)
        if (this._usesTime) lines.push('uniform float mx_time;')
        if (this._usesFrame) lines.push('uniform float mx_frame;')
        if (this._usesModelMatrix) lines.push('uniform mat4 modelMatrix;')
        const g = this._geom
        if (['Tobject', 'Tworld', 'Bobject', 'Bworld'].some(n => g.has(n))) {
            lines.push(`#ifndef USE_TANGENT
void mx_tangent_frame(vec3 pos, vec3 N, vec2 uv, out vec3 T, out vec3 B) {
    vec3 q0 = dFdx(pos);
    vec3 q1 = dFdy(pos);
    vec2 st0 = dFdx(uv);
    vec2 st1 = dFdy(uv);
    vec3 q1perp = cross(q1, N);
    vec3 q0perp = cross(N, q0);
    T = q1perp * st0.x + q0perp * st1.x;
    B = q1perp * st0.y + q0perp * st1.y;
    float det = max(dot(T, T), dot(B, B));
    float scale = (det == 0.0) ? 0.0 : inversesqrt(det);
    T *= scale;
    B *= scale;
}
#endif`)
        }
        if (this._files.some(f => f.startsWith('pbrlib/'))) {
            // defined by GlslShaderGenerator::emitPixelStage (GenOptions defaults: analytic albedo, 2 iterations), used by
            // the pbrlib files that have value nodes (the hair absorption nodes are in mx_chiang_hair_bsdf.glsl)
            // and the closure type of GlslSyntax (emitTypeDefinitions)
            lines.push('#define DIRECTIONAL_ALBEDO_METHOD 0', '#define AIRY_FRESNEL_ITERATIONS 2', 'struct BSDF { vec3 response; vec3 throughput; };')
        }
        for (const f of this._files) lines.push(this._fileSource(f))
        return lines.join('\n')
    }

    private _vertexPars(): string {
        const g = this._geom
        const lines = [...this._varyings(), MX_TEXCOORD_GLSL]
        for (let i = 1; i < 4; i++) if (g.has('uv' + i)) lines.push(`#ifndef USE_UV${i}`, `attribute vec2 uv${i};`, '#endif')
        if (g.has('color0')) lines.push('#if !defined( USE_COLOR ) && !defined( USE_COLOR_ALPHA )', 'attribute vec4 color;', '#endif')
        return lines.join('\n')
    }

    private _vertexMain(): string {
        const g = this._geom
        const lines: string[] = []
        if (g.has('Pobject')) lines.push('mxv_Pobject = position;')
        if (g.has('Pworld')) {
            // as worldpos_vertex
            lines.push('vec4 mxWorldPosition = vec4( transformed, 1.0 );',
                '#ifdef USE_BATCHING', 'mxWorldPosition = batchingMatrix * mxWorldPosition;', '#endif',
                '#ifdef USE_INSTANCING', 'mxWorldPosition = instanceMatrix * mxWorldPosition;', '#endif',
                'mxv_Pworld = ( modelMatrix * mxWorldPosition ).xyz;')
        }
        if (g.has('Nobject')) lines.push('mxv_Nobject = normal;')
        // view to world space as three.js inverseTransformDirection (common), written out: the G-buffer vertex shader has
        // no <common>
        const toWorld = (v: string) => `normalize( ( vec4( ${v}, 0.0 ) * viewMatrix ).xyz )`
        if (g.has('Nworld')) lines.push(`mxv_Nworld = ${toWorld(this.unlit ? 'normalMatrix * normal' : 'transformedNormal')};`)
        if (['Tobject', 'Tworld', 'Bobject', 'Bworld'].some(n => g.has(n))) {
            lines.push('#ifdef USE_TANGENT')
            if (g.has('Tobject') || g.has('Bobject')) lines.push('mxv_Tobject = tangent.xyz;')
            // as mxv_Nworld: the tangent of defaultnormal_vertex, with the batching, instancing and skinning transforms
            if (g.has('Tworld') || g.has('Bworld')) lines.push(this.unlit ? 'mxv_Tworld = normalize( ( modelMatrix * vec4( tangent.xyz, 0.0 ) ).xyz );' : `mxv_Tworld = ${toWorld('transformedTangent')};`)
            lines.push('mxv_tangentW = tangent.w;', '#endif')
        }
        if (g.has('uv0')) lines.push('mxv_uv0 = mx_texcoord( uv );')
        for (let i = 1; i < 4; i++) if (g.has('uv' + i)) lines.push(`mxv_uv${i} = mx_texcoord( uv${i} );`)
        if (g.has('color0')) lines.push('#if defined( USE_COLOR_ALPHA )', 'mxv_color0 = color;', '#elif defined( USE_COLOR )', 'mxv_color0 = vec4( color, 1.0 );', '#else', 'mxv_color0 = color;', '#endif')
        return lines.join('\n')
    }

    // endregion

    // region files

    /** Adds a GLSL file of the library (and its includes, first) */
    private _addFile(file: string) {
        if (this._fileSet.has(file)) return
        this._fileSet.add(file)
        // the environment of GlslShaderGenerator::emitSpecularEnvironment (none: three.js does the lighting), emitted
        // before the node code: pbrlib files call it
        const env = 'pbrlib/genglsl/lib/mx_environment_none.glsl'
        if (file.startsWith('pbrlib/') && !this._fileSet.has(env)) this._addFile(env)
        const src = this.doc.library.glsl[file]
        if (src === undefined) throw new Error(`MaterialX: GLSL file "${file}" is not in the library`)
        for (const m of src.matchAll(/^\s*#include\s+"([^"]+)"/gm)) this._addFile(this._resolveInclude(file, m[1]))
        this._files.push(file)
    }

    /** ShaderGenerator::emitBlock: an include is relative to the file, else to the library */
    private _resolveInclude(file: string, inc: string): string {
        inc = inc.replace('$fileTransformUv', 'mx_transform_uv.glsl') // three.js flips images on upload (flipY), not vflip
        const dir = file.slice(0, file.lastIndexOf('/') + 1)
        const rel = normalizePath(dir + inc)
        return this.doc.library.glsl[rel] !== undefined ? rel : normalizePath(inc)
    }

    /** The source of a file with its includes taken out (emitted before it) and the tokens replaced */
    private _fileSource(file: string): string {
        return `// ${file}\n` + this.doc.library.glsl[file]
            .replace(/^\s*#include\s+"[^"]+"\s*$/gm, '')
            .replace(/\$texSamplerSignature/g, 'sampler2D tex_sampler')
            .replace(/\$texSamplerSampler2D/g, 'tex_sampler')
            .replace(/\$closureDataConstructor/g, 'ClosureData(closureType, L, V, N, P, occlusion)') // HW::CLOSURE_DATA_CONSTRUCTOR
    }

    // endregion
}

/** The targets that are a vec3 in the material: colours and normals */
function targetIsVector(t: MxTarget): boolean {
    return t === 'color' || t === 'emissive' || t === 'specularColor' || t === 'sheenColor' || t === 'attenuationColor' || t === 'normal' || t === 'clearcoatNormal'
}

/** Converts a GLSL value between MaterialX types of different sizes (scalars fill, vectors are cut or padded) */
export function cast(code: string, from: string, to: string): string {
    if (from === to) return code
    const fs = mxTypeSize(from), ts = mxTypeSize(to)
    const tt = mxGlslType(to)
    if (from === 'integer' && to === 'float') return `float(${code})`
    if (from === 'float' && to === 'integer') return `int(${code})`
    if (fs === ts && tt === mxGlslType(from)) return code // color3 and vector3 are both vec3
    if (fs === 1) return ts === 1 ? `${tt}(${code})` : `${tt}(${code})`
    if (ts === 1) return `${code}.x`
    if (ts < fs) return `${code}.${'xyzw'.slice(0, ts)}`
    const pad = Array.from({length: ts - fs}, (_, i) => to === 'color4' || i + fs === 3 ? '1.0' : '0.0')
    return `${tt}(${code}, ${pad.join(', ')})`
}

function normalizePath(p: string): string {
    const parts: string[] = []
    for (const s of p.split('/')) {
        if (s === '.' || s === '') continue
        if (s === '..') parts.pop()
        else parts.push(s)
    }
    return parts.join('/')
}
