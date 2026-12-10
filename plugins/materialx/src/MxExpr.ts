import {MxElement, mxParseValue, mxTypeSize} from './MxElement'
import {type MxGraph, MxNode, type MxScope, type MxSource} from './MxGraph'

/**
 * A 2D affine transform of texture coordinates, `uv' = M * (uv, 1)`, row major 3x3 like three.js `Matrix3.set`
 * (the last row is 0, 0, 1), on the uv set `channel`.
 */
export interface MxUvTransform {
    channel: number
    matrix: number[]
}

/** The address mode of a texture axis, from `uaddressmode`/`vaddressmode` */
export type MxAddressMode = 'constant' | 'clamp' | 'periodic' | 'mirror'

/**
 * A value of a material input as an expression: constants, textures and graph values combined with operators.
 * The surface mappings combine the inputs of a surface shader with it; the binder turns each result into a material
 * property, a map, or generated GLSL.
 */
export type MxExpr =
    | {op: 'const', type: string, v: number[]}
    /** An `image` node with a constant file and an affine texture coordinate: a texture a material map can use */
    | {op: 'tex', type: string, node: MxNode, file: string, colorspace: string | undefined, uv: MxUvTransform, uaddress: MxAddressMode, vaddress: MxAddressMode, filter: string}
    /** An output of a graph node that is not translated to an expression: generated as GLSL */
    | {op: 'node', type: string, node: MxNode, output: string}
    /** A geometric property, like `Nworld` or `UV0` */
    | {op: 'geom', type: string, geomprop: MxElement}
    /** An operator: the result has `type`, `args` are the operands */
    | {op: MxExprOp, type: string, args: MxExpr[], index?: number}

/** The operators of {@link MxExpr} */
export type MxExprOp = 'add' | 'subtract' | 'multiply' | 'divide' | 'power' | 'min' | 'max' | 'clamp' | 'mix' | 'extract' | 'combine' | 'normalmap' | 'ifgreater' | 'ifgreatereq' | 'ifequal' | 'dot' | 'sin' | 'cos' | 'abs' | 'sqrt' | 'floor' | 'ceil' | 'oneminus'

export function mxConst(type: string, v: number | number[]): MxExpr {
    const size = Math.max(1, mxTypeSize(type))
    const arr = Array.isArray(v) ? v.slice() : new Array(size).fill(v)
    return {op: 'const', type, v: arr}
}

export function isConst(e: MxExpr | undefined): e is {op: 'const', type: string, v: number[]} {
    return e?.op === 'const'
}

/** The number of a scalar constant (or a constant with all components equal), else undefined */
export function constNumber(e: MxExpr | undefined): number | undefined {
    if (!isConst(e)) return undefined
    const v = e.v
    return v.every(x => x === v[0]) ? v[0] : undefined
}

/** True when the expression is a constant equal to `value` (all components) */
export function isConstNear(e: MxExpr | undefined, value: number, eps = 1e-6): boolean {
    const n = constNumber(e)
    return n !== undefined && Math.abs(n - value) <= eps
}

const componentWise: Partial<Record<MxExprOp, (...a: number[]) => number>> = {
    add: (a, b) => a + b,
    subtract: (a, b) => a - b,
    multiply: (a, b) => a * b,
    divide: (a, b) => a / b,
    power: (a, b) => Math.pow(a, b),
    min: (a, b) => Math.min(a, b),
    max: (a, b) => Math.max(a, b),
    clamp: (a, lo, hi) => Math.min(Math.max(a, lo), hi),
    mix: (bg, fg, t) => bg * (1 - t) + fg * t,
    sin: Math.sin,
    cos: Math.cos,
    abs: Math.abs,
    sqrt: Math.sqrt,
    floor: Math.floor,
    ceil: Math.ceil,
    oneminus: a => 1 - a,
}

/** Broadcasts the components of a constant to `size` (a scalar fills every component) */
function broadcast(v: number[], size: number): number[] {
    if (v.length === size) return v
    if (v.length === 1) return new Array(size).fill(v[0])
    return Array.from({length: size}, (_, i) => v[i] ?? 0)
}

/**
 * Makes an operator expression, folding it to a constant when every operand is constant, and simplifying multiplications
 * by 1, additions of 0 and the like.
 */
