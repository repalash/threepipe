import type {Home, Kit, Site, Terminal} from './types.js'
import {roofs} from './roofs.js'
import {facades} from './facades.js'
// The original lot remains fixed as the viewing year advances. Put additions
// beside the right end wall, opposite the well. A narrow lot gets a rear lean-to.
export function evolve(k:Kit, p:Home, site:Site, terms:Terminal[]){
    const {width:w, depth:d, W, D, high, base, changes} = p
    const {box, frame, rod, ball} = k, has = (s:string)=>changes.includes(s)
    const x = (w - W) / 2, z = site.z, h = base + high, cz = z + D / 2
    const f = facades(k, p), roof = roofs(k, p)
    const room = x > 1.85
    const span = room ? min(3.75, D * .67) : min(W * .52, 3.4)
    const reach = room ? min(x - .26, 3.8) : min(d - z - D - .14, 2.9)
    const y = min(h - .39, 2.53)
    function side(fn){if (room)frame(x, 0, cz, PI / 2, fn);else frame(w / 2, 0, z + D, PI, fn)}
    if (has('Brick addition')){
        side(()=>{
            if (reach > .24){
                box('grout', 0, y / 2, -reach / 2, span, y, reach)
                frame(0, 0, -reach, 0, ()=>{
                    f.bricks(span, y, 'brick')
                    f.window(0, y * .52, min(span * .5, 1.25), y * .49, 'cream', true)
                })
                for (const s of [-1, 1])frame(s * span / 2, 0, -reach / 2, -s * PI / 2, ()=>{
                    f.bricks(reach, y, 'brick')
                    if (reach > 1.5)f.window(0, y * .52, min(reach * .53, 1.21), y * .49, 'cream', true)
                })
            }
            box('slate', 0, y + .111, -reach * .51, span + .31, .133, reach + .22, -.081)
            box('brick', 0, y - .064, -reach, span + .12, .156, .135, 0, 0, 0, 1, 'Brick addition')
        })
    }
    if (has('Sash inserts') || has('Secondary glazing')){
        // Each window follows the actual terminal transform, including gable-front cottages.
        for (const t of terms.filter(e=>e.mesh_id === 'WinFrame' || e.mesh_id === 'Shutter')){
            const [a, b, c] = t.scope.position, [u, v, e] = t.scope.size, q = t.scope.rotation
            const theta = 2 * Math.atan2(q[1], q[3])
            frame(a, b, c, theta, ()=>{
                box('panes', u / 2, v / 2, e + .026, u, v, .04)
                const trim = has('Secondary glazing') ? 'zinc' : 'cream'
                for (const i of [0, .5, 1]){
                    box(trim, u * i, v / 2, e + .068, .037, v + .049, .053)
                    box(trim, u / 2, v * i, e + .07, u + .04, .047, .054)
                }
            })
        }
        if (has('Secondary glazing') && p.style !== 1 && !p.form){
            for (const s of [-1, 1]) for (let i = 0;i < p.Floors;i++){
                const n = max(1, Math.round(D / 3.25))
                for (let j = 0;j < n;j++)frame(w / 2 + s * W / 2, base + p.WallH * (i + .515), z + D * (j + .5) / n, -s * PI / 2, ()=>{
                    for (const t of [-1, 1])box('zinc', t * (min(D / n * .54, p.style === 2 ? 1.15 : 1.52) / 2 + .05), 0, -.173, .061, min(1.48, p.WallH * .49) + .21, .06)
                })
            }
        }
    }
    if (has('Electric service')){
        const px = x + W + .165
        box('zinc', px, 1.39, (p.form ? cz : z + .47), .23, .544, .352, 0, 0, 0, 1, 'Electric service')
        rod('iron', [px, .049, (p.form ? cz : z + .47)], [px, h - .34, (p.form ? cz : z + .47)], .023)
        const tx = site.path - .69
        box('iron', tx, 2.04, z - .23, .14, .26, .14)
        ball('cream', tx, 2.04, z - .307, .094, .113, .095)
    }
    if (has('Modern plumbing')){
        const a = x + W + .217
        rod('iron', [a, .1, (p.form ? cz + .24 : z + D - .42)], [a, h - .18, (p.form ? cz + .24 : z + D - .42)], .069, 'Modern plumbing')
        for (const m of [.41, 1.47, h - .51])rod('zinc', [a, m, (p.form ? cz + .24 : z + D - .42)], [a, m + .084, (p.form ? cz + .24 : z + D - .42)], .086)
        if (p.style === 2){
            for (let j = 0;j < ceil(z / .51);j++)box('ash', site.path, .104, z * (j + .5) / ceil(z / .51), 1.22, .074, z / ceil(z / .51) - .019)
        }
        if (x > 1.55 && p.style === 1){
            const dx = x * .43
            site.drive = {x:dx, w:x * .74}
            for (let j = 0;j < ceil(z / .42);j++)box('ash', dx, .065, z * (j + .5) / ceil(z / .42), x * .74, .081, z / ceil(z / .42) - .012)
        }
    }
    if (has('Solar retrofit') && !p.open){
        if (p.style === 1 || p.form){
            side(()=>{
                const a = max(.25, reach)
                if (!has('Brick addition')){
                    box('zinc', 0, y + .111, -a * .51, span + .31, .133, a + .22, -.081)
                    for (const dx of [-1, 1]) for (const dz of [.08, .92])rod('iron', [dx * span * .44, 0, -dz * a], [dx * span * .44, y + .16, -dz * a], .062)
                }
                frame(0, y + .245, -a * .54, 0, ()=>roof.panels(span - .16, a - .08, 0, .01, 0), -.081)
            })
        } else {
            const t = Math.atan2(p.RoofH, D / 2), n = Math.hypot(p.RoofH, D / 2)
            frame(w / 2 - W * .203, h + p.RoofH, cz, 0, ()=>roof.panels(W * .316, n * .69, 0, .198, -n * .54), -t)
        }
        const a = x + W + min(.57, x / 2), b = z + D * .68, r = min(.395, x * .38)
        rod('copper', [a, .069, b], [a, 1.55, b], r, 'Rainwater storage')
        for (const yy of [.19, 1.37, 1.56])rod('iron', [a, yy, b], [a, yy + .047, b], r + .014)
        rod('zinc', [a, 1.59, b], [a, h - .09, b], .049)
    }
}
const {min, max, ceil, PI} = Math
