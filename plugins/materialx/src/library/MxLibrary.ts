import {MxElement} from '../MxElement'
import {type MxLibraryElement, mxLibraryElements, mxLibraryGlsl, mxLibraryRelease, mxLibraryVersion} from './mxLibraryData'

/**
 * The MaterialX node library (stdlib, cmlib, the value nodes of pbrlib and bxdf): nodedefs, nodegraph implementations,
 * genglsl implementations and their GLSL sources, generated from MaterialX by `npm run generate:library`.
 * Use the shared instance {@link MxLibrary.Default}.
 */
export class MxLibrary {
    /** The MaterialX release of the library, like `1.39.6` */
    readonly release = mxLibraryRelease
    /** The document version of the library, like `1.39` */
    readonly version = mxLibraryVersion
    readonly nodedefs = new Map<string, MxElement>()
    readonly nodedefsByCategory = new Map<string, MxElement[]>()
    /** The nodegraph that implements a nodedef, by nodedef name */
    readonly nodegraphImpls = new Map<string, MxElement>()
    /** The genglsl implementation of a nodedef, by nodedef name */
    readonly glslImpls = new Map<string, MxElement>()
    readonly geompropdefs = new Map<string, MxElement>()
    readonly typedefs = new Map<string, MxElement>()
    /** The GLSL sources by path in `libraries/`, like `stdlib/genglsl/lib/mx_noise.glsl` */
    readonly glsl: Readonly<Record<string, string>> = mxLibraryGlsl
    readonly root = new MxElement('materialx', {version: mxLibraryVersion}, undefined, true)

    constructor(elements: MxLibraryElement[] = mxLibraryElements) {
        const build = (e: MxLibraryElement, parent: MxElement): MxElement => {
            const el = new MxElement(e[0], {...e[1]}, parent, true)
            if (e[2]) for (const c of e[2]) el.children.push(build(c, el))
            return el
        }
        for (const e of elements) {
            const el = build(e, this.root)
            this.root.children.push(el)
            this.add(el)
        }
    }

    /** Indexes a nodedef, nodegraph implementation, implementation, typedef or geompropdef (also of a document) */
    add(el: MxElement) {
        switch (el.tag) {
        case 'nodedef': {
            this.nodedefs.set(el.name, el)
            const cat = el.attrs.node
            let list = this.nodedefsByCategory.get(cat)
            if (!list) this.nodedefsByCategory.set(cat, list = [])
            list.push(el)
            break
        }
        case 'nodegraph':
            if (el.attrs.nodedef) this.nodegraphImpls.set(el.attrs.nodedef, el)
            break
        case 'implementation':
            if (el.attrs.nodedef && (el.attrs.target ?? 'genglsl') === 'genglsl') {
                if (el.attrs.nodegraph) break // resolved by name in the document, rare
                this.glslImpls.set(el.attrs.nodedef, el)
            }
            break
        case 'geompropdef':
            this.geompropdefs.set(el.name, el)
            break
        case 'typedef':
            this.typedefs.set(el.name, el)
            break
        }
    }

    /**
     * The inputs of a nodedef, with the ones it inherits (`inherit` attribute) first.
     */
    getNodedefInputs(nodedef: MxElement): MxElement[] {
        const res: MxElement[] = []
        const parentName = nodedef.attrs.inherit
        const parent = parentName ? this.nodedefs.get(parentName) : undefined
        if (parent && parent !== nodedef) for (const i of this.getNodedefInputs(parent)) if (!nodedef.getInput(i.name)) res.push(i)
        for (const c of nodedef.children) if (c.tag === 'input' || c.tag === 'token') res.push(c)
        return res
    }

    /** The input of a nodedef with this name, also an inherited one */
    getNodedefInput(nodedef: MxElement, name: string): MxElement | undefined {
        const own = nodedef.getInput(name)
        if (own) return own
        const parent = nodedef.attrs.inherit ? this.nodedefs.get(nodedef.attrs.inherit) : undefined
        return parent && parent !== nodedef ? this.getNodedefInput(parent, name) : undefined
    }

    /** The outputs of a nodedef: its `<output>` children, or one `out` of its `type` */
    getNodedefOutputs(nodedef: MxElement): {name: string, type: string}[] {
        const outs = nodedef.getChildren('output').map(o => ({name: o.name, type: o.type}))
        if (outs.length) return outs
        const parent = nodedef.attrs.inherit ? this.nodedefs.get(nodedef.attrs.inherit) : undefined
        if (parent && parent !== nodedef) return this.getNodedefOutputs(parent)
        return [{name: 'out', type: nodedef.type}]
    }

    private static _default?: MxLibrary
    /** The shared library, built on first use */
    static get Default(): MxLibrary {
        return MxLibrary._default ??= new MxLibrary()
    }
}
