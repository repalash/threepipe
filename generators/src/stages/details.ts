/**
 * The `details` post stage: the fittings a cottage's terminals stand for, in each terminal's own frame (in a wall +Z
 * faces out of the house; on a roof +Y goes up the pitch and +Z is the surface's normal):
 * - a thatch slope: timber under its verges and eave (they close the gap under the layered thatch) and cut reed ends
 *   hanging at its eave and verges;
 * - a ridge roll: rope saddles over it every ~0.8 m and an oak ligger along each side;
 * - a door or a shutter: strap hinges, pintles and nail heads; the door a latch and a ring;
 * - a window's frame: leaded lights before the glass and a frame round it;
 * - a barrel's iron hoops, a haystack's ropes; a well's windlass (axle, rope, crank, bucket); a chimney cap's pots,
 *   flashing and slates;
 * - a path (a Ground of `Cobbles`): laid as single pavers in courses (the slab left out of the build).
 *
 * Ported from the Meadow Cottage study's details.js (Palash Bansal, threepipe's Grammar Edit preview, Apache-2.0).
 * Changed: the reed ends are instanced tiles of fibres (one shared geometry for every house) instead of one mesh a house,
 * and every geometry is shared across builds, so a host pooling instances by geometry draws a town's fittings in a few
 * draws.
 */
import type {BufferGeometry, InstancedMesh, Matrix4, Quaternion} from 'threepipe'
import {generatePiece, meshGeometry, pieceRandom, scopeToTransform, type Terminal} from '../lib/grammar/index.js'
import type {Threepipe} from '../lib/pixels.js'
import {type GrammarStage, roleMeshIds, sharedOf} from './stage.js'

/** Fibres in a metre of the eave's reed ends, and of a verge's */
const EAVE_FIBRES = 114
const VERGE_FIBRES = 38

type Shape = 'board' | 'rod' | 'ring' | 'paver' | 'eave' | 'vergeL' | 'vergeR'

/** The reed ends of a metre of eave (x along it, −0.5 to 0.5) or of verge (y along it; s the side), as triangles */
function reedTile(tp: Threepipe, kind: 'eave' | 'verge', s: number): BufferGeometry {
    const rand = pieceRandom(kind === 'eave' ? 913 : s < 0 ? 914 : 915)
    const points: number[] = [], uv: number[] = []
    const fibre = (x: number, y: number, z: number, length: number, w: number, skew: number) => {
        for (const p of [[x - w, y, z], [x + skew, y - length, z - 0.024], [x + w, y, z]]) {
            points.push(p[0], p[1], p[2])
            uv.push(p[1], p[0])
        }
    }
    if (kind === 'eave') {
        for (let i = 0; i < EAVE_FIBRES; i++) {
            const x = rand() - 0.5
            const wave = 0.032 * Math.sin(4 * x) + 0.021 * Math.cos(11 * x)
            fibre(x, 0, 0.305 + rand() * 0.078, 0.19 + rand() * 0.137 + wave, 0.004 + rand() * 0.016, (rand() - 0.5) * 0.079)
        }
    } else {
        for (let i = 0; i < VERGE_FIBRES; i++) fibre(0, rand() - 0.5, 0.30 + rand() * 0.08, 0.12 + rand() * 0.21, 0.017, s * rand() * 0.066)
    }
    const g = new tp.BufferGeometry()
    g.setAttribute('position', new tp.Float32BufferAttribute(points, 3))
    g.setAttribute('uv', new tp.Float32BufferAttribute(uv, 2))
    g.computeVertexNormals()
    return g
}

/**
 * A geometry in the generated pieces' vertex layout (meshGeometry's: position, normal, uv, tangent, `weather`, a 32-bit
 * index): a weathered material reads `weather` on every mesh it draws, and a host batching by material and layout
 * (Gablecrown's BatchedMeshes) draws the fittings in the same batch as the pieces of their material
 */
