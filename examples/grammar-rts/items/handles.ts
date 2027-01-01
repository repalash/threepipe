import {BoxGeometry, BufferGeometry, DoubleSide, Float32BufferAttribute, type ICamera, Matrix4, Mesh, MeshBasicMaterial, Object3D, PhysicalMaterial, PlaneGeometry, type ThreeViewer, Vector3} from 'threepipe'
import type {Box3} from 'threepipe'
import * as threepipe from 'threepipe'
import {HOME_GRIPS, homeAnchor, type HomeGrip, homeLike, homeSide, homesNow} from './homes.js'
import {seenBox} from './names.js'
import type {Piece} from './plot.js'
import {pull} from './pull.js'
import {svg as drawn, SWATCHES} from './scales.js'
import type {Item, Setting, Table} from './table.js'

// Changing a thing by dragging it: round grips that sit on the thing itself, each for one of its numbers. Ported from the
// Meadow house editor (spatial.js and handles.js of files.threepipe.org/s/meadow-eras-01, MIT, Palash Bansal): blue for the
// land, green for the house's sides, orange for what goes up; the side being pulled is lit, its measure is written over it,
// and plain blocks follow the finger until it is let go. A grip keeps to the side the camera is on.

type P3 = [number, number, number]
/** what the grips go by: half sizes and heights in the thing's own metres */
interface Size {w: number, h: number, d: number, x: number, z: number, /** its middle's height (none: half of h) */ y?: number}
interface Spec {
    /** whose number: the item, and the number's name */
    of: string, key: string
    /** another number of it, by pulling up and down instead of sideways */
    second?: string
    color: string
    /** the way it is pulled in the thing's own space; none: over the screen, `dots` for a step */
    axis?: 0 | 1 | 2
    /** always on this side, whatever side the camera is on */
    side?: -1 | 1
    /** pulled up, not sideways */
    up?: boolean
    /** dots of the screen for a step of it, and of the second */
    dots?: number
    dots2?: number
    /** not there while this is so */
    off?: () => boolean
    icon: keyof typeof ICONS
    /** where it is, were its number `v` */
    at: (v: number, sx: number, sz: number) => P3
    /** the side that lights up */
    size: () => Size
    /** in the corner of the picture, not on the thing */
    corner?: boolean
}
interface Grip {spec: Spec, el: HTMLElement, pad?: SVGPolygonElement, sx: number, sz: number, x: number, y: number, point: P3, dir: [number, number], angle: number}
interface Drag {g: Grip, x: number, y: number, dir: [number, number], key?: string, from: number, second: number, value: number, next: number, scale?: (dots: number) => number}

const LAND = '#126bc0', SIDE = '#11725f', UP = '#b4501b', MANY = '#853e1c', DARK = '#143e32', SUN = '#ffdc8d'
const ICONS = {
    arrow: 'M3 12h18M8 7l-5 5 5 5M16 7l5 5-5 5', many: 'M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5', leaf: 'M12 21v-9m0 5C4 17 3 13 3 8c6 0 9 3 9 8m0-4C12 5 16 3 21 3c0 5-2 9-9 9', chip: '', bloom: 'M12 15v7M12 20c0-2 2-3.5 5-3.5M9.7 4.5a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0 -4.6 0M13.5 7.3a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0 -4.6 0M12.1 11.7a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0 -4.6 0M7.3 11.7a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0 -4.6 0M5.9 7.3a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0 -4.6 0',
    bays: 'M3 5h18v14H3zM9 5v14m6-14v14', chair: 'M6 12V5q0-2 2-2h8q2 0 2 2v7M4 20v-6q0-2 2-2h12q2 0 2 2v6M4 16h16',
    sun: 'M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2M17 12a5 5 0 1 0-10 0 5 5 0 0 0 10 0',
}
/** the height of the stone foot of a house (the building kit's) */
const FOOT = 0.55
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
/** the numbers that change its shape: blocks show them */
const SHAPES = new Set(['width', 'depth', 'floors', 'height', 'rise', 'plan', 'house', 'wide', 'deep', 'square', 'front', 'path', 'fence', 'gates', 'flag', 'green', 'beds', 'work', 'full', 'garden', 'Span', 'Aspect', 'WallH', 'Floors', 'RoofH', 'Eave', 'Bays', 'form', 'profile', 'style', 'region', 'type', 'skin', 'finish', 'built', 'year', 'Wealth', 'view'])
/** the general item it is or is a variant of */
export const sort = (i: Item) => i.set ? i.of! : i.kind === 'general' || i.id === 'sun-light' ? i.id : ''

