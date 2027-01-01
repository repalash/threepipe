/**
 * A subdivision cage brought in as editable topology: the builder computes the cage's vertices and n-gon faces (quads),
 * writes them as a glTF with the modelling plugin's `THREEPIPE_mesh_topology` extension (the format its own export
 * writes, so `import` restores the faces and the edge order as given), then creases the listed edges and adds the
 * kernel's `subsurf` modifier (Catmull-Clark, OpenSubdiv's limit surface) with the normal commands.
 *
 * Edge indices are the order of `edgesOf(faces)`: first appearance walking the faces in order, so the caller can name
 * an edge by its two vertices and get its index from `edgeIndex`.
 */

/** the unique edges of a face list, in first-appearance order, and a lookup by vertex pair */
export function edgesOf(F) {
    const E = [], at = new Map()
    for (const f of F) for (let i = 0; i < f.length; i++) {
        const a = f[i], c = f[(i + 1) % f.length], k = a < c ? `${a},${c}` : `${c},${a}`
        if (!at.has(k)) { at.set(k, E.length); E.push(a < c ? [a, c] : [c, a]) }
    }
    return {E, index: (a, c) => at.get(a < c ? `${a},${c}` : `${c},${a}`)}
}

function gltf(name, V, F, E) {
    // triangles for the plain glTF primitive (a fan per face; the topology extension carries the real faces)
    const tris = F.flatMap(f => f.slice(1, -1).flatMap((_, i) => [f[0], f[i + 1], f[i + 2]]))
    const corners = F.flat(), offsets = [0]
    for (const f of F) offsets.push(offsets.at(-1) + f.length)
    const pos = new Float32Array(V.flat())
    const parts = [pos, new Uint32Array(tris), new Uint32Array(E.flat()), new Uint32Array(corners), new Uint32Array(offsets)]
    const views = [], accessors = []
    let off = 0
    const chunks = []
    const kinds = [['VEC3', 5126, V.length], ['SCALAR', 5125, tris.length], ['VEC2', 5125, E.length], ['SCALAR', 5125, corners.length], ['SCALAR', 5125, offsets.length]]
    parts.forEach((p, i) => {
        const bytes = Buffer.from(p.buffer, p.byteOffset, p.byteLength)
        views.push({buffer: 0, byteOffset: off, byteLength: bytes.length})
        chunks.push(bytes)
        off += bytes.length
        const [type, componentType, count] = kinds[i]
        const acc = {bufferView: i, componentType, count, type}
        if (i === 0) {
            acc.min = [0, 1, 2].map(k => Math.min(...V.map(v => v[k])))
            acc.max = [0, 1, 2].map(k => Math.max(...V.map(v => v[k])))
        }
        accessors.push(acc)
    })
    const buf = Buffer.concat(chunks)
    return {
        asset: {version: '2.0'}, scene: 0, scenes: [{nodes: [0]}], nodes: [{mesh: 0, name}],
        meshes: [{name, primitives: [{attributes: {POSITION: 0}, indices: 1, mode: 4}],
            extensions: {THREEPIPE_mesh_topology: {positions: 0, edgeVerts: 2, cornerVerts: 3, faceOffsets: 4}}}],
        extensionsUsed: ['THREEPIPE_mesh_topology'],
        buffers: [{byteLength: buf.length, uri: `data:application/octet-stream;base64,${buf.toString('base64')}`}],
        bufferViews: views, accessors,
    }
}

/**
 * Bring a cage in as `name` (no slot: the caller adds it), crease `crease` (vertex pairs) fully, subdivide it
 * `levels` times and apply the modifier, so the object is the limit surface's mesh from here on.
 */
export function cage(b, name, V, F, {crease = [], levels = 2, apply = true} = {}) {
    const {E, index} = edgesOf(F)
    const doc = gltf(name, V, F, E)
    b.run({op: 'import', data: Buffer.from(JSON.stringify(doc)).toString('base64'), format: 'gltf', name})
    const ids = crease.map(([a, c]) => index(a, c))
    if (ids.some(i => i === undefined)) throw new Error(`${name}: a crease edge is not an edge of the cage`)
    if (ids.length) b.run({op: 'crease', object: name, edges: ids, value: 1})
    if (levels > 0) {
        b.run({op: 'modifier', object: name, add: {type: 'subsurf', levels}})
        if (apply) b.run({op: 'modifier', object: name, apply: true})
    }
    return name
}
