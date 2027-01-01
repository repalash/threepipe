import {BufferAttribute, BufferGeometry, Color, DoubleSide, GLTFMeshOptDecodePlugin, type IMaterial, type InterleavedBufferAttribute, type Material, Matrix4, type Mesh, type Object3D, PhysicalMaterial, type Texture, type ThreeViewer, Vector3} from 'threepipe'
import {Row} from '../looklab/plants.js'
import {lighten} from '../board/lighten.js'
import {dressMaterial, KIND} from '../looklab/style.js'
import type {Kind} from './forest.js'
import type {Table} from './table.js'
import type {Look} from './woods.js'

// Real species as our trees: treegen's models from the catalog (MIT, SamG-Coder; each grown by its own recipe), brought into our
// look. The leaves keep their shapes and their own green, but as light and dark as ours are; and each tree is made four times:
// every leaf near by, fewer and larger ones further off, at last a crown with a few leaves on it.

export interface Species {/** its place on files.threepipe.org */ url: string, /** how high it stands (metres) */ height: number, /** its leaves: sunny; none: as its picture has them */ green?: string, /** its bark */ bark: string}

/** triangles that belong together: a leaf, a twig of leaves (cards of a picture), by the corners they share */
function cards(p: ArrayLike<number>, index: ArrayLike<number>): number[][] {
    const n = index.length / 3, up = new Int32Array(n).map((_, k) => k), at = new Map<string, number>(), root = (k: number) => { while (up[k] !== k) k = up[k] = up[up[k]]; return k }
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const v = index[t * 3 + k] * 3, key = Math.round(p[v] * 1000) + ',' + Math.round(p[v + 1] * 1000) + ',' + Math.round(p[v + 2] * 1000), o = at.get(key); if (o === undefined) at.set(key, t); else up[root(t)] = root(o) }
    const by = new Map<number, number[]>()
    for (let t = 0; t < n; t++) { const r = root(t), l = by.get(r); if (l) l.push(t); else by.set(r, [t]) }
    return [...by.values()]
}

/** how light a picture's leaves are, and their hue (linear), where it is not cut away */
export function leafTone(t: Texture | null): {light: number, colour: Color} {
    const image = t?.image as CanvasImageSource & {width: number, height: number} | undefined, out = {light: 0.12, colour: new Color(0.1, 0.16, 0.04)}
    if (!image || typeof document === 'undefined') return out
    const c = document.createElement('canvas'), g = c.getContext('2d', {willReadFrequently: true})!
    c.width = c.height = 64
    g.drawImage(image, 0, 0, 64, 64)
    const d = g.getImageData(0, 0, 64, 64).data, sum = [0, 0, 0], one = new Color()
    let n = 0
    for (let k = 0; k < d.length; k += 4) if (d[k + 3] > 140) { one.setRGB(d[k] / 255, d[k + 1] / 255, d[k + 2] / 255, 'srgb'); sum[0] += one.r; sum[1] += one.g; sum[2] += one.b; n++ }
    if (!n) return out
    out.colour.setRGB(sum[0] / n, sum[1] / n, sum[2] / n)
    out.light = out.colour.r * 0.2126 + out.colour.g * 0.7152 + out.colour.b * 0.0722
    return out
}

type Soup = Record<'p' | 'n' | 'uv' | 'c', Row>
const soup = (): Soup => ({p: new Row(), n: new Row(), uv: new Row(), c: new Row()})
/** (short numbers: some 60 shapes, each three times, would be 180 MB of long ones) */
const geometry = (s: Soup) => {
    const g = new BufferGeometry(), n = s.p.length / 3, turn = new Int8Array(n * 4), light = new Uint8Array(n * 4).fill(255), c = (v: number, most: number) => Math.round(Math.max(-1, Math.min(1, v)) * most)
    const sn = s.n.done(), sc = s.c.done()
    // (how light a leaf is goes up to 1.14: as a share of 1.25, which the material gives back)
    for (let k = 0; k < n; k++) for (let e = 0; e < 3; e++) { turn[k * 4 + e] = c(sn[k * 3 + e], 127); light[k * 4 + e] = c(sc[k * 3 + e] / LIGHT, 255) }
    g.setAttribute('position', new BufferAttribute(s.p.done(), 3))
    g.setAttribute('normal', new BufferAttribute(turn, 4, true))
    g.setAttribute('uv', new BufferAttribute(s.uv.done(), 2))
    g.setAttribute('color', new BufferAttribute(light, 4, true))
    g.userData.disposeOnIdle = false
    return g
}
const LIGHT = 1.25

