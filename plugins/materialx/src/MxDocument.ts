import {parseXml} from './xml'
import {MxElement} from './MxElement'
import {MxLibrary} from './library/MxLibrary'

/** The binding attributes of a port: what it is connected to */
const bindingAttrs = ['nodename', 'nodegraph', 'interfacename', 'output'] as const

function isBound(port: MxElement): boolean {
    return bindingAttrs.some(a => port.attrs[a] !== undefined && port.attrs[a] !== '')
}

/** Connects a port to a node in the same graph, like MaterialX `PortElement::setConnectedNode` */
function connect(port: MxElement, node: MxElement) {
    port.setAttr('nodename', node.name)
    port.setAttr('value', undefined)
    port.setAttr('nodegraph', undefined)
    port.setAttr('output', undefined)
    port.setAttr('interfacename', undefined)
}

function addNode(graph: MxElement, category: string, name: string, type: string, before?: MxElement): MxElement {
    const index = before ? graph.children.indexOf(before) : -1
    return graph.addChild(new MxElement(category, {name: graph.createValidChildName(name), type}), index)
}

function addInput(node: MxElement, name: string, type: string): MxElement {
    return node.addChild(new MxElement('input', {name, type}))
}

/** Copies an input between nodes with its bindings, like MaterialX `copyInputWithBindings` */
function copyInputWithBindings(source: MxElement, sourceName: string, dest: MxElement, destName: string) {
    const src = source.getInput(sourceName)
    if (!src) return
    let dst = dest.getInput(destName)
    if (!dst) dst = addInput(dest, destName, src.type)
    for (const [k, v] of Object.entries(src.attrs)) if (k !== 'name') dst.attrs[k] = v
}

/** A warning or an error found while reading or translating a document */
export interface MxMessage {
    level: 'warn' | 'error'
    message: string
    /** The name path of the element it is about */
    element?: string
}

/**
 * A MaterialX document: the element tree of a `.mtlx` file, upgraded to the version of the library (1.39), with its own
 * nodedefs and nodegraph implementations in front of the library ones.
 */
export class MxDocument {
    readonly root: MxElement
    readonly library: MxLibrary
    /** The version the file was written in, like `1.38` */
    readonly sourceVersion: string
    /** Warnings and errors from reading the document and from translating it */
    readonly messages: MxMessage[] = []
    private readonly _nodedefs = new Map<string, MxElement>()
    private readonly _nodedefsByCategory = new Map<string, MxElement[]>()
    private readonly _nodegraphImpls = new Map<string, MxElement>()
    private readonly _glslImpls = new Map<string, MxElement>()

    constructor(root: MxElement, library: MxLibrary = MxLibrary.Default) {
        if (root.tag !== 'materialx') throw new Error(`MaterialX: the root element is <${root.tag}>, not <materialx>`)
        this.root = root
        this.library = library
        this.sourceVersion = root.attrs.version || ''
        this._upgrade()
        for (const el of root.children) {
            if (el.tag === 'nodedef') {
                this._nodedefs.set(el.name, el)
                const cat = el.attrs.node
                let list = this._nodedefsByCategory.get(cat)
                if (!list) this._nodedefsByCategory.set(cat, list = [])
                list.push(el)
            } else if (el.tag === 'nodegraph' && el.attrs.nodedef) this._nodegraphImpls.set(el.attrs.nodedef, el)
            else if (el.tag === 'implementation' && el.attrs.nodedef && el.attrs.nodegraph) {
                const g = root.getChild(el.attrs.nodegraph)
                if (g) this._nodegraphImpls.set(el.attrs.nodedef, g)
            }
        }
    }

    /** Parses the text of a `.mtlx` file */
    static Parse(text: string, library?: MxLibrary): MxDocument {
        return new MxDocument(MxElement.FromXml(parseXml(text)), library)
    }

    warn(message: string, element?: MxElement) {
        this.messages.push({level: 'warn', message, element: element?.namePath})
    }

    error(message: string, element?: MxElement) {
        this.messages.push({level: 'error', message, element: element?.namePath})
    }

    /** The document colour space (`colorspace` on the root), `lin_rec709` by default */
    get colorSpace(): string {
        return this.root.attrs.colorspace || 'lin_rec709'
    }

    getNodedef(name: string): MxElement | undefined {
        return this._nodedefs.get(name) ?? this.library.nodedefs.get(name)
    }