export function mxOp(op: MxExprOp, type: string, args: MxExpr[], index?: number): MxExpr {
    const size = Math.max(1, mxTypeSize(type))
    if (args.every(isConst)) {
        const cv = (args as {v: number[]}[]).map(a => a.v)
        const f = componentWise[op]
        if (f) return mxConst(type, Array.from({length: size}, (_, i) => f(...cv.map(v => broadcast(v, size)[i]))))
        switch (op) {
        case 'extract': {
            // a matrix gives a column (ND_extract_matrix33/44, `{{in}}[{{index}}]` in GLSL): the literal takes the
            // values in document order (see MxGlslGenerator), so column i is the values i * n to i * n + n - 1
            const i = index ?? 0
            const n = args[0].type === 'matrix33' ? 3 : args[0].type === 'matrix44' ? 4 : 0
            return mxConst(type, n ? broadcast(cv[0], n * n).slice(i * n, i * n + n) : [cv[0][i] ?? 0])
        }
        case 'combine': return mxConst(type, cv.flat().slice(0, size))
        case 'dot': return mxConst(type, [cv[0].reduce((s, x, i) => s + x * (cv[1][i] ?? 0), 0)])
        case 'ifgreater': return mxConst(type, (cv[0][0] > cv[1][0] ? cv[2] : cv[3]).slice())
        case 'ifgreatereq': return mxConst(type, (cv[0][0] >= cv[1][0] ? cv[2] : cv[3]).slice())
        case 'ifequal': return mxConst(type, (cv[0][0] === cv[1][0] ? cv[2] : cv[3]).slice())
        default: break
        }
    }
    const [a, b] = args
    switch (op) {
    case 'multiply': if (isConstNear(b, 1) && a.type === type) return a; if (isConstNear(a, 1) && b.type === type) return b; break
    case 'divide': if (isConstNear(b, 1) && a.type === type) return a; break
    case 'add': if (isConstNear(b, 0) && a.type === type) return a; if (isConstNear(a, 0) && b.type === type) return b; break
    case 'subtract': if (isConstNear(b, 0) && a.type === type) return a; break
    case 'power': if (isConstNear(b, 1) && a.type === type) return a; break
    case 'mix': if (isConstNear(args[2], 0) && a.type === type) return a; if (isConstNear(args[2], 1) && b.type === type) return b; break
    default: break
    }
    return {op, type, args, index}
}

/** The node categories lifted to an operator of the same name (MaterialX inputs in order) */
const liftedOps: Record<string, {op: MxExprOp, inputs: string[]}> = {
    add: {op: 'add', inputs: ['in1', 'in2']},
    subtract: {op: 'subtract', inputs: ['in1', 'in2']},
    multiply: {op: 'multiply', inputs: ['in1', 'in2']},
    divide: {op: 'divide', inputs: ['in1', 'in2']},
    power: {op: 'power', inputs: ['in1', 'in2']},
    min: {op: 'min', inputs: ['in1', 'in2']},
    max: {op: 'max', inputs: ['in1', 'in2']},
    clamp: {op: 'clamp', inputs: ['in', 'low', 'high']},
    mix: {op: 'mix', inputs: ['bg', 'fg', 'mix']},
    dotproduct: {op: 'dot', inputs: ['in1', 'in2']},
    ifgreater: {op: 'ifgreater', inputs: ['value1', 'value2', 'in1', 'in2']},
    ifgreatereq: {op: 'ifgreatereq', inputs: ['value1', 'value2', 'in1', 'in2']},
    ifequal: {op: 'ifequal', inputs: ['value1', 'value2', 'in1', 'in2']},
    sin: {op: 'sin', inputs: ['in']},
    cos: {op: 'cos', inputs: ['in']},
    absval: {op: 'abs', inputs: ['in']},
    sqrt: {op: 'sqrt', inputs: ['in']},
    floor: {op: 'floor', inputs: ['in']},
    ceil: {op: 'ceil', inputs: ['in']},
}

const channelIndex: Record<string, number> = {r: 0, g: 1, b: 2, a: 3, x: 0, y: 1, z: 2, w: 3}

/** Options of {@link MxLifter} */
export interface MxLifterOptions {
    /**
     * The colour space everything is converted to, three.js works in linear Rec.709 (sRGB primaries).
     * @default 'lin_rec709'
     */
    workingColorSpace?: string
}

