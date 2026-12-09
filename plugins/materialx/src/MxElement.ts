import {type XmlElement} from './xml'

/**
 * An element of a MaterialX document or of the node library: a node, an input, a nodegraph, a nodedef, ...
 * Keeps its parent, for name lookup in its graph and for the inherited attributes (`fileprefix`, `colorspace`).
 */
export class MxElement {
    /** The element tag: the node category for a node (`image`), or `input`, `nodegraph`, ... */
    tag: string
    readonly attrs: Record<string, string>
    readonly children: MxElement[] = []
    parent?: MxElement
    /** True for the elements of the node library (not of a loaded document) */
    readonly isLibrary: boolean

    constructor(tag: string, attrs: Record<string, string> = {}, parent?: MxElement, isLibrary = false) {
        this.tag = tag
        this.attrs = attrs
        this.parent = parent
        this.isLibrary = isLibrary
    }

    get name(): string {
        return this.attrs.name ?? ''
    }

    /** The `type` attribute */
    get type(): string {
        return this.attrs.type ?? ''
    }

    getAttr(name: string): string | undefined {
        return this.attrs[name]
    }

    setAttr(name: string, value: string | undefined) {
        if (value === undefined) delete this.attrs[name]
        else this.attrs[name] = value
    }

    /** The attribute on this element or the closest ancestor that has it (`fileprefix`, `colorspace`, ...) */
    getInheritedAttr(name: string): string | undefined {
        for (let e: MxElement | undefined = this; e; e = e.parent) {
            const v = e.attrs[name]
            if (v !== undefined && v !== '') return v
        }
        return undefined
    }

    getChild(name: string): MxElement | undefined {
        return this.children.find(c => c.name === name)
    }

    getChildren(tag: string): MxElement[] {
        return this.children.filter(c => c.tag === tag)
    }

    /** The `<input>` child with this name */
    getInput(name: string): MxElement | undefined {
        return this.children.find(c => c.tag === 'input' && c.name === name)
    }

    addChild(child: MxElement, index = -1): MxElement {
        child.parent = this
        if (index < 0 || index >= this.children.length) this.children.push(child)
        else this.children.splice(index, 0, child)
        return child
    }

    removeChild(child: MxElement) {
        const i = this.children.indexOf(child)
        if (i >= 0) this.children.splice(i, 1)
        child.parent = undefined
    }

    /** A name not used by a child yet: `base`, `base1`, `base2`, ... */
    createValidChildName(base: string): string {
        if (!this.getChild(base)) return base
        for (let i = 1; ; i++) if (!this.getChild(base + i)) return base + i
    }

    /** The closest ancestor (or this) that is a graph: a `nodegraph` or the document root */
    get graph(): MxElement | undefined {
        for (let e: MxElement | undefined = this.parent; e; e = e.parent) if (e.tag === 'nodegraph' || e.tag === 'materialx') return e
        return undefined
    }

    /** The path of names from the root, like `NG_brick/diff/file` */
    get namePath(): string {
        const names: string[] = []
        for (let e: MxElement | undefined = this; e && e.tag !== 'materialx'; e = e.parent) names.unshift(e.name)
        return names.join('/')
    }

    /** All the elements below this one, depth first */
    * traverse(): Generator<MxElement> {
        for (const c of this.children) {
            yield c
            yield* c.traverse()
        }
    }

    /** Builds the element tree of a parsed XML element */
    static FromXml(xml: XmlElement, parent?: MxElement, isLibrary = false): MxElement {
        const el = new MxElement(xml.tag, {...xml.attrs}, parent, isLibrary)
        for (const c of xml.children) el.children.push(MxElement.FromXml(c, el, isLibrary))
        return el
    }
}

/** The output types that are shaders or closures, not values */
export const MxShaderTypes = new Set(['BSDF', 'EDF', 'VDF', 'surfaceshader', 'volumeshader', 'displacementshader', 'lightshader', 'material'])

/** The number of components of a MaterialX value type, 0 for the others (matrices count 9 and 16) */
export function mxTypeSize(type: string): number {
    switch (type) {
    case 'float': case 'integer': case 'boolean': return 1
    case 'vector2': return 2
    case 'color3': case 'vector3': return 3
    case 'color4': case 'vector4': return 4
    case 'matrix33': return 9
    case 'matrix44': return 16
    default: return 0
    }
}

/**
 * Parses a MaterialX value string (`"0.5"`, `"1, 0.5, 0"`, `"true"`) into numbers.
 * @returns the components, booleans as 0 and 1; an empty array for a string or filename type
 */
export function mxParseValue(type: string, value: string | undefined): number[] {
    const size = mxTypeSize(type)
    if (!size) return []
    if (value === undefined || value.trim() === '') return new Array(size).fill(0)
    if (type === 'boolean') return [value.trim() === 'true' ? 1 : 0]
    const parts = value.split(/[\s,]+/).filter(Boolean).map(Number)
    const res: number[] = []
    for (let i = 0; i < size; i++) res.push(Number.isFinite(parts[i]) ? parts[i] : parts.length === 1 && Number.isFinite(parts[0]) ? parts[0] : 0)
    return res
}