    /** The nodedefs of a node category, the document's first */
    getNodedefsByCategory(category: string): MxElement[] {
        return [...this._nodedefsByCategory.get(category) ?? [], ...this.library.nodedefsByCategory.get(category) ?? []]
    }

    getNodegraphImpl(nodedef: MxElement): MxElement | undefined {
        return this._nodegraphImpls.get(nodedef.name) ?? this.library.nodegraphImpls.get(nodedef.name)
    }

    getGlslImpl(nodedef: MxElement): MxElement | undefined {
        return this._glslImpls.get(nodedef.name) ?? this.library.glslImpls.get(nodedef.name)
    }

    getNodedefInputs(nodedef: MxElement): MxElement[] {
        const res: MxElement[] = []
        const parent = nodedef.attrs.inherit ? this.getNodedef(nodedef.attrs.inherit) : undefined
        if (parent && parent !== nodedef) for (const i of this.getNodedefInputs(parent)) if (!nodedef.getInput(i.name)) res.push(i)
        for (const c of nodedef.children) if (c.tag === 'input' || c.tag === 'token') res.push(c)
        return res
    }

    getNodedefInput(nodedef: MxElement, name: string): MxElement | undefined {
        const own = nodedef.getInput(name) ?? nodedef.children.find(c => c.tag === 'token' && c.name === name)
        if (own) return own
        const parent = nodedef.attrs.inherit ? this.getNodedef(nodedef.attrs.inherit) : undefined
        return parent && parent !== nodedef ? this.getNodedefInput(parent, name) : undefined
    }

    getNodedefOutputs(nodedef: MxElement): {name: string, type: string}[] {
        const outs = nodedef.getChildren('output').map(o => ({name: o.name, type: o.type}))
        if (outs.length) return outs
        const parent = nodedef.attrs.inherit ? this.getNodedef(nodedef.attrs.inherit) : undefined
        if (parent && parent !== nodedef) return this.getNodedefOutputs(parent)
        return [{name: 'out', type: nodedef.type}]
    }

    /**
     * The nodedef of a node instance, like MaterialX `Node::getNodeDef`: the `nodedef` attribute, else the nodedef of
     * the node's category whose output type matches and that declares every input of the node with the same type.
     * A `version` attribute picks that version, else the default version is preferred.
     */
    getNodedefFor(node: MxElement): MxElement | undefined {
        if (node.attrs.nodedef) {
            const nd = this.getNodedef(node.attrs.nodedef)
            if (nd) return nd
        }
        const candidates = this.getNodedefsByCategory(node.tag)
        if (!candidates.length) return undefined
        const nodeType = node.type
        const version = node.attrs.version
        const inputs = node.getChildren('input')
        let best: MxElement | undefined
        let bestScore = -1
        for (const nd of candidates) {
            const outs = this.getNodedefOutputs(nd)
            const ndType = outs.length > 1 ? 'multioutput' : outs[0].type
            if (nodeType && nodeType !== ndType && !(nodeType === 'multioutput' && outs.length > 1)) continue
            if (version ? (nd.attrs.version || '') !== version : false) continue
            let ok = true
            for (const i of inputs) {
                const d = this.getNodedefInput(nd, i.name)
                if (!d || (i.type && d.type !== i.type)) { ok = false; break }
            }
            if (!ok) continue
            // prefer the default version, then the nodedef with the fewest extra inputs
            const score = (nd.attrs.isdefaultversion === 'true' || !nd.attrs.version ? 2 : 0) + (nd.isLibrary ? 0 : 1)
            if (score > bestScore) { best = nd; bestScore = score }
        }
        return best
    }

    /**
     * The nodedef to read a surface shader with when {@link getNodedefFor} finds none (an input that no version declares,
     * an input of another type, a version not in the library): the default version of its category, else the first one.
     * @returns undefined for a node that is not a surface shader, also of a category that has surface shaders among others
     * (`dot`, `mix`, `convert`)
     */
    getSurfaceFallbackNodedef(node: MxElement): MxElement | undefined {
        const all = this.getNodedefsByCategory(node.tag)
        const candidates = all.filter(nd => this.getNodedefOutputs(nd)[0].type === 'surfaceshader')
        if (node.type !== 'surfaceshader' && candidates.length < all.length) return undefined
        return candidates.find(nd => nd.attrs.isdefaultversion === 'true') ?? candidates[0]
    }

