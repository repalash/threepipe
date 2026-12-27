import type {Matrix4, Object3D} from 'threepipe'
import type {Threepipe} from '../lib/pixels.js'
import type {Home, Pal, Site, Terminal} from './types.js'
import {planting} from './planting.js'
import {pieceRandom, scopeToTransform} from '../lib/grammar/index.js'
const {min, max, abs, sin, cos, hypot, PI} = Math
const tau = 2 * PI

// A small set of shared buffers for all the grass, flowers and tree crowns.
function foliage(tp:Threepipe, root:Object3D, name:string, material:any) {
    const points:number[] = [], colors:number[] = [], normals:number[] = []
    return {
        tri(a:number[], b:number[], c:number[], r:number, g:number, blue:number, nx = 0, ny = 1, nz = 0){
            points.push(...a, ...b, ...c)
            for (const k of [.62, 1, .87]){
                colors.push(r * k, g * k, blue * k)
                normals.push(nx, ny, nz)
            }
        },
        finish(){
            if (!points.length) return
            const geo = new tp.BufferGeometry()
            for (const [key, values] of [['position', points], ['normal', normals], ['color', colors]] as const)
                geo.setAttribute(key, new tp.Float32BufferAttribute(values, 3))
            const mesh = new tp.Mesh(geo, material)
            mesh.name = name
            root.add(mesh)
        },
    }
}
export function garden(tp:Threepipe, root:Object3D, terms:Terminal[], pal:Pal, params:Home, seed:number, site:Site, onlyPlanters = false, margin = 12){
    const {width:w, depth:d, Grass} = params
    const rand = pieceRandom(seed + 248)
    const blades = foliage(tp, root, 'Meadow', pal.Blades)
    const flowers = foliage(tp, root, 'Wildflowers', pal.Bloom)
    const leaves = foliage(tp, root, 'Leaves', pal.Leaves)
    const V = (...p:number[])=>new tp.Vector3(...p)
    const trunks:Matrix4[] = []
    if (onlyPlanters){
        planting(params, site, {V, branch, leaves, flowers, blades}, true)
        leaves.finish();flowers.finish()
        return
    }
    const plots = terms.filter(t=>t.mesh_id === 'Soil' || t.mesh_id === 'WellStones' || t.mesh_id === 'Haystack' || t.mesh_id === 'Logs')
        .map(t=>[...scopeToTransform(t.scope).translation, ...t.scope.size])
    const walls = terms.filter(t=>t.mesh_id === 'Plinth').map(t=>scopeToTransform(t.scope).translation)
    let xmin = min(...walls.map(p=>p[0])), xmax = max(...walls.map(p=>p[0]))
    let zmin = min(...walls.map(p=>p[2])), zmax = max(...walls.map(p=>p[2]))
    if (site){xmin = site.left;xmax = w - xmin;zmin = site.z;zmax = zmin + site.D}
    const wall = (x, z)=>hypot(max(0, xmin - x, x - xmax), max(0, zmin - z, z - zmax))
    const path = (x, z)=>z < zmin ? abs(x - (site?.path ?? w * .5) + min(z, 0) * .14) : 100
    const edge = (x, z)=>min(abs(x), abs(z), abs(x - w), abs(z - d))
    // Height stays level in the buildable area. UVs are metres, continuous across the fence.
    const radius = max(w, d) / 2 + margin
    // (a narrow margin follows the lot's sides, a wide one is a square of land round it)
    const near = margin < 6, wide = near ? w + 2 * margin : radius * 2, deep = near ? d + 2 * margin : radius * 2
    const geo = new tp.PlaneGeometry(wide, deep, Math.ceil(wide * 3), Math.ceil(deep * 3))
    geo.rotateX(-PI / 2)
    const {position, uv} = geo.attributes, colors:number[] = []
    for (let i = 0;i < position.count;i++){
        const x = position.getX(i) + w / 2, z = position.getZ(i) + d / 2
        uv.setXY(i, x, z)
        let light = .94 + .11 * sin(x * 1.5 + cos(z * 2)) + .09 * sin(z * 3 + x * .6) + rand() * .13
        light *= .32 + .68 * min(1, wall(x, z) * 1.09)
        light *= .79 + .21 * min(1, edge(x, z) * 3)
        const trail = max(0, min(1, (.80 - path(x, z) + rand() * .28) * 2)) * min(1, max(0, (z + 10) / 3))
        colors.push(light * (1 + trail * .37), light * (1 - trail * .29), light * (1 + trail * .32))
    }
    geo.setAttribute('color', new tp.Float32BufferAttribute(colors, 3))
    const meadow = new tp.Mesh(geo, pal.Grass)
    meadow.position.set(w / 2, .021, d / 2)
    meadow.name = 'Meadow floor'
    root.add(meadow)
    // Bias the distribution toward seams. Keep the clear path and raised beds free.
    const requested = Grass * (w + 15) * (d + 15) * 6.2
    const samples = Math.floor(35000 * requested / (35000 + requested))
    for (let i = 0;i < samples;i++){
        const x = rand() * (w + 15) - 7.5, z = rand() * (d + 15) - 7.5
        const wd = wall(x, z), e = edge(x, z)
        if (near && (x < -margin || x > w + margin || z < -margin || z > d + margin)) continue
        if (site?.zones?.some(([a, b, dx, dz])=>abs(x - a) < dx && abs(z - b) < dz)) continue
        if (site?.terrace && z < zmin && z > zmin - 1.36 && x > xmin - .44 && x < xmax + .44) continue
        if (site?.drive && z < zmin && abs(x - site.drive.x) < site.drive.w / 2 + .091) continue
        if (site?.pond && hypot(x - site.pond[0], z - site.pond[1]) < 1.14) continue
        if (wd < .27 || path(x, z) < .79 + rand() * .12) continue
        const bank = min(wd - .26, e)
        if (bank > .47 && rand() > (params.style === 3 ? .051 : .29) + .067 * sin(x * 4 + sin(z * 2))) continue
        if (plots.some(([px,,pz, sx,,sz])=>abs(x - px) < sx / 2 + .06 && abs(z - pz) < sz / 2 + .06)) continue
        const height = (.113 + rand() * .241) * (bank < .5 ? 1 : .53)
        const hue = rand(), l = .68 + rand() * .6
        for (let j = 0;j < 10;j++){
            const a = rand() * tau, bx = x + .085 * cos(a), bz = z + .085 * sin(a), len = height * (.38 + rand() * .75)
            const r = .009 + rand() * .015, dx = sin(a) * r, dz = -cos(a) * r
            blades.tri([bx - dx, .012, bz - dz], [bx + cos(a) * len * .56, len, bz + sin(a) * len * .56], [bx + dx, .012, bz + dz],
                (.135 + .18 * hue) * l, (.245 + .12 * hue) * l, .039 * l, .34 * cos(a), .88, .34 * sin(a))
        }
        if (rand() < .175){
            const n = 2 + Math.floor(rand() * 5)
            for (let j = 0;j < n;j++){
                const bx = x + rand() * .22 - .11, bz = z + rand() * .22 - .11, top = height * (.7 + rand() * .6), r = .017 + rand() * .023
                blades.tri([bx - .005, .02, bz], [bx, top, bz], [bx + .005, .02, bz], .19, .28, .04)
                for (let k = 0;k < 5;k++){
                    const a = k * tau / 5
                    flowers.tri([bx, top, bz], [bx + r * cos(a), top + .01, bz + r * sin(a)], [bx + r * cos(a + 1), top + .01, bz + r * sin(a + 1)], 1, .87, j % 3 ? .63 : .075)
                }
            }
        }
    }
    function branch(a, b, r){
        const v = b.clone().sub(a)
        const q = new tp.Quaternion().setFromUnitVectors(V(0, 1, 0), v.clone().normalize())
        trunks.push(new tp.Matrix4().compose(a.clone().lerp(b, .5), q, V(r, v.length() + r * .4, r)))
    }
    function crown(center, r, num){
        for (let i = 0;i < num;i++){
            const y = 2 * rand() - 1, a = tau * rand(), s = Math.sqrt(1 - y * y)
            const dx = cos(a) * s, dz = sin(a) * s, rad = r * Math.cbrt(rand())
            const p = center.clone().add(V(dx * rad, y * rad * .76, dz * rad))
            const l = (.71 + .5 * rand() + .31 * y), olive = rand() * .11
            for (let j = 0;j < 3;j++){
                const b = a + j * 2.09, r1 = min(.15, r * .35) * (.6 + rand() * .65)
                const tip = p.clone().add(V(cos(b) * r1, (rand() - .48) * r1, sin(b) * r1))
                const m = p.clone().lerp(tip, .52), across = V(-sin(b), .16, cos(b)).multiplyScalar(r1 * .31)
                const shade = [(.129 + olive) * l, .285 * l, .032 * l, dx, .56 + y * .6, dz] as const
                leaves.tri(p.toArray(), tip.toArray(), m.clone().add(across).toArray(), ...shade)
                leaves.tri(p.toArray(), m.sub(across).toArray(), tip.toArray(), ...shade)
            }
        }
    }
    for (const t of terms){
        if (t.mesh_id !== 'Tree' && t.mesh_id !== 'Shrub') continue
        const [x,,z] = scopeToTransform(t.scope).translation
        if (site?.zones?.some(([a, b, dx, dz])=>abs(x - a) < dx + .76 && abs(z - b) < dz + .76)) continue
        const space = min(wall(x, z) - .54, path(x, z) - .75, edge(x, z) + .22)
        if (space < .23) continue
        if (t.mesh_id === 'Shrub' || space < .82 || z < zmin && abs(x - w / 2) < 3.5){
            const r = min(space, .71)
            for (let j = 0;j < 6;j++){
                const a = tau * j / 6
                crown(V(x + cos(a) * r * .42, .25 + r * rand() * .59, z + sin(a) * r * .42), r * .56, 84)
            }
        } else {
            const r = min(1.8, space), height = min(5.3, 1.28 + r * 2.35)
            let p = V(x, 0, z)
            for (let j = 0;j < 6;j++){
                const q = V(x + .067 * sin(j * 2), height * (.31 + .11 * j), z + .065 * cos(j))
                branch(p, q, .117 - .013 * j)
                p = q
                for (let k = 0;k < 3;k++){
                    const a = j * 2.4 + k * tau / 3, reach = r * (.47 + .18 * rand()) * (1 - j * .079)
                    const fork = q.clone().add(V(cos(a) * reach * .6, height * .095, sin(a) * reach * .6))
                    branch(q, fork, .042 - .003 * j)
                    for (const sign of [-1, 1]){
                        const tip = fork.clone().add(V(cos(a + sign * .65) * reach * .4, height * (.075 + .07 * rand()), sin(a + sign * .65) * reach * .4))
                        branch(fork, tip, .021)
                        crown(tip, r * .39, 56)
                    }
                }
            }
        }
    }
    planting(params, site, {V, branch, leaves, flowers, blades})
    if (trunks.length){
        const oak = new tp.InstancedMesh(new tp.CylinderGeometry(.61, 1, 1, 7), pal.Oak, trunks.length)
        trunks.forEach((m, i)=>oak.setMatrixAt(i, m))
        oak.name = 'Branches'
        root.add(oak)
    }
    leaves.finish()
    flowers.finish()
    blades.finish()
}
