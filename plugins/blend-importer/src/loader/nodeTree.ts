/**
 * A material's node tree with its node groups opened, as Blender's own exporters see it: the glTF exporter reads a
 * material through `InlineShaderNodes.from_material`, which puts every group's nodes in the material's tree. Here:
 *
 * - each Group node is replaced by the nodes of its tree (recursively, a group in a group too);
 * - a link from the Group Input becomes the link into the Group node's input from outside, or, when nothing is linked
 *   there, the Group node's input value on the socket it went to;
 * - a link from the Group node's output comes from what feeds the Group Output (the active one, `NODE_DO_OUTPUT`);
 * - Reroute nodes are bypassed, so a group input or output relayed through them is followed as well.
 *
 * The nodes and sockets of a group are copies made for each Group node (`Object.create`, reading through to the file's
 * structs), so one group used twice with different inputs gives two sets of values. The returned links are plain
 * `{fromnode, fromsock, tonode, tosock}` objects, as the file's links are read.
 */
import {idnameOf, inputsOf, listBaseToArray, socketConst} from './material'

const NODE_DO_OUTPUT = 1 << 6 // DNA_node_types.h
const MAX_DEPTH = 8

interface Link {fromnode: any, fromsock: any, tonode: any, tosock: any}
export interface FlatTree {nodes: any[], links: Link[]}

export function flattenNodeTree(tree: any): FlatTree {
    return flatten(tree, 0)
}

const isGroup = (n: any) => idnameOf(n) === 'ShaderNodeGroup' && n.id && n.id.nodes
const isReroute = (n: any) => idnameOf(n) === 'NodeReroute'
// group sockets are matched by identifier (the interface socket's), or by name in files without one
const sameSocket = (a: any, b: any) => a.identifier && b.identifier ? a.identifier === b.identifier : a.name === b.name

// An own property on a copy: the file's structs read their fields through accessors (pointers such as `next` are
// resolved when read), and assigning through an inherited accessor would not give the copy a field of its own.
const own = (o: any, key: string, value: any) => Object.defineProperty(o, key, {value, writable: true, configurable: true, enumerable: true})

function flatten(tree: any, depth: number): FlatTree {
    // fresh copies of this tree's nodes and sockets, so this instance of a group can take its own input values
    const nodeOf = new Map<any, any>(), sockOf = new Map<any, any>()
    const copyList = (lb: any) => {
        const items = listBaseToArray(lb).map(s => {
            const c = Object.create(s)
            sockOf.set(s, c)
            return c
        })
        items.forEach((c, i) => own(c, 'next', items[i + 1] ?? null))
        return {first: items[0] ?? null, last: items[items.length - 1] ?? null}
    }
    let nodes = listBaseToArray(tree?.nodes).map(n => {
        const c = Object.create(n)
        own(c, 'inputs', copyList(n.inputs))
        own(c, 'outputs', copyList(n.outputs))
        nodeOf.set(n, c)
        return c
    })
    let links: Link[] = listBaseToArray(tree?.links)
        .filter(l => nodeOf.has(l.fromnode) && nodeOf.has(l.tonode) && sockOf.has(l.fromsock) && sockOf.has(l.tosock))
        .map(l => ({fromnode: nodeOf.get(l.fromnode), fromsock: sockOf.get(l.fromsock), tonode: nodeOf.get(l.tonode), tosock: sockOf.get(l.tosock)}))

    ;({nodes, links} = bypassReroutes(nodes, links))
    if (depth >= MAX_DEPTH) return {nodes, links}

    for (const group of nodes.filter(isGroup)) ({nodes, links} = openGroup(group, nodes, links, depth))
    return {nodes, links}
}