    /**
     * The nodedef to read a node with when {@link getNodedefFor} and {@link getSurfaceFallbackNodedef} find none (an
     * input that no version of its type declares, or declares with another type, a version not in the library): of its
     * category and output type, the one that declares the most of its inputs with their types, then the default version.
     * Its other inputs are left out (`MxNode.leftOutInputs`, with a warning).
     * @returns undefined when no nodedef of the category has the node's type
     */
    getInputFallbackNodedef(node: MxElement): MxElement | undefined {
        const nodeType = node.type
        const inputs = node.getChildren('input')
        let best: MxElement | undefined
        let bestScore = -1
        for (const nd of this.getNodedefsByCategory(node.tag)) {
            const outs = this.getNodedefOutputs(nd)
            const ndType = outs.length > 1 ? 'multioutput' : outs[0].type
            if (nodeType && nodeType !== ndType && !(nodeType === 'multioutput' && outs.length > 1)) continue
            let matched = 0
            for (const i of inputs) {
                const d = this.getNodedefInput(nd, i.name)
                if (d && (!i.type || d.type === i.type)) matched++
            }
            // the inputs first, then as getNodedefFor: the default version, a document's own nodedef
            const score = matched * 4 + (nd.attrs.isdefaultversion === 'true' || !nd.attrs.version ? 2 : 0) + (nd.isLibrary ? 0 : 1)
            if (score > bestScore) { best = nd; bestScore = score }
        }
        return best
    }