function grammarLayout(tp: Threepipe, g: BufferGeometry): BufferGeometry {
    const n = g.attributes.position.count
    if (!g.index) g.setIndex(Array.from({length: n}, (_, i) => i))
    g.setIndex(new tp.BufferAttribute(Uint32Array.from(g.index!.array as ArrayLike<number>), 1))
    g.computeTangents()
    g.setAttribute('weather', new tp.BufferAttribute(new Float32Array(n * 2), 2))
    return g
}

function geometryOf(tp: Threepipe, shape: Shape): BufferGeometry {
    return sharedOf(tp, 'details:' + shape, () => {
        let g: BufferGeometry
        switch (shape) {
        case 'board': g = new tp.BoxGeometry(1, 1, 1); break
        case 'rod': g = new tp.CylinderGeometry(1, 1, 1, 6); break
        case 'ring': g = new tp.TorusGeometry(1, 0.105, 5, 18); break
        case 'paver': g = meshGeometry(tp as any, generatePiece({gen: 'bevel', radius: 0.095, segments: 2} as any, [1, 1, 1], 8)) as unknown as BufferGeometry; break
        case 'eave': g = reedTile(tp, 'eave', 0); break
        case 'vergeL': g = reedTile(tp, 'verge', -1); break
        case 'vergeR': g = reedTile(tp, 'verge', 1); break
        }
        g.name = 'details ' + shape
        g.userData.disposeOnIdle = false
        // (the paver is a generated piece: in that layout already)
        return shape === 'paver' ? g : grammarLayout(tp, g)
    })
}

