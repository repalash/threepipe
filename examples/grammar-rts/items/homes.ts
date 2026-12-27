import * as threepipe from 'threepipe'
import type {Object3D, PhysicalMaterial} from 'threepipe'
import type {Table} from './table.js'

// The homes of the table: its items by the names the generator knows them by (generators/src/home, from the Meadow house
// editor, https://files.threepipe.org/s/meadow-eras-01/, MIT, Palash Bansal).

/** a home worked out: its numbers, its size within its lot (W, D), what its style and years make of it */
export interface Plan {width: number, depth: number, W: number, D: number, base: number, high: number, over: number, RoofH: number, style: number, form: number}
type Numbers = Record<string, number>
interface Homes {
    resolve(params: Numbers): Plan
    preset(year: number): Numbers
    buildHome(tp: typeof threepipe, params: Numbers, show?: string, more?: {margin?: number, colours?: Record<string, string>}): Promise<Object3D>
    finish(tp: typeof threepipe, name: string, colour?: string): Promise<unknown>
    sample(tp: typeof threepipe, colour: string): Promise<Object3D>
    liveBlocks(tp: typeof threepipe): {mesh: Object3D, update(params: Numbers): number}
    RULES: Record<string, string>
}
let ready: Homes | undefined, coming: Promise<Homes> | undefined
export const homes = () => coming ??= (import(/* @vite-ignore */ new URL('../../../generators/dist/home/index.js', import.meta.url).href) as Promise<Homes>).then(h => ready = h)
/** the generator, if it is loaded (a home on show: it is) */
export const homesNow = () => ready

export const FINISHES: Record<string, string> = {'wheat-thatch': 'straw', 'fired-clay': 'terracotta', 'blue-slate': 'shale', 'oiled-cedar': 'larch', 'red-copper': 'redCopper', 'aged-verdigris': 'patina', 'brushed-zinc': 'silver', 'blackened-steel': 'graphite', 'clear-glass': 'crystal', 'sage-ceramic': 'celadon', 'pearl-titanium': 'pearl', 'dichroic-glass': 'prism', 'honey-limestone': 'limestone', 'warm-brick': 'stock', 'lime-plaster': 'chalk'}
const FITTINGS: Record<string, string> = {'joinery-wood': 'joinery', 'walnut-wood': 'lampwood', 'parquet-wood': 'parquet', 'flag-stone': 'flags', 'mosaic-tile': 'mosaic', 'linen-cloth': 'linen', 'wool-cloth': 'throw', 'velvet-cloth': 'velvet', 'cotton-cloth': 'cushion', 'white-ceramic': 'slip', 'lamp-glow': 'warm', 'pond-water': 'waterline', 'room-picture': 'room0'}
const PLAIN: Record<string, string> = {'frame-oak': 'oak', 'polished-brass': 'brass', 'wrought-iron': 'iron', 'plant-clay': 'clay', 'white-trim': 'trim', 'dressed-stone': 'sand', 'dark-glass': 'panes', 'roof-slate': 'slate', 'detail-colour': 'fern'}
const FOOTPRINTS = ['round-footprint', 'oval-footprint', 'octagonal-footprint', 'pavilion-footprint', 'soft-footprint'], ROOFS = ['hipped-roof', 'domed-roof', 'mansard-roof', 'terrace-roof', 'barrel-roof', 'wave-roof', 'spire-roof']
const THINGS: Record<string, string> = {'home-chair': 'chair', 'home-table': 'table', 'home-sofa': 'sofa', 'low-table': 'low-table', 'home-bed': 'bed', 'home-shelves': 'shelves', 'pendant-lamp': 'pendant', 'kitchen-island': 'kitchen', 'potted-plant': 'plant', 'home-window': 'window', 'home-door': 'door', 'bay-window': 'bay', 'window-box': 'window-box', 'door-lantern': 'lantern', 'garden-pond': 'pond', 'garden-fountain': 'fountain', 'garden-lamp': 'garden-lamp', 'garden-parasol': 'parasol', 'garden-grill': 'grill', 'wood-shed': 'woodshed', 'woven-fence': 'woven-fence'}
export const STYLES = ['timber', 'victorian', 'suburban', 'solar'], YEARS = [1500, 1900, 2000, 2100]

/** is it one of theirs? */
export const ofHomes = (id: string) => id in FINISHES || id in FITTINGS || id in PLAIN || id in THINGS || FOOTPRINTS.includes(id) || ROOFS.includes(id) || id.endsWith('-style')
/** the numbers of a home as the generator wants them: a choice is its place in the list */
export function homeLike(t: Table, id: string): Record<string, number> {
    const out: Record<string, number> = {}
    for (const [k, s] of Object.entries(t.get(id).settings!)) if (k === 'view') out.open = s.value === 'cutaway' ? 1 : 0; else out[k] = 'options' in s ? s.options.indexOf(s.value as string) : s.value as number
    return out
}
/** the finishes' colours as the table has them */
const colours = (t: Table) => Object.fromEntries(Object.entries(FINISHES).map(([id, k]) => [k, t.colour(id, 'colour')]))
/** (built for one picture only: it goes when that is changed) */
const once = (o: Object3D) => { const h = new threepipe.Object3D(); h.add(o); h.userData.once = h.userData.asMade = true; return h }
/** the light they were made in (editor.js of the same): most of it from round about, for materials that are not painted over by the look */
export const AS_MADE = {sun: '#ffe5be', strength: 4.19, around: 0.78}