/** the grips of one thing. `box`: as large as it is now (its own metres); `house`: where a plot's house is */
function gripsOf(t: Table, i: Item, box: () => Box3, house: () => Piece | undefined): Spec[] {
    const n = (k: string, id = i.id) => t.number(id, k), of = i.id
    /** grips by what is seen: a number that is a share of the thing's size, or its metres (`per` of them a metre) */
    const seen = (): Size => { const b = box(); return {w: b.max.x - b.min.x, h: b.max.y, d: b.max.z - b.min.z, x: (b.max.x + b.min.x) / 2, z: (b.max.z + b.min.z) / 2} }
    const share = (key: string, axis: 0 | 1 | 2, color: string, up = 0.4): Spec => { let was = n(key), s = seen(); return {of, key, axis, color, icon: 'arrow', size: seen, at: (v, sx, sz) => { if (n(key) !== was || v === was) { was = n(key); s = seen() } const f = v / was; return axis === 1 ? [s.x, s.h * f, s.z] : axis === 0 ? [s.x + sx * s.w / 2 * f, s.h * up, s.z] : [s.x, s.h * up, s.z + sz * s.d / 2 * f] }} }
    const many = (key: string): Spec => ({of, key, up: true, color: MANY, icon: 'many', size: seen, at: (_, sx) => { const s = seen(); return [s.x - sx * s.w * 0.42, s.h * 0.8, s.z] }})
    /** a building's, by itself or on a plot */
    const building = (id: string, on: () => [number, number]): Spec[] => {
        const N = (k: string) => n(k, id), top = (v = N('height'), f = N('floors')) => FOOT + v * f
        const size = (): Size => ({w: N('width'), h: top(), d: N('depth'), x: on()[0], z: on()[1]})
        const g = (key: string, color: string, axis: 0 | 1 | 2 | undefined, at: Spec['at'], more: Partial<Spec> = {}): Spec => ({of: id, key, color, axis, icon: 'arrow', size, at: (v, sx, sz) => { const [x, y, z] = at(v, sx, sz), o = on(); return [x + o[0], y, z + o[1]] }, ...more})
        const w = () => N('width') / 2, d = () => N('depth') / 2, h = () => N('height') * N('floors')
        return [
            g('width', SIDE, 0, (v, sx) => [sx * v / 2, FOOT + 0.32 * h(), 0]), g('depth', SIDE, 2, (v, sx, sz) => [-sx * w() * 0.36, FOOT + 0.23 * h(), sz * v / 2]),
            g('height', UP, 1, (v, sx, sz) => [sx * w(), top(v), sz * d() * 0.88]), g('rise', UP, 1, v => [0, top() + v, 0]),
            g('floors', MANY, undefined, (_, sx, sz) => [-sx * w() * 0.96, top() - 0.22, sz * d() * 0.96], {icon: 'many', up: true}),
            g('plan', DARK, undefined, (_, sx, sz) => [sx * w() * 0.22, top() + N('rise') * 0.58, sz * d() * 0.54], {icon: 'chip'}),
            g('condition', DARK, undefined, (_, sx, sz) => [-sx * w() * 0.68, FOOT + 0.52 * h(), sz * d()], {icon: 'chip', second: 'wealth'}),
        ]
    }
    switch (sort(i)) {
    case 'timber-building': return building(i.id, () => [0, 0])
    case 'home': {
        const h = homesNow()
        if (!h) return []
        const plan = (key?: string, v = 0) => h.resolve(key ? {...homeLike(t, of), [key]: v} : homeLike(t, of)), open = () => t.choice(of, 'view') === 'cutaway'
        const color: Partial<Record<HomeGrip, string>> = {width: LAND, depth: LAND, Span: SIDE, Aspect: SIDE, WallH: UP, RoofH: UP, Eave: UP, Floors: MANY, Bays: '#1d463a'}, axis: Partial<Record<HomeGrip, 0 | 1 | 2>> = {width: 0, Span: 0, depth: 2, Aspect: 2, Eave: 2, WallH: 1, RoofH: 1}
        const second: Partial<Record<HomeGrip, [string, number]>> = {skin: ['form', 26], finish: ['profile', 23], Grass: ['garden', 22]}, dots: Partial<Record<HomeGrip, number>> = {Floors: 32, Bays: 12, skin: 14, finish: 14, Grass: 15, furniture: 22}
        return HOME_GRIPS.map(key => ({of, key, second: second[key]?.[0], dots2: second[key]?.[1], dots: dots[key], color: color[key] ?? DARK, axis: axis[key], up: key === 'Floors', icon: key === 'Floors' ? 'many' : key === 'Bays' ? 'bays' : key === 'skin' || key === 'finish' ? 'chip' : key === 'Grass' ? 'leaf' : key === 'furniture' ? 'chair' : 'arrow',
            at: (v, sx, sz) => homeAnchor(key, plan(key, v), sx, sz), size: () => homeSide(key, plan()), off: () => open() ? ['RoofH', 'Eave', 'Floors', 'finish'].includes(key) : key === 'furniture'}))
    }
    case 'plot': {
        const size = (): Size => ({w: n('wide'), h: 0.92, d: n('deep'), x: 0, z: 0}), at = () => { const h = house(); return [h?.x ?? 0, h?.z ?? 0] as [number, number] }
        return [
            // (the fence; and before it, where there is one or could be, the front of the town's square)
            {of, key: 'wide', color: LAND, axis: 0, icon: 'arrow', size, at: (v, sx, sz) => [sx * v / 2, 0.36, sz * n('deep') * 0.07]}, {of, key: 'deep', color: LAND, axis: 2, icon: 'arrow', size, at: (v, sx, sz) => [-sx * n('wide') * 0.14, 0.36, sz < 0 ? n('square') - v / 2 : v / 2]},
            ...i.id === 'town-centre' ? [{of, key: 'square', color: LAND, axis: 2, side: -1, icon: 'arrow', size, at: (v: number, sx: number) => [sx * n('wide') * 0.3, 0.36, (n('square') - n('deep')) / 2 - v / 2]} as Spec] : [],
            {of, key: 'green', second: 'beds', color: DARK, icon: 'leaf', size, at: (_, sx, sz) => [sx * n('wide') * 0.4, 0.25, sz * n('deep') * 0.41]},
            // (what stands in it: how much, and what it is for)
            {of, key: 'full', second: 'garden', color: DARK, icon: 'bloom', size, at: (_, sx, sz) => [-sx * n('wide') * 0.4, 0.25, sz * (n('deep') * 0.41 - (sz < 0 ? n('square') : 0))]},
            ...building(t.choice(i.id, 'house'), at),
        ]
    }
    case 'bush': return [share('size', 0, SIDE), share('size', 1, UP)]
    case 'tree': return [share('height', 1, UP), share('crown', 0, SIDE, 0.74), many('crowns')]
    case 'rock-pile': return [share('spread', 0, SIDE), share('size', 1, UP), many('count')]
    case 'paving': return [share('wide', 0, LAND), share('long', 2, LAND)]
    case 'rail-fence': return [share('long', 0, LAND), share('height', 1, UP), many('rails')]
    case 'sun-light': return [{of, key: 'side', second: 'height', color: SUN, icon: 'sun', corner: true, size: seen, at: () => [0, 0, 0]}]
    case 'flag': return [share('height', 1, UP), share('wide', 0, SIDE, 0.8)]
    }
    return []
}

