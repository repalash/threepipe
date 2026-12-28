import {MxElement, mxParseValue} from './MxElement'
import {MxDocument} from './MxDocument'

/** Where an input of a node gets its value from, after following the bindings */
export type MxSource =
    /** A literal value (from the node, an interface, or the nodedef default) */
    | {kind: 'value', type: string, value: string, colorspace?: string}
    /** A file name, with the `fileprefix` applied */
    | {kind: 'filename', type: 'filename', uri: string, colorspace?: string}
    /** An output of a node */
    | {kind: 'node', type: string, node: MxNode, output: string}
    /** A geometric property, from a `defaultgeomprop` of the nodedef: `UV0`, `Nworld`, ... (a `geompropdef`) */
    | {kind: 'geomprop', type: string, geomprop: MxElement}

/**
 * The graph a node is in: the document, a nodegraph of the document, or the nodegraph that implements a node instance
 * (then `instance` is that node and the `interfacename` bindings read its inputs).
 */
export interface MxScope {
    graph: MxElement
    instance?: MxNode
    parent?: MxScope
    /** Prefix of the ids of the nodes in this scope */
    prefix: string
}

/**
 * A node instance in a scope: a node of the document, or a node inside the nodegraph implementation of another node.
 */
export class MxNode {
    readonly id: string
    readonly element: MxElement
    readonly scope: MxScope
    /** The nodedef, for a surface shader that matches none the default one of its category (see {@link leftOutInputs}) */
    readonly nodedef?: MxElement
    /** The inputs set on the node that its nodedef does not have, or has with another type: not read, with a warning */
    readonly leftOutInputs: ReadonlySet<string> = new Set()
    readonly graph: MxGraph
    private readonly _inputs = new Map<string, MxSource | null>()

    constructor(graph: MxGraph, element: MxElement, scope: MxScope) {
        this.graph = graph
        this.element = element
        this.scope = scope
        this.id = scope.prefix + element.name
        this.nodedef = graph.doc.getNodedefFor(element)
        if (!this.nodedef) {
            const nodedef = this.nodedef = graph.doc.getSurfaceFallbackNodedef(element) ?? graph.doc.getInputFallbackNodedef(element)
            if (nodedef) this.leftOutInputs = this._readWith(nodedef)
        }
    }

    /** Warns that the node is read with a nodedef it does not match, and returns the inputs that do not fit it */
    private _readWith(nodedef: MxElement): Set<string> {
        const doc = this.graph.doc, version = this.element.attrs.version
        const leftOut = this.element.getChildren('input').filter(i => {
            const decl = doc.getNodedefInput(nodedef, i.name)
            return !decl || i.type && i.type !== decl.type
        }).map(i => i.name)
        const kind = doc.getNodedefOutputs(nodedef)[0]?.type === 'surfaceshader' ? 'surface' : 'node'
        doc.warn(`${kind} "${this.element.name}" (${this.element.tag}${version ? ' ' + version : ''}) matches no definition, read as ${nodedef.name}` +
            (leftOut.length ? `, without the inputs it does not have or has with another type: ${leftOut.join(', ')}` : ''), this.element)
        return new Set(leftOut)
    }

    /** The name of the node element (not unique across scopes, see {@link id}) */
    get name(): string {
        return this.element.name
    }

    /** The node category, like `image` */
    get category(): string {
        return this.element.tag
    }

    /** The node's type attribute: its output type, or `multioutput` */
    get type(): string {
        return this.element.type || (this.nodedef ? this.outputs[0]?.type : '') || ''
    }

    get outputs(): {name: string, type: string}[] {
        return this.nodedef ? this.graph.doc.getNodedefOutputs(this.nodedef) : [{name: 'out', type: this.element.type}]
    }

    /** The type of an output, `out` by default */
    outputType(output = 'out'): string {
        const outs = this.outputs
        if (outs.length === 1) return outs[0].type || this.element.type
        return outs.find(o => o.name === output)?.type ?? ''
    }