/**
 * Lifts the sources of a {@link MxGraph} to {@link MxExpr}s: constants (converted to the working colour space), the
 * arithmetic nodes as operators (folded when constant), `image` nodes with an affine texture coordinate as textures,
 * the nodes implemented by a nodegraph and not by GLSL (`tiledimage`, `gltf_image`, `UsdUVTexture`, `place2d`, ...)
 * through their implementation, and the other nodes as graph values for the GLSL generator.
 * The result is a DAG: a node is lifted once.
 */
export class MxLifter {
    readonly graph: MxGraph
    readonly workingColorSpace: string
    private readonly _cache = new Map<string, MxExpr>()
    private readonly _synthetic: MxElement
    private readonly _syntheticScope: MxScope

    constructor(graph: MxGraph, options: MxLifterOptions = {}) {
        this.graph = graph
        this.workingColorSpace = options.workingColorSpace ?? 'lin_rec709'
        // in the working colour space: its values are converted already, they do not inherit the colour space of the
        // document root (which would convert them again, endlessly)
        this._synthetic = new MxElement('nodegraph', {name: '__mx_colorspace', colorspace: this.workingColorSpace}, graph.doc.root)
        this._syntheticScope = {graph: this._synthetic, parent: graph.rootScope, prefix: '__mx_colorspace/'}
    }

    /** Lifts an input of a node */
    input(node: MxNode, name: string): MxExpr {
        const src = node.input(name)
        if (src) return this.source(src)
        const decl = node.nodedef && this.graph.doc.getNodedefInput(node.nodedef, name)
        return mxConst(decl?.type || 'float', 0)
    }

    /** Lifts a source */
    source(src: MxSource): MxExpr {
        switch (src.kind) {
        case 'value': {
            const type = src.type
            const size = mxTypeSize(type)
            if (!size) return mxConst('float', 0) // strings (handled by the nodes that read them)
            const c = mxConst(type, mxParseValue(type, src.value))
            if ((type === 'color3' || type === 'color4') && src.colorspace && src.colorspace !== this.workingColorSpace) return this.convertColorSpace(c, src.colorspace)
            return c
        }
        case 'filename': return mxConst('float', 0) // only read by image nodes, see _liftImage
        case 'geomprop': return {op: 'geom', type: src.type, geomprop: src.geomprop}
        case 'node': return this.nodeOutput(src.node, src.output, src.type)
        }
    }

    /**
     * Converts a colour expression from a colour space to the working one, with the cmlib nodegraph
     * (`<from>_to_lin_rec709`), so a constant folds to the converted constant.
     * A texture (the `tex` of an image node) gets the transform node after its image node, in its scope, as
     * ShaderGraph::addColorTransformNode; the binder keeps the textures the GPU decodes (sRGB, linear) as maps, the
     * generator converts the others.
     */
    convertColorSpace(e: MxExpr, from: string): MxExpr {
        const category = `${from}_to_${this.workingColorSpace}`
        const doc = this.graph.doc
        if (!doc.getNodedefsByCategory(category).length) {
            doc.warn(`colour space "${from}" is not supported, the value is used as it is`)
            return e
        }
        if (e.op === 'tex' || e.op === 'node' && e.node.category === 'image') {
            const image = e.node
            const scope = image.scope
            let name = '__mx_cs_' + image.element.name
            while (scope.graph.getChild(name)) name += '_'
            // not added to the graph: its input finds the image node by name in the scope
            const el = new MxElement(category, {name, type: e.type}, this._synthetic)
            el.addChild(new MxElement('input', {name: 'in', type: e.type, nodename: image.element.name}))
            return this.nodeOutput(this.graph.getNode(el, scope), 'out', e.type)
        }
        if (!isConst(e)) return e
        const name = this._synthetic.createValidChildName('cs')
        const el = this._synthetic.addChild(new MxElement(category, {name, type: e.type}))
        el.addChild(new MxElement('input', {name: 'in', type: e.type, value: e.v.join(', ')}))
        const node = this.graph.getNode(el, this._syntheticScope)
        return this.nodeOutput(node, 'out', e.type)
    }

