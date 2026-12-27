import type {Kit} from './types.js'
// Cross-sections follow the real outline. Add samples between corners to
// retain smooth curvature, even on plans with just four or eight sides.
const {PI, sin, cos, abs, max, min, sqrt} = Math
const mix = (a:number[], b:number[], t:number)=>a.map((x, i)=>x + (b[i] - x) * t)
const drop = ([x, y, z]:number[], d:number)=>[x, y - d, z]
export function vault(k:Kit, wall:number[][], rim:number[][], cx:number, cz:number, half:number, depth:number, base:number, rise:number, wave:boolean, finish:string, trim:string, rib:string, glass:string){
    const {quad, rod} = k
    const level = ([x,,z]:number[])=>{
        const t = (x - cx) / half
        return [x, base + .167 + rise * (wave ? .49 + .393 * sin(t * PI * 1.24 + .5) + .074 * (z - cz) / depth : sqrt(max(0, 1 - t * t))), z]
    }
    const edges = (points:number[][])=>points.map((v, i)=>[v, points[(i + 1) % points.length]])
    const runs = edges(rim)
    const xmin = min(...rim.map(p=>p[0])), xmax = max(...rim.map(p=>p[0]))
    const xs = [...rim.map(p=>p[0]), ...Array.from({length:65}, (_, i)=>cx + half * cos(PI * i / 64))].filter(x=>x >= xmin && x <= xmax).sort((a, b)=>a - b)
    const cuts = xs.filter((x, i)=>!i || x - xs[i - 1] > .00001)
    let previous:number[][]|undefined
    for (const [i, x] of cuts.entries()){
        const zs:number[] = []
        for (const [a, b] of runs){
            if (abs(b[0] - a[0]) < .000001) continue
            const t = (x - a[0]) / (b[0] - a[0])
            if (t >= -.00001 && t <= 1.00001)zs.push(mix(a, b, t)[2])
        }
        const u = level([x, 0, min(...zs)]), v = level([x, 0, max(...zs)])
        if (previous){
            const [a, b] = previous
            quad(finish, a, b, v, u, .98 + (i % 6) * .004)
            for (const [l, r] of [[a, u], [v, b]]){
                quad(trim, l, r, drop(r, .139), drop(l, .139))
                rod(rib, l, r, .034)
                rod(trim, drop(l, .13), drop(r, .13), .028)
            }
        }
        if (!i || i === cuts.length - 1)quad(trim, u, v, drop(v, .139), drop(u, .139))
        if (!k.preview && i % 3 === 0)rod(finish, u, v, .019)
        previous = [u, v]
    }
    // Close the clerestory at the wall line, beneath the overhang.
    for (const [a, b] of edges(wall)){
        const sections = Math.ceil(Math.hypot(a[0] - b[0], a[2] - b[2]) / .19)
        const bottom = ([x,,z]:number[])=>[x, base - .06, z]
        const top = (p:number[])=>drop(level(p), .038)
        for (let j = 0;j < sections;j++){
            const p = mix(a, b, j / sections), q = mix(a, b, (j + 1) / sections)
            quad(glass, bottom(p), bottom(q), top(q), top(p))
            if (!j || j % 6 === 0)rod(trim, bottom(p), top(p), .043)
        }
    }
}