    /**
     * The source of an input: the node's own input with its binding followed, else the nodedef default
     * (its `value`, its `defaultgeomprop`, or zero).
     */
    input(name: string): MxSource | undefined {
        if (this._inputs.has(name)) return this._inputs.get(name) ?? undefined
        this._inputs.set(name, null) // cycle guard
        const res = this.graph.resolveNodeInput(this, name)
        this._inputs.set(name, res ?? null)
        return res
    }

    /** The names of the inputs: the nodedef's, else the node's own */
    get inputNames(): string[] {
        if (this.nodedef) return this.graph.doc.getNodedefInputs(this.nodedef).map(i => i.name)
        return this.element.getChildren('input').map(i => i.name)
    }

    /** The names of the inputs set on the node itself (authored), without {@link leftOutInputs} */
    get authoredInputNames(): string[] {
        return this.element.getChildren('input').map(i => i.name).filter(n => !this.leftOutInputs.has(n))
    }
}

/**
 * Resolves the nodes and connections of a {@link MxDocument}: nodedefs, defaults, `nodename`, `nodegraph` + `output`,
 * `interfacename` (of a document nodegraph or of the nodegraph implementation of a node), multi-output nodes.
 * Nodes are cached per scope, so a node shared by two inputs is one {@link MxNode}.
 */
export class MxGraph {
    readonly doc: MxDocument
    readonly rootScope: MxScope
    private readonly _nodes = new Map<string, MxNode>()
    private readonly _scopes = new Map<string, MxScope>()

    constructor(doc: MxDocument) {
        this.doc = doc
        this.rootScope = {graph: doc.root, prefix: ''}
    }

    /** The node of an element in a scope, made once */
    getNode(element: MxElement, scope: MxScope): MxNode {
        const id = scope.prefix + element.name
        let node = this._nodes.get(id)
        if (!node) this._nodes.set(id, node = new MxNode(this, element, scope))
        return node
    }

    /** The scope of a nodegraph of the document */
    getGraphScope(nodegraph: MxElement): MxScope {
        const key = 'ng:' + nodegraph.name
        let s = this._scopes.get(key)
        if (!s) this._scopes.set(key, s = {graph: nodegraph, parent: this.rootScope, prefix: nodegraph.name + '/'})
        return s
    }

    /** The scope of the nodegraph implementation of a node instance, or undefined when it has none */
    getImplementationScope(node: MxNode): MxScope | undefined {
        const ng = node.nodedef && this.doc.getNodegraphImpl(node.nodedef)
        if (!ng) return undefined
        const key = 'impl:' + node.id
        let s = this._scopes.get(key)
        if (!s) this._scopes.set(key, s = {graph: ng, instance: node, parent: node.scope, prefix: node.id + '/'})
        return s
    }

    /**
     * The source of an output of a node, through its nodegraph implementation (the `<output>` of the implementation
     * graph), or undefined when it has no nodegraph implementation.
     */
    getImplementationOutput(node: MxNode, output = 'out'): MxSource | undefined {
        const scope = this.getImplementationScope(node)
        if (!scope) return undefined
        const outs = scope.graph.getChildren('output')
        const out = outs.find(o => o.name === output) ?? (outs.length === 1 ? outs[0] : undefined)
        return out ? this.resolvePort(out, scope) : undefined
    }

    /** See {@link MxNode.input} */
    resolveNodeInput(node: MxNode, name: string): MxSource | undefined {
        const el = node.leftOutInputs.has(name) ? undefined : node.element.getInput(name)
        const res = el ? this.resolvePort(el, node.scope) : undefined
        if (res) return res
        const decl = node.nodedef ? this.doc.getNodedefInput(node.nodedef, name) : undefined
        if (!decl) return el ? this._literal(el, el.type) : undefined
        return this.defaultSource(decl)
    }