// The tree with one Group node replaced by the nodes of its group (see flattenNodeTree).
function openGroup(group: any, nodes: any[], links: Link[], depth: number): FlatTree {
    const inner = flatten(group.id, depth + 1)
    const groupInputs = new Set(inner.nodes.filter(n => idnameOf(n) === 'NodeGroupInput'))
    const outputNodes = inner.nodes.filter(n => idnameOf(n) === 'NodeGroupOutput')
    const groupOutput = outputNodes.find(n => (n.flag ?? 0) & NODE_DO_OUTPUT) ?? outputNodes[0]

    // what feeds each of the group's inputs from outside: a link, or the Group node's own value
    const outerInput = (sock: any): Link | {value: any} => {
        const gin = inputsOf(group).find(s => sameSocket(s, sock))
        const link = gin && links.find(l => l.tosock === gin)
        return link ?? {value: gin ? socketConst(gin) : undefined}
    }
    const resolved: Link[] = []
    for (const l of inner.links) {
        if (!groupInputs.has(l.fromnode)) {
            resolved.push(l)
            continue
        }
        const src = outerInput(l.fromsock)
        if ('fromnode' in src) resolved.push({...l, fromnode: src.fromnode, fromsock: src.fromsock})
        else if (src.value !== undefined) setValue(l.tosock, src.value) // a Group Output socket too: read below
    }
    // links from the Group node's outputs come from what feeds the Group Output
    const next: Link[] = []
    for (const l of links) {
        if (l.tonode === group) continue
        if (l.fromnode !== group) {
            next.push(l)
            continue
        }
        const feed = groupOutput && resolved.find(r => r.tonode === groupOutput && sameSocket(r.tosock, l.fromsock))
        if (feed) next.push({...l, fromnode: feed.fromnode, fromsock: feed.fromsock})
        else if (groupOutput) {
            // nothing linked into that Group Output socket: its value, a group input's passed straight through (set
            // above) or the socket's own default, goes to the socket outside
            const gout = inputsOf(groupOutput).find(s => sameSocket(s, l.fromsock))
            const value = gout ? socketConst(gout) : undefined
            if (value !== undefined) setValue(l.tosock, value)
        }
    }
    for (const r of resolved) if (r.tonode !== groupOutput && !groupInputs.has(r.tonode) && idnameOf(r.tonode) !== 'NodeGroupOutput') next.push(r)
    return {
        nodes: [...nodes.filter(n => n !== group), ...inner.nodes.filter(n => !groupInputs.has(n) && idnameOf(n) !== 'NodeGroupOutput')],
        links: next,
    }
}

// Links out of a Reroute come from what feeds it (followed through chains); Reroutes and links into them go.
function bypassReroutes(nodes: any[], links: Link[]): FlatTree {
    if (!nodes.some(isReroute)) return {nodes, links}
    const source = (l: Link, guard = 0): Link | null => {
        if (!isReroute(l.fromnode)) return l
        if (guard > 64) return null
        const into = links.find(x => x.tonode === l.fromnode)
        return into ? source({...l, fromnode: into.fromnode, fromsock: into.fromsock}, guard + 1) : null
    }
    const out: Link[] = []
    for (const l of links) {
        if (isReroute(l.tonode)) continue
        const s = source(l)
        if (s) out.push(s)
    }
    return {nodes: nodes.filter(n => !isReroute(n)), links: out}
}

// A group input's value on the socket it feeds, converted as Blender converts between socket types: a float to a
// grey colour or a vector of it, a colour to its luminance (Rec. 709 weights, Blender's default scene linear).
const SOCK_FLOAT = 0, SOCK_VECTOR = 1, SOCK_RGBA = 2
function setValue(sock: any, value: any) {
    // colours and vectors read as typed arrays (Float32Array)
    let v = value && typeof value === 'object' && typeof value.length === 'number' ? Array.from(value as ArrayLike<number>) : value
    if (sock.type === SOCK_FLOAT && Array.isArray(v)) v = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
    else if (sock.type === SOCK_RGBA && typeof v === 'number') v = [v, v, v, 1]
    else if (sock.type === SOCK_VECTOR && typeof v === 'number') v = [v, v, v]
    own(sock, 'default_value', {value: v})
}