export const details: GrammarStage = {
    name: 'details',
    // the plain colours of the study's palette (materials.js) where the registry has none
    materials: {
        Frame: {color: '#cca983', roughness: 0.89},
        Iron: {color: '#473e33', roughness: 0.53, metalness: 0.65},
        Rope: {color: '#bc9565', roughness: 0.89},
        Oak: {color: '#876245', roughness: 0.89},
        Lead: {color: '#5d5b56', roughness: 0.64, metalness: 0.38},
        Dark: {color: '#211e19', roughness: 0.89},
        Slate: {color: '#655f56', roughness: 0.89},
        Paver: {color: '#ead9be', roughness: 0.89},
        ReedEnds: {color: '#9d907a', roughness: 0.89},
    },
    options: ['ids', 'materials', 'paths'],
    // the path's slab: its pavers stand for it
    drops: (t, options) => roleMeshIds(options, 'Ground').includes(t.mesh_id) && pathMaterials(options).includes(t.material?.id ?? ''),
    run({tp, root, terminals, material, seed, options}) {
        const rand = pieceRandom(seed + 321)
        // (a group per shape and material: roles a registry gives one material share their mesh)
        const groups = new Map<string, {shape: Shape, mat: string, copies: [Matrix4, number][]}>()
        const V = (x = 0, y = 0, z = 0) => new tp.Vector3(x, y, z), up = V(0, 1, 0)
        const basis = new tp.Matrix4(), local = new tp.Matrix4()
        const add = (shape: Shape, mat: string, pos: number[], dim: number[], q: Quaternion = new tp.Quaternion(), tint = 1) => {
            const key = shape + ' ' + material(mat).uuid
            let g = groups.get(key)
            if (!g) groups.set(key, g = {shape, mat, copies: []})
            local.compose(V(pos[0], pos[1], pos[2]), q, V(dim[0], dim[1], dim[2]))
            g.copies.push([local.clone().premultiply(basis), tint])
        }
        const rod = (mat: string, a: number[], b: number[], r: number) => {
            const va = V(a[0], a[1], a[2]), v = V(b[0], b[1], b[2]).sub(va)
            add('rod', mat, va.clone().addScaledVector(v, 0.5).toArray(), [r, v.length(), r], new tp.Quaternion().setFromUnitVectors(up, v.clone().normalize()))
        }
        const board = (mat: string, pos: number[], dim: number[]) => add('board', mat, pos, dim)
        const rot = (x: number, y: number, z: number) => new tp.Quaternion().setFromEuler(new tp.Euler(x, y, z))
        const ring = (mat: string, p: number[], r: number) => add('ring', mat, p, [r, r, r])
        const kind = new Map<string, string>()
        for (const k of ['Thatch', 'Ridge', 'Door', 'Shutter', 'Barrel', 'Water', 'Cap', 'WinFrame', 'Ground', 'Haystack']) for (const id of roleMeshIds(options, k)) kind.set(id, k)
        const paths = pathMaterials(options)
        for (const t of terminals as Terminal[]) {
            // (an id `<mesh>/<material>` takes that mesh in that material only)
            const id = kind.get(t.mesh_id + '/' + (t.material?.id ?? '')) ?? kind.get(t.mesh_id)
            if (!id) continue
            const {translation, rotation} = scopeToTransform(t.scope)
            const [w, h, d] = t.scope.size
            basis.compose(V(...translation), new tp.Quaternion(...rotation), V(1, 1, 1))
            if (id === 'Ridge') {
                const lineX = w > d, len = Math.max(w, d), count = Math.max(1, Math.round(len / 0.82))
                if (!lineX) basis.multiply(new tp.Matrix4().makeRotationY(Math.PI / 2))
                for (let i = 0; i < count; i++) {
                    const x = (i + 0.5) * len / count - len / 2
                    for (const offset of [-0.021, 0.021]) {
                        let prev: number[] | undefined
                        for (let j = 0; j <= 10; j++) {
                            const a = j * Math.PI / 10
                            const next = [x + offset, 0.05 + 0.312 * Math.sin(a), 0.476 * Math.cos(a)]
                            if (prev) rod('Rope', prev, next, 0.021)
                            prev = next
                        }
                        for (const s of [-1, 1]) rod('Rope', [x + offset, 0.05, 0.476 * s], [x + offset, -0.21, 0.50 * s], 0.022)
                    }
                }
                for (const s of [-1, 1]) rod('Oak', [-len / 2, 0.105, s * 0.43], [len / 2, 0.105, s * 0.43], 0.029)
            } else if (id === 'Thatch') {
                // timber under the verges and the eave; the cut reed ends in tiles of a metre (or so) along them
                const span = h - 0.18, nv = Math.max(1, Math.round(span))
                for (const s of [-1, 1]) {
                    board('Frame', [s * (w / 2 - 0.062), 0, 0.082], [0.125, h, 0.228])
                    for (let i = 0; i < nv; i++) add(s < 0 ? 'vergeL' : 'vergeR', 'ReedEnds', [s * (w / 2 - 0.006), h / 2 - (i + 0.5) * span / nv, 0], [1, span / nv, 1])
                }
                board('Frame', [0, -h / 2 + 0.145, 0.014], [w - 0.12, 0.14, 0.154])
                const ne = Math.max(1, Math.round(w))
                for (let i = 0; i < ne; i++) add('eave', 'ReedEnds', [(i + 0.5) * w / ne - w / 2, -h / 2 + 0.20, 0], [w / ne, 1, 1])
            } else if (id === 'Door' || id === 'Shutter') {
                const z = d / 2 + 0.009
                for (const s of [-1, 1]) {
                    const y = h * 0.325 * s
                    board('Iron', [-w * 0.195, y, z], [w * 0.65, 0.054, 0.021])
                    rod('Iron', [-w / 2, y - 0.065, z], [-w / 2, y + 0.065, z], 0.023)
                    for (const k of [-0.41, -0.17, 0.08]) rod('Rope', [k * w, y, z], [k * w, y, z + 0.021], 0.012)
                }
                if (id === 'Door') {
                    board('Iron', [w * 0.35, 0.024, z], [0.083, 0.16, 0.022])
                    rod('Iron', [w * 0.35, 0.06, z], [w * 0.35, 0.06, z + 0.075], 0.022)
                    ring('Iron', [w * 0.35, -0.014, z + 0.065], 0.077)
                }
            } else if (id === 'WinFrame') {
                // leaded lights just in front of the glass
                for (let x = -w / 2 + 0.14; x < w / 2 - 0.075; x += 0.145) rod('Lead', [x, -h * 0.47, -d / 2 + 0.009], [x, h * 0.47, -d / 2 + 0.009], 0.006)
                for (const s of [-1, 1]) board('Frame', [s * (w / 2 + 0.026), 0, d * 0.38], [0.059, h + 0.074, 0.089])
                board('Frame', [0, h / 2 + 0.023, d * 0.4], [w + 0.17, 0.079, 0.106])
            } else if (id === 'Barrel' || id === 'Haystack') {
                for (const s of [-1, 1]) {
                    const r = id === 'Barrel' ? 0.295 : 0.91
                    add('ring', id === 'Barrel' ? 'Iron' : 'Rope', [0, s * h * 0.31, 0], [r, r, 0.19], rot(Math.PI / 2, 0, 0))
                }
            } else if (id === 'Water') {
                // the terminal is in the middle of the well; the crosspiece is at 1.92 m
                rod('Frame', [-0.74, 1.36, 0], [0.88, 1.36, 0], 0.067)
                for (let i = -4; i <= 4; i++) add('ring', 'Rope', [i * 0.037, 1.36, 0], [0.077, 0.077, 0.15], rot(0, Math.PI / 2, 0))
                rod('Iron', [0.86, 1.36, 0], [0.86, 1.13, 0], 0.026)
                rod('Oak', [0.86, 1.13, 0], [1.015, 1.13, 0], 0.044)
                rod('Rope', [0, 1.36, -0.077], [0, 0.88, -0.077], 0.016)
                add('rod', 'Frame', [0, 0.68, -0.077], [0.17, 0.30, 0.17])
                for (const y of [0.58, 0.79]) add('ring', 'Iron', [0, y, -0.077], [0.172, 0.172, 0.14], rot(Math.PI / 2, 0, 0))
                add('rod', 'Dark', [0, 0.83, -0.077], [0.143, 0.008, 0.143])
            } else if (id === 'Cap') {
                board('Dark', [0, 0.064, 0], [w * 0.72, 0.014, d * 0.72])
                for (const s of [-1, 1]) {
                    board('Slate', [s * w * 0.4, 0.12, 0], [0.17, 0.14, d * 0.95])
                    board('Slate', [0, 0.12, s * d * 0.4], [w * 0.66, 0.14, 0.17])
                }
                board('Lead', [0, -0.865, 0], [w + 0.02, 0.106, d + 0.02])
            } else if (id === 'Ground' && paths.includes(t.material?.id ?? '')) {
                const n = Math.max(1, Math.round(d / 0.34))
                for (let j = 0; j < n; j++) {
                    const count = j % 2 ? 4 : 5
                    let a = -w / 2
                    for (let i = 0; i < count; i++) {
                        const b = i === count - 1 ? w / 2 : a + (w / 2 - a) / (count - i) * (0.83 + 0.34 * rand())
                        add('paver', 'Paver', [(a + b) * 0.5, 0.016 + rand() * 0.014, (j + 0.5) * d / n - d / 2], [b - a - 0.014, 0.086, d / n - 0.013], rot(0, (rand() - 0.5) * 0.088, 0), 0.68 + rand() * 0.47)
                        a = b
                    }
                }
            }
        }
        const colour = new tp.Color()
        for (const {shape, mat, copies} of groups.values()) {
            const m: InstancedMesh = new tp.InstancedMesh(geometryOf(tp, shape), material(mat), copies.length)
            m.name = shape + ' ' + mat
            copies.forEach(([matrix, tint], i) => {
                m.setMatrixAt(i, matrix)
                if (tint !== 1) m.setColorAt(i, colour.setRGB(tint, tint, tint))
            })
            // a fibre's or a rod's shadow is too fine to see; the boards and pavers cast theirs
            m.castShadow = shape === 'board' || shape === 'paver'
            m.receiveShadow = true
            root.add(m)
        }
    },
}

/** The materials of the grounds laid as pavers */
function pathMaterials(options: Record<string, unknown>): string[] {
    return (options.paths as string[] | undefined) ?? ['Cobbles']
}