    /** The default of a nodedef input: its value, its `defaultgeomprop`, or zero */
    defaultSource(decl: MxElement): MxSource {
        const type = decl.type
        if (decl.attrs.defaultgeomprop) {
            const gp = this._geompropdef(decl.attrs.defaultgeomprop)
            if (gp) return {kind: 'geomprop', type, geomprop: gp}
            this.doc.warn(`unknown geompropdef "${decl.attrs.defaultgeomprop}"`, decl)
        }
        return this._literal(decl, type)
    }

    private _geompropdef(name: string): MxElement | undefined {
        return this.doc.root.children.find(c => c.tag === 'geompropdef' && c.name === name) ?? this.doc.library.geompropdefs.get(name)
    }

    private _literal(el: MxElement, type: string): MxSource {
        const value = el.attrs.value ?? ''
        if (type === 'filename') {
            const prefix = value && !/^([a-z][a-z0-9+.-]*:|\/)/i.test(value) ? el.getInheritedAttr('fileprefix') ?? '' : ''
            return {kind: 'filename', type: 'filename', uri: value ? prefix + value : '', colorspace: el.getInheritedAttr('colorspace')}
        }
        const res: MxSource = {kind: 'value', type, value}
        if ((type === 'color3' || type === 'color4') && !el.isLibrary) {
            const cs = el.getInheritedAttr('colorspace')
            if (cs) res.colorspace = cs
        }
        return res
    }

    /**
     * Follows the binding of an input or output element in a scope: `interfacename`, `nodegraph` + `output`,
     * `nodename` (+ `output` for a multi-output node), else its value.
     * @returns undefined for an element with no binding and no value
     */
    resolvePort(port: MxElement, scope: MxScope): MxSource | undefined {
        const a = port.attrs
        if (a.interfacename) {
            if (scope.instance) return scope.instance.input(a.interfacename)
            const iface = scope.graph.getInput(a.interfacename)
            if (iface && scope.parent) return this.resolvePort(iface, scope.parent) ?? this._literal(iface, iface.type)
            this.doc.warn(`interfacename "${a.interfacename}" not found`, port)
            return undefined
        }
        if (a.nodegraph) {
            const ng = this.doc.root.getChild(a.nodegraph)
            if (!ng || ng.tag !== 'nodegraph') {
                this.doc.warn(`nodegraph "${a.nodegraph}" not found`, port)
                return undefined
            }
            const outs = ng.getChildren('output')
            const out = a.output ? ng.getChild(a.output) : outs[0]
            if (!out) {
                this.doc.warn(`output "${a.output}" of nodegraph "${a.nodegraph}" not found`, port)
                return undefined
            }
            return this.resolvePort(out, this.getGraphScope(ng))
        }
        if (a.nodename) {
            const target = scope.graph.getChild(a.nodename)
            if (!target || target.tag === 'input' || target.tag === 'output') {
                this.doc.warn(`node "${a.nodename}" not found in ${scope.graph.name || 'the document'}`, port)
                return undefined
            }
            const node = this.getNode(target, scope)
            const output = a.output || 'out'
            return {kind: 'node', type: node.outputType(output) || port.type, node, output}
        }
        if (a.value !== undefined) return this._literal(port, port.type)
        return undefined
    }

    /**
     * The materials of the document: its `surfacematerial` nodes (type `material`), or, when it has none, its surface
     * shader nodes (a document with only a `standard_surface`).
     */
    getMaterialNodes(): MxNode[] {
        const top = this.doc.root.children.filter(c => !['nodedef', 'nodegraph', 'implementation', 'typedef', 'geompropdef', 'look', 'collection', 'input', 'output', 'backdrop', 'unitdef', 'unittypedef', 'propertyset', 'variantset', 'targetdef', 'token'].includes(c.tag))
        const materials = top.filter(c => c.type === 'material')
        if (materials.length) return materials.map(m => this.getNode(m, this.rootScope))
        return top.filter(c => c.type === 'surfaceshader').map(m => this.getNode(m, this.rootScope))
    }
}

/** The numbers of a value source (see {@link mxParseValue}) */
export function mxSourceNumbers(src: MxSource): number[] {
    return src.kind === 'value' ? mxParseValue(src.type, src.value) : []
}