// ── plain blocks: what follows the finger while a house or a plot is pulled (one takes the kit too long to build)
const mats = new Map<string, PhysicalMaterial>()
const mat = (color: string) => { let m = mats.get(color); if (!m) { mats.set(color, m = new PhysicalMaterial({color, roughness: 0.95, metalness: 0})); m.side = DoubleSide } return m }
const BOX = new BoxGeometry(1, 1, 1)
const box = (o: Object3D, color: string, x: number, y: number, z: number, w: number, h: number, d: number) => { const m = new Mesh(BOX, mat(color) as any); m.position.set(x, y, z); m.scale.set(w, h, d); m.castShadow = m.receiveShadow = true; o.add(m) }
/** the great hall (hall.ts): its range, its wing before that, its tower */
function hallBlocks(t: Table, id: string): Object3D {
    const n = (k: string) => t.number(id, k), W = n('width'), D = n('depth'), f = n('floors'), H = n('height'), rise = n('rise'), top = FOOT + H * f, o = new Object3D(), slate = '#7d84a0', oak = '#ae8062', stone = '#b3aab4', lime = '#f3e6cc'
    const T = Math.min(3.7, W * 0.25), back = D * 0.62, zf = D / 2 - back, Ww = Math.min(W - T - 2.6, Math.max(4.6, W * 0.4)), wx = 0.02 * W, front = -D / 2 + 1.25, pitch = rise / (back / 2), up = Ww / 2 * pitch, tx = wx - Ww / 2 - T / 2 + 0.12, tz = zf - T * 0.2, zr = D / 2 - back / 2
    const solid = (color: string, p: number[]) => { const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.computeVertexNormals(); const m = new Mesh(g, mat(color) as any); m.castShadow = m.receiveShadow = true; m.userData.own = true; o.add(m) }
    for (const [x, z, w, d] of [[0, zr, W, back], [wx, (front + zf) / 2, Ww, zf - front]]) { box(o, stone, x, (FOOT + H) / 2, z, w, FOOT + H, d); if (f > 1) { box(o, lime, x, (FOOT + H + top) / 2, z, w - 0.02, top - FOOT - H, d); for (let k = 1; k <= f; k++) box(o, oak, x, FOOT + H * k, z, w + 0.12, 0.22, d + 0.12) } }
    for (const s of [-1, 1]) {
        const e = 0.55, x = W / 2 + 0.4, z = zr + s * (back / 2 + e), low = top - e * pitch
        solid(slate, [-x, low, z, x, low, z, x, top + rise, zr, -x, low, z, x, top + rise, zr, -x, top + rise, zr])
        solid(lime, [s * W / 2, top, zr - back / 2, s * W / 2, top, zr + back / 2, s * W / 2, top + rise, zr])
        const q = wx + s * (Ww / 2 + e), a = front - 0.8
        solid(slate, [q, low, a, q, low, zr, wx, top + up, zr, q, low, a, wx, top + up, zr, wx, top + up, a])
    }
    solid(lime, [wx - Ww / 2, top, front, wx + Ww / 2, top, front, wx, top + up, front])
    box(o, '#f27f66', wx, FOOT + 1.3, front, 2.1, 2.6, 0.2)
    if (f > 1) box(o, '#55688c', wx, FOOT + H * 1.53, front - 0.2, Ww * 0.54, H * 0.5, 0.4)
    const shaft = Math.max(top + 1.1, top + up * 0.42), y = shaft + 4.46
    box(o, stone, tx, shaft / 2, tz, T, shaft, T)
    box(o, lime, tx, shaft + 1.1, tz, T + 0.4, 2.2, T + 0.4)
    box(o, oak, tx, shaft + 3.3, tz, T * 0.9, 2.2, T * 0.9)
    const e = T / 2 + 0.6, tip = y + T * 1.75
    for (const [a, b, c, d] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) solid(slate, [tx + a * e, y, tz + b * e, tx + c * e, y, tz + d * e, tx, tip, tz])
    return o
}
function houseBlocks(t: Table, id: string): Object3D {
    if (t.choice(id, 'plan') === 'hall') return hallBlocks(t, id)
    const n = (k: string) => t.number(id, k), w = n('width'), d = n('depth'), f = n('floors'), h = n('height') * f, r = n('rise'), top = FOOT + h, o = new Object3D(), roof = '#e9c878', oak = '#ae8062', over = 0.45
    box(o, '#b3aab4', 0, FOOT / 2, 0, w + 0.3, FOOT, d + 0.3)
    box(o, '#f3e6cc', 0, FOOT + h / 2, 0, w, h, d)
    // the ends under the roof, and its two sides
    const solid = (color: string, p: number[]) => { const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.computeVertexNormals(); const m = new Mesh(g, mat(color) as any); m.castShadow = m.receiveShadow = true; m.userData.own = true; o.add(m) }
    for (const s of [-1, 1]) {
        solid('#f3e6cc', [s * w / 2, top, -d / 2, s * w / 2, top, d / 2, s * w / 2, top + r, 0])
        const x = w / 2 + over, z = s * (d / 2 + over), low = top - over * r / (d / 2), y = top + r
        solid(roof, [-x, low, z, x, low, z, x, y, 0, -x, low, z, x, y, 0, -x, y, 0])
        const bays = Math.max(2, Math.round(w / 1.7))
        for (let k = 0; k <= bays; k++) box(o, oak, -w / 2 + w * k / bays, FOOT + h / 2, s * d / 2, 0.18, h, 0.1)
        for (let k = 0; k <= f; k++) box(o, oak, 0, FOOT + h * k / f, s * d / 2, w, 0.18, 0.1)
        for (let k = 0; k < bays; k++) for (let j = 0; j < f; j++) if (k !== Math.floor(bays / 2) || j || s > 0) box(o, '#55688c', -w / 2 + w * (k + 0.5) / bays, FOOT + h * (j + 0.55) / f, s * d / 2, 0.7, 0.85, 0.08)
    }
    box(o, roof, 0, top + r, 0, w + over * 2, 0.16, 0.3)
    box(o, '#f27f66', -w / 2 + w * (Math.floor(Math.max(2, Math.round(w / 1.7)) / 2) + 0.5) / Math.max(2, Math.round(w / 1.7)), FOOT + 1, -d / 2, 1, 2, 0.14)
    box(o, '#b4614a', w * 0.3, top + r * 0.75 + 0.4, 0.4, 0.8, r * 0.5 + 1.4, 0.8)
    return o
}
function plotBlocks(t: Table, id: string, pieces: Piece[]): Object3D {
    const o = new Object3D(), flat: Record<string, [string, number]> = {'Path': ['#d9cdb8', 0.06], 'Square': ['#c9c2c9', 0.1], 'Corn': ['#e2b34a', 0.9], 'Kitchen bed': ['#7b5a44', 0.2], 'Haystack': ['#ecc65c', 1.9], 'Barn': ['#e9d9b6', 4], 'Bed': ['#7b5a44', 0.2], 'Bush': ['#5fae5b', 0.9], 'Wood pile': ['#c39462', 0.8], 'Barrels': ['#a9774f', 0.8], 'Bench': ['#4a78c8', 0.5], 'Flag': ['#4a78c8', 3.6]}
    box(o, '#a9cf86', 0, 0.01, 0, t.number(id, 'wide'), 0.02, t.number(id, 'deep'))
    for (const p of pieces) {
        if (p.name === 'House') { const h = houseBlocks(t, t.choice(id, 'house')); h.position.set(p.x, 0, p.z); o.add(h) } else if (p.name === 'Fence') {
            const long = p.deep > p.wide, l = Math.max(p.wide, p.deep), k = Math.max(1, Math.round(l / 1.9))
            for (const y of [0.42, 0.86]) box(o, '#b98254', p.x, y, p.z, long ? 0.07 : l, 0.1, long ? l : 0.07)
            for (let j = 0; j <= k; j++) box(o, '#9b6a43', p.x + (long ? 0 : l * (j / k - 0.5)), 0.54, p.z + (long ? l * (j / k - 0.5) : 0), 0.13, 1.08, 0.13)
        } else if (p.name === 'Tree' || p.name === 'Apple tree') { box(o, '#8d6a4d', p.x, 0.8, p.z, 0.3, 1.6, 0.3); box(o, '#5fae5b', p.x, 2.5, p.z, 1.9, 1.9, 1.9) } else {
            const [color, tall] = flat[p.name] ?? ['#cccccc', 0.5], small = ['Path', 'Square', 'Bed', 'Kitchen bed', 'Corn', 'Barn'].includes(p.name) ? 1 : p.name === 'Flag' ? 0 : 0.5
            box(o, color, p.x, tall / 2, p.z, small ? Math.min(p.wide * (small === 1 ? 1 : 0.7), small === 1 ? 99 : 1.6) : 0.12, tall, small ? Math.min(p.deep * (small === 1 ? 1 : 0.7), small === 1 ? 99 : 1.6) : 0.12)
        }
    }
    return o
}

