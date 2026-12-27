import type {Vector3} from 'threepipe'
import type {Home, Site} from './types.js'
// Planting is rooted in the derived setbacks, rather than the world origin.
// Leaves and flower heads go into the same three vertex buffers as the meadow.
import {pieceRandom} from '../lib/grammar/index.js'
const {cos, sin, PI, sqrt, min, abs, hypot} = Math
const tau = 2 * PI
interface Leaves {tri(a:number[], b:number[], c:number[], r:number, g:number, blue:number, nx?:number, ny?:number, nz?:number): void}
/** the garden's leaf buffers, and its way to make a branch */
export interface Growing {V(...p:number[]): Vector3, branch(a:Vector3, b:Vector3, r:number): void, leaves:Leaves, flowers:Leaves, blades:Leaves}
export function planting(p:Home, site:Site, {V, branch, leaves, flowers, blades}:Growing, onlyPlanters = false){
    const {width:w, depth:d, style} = p, {left:l, z:f, D, path} = site
    const rand = pieceRandom(p.Seed + 436)
    const green = [.087, .167, .022], jade = [.046, .121, .035], apple = [.17, .25, .034], burgundy = [.25, .034, .021]
    const white = [.98, .83, .61], rose = [.96, .26, .28], lavender = [.81, .59, .93], pink = [.89, .49, .51]
    function leaf(x, y, z, a, r, b, c, m){
        const dx = r * cos(a), dz = r * sin(a), u = -dz * .31, v = dx * .31
        const core = [x, y, z], tip = [x + dx, y + b, z + dz], L = [x + dx * .47 + u, y + b * .6 + r * .07, z + dz * .47 + v], R = [L[0] - 2 * u, L[1], L[2] - 2 * v]
        const shade = [c[0] * m, c[1] * m, c[2] * m]
        leaves.tri(core, L, tip, shade[0], shade[1], shade[2], cos(a) * .67, .76, sin(a) * .67)
        leaves.tri(core, tip, R, shade[0], shade[1], shade[2], cos(a) * .67, .76, sin(a) * .67)
    }
    function flower(x, y, z, r, c){
        const a = rand() * tau
        for (let j = 0;j < 7;j++){
            const t = a + tau * j / 7
            flowers.tri([x, y, z], [x + cos(t + 1.31) * r, y + .45 * r, z + sin(t + 1.31) * r], [x + cos(t) * r, y + rand() * r, z + sin(t) * r], c[0], c[1], c[2])
        }
    }
    function bush(x:number, y:number, z:number, r:number, h:number, c:number[], n:number, bloom?:number[]|null){
        for (let i = 0;i < n;i++){
            const a = rand() * tau, v = 2 * rand() - 1, b = sqrt(1 - v * v) * sqrt(rand())
            const xx = x + cos(a) * r * b, zz = z + sin(a) * r * b, yy = y + h * v
            const rad = min(.16, r * .48) * (.65 + .6 * rand())
            leaf(xx, yy, zz, a, rad, rad * (rand() - .4), c, .59 + rand() * .75 + v * .37)
            if (bloom && v > -.12 && rand() < .089)flower(xx + cos(a) * rad, yy + .05, zz + sin(a) * rad, .031 + rand() * .038, bloom)
        }
    }
    function sapling(x, z, r, h, c){
        const foot = V(x, .02, z)
        let last = foot
        for (let i = 0;i < 6;i++){
            const t = i * .117 + .26, top = V(x + .14 * sin(i * 1.1), h * t, z + .086 * cos(i * 2))
            branch(last, top, .128 - .017 * i)
            for (let j = 0;j < 3;j++){
                const a = 2.4 * i + j * tau / 3, dist = r * (.57 + rand() * .18) * (1 - .093 * i)
                const fork = top.clone().add(V(cos(a) * dist * .63, h * .124, sin(a) * dist * .63))
                branch(top, fork, .053 - .006 * i)
                for (const b of [-.67, .67]){
                    const end = fork.clone().add(V(cos(a + b) * dist * .54, h * (.096 + .086 * rand()), sin(a + b) * dist * .54))
                    branch(fork, end, .024)
                    bush(end.x, end.y, end.z, r * .36, r * (.241 + rand() * .105), c, Math.ceil(r * 120))
                }
            }
            last = top
        }
    }
    // A fruit tree on the visible side of the house. Keep the crown clear
    // of the side wall and the well. Redirect tight plots to a rear corner.
    if (!onlyPlanters && l >= 1.61 && d > 7){
        const r = min(1.78, l * .645)
        sapling(w - l * .42, f + D * .58, r, min(5.87, 2.12 + 2.03 * r), style === 4 ? jade : apple)
    }
    function spires(x, z, r, h, c){
        for (let i = 0;i < 20;i++){
            const a = rand() * tau, t = rand() * r, u = x + cos(a) * t, v = z + sin(a) * t, len = h * (.42 + .62 * rand())
            const xx = u + .161 * sin(a), zz = v + .161 * cos(a)
            blades.tri([u - .018, .05, v], [xx, len, zz], [u + .018, .05, v], .21, .34, .049)
            for (let j = 0;j < 6;j++)leaf(u, (.12 + j * .09) * len, v, a + j * 2.4, .144, .14, apple, .72 + rand() * .61)
            if (i % 3 === 0) for (let j = 0;j < 6;j++)flower(xx, len - j * .037, zz, .046 - j * .002, c)
        }
    }
    if (p.garden){
        const lilac = [.55, .221, .71], butter = [.99, .68, .13]
        const violets = [lilac, lavender, white], blossoms = style === 2 ? [pink, rose, white, rose] : style === 1 ? [white, butter, lavender] : [white, lavender, white, pink]
        for (const [x, y, z, kind] of p.planters || []){
            const c = kind === 3 ? [.74, .36, .82] : blossoms[Math.floor(rand() * blossoms.length)]
            bush(x, y, z, .145, .117, rand() > .44 ? green : jade, 35, c)
            for (let j = 0;j < 6;j++)flower(x + rand() * .219 - .107, y + .08 + rand() * .107, z + rand() * .19 - .094, .034 + rand() * .037, c)
            if (kind === 1 || kind === 3 || rand() < .18){
                const length = kind === 1 || kind === 3 ? .313 + rand() * .667 : .137 + rand() * .233
                for (let j = 0;j < 19;j++){
                    const u = j / 19
                    leaf(x + .043 * sin(j * .64), y - u * length, z - .086 + u * .019, j * 2.4, .13 - u * .05, -.068, j % 2 ? green : apple, 1.14 - u * .27)
                }
            }
        }
        if (onlyPlanters) return
        const border = (x, z, i, scale = 1)=>{
            const r = (.21 + rand() * .24) * scale
            const h = .2 + rand() * .28
            bush(x, h * .62, z, r, h * .59, i % 3 ? green : jade, 55, i % 4 ? null : blossoms[i % blossoms.length])
            if (i % 5 === 1 || i % 7 === 0)spires(x, z, .197, h + .38 * rand() + .29, violets[i % 3])
            else if (i % 4){
                const color = blossoms[Math.floor(rand() * blossoms.length)]
                for (let j = 0;j < 7;j++){
                    const a = rand() * tau, R = rand() * r * .91
                    const u = x + R * cos(a), v = z + R * sin(a), Y = h + .137 + rand() * .188
                    branch(V(u, .07, v), V(u, Y, v), .007)
                    for (let b = 0;b < 9;b++){
                        const t = b * 2.4
                        flower(u + .069 * cos(t), Y + .06 * rand(), v + .069 * sin(t), .042 + rand() * .03, color)
                    }
                }
            }
        }
        const empty = (x, z)=>!(site.zones || []).some(([u, v, a, b])=>abs(x - u) < a + .081 && abs(z - v) < b + .081)
        for (let i = 0;i < min(100, w * 3.4);i++){
            const x = .24 + rand() * (w - .48), z = .33 + rand() * .49
            if (abs(x - path) < 1.18 || site.drive && abs(x - site.drive.x) < site.drive.w * .5 + .264 || !empty(x, z)) continue
            border(x, z, i)
        }
        if (l > 1.42) for (const x of [.51, w - .51]) for (let i = 0;i < min(60, d * 1.61);i++){
            const z = .97 + rand() * (d - 1.43)
            if (empty(x, z))border(x, z, i, 1.24)
        }
        if (f > 2.65) for (const sign of [-1, 1]) for (let i = 0;i < 8;i++){
            const x = path + sign * (1.11 + rand() * .36), z = .69 + rand() * (f - 1.46)
            if (empty(x, z) && (!site.drive || abs(x - site.drive.x) > site.drive.w * .5 + .4))border(x, z, i, .75)
        }
        if (!p.form && (style === 1 || style === 2) && l > 1.12) for (const s of [-1, 1]){
            const x = w / 2 + s * (p.W / 2 + .084), z = f + (style === 2 && s === 1 ? -.667 : 0)
            const height = min(5.9, p.high * .91)
            for (let j = 0;j < 27;j++){
                const t = j / 27, a = x + .113 * sin(j * .627), b = z + .094 * cos(j * .81)
                bush(a, .131 + t * height, b, .241, .284, j % 2 ? apple : green, 46, j % 4 ? white : rose)
            }
        }
    }
    if (f < 1.95) return
    if (style === 3){
        if (f > 2.72 && !p.garden){
            const x = w * .766, z = f * .41
            sapling(x, z, .78, 1.91, burgundy)
            for (let i = 0;i < 3;i++){
                const px = x - .96 + i * .68, h = i === 2 ? 1.91 : 1.33
                for (let j = 0;j < 14;j++)bush(px, .23 + j * h / 14, z + .63, .44 * (1 - j / 15), .125, i === 0 ? jade : green, 74)
            }
            for (let j = 0;j < 6;j++)bush(x - 1.27 + j * .45, .246, z - .37, .22, .19, green, 108, j % 2 ? white : pink)
        }
        return
    }
    if (style === 2){
        // Rambling roses at each side of the bay, the porch and the side return.
        const ext = min(.74, f * .28)
        if (!p.form && f > 2.47) for (const [u, z] of [[w - l - .04, f - ext - .204], [w - l - p.W * .42 + .047, f - ext - .247], [l + .11, f - .26]]){
            const high = min(p.high * .76, 3.84)
            for (let j = 0;j < 16;j++){
                const a = j / 16
                const r = (1 - .55 * a) * .36
                bush(u + sin(j * .78) * .157, .19 + a * high, z, r, .265, j % 3 ? green : jade, 89, j % 3 ? pink : rose)
            }
        }
        if (l > 1.6) for (let j = 0;j < 12;j++)bush(w - l + .32, .05 + j * .21, f + .44 + .11 * cos(j), .345, .32, green, 99, white)
    }
    const density = style === 4 ? 1.29 : .87
    for (let i = 0;i < min(78, w * 4.3);i++){
        const x = .27 + rand() * (w - .54), z = .29 + rand() * .63
        if (site.zones?.some(([a, b, dx, dz])=>abs(x - a) < dx + .05 && abs(z - b) < dz + .05)) continue
        if (abs(x - path) < 1.031 || site.pond && hypot(x - site.pond[0], z - site.pond[1]) < 1.15) continue
        if (style === 1 && x > w - l - .35 || site.drive && abs(x - site.drive.x) < site.drive.w * .5 + .41) continue
        const c = i % 5 ? i % 3 ? lavender : pink : white
        if (i % 4 === 0)spires(x, z, .22, density * (.52 + .537 * rand()), c)
        else bush(x, .27, z, .257, .181, green, 58, c)
    }
    if (style === 4 && l > 1.51){
        for (let i = 0;i < min(85, d * 5);i++){
            const x = w - .36 - rand() * .61, z = .37 + rand() * (d - .71)
            if (site.pond && hypot(x - site.pond[0], z - site.pond[1]) < 1.12) continue
            if (i % 3 === 0)spires(x, z, .24, .7 + rand() * .61, i % 2 ? white : lavender)
            else bush(x, .32, z, .283, .31, i % 2 ? jade : apple, 81, i % 4 ? lavender : white)
        }
        // A low carpet of sedum and small flowering spikes on the short wing.
        if (p.form || p.open) return
        const span = p.W * .32 + p.over + .1
        for (let i = 0;i < min(690, span * D * 18);i++){
            const u = .19 + rand() * (span - .39), z = f - p.over * .57 + rand() * (D + p.over * 1.12)
            const x = l + p.W * .68 + u, y = p.base + p.high + .45 + p.RoofH * .68 * u / span
            bush(x, y, z, .108, .109, rand() < .58 ? apple : green, 14, rand() < .17 ? pink : null)
        }
    }
    if (style === 1 && f > 2.33){
        for (const s of [-1, 1]){
            const x = w / 2 + s * p.W * .418
            for (let j = 0;j < 5;j++)spires(x + j * .186 - .37, f - .62, .165, .67 + rand() * .95, s < 0 ? rose : lavender)
        }
        if (l > 2.15 && !site.drive && !p.garden){
            for (let j = 0;j < 3;j++) for (let i = 0;i < 6;i++)bush(l * .56 + j * .39, .241, .78 + i * .34, .163, .192, j === 1 ? jade : apple, 78)
        }
    }
}
