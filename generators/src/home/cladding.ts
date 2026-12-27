import type {Kit} from './types.js'
// Follow each sloped trapezoid, including where its upper edge narrows to a
// point. Offsets at the bottom make each row overlap the one below.
const mix = (u, v, t)=>u.map((x, i)=>x + (v[i] - x) * t)
const dist = (a, b)=>Math.hypot(...b.map((x, i)=>x - a[i]))
const {min, max, ceil} = Math
export function cladding(k:Kit, c:string, u:number[], v:number[], a:number[], b:number[], first:boolean, cx:number, cz:number){
    const {rand, quad, rod} = k
    const straw = c === 'straw', tile = c === 'terracotta', slate = c === 'shale'
    const sheet = ['redCopper', 'silver', 'patina', 'graphite', 'pearl', 'celadon'].includes(c)
    if (!(straw || tile || slate || sheet)) return
    const length = max(dist(u, a), dist(v, b)), width = dist(u, v)
    if (length < .041 || width < .049) return
    const along = (x, y, extra = 0)=>{
        const point = mix(mix(u, v, x), mix(a, b, x), y)
        const dx = point[0] - cx, dz = point[2] - cz, r = max(.1, Math.hypot(dx, dz))
        point[0] += dx / r * extra * .6
        point[2] += dz / r * extra * .6
        point[1] += extra
        return point
    }
    if (sheet){
        const n = min(16, ceil(width / .68))
        for (let i = 1;i < n;i++)rod(c, along(i / n, 0, .008), along(i / n, 1, .008), .016)
        return
    }
    if (straw && first){
        const n = ceil(width * 63)
        for (let j = 0;j < n;j++){
            const x = (j + rand() * .25) / n, t = rand() * .126 + .112
            const p = along(x, 0, .052), q = along(x + .9 / n, 0, .05)
            const foot = w=>[w[0] + (w[0] - cx) * .004, w[1] - t, w[2] + (w[2] - cz) * .004]
            quad(c, p, q, foot(q), foot(p), .54 + rand() * .43)
        }
    }
    const rows = min(44, ceil(length / (straw ? .47 : slate ? .24 : .33)))
    for (let i = 0;i < rows;i++){
        const y = i / rows, h = (i + 1) / rows
        const n = max(1, ceil(dist(along(0, y), along(1, y)) / (straw ? .61 : slate ? .295 : .265)))
        const stagger = (i % 2) * .5
        for (let j = 0;j < n + stagger;j++){
            const l = max(0, (j - stagger) / n) + .009 / n, r = min(1, (j - stagger + 1) / n) - .009 / n
            const delta = straw ? .023 + rand() * .05 : tile ? .044 : .033
            const p = along(l, y, delta), q = along(r, y, delta)
            const end = along(r, h, .009)
            quad(c, p, q, end, along(l, h, .009), .78 + rand() * .26)
            if (tile)rod(c, q, end, .032)
            if (slate || tile)quad(c, p, q, along(r, y, .002), along(l, y, .002), .53)
        }
    }
}
