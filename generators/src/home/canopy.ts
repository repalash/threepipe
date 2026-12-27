import type {Threepipe} from '../lib/pixels.js'
// Extruded rounded plan with a rolled rim. The wings keep a straight common
// edge at the valley. The exposed ends and floor slabs have true arc corners.
export function canopy(tp:Threepipe, w:number, h:number, d:number, r:number, wing:number){
    const n = 10, a = w / 2, b = d / 2, vertices:number[] = [], uv:number[] = [], indices:number[] = []
    const roll = Math.min(h * .21, .042)
    function pt(x, y, z){vertices.push(x / w, y / h, z / d);uv.push(x / w + .5, z / d + .5)}
    const rings = [[roll, -h / 2], [roll * .21, -h / 2 + roll * .31], [0, roll - h / 2], [0, h / 2 - roll], [roll * .21, h / 2 - roll * .31], [roll, h / 2]]
    const count = (n + 1) * 4
    for (const [inset, y] of rings){
        for (let j = 0;j < 4;j++){
            const sx = j === 0 || j === 3 ? 1 : -1, sz = j < 2 ? 1 : -1
            const radius = wing && wing !== sx ? roll + .002 : r
            for (let i = 0;i <= n;i++){
                const angle = Math.PI / 2 * (j + i / n)
                pt(sx * (a - radius) + (radius - inset) * Math.cos(angle), y, sz * (b - radius) + (radius - inset) * Math.sin(angle))
            }
        }
    }
    for (let j = 1;j < rings.length;j++) for (let i = 0;i < count;i++){
        const x = j * count + i, y = j * count + (i + 1) % count
        indices.push(x - count, x, y, x - count, y, y - count)
    }
    const end = (rings.length - 1) * count
    for (let j = 1;j < count - 1;j++)indices.push(0, j, j + 1, end, end + j + 1, end + j)
    const geo = new tp.BufferGeometry()
    geo.setIndex(indices)
    geo.setAttribute('position', new tp.Float32BufferAttribute(vertices, 3))
    geo.setAttribute('uv', new tp.Float32BufferAttribute(uv, 2))
    geo.computeVertexNormals()
    return geo
}