    /** Lifts an output of a node */
    nodeOutput(node: MxNode, output: string, type: string): MxExpr {
        const key = node.id + '.' + output
        const cached = this._cache.get(key)
        if (cached) return cached
        const placeholder: MxExpr = {op: 'node', type, node, output}
        this._cache.set(key, placeholder) // cycle guard
        const res = this._lift(node, output, type) ?? placeholder
        this._cache.set(key, res)
        return res
    }

    private _lift(node: MxNode, output: string, type: string): MxExpr | undefined {
        const cat = node.category
        const outType = node.outputType(output) || type
        const lifted = liftedOps[cat]
        // (the boolean if* nodes output true or false, they have no in1 and in2)
        // a matrix product or quotient is not component-wise: its genglsl implementation (mx_matrix_mul, mx_inverse)
        const matrixProduct = outType.startsWith('matrix') && (lifted?.op === 'multiply' || lifted?.op === 'divide')
        if (lifted && outType !== 'boolean' && !matrixProduct) return mxOp(lifted.op, outType, lifted.inputs.map(i => this.input(node, i)))
        switch (cat) {
        case 'constant': return this.input(node, 'value')
        case 'dot': return this.input(node, 'in') // the pass-through node
        case 'extract': {
            const idx = constNumber(this.input(node, 'index'))
            if (idx === undefined) return undefined
            return mxOp('extract', outType, [this.input(node, 'in')], idx)
        }
        case 'separate2': case 'separate3': case 'separate4': {
            const ch = channelIndex[output.replace(/^out/, '')]
            if (ch === undefined) return undefined
            return mxOp('extract', outType, [this.input(node, 'in')], ch)
        }
        case 'combine2': case 'combine3': case 'combine4': {
            const n = Number(cat.slice(-1))
            return mxOp('combine', outType, Array.from({length: n}, (_, i) => this.input(node, 'in' + (i + 1))))
        }
        case 'normalmap': return this._liftNormalmap(node)
        case 'image': return this._liftImage(node, outType)
        case 'switch': {
            const which = constNumber(this.input(node, 'which'))
            if (which === undefined) break
            // as NG_switch_<type>: ifgreater(k, which, in<k>, ...) for k = 1 to 10, then 0
            if (which >= 10) return mxConst(outType, 0)
            return this.input(node, 'in' + (Math.max(Math.floor(which), 0) + 1))
        }
        default: break
        }
        // a node implemented by a nodegraph and not by GLSL: lift its implementation
        if (node.nodedef && !this.graph.doc.getGlslImpl(node.nodedef)) {
            const impl = this.graph.getImplementationOutput(node, output)
            if (impl) return this.source(impl)
        }
        return undefined
    }

    private _liftNormalmap(node: MxNode): MxExpr | undefined {
        // only the default frame (Nworld, Tworld, Bworld) maps onto a normal map
        for (const n of ['normal', 'tangent', 'bitangent']) if (node.input(n)?.kind !== 'geomprop') return undefined
        return mxOp('normalmap', 'vector3', [this.input(node, 'in'), this.input(node, 'scale')])
    }

    private _liftImage(node: MxNode, type: string): MxExpr | undefined {
        const file = node.input('file')
        if (file?.kind !== 'filename' || !file.uri) return undefined
        const uv = this.uvTransform(node.input('texcoord'))
        if (!uv) return undefined
        const str = (n: string) => {
            const s = node.input(n)
            return s?.kind === 'value' ? s.value : ''
        }
        const mode = (n: string): MxAddressMode => {
            const v = str(n) as MxAddressMode
            return ['constant', 'clamp', 'periodic', 'mirror'].includes(v) ? v : 'periodic'
        }
        // as ShaderGen: the colour space of a file applies to a color3/color4 image only (ShaderGraph::populateColorTransformMap)
        const colorspace = type === 'color3' || type === 'color4' ? file.colorspace : undefined
        return {op: 'tex', type, node, file: file.uri, colorspace, uv, uaddress: mode('uaddressmode'), vaddress: mode('vaddressmode'), filter: str('filtertype') || 'linear'}
    }