/** One species as our woods draw it, from near to far */
export function lookOfSpecies(o: Object3D, s: Species): Look & {high: number, wide: number, triangles: number[]} {
    const parts: {leaf: boolean, mesh: Mesh, p: number[], n: number[], uv: number[], index: number[]}[] = [], v = new Vector3(), m4 = new Matrix4(), turn = new Matrix4(), lo = new Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate()
    o.updateMatrixWorld(true)
    const back = o.matrixWorld.clone().invert()
    o.traverse(c => {
        const m = c as Mesh
        if (!m.isMesh) return
        const {position, normal, uv} = m.geometry.attributes as Record<string, BufferAttribute | InterleavedBufferAttribute>, part = {leaf: /leaf|foliage|needle|frond/i.test((m.material as Material).name + m.name), mesh: m, p: [] as number[], n: [] as number[], uv: [] as number[], index: [] as number[]}
        m4.multiplyMatrices(back, m.matrixWorld)
        turn.extractRotation(m4)
        for (let k = 0; k < position.count; k++) {
            v.fromBufferAttribute(position, k).applyMatrix4(m4)
            lo.min(v)
            hi.max(v)
            part.p.push(v.x, v.y, v.z)
            v.fromBufferAttribute(normal, k).applyMatrix4(turn).normalize()
            part.n.push(v.x, v.y, v.z)
            part.uv.push(uv ? uv.getX(k) : 0, uv ? uv.getY(k) : 0)
        }
        const ix = m.geometry.index
        for (let k = 0, n = ix?.count ?? position.count; k < n; k++) part.index.push(ix ? ix.getX(k) : k)
        parts.push(part)
    })
    // as high as it should be, its foot on the ground, its trunk in the middle
    const size = s.height / Math.max(0.01, hi.y - lo.y), foot = lo.y
    let mx = 0, mz = 0, mn = 0
    for (const q of parts) if (!q.leaf) for (let k = 0; k < q.p.length; k += 3) if (q.p[k + 1] < foot + (hi.y - foot) * 0.08) { mx += q.p[k]; mz += q.p[k + 2]; mn++ }
    if (mn) { mx /= mn; mz /= mn }
    const levels: Look['levels'] = [[], [], [], []], triangles = [0, 0, 0, 0], seen = [0, 0, 0, 0]
    // the crown's middle: a leaf is lit as the outside of the whole, half by its own turn
    const crown = new Vector3(), at = new Vector3(), away = new Vector3()
    let leaves = 0
    const leafy = parts.reduce((n, q) => n + (q.leaf ? q.index.length / 3 : 0), 0)
    for (const q of parts) if (q.leaf) for (let k = 0; k < q.p.length; k += 3) { crown.add(at.set(q.p[k], q.p[k + 1], q.p[k + 2])); leaves++ }
    if (leaves) crown.multiplyScalar(1 / leaves)
    for (const q of parts) {
        const from = q.mesh.material as PhysicalMaterial
        const put = (out: Soup, i: number, x: number, y: number, z: number, bright: number) => {
            out.p.push((x - mx) * size, (y - foot) * size, (z - mz) * size)
            if (q.leaf) { away.set(x, y, z).sub(crown).normalize(); at.set(q.n[i * 3], q.n[i * 3 + 1], q.n[i * 3 + 2]); if (at.dot(away) < 0) at.negate(); at.multiplyScalar(0.35).add(away).add(v.set(0, 0.95, 0)).normalize() } else at.set(q.n[i * 3], q.n[i * 3 + 1], q.n[i * 3 + 2])
            out.n.push(at.x, at.y, at.z)
            out.uv.push(q.uv[i * 2], q.uv[i * 2 + 1])
            out.c.push(bright, bright, bright)
        }
        if (!q.leaf) {
            // (from far the trunk and the thick boughs: what is thin is lost in the leaves)
            lighten(from as unknown as Material, 256)
            const bark = new PhysicalMaterial({color: new Color(LIGHT, LIGHT, LIGHT), map: from.map, roughness: 1, vertexColors: true})
            bark.name = 'Bark'
            bark.userData.disposeOnIdle = false
            dressMaterial(bark as unknown as IMaterial, {kind: KIND.painted, clean: s.bark})
            const twigs = cards(q.p, q.index).map(t => { let big = 0; for (const k of t) { const [a, b, c] = [0, 1, 2].map(e => q.index[k * 3 + e] * 3); big += Math.hypot(q.p[a] - q.p[b], q.p[a + 1] - q.p[b + 1], q.p[a + 2] - q.p[b + 2]) * Math.hypot(q.p[a] - q.p[c], q.p[a + 1] - q.p[c + 1], q.p[a + 2] - q.p[c + 2]) } return {t, big} }).sort((a, b) => b.big - a.big), whole = twigs.reduce((a, b) => a + b.big, 0)
            levels.forEach((l, k) => { if (k === 3) return; const out = soup(); let have = 0; for (const {t, big} of twigs) { if (k && have > whole * [1, 0.86, 0.62][k]) break; have += big; for (const f of t) for (let e = 0; e < 3; e++) { const i = q.index[f * 3 + e]; put(out, i, q.p[i * 3], q.p[i * 3 + 1], q.p[i * 3 + 2], 1) } } triangles[k] += out.p.length / 9; l.push({geometry: geometry(out), material: bark}) })
            continue
        }
        lighten(from as unknown as Material, 256)
        const tone = leafTone(from.map), own = s.green ? new Color(s.green) : tone.colour.clone()
        // its own hue, as light as our leaves are: half way to our green, so that a wood is one wood
        const ours = new Color('#6fa347'), light = (c: Color) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
        own.multiplyScalar(light(ours) / Math.max(0.005, light(own))).lerp(ours, s.green ? 0.15 : 0.6)
        const hex = (c: Color) => '#' + c.getHexString(), leaf = new PhysicalMaterial({color: new Color(LIGHT, LIGHT, LIGHT), map: from.map, alphaTest: 0.42, side: DoubleSide, roughness: 1, vertexColors: true})
        leaf.name = 'Leaves'
        leaf.userData.disposeOnIdle = false
        leaf.userData.renderToGBuffer = false
        dressMaterial(leaf as unknown as IMaterial, {kind: KIND.leaf, ref: tone.light, greens: [hex(own.clone().multiply(new Color(0.46, 0.70, 0.85))), hex(own.clone().multiplyScalar(1.12)), hex(own.clone().multiply(new Color(0.22, 0.72, 1.2)).lerp(new Color(0.016, 0.200, 0.125), 0.6))]})
        const all = cards(q.p, q.index)
        // (so many triangles of leaves at each distance; what stays grows by as much as went. From far off only the crown's shape is seen)
        levels.forEach((l, k) => {
            const out = soup(), every = Math.max([1, 2.4, 5.5, 14][k], leafy / [Infinity, 2600, 900, 230][k]), grow = 1.12 * (1 + (Math.sqrt(every) - 1) * 0.86)
            for (const t of all) {
                // (one of so many, over all the meshes its leaves come in)
                const n = seen[k]++, mid = new Vector3()
                if (Math.floor((n + 1) / every) === Math.floor(n / every)) continue
                for (const f of t) for (let e = 0; e < 3; e++) { const i = q.index[f * 3 + e] * 3; mid.x += q.p[i]; mid.y += q.p[i + 1]; mid.z += q.p[i + 2] }
                mid.multiplyScalar(1 / (t.length * 3))
                // (dark within, light without)
                const out_ = Math.min(1, mid.distanceTo(crown) / Math.max(0.01, (hi.y - lo.y) * 0.36)), bright = 0.74 + 0.40 * out_
                for (const f of t) for (let e = 0; e < 3; e++) { const i = q.index[f * 3 + e], j = i * 3; put(out, i, mid.x + (q.p[j] - mid.x) * grow, mid.y + (q.p[j + 1] - mid.y) * grow, mid.z + (q.p[j + 2] - mid.z) * grow, bright) }
            }
            triangles[k] += out.p.length / 9
            l.push({geometry: geometry(out), material: leaf})
        })
    }
    return {levels, triangles, high: s.height, wide: Math.max(hi.x - lo.x, hi.z - lo.z) * size}
}

