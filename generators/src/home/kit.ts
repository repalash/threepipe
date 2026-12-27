import type {BufferGeometry, Object3D} from 'threepipe'
import type {Threepipe} from '../lib/pixels.js'
import type {Home, Kit, Pal, Preview} from './types.js'
// Parts share material and geometry within a building. Adjacent wall frames
// use the same local coordinates: X along a facade and negative Z outward.
import {swatches, facade, cover} from './finishes.js'
import {surfaces} from './surfaces.js'
import {canopy} from './canopy.js'
import {generatePiece, meshGeometry, pieceRandom, weatherExtension} from '../lib/grammar/index.js'
/** The same shape with all of one picture on it, 0 to 1: four materials share an image (decor.ts), and one that runs over its
 *  edge would show the next */
function whole(g: BufferGeometry) {
    const uv = g.attributes.uv, low = [Infinity, Infinity], high = [-Infinity, -Infinity]
    for (let i = 0; i < uv.count; i++) for (const k of [0, 1]) { const v = uv.getComponent(i, k); low[k] = Math.min(low[k], v); high[k] = Math.max(high[k], v) }
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) - low[0]) / (high[0] - low[0]), (uv.getY(i) - low[1]) / (high[1] - low[1]))
    return g
}
export function kit(tp:Threepipe, root:Object3D, pal:Pal, p:Home, preview?:Preview, only:readonly string[] = []):Kit{
    let partName = ''
    const out = ()=>only.length > 0 && !only.includes(partName)
    const {quad:surface, flush} = surfaces(tp, root, pal, preview, [p.W, p.D], ()=>out() ? null : partName)
    const groups = new Map(), rand = pieceRandom(p.Seed + 771)
    const V = (...a)=>new tp.Vector3(...a)
    const Q = (rx = 0, ry = 0, rz = 0)=>new tp.Quaternion().setFromEuler(new tp.Euler(rx, ry, rz, 'YXZ'))
    let basis = new tp.Matrix4()
    const identity = basis
    function quad(color, a, b, d, e, tint){
        if (basis === identity) return surface(color, a, b, d, e, tint)
        const point = u=>V(...u).applyMatrix4(basis).toArray()
        surface(color, point(a), point(b), point(d), point(e), tint)
    }
    const frame = (x, y, z, ry, fn, rx = 0, rz = 0)=>{
        const old = basis
        basis = old.clone().multiply(new tp.Matrix4().compose(V(x, y, z), Q(rx, ry, rz), V(1, 1, 1)))
        fn()
        basis = old
    }
    const geometries = {
        pad:()=>whole(meshGeometry(tp, generatePiece({gen:'bevel', radius:.145, segments:3}, [1, 1, 1], 8))),
        urn:()=>new tp.LatheGeometry([[0, 0], [.58, 0], [.59, .12], [.86, .43], [.93, .79], [1, .8], [1, .92], [.9, 1], [.78, 1], [.74, .84], [0, .84]].map(([x, y])=>new tp.Vector2(x, y)), 14),
        hoop:()=>new tp.TorusGeometry(1, .059, 6, 24),
        bud:()=>new tp.IcosahedronGeometry(1, 0),
        box:()=>new tp.BoxGeometry(), rod:()=>new tp.CylinderGeometry(1, 1, 1, 12),
        ball:()=>new tp.SphereGeometry(1, 9, 6), cone:()=>new tp.ConeGeometry(1, 1, 9)}
    const colors = {brick:['#ae6550', '#a5876e', '#97503d'][p.region],
        buff:['#d0a67e', '#d8c2a2', '#c18c68'][p.region],
        slate:['#525661', '#43494b', '#43405a'][p.region], tile:['#775d50', '#63403a', '#525967'][p.region],
        trim:'#fffefe', clay:'#b75632', ash:'#ae9b81', cream:'#ece2cd', grout:'#bea48d', sand:'#dcc7a0',
        zinc:'#49483f', iron:'#2d312f', copper:'#74877c', brass:'#d99c4e', panes:'#344844', windowGlass:'#a2b8b0', cell:'#303436',
        cedar:['#90673e', '#885640', '#b38d69'][p.region], oak:'#895332', pine:'#937151', door:['#214638', '#343542', '#773c31'][p.region],
        plaster:'#fff7ea', fern:'#66813a', hedge:'#395427', rose:'#ea8f93', marsh:'#5e7d75', black:'#151c21'}
    const paints = preview ? null : {
        grain:new tp.PhysicalMaterial({map:pal.Timber.map, bumpMap:pal.Timber.map, bumpScale:.006, roughness:.73}),
        rock:new tp.PhysicalMaterial({map:pal.Stone.map, bumpMap:pal.Stone.map, bumpScale:.009, roughness:.79}),
        masonry:new tp.PhysicalMaterial({color:0xffffff, roughness:.94}),
        lime:new tp.PhysicalMaterial({color:0xffffff, map:pal.Plaster.map, roughness:.9}),
        metal:new tp.PhysicalMaterial({color:0xffffff, metalness:.5, roughness:.39}),
        glass:new tp.PhysicalMaterial({color:0xffffff, metalness:.09, roughness:.11, transparent:true, opacity:.154, depthWrite:false, envMapIntensity:1.6}),
        shine:new tp.PhysicalMaterial({color:0xffffff, metalness:.36, roughness:.16, envMapIntensity:1.45}),
    }
    if (!preview) for (const key of ['grain', 'rock', 'lime', 'masonry'] as const)paints![key].registerMaterialExtensions([
        weatherExtension(tp, {vary:key === 'masonry' ? .26 : .43, grime:.29 + .57 * p.wear, damp:.4, grimeHeight:1.17, varyScale:2.41}),
    ])
    function add(shape, c, pos, size, q, gain = 1, part = ''){
        if (out() || size.some(n=>n <= .00001)) return
        if (!p.form && p.finish && ['slate', 'tile', 'cell'].includes(c))c = cover(p)
        if (!p.form && p.skin && ((part === 'Running bond') || ['plaster', 'buff', 'brick'].includes(c) || p.style === 4 && ['windowGlass', 'cedar'].includes(c)))c = facade(p)
        if (preview){
            if (shape === 'ball' || shape === 'cone' || Math.max(...size) < .23) return
            if (shape === 'rod'){if (size[0] < .057) return;size[0] *= 2;size[2] *= 2}
            preview(new tp.Matrix4().compose(V(...pos), q, V(...size)).premultiply(basis), colors[c] || swatches[c]?.[0] || c);return
        }
        const paint = pal.decor?.[c] ? c : swatches[c] ? c : ['oak', 'pine', 'cedar'].includes(c) ? 'grain' :
            ['tile', 'slate', 'brick', 'buff', 'ash'].includes(c) ? 'rock' : c === 'windowGlass' ? 'glass' : ['panes', 'cell', 'marsh'].includes(c) ? 'shine' : ['iron', 'brass', 'zinc', 'copper'].includes(c) ? 'metal' :
                ['plaster', 'trim', 'sand', 'ash', 'cream', 'tile', 'slate', 'buff', 'brick'].includes(c) ? 'lime' : 'masonry'
        const key = part || c
        const id = shape + ' ' + key + ' ' + paint
        if (!groups.has(id))groups.set(id, {shape, paint, key, list:[], ranges:[]})
        const color = new tp.Color().setStyle((pal.decor?.[c] || swatches[c]) ? '#ffffff' : colors[c] || c, tp.SRGBColorSpace).multiplyScalar(gain * (1 - p.wear * .29))
        if (paint === 'grain')color.multiplyScalar(c === 'pine' ? 4.4 : 5.61)
        if (paint === 'rock')color.multiply(new tp.Color().setRGB(2.65, 3.05, 3.39))
        if (paint === 'lime')color.multiplyScalar(1.24)
        const m = new tp.Matrix4().compose(V(...pos), q, V(...size)).premultiply(basis)
        const {list, ranges} = groups.get(id)
        if (partName){
            const prev = ranges.at(-1)
            if (prev && prev[0] === partName && prev[2] === list.length)prev[2]++
            else ranges.push([partName, list.length, list.length + 1])
        }
        list.push([m, color])
    }
    function box(c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0, gain = 1, name?:string){
        add('box', c, [x, y, z], [w, h, d], Q(rx, ry, rz), gain, name)
    }
    function curve(c, x, y, z, w, h, d, r, wing = 0){
        if (preview) return box(c, x, y, z, w, h, d)
        const id = 'rim' + [w, h, d, r, wing].join('_')
        geometries[id] = ()=>canopy(tp, w, h, d, Math.min(w * .42, d * .42, r), wing)
        add(id, c, [x, y, z], [w, h, d], Q())
    }
    function rod(c, a, b, r, name?:string) {
        const d = V(...b).sub(V(...a)), len = d.length()
        if (len < .00001) return
        add('rod', c, V(...a).lerp(V(...b), .5).toArray(), [r, len, r], new tp.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), 1, name)
    }
    function ball(c, x, y, z, r, h = r, d = r, gain = 1){add('ball', c, [x, y, z], [r, h, d], Q(), gain)}
    function cone(c, x, y, z, r, h){add('cone', c, [x, y, z], [r, h, r], Q())}
    function finish(){
        flush()
        for (const {shape, paint, key, list, ranges} of groups.values()){
            const mesh = new tp.InstancedMesh(geometries[shape](), (paints as Record<string, any>|null)?.[paint] || pal.decor?.[paint] || pal.finishes[paint], list.length)
            mesh.name = key
            if (ranges.length)mesh.userData.motionRanges = ranges
            const attr = mesh.geometry.attributes.position
            mesh.geometry.setAttribute('weather', new tp.Float32BufferAttribute(new Float32Array(attr.count * 2), 2))
            list.forEach(([m, c], i)=>{mesh.setMatrixAt(i, m);mesh.setColorAt(i, c)})
            root.add(mesh)
        }
    }
    const pad = (c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0)=>add('pad', c, [x, y, z], [w, h, d], Q(rx, ry, rz))
    const bud = (c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0, g = 1)=>add('bud', c, [x, y, z], [w, h, d], Q(rx, ry, rz), g, 'Botanicals')
    const hoop = (c, x, y, z, r, rx = Math.PI / 2, ry = 0)=>add('hoop', c, [x, y, z], [r, r, r], Q(rx, ry))
    const urn = (c, x, y, z, r, h)=>add('urn', c, [x, y, z], [r, h, r], Q())
    function mark(x, y, z, type){
        if (preview || out()) return
        const pos = V(x, y, z).applyMatrix4(basis)
        ;(p.planters ??= []).push([pos.x, pos.y, pos.z, type])
    }
    return {part(name){partName = name}, mark, quad, frame, curve, rod, box, ball, cone, finish, rand, preview, pad, bud, hoop, urn}
}