    /**
     * The affine transform of a texture coordinate source, or undefined when it is not affine with constant parameters.
     * Follows `texcoord` nodes and `UVn` geomprops (the uv set), `add`/`subtract`/`multiply`/`divide` by constants,
     * `rotate2d` by a constant, `switch` with a constant `which`, and nodes implemented by a nodegraph (`place2d`, ...).
     */
    uvTransform(src: MxSource | undefined): MxUvTransform | undefined {
        if (!src) return undefined
        if (src.kind === 'geomprop') {
            const gp = src.geomprop
            if (gp.attrs.geomprop !== 'texcoord') return undefined
            return {channel: Number(gp.attrs.index ?? 0) || 0, matrix: [1, 0, 0, 0, 1, 0, 0, 0, 1]}
        }
        if (src.kind !== 'node') return undefined
        const node = src.node
        const constVec2 = (name: string): number[] | undefined => {
            const e = this.input(node, name)
            if (!isConst(e)) return undefined
            return e.v.length === 1 ? [e.v[0], e.v[0]] : e.v.slice(0, 2)
        }
        const affine = (inputName: string, m: number[]): MxUvTransform | undefined => {
            const inner = this.uvTransform(node.input(inputName))
            if (!inner) return undefined
            return {channel: inner.channel, matrix: mulMat3(m, inner.matrix)}
        }
        switch (node.category) {
        case 'texcoord': {
            const idx = constNumber(this.input(node, 'index')) ?? 0
            return {channel: idx, matrix: [1, 0, 0, 0, 1, 0, 0, 0, 1]}
        }
        case 'add': case 'subtract': case 'multiply': case 'divide': {
            // the uv is in1, a constant in2 (or in1 for add and multiply)
            let uvInput = 'in1'
            let k = constVec2('in2')
            if (!k && (node.category === 'add' || node.category === 'multiply')) {
                k = constVec2('in1')
                uvInput = 'in2'
            }
            if (!k) return undefined
            switch (node.category) {
            case 'add': return affine(uvInput, [1, 0, k[0], 0, 1, k[1], 0, 0, 1])
            case 'subtract': return affine(uvInput, [1, 0, -k[0], 0, 1, -k[1], 0, 0, 1])
            case 'multiply': return affine(uvInput, [k[0], 0, 0, 0, k[1], 0, 0, 0, 1])
            case 'divide': return k[0] && k[1] ? affine(uvInput, [1 / k[0], 0, 0, 0, 1 / k[1], 0, 0, 0, 1]) : undefined
            }
            return undefined
        }
        case 'rotate2d': {
            const amount = constNumber(this.input(node, 'amount'))
            if (amount === undefined) return undefined
            // mx_rotate_vector2: (ca*x + sa*y, -sa*x + ca*y), amount in degrees
            const r = amount * Math.PI / 180
            const ca = Math.cos(r), sa = Math.sin(r)
            return affine('in', [ca, sa, 0, -sa, ca, 0, 0, 0, 1])
        }
        case 'switch': {
            const which = constNumber(this.input(node, 'which'))
            if (which === undefined || which >= 10) return undefined // 10 and above: a constant 0 (NG_switch_vector2)
            return this.uvTransform(node.input('in' + (Math.max(Math.floor(which), 0) + 1)))
        }
        case 'constant': return undefined
        default: break
        }
        if (node.nodedef && !this.graph.doc.getGlslImpl(node.nodedef)) {
            return this.uvTransform(this.graph.getImplementationOutput(node, src.output))
        }
        return undefined
    }
}

/** a * b for row major 3x3 matrices */
export function mulMat3(a: number[], b: number[]): number[] {
    const r = new Array(9).fill(0)
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) r[i * 3 + j] += a[i * 3 + k] * b[k * 3 + j]
    return r
}

/** A readable form of an expression, for messages and tests */
export function mxExprToString(e: MxExpr): string {
    switch (e.op) {
    case 'const': return e.v.length === 1 ? String(+e.v[0].toFixed(6)) : `(${e.v.map(x => +x.toFixed(6)).join(', ')})`
    case 'tex': return `tex(${e.file}${e.uv.channel ? ', uv' + e.uv.channel : ''})`
    case 'node': return `node(${e.node.category} ${e.node.id}${e.output !== 'out' ? '.' + e.output : ''})`
    case 'geom': return `geom(${e.geomprop.name})`
    default: return `${e.op}${e.index !== undefined ? '[' + e.index + ']' : ''}(${e.args.map(mxExprToString).join(', ')})`
    }
}
