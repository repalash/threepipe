import type {Home, Kit} from './types.js'
const {PI, ceil, min, max, hypot, atan2} = Math
export function roofs(k:Kit, p:Home){
    const {box, rod, frame, ball, rand} = k
    const v = p.style === 2, mat = v ? 'slate' : 'tile', edge = v ? 'sand' : 'trim'
    function pitched(w, d, h, cross = false, porch = false){
        const over = min(cross ? .145 : p.over * .65, d * p.WallH / (9 * h)), half = d / 2
        const theta = atan2(h, half), length = hypot(h, half)
        const end = cross ? .09 : .22, span = w + end * 2
        // Fill the roof volume with close-fitting courses narrowing towards the ridge.
        const n = k.preview ? 16 : ceil(h / .081)
        for (let i = 0;i < n;i++){
            box(porch ? 'trim' : cross && !v ? 'plaster' : v ? 'brick' : 'buff', 0, (i + .5) * h / n, 0, w, h / n + .002, d * (1 - i / n))
        }
        for (const s of [-1, 1]){
            frame(0, h, 0, 0, ()=>{
                const run = length + over
                if (k.preview){box(mat, 0, .063, s * run / 2, span, .15, run);return}
                box('iron', 0, .017, s * run / 2, span, .11, run)
                const rows = ceil(run / (v ? .219 : .293)), cols = ceil(span / (v ? .28 : .31))
                const dy = run / rows, dx = span / cols
                for (let i = 0;i < rows;i++){
                    for (let j = 0;j < cols + (i % 2);j++){
                        const a = max(0, j - i % 2 * .5) * dx, b = min(cols, j + 1 - i % 2 * .5) * dx
                        const z = s * dy * (i + .5)
                        box(mat, (a + b - span) / 2, .082, z, b - a - .006, .038, dy + .02, -s * .065, 0, 0, .76 + rand() * .43, porch ? 'Porch tiles' : 'Roof tiles')
                        if (!v)box('tile', b - span / 2 - .045, .106, z, .077, .049, dy + .016, -s * .065, 0, 0, .87, 'Tile ribs')
                    }
                }
                for (const side of [-1, 1]){
                    const x = side * span / 2
                    box(edge, x, -.009, s * run / 2, .115, .219, run + .045)
                    box(edge, x + side * .053, .072, s * run / 2, .075, .061, run + .065)
                    if (v && cross && p.Wealth > .44) for (let i = 0;i < rows;i++){
                        ball('cream', x, -.118, s * (i + .5) * dy, .049, .089, .113)
                    }
                }
                box(edge, 0, -.016, s * run, span, .167, .104)
                rod(v ? 'iron' : 'zinc', [-span / 2, -.036, s * (run + .06)], [span / 2, -.036, s * (run + .06)], .064)
            }, s * theta)
        }
        const num = ceil(span / .37)
        for (let i = 0;i < num;i++)rod(v ? 'clay' : 'tile', [-span / 2 + span * i / num, h + .109, 0], [-span / 2 + span * (i + 1) / num - .006, h + .109, 0], .114)
        if (v && !cross && p.Wealth > .49 && !k.preview){
            for (let i = 1;i < num;i++){
                const x = -span / 2 + span * i / num
                ball('clay', x, h + .248, 0, .063, .108, .047)
                for (const t of [-1, 1])rod('clay', [x, h + .303, 0], [x + t * span / num * .5, h + .208, 0], .023)
            }
        }
        if (v && cross){
            if (!porch){
                const x = span / 2 + .054
                for (const s of [-1, 1]){
                    rod('cream', [x, h - .161, 0], [x, h * .55, s * d * .144], .053)
                    rod('cream', [x, h * .55, 0], [x, h * .55, s * d * .196], .045)
                    for (let j = 1;j < 9;j++){
                        const a = j * .05
                        ball('cream', x, h * (1 - 2 * a) - .196, s * d * a, .064, .096, .069)
                    }
                }
                rod('cream', [x, h * .51, 0], [x, h + .19, 0], .069)
                ball('cream', x, h * .495, 0, .073, .13, .073)
            }
            rod('sand', [span / 2, h - .32, 0], [span / 2, h + .47, 0], .058)
            ball('sand', span / 2, h + .45, 0, .078, .143, .078)
        }
    }
    function stack(x, y, z){
        frame(x, y, z, 0, ()=>{
            box('brick', 0, -.06, 0, .97, 2.08, .58)
            for (let i = 0;i < 15;i++)box('brick', 0, -.76 + .12 * i, 0, .99, .109, .604, 0, 0, 0, .8 + rand() * .43)
            for (const h of [.58, .81, .95])box('brick', 0, h, 0, 1.13, .107, .747)
            for (const s of [-.26, .26]){
                rod('clay', [s, .93, 0], [s, 1.53, 0], .176)
                rod('clay', [s, 1.445, 0], [s, 1.565, 0], .203)
                rod('black', [s, 1.56, 0], [s, 1.569, 0], .146)
            }
        })
    }
    function traditional(w, d, h, project){
        pitched(w, d, h)
        if (project){
            const span = project.w, reach = min(.74, project.front * .28)
            const rise = min(.76 * h, span * .73)
            const depth = d / 2 * (rise / h) + reach
            frame(project.x, 0, -d / 2 - reach + depth / 2, PI / 2, ()=>pitched(depth, span, rise, true))
        }
        if (v){
            stack(w * .399, h, 0)
            if (p.Wealth > .45 || w > 10)stack(-w * .399, h, 0)
        } else {
            const x = w * .46
            rod('zinc', [x, h - .44, 0], [x, h + 1.33, 0], .027)
            rod('zinc', [x, h + 1.29, -.57], [x, h + 1.29, .57], .022)
            for (let i = -4;i <= 4;i++)rod('zinc', [x - .27, h + 1.29, i * .13], [x + .27, h + 1.29, i * .13], .013)
            ball('iron', w / 2 + .177, h * .33, 0, .134, .33, .33)
        }
    }
    // Butterfly roof. Both wings start at the same exposed drainage channel.
    function wing(run, d, h, green){
        const s = green ? 1 : -1, rise = h * (green ? .68 : 1), half = run + p.over + .1, angle = atan2(rise, half), length = hypot(half, rise)
        // High windows close the two open ends of the butterfly roof.
        const slope = rise / half
        const count = ceil(run / .104)
        for (const side of [-1, 1]){
            for (let i = 0;i < count;i++){
                const u = (i + .5) * run / count, alt = u * slope
                box('panes', s * u, alt / 2 - .062, side * (d / 2 - .081), run / count + .003, alt, .113)
                if (i % 8 === 4)box('cedar', s * u, alt / 2 - .046, side * (d / 2 - .017), .064, alt, .118)
            }
        }
        const a = run * slope
        box('panes', s * (run - .069), a / 2 - .054, 0, .13, a, d - .14)
        const m = ceil(d / .88)
        for (let j = 0;j <= m;j++){
            box('cedar', s * run, a / 2 - .058, d * (j / m - .5), .175, a, .088)
        }
        frame(0, .073, 0, 0, ()=>{
            const x = s * length / 2, span = d + 2 * p.over + .26
            k.curve('cedar', x, -.062, 0, length, .178, span + .12, .62, s)
            k.curve('trim', x, .098, 0, length + .024, .204, span + .18, .68, s)
            k.curve(green ? 'hedge' : 'iron', x, .213, 0, length - .14, .044, span - .14, .49, s)
            if (k.preview){box(green ? 'fern' : 'cell', x, .211, 0, length - .14, .117, span - .13);return}
            const n = ceil(span / .35)
            for (let j = 0;j < n;j++)box('oak', x, -.157, (j + .5) * span / n - span / 2, length - (j === 0 || j === n - 1 ? .46 : .04), .071, .078)
            for (const z of [-1, 1]) for (let i = 0;i < 5;i++){
                const zz = z * (d / 2 - .28)
                rod('cedar', [s * (length - .81), -.16, zz], [s * (length - 1.09 - i * .16), -.52, zz], .061)
            }
            if (green){
                for (let i = 0;i < length * d * 11;i++){
                    const col = rand() < .055 ? 'rose' : rand() > .54 ? 'fern' : 'hedge'
                    ball(col, s * (.24 + rand() * (length - .53)), .249, (rand() - .5) * (span - .62), .106, .045 + rand() * .078, .096, .6 + rand() * .58)
                }
            } else panels(length - .32, span - .52, x, .256, 0)
        }, 0, s * angle)
        if (green)box('zinc', 0, .245, 0, .21, .046, d + 2 * p.over + .3)
    }
    function panels(w, d, x, y, z){
        const nx = ceil(w / .91), nz = ceil(d / 1.52)
        box('zinc', x, y - .021, z, w, .064, d)
        for (let i = 0;i < nx;i++) for (let j = 0;j < nz;j++){
            const a = x + ((i + .5) / nx - .5) * w, b = z + ((j + .5) / nz - .5) * d
            box('cell', a, y + .025, b, w / nx - .024, .041, d / nz - .027, 0, 0, 0, .86 + rand() * .17, 'Photovoltaics')
            for (let m = -2;m <= 2;m++)box('#414945', a + m * w / nx / 5, y + .049, b, .009, .005, d / nz - .032)
        }
    }
    return {pitched, traditional, wing, panels}
}
