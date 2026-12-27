import type {Threepipe} from '../lib/pixels.js'
import type {ShapeModel} from '../lib/grammar/index.js'
import type {Params} from './resolver.js'
import type {Home, Site} from './types.js'
import {pavilion} from './pavilion.js'
import {facade, cover, swatches} from './finishes.js'
import {scopeToTransform} from '../lib/grammar/index.js'
import {kit} from './kit.js'
import {building} from './building.js'
import {evolve} from './history.js'

// Lightweight semantic blockout. Reuse a single draw and its attribute
// storage across pointer events. Dimensions, layout and scopes are shared
// with the detailed generator. Never schedule texture downloads here.
export function createPreview(tp:Threepipe, derive:(params:Partial<Params>)=>{p:Home, model:ShapeModel}){
    const mesh = new tp.InstancedMesh(new tp.BoxGeometry(), new tp.PhysicalMaterial({roughness:.89}), 16384)
    mesh.name = 'Grammar blocks'
    mesh.frustumCulled = false
    mesh.castShadow = mesh.receiveShadow = true
    mesh.setColorAt(0, new tp.Color())
    mesh.count = 0
    const tr = new tp.Matrix4(), local = new tp.Matrix4(), q = new tp.Quaternion(), v = new tp.Vector3(), size = new tp.Vector3()
    const colors = new Map()
    function put(m, col){
        if (!colors.has(col))colors.set(col, new tp.Color().setStyle(col, tp.SRGBColorSpace))
        if (mesh.count >= mesh.instanceMatrix.count) throw Error('Block capacity exceeded')
        mesh.setMatrixAt(mesh.count, m)
        mesh.setColorAt(mesh.count++, colors.get(col))
    }
    // Triangulate the curved roof and slab surfaces directly into a second
    // reusable buffer. This keeps seams closed even on steep, tapered roofs.
    const geo = new tp.BufferGeometry(), capacity = 4096 * 6
    const positions = new tp.Float32BufferAttribute(new Float32Array(capacity * 3), 3)
    const tints = new tp.Float32BufferAttribute(new Float32Array(capacity * 3), 3)
    const normals = new tp.Float32BufferAttribute(new Float32Array(capacity * 3), 3)
    for (const [attr, attrObject] of Object.entries({position:positions, color:tints, normal:normals}))geo.setAttribute(attr, attrObject)
    const sheets = new tp.Mesh(geo, new tp.PhysicalMaterial({roughness:.88, vertexColors:true, side:tp.DoubleSide}))
    sheets.name = 'Live roof and floor slabs'
    sheets.frustumCulled = false
    sheets.castShadow = sheets.receiveShadow = true
    mesh.add(sheets)
    let cursor = 0
    const a1 = new tp.Vector3(), a2 = new tp.Vector3(), origin = new tp.Vector3()
    function face(a, b, c, tint){
        origin.fromArray(a)
        a1.fromArray(b).sub(origin).cross(a2.fromArray(c).sub(origin))
        if (a1.lengthSq() < 1e-12) return
        a1.normalize()
        for (const e of [a, b, c]){
            if (cursor >= capacity) throw Error('Live surface capacity exceeded')
            positions.setXYZ(cursor, e[0], e[1], e[2])
            normals.setXYZ(cursor, a1.x, a1.y, a1.z)
            tints.setXYZ(cursor++, tint.r, tint.g, tint.b)
        }
    }
    put.quad = (color, a, b, c, d)=>{
        const hex = swatches[color][0]
        if (!colors.has(hex))colors.set(hex, new tp.Color().setStyle(hex, tp.SRGBColorSpace))
        face(a, b, c, colors.get(hex))
        face(a, c, d, colors.get(hex))
    }
    function update(params:Partial<Params>){
        cursor = 0
        const {p, model} = derive({...params, Grass:0})
        const {width:w, depth:d} = p
        const terms = model.terminals
        mesh.position.set(-w / 2, 0, -d / 2)
        mesh.count = 0
        const names:Record<string, string> = {Fence:'#805c42', Stone:'#a8957c', Timber:'#70462b', Thatch:'#c49652', ThatchOld:'#ba8a47', Plaster:'#fff0cd', PlasterWorn:'#e6cfa7', ChimneyStone:'#7f6050', Cobbles:'#c3ab8b', Grass:'#91a36c'}
        if (p.skin)names.Plaster = names.PlasterWorn = swatches[facade(p)][0]
        if (p.finish)names.Thatch = names.ThatchOld = names.Ridge = swatches[cover(p)][0]
        const site:Site = {left:(w - p.W) / 2, z:(d - p.D - (p.style === 1 && !p.form ? .2 : 0)) * .65 + (p.style === 1 && !p.form ? .1 : 0), D:p.D, path:w / 2}
        function block(x, y, z, a, b, c, color){
            local.makeScale(a, b, c).setPosition(x, y, z)
            put(local.premultiply(tr), color)
        }
        tr.identity()
        block(w / 2, .006, d / 2, w, .05, d, '#95a971')
        if (p.style === 1 && !p.form){
            for (const t of terms){
                const id = t.mesh_id, m = t.material?.id
                if (id === 'Tuft' || m === 'Grass') continue
                const {translation, rotation} = scopeToTransform(t.scope)
                const [a, b, c] = t.scope.size
                tr.compose(v.fromArray(translation), q.fromArray(rotation), size.set(1, 1, 1))
                if (id === 'Infill' && typeof t.face_profile === 'object' && 'Polygon' in t.face_profile){
                    for (let j = 0;j < 20;j++)block(0, b * ((j + .5) / 20 - .5), 0, a * (1 - j / 20), b / 20, c, '#f7e6c6')
                } else if (id === 'Tree' || id === 'Shrub'){
                    block(0, b * .12, 0, a * .65, b * .68, c * .65, '#698547')
                    block(0, -b * .31, 0, .16, b * .4, .16, '#725237')
                } else if (id === 'BraceLeft' || id === 'BraceRight'){
                    block(0, 0, 0, a, b, .06, '#e4cda5')
                } else if (id === 'Fence'){
                    if (p.changes.includes('Paved access') && site.left > 1.55 && t.scope.position[2] < .2 && rotation[1] > .99 && t.scope.position[0] <= w / 2 + .1) continue
                    for (const j of [-.14, .32])block(0, j * b, 0, a, .107, .09, names.Fence)
                    for (let j = 0, n = Math.ceil(a / 2);j <= n;j++)block((j / n - .5) * a, 0, 0, .13, b, .13, names.Fence)
                } else block(0, 0, id === 'Thatch' ? .107 : 0, a, b, id === 'Thatch' ? .266 : Math.max(c, .083),
                    id === 'WinFrame' ? '#304456' : m && names[m] || '#826249')
            }
        }
        const k = kit(tp, mesh, {}, p, put)
        if (p.style !== 1 || p.form){
            if (p.form)pavilion(k, p, terms, site)
            else building(k, p, terms, site)
            tr.identity()
            block(site.path, .056, site.z / 2, 1.25, .075, site.z, '#dbc9ae')
            if (site.drive)block(site.drive.x, .056, site.z / 2, site.drive.w, .075, site.z, '#b4775c')
            for (const x of [.06, w - .06])block(x, .43, d / 2, .121, .86, d, '#8c745c')
            block(w / 2, .43, d - .06, w, .86, .121, '#8c745c')
            for (const t of terms.filter(e=>e.mesh_id === 'Tree' || e.mesh_id === 'Shrub')){
                const [x,,z] = scopeToTransform(t.scope).translation
                const h = t.mesh_id === 'Tree' ? 2.4 : .61
                block(x, h * .53, z, Math.min(h * .55, site.left * .88), h, Math.min(h * .61, d * .22), '#6c8941')
            }
        }
        if (p.age)evolve(k, p, site, terms)
        geo.setDrawRange(0, cursor)
        sheets.visible = !!cursor
        if (cursor)positions.needsUpdate = tints.needsUpdate = normals.needsUpdate = true
        mesh.instanceMatrix.needsUpdate = true
        mesh.instanceColor!.needsUpdate = true
        mesh.boundingBox = null
        mesh.boundingSphere = null
        mesh.computeBoundingSphere()
        mesh.updateMatrixWorld(true)
        return mesh.count
    }
    return {mesh, update}
}