export const homeOf = async(t: Table, id: string) => once(await (await homes()).buildHome(threepipe, homeLike(t, id), 'home', {margin: 1.2, colours: colours(t)}))
/** what the picture of one of theirs shows; a material by itself comes as that */
export async function homePiece(t: Table, id: string): Promise<{object?: Object3D, material?: PhysicalMaterial}> {
    const h = await homes(), use = {colours: colours(t)}
    if (id in FINISHES) return {material: await h.finish(threepipe, FINISHES[id], t.colour(id, 'colour')) as PhysicalMaterial}
    if (id in FITTINGS || id in PLAIN) return {object: once(await h.sample(threepipe, FITTINGS[id] ?? PLAIN[id]))}
    if (id in THINGS) { const s = t.get(id).settings ? STYLES.indexOf(t.choice(id, 'shown')) : 0; return {object: once(await h.buildHome(threepipe, {...h.preset(YEARS[s]), style: s + 1}, THINGS[id], use))} }
    // a footprint: one storey of walls on it; a roof: over the footprint it was drawn for
    const foot = FOOTPRINTS.indexOf(id) + 1, roof = ROOFS.indexOf(id) + 1
    if (foot) return {object: once(await h.buildHome(threepipe, {...h.preset(2000), form: foot, profile: 4, Floors: 1, skin: 15, garden: 0, furniture: 0}, 'walls', use))}
    if (roof) return {object: once(await h.buildHome(threepipe, {...h.preset(2000), form: roof === 1 || roof === 2 ? 1 : roof === 7 ? 3 : 4, profile: roof, Floors: 1, RoofH: [3.4, 3.4, 3.6, 2, 2.6, 2.4, 5][roof - 1], finish: [2, 6, 3, 10, 7, 11, 5][roof - 1], garden: 0}, 'roof', use))}
    const s = STYLES.indexOf(id.replace('-style', ''))
    return {object: once(await h.buildHome(threepipe, {...h.preset(YEARS[s]), style: s + 1}, 'house', use))}
}
/** why a number of a home does nothing now (null: it does) */
export function idleNow(t: Table, id: string, key: string): string | null {
    if (key !== 'Wealth' && key !== 'region') return null
    // (a style chosen by itself weighs both)
    const style = t.choice(id, 'style'), own = t.choice(id, 'form') === 'original-plan'
    if (key === 'region') return style === 'timber' && !own ? 'This style looks the same in every region on this footprint' : null
    return style === 'suburban' || !own && (style === 'timber' || style === 'solar') ? 'Wealth changes nothing on a house of this style and footprint' : null
}
/** the rules of a style, or of a home as it is now */
export function rulesOf(t: Table, id: string): string | null {
    const h = ready
    if (!h) return null
    if (id.endsWith('-style')) return h.RULES[STYLES[STYLES.indexOf(id.replace('-style', ''))]]
    const p = h.resolve(homeLike(t, id))
    return p.form ? h.RULES.footprints : h.RULES[STYLES[p.style - 1]]
}
/** what an earlier picture was built for is not needed again */
export function release(o: Object3D | undefined) {
    if (!o?.userData.once) return
    // (threepipe takes what is disposed of out of its parent: all of them first)
    const all: (threepipe.Mesh & {dispose?: () => void})[] = []
    o.traverse(c => { if ((c as threepipe.Mesh).isMesh) all.push(c as threepipe.Mesh) })
    for (const m of all) { m.geometry.dispose(); m.dispose?.(); for (const u of [m.material].flat() as PhysicalMaterial[]) if (u.userData.disposeOnIdle !== false) u.dispose() }
}

// ── the grips of a home (spatial.js of the same editor: anchor() and its scales)
type P3 = [number, number, number]
export const HOME_GRIPS = ['width', 'depth', 'Span', 'Aspect', 'WallH', 'RoofH', 'Floors', 'Eave', 'Bays', 'skin', 'finish', 'Grass', 'furniture'] as const
export type HomeGrip = typeof HOME_GRIPS[number]
/** the middle of the house in its lot, back from the middle of that */
const back = (p: Plan) => 0.15 * (p.depth - p.D) - (p.style === 1 && !p.form ? 0.03 : 0)
export function homeAnchor(k: HomeGrip, p: Plan, sx: number, sz: number): P3 {
    const x = p.width / 2, z = p.depth / 2, a = p.W / 2, b = p.D / 2, c = back(p), h = p.base + p.high, y = p.base + 0.52 * p.high
    switch (k) {
    case 'width': return [sx * x, 0.36, sz * z * 0.14]
    case 'depth': return [-sx * x * 0.12, 0.36, sz * z]
    case 'Span': return [sx * a, p.base + 0.32 * p.high, c]
    case 'Aspect': return [-sx * a * 0.36, p.base + 0.23 * p.high, c + sz * b]
    case 'WallH': return [sx * a, h, c + sz * b * 0.88]
    case 'RoofH': return [0, h + p.RoofH, c]
    case 'Floors': return [-sx * a * 0.96, h - 0.22, c + sz * b * 0.96]
    case 'Eave': return [-sx * a * 0.4, h, c + sz * (b + p.over)]
    case 'Bays': return [sx * a * 0.51, y, c + sz * b]
    case 'skin': return [-sx * a * 0.68, y, c + sz * b]
    case 'finish': return [sx * a * 0.22, h + p.RoofH * 0.58, c + sz * b * 0.54]
    case 'Grass': return [sx * (x + a) * 0.47, 0.25, sz * z * 0.82]
    case 'furniture': return [0, p.base + 0.6, c]
    }
}
/** the side a grip pulls: how wide, high and deep, and its middle */
export function homeSide(k: HomeGrip, p: Plan) {
    if (k === 'width' || k === 'depth') return {w: p.width, h: 0.92, d: p.depth, x: 0, z: 0}
    const h = p.high + p.base
    return k === 'Eave' ? {w: p.W, h: 0.38, d: p.D, x: 0, z: back(p), y: h} : {w: p.W, h, d: p.D, x: 0, z: back(p)}
}
