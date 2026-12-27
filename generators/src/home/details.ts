import type {Object3D} from 'threepipe'
import type {Threepipe} from '../lib/pixels.js'
import type {Pal, Terminal} from './types.js'
import {scopeToTransform, pieceRandom, meshGeometry, generatePiece} from '../lib/grammar/index.js'

// Batch fittings in the local frame of the grammar terminal. In a wall, +Z faces
// out of the house. On a roof +Y goes up the pitch and +Z is the surface normal.
export function details(tp:Threepipe, root:Object3D, terms:Terminal[], palette:Pal, seed:number, finish:number) {
    const rand = pieceRandom(seed + 321), groups = new Map()
    const V = (...p:number[])=>new tp.Vector3(...p), up = V(0, 1, 0)
    const geometries = {
        board:()=>new tp.BoxGeometry(1, 1, 1),
        rod:()=>new tp.CylinderGeometry(1, 1, 1, 9),
        ring:()=>new tp.TorusGeometry(1, .105, 5, 18),
        paver:()=>meshGeometry(tp, generatePiece({gen:'bevel', radius:.095, segments:2}, [1, 1, 1], 8)),
    }
    const basis = new tp.Matrix4(), local = new tp.Matrix4()
    function add(shape, mat, pos, dim, q = new tp.Quaternion(), tint = 1){
        const key = shape + ' ' + mat
        if (!groups.has(key))groups.set(key, {shape, mat, copies:[]})
        local.compose(V(...pos), q, V(...dim))
        groups.get(key).copies.push([local.clone().premultiply(basis), tint])
    }
    function rod(mat, a, b, r) {
        const v = V(...b).sub(V(...a))
        add('rod', mat, V(...a).addScaledVector(v, .5).toArray(), [r, v.length(), r], new tp.Quaternion().setFromUnitVectors(up, v.normalize()))
    }
    const board = (mat, pos, dim)=>add('board', mat, pos, dim)
    const rot = (x, y, z)=>new tp.Quaternion().setFromEuler(new tp.Euler(x, y, z))
    const ring = (mat, p, r)=>add('ring', mat, p, [r, r, r])
    const fringe:number[] = [], uv:number[] = []
    function fibre(x, y, z, length, w, skew) {
        for (const p of [[x - w, y, z], [x + skew, y - length, z - .024], [x + w, y, z]]) {
            fringe.push(...V(...p).applyMatrix4(basis).toArray())
            uv.push(p[1], p[0])
        }
    }
    for (const t of terms) {
        const id = t.mesh_id
        if (!['Thatch', 'Ridge', 'Door', 'Shutter', 'Barrel', 'Water', 'Cap', 'WinFrame', 'Ground', 'Haystack'].includes(id)) continue
        const {translation, rotation} = scopeToTransform(t.scope)
        const [w, h, d] = t.scope.size
        basis.compose(V(...translation), new tp.Quaternion(...rotation), V(1, 1, 1))
        if (id === 'Ridge'){
            if (finish > 1) continue
            const lineX = w > d, len = Math.max(w, d), count = Math.max(1, Math.round(len / .82))
            if (!lineX)basis.multiply(new tp.Matrix4().makeRotationY(Math.PI / 2))
            for (let i = 0;i < count;i++){
                const x = (i + .5) * len / count - len / 2
                for (const offset of [-.021, .021]){
                    let prev
                    for (let j = 0;j <= 10;j++){
                        const a = j * Math.PI / 10
                        const next = [x + offset, .05 + .312 * Math.sin(a), .476 * Math.cos(a)]
                        if (prev)rod('Rope', prev, next, .021)
                        prev = next
                    }
                    for (const s of [-1, 1])rod('Rope', [x + offset, .05, .476 * s], [x + offset, -.21, .50 * s], .022)
                }
            }
            for (const s of [-1, 1])rod('Oak', [-len / 2, .105, s * .43], [len / 2, .105, s * .43], .029)
        } else if (id === 'Thatch'){
            // Timber under the verge seals the gap under the layered thatch.
            for (const s of [-1, 1]) {
                board('Frame', [s * (w / 2 - .062), 0, .082], [.125, h, .228])
                if (finish <= 1) for (let i = 0;i < h * 38;i++)fibre(s * (w / 2 - .006), h / 2 - rand() * (h - .18), .30 + rand() * .08, .12 + rand() * .21, .017, s * rand() * .066)
            }
            board('Frame', [0, -h / 2 + .145, .014], [w - .12, .14, .154])
            if (finish <= 1) for (let i = 0;i < w * 114;i++){
                const x = (rand() - .5) * w
                const wave = .032 * Math.sin(4 * x) + .021 * Math.cos(11 * x)
                fibre(x, -h / 2 + .20, .305 + rand() * .078, .19 + rand() * .137 + wave, .004 + rand() * .016, (rand() - .5) * .079)
            }
        } else if (id === 'Door' || id === 'Shutter'){
            const z = d / 2 + .009
            for (const s of [-1, 1]){
                const y = h * .325 * s
                board('Iron', [-w * .195, y, z], [w * .65, .054, .021])
                rod('Iron', [-w / 2, y - .065, z], [-w / 2, y + .065, z], .023)
                for (const k of [-.41, -.17, .08])rod('Rope', [k * w, y, z], [k * w, y, z + .021], .012)
            }
            if (id === 'Door'){
                board('Iron', [w * .35, .024, z], [.083, .16, .022])
                rod('Iron', [w * .35, .06, z], [w * .35, .06, z + .075], .022)
                ring('Iron', [w * .35, -.014, z + .065], .077)
            }
        } else if (id === 'WinFrame'){
            // Leaded lights just in front of the glass.
            for (let x = -w / 2 + .14;x < w / 2 - .075;x += .145)
                rod('Lead', [x, -h * .47, -d / 2 + .009], [x, h * .47, -d / 2 + .009], .006)
            for (const s of [-1, 1])board('Frame', [s * (w / 2 + .026), 0, d * .38], [.059, h + .074, .089])
            board('Frame', [0, h / 2 + .023, d * .4], [w + .17, .079, .106])
        } else if (id === 'Barrel' || id === 'Haystack'){
            for (const s of [-1, 1]){
                const r = id === 'Barrel' ? .295 : .91
                add('ring', id === 'Barrel' ? 'Iron' : 'Rope', [0, s * h * .31, 0], [r, r, .19], rot(Math.PI / 2, 0, 0))
            }
        } else if (id === 'Water'){
            // The terminal is in the middle of the well; the crosspiece is at 1.92 m.
            rod('Frame', [-.74, 1.36, 0], [.88, 1.36, 0], .067)
            for (let i = -4;i <= 4;i++)add('ring', 'Rope', [i * .037, 1.36, 0], [.077, .077, .15], rot(0, Math.PI / 2, 0))
            rod('Iron', [.86, 1.36, 0], [.86, 1.13, 0], .026)
            rod('Oak', [.86, 1.13, 0], [1.015, 1.13, 0], .044)
            rod('Rope', [0, 1.36, -.077], [0, .88, -.077], .016)
            add('rod', 'Frame', [0, .68, -.077], [.17, .30, .17])
            for (const y of [.58, .79])add('ring', 'Iron', [0, y, -.077], [.172, .172, .14], rot(Math.PI / 2, 0, 0))
            add('rod', 'Dark', [0, .83, -.077], [.143, .008, .143])
        } else if (id === 'Cap'){
            board('Dark', [0, .064, 0], [w * .72, .014, d * .72])
            for (const s of [-1, 1]){
                board('Slate', [s * w * .4, .12, 0], [.17, .14, d * .95])
                board('Slate', [0, .12, s * d * .4], [w * .66, .14, .17])
            }
            board('Lead', [0, -.865, 0], [w + .02, .106, d + .02])
        } else if (id === 'Ground' && t.material?.id === 'Cobbles'){
            const n = Math.max(1, Math.round(d / .34))
            for (let j = 0;j < n;j++){
                const count = j % 2 ? 4 : 5
                let a = -w / 2
                for (let i = 0;i < count;i++){
                    const b = i === count - 1 ? w / 2 : a + (w / 2 - a) / (count - i) * (.83 + .34 * rand())
                    add('paver', 'Paver', [(a + b) * .5, .016 + rand() * .014, (j + .5) * d / n - d / 2], [b - a - .014, .086, d / n - .013], rot(0, (rand() - .5) * .088, 0), .68 + rand() * .47)
                    a = b
                }
            }
        }
    }
    for (const [key, {shape, mat, copies}] of groups) {
        const m = new tp.InstancedMesh(geometries[shape](), palette[mat], copies.length)
        m.name = key
        copies.forEach(([matrix, tint], i)=>{m.setMatrixAt(i, matrix);if (tint !== 1)m.setColorAt(i, new tp.Color().setRGB(tint, tint, tint))})
        root.add(m)
    }
    const geom = new tp.BufferGeometry()
    geom.setAttribute('position', new tp.Float32BufferAttribute(fringe, 3))
    geom.setAttribute('uv', new tp.Float32BufferAttribute(uv, 2))
    geom.computeVertexNormals()
    const reeds = new tp.Mesh(geom, palette.ReedEnds)
    reeds.name = 'Cut reed ends'
    root.add(reeds)
}
