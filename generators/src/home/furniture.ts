import type {Home, Kit, Site} from './types.js'
import {kitchen} from './joinery.js'
// Furniture is modelled in metres in local room coordinates. Tableware,
// turned legs, fabric, book spines and lamp parts share instance buffers.
const {PI, cos, sin, min, max, ceil} = Math
export function objects(k:Kit, p:Home){
    const {box, pad, bud, hoop, urn, frame, rod, ball, rand} = k
    const early = p.style === 1, victorian = p.style === 2, modern = p.style > 2
    const textile = early ? 'throw' : victorian ? 'velvet' : 'cushion'
    const wood = early ? 'oak' : victorian ? 'lampwood' : 'joinery'
    const disc = (c, x, y, z, r, h)=>rod(c, [x, y - h / 2, z], [x, y + h / 2, z], r)
    function plant(x, y, z, s, tall = false){
        urn(early || victorian ? 'clay' : 'slip', x, y, z, s * .23, s * .39)
        disc('iron', x, y + s * .352, z, s * .188, .018)
        for (let j = 0;j < 15;j++){
            const a = j * 2.4, L = s * (.25 + rand() * .27), h = s * (.39 + rand() * (tall ? .95 : .44))
            const X = x + L * cos(a), Z = z + L * sin(a)
            rod('fern', [x, y + s * .35, z], [X, y + h, Z], s * .009)
            for (let m = 0;m < 3;m++){
                const u = a + m * 2.1
                bud(m === 2 ? '#4d7128' : '#72913b', X + s * .077 * cos(u), y + h + m * s * .038, Z + s * .077 * sin(u), s * .118, s * .028, s * .185, .58, -u + PI / 2, .12, .64 + rand() * .62)
            }
        }
    }
    function chair(x, z, a, terrace){
        frame(x, 0, z, a, ()=>{
            const wire = terrace && victorian, c = wire ? 'cream' : wood
            for (const s of [-1, 1]) for (const t of [-1, 1]){
                rod(c, [s * .211, 0, t * .207], [s * .148, .46, t * .155], wire ? .019 : .031)
                if (!modern)ball(c, s * .17, .302, t * .17, .043)
            }
            pad(c, 0, .438, 0, .473, .065, .456)
            if (!early)pad(textile, 0, .482, 0, .449, .082, .434)
            if (early && terrace) return
            for (const s of [-1, 1])rod(c, [s * .197, .434, .186], [s * .21, .967, .297], .026)
            if (wire){
                hoop(c, 0, .809, .263, .201, -.21)
                for (let j = 0;j < 6;j++)hoop('cream', .1 * cos(j * PI / 3), .81 + .1 * sin(j * PI / 3), .261, .087, -.21)
            } else {
                for (let i = -2;i <= 2;i++)box(c, i * .07, .709, .243, .035, .39, .038, .21)
                pad(c, 0, .916, .288, .464, .102, .067, .21)
            }
        })
    }
    function table(x, z, terrace = false, two = false){
        frame(x, 0, z, 0, ()=>{
            const round = terrace && victorian || p.style === 4
            if (round){
                const mat = victorian ? 'cream' : wood
                disc(mat, 0, .763, 0, .617, .065)
                disc(mat, 0, .39, 0, .074, .73)
                hoop(mat, 0, .75, 0, .617)
                for (let j = 0;j < 4;j++){
                    const a = j * PI / 2
                    rod(mat, [0, .36, 0], [.424 * cos(a), .033, .424 * sin(a)], .024)
                    ball(mat, .424 * cos(a), .033, .424 * sin(a), .048)
                    if (!two || j % 2 === 1)chair(.873 * cos(a), .873 * sin(a), PI / 2 - a, terrace)
                }
            } else {
                const w = two ? .86 : 1.56
                for (const s of [-1, 1]) for (const t of [-1, 1]){
                    rod(wood, [s * w * .43, .024, t * .381], [s * w * .33, .75, t * .266], early ? .061 : .039)
                    if (victorian) for (const v of [.15, .59, .64])ball(wood, s * w * (.43 - .1 * v / .75), v, t * (.381 - .115 * v / .75), .066)
                }
                for (let i = 0;i < 5;i++)pad(wood, 0, .764, (i - 2) * .177, w, .071, .173)
                for (const s of [-1, 1]){
                    box(wood, 0, .667, s * .282, w * .75, .128, .068)
                    for (const j of two ? [0] : [-1, 1])chair(j * .411, s * .722, s > 0 ? 0 : PI, terrace)
                }
                if (!two){
                    box('linen', 0, .806, 0, .322, .015, .896)
                    for (const s of [-1, 1])box('linen', 0, .643, s * .445, .322, .336, .013)
                }
            }
            for (const s of [-1, 1]) for (const t of two ? [1] : [-1, 1]){
                const px = round ? .258 * s : two ? 0 : .414 * s, pz = round ? .28 * t : .263 * t
                disc('slip', px, .819, pz, .137, .021)
                hoop(early ? 'sand' : 'brass', px, .831, pz, .114)
                urn('slip', px + .172, .812, pz * .51, .051, .086)
                hoop('slip', px + .224, .858, pz * .51, .029, 0)
                rod('silver', [px - .153, .819, pz - .091], [px - .153, .819, pz + .091], .008)
            }
            urn(early ? 'clay' : 'celadon', 0, .81, 0, .105, .216)
            for (let i = 0;i < 8;i++){
                const t = i * 2.4, h = 1.14 + rand() * .19
                rod('fern', [0, 1, 0], [.107 * cos(t), h, .107 * sin(t)], .005)
                bud(i % 2 ? 'rose' : '#f8df9e', .107 * cos(t), h, .107 * sin(t), .052, .044, .048)
            }
        })
    }
    function sofa(x, z, angle, width = 2.3){
        frame(x, 0, z, angle, ()=>{
            pad(wood, 0, .19, 0, width, .254, .84)
            pad(textile, 0, .544, .306, width, .717, .251, -.085)
            for (let i = -1;i <= 1;i++){
                pad(textile, i * (width - .32) / 3, .42, -.097, (width - .34) / 3, .238, .65)
                pad(textile, i * (width - .32) / 3, .709, .15, (width - .34) / 3, .433, .214, .143)
            }
            for (const s of [-1, 1]){
                pad(textile, s * (width / 2 - .084), .45, -.042, .178, .468, .74)
                pad(s < 0 ? 'throw' : 'velvet', s * (width / 2 - .391), .7, -.048, .39, .4, .159, .21, -s * .26, -.21 * s)
            }
        })
    }
    function lowTable(x, z){
        pad(wood, x, .423, z, 1.16, .087, .664)
        for (const s of [-1, 1])box(wood, x + .419 * s, .214, z, .086, .416, .492)
        for (let j = 0;j < 3;j++)pad(['velvet', 'throw', 'slip'][j], x - .233, .492 + j * .053, z, .329, .051, .246, 0, j * .118)
        plant(x + .264, .47, z, .318)
    }
    function bed(x, z){
        frame(x, 0, z, 0, ()=>{
            pad('lampwood', 0, .235, 0, 1.85, .357, 2.22)
            pad('cushion', 0, .498, 0, 1.823, .27, 2.17)
            pad('lampwood', 0, .708, 1.081, 1.94, 1.24, .13)
            pad('linen', 0, .669, -.308, 1.9, .186, 1.59)
            pad('throw', 0, .766, -.703, 1.955, .075, .417)
            for (const s of [-1, 1]){
                pad('cushion', s * .434, .764, .737, .791, .227, .51, .18, 0, s * .06)
                pad('joinery', s * 1.24, .294, .731, .469, .564, .48)
                disc('brass', s * 1.24, .78, .731, .026, .45)
                disc('warm', s * 1.24, 1.05, .731, .168, .237)
            }
        })
    }
    function shelves(x, z, w, h){
        box('lampwood', x, h / 2, z + .141, w, h, .061)
        const rows = max(2, Math.floor(h / .363))
        for (const s of [-1, 1])box(wood, x + s * w * .5, h * .5, z, .067, h, .362)
        for (let j = 0;j <= rows;j++){
            const y = .051 + j * (h - .051) / rows
            box(wood, x, y, z, w, .042, .38)
            if (j === rows) break
            if (j % 2 === 0)box('warm', x, y + .047, z + .08, w - .07, .017, .02)
            for (let m = 0;m < w / .094 - 2;m++){
                const height = .165 + .126 * rand()
                if (early){
                    if (m % 4 === 0)urn(m % 3 ? 'clay' : 'slip', x - w * .5 + .181 + m * .094, y + .023, z, .095, height)
                } else box(['#b58565', '#e9d0a5', '#6f5541', '#6e8179', '#943f2f'][Math.floor(rand() * 5)], x - w * .5 + .102 + m * .094, y + .025 + height * .5, z - .049, .083, height, .201)
            }
        }
    }
    function pendant(x, z, h){
        if (p.open) return
        for (let i = 0;i < (modern ? 3 : 1);i++){
            const px = x + (i === 0 ? 0 : i === 1 ? -.299 : .299), a = h * .73 - .18 * i
            rod('brass', [px, h, z], [px, a, z], .011)
            ball('warm', px, a, z, .162, .183, .162)
            disc('brass', px, a + .162, z, .06, .094)
            hoop('brass', px, a, z, .169)
        }
    }
    return {plant, chair, table, sofa, lowTable, bed, shelves, pendant, disc}
}
export function furnish(k:Kit, p:Home, site:Site){
    if (!p.furniture) return
    const {frame, pad, box, rod} = k
    const {plant, chair, table, sofa, lowTable, bed, shelves, pendant} = objects(k, p)
    const {W, D, base, style, WallH:h} = p
    const round = p.form && p.form !== 4
    const rw = W * (round ? .745 : .92), rd = D * (round ? .76 : .91)
    const a = rw / 2, b = rd / 2
    for (let i = 0;i < p.Floors;i++){
        frame(p.width / 2, base + h * i + .026, site.z + D / 2, 0, ()=>{
            if (!p.form){
                const n = ceil(W / 1.3)
                for (let j = 0;j < n;j++)box('joinery', ((j + .5) / n - .5) * (W - .19), -.029, 0, (W - .19) / n - .006, .058, D - .19)
            }
            const large = rw > 5.6 && rd > 3.94
            const left = large ? -a * .51 : 0, right = a * .51
            if (large){
                // Room divider with a doorway on either side.
                const span = min(rd * .41, 2.6)
                box('lampwood', 0, h * .431, .39, .124, h * .862, span)
                for (let j = 0;j < 10;j++)box('joinery', .071, h * .432, .39 + span * (j / 10 - .46), .058, h * .86, .063)
                shelves(left, b - .416, min(2.26, a - .42), min(h - .35, 2.21))
                if (a > 4.32)plant(-a + .48, b - .619, .693, true)
                plant(a - .487, -b + .569, .73, true)
                if (!i){
                    if (a > 3.47 && b > 2.42 && style > 1){
                        frame(left, 0, b * .408, 0, ()=>kitchen(k, p, min(2.55, a - .79)))
                    }
                    if (a > 3.42)pad('velvet', left, .011, -b * .37, 2.41, .021, 2.386)
                    table(left, -b * .375, false, a < 3.07)
                    pendant(left, -b * .375, h)
                } else {
                    bed(left, -b * .236)
                    pendant(left, -b * .57, h)
                }
                const x = right
                pad(style === 2 ? 'throw' : 'linen', x, .014, -.389, min(2.74, a - .18), .029, 2.52)
                sofa(x, .283, 0, min(2.47, a - .375))
                lowTable(x, -.733)
                pendant(x, -.88, h)
                if (a > 3.94){
                    frame(a - .445, 0, -.697, -Math.PI / 2, ()=>sofa(0, 0, Math.PI, 1.136))
                    if (b > 2.35)plant(a - .392, .026, .525, .81, true)
                }
                if (rd > 4.68){
                    chair(x + .26, b - 1.261, PI, false)
                    box('lampwood', x, .768, b - .386, min(a - .31, 2.114), .114, .619)
                    for (const s of [-1, 1])box('lampwood', x + s * .817, .366, b - .386, .109, .731, .556)
                    plant(x - .62, .827, b - .386, .403)
                    box('lampwood', x + .559, 1.013, b - .387, .067, .418, .067)
                    k.cone('warm', x + .559, 1.308, b - .387, .176, .235)
                }
                if (style === 1){
                    for (const s of [-1, 1])box('ash', s * .51, .57, b - .421, .32, 1.13, .612)
                    box('joinery', 0, 1.19, b - .42, 1.58, .161, .746)
                    box('iron', 0, .48, b - .16, 1.15, 1, .199)
                    for (let j = -2;j <= 2;j++)rod('warm', [.126 * j, .08, b - .45], [j * .092, .49 - .051 * Math.abs(j), b - .45], .065)
                }
            } else {
                if (rw > 2.11 && rd > 2.16)table(0, 0, false, true)
                else chair(0, 0, 0, false)
                pendant(0, 0, h)
                if (rd > 3.1)shelves(0, b - .361, min(1.61, rw - .3), min(h - .31, 1.76))
            }
        })
    }
}
