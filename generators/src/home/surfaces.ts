import type {Object3D} from 'threepipe'
import type {Threepipe} from '../lib/pixels.js'
import type {Pal, Preview} from './types.js'
// Each quad joins corresponding points of two rings. The preview and final
// model both use the same four corners and triangle order.
export function surfaces(tp:Threepipe, root:Object3D, pal:Pal, preview:Preview|undefined, floorSize:number[], part:()=>string|null){
    const batches = new Map()
    function quad(c, a, b, d, e, tint = 1){
        const layer = part()
        if (layer === null) return
        if (preview) return preview.quad(c, a, b, d, e)
        if (!batches.has(c))batches.set(c, {pos:[], uv:[], colors:[], ranges:[]})
        const {pos, uv, colors, ranges} = batches.get(c)
        const start = pos.length / 3, prev = ranges.at(-1)
        if (layer){
            if (prev && prev[0] === layer && prev[2] === start)prev[2] += 6
            else ranges.push([layer, start, start + 6])
        }
        const dist = (u, v)=>Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2])
        const w = dist(a, b), h = dist(a, e)
        for (const t of [a, b, d, a, d, e]){
            pos.push(...t);if (c === 'parquet')uv.push(.5 + (t[0] - d[0]) / floorSize[0], .5 + (t[2] - d[2]) / floorSize[1]);else if (pal.decor?.[c])uv.push(t === b || t === d ? 1 : 0, t === d || t === e ? 1 : 0);else uv.push((t === b || t === d ? w : 0) + a[0] * .5, (t === d || t === e ? h : 0) + a[2] * .46)
            colors.push(tint, tint, tint)
        }
    }
    function flush(){
        for (const [color, {pos, uv, colors, ranges}] of batches){
            const geo = new tp.BufferGeometry()
            geo.setAttribute('position', new tp.Float32BufferAttribute(pos, 3))
            geo.setAttribute('uv', new tp.Float32BufferAttribute(uv, 2))
            geo.setAttribute('color', new tp.Float32BufferAttribute(colors, 3))
            geo.computeVertexNormals()
            const mat = (pal.finishes[color] || pal.decor[color]).clone()
            mat.vertexColors = true
            mat.side = tp.DoubleSide
            const mesh = new tp.Mesh(geo, mat)
            mesh.name = 'Shell ' + color
            if (ranges.length)mesh.userData.motionRanges = ranges
            root.add(mesh)
        }
    }
    return {quad, flush}
}