/** what the page gives: `put` sets a number (kept, and its slider moved), `done` when it is let go (`changed`: build it again) */
export interface Hands {put(of: string, key: string, v: number | string): void, pieces(id: string): Piece[], /** what stands there while it is pulled (none: plain blocks) */ stand?(): Object3D | null, /** a pull, or a key, begins: what undo goes back to */ begin(): void, done(changed: boolean): void, live(): void, frame(): {left: number, right: number, top: number, bottom: number, /** buttons that lie over the picture there: grips keep clear of them */ over?: {left: number, right: number, top: number, bottom: number}}}
export class Handles {
    /** in the picture: the side that is lit, and the blocks */
    readonly root = new Object3D()
    private _layer = document.createElement('div')
    private _pads: SVGSVGElement
    private _tip: HTMLElement
    private _plane: Mesh
    private _grips: Grip[] = []
    private _of = ''
    private _item: Item | null = null
    private _target: Object3D | null = null
    private _box?: Box3
    private _blocks: Object3D | null = null
    private _drag: Drag | null = null
    private _hover: Grip | null = null
    private _last = ''
    private _to = new Matrix4()

    constructor(private _viewer: ThreeViewer, private _camera: ICamera, private _canvas: HTMLElement, private _table: Table, private _hands: Hands, stage: HTMLElement) {
        this.root.name = 'Handles'
        this.root.matrixAutoUpdate = false
        this._layer.id = 'grips'
        this._layer.hidden = true
        this._layer.innerHTML = '<svg class="pads" width="100%" height="100%"></svg><div class="measure" hidden></div>'
        this._pads = this._layer.firstElementChild as SVGSVGElement
        this._tip = this._layer.lastElementChild as HTMLElement
        stage.append(this._layer)
        this._plane = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({transparent: true, opacity: 0.2, side: DoubleSide, depthTest: false, depthWrite: false, toneMapped: false}) as any)
        this._plane.renderOrder = 990
        this._plane.visible = this._plane.frustumCulled = false
        this.root.add(this._plane)
        _viewer.scene.addObject(this.root as any, {addToRoot: true})
        _viewer.addEventListener('preFrame', () => this._project())
        addEventListener('resize', () => requestAnimationFrame(() => this._project(true)))
    }

    /** the numbers it works on from now on: another table (a home that stands on the land has its own) */
    use(t: Table) { this._table = t; this._of = '' }
    /** blocks stand there now */
    get shown() { return !!this._blocks }
    /** blocks stand in for the thing: it need not be built while it is pulled */
    get plain() { return !!this._drag && this._heavy }
    private get _heavy() { const s = this._item ? sort(this._item) : ''; return s === 'timber-building' || s === 'plot' || s === 'home' }
    static has(i: Item) { return ['timber-building', 'plot', 'bush', 'tree', 'rock-pile', 'paving', 'rail-fence', 'flag', 'sun-light', 'home'].includes(sort(i)) }

    /** On this thing, as it stands (null: none). Called again whenever it was built anew. `grips`: with them, or only its blocks */
    show(item: Item | null, target?: Object3D | null, grips = true) {
        const on = !!item && !!target && Handles.has(item)
        if (this._drag && (!on || item.id !== this._item?.id)) this._end(false)
        this._clear()
        this._layer.hidden = !on || !grips
        this.root.visible = on
        this._item = on ? item : null
        this._target = on ? target! : null
        if (!on) { this._of = ''; this._light(null); this._viewer.setDirty(); return }
        target!.updateWorldMatrix(true, true)
        this.root.matrix.copy(target!.matrixWorld)
        this.root.matrixWorldNeedsUpdate = true
        this._box = seenBox(target!).clone().applyMatrix4(this._to.copy(target!.matrixWorld).invert())
        const of = item!.id + (item!.settings?.house ? this._table.choice(item!.id, 'house') : '')
        if (of !== this._of) { this._of = of; this._make() }
        this._say()
        this._project(true)
        this._viewer.setDirty()
    }

    private _set(of: string, key: string) { return this._table.get(of).settings![key] as Setting & {min: number, max: number, step: number, options?: string[], unit?: string} }
    /** a number of it, or which of its choices */
    private _value(of: string, key: string) { const s = this._set(of, key); return s.options ? s.options.indexOf(s.value as string) : s.value as number }
    private _snap(of: string, key: string, v: number) { const s = this._set(of, key); return s.options ? clamp(Math.round(v), 0, s.options.length - 1) : +clamp(s.min + Math.round((v - s.min) / s.step) * s.step, s.min, s.max).toFixed(4) }
    private _put(of: string, key: string, v: number) { const s = this._set(of, key); this._hands.put(of, key, s.options ? s.options[v] : v) }

    private _make() {
        for (const g of this._grips) { g.el.remove(); g.pad?.remove() }
        this._hover = null
        const t = this._table, i = this._item!
        this._grips = gripsOf(t, i, () => this._box!, () => this._hands.pieces(i.id).find(p => p.name === 'House')).map(spec => {
            const el = document.createElement('div'), s = this._set(spec.of, spec.key), g: Grip = {spec, el, sx: 1, sz: 1, x: 0, y: 0, point: [0, 0, 0], dir: [1, 0], angle: 0}
            el.className = 'grip' + (spec.icon === 'chip' ? ' surface' : spec.icon === 'many' || spec.icon === 'bays' ? ' many' : spec.color === LAND ? ' land' : spec.icon === 'sun' ? ' sun' : '')
            el.dataset.grip = `${spec.of}.${spec.key}`
            el.style.setProperty('--ink3', spec.color)
            el.tabIndex = 0
            el.setAttribute('role', 'slider')
            el.setAttribute('aria-label', (spec.of === i.id ? '' : t.get(spec.of).name + ': ') + s.label + (spec.second ? ' and ' + this._set(spec.of, spec.second).label : ''))
            el.setAttribute('aria-valuemin', String(s.options ? 0 : s.min))
            el.setAttribute('aria-valuemax', String(s.options ? s.options.length - 1 : s.max))
            el.innerHTML = spec.icon === 'chip' ? '<i></i>' : drawn(ICONS[spec.icon]) + (spec.icon === 'many' || spec.icon === 'bays' ? '<b></b>' : '')
            if (spec.axis !== undefined) {
                g.pad = document.createElementNS('http://www.w3.org/2000/svg', 'polygon')
                g.pad.setAttribute('fill', spec.color)
                this._pads.append(g.pad)
                this._bind(g.pad as any, g)
            }
            this._bind(el, g)
            el.onfocus = () => { if (el.matches(':focus-visible')) { this._hover = g; this._feedback() } }
            el.onblur = () => { if (this._hover === g) { this._hover = null; this._feedback() } }
            el.onkeydown = e => {
                const up = e.key === 'ArrowUp' || e.key === 'ArrowDown', key = up && spec.second ? spec.second : spec.key, k = this._set(spec.of, key), v = this._value(spec.of, key), by = (k.options ? 1 : k.step) * (e.shiftKey ? 10 : 1)
                const to = ({Home: k.options ? 0 : k.min, End: k.options ? k.options.length - 1 : k.max, ArrowLeft: v - by, ArrowDown: v - by, ArrowRight: v + by, ArrowUp: v + by} as Record<string, number>)[e.key]
                if (to === undefined || this._drag) return
                e.preventDefault()
                const next = this._snap(spec.of, key, to)
                if (next === v) return
                this._hands.begin()
                this._put(spec.of, key, next)
                this._say()
                this._project(true)
                this._hands.done(true)
            }
            this._layer.insertBefore(el, this._tip)
            return g
        })
    }

    private _screen(p: P3): P3 { const q = new Vector3(...p).applyMatrix4(this.root.matrix).project(this._camera as any); return [(1 + q.x) * this._canvas.clientWidth / 2, (1 - q.y) * this._canvas.clientHeight / 2, q.z] }
    private _at(g: Grip, v = this._value(g.spec.of, g.spec.key)) { return g.spec.at(v, g.sx, g.sz) }

    /** each to its place on the screen; those too close to another move aside, what they pull does not */
    private _project(force = false) {
        if (this._layer.hidden || !this._item) return
        const w = this._canvas.clientWidth, h = this._canvas.clientHeight, key = [...this._camera.matrixWorld.elements, ...this._camera.projectionMatrix.elements, w, h].join()
        if (!force && key === this._last) return
        this._last = key
        const eye = this._camera.position.clone().applyMatrix4(this._to.copy(this.root.matrix).invert()), {left, right, top, bottom, over} = this._hands.frame(), small = right - left < 470 || bottom - top < 360, gap = small ? 34 : 41, used: Grip[] = [], under = (x: number, y: number) => !!over && x > over.left - gap / 2 && x < over.right + gap / 2 && y > over.top - gap / 2 && y < over.bottom + gap / 2
        for (const g of this._grips) {
            // (no room for them all on a small picture: what is no measure stays a scale only)
            const off = this._drag?.g !== g && (small && g.spec.icon === 'chip' || !!g.spec.off?.())
            g.el.hidden = off
            if (off) { if (g.pad) g.pad.style.display = 'none'; continue }
            if (this._drag?.g !== g) { g.sx = eye.x < 0 ? -1 : 1; g.sz = g.spec.side ?? (eye.z < 0 ? -1 : 1) }
            const point = g.point = g.spec.corner ? [right - gap, top + gap * 1.1, 0] as P3 : this._screen(this._at(g)), a = clamp(point[0], left + gap * 0.6, right - gap * 0.6), b = clamp(point[1], top + gap * 0.6, bottom - gap * 0.6)
            let x = a, y = b
            for (let n = 0; n < 112 && (this._drag?.g !== g && under(x, y) || used.some(u => Math.hypot(x - u.x, y - u.y) < gap)); n++) {
                const r = gap * (1 + Math.floor(n / 16)) * 0.69, t = n * 2.4
                x = clamp(a + r * Math.cos(t), left + gap * 0.6, right - gap * 0.6)
                y = clamp(b + r * Math.sin(t), top + gap * 0.6, bottom - gap * 0.6)
            }
            g.x = x
            g.y = y
            used.push(g)
            g.el.style.left = x + 'px'
            g.el.style.top = y + 'px'
            const axis = g.spec.axis
            if (axis === undefined) continue
            const q = this._at(g)
            q[axis] += axis === 0 ? g.sx : axis === 2 ? g.sz : 1
            const to = this._screen(q), dx = to[0] - point[0], dy = to[1] - point[1], far = Math.hypot(dx, dy)
            g.dir = far > 2 ? [dx / far, dy / far] : axis === 1 ? [0, -1] : [1, 0]
            g.el.style.setProperty('--angle', Math.atan2(g.dir[1], g.dir[0]) + 'rad')
            this._patch(g, g === (this._drag?.g ?? this._hover))
        }
        this._feedback()
    }

    /** the side a grip pulls: its middle and its two lengths */
    private _face(g: Grip) {
        const s = g.spec.size(), axis = g.spec.axis!, m: P3 = [s.x, s.y ?? s.h / 2, s.z]
        m[axis] = this._at(g)[axis]
        return {axis, m, a: axis === 0 ? s.d : s.w, b: axis === 1 ? s.d : s.h}
    }
    /** a patch of it that can be pulled as well (all of it while it is lit) */
    private _patch(g: Grip, full: boolean) {
        const {axis, m, a, b} = this._face(g), mid = full ? m : this._at(g)
        g.pad!.setAttribute('points', [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
            const q: P3 = [...mid]
            q[axis === 0 ? 2 : 0] += i * (full ? a / 2 : Math.min(1.48, a * 0.21))
            q[axis === 1 ? 2 : 1] += j * (full ? b / 2 : Math.min(0.58, b * 0.38))
            return this._screen(q).slice(0, 2).join()
        }).join(' '))
        g.pad!.classList.toggle('full', full)
        g.pad!.style.display = full || Math.hypot(g.x - g.point[0], g.y - g.point[1]) < 19 ? '' : 'none'
    }
    private _light(g: Grip | null) {
        for (const o of this._grips) if (o.pad && o !== g && o.pad.classList.contains('full')) this._patch(o, false)
        this._layer.classList.toggle('lit', !!g?.pad)
        const was = this._plane.visible
        this._plane.visible = !!g?.pad
        if (!g?.pad) { if (was) this._viewer.setDirty(); return }
        this._patch(g, true)
        const {axis, m, a, b} = this._face(g)
        this._plane.position.set(...m)
        this._plane.rotation.set(axis === 1 ? -Math.PI / 2 : 0, axis === 0 ? Math.PI / 2 : 0, 0)
        this._plane.scale.set(a, b, 1)
        ;(this._plane.material as any).color.set(g.spec.color)
        this._viewer.setDirty()
    }
    private _text(of: string, key: string) {
        const s = this._set(of, key), v = s.value, whose = of === this._item!.id ? '' : this._table.get(of).name + ' · '
        return `${whose}${s.label.split(':')[0]}  ${typeof v === 'number' ? s.max === 1 && s.min === 0 ? Math.round(v * 100) + '%' : `${+v.toFixed(2)}${s.unit ? (s.unit === '°' ? '' : ' ') + s.unit : ''}` : String(v).replace(/-/g, ' ')}`
    }
    private _feedback() {
        const g = this._drag?.g ?? this._hover
        this._tip.hidden = !g
        this._light(g)
        if (!g) return
        const {of, key, second} = g.spec
        this._tip.textContent = second && !this._drag?.key ? `↔ ${this._text(of, key)}   ↕ ${this._text(of, second)}` : this._text(of, this._drag?.key ?? key)
        const half = this._tip.offsetWidth / 2 + 6, free = this._hands.frame()
        this._tip.style.left = clamp(g.x, free.left + half, free.right - half) + 'px'
        this._tip.style.top = (g.y < free.top + 61 ? g.y + 30 : g.y - 62) + 'px'
    }
    /** their numbers and colours */
    private _say() {
        for (const {spec: {of, key, icon}, el} of this._grips) {
            el.setAttribute('aria-valuenow', String(this._value(of, key)))
            el.setAttribute('aria-valuetext', this._text(of, key))
            if (icon === 'many' || icon === 'bays') el.querySelector('b')!.textContent = String(this._value(of, key) || 'A')
            if (icon === 'chip') el.style.setProperty('--chip', key === 'skin' || key === 'finish' ? SWATCHES[this._table.choice(of, key)] : key === 'plan' ? this._table.choice(of, 'plan') === 'hall' ? '#7d84a0' : '#e9c878' : ['#f3e6cc', '#d8c6a4', '#b29a7c', '#8a7a6c'][this._value(of, key)] ?? '#f3e6cc')
        }
    }

    /** how far it is pulled, in dots, to its number: by where the grip would be on the screen with it */
    private _scale(g: Grip): (dots: number) => number {
        const {of, key} = g.spec, {min, max, step} = this._set(of, key), from = this._value(of, key), [dx, dy] = g.dir, {sx, sz} = g
        g.spec.at(from, sx, sz)
        // (as it is now: the number changes while it is pulled)
        const base = this._screen(g.spec.at(from, sx, sz)), points = Array.from({length: 65}, (_, k) => { const v = min + (max - min) * k / 64, q = this._screen(g.spec.at(v, sx, sz)); return [v, (q[0] - base[0]) * dx + (q[1] - base[1]) * dy] })
        const ok = points.filter((p, k) => !k || p[1] > points[k - 1][1])
        return dots => {
            if (!dots) return from
            let k = ok.findIndex(p => p[1] >= dots)
            if (k < 0) return max
            if (!k) return min
            const [a, b] = [ok[k - 1], ok[k]], v = a[0] + (b[0] - a[0]) * (dots - a[1]) / (b[1] - a[1])
            k = Math.round((v - min) / step)
            return this._snap(of, key, min + k * step)
        }
    }
    private _bind(node: HTMLElement, g: Grip) {
        node.onpointerenter = e => { if (!this._drag && e.pointerType !== 'touch') { this._hover = g; this._feedback() } }
        node.onpointerleave = e => { if (e.relatedTarget === g.el || e.relatedTarget === g.pad) return; if (!this._drag && this._hover === g) { this._hover = null; this._feedback() } }
        node.onpointerdown = e => {
            if (this._drag || e.button !== 0 || !e.isPrimary) return
            e.preventDefault()
            e.stopPropagation()
            const {of, key, second, axis} = g.spec, from = this._value(of, key), d: Drag = this._drag = {g, x: e.clientX, y: e.clientY, dir: g.dir, from, second: second ? this._value(of, second) : 0, value: from, next: from, scale: axis === undefined ? undefined : this._scale(g)}
            this._hands.begin()
            pull(node, e, {move: v => this._move(v, d), paint: () => this._paint(d), end: back => this._end(back)})
            g.el.classList.add('pull')
            this._layer.classList.add('pulling')
            this._feedback()
        }
    }
    private _move(e: PointerEvent, d: Drag) {
        const dx = e.clientX - d.x, dy = d.y - e.clientY, {of, key, second, up} = d.g.spec
        if (!d.key) {
            if (Math.hypot(dx, dy) < 3) return
            d.key = second && Math.abs(dy) > Math.abs(dx) ? second : key
            d.value = d.next = d.key === key ? d.from : d.second
        }
        const gain = e.shiftKey ? 0.16 : 1, s = this._set(of, d.key)
        if (d.scale) d.next = d.scale((dx * d.dir[0] - dy * d.dir[1]) * gain)
        else { const own = d.key === key ? d.g.spec.dots : d.g.spec.dots2, steps = own ? (s.options ? 1 : s.step) / own : s.options ? 1 / 44 : up ? 1 / 30 : (s.max - s.min) / 170; d.next = this._snap(of, d.key, (d.key === key ? d.from : d.second) + (up || d.key === second ? dy : dx) * gain * steps) }
    }
    private _paint(d: Drag) {
        if (!d.key || d.value === d.next) return
        d.value = d.next
        this._put(d.g.spec.of, d.key, d.value)
        this._say()
        if (this._heavy) this._plainly(); else this._hands.live()
        this._project(true)
    }
    private _end(back: boolean) {
        const d = this._drag
        if (!d) return
        const from = d.key === d.g.spec.second ? d.second : d.from
        if (back) d.next = from
        this._paint(d)
        this._drag = null
        this._hover = null
        d.g.el.classList.remove('pull')
        this._layer.classList.remove('pulling')
        const changed = !!d.key && d.value !== from
        // (the blocks stay until the thing is built: show() takes them away)
        if (!changed) this._clear()
        this._feedback()
        this._hands.done(changed)
    }

    private _plainly() {
        const i = this._item!, t = this._table, stands = sort(i) === 'home' ? null : this._hands.stand?.() ?? null
        // (the real one is there already, and changes by itself. Taken out of the picture and put back, all of it went to the graphics card anew)
        if (stands && stands === this._blocks) { this._viewer.renderManager.resetShadows(); this._viewer.setDirty(); return }
        this._empty()
        if (sort(i) === 'home') {
            const live = this._live ??= homesNow()?.liveBlocks(threepipe)
            if (!live) return
            live.update(homeLike(t, i.id))
            this._blocks = live.mesh
        } else this._blocks = stands
        this._blocks ??= sort(i) === 'plot' ? plotBlocks(t, i.id, this._hands.pieces(i.id)) : houseBlocks(t, i.id)
        this.root.add(this._blocks)
        if (this._target) this._target.visible = false
        this._viewer.renderManager.resetShadows()
        this._viewer.setDirty()
    }
    private _empty() {
        this._blocks?.traverse(o => { if (o.userData.own) (o as Mesh).geometry.dispose() })
        this._blocks?.removeFromParent()
        this._blocks = null
    }
    /** A scale of it is pulled: blocks now, if its shape changes with that number. False: nothing to see of it in them */
    follow(key: string): boolean { if (!this._item || !this._heavy || !SHAPES.has(key)) return false; this._plainly(); this._say(); this._project(true); return true }
    private _live?: ReturnType<NonNullable<ReturnType<typeof homesNow>>['liveBlocks']>
    private _clear() {
        if (!this._blocks) return
        this._empty()
        if (this._target) this._target.visible = true
        this._viewer.renderManager.resetShadows()
        this._viewer.setDirty()
    }
}
