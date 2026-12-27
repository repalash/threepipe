import type {Home, Kit, Site, Terminal} from './types.js'
import {facades} from './facades.js'
import {roofs} from './roofs.js'
const {min, PI} = Math
export function building(k:Kit, p:Home, terms:Terminal[], site:Site){
    const f = facades(k, p), r = roofs(k, p)
    const {box, frame, rod} = k
    const {W, D, base, high} = p
    const victorian = p.style === 2, solar = p.style === 4
    const front = site.z, cx = p.width / 2
    const project = terms.find(t=>['GableRoom', 'Rendered', 'CantedBay', 'Living'].includes(t.mesh_id))
    box(solar ? 'cream' : 'ash', cx, base / 2, front + D / 2, W + .18, base, D + .18)
    box('sand', cx, base - .05, front + D / 2, W + .22, .096, D + .22)
    for (let i = 0;i < p.Floors;i++)frame(cx, base + i * p.WallH, front, 0, ()=>f.storey(W, D, p.WallH, i > 0))
    const extension = min(.74, front * .28)
    for (const {mesh_id:id, scope:{position:[left, y, z], size:[w, h, d]}} of terms){
        if (p.open && ['SlateRoof', 'TileRoof', 'PVWing', 'SedumWing'].includes(id)) continue
        k.part(['SlateRoof', 'TileRoof', 'PVWing', 'SedumWing'].includes(id) ? 'roof' : 'wall')
        const x = left + w / 2
        frame(x, y, z, 0, ()=>{
            switch (id){
            case 'GableRoom':case 'Rendered':case 'CantedBay':case 'Living':{
                const ext = extension
                box(id === 'Rendered' ? 'plaster' : 'grout', 0, h / 2, -ext / 2, w, h, ext)
                if (id !== 'Rendered') for (const s of [-1, 1])frame(s * w / 2, 0, -ext / 2, -s * PI / 2, ()=>f.bricks(ext, h))
                frame(0, 0, -ext, 0, ()=>{
                    if (id !== 'Rendered')f.bricks(w, h)
                    if (id === 'CantedBay' && front > 1.8)f.bay(w, h)
                    else f.window(0, h * .51, min(2.16, w * .61), min(1.59, h * .52), 'trim', victorian, 3)
                    box(victorian ? 'sand' : 'trim', 0, h - .067, 0, w + .11, .117, .174)
                })
                break
            }
            case 'Parlour':case 'Chamber':case 'Bedroom':case 'Landing':
                f.window(0, h * .515, min(w * .56, id === 'Landing' ? .91 : victorian ? 1.18 : 1.68), min(1.53, h * .51))
                break
            case 'Portico':case 'Entry':case 'Portal':{
                site.path = x
                f.door(w, h, solar)
                if (solar) break
                const canopy = min(w * .89, 1.93), top = min(victorian ? 2.62 : 2.43, h - .02)
                if (victorian){
                    for (const s of [-1, 1]){
                        const a = s * (canopy / 2 - .071)
                        rod('cream', [a, .01, -.717], [a, top, -.717], .064)
                        rod('cream', [a, top - .36, -.717], [a * .41, top, -.717], .048)
                        for (const j of [.17, .26, top - .31, top - .12])box('sand', a, j, -.717, .19, .068, .19)
                        box('sand', a, .11, -.717, .226, .24, .227)
                        box('cream', a, top - .082, -.424, .154, .117, .81)
                    }
                    frame(0, top, -.45, PI / 2, ()=>r.pitched(.89, canopy, min(.69, canopy * .39), true, true))
                } else box('tile', 0, top + .11, -.46, canopy, .157, 1.06, -.31)
                rod('iron', [0, top, -.62], [0, top - .251, -.62], .019)
                box('brass', 0, top - .33, -.62, .155, .224, .155)
                for (const up of [top - .21, top - .448])box('iron', 0, up, -.62, .204, .036, .204)
                break
            }
            case 'Garage':{
                const a = min(3.21, w - .326), b = min(h - .38, 2.22)
                const ext = min(.95, front * .44)
                box('buff', 0, h * .43, -ext * .5, w - .09, h * .86, ext)
                box('iron', 0, b * .5, -ext, a + .114, b + .08, .121)
                const n = Math.ceil(a / .124)
                for (let j = 0;j < n;j++)box('trim', a * ((j + .5) / n - .5), b * .5, -ext - .072, a / n - .008, b, .061, 0, 0, 0, 1, 'Garage shutter')
                box('iron', 0, b * .43, -ext - .121, .126, .039, .049)
                box('trim', 0, b + .082, -ext, w, .129, .17)
                const pitch = .28
                for (let i = 0;i < 6;i++)box('tile', 0, b + .194 + i * .044, -ext - .08 + i * (ext + .13) / 6, w, .092, (ext + .29) / 6, -pitch)
                for (const s of [-1, 1]){
                    box('buff', s * (a / 2 + .09), b / 2, -ext, .133, b, .197)
                    box('trim', s * (a / 2 + .031), b / 2, -ext - .117, .071, b, .058)
                }
                box('trim', 0, b + .127, -ext - .127, w, .146, .084)
                for (let i = 0;i < Math.ceil(w / .193);i++)rod('tile', [-w / 2 + .096 + i * .193, b + .223, -ext - .122], [-w / 2 + .096 + i * .193, b + .48, .012], .046)
                site.drive = {x, w:a + .076}
                break
            }
            case 'Glazed': case 'Suite': f.panes(w, h, id === 'Suite');break
            case 'PVWing':case 'SedumWing':{
                const green = id === 'SedumWing'
                frame(green ? -w / 2 : w / 2, 0, d / 2, 0, ()=>r.wing(w, d, h, green))
                break
            }
            case 'TileRoof':case 'SlateRoof':
                frame(0, 0, d / 2, 0, ()=>r.traditional(w, d, h, project && {w:project.scope.size[0],
                    x:project.scope.position[0] + project.scope.size[0] / 2 - cx, front}))
            }
        })
    }
    k.part('wall')
    if (solar && !p.open){
        // Laminated timber ribs curve away from the four columns into the canopy.
        for (const s of [-1, 1]) for (const end of [-1, 1]){
            const corner = cx + s * W / 2, z = front + D * (1 + end) * .5 + end * .316
            const rise = p.RoofH * (s === 1 ? .68 : 1), length = W * (s === 1 ? .32 : .68) + p.over + .1
            for (let i = 0;i < 7;i++){
                const reach = min(.29 + i * .204, (length - p.over - .1) * (.29 + i * .102)), peak = high + base + rise * (1 - (reach + p.over + .1) / length) - .081
                let prev = [corner - s * .065, high + base - p.WallH * .49, z]
                for (let j = 1;j <= 9;j++){
                    const t = j / 9
                    const next = [corner - s * (.065 + (reach - .065) * t * t * t), peak - (peak - high - base + p.WallH * .49) * (1 - t) ** 2, z + .034 * end]
                    rod('cedar', prev, next, .057)
                    prev = next
                }
            }
        }
    }
    if (!solar) for (const s of [-1, 1]) for (const t of [0, D]){
        const x = cx + s * (W / 2 - .09), a = front + t, b = t ? 1 : -1
        rod('iron', [x, .09, a + b * .086], [x, high + base - .28, a + b * .086], .045)
        rod('iron', [x, high + base - .28, a + b * .086], [x, high + base - .09, a + b * .243], .045)
    }
}
