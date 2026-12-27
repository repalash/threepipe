import type {Object3D} from 'threepipe'
import type {Threepipe} from '../lib/pixels.js'
import type {Home, Kit, Pal, Terminal} from './types.js'
import {pieceRandom, scopeToTransform} from '../lib/grammar/index.js'
// Continuous alternating osiers wrap the fence stakes. Build the curved
// courses as one indexed mesh with a ring at each quarter of a stake bay.
export function wattle(tp:Threepipe, object:Object3D, terms:Terminal[], p:Home, pal:Pal, k:Kit){
    const rand = pieceRandom(p.Seed + 88), xyz:number[] = [], uv:number[] = [], idx:number[] = [], colors:number[] = []
    const v = new tp.Vector3(), q = new tp.Quaternion()
    for (const t of terms.filter(e=>e.mesh_id === 'Fence')){
        const {translation:o, rotation} = scopeToTransform(t.scope)
        q.fromArray(rotation)
        const w = t.scope.size[0], n = Math.ceil(w / .62), runs = n * 4
        for (let i = 0;i <= n;i++){
            v.set((i / n - .5) * w, 0, 0).applyQuaternion(q)
            const x = o[0] + v.x, z = o[2] + v.z
            k.rod('oak', [x, .02, z], [x + .026 * rand(), .87 + rand() * .147, z + .02], i % 3 ? .043 : .061)
        }
        for (let j = 0;j < 12;j++){
            const tint = .76 + .45 * rand(), r = .03 + .008 * rand()
            for (let i = 0;i <= runs;i++){
                const x = w * (i / runs - .5), z = .068 * Math.cos(i * Math.PI / 4 + j * Math.PI)
                const y = .093 + j * .066 + Math.sin(x * 3.1 + j * .44) * .015
                for (let a = 0;a < 5;a++){
                    const b = xyz.length / 3, c = a * Math.PI * .4
                    v.set(x, y + r * Math.cos(c), z + r * Math.sin(c)).applyQuaternion(q)
                    xyz.push(v.x + o[0], v.y, v.z + o[2]);uv.push(j * .071 + a * .03, x + .39 * j)
                    colors.push(tint, tint, tint)
                    if (i){
                        const e = a === 4 ? b - 4 : b + 1
                        idx.push(b - 5, e - 5, b, b, e - 5, e)
                    }
                }
            }
        }
    }
    const geo = new tp.BufferGeometry()
    for (const [name, data, count] of [['position', xyz, 3], ['uv', uv, 2], ['color', colors, 3]] as const)geo.setAttribute(name, new tp.Float32BufferAttribute(data, count))
    geo.setIndex(idx);geo.computeVertexNormals()
    const mesh = new tp.Mesh(geo, new tp.PhysicalMaterial({map:pal.Timber.map, color:0xe4bf91, vertexColors:true, roughness:.94}))
    mesh.name = 'Woven hazel'
    object.add(mesh)
    k.frame(p.width / 2, 0, 0, 0, ()=>{
        for (let i = 0;i < 11;i++)k.box('oak', (i - 5) * .131, .501, 0, .116, .91, .071, 0, 0, 0, .76 + .26 * rand())
        for (const y of [.21, .79])k.box('pine', 0, y, -.061, 1.41, .093, .064)
        k.box('pine', 0, .49, -.061, 1.36, .08, .059, 0, 0, .43)
        for (const s of [-1, 1])k.box('oak', s * .762, .53, 0, .11, 1.05, .14)
        k.box('iron', .648, .77, -.114, .25, .057, .074)
    })
}