    /**
     * Upgrades a 1.38 document to 1.39, ported from MaterialX `Document::upgradeVersion` (`source/MaterialXCore/Version.cpp`):
     * `channels` attributes become `swizzle` nodes, then `swizzle` nodes become `constant`, `extract`, `convert`,
     * `combineN` or `separateN` + `combineN`; `atan2` inputs are renamed, object space `normalmap` becomes a graph and
     * the tangent space one loses `space`, `switch` keeps a constant `which` in range, an input with a binding drops its value.
     * The BSDF upgrades (`layer` of `thin_film_bsdf`, `subsurface_bsdf`) are not needed: BSDF graphs are not translated.
     * Documents older than 1.38 are read as they are, with a warning.
     */
    private _upgrade() {
        const [major, minor] = this.sourceVersion.split('.').map(Number)
        if (major !== 1 || !Number.isFinite(minor) || minor >= 39) return
        if (minor < 38) {
            this.warn(`MaterialX ${this.sourceVersion} documents are read as 1.39 without an upgrade, some nodes may not resolve`)
            return
        }
        const CHANNEL_INDEX: Record<string, number> = {r: 0, g: 1, b: 2, a: 3, x: 0, y: 1, z: 2, w: 3}
        const CHANNEL_CONSTANT: Record<string, number> = {'0': 0, '1': 1}
        const CHANNEL_COUNT: Record<string, number> = {float: 1, color3: 3, color4: 4, vector2: 2, vector3: 3, vector4: 4}
        const CONVERT_PATTERNS: [string, number][] = [['rgb', 3], ['rgb', 4], ['rgba', 4], ['xyz', 3], ['xyz', 4], ['xyzw', 4], ['rr', 1], ['rrr', 1], ['xx', 1], ['xxx', 1]]
        const ATTRIBUTE_PATTERNS: [string[], string][] = [[['xx', 'xxx', 'xxxx'], 'float'], [['xyz', 'x', 'y', 'z'], 'vector3'], [['rgba', 'a'], 'color4']]
        const root = this.root

        const connectedNodeType = (port: MxElement): string => {
            const graph = port.tag === 'input' && port.parent?.tag !== 'nodegraph' ? port.parent?.graph : port.parent
            if (port.attrs.nodename && graph) return graph.getChild(port.attrs.nodename)?.type ?? ''
            if (port.attrs.nodegraph) {
                const ng = root.getChild(port.attrs.nodegraph)
                const out = ng && (port.attrs.output ? ng.getChild(port.attrs.output) : ng.getChildren('output')[0])
                return out?.type ?? ''
            }
            return ''
        }

        // channels attributes to swizzle nodes
        for (const port of [...root.traverse()]) {
            if (port.tag !== 'input' && port.tag !== 'output') continue
            const channels = port.attrs.channels
            if (!channels) continue
            const parent = port.parent!
            const graph = parent.tag === 'nodegraph' || parent.tag === 'materialx' ? parent : parent.graph
            if (!graph) continue
            let upstreamType = connectedNodeType(port)
            if (!upstreamType || upstreamType === 'multioutput') {
                upstreamType = ATTRIBUTE_PATTERNS.find(p => p[0].includes(channels))?.[1] ?? (port.type === 'color3' ? 'color4' : 'color3')
            }
            if (upstreamType === 'float' && port.type === 'float') {
                port.setAttr('channels', undefined)
                continue
            }
            const before = parent.parent === graph ? parent : port
            const swizzle = addNode(graph, 'swizzle', 'swizzle', port.type, graph.children.includes(before) ? before : undefined)
            const input = addInput(swizzle, 'in', upstreamType)
            for (const [k, v] of Object.entries(port.attrs)) if (k !== 'name' && k !== 'type' && k !== 'channels') input.attrs[k] = v
            const ch = addInput(swizzle, 'channels', 'string')
            ch.setAttr('value', channels)
            connect(port, swizzle)
            port.setAttr('channels', undefined)
        }

        // an input may have only one binding
        for (const input of root.traverse()) {
            if (input.tag === 'input' && input.parent && input.parent.tag !== 'nodegraph' && input.parent.tag !== 'materialx' &&
                input.attrs.value !== undefined && isBound(input)) input.setAttr('value', undefined)
        }

        for (const node of [...root.traverse()]) {
            const graph = node.parent
            if (!graph || (graph.tag !== 'nodegraph' && graph.tag !== 'materialx') || node.tag === 'input' || node.tag === 'output') continue
            switch (node.tag) {
            case 'switch': {
                const which = node.getInput('which')
                const v = which?.attrs.value !== undefined ? Number(which.attrs.value) : NaN
                if (which && Number.isFinite(v) && v >= 5) which.setAttr('value', which.type === 'integer' ? '0' : '0.0')
                break
            }
            case 'swizzle': {
                const inInput = node.getInput('in')
                const sourceType = inInput ? inInput.type : 'float'
                if (!CHANNEL_COUNT[sourceType] || !CHANNEL_COUNT[node.type]) break
                const channelsInput = node.getInput('channels')
                const channels = channelsInput?.attrs.value ?? ''
                const destType = node.type
                const srcCount = CHANNEL_COUNT[sourceType]
                const dstCount = CHANNEL_COUNT[destType]
                if (inInput && inInput.attrs.value !== undefined && (inInput.attrs.nodename || inInput.attrs.nodegraph || inInput.attrs.interfacename)) inInput.setAttr('value', undefined)
                let toConstant = !inInput || inInput.attrs.value !== undefined
                if (!toConstant) {
                    toConstant = true
                    for (let i = 0; i < dstCount; i++) {
                        if (i < channels.length && CHANNEL_CONSTANT[channels[i]] !== undefined) continue
                        toConstant = false
                        break
                    }
                }
                const rename = (category: string, nodedef?: string) => {
                    node.tag = category
                    if (node.attrs.nodedef && nodedef) node.setAttr('nodedef', nodedef)
                }
                if (toConstant) {
                    rename('constant', 'ND_constant_' + destType)
                    const orig = (inInput?.attrs.value ?? '0').split(/[\s,]+/).filter(Boolean)
                    const tokens: string[] = []
                    for (let i = 0; i < dstCount; i++) {
                        const c = channels[i]
                        if (c !== undefined && CHANNEL_INDEX[c] !== undefined && CHANNEL_INDEX[c] < orig.length) tokens.push(orig[CHANNEL_INDEX[c]])
                        else if (c !== undefined && CHANNEL_CONSTANT[c] !== undefined) tokens.push(String(CHANNEL_CONSTANT[c]))
                        else tokens.push(orig.length ? orig[0] : '0')
                    }
                    addInput(node, 'value', destType).setAttr('value', tokens.join(', '))
                    if (inInput) node.removeChild(inInput)
                } else if (dstCount === 1) {
                    rename('extract', 'ND_extract_' + sourceType)
                    if (channels && CHANNEL_INDEX[channels[0]] !== undefined) addInput(node, 'index', 'integer').setAttr('value', String(CHANNEL_INDEX[channels[0]]))
                } else if (sourceType !== destType && CONVERT_PATTERNS.some(([p, n]) => p === channels && n === srcCount)) {
                    rename('convert', `ND_convert_${sourceType}_${destType}`)
                } else if (srcCount === 1) {
                    rename('combine' + dstCount, `ND_combine${dstCount}_${destType}`)
                    for (let i = 0; i < dstCount; i++) {
                        const name = 'in' + (i + 1)
                        if (i < channels.length && CHANNEL_CONSTANT[channels[i]] !== undefined) addInput(node, name, 'float').setAttr('value', String(CHANNEL_CONSTANT[channels[i]]))
                        else {
                            copyInputWithBindings(node, inInput!.name, node, name)
                            node.getInput(name)!.attrs.type = 'float'
                        }
                    }
                    node.removeChild(inInput!)
                } else {
                    const separate = addNode(graph, 'separate' + srcCount, 'separate', 'multioutput', node)
                    rename('combine' + dstCount, `ND_combine${dstCount}_${destType}`)
                    const isColor = sourceType.startsWith('color')
                    for (let i = 0; i < dstCount; i++) {
                        const input = addInput(node, 'in' + (i + 1), 'float')
                        const c = channels[i]
                        if (c !== undefined && CHANNEL_INDEX[c] !== undefined) {
                            connect(input, separate)
                            input.setAttr('output', 'out' + c)
                        } else if (c !== undefined && CHANNEL_CONSTANT[c] !== undefined) {
                            input.setAttr('value', String(CHANNEL_CONSTANT[c]))
                        } else {
                            connect(input, separate)
                            input.setAttr('output', isColor ? 'outr' : 'outx')
                        }
                    }
                    copyInputWithBindings(node, inInput!.name, separate, 'in')
                    node.removeChild(inInput!)
                }
                if (channelsInput) node.removeChild(channelsInput)
                break
            }
            case 'atan2': {
                const in1 = node.getInput('in1')
                if (in1) in1.attrs.name = 'iny'
                const in2 = node.getInput('in2')
                if (in2) in2.attrs.name = 'inx'
                break
            }
            case 'normalmap': {
                const space = node.getInput('space')
                if (space && space.attrs.value === 'object') {
                    const multiply = addNode(graph, 'multiply', 'multiply', 'vector3')
                    copyInputWithBindings(node, 'in', multiply, 'in1')
                    addInput(multiply, 'in2', 'float').setAttr('value', '2.0')
                    const subtract = addNode(graph, 'subtract', 'subtract', 'vector3')
                    connect(addInput(subtract, 'in1', 'vector3'), multiply)
                    addInput(subtract, 'in2', 'float').setAttr('value', '1.0')
                    node.tag = 'normalize'
                    for (const i of node.getChildren('input')) node.removeChild(i)
                    connect(addInput(node, 'in', 'vector3'), subtract)
                    if (node.attrs.nodedef) node.setAttr('nodedef', 'ND_normalize_vector3')
                } else {
                    if (space) node.removeChild(space)
                    const removeUnbound = (name: string) => {
                        const i = node.getInput(name)
                        if (i && !isBound(i)) {
                            node.removeChild(i)
                            return undefined
                        }
                        return i
                    }
                    const normal = removeUnbound('normal')
                    const tangent = removeUnbound('tangent')
                    const bitangent = removeUnbound('bitangent')
                    if ((normal || tangent) && !bitangent) {
                        const cross = addNode(graph, 'crossproduct', 'normalmap_cross', 'vector3')
                        const copyOrGeom = (src: string, dst: string, geom: string) => {
                            if (node.getInput(src)) return copyInputWithBindings(node, src, cross, dst)
                            const g = addNode(graph, geom, 'normalmap_' + geom, 'vector3')
                            addInput(g, 'space', 'string').setAttr('value', 'world')
                            connect(addInput(cross, dst, 'vector3'), g)
                        }
                        copyOrGeom('normal', 'in1', 'normal')
                        copyOrGeom('tangent', 'in2', 'tangent')
                        const norm = addNode(graph, 'normalize', 'normalmap_cross_norm', 'vector3')
                        connect(addInput(norm, 'in', 'vector3'), cross)
                        connect(addInput(node, 'bitangent', 'vector3'), norm)
                    }
                    if (node.attrs.nodedef === 'ND_normalmap') node.setAttr('nodedef', 'ND_normalmap_float')
                }
                break
            }
            }
        }
        root.attrs.version = '1.39'
    }
}
