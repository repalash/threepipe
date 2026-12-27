import type {Home, Kit, Site, Terminal} from './types.js'
import {windowGarden} from './floristry.js'
import {vault} from './vault.js'
import {cladding} from './cladding.js'
import {facades} from './facades.js'
import {cover, facade} from './finishes.js'
const {PI, sin, cos, ceil, round, min, max, hypot} = Math
const TAU = 2 * PI
const lift = (point:number[], y:number)=>[point[0], y, point[2]]
const mix = (a:number[], b:number[], t:number)=>a.map((x, i)=>x + (b[i] - x) * t)

// A plan is a closed counterclockwise walk from the entrance. Keep each
// corner at the same index for every ring, including the lantern and eaves.
function plan(form, count, a, b, cx, cz){
    const pts:number[][] = []
    for (let i = 0;i < count;i++){
        const angle = TAU * (i - .5) / count
        let x = sin(angle), z = -cos(angle)
        if (form === 3){
            const j = i % (count / 8), n = count / 8, t = (j + (n - 1) / 2) / n
            const start = angle - (t % 1) * PI / 4
            x = (sin(start) + (sin(start + PI / 4) - sin(start)) * (t % 1)) / cos(PI / 8)
            z = -(cos(start) + (cos(start + PI / 4) - cos(start)) * (t % 1)) / cos(PI / 8)
        }
        if (form === 4){
            const n = count / 4, s = (i + (n - 1) / 2) % count, t = (s % n) / n * 2 - 1, j = Math.floor(s / n)
            x = [t, 1, -t, -1][j];z = [-1, t, 1, -t][j]
        }
        if (form === 5){
            // Equally spaced runs of a rectangle with a curved chamfer.
            const m = count / 4, s = (i + (m - 1) / 2) % count, t = (s % m) / m * 2 - 1, j = Math.floor(s / m)
            const u = t * .841, v = (1 - u ** 4) ** .25
            x = [u, v, -u, -v][j];z = [-v, u, v, -u][j]
        }
        pts.push([cx + a * x, 0, cz + b * z])
    }
    return pts
}
const loop = (pts:number[][], fn:(a:number[], b:number[], i:number)=>void)=>pts.forEach((a, i)=>fn(a, pts[(i + 1) % pts.length], i))
const odd = n=>Math.max(1, 2 * Math.round((n - 1) / 2) + 1)
export function pavilion(k:Kit, p:Home, terms:Terminal[], site:Site){
    const {box, rod, ball, quad, rand, frame} = k
    const {W, D, form, style, base, high, RoofH:rise} = p
    const cx = p.width / 2, cz = site.z + D / 2, a = W / 2, b = D / 2
    const wall = facade(p), metal = cover(p)
    const early = style === 1, villa = style === 2, future = style === 4
    const glass = ['crystal', 'prism'].includes(wall)
    const trim = early ? 'oak' : villa ? 'sand' : future ? 'cedar' : 'graphite'
    const detail = future ? 'silver' : villa ? 'brass' : early ? 'pine' : 'zinc'
    const n0 = p.Bays || round(PI * (a + b) / (future ? 1.62 : 2))
    const count = form === 3 ? 8 * min(5, odd(n0 / 8)) : form === 4 || form === 5 ? 4 * min(11, max(3, odd(n0 / 4))) : min(44, max(10, n0))
    const outline = plan(form, count, a, b, cx, cz)
    const ring = (y, scale = 1, extra = 0)=>plan(form, count, (a + extra) * scale, (b + extra) * scale, cx, cz).map(q=>lift(q, y))
    const shell = (lo, hi, c, vary = 0)=>{
        loop(lo, (v, w, i)=>quad(c, v, w, hi[(i + 1) % count], hi[i], 1 - vary * rand()))
    }
    function deck(y, thick, over, c){
        const top = ring(y, 1, over), low = ring(y - thick, 1, over)
        shell(low, top, c)
        if (!k.preview && (y < base + high - .01 || p.open)){
            const floor = ring(y + .007, .989)
            loop(floor, (u, v)=>quad('parquet', u, v, [cx, y + .007, cz], [cx, y + .007, cz]))
        }
        loop(top, (u, v, i)=>{
            quad(c, u, v, [cx, y, cz], [cx, y, cz])
            if (!k.preview && y > base + .1)quad('larch', low[(i + 1) % count], low[i], [cx, y - thick, cz], [cx, y - thick, cz])
        })
    }
    const f = facades(k, p)
    deck(base, base, .117, early ? 'limestone' : villa ? 'stock' : 'chalk')
    site.path = cx
    const entries = terms.filter(t=>/Entry$|Storey$/.test(t.mesh_id))
    for (const level of entries){
        const y = level.scope.position[1], h = level.scope.size[1], ground = level.mesh_id.endsWith('Entry')
        const floor = round((y - base) / h)
        const out = future ? .31 : early ? .117 : .153
        if (!p.open)deck(y + h, .149, out, future ? 'pearl' : early ? 'larch' : 'limestone')
        loop(outline, (u, v, i)=>{
            const dx = v[0] - u[0], dz = v[2] - u[2], span = hypot(dx, dz)
            const mid = mix(u, v, .5), angle = -Math.atan2(dz, dx)
            const door = ground && i === 0
            const dim = glass || future
            frame(mid[0], y, mid[2], angle, ()=>{
                const aperture = !door && style === 3 && !glass && span > .61
                if (!aperture)box(door && glass ? 'larch' : wall, 0, h / 2, .044, span + .012, h, .088, 0, 0, 0, .91 + rand() * .119, 'Envelope')
                if (!aperture && !k.preview && wall === 'stock')f.bricks(span, h, 'stock')
                if (!aperture && !k.preview && wall === 'larch'){
                    const n = ceil(span / .169)
                    for (let j = 0;j < n;j++)box('larch', span * ((j + .5) / n - .5), h / 2, -.012, span / n - .012, h, .029, 0, 0, 0, .66 + rand() * .31)
                }
                if (door){
                    f.door(max(1.31, span), h, future || style === 3)
                    if (style === 3)box('graphite', 0, min(h - .12, 2.48), -.499, min(3.6, span + .41), .136, 1.06)
                    if (villa || early){
                        box(trim, 0, min(2.5, h - .11), -.481, 1.63, .101, .92, -.124)
                        for (const s of [-1, 1])rod(trim, [s * .748, 0, -.777], [s * .748, min(2.49, h - .2), -.777], .058)
                    }
                } else if (style === 3 && !glass && span > .61){
                    const wide = span * .89, tall = min(2.45, h * (ground ? .77 : .55))
                    const axis = ground ? tall * .5 + .17 : h * .52
                    const sill = axis - tall * .5, lintel = axis + tall * .5
                    for (const [bottom, height] of [[0, sill], [lintel, h - lintel]]){
                        box(wall, 0, bottom + height / 2, .031, span + .018, height, .115, 0, 0, 0, 1, 'Envelope')
                        if (wall === 'larch' && !k.preview) for (let j = 0, n = ceil(span / .159);j < n;j++)box(wall, span * ((j + .5) / n - .5), bottom + height / 2, -.053, span / n - .014, height, .07, 0, 0, 0, .66 + .32 * rand())
                    }
                    for (const s of [-1, 1]){
                        box(wall, s * (span + wide) * .25, axis, .031, (span - wide) * .5, tall, .115)
                        box('graphite', s * wide / 2, axis, -.068, .078, tall, .156)
                        box('graphite', 0, axis + s * tall / 2, -.061, wide + .11, .093, .133)
                    }
                    const n = ceil(wide / 1.31)
                    for (let j = 0;j < n;j++){
                        const x = ((j + .5) / n - .5) * wide
                        box(k.preview ? 'panes' : 'crystal', x, axis, -.061, wide / n - .019, tall, .036)
                        box('graphite', x + wide / n * .5, axis, -.078, .063, tall, .139)
                        if (j === 0 && i % 2) for (let m = 0;m < 5;m++)box('linen', x - wide / n * .5 + .06 + m * .064, axis, .09 + .03 * (m % 2), .081, tall - .049, .086)
                        box('silver', x, axis - tall / 2, -.159, wide / n, .057, .132)
                    }
                    if (!ground || i % 2) for (let m = 0;m < 3;m++)box('larch', 0, axis + .5 * tall - m * .11, -.19, wide + .13, .046, .23, -.27)
                } else if (!dim && span > .66){
                    const nq = max(1, round(span / (early ? 2.27 : 1.97)))
                    for (let j = 0;j < nq;j++){
                        const x = ((j + .5) / nq - .5) * span
                        const win = min(span / nq * .66, early ? .79 : villa ? 1.22 : 1.69), wh = min(h * (early ? .37 : .54), 1.86)
                        if (!early || i % 3 !== 2)f.window(x, h * .52, win, wh, early ? 'oak' : 'trim', villa, 2)
                        else box('oak', x, h * .46, -.074, .128, h * .88, .094, 0, 0, .31)
                        if (villa && !k.preview && win <= .84){
                            const r = win * .52
                            for (let q = 0;q < 11;q++){
                                const t = (q + .5) * PI / 11
                                box('sand', x + r * cos(t), h * .52 + wh * .5 + .068 + r * .57 * sin(t), -.12, r * .27, .102, .079, 0, 0, Math.atan2(.57 * cos(t), -sin(t)))
                            }
                        }
                    }
                } else if (dim){
                    if (!glass)box('panes', 0, h * .5, -.047, span * .93, h * .8, .062)
                    const n = max(1, ceil(span / 1.41))
                    for (let j = 1;j < n;j++)box(trim, span * (j / n - .5), h / 2, -.086, .06, h, .121)
                    if (i % 4 === 2 && future) for (let j = 0;j < 4;j++){
                        box('cedar', span * ((j + .5) / 4 - .5), h * .5, -.164, .074, h - .18, .314, 0, -.37)
                    }
                    if (glass && !k.preview && span > .82 && i % 3 === 2) for (let j = 0;j < 4;j++){
                        box('linen', -span * .5 + .145 + j * .05, h * .5, .144 + (j % 2) * .043, .062, h - .24, .066)
                    }
                }
                if (future && !ground && i % 4 !== 0)windowGarden(k, p, 0, .101, -.282, span - .034, true)
                if (style === 3 && !ground && i % 3 === 0)windowGarden(k, p, 0, .292, -.193, span * .87)
                if (early || villa){
                    box(trim, 0, .134, -.068, span + .048, .134, .111)
                    box(trim, 0, h - .212, -.072, span + .07, .124, .141)
                }
                if (villa && floor === 1 && i % 3 === 0){
                    box('limestone', 0, .015, -.263, span, .124, .537)
                    for (let j = 0;j <= 8;j++)rod('iron', [(j / 8 - .5) * span, .067, -.5], [(j / 8 - .5) * span, .822, -.5], .019)
                    box('iron', 0, .83, -.5, span, .056, .059)
                    for (const s of [-1, 1])box('iron', s * span / 2, .83, -.25, .047, .056, .51)
                }
            })
            const post = early ? .088 : villa ? .103 : .059
            rod(trim, lift(u, y), lift(u, y + h), post)
            if (villa || future) for (const t of [.19, h - .246])rod(detail, lift(u, y + t - .04), lift(u, y + t + .04), post * 1.43)
        })
    }
    if (p.open) return
    k.part('roof')
    // Roof grammar terminals have height and base from the same subdivision
    // used by the facade. The cross section is independent of footprint.
    const roof = terms.find(t=>['Hipped', 'GlazedDome', 'Mansard', 'Terrace', 'Vault', 'Wave', 'Spire'].includes(t.mesh_id))!
    const styleId = roof.mesh_id, Y = roof.scope.position[1] + .036
    const over = min(p.over * (future ? 1.67 : 1), p.width * .5 - a - .05, p.depth - site.z - D - .035)
    const half = a + over
    let courses
    const dome = styleId === 'GlazedDome', free = styleId === 'Wave' || styleId === 'Vault'
    if (free) return vault(k, outline, ring(Y, 1, over), cx, cz, half, b + over, Y, rise, styleId === 'Wave', metal, future ? 'pearl' : early ? 'larch' : 'graphite', detail, early ? 'chalk' : future ? 'prism' : 'crystal')
    if (dome)courses = Array.from({length:15}, (_, i)=>[cos(i * PI / 28), sin(i * PI / 28)])
    else if (styleId === 'Mansard')courses = [[1, 0], [.84, .68], [.817, .721], [.41, .93], [0, 1]]
    else if (styleId === 'Spire')courses = [[1, 0], [.947, .084], [.691, .22], [.391, .59], [.11, .85], [0, 1]]
    else if (styleId === 'Terrace')courses = [[1, 0], [1, .135], [.63, .135], [.63, .28], [.38, .28], [.38, .93], [.409, .93], [.409, 1], [0, 1]]
    else courses = Array.from({length:8}, (_, i)=>[1 - i / 7, i / 7])
    const rings = courses.map(([scale, t])=>ring(Y + t * rise, scale, over))
    // Carved dormer surrounds sit on the near-vertical lower mansard.
    if (!k.preview && styleId === 'Mansard' && form === 4 && rise > 2.36){
        const h = min(1.28, rise * .36)
        for (let side = 0;side < 4;side++){
            const halfSpan = side % 2 ? b : a, depth = side % 2 ? a : b
            const n = max(1, min(7, round(halfSpan * .62)))
            frame(cx, Y, cz, side * PI / 2, ()=>{
                for (let j = 0;j < n;j++){
                    const x = ((j + .5) / n - .5) * halfSpan * 1.79
                    frame(x, .32, -depth - over - .05, 0, ()=>{
                        const len = (depth + over) * .17 + .113
                        box('limestone', 0, h * .46, len / 2, 1.04, h + .155, len)
                        box('interior', 0, h * .5, -.046, .724, h - .151, .08)
                        for (const s of [-1, 1]){
                            box('cream', s * .412, h * .48, -.116, .123, h + .081, .171)
                            box('cream', s * .237, h + .117, -.127, .642, .116, .246, 0, 0, -s * .36)
                        }
                        box('sand', 0, .018, -.111, 1.176, .143, .243)
                        box('cream', 0, h * .5, -.114, .789, .052, .068)
                        box('cream', 0, h * .5, -.114, .047, h, .068)
                        box(metal, 0, h + .06, len / 2, 1.134, .106, len + .19)
                    })
                }
            })
        }
    }
    const lip = rings[0].map(([x, y, z])=>[x, y - .127, z])
    shell(lip, rings[0], future ? 'pearl' : early ? 'larch' : metal)
    for (let j = 1;j < rings.length;j++){
        const prev = rings[j - 1], next = rings[j]
        const terrace = styleId === 'Terrace'
        const c = terrace && j === 5 ? 'crystal' : terrace && j === 2 ? 'celadon' : metal
        shell(prev, next, c, .116)
        loop(prev, (u, v, i)=>{
            if (!k.preview && !terrace)cladding(k, c, u, v, next[i], next[(i + 1) % count], j === 1, cx, cz)
            if (!k.preview || j % 2 === 0)rod(detail, u, next[i], dome ? .036 : early ? .021 : .023)
            if ((dome && j % 3 === 1) || j === 1 || styleId === 'Mansard' && j === 3 || terrace)rod(detail, u, v, j === 1 ? .055 : .028)
            if (terrace && j === 2){
                const ht = min(.86, rise * .46)
                rod(detail, u, lift(u, u[1] + ht), .022)
                rod(detail, lift(u, u[1] + ht), lift(v, v[1] + ht), .022)
                if (!k.preview){
                    const t = mix(u, next[i], .49)
                    if (p.garden) for (let g = 0;g < 5;g++){
                        const at = mix(t, mix(v, next[(i + 1) % count], .49), g / 5)
                        k.mark(at[0], at[1] + .28, at[2], 2)
                    }
                    for (let m = 0;m < 8;m++)ball(m % 2 ? 'fern' : 'hedge', t[0] + rand() * .34, t[1] + .171, t[2] + rand() * .36, .173, .192, .172)
                }
            }
        })
    }
    if (styleId !== 'Terrace'){
        const cy = Y + rise
        rod(detail, [cx, cy - .137, cz], [cx, cy + .18, cz], .16)
        if (villa || early){
            rod(detail, [cx, cy, cz], [cx, cy + .87, cz], .049)
            ball(detail, cx, cy + .78, cz, .113, .167, .113)
        } else ball('crystal', cx, cy + .094, cz, .43, .19, .43)
    }
}
