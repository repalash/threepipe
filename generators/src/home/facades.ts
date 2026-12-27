import type {Home, Kit} from './types.js'
import {windowGarden, lantern} from './floristry.js'
const {min, max, PI, round, ceil} = Math
export function facades(k:Kit, p:Home){
    const {box, rod, frame, ball, rand} = k
    const victorian = p.style === 2, solar = p.style === 4
    const clay = victorian ? 'brick' : 'buff'
    function bricks(w, h, mat = clay){
        if (k.preview){box(mat, 0, h / 2, -.016, w, h, .048);return}
        const rows = ceil(h / (p.region === 1 ? .155 : .098)), dy = h / rows, dx = p.region === 1 ? .4 : .244
        for (let j = 0;j < rows;j++){
            for (let a = -w / 2 - (j % 2) * dx * .5;a < w / 2;a += dx){
                const l = max(a, -w / 2), r = min(w / 2, a + dx)
                box(mat, (l + r) / 2, (j + .5) * dy, -.006, r - l - .008, dy - .008, .028, 0, 0, 0, .78 + rand() * .37, 'Running bond')
            }
        }
    }
    function window(x, y, w, h, trim = 'trim', sash = victorian, lights = 2) {
        frame(x, y, -.051, 0, ()=>{
            box('iron', 0, 0, 0, w + .086, h + .08, .05)
            box(k.preview ? 'panes' : 'interior', 0, 0, -.041, w, h, .04, 0, 0, 0, .51 + rand() * .48)
            if (rand() < .72) for (const s of [-1, 1]) for (let j = 0;j < 4;j++)box('linen', s * w * (.45 - j * .026), 0, -.066, .027 * w, h - .064, .009, 0, 0, 0, .72 + .17 * (j % 2))
            for (const s of [-1, 1]){
                box(trim, s * w / 2, 0, -.064, .067, h + .065, .115)
                box(trim, 0, s * h / 2, -.066, w, .062, .113)
            }
            for (let i = 1;i < lights;i++)box(trim, (i / lights - .5) * w, 0, -.073, sash ? .031 : .057, h, .087)
            box(trim, 0, sash ? 0 : h * .23, -.079, w, sash ? .053 : .059, .09)
            if (sash && p.Wealth > .46) for (const s of [-1, 1])box(trim, 0, s * h * .26, -.076, w, .022, .053)
            if (!k.preview && w > .73 && ((victorian && w > 1) || p.style === 1 || p.style === 3 && w > 1.21))windowGarden(k, p, 0, -h / 2 - .147, -.244, w + .13)
            box(sash ? 'sand' : trim, 0, -h / 2 - .07, -.05, w + .23, .1, .25)
            if (sash && w > .84){
                // Shallow segmental arch and a projecting keystone.
                for (let i = -5;i <= 5;i++){
                    const a = i / 5
                    box(i === 0 ? 'cream' : 'sand', a * (w + .18) * .46, h * .5 + .128 + .084 * (1 - a * a), -.065, (w + .17) / 11 - .008, i === 0 ? .22 : .134, .16, 0, 0, -a * .148)
                }
            } else if (sash) {
                box('sand', 0, h / 2 + .117, 0, w + .29, .141, .156)
                box('cream', 0, h / 2 + .117, -.058, .16, .21, .088)
            }
        })
    }
    function door(w, h, modern = false) {
        const a = min(w * .66, 1.03), b = min(2.2, h - .18)
        box('iron', 0, b / 2, -.083, a + .15, b + .07, .14)
        box(modern ? 'cedar' : victorian ? 'door' : '#22364b', 0, b / 2, -.158, a, b, .075, 0, 0, 0, 1, 'Entrance')
        for (const s of [-1, 1]){
            box(modern ? 'oak' : 'trim', s * (a / 2 + .055), b / 2, -.172, .09, b + .09, .166)
            if (!modern) for (const j of [.23, .75]){
                box('iron', s * a * .21, b * j, -.2, a * .354, b * .357, .02)
                box(j > .5 && !victorian ? 'panes' : victorian ? 'door' : '#334960', s * a * .21, b * j, -.22, a * .31, b * .327, .039, 0, 0, 0, 1.23)
            }
        }
        box(modern ? 'oak' : 'trim', 0, b + .045, -.17, a + .21, .108, .164)
        if (victorian && h > 2.6){
            box('cream', 0, b + .193, -.076, a + .14, .281, .162)
            box('panes', 0, b + .191, -.164, a - .08, .191, .056)
            for (let j = -1;j <= 1;j++)box('brass', j * .19, b + .19, -.199, .026, .19, .038)
        }
        if (w > 1.34) for (const s of [-1, 1])lantern(k, s * (a / 2 + .226), b * .817, -.086)
        if (modern) for (let i = 0;i < 9;i++)box('oak', a * (i / 9 - .5), b / 2, -.196, .013, b, .013)
        if (!modern)box('brass', 0, b * .46, -.24, .31, .067, .045)
        rod('brass', [a * .34, b * .45, -.25], [a * .34, b * (modern ? .79 : .5), -.25], .027)
        ball('brass', a * .34, b * .46, -.26, .048)
        box('ash', 0, -.117, -.4, min(w, 1.6), .24, .84)
        box('sand', 0, -.218, -.91, min(w, 1.7), .132, .23)
    }
    function bay(w, h){
        const a = min(w * .79, 2.64), b = a * .62, wing = a * .19, reach = min(.62, a * .31)
        const edge = Math.hypot(wing, reach), angle = Math.atan2(reach, wing)
        const y = h * .51, t = min(1.51, h * .53)
        function panel(u, n){
            box('sand', 0, y, -.015, u, t + .5, .076)
            window(0, y, u - .17, t, 'trim', true, n)
            box('cream', 0, (y - t * .5) / 2, 0, u, y - t * .5, .16)
            box('sand', 0, y + t / 2 + .21, -.014, u + .039, .13, .21)
        }
        frame(0, 0, -reach, 0, ()=>panel(b, 2))
        for (const s of [-1, 1])frame(s * (b + wing) / 2, 0, -reach * .5, -s * angle, ()=>panel(edge, 1))
        for (let i = 0;i < 6;i++)box('slate', 0, y + t / 2 + .3 + i * .047, -(reach + .05) * .5, a + .14 - i * .12, .062, (reach + .24) * (1 - i * .1))
    }
    function panes(w, h, shades){
        const count = max(1, round(w / 1.3))
        box('windowGlass', 0, h / 2, -.05, w - .048, h - .18, .049)
        // Full-height glazing with a recessed sill and a curtain at one end.
        box('oak', 0, .097, -.092, w, .08, .15)
        if (w > 1.1) for (let j = 0;j < 6;j++){
            box('cream', w / 2 - .12 - j * .052, h / 2, .072 + (j % 2) * .045, .06, h - .19, .078, 0, 0, 0, .73 + rand() * .22)
        }
        for (let j = 0;j <= count;j++)box('oak', w * (j / count - .5), h / 2, -.123, .058, h - .09, .14)
        box('cedar', 0, h - .144, -.118, w, .116, .19)
        if (shades && w > 1.2)windowGarden(k, p, 0, .103, -.484, w - .064, true)
        if (shades){
            const n = ceil(w / (.73 - .21 * p.Wealth))
            for (let j = 0;j < n;j++){
                const tilt = -.12 + rand() * .37
                box('cedar', w * ((j + .5) / n - .5), h / 2, -.25, .065, h - .36, .32, 0, tilt, 0, .92 + rand() * .21, 'Sun fins')
            }
        }
    }
    function storey(w, d, h, upper){
        if (!solar){
            for (const to of [-1, 1]){
                box('grout', 0, h * .5, d / 2 + to * (d / 2 - .054), w, h, .108)
                box('grout', to * (w / 2 - .054), h * .5, d / 2, .108, h, d - .216)
            }
            if (!p.open)box('plaster', 0, h - .046, d / 2, w - .1, .09, d - .1)
        } else {
            // Set a service core back from the windows and furnish the perimeter.
            box('pine', 0, .049, d / 2, w, .094, d)
        }
        for (const s of [-1, 1])frame(s * w / 2, 0, d / 2, -s * PI / 2, ()=>side(d, h))
        frame(0, 0, d, PI, ()=>side(w, h))
        if (!solar){
            bricks(w, h)
            if (victorian)box('sand', 0, h - .11, d / 2, w + .13, .115, d + .13)
            else box('brick', 0, h - .18, d / 2, w + .096, .082, d + .096)
        } else if (!p.open){
            k.curve('trim', 0, h - .119, d / 2, w + .814, .279, d + .804, .51)
            k.curve('oak', 0, h - .267, d / 2, w + .705, .057, d + .723, .49)
            for (const s of [-1, 1]) for (const t of [0, d]){
                rod('cream', [s * w / 2, 0, t], [s * w / 2, h, t], .32)
                for (let i = 0;i < 5;i++){
                    const x = s * (w / 2 - .28)
                    rod('cedar', [x, h * .51, t - .19], [x - s * (.15 + i * .148), h - .19, t - .19], .048)
                }
            }
        }
        function side(span, height){
            if (!solar)bricks(span, height)
            const n = p.Bays ? min(p.Bays, max(1, Math.floor(span / 1.03))) : max(1, round(span / (solar ? 2.1 : 3.25)))
            for (let i = 0;i < n;i++){
                const a = span * ((i + .5) / n - .5)
                if (solar)frame(a, 0, 0, 0, ()=>panes(span / n, height, upper || i % 2 === 0))
                else window(a, height * .515, min(span / n * .54, victorian ? 1.15 : 1.52), min(1.48, height * .49))
            }
        }
    }
    return {window, door, bricks, bay, storey, panes, clay}
}
