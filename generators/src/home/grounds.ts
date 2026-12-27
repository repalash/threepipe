import type {Home, Kit, Site} from './types.js'
const {max, min, ceil, PI, sin, cos} = Math
export function grounds(k:Kit, p:Home, site:Site){
    const {width:w, depth:d, Wealth:wealth} = p
    const {frame, box, rod, ball, cone, rand} = k
    const v = p.style === 2, solar = p.style === 4
    const {path:x, drive, z} = site
    const a = min(solar ? 1.72 : 1.29, 2 * x - .22)
    const runs = [[.02, x - a / 2 - .061], [x + a / 2 + .061, w - .02]]
    if (drive)runs.splice(0, 1, [0, drive.x - drive.w / 2 - .025], [drive.x + drive.w / 2 + .025, x - a / 2 - .061])
    function fence(len, isFront){
        if (len < .09) return
        const wall = v || solar
        if (wall){
            const h = solar ? .51 : .342
            box(solar ? 'ash' : 'brick', 0, h / 2, 0, len, h, .19)
            box('sand', 0, h, 0, len + .062, .084, .227)
            if (v){
                const cols = ceil(len / .145)
                for (let i = 0;i < cols;i++){
                    const t = len * ((i + .5) / cols - .5)
                    rod('iron', [t, h, 0], [t, .98, 0], .016)
                    cone('iron', t, 1, 0, .041, .12)
                }
                for (const y of [.49, .89])box('iron', 0, y, 0, len, .034, .036)
            }
        } else {
            const n = ceil(len / .176), h = isFront ? .7 : p.style === 1 ? .98 : 1.32
            for (let j = 0;j < n;j++)box('pine', len * ((j + .5) / n - .5), h / 2, 0, len / n - .011, h, .06, 0, 0, 0, .66 + rand() * .37)
            for (const y of [.25, h - .09])box('oak', 0, y, 0, len, .093, .099)
        }
        const count = ceil(len / 2.8)
        for (let j = 0;j <= count;j++){
            const px = len * (j / count - .5)
            const h = v ? 1.12 : solar ? .62 : isFront ? .814 : p.style === 1 ? 1.06 : 1.4, thick = v ? .26 : .14
            box(v ? 'brick' : solar ? 'ash' : 'oak', px, h / 2, 0, thick, h, thick)
            if (wall)box('cream', px, h, 0, thick + .07, .089, thick + .07)
        }
    }
    for (const [l, r] of runs)frame((l + r) / 2, 0, .08, 0, ()=>fence(r - l, true))
    for (const s of [.08, w - .08])frame(s, 0, d / 2, PI / 2, ()=>fence(d, false))
    frame(w / 2, 0, d - .08, 0, ()=>fence(w, false))
    function pave(mid:number, span:number, length:number, cols:number, dy:number, mat:string, pattern = false){
        const n = max(1, ceil(length / dy)), dx = span / cols
        for (let j = 0;j < n;j++) for (let i = 0;i < cols;i++) {
            const c = pattern ? i === 0 || i === cols - 1 ? 'brick' : (i + j) % 2 ? 'cream' : 'slate' : mat
            box(c, mid - span / 2 + (i + .5) * dx, .045, (j + .5) * length / n, dx - .009, .055, length / n - (solar ? .089 : .009), 0, 0, 0, .79 + rand() * .31, 'Paved path')
        }
    }
    pave(x, a, z, v ? 10 : solar ? 1 : 3, v ? .14 : solar ? .48 : .41, 'ash', v && wealth > .28)
    if (drive)pave(drive.x, drive.w, z, ceil(drive.w / .26), .17, 'brick')
    site.terrace = solar
    if (solar){
        box('cream', w / 2, .095, z - .48, p.W + .6, .148, 1.46)
    }
    if (v || solar) for (let i = 0;i < 10;i++){
        const px = x + a * ((i + .5) / 10 - .5)
        box(v ? 'iron' : 'cedar', px, .44, .09, v ? .026 : a / 10 - .019, .846, .047)
    }
    if (v || solar) for (const h of [.21, .747])box(v ? 'iron' : 'oak', x, h, .09, a, .047, .061)
    const roomy = z > 2.16
    if (!roomy) return
    for (const [l, r] of runs){
        if (r - l < 1.1) continue
        const n = ceil((r - l - .63) * 2.9)
        for (let i = 0;i < n;i++){
            const px = l + .39 + (r - l - .78) * (i + .5) / n, pz = .51 + rand() * .061

            if (v || solar){
                const height = .32 + rand() * .33
                if (v)box('hedge', px, height * .47, pz, .347, height, .37)
                for (let j = 0;j < 10;j++)ball(j < 8 ? 'fern' : solar ? 'sand' : 'rose', px + rand() * .26 - .13, height * (.67 + rand() * .37), pz + .22 * rand() - .11, j < 8 ? .104 : .056, undefined, undefined, .79 + rand() * .29)
            }
        }
    }
    // More planting at the garden edges and by the entrance.
    if (solar || v){
        for (const s of [-1, 1]){
            for (let i = 0;i < (solar ? 78 : 53);i++){
                const px = s > 0 ? w - .28 - rand() * .54 : .28 + rand() * .54
                const pz = .35 + rand() * (d - .75)

                const top = .22 + rand() * .52
                ball(rand() < .54 ? 'fern' : 'hedge', px, top * .42, pz, .17, top * .55, .156, .74 + rand() * .292)
                if (i % 3 === 0) for (let j = 0;j < 5;j++){
                    const bx = px + rand() * .21 - .1, bz = pz + rand() * .21 - .1
                    const by = top + .15 * rand()
                    rod('fern', [bx, .08, bz], [bx, by, bz], .008)
                    ball(i % 2 ? 'rose' : 'cream', bx, by, bz, .044, .062, .044)
                }
            }
        }
    }
    if (v && wealth > .43) for (const s of [-1, 1]){
        const px = x + s * (a / 2 + .22)
        if (drive && px < drive.x + drive.w * .5 + .2) continue
        rod('clay', [px, .06, z - 1.21], [px, .42, z - 1.21], .202)
        ball('hedge', px, .61, z - 1.21, .244)
        for (let j = 0;j < 65;j++){
            const az = rand() * PI * 2, dy = rand() * 2 - 1, rad = .23 * Math.sqrt(1 - dy * dy)
            ball(rand() < .14 ? 'fern' : 'hedge', px + rad * cos(az), .61 + dy * .24, z - 1.21 + rad * sin(az), .06, .058, .059, .79 + rand() * .43)
        }
    }
}