const made = new Map<string, Promise<ReturnType<typeof lookOfSpecies>>>()
/** loaded once, however many of it stand */
export const speciesLook = (viewer: ThreeViewer, s: Species) => { const key = [s.url, s.height, s.bark, s.green].join(); let l = made.get(key); if (!l) made.set(key, l = viewer.getOrAddPluginSync(GLTFMeshOptDecodePlugin).initialize().then(async() => viewer.import(s.url, {autoCenter: false, autoScale: false} as any)).then(o => { if (!o) throw new Error('species: no ' + s.url); return lookOfSpecies(o as unknown as Object3D, s) })); return l }

/** the species there are: their models in the catalog (treegen, MIT) */
export const SPECIES: Record<string, string> = {
    'english-oak': 'english-oak',
    'european-beech': 'european-beech',
    'silver-birch': 'silver-birch',
    'field-maple': 'field-maple',
    'small-leaved-lime': 'small-leaved-lime',
    'european-aspen': 'european-aspen',
    'crack-willow': 'crack-willow',
    'scots-pine': 'scots-pine',
    'norway-spruce': 'norway-spruce',
    'silver-fir': 'european-silver-fir',
    'european-larch': 'european-larch',
    'rowan': 'european-rowan',
    'hawthorn': 'common-hawthorn',
    'crab-apple': 'european-crab-apple',
    'juniper': 'common-juniper',
}
/** a wild tree as the table has it */
export const speciesOf = (t: Table, id: string, shape = 0): Species => ({url: new URL(`../trees/${SPECIES[t.choice(id, 'species')]}${SHAPES[shape] ?? SHAPES[0]}.glb`, import.meta.url).href, height: t.number(id, 'height') * TALL[shape], bark: t.colour(id, 'bark'), green: t.colour(id, 'leaves')})
/** its shapes (tools/trees.mjs), and how high each stands beside the height the table gives */
const SHAPES = ['-young', '', '-seed-2', '-old'], TALL = [1, 1.12, 1.12, 1.2]
/** the kinds that are out of scratch, for a wood (forest.ts) */
export const kindsOf = (t: Table, has: (id: string) => boolean): Kind[] => t.variants('wild-tree').filter(i => has(i.id)).map(i => ({id: i.id, wet: t.number(i.id, 'wet'), high: t.number(i.id, 'high'), small: t.number(i.id, 'height') < 6}))
