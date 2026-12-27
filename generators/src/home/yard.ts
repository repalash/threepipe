import type {Home, Kit, Site, Terminal} from './types.js'
import {objects} from './furniture.js'
const {PI, sin, cos, min, abs} = Math, tau = PI * 2
/** What stands in a garden, each by itself */
export function gardenThings(k:Kit, p:Home, site:Site){
    const {box, rod, frame, ball, hoop, pad, bud, cone, rand, quad} = k
    const {disc} = objects(k, p)
    const {style} = p, early = style === 1, modern = style === 3
    const add = (x:number, z:number, a:number, b:number)=>(site.zones ??= []).push([x, z, a, b])
    function lamp(x, z, h){
        disc('iron', x, h / 2, z, .042, h)
        disc('iron', x, .094, z, .086, .16)
        disc('warm', x, h + .053, z, .077, .18)
        disc('brass', x, h + .147, z, .093, .034)
        for (let i = 0;i < 4;i++)disc('iron', x + .074 * cos(i * PI / 2), h + .05, z + .074 * sin(i * PI / 2), .008, .2)
        if (!modern)cone('iron', x, h + .23, z, .122, .142)
    }
    function pond(x, z, a, b){
        site.pond = [x, z]
        add(x, z, a + .14, b + .14)
        const rectangle = modern && (p.form === 4 || !p.form)
        const pt = (t, height, shift = 0)=>{
            const q = v=>rectangle ? Math.sign(v) * Math.pow(abs(v), .238) : v * (1 + .059 * sin(5 * t) + .032 * cos(7 * t))
            return [x + q(cos(t)) * (a + shift), height, z + q(sin(t)) * (b + shift)]
        }
        if (rectangle)box('mosaic', x, .056, z, 2 * a, .057, 2 * b)
        const n = 72
        for (let i = 0;i < n;i++){
            const u = i * tau / n, v = (i + 1) * tau / n
            if (!rectangle)quad('still', pt(u, .083), pt(v, .083), [x, .083, z], [x, .083, z], .87 + rand() * .13)
            const wave = t=>.159 + sin(7 * t) * .009 + cos(3 * t) * .011
            quad('waterline', pt(u, wave(u)), pt(v, wave(v)), [x, .158, z], [x, .158, z])
            if (!rectangle){
                const [xx,,zz] = pt(u, 0, .03)
                if (i % 2 === 0){
                    const sz = .136 + rand() * .125
                    bud(i % 4 ? '#9b8c70' : '#6a6a53', xx, .118, zz, sz, sz * (.81 + rand() * .6), sz * 1.22, .18, u, .37, .63 + rand() * .54)
                }
                if (i % 7 === 1) for (let s = 0;s < 10;s++){
                    const l = .24 + rand() * .419, rnd = rand() * tau
                    bud(s % 2 ? '#6e8c25' : '#4c6d18', xx + .09 * cos(rnd), l / 2 + .15, zz + .09 * sin(rnd), .047, l * .61, .024, .41, rnd, .06)
                }
            }
        }
        if (rectangle){
            for (const s of [-1, 1]){
                box('flags', x, .135, z + s * b, 2 * a + .29, .23, .19)
                box('flags', x + s * a, .135, z, .202, .23, 2 * b)
            }
        }
        for (let i = 0;i < 18;i++){
            const t = i * 2.41, l = rand() * .34, xx = x + a * (-.29 + l * cos(t)), zz = z + b * (.25 + l * sin(t))
            disc(i % 3 ? '#698936' : '#95a83b', xx, .185 + i * .001, zz, .07 + rand() * .091, .012)
            if (i % 5 === 0){
                for (let j = 0;j < 8;j++)bud('#f6a2b6', xx + .032 * cos(j * .785), .23, zz + .032 * sin(j * .785), .028, .048, .025, .6, -j * .785, .27)
                ball('#ffd64a', xx, .268, zz, .029)
            }
        }
        if (early){
            for (const s of [-1, 1])frame(x + a * (s === 1 ? .112 : .462), .209, z + b * .233 * s, s * .7, ()=>{
                ball(s === 1 ? '#806345' : '#d5c7ad', 0, .064, 0, .099, .086, .181)
                ball(s === 1 ? '#997d58' : '#41423b', 0, .097, .022, .094, .065, .123)
                ball(s === 1 ? '#8a6c4c' : '#1f4837', 0, .193, -.129, .076, .079, .078)
                ball('#ebab37', 0, .174, -.22, .052, .021, .052)
                for (const t of [-1, 1])ball('iron', .064 * t, .219, -.155, .011)
            })
        } else for (let i = 0;i < 3;i++)frame(x + a * (.17 + .163 * i), .116, z + b * (i - 1) * .33, i, ()=>{
            ball(i === 0 ? '#ffd99b' : '#fc7830', 0, 0, 0, .066, .042, .162)
            bud('#dd692a', 0, 0, .173, .093, .02, .061)
            ball('#ffe2bd', 0, .023, -.04, .058, .019, .046)
        })
    }
    function fountain(x, z, r){
        add(x, z, r + .2, r + .2)
        site.pond = [x, z]
        disc('flags', x, .114, z, r + .18, .19)
        for (const [j, s] of [1, .556, .308].entries()){
            const y = .214 + j * r * .593, a = r * s
            disc('sand', x, y, z, a, .182)
            disc('still', x, y + .1, z, a * .956, .018)
            hoop('limestone', x, y + .137, z, a)
            disc('limestone', x, y + .334 * r, z, .131 * s + .034, .68 * r)
            ball('sand', x, y + .322 * r, z, s * .18 + .04, r * .177, s * .18 + .04)
            if (j) for (let i = 0;i < 10;i++){
                const t = tau * i / 10
                let prev = [x + cos(t) * a, y + .111, z + sin(t) * a]
                for (let m = 1;m <= 6;m++){
                    const u = m / 6, dist = a + u * .182 * r
                    const next = [x + cos(t) * dist, y + .122 - r * .59 * u * u, z + sin(t) * dist]
                    rod('waterline', prev, next, .011)
                    prev = next
                }
            }
        }
        ball('brass', x, .26 + 1.81 * r, z, .109)
    }
    function parasol(){
        disc('joinery', 0, 1.27, 0, .036, 2.54)
        const at = (i, r, h)=>[r * cos(i * PI / 6), h, r * sin(i * PI / 6)]
        for (let i = 0;i < 12;i++){
            quad('linen', at(i, 1.21, 2.07), at(i + 1, 1.21, 2.07), at(i + 1, .48, 2.386), at(i, .48, 2.386), i % 2 ? .93 : 1)
            quad('linen', at(i, .48, 2.386), at(i + 1, .48, 2.386), [0, 2.54, 0], [0, 2.54, 0])
            quad('linen', at(i, 1.21, 2.07), at(i + 1, 1.21, 2.07), at(i + 1, 1.21, 1.976), at(i, 1.21, 1.976))
            rod('oak', [0, 2.525, 0], at(i, 1.21, 2.05), .014)
            rod('oak', [0, 1.756, 0], at(i, .639, 2.283), .013)
        }
        ball('brass', 0, 2.54, 0, .069)
    }
    function bbq(x, z){
        frame(x, .041, z, .32, ()=>{
            pad('graphite', 0, .43, 0, .862, .789, .536)
            pad('silver', 0, .879, 0, 1.27, .093, .622)
            pad('graphite', 0, 1.02, 0, .856, .303, .565)
            rod('silver', [-.322, 1.094, -.316], [.322, 1.094, -.316], .024)
            for (const s of [-1, 1]){
                pad('silver', s * .205, .438, -.27, .389, .63, .035)
                for (const j of [-1, 1])ball('iron', s * .321, .076, j * .21, .086)
            }
            for (let j = -2;j <= 2;j++)ball('brass', j * .141, .82, -.332, .042)
        })
    }
    function woodshed(x, z){
        frame(x, .04, z, 0, ()=>{
            for (const s of [-1, 1]) for (const t of [-1, 1])box('oak', s * .86, .749, t * .428, .124, 1.5, .125)
            for (let j = 0;j < 8;j++)box('joinery', 0, 1.449 + j * .032, (j - 3.5) * .158, 2, .087, .183, -.22)
            for (let i = 0;i < 6;i++) for (let j = 0;j < 7;j++){
                const u = (j - 3) * .212 + rand() * .032, h = .108 + i * .202
                rod('oak', [u, h, .38], [u, h, -.43], .104)
                rod('joinery', [u, h, -.426], [u, h, -.44 - rand() * .039], .085)
            }
        })
    }
    return {lamp, pond, fountain, parasol, bbq, woodshed}
}
export function gardenRooms(k:Kit, p:Home, site:Site, terms:Terminal[]){
    if (!p.garden) return
    const {box, rod, frame, ball, urn, rand} = k
    const {plant, disc, table, sofa, lowTable} = objects(k, p)
    const {style, width:w, depth:d} = p, early = style === 1, villa = style === 2, modern = style === 3, solar = style === 4
    const {path, z, drive, left} = site
    const zones:NonNullable<Site['zones']> = site.zones = []
    const add = (ax:number, az:number, a:number, b:number)=>zones.push([ax, az, a, b])
    const clear = (ax, az, r)=>zones.every(([xx, zz, a, b])=>abs(xx - ax) > a + r || abs(zz - az) > b + r)
    const {lamp, pond, fountain, parasol, bbq, woodshed} = gardenThings(k, p, site)
    if (z > 2.54 && w > 8.1){
        const leftRun = path - 1.09, rightRun = w - path - 1.1
        const flip = !!drive || leftRun < 3.07
        const tableX = flip ? path + 1 + (rightRun * .56) : min(leftRun * .58 + .23, leftRun - 1.23)
        const patioZ = min(4.5, z * (solar ? .475 : .498))
        const span = flip ? rightRun : leftRun
        if (span > 3.05 && z > 2.91 && !(p.changes.includes('Paved access') && early)){
            const sx = min(span - .34, 3.34), sz = min(2.88, z - .49)
            add(tableX, patioZ, sx / 2 + .13, sz / 2 + .11)
            if (!early)box(solar ? 'joinery' : 'flags', tableX, .071, patioZ, sx, .09, sz)
            frame(tableX, early ? .042 : .12, patioZ, early ? .21 : 0, ()=>{
                if (solar){
                    sofa(0, .72, 0, 2.435)
                    lowTable(0, -.28)
                    plant(-1.14, 0, -.413, .68)
                    if (span > 4 && p.form !== 2){
                        for (const s of [-1, 1]) for (const t of [-1, 1])box('joinery', s * 1.478, 1.36, t * 1.136, .089, 2.72, .087)
                        for (const s of [-1, 1])box('joinery', s * 1.478, 2.637, 0, .128, .136, 2.6)
                        for (let j = 0;j < 29;j++)k.mark(-1.492 + rand() * .336, 2.807, rand() * 2.42 - 1.21, 3)
                        for (let j = 0;j < 19;j++)k.mark(-1.346 + rand() * 1.43, 2.786, -1.156 + rand() * .206, 3)
                        for (let i = 0;i < 10;i++)box('joinery', 0, 2.784, (i - 4.5) * .26, 3.262, .137, .094)
                    }
                } else {
                    table(0, 0, true, false)
                    if (modern && z > 3.68)parasol()
                }
            })
            if (modern && span > 5.42)bbq(flip ? w - .98 : .98, patioZ + .28)
            if (early && tableX > 2.5){
                if (z > 3.18 && left > 1.76){
                    const ax = left + p.W * .172
                    box('joinery', ax, .533, z - .411, 1.51, .108, .42)
                    for (const s of [-1, 1])box('oak', ax + s * .561, .279, z - .411, .14, .541, .392)
                    urn('clay', ax + .478, .586, z - .397, .121, .226)
                }
                disc('oak', .88, .261, 1.146, .312, .521)
                disc('joinery', .88, .529, 1.146, .29, .036)
                rod('oak', [.91, .619, 1.1], [1.46, 1.072, 1], .036)
                box('graphite', .948, .613, 1.113, .207, .23, .093, 0, -.11, .16)
            }
        }
        const end = early && !p.form && terms.some(t=>t.mesh_id === 'WellStones') ? w - left + .03 : w - .58
        const begin = flip ? .39 : path + 1.24, stop = flip ? (drive ? drive.x - drive.w * .5 - .16 : path - 1.02) : end
        const spanWater = stop - begin
        const x = (begin + stop) / 2, cz = min(3.45, z * .47)
        if (spanWater > 1.36){
            if (villa)fountain(x, cz, min(1.03, z * .228, spanWater * .35))
            else pond(x, cz, min(1.63, spanWater * .409), min(z * .298, 1.182))
        }
    }
    if (early && left > 2.27 && d > 8){
        woodshed(left * .5, z + min(p.D * .272, 2.1))
    }
    if (!early) for (const s of [-1, 1]) for (const u of [.205, .752]){
        const x = path + s * 1.047, v = z * u
        if (z > 2.83 && clear(x, v, .18) && (!drive || abs(x - drive.x) > drive.w * .5 + .27))lamp(x, v, solar ? .41 : .59)
    }
    if (villa && w > 9) for (const x of [.33, w - .33]){
        urn('clay', x, 1.17, .33, .198, .313)
        ball('fern', x, 1.52, .33, .198, .212, .198)
    }
}
