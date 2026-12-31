// A Wavefront OBJ (v, vt, vn and f lines with v/vt/vn corners) as a mikktspace mesh: one vertex per distinct corner,
// f32 values (parsed as f64, then rounded, as bevy_mikktspace's sample test reads them), the faces as given (of any
// size: mikktspace skips those that are not triangles or quads). Shared by make-mesh-cases.mjs and the test.
export function parseObj(text) {
    const v = [], vt = [], vn = []
    const positions = [], normals = [], uvs = [], faces = []
    const corners = new Map()
    const at = (list, i) => list[i > 0 ? i - 1 : list.length + i]
    for (const line of text.split('\n')) {
        const p = line.trim().split(/\s+/)
        if (p[0] === 'v') v.push(p.slice(1, 4).map(x => Math.fround(parseFloat(x))))
        else if (p[0] === 'vt') vt.push(p.slice(1, 3).map(x => Math.fround(parseFloat(x))))
        else if (p[0] === 'vn') vn.push(p.slice(1, 4).map(x => Math.fround(parseFloat(x))))
        else if (p[0] === 'f') {
            faces.push(p.slice(1).map(c => {
                let index = corners.get(c)
                if (index === undefined) {
                    const [a, b, n] = c.split('/').map(Number)
                    if (!b || !n) throw new Error(`a corner without a texture coordinate or normal: ${c}`)
                    corners.set(c, index = positions.length)
                    positions.push(at(v, a))
                    uvs.push(at(vt, b))
                    normals.push(at(vn, n))
                }
                return index
            }))
        }
    }
    return {positions, normals, uvs, faces}
}
