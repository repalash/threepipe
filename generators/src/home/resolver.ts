// Relative weights are art direction, not census data. A fixed seed makes a
// consistent choice as the date moves through an overlap between two families.
export const styles = ['Automatic', 'Timber cottage', 'Victorian villa', 'Suburban house', 'Solar house']
export const regions = ['England', 'Scotland', 'Wales']
export const types = ['Detached home', 'Compact lodge', 'Country house']
const number = (value:number, min:number, max:number, step = 1)=>({type:'number' as const, default:value, min, max, step})
export const specs = {
    built:number(1900, 1100, 2500), year:number(1900, 1100, 2500), style:number(0, 0, 4),
    region:number(0, 0, 2), type:number(0, 0, 2), Seed:number(7, 0, 999999),
    width:number(14, 5.5, 84, .25), depth:number(13, 5, 72, .25), Floors:number(2, 1, 5),
    WallH:number(2.95, 1.8, 5.5, .05), RoofH:number(3, .55, 13, .05),
    Wealth:number(.7, 0, 1, .01), Maintenance:number(.85, 0, 1, .01),
    Grass:number(1.3, 0, 15, .05), Wear:number(.05, 0, 1, .01),
    open:number(0, 0, 1), garden:number(1, 0, 1), furniture:number(1, 0, 1),
    form:number(0, 0, 5), profile:number(0, 0, 7), skin:number(0, 0, 15), finish:number(0, 0, 15),
    Span:number(1, .56, 1.62, .01), Aspect:number(1, .54, 1.72, .01), Eave:number(.45, .05, 1.6, .05), Bays:number(0, 0, 36),
}
export type Params = Record<keyof typeof specs, number>
export const defaults = Object.fromEntries(Object.entries(specs).map(([k, s])=>[k, s.default])) as Params
export function normalize(input:Partial<Params>):Params{
    const p = {...defaults}
    for (const [k, s] of Object.entries(specs) as [keyof Params, ReturnType<typeof number>][]){
        const n = Number(input[k])
        if (Number.isFinite(n))p[k] = +Math.min(s.max, Math.max(s.min, s.min + Math.round((n - s.min) / s.step) * s.step)).toFixed(3)
    }
    p.year = Math.max(p.built, p.year)
    return p
}
const clamp = (v:number)=>Math.max(0, Math.min(1, v))
export function resolve(input:Partial<Params>){
    const p = normalize(input)
    if (p.open)p.Floors = 1
    const {built, year, region, type, Wealth:w, Maintenance:m, Seed:seed} = p
    const shift = [0, 9, 6][region] + [0, 10, -8][type] + (.5 - w) * 14
    const t = built - shift
    const a = clamp((t - 1790) / 90), b = clamp((t - 1925) / 55), c = clamp((t - 2025) / 60)
    const weights = [1 - a, a - b, b - c, c]
    let u = (Math.imul(seed ^ 0x51a3, 0x9e3779b1) >>> 0) / 4294967296
    const style = p.style || 1 + weights.findIndex(x=>(u -= x) < 0)
    const age = year - built
    const wear = clamp(p.Wear + (1 - m) * (.32 + .68 * clamp(age / 115)) + .09 * clamp(age / 300))
    const changes:string[] = []
    const since = (date:number, minAge = 12)=>year >= date && built < date && age >= minAge
    if (since(1820, 30))changes.push('Brick addition', 'Sash inserts')
    if (since(1920))changes.push('Electric service')
    if (since(1960))changes.push('Modern plumbing', 'Paved access')
    if (since(2040))changes.push('Solar retrofit', 'Secondary glazing', 'Rainwater storage')
    const scale = [1, .79, 1.17][type]
    const form = p.form || (p.profile ? 4 : 0)
    // Grow more slowly on estate-sized plots to preserve garden space.
    const span = (target:number, size:number)=>size <= target ? size : target + (size - target) * .24
    let W = Math.min(p.width - 1.05, Math.max(4.25, span(form ? 26 : 19, p.width * (style === 1 ? .60 : .655) * scale * p.Span)))
    let D = Math.min(p.depth - 1.78, Math.max(3.18, span(form ? 22 : 12, p.depth * .54 * scale * p.Aspect)))
    if (form === 1)W = D = Math.min(p.depth - 1.78, p.width - 1.05, (W + D) * .5)
    const over = Math.min((p.width - W) * .44, (p.depth - D) * .3, p.Eave)
    return {...p, style, age, wear, changes, weights, W, D, form, over, high:p.WallH * p.Floors, base:style === 1 && !form ? .55 : .29}
}
export function preset(year:number):Params{
    return {...defaults, built:year, year, ...({
        1500:{Floors:1, WallH:2.6, RoofH:3.3, depth:12, Grass:1.8},
        1900:{}, 2000:{WallH:2.65, RoofH:2.8, Grass:.55, depth:15},
        2100:{WallH:3, RoofH:1.6, Grass:2.2, width:15, depth:14},
    } as Record<number, Partial<Params>>)[year] || {}}
}

export const forms = ['Original plan', 'Round', 'Oval', 'Octagonal', 'Garden pavilion', 'Soft rectangle']
export const profiles = ['Original roof', 'Hip or cone', 'Domed skylight', 'Mansard', 'Planted terrace', 'Barrel vault', 'Wave canopy', 'Spire']
export const materials = ['Era palette', 'Wheat thatch', 'Fired clay', 'Blue slate', 'Oiled cedar', 'Copper', 'Verdigris', 'Brushed zinc', 'Blackened steel', 'Clear glass', 'Sage ceramic', 'Pearl titanium', 'Dichroic glass', 'Honey limestone', 'Warm brick', 'Lime plaster']
export const surfaceKeys = ['', 'straw', 'terracotta', 'shale', 'larch', 'redCopper', 'patina', 'silver', 'graphite', 'crystal', 'celadon', 'pearl', 'prism', 'limestone', 'stock', 'chalk']
const group = (name:string, form:number, profile:number, skin:number, finish:number, width:number, depth:number, Floors:number, RoofH:number, extra:Partial<Params> = {})=>({name, params:{form, profile, skin, finish, width, depth, Floors, RoofH, ...extra}})
export const collection:Record<number, {name:string, params:Partial<Params>}[]> = {
    1500:[group('Reed roundhouse', 1, 1, 15, 1, 14, 14, 1, 4.1), group('Octagonal watch lodge', 3, 7, 13, 3, 12, 13, 3, 5.8, {WallH:2.45}), group('Clay hall', 4, 1, 15, 2, 21, 13, 1, 3.45, {WallH:3.65})],
    1900:[group('Copper conservatory', 2, 2, 14, 6, 18, 15, 2, 3.6), group('Mansard residence', 4, 3, 13, 3, 16, 14, 3, 3.9), group('Queen Anne turret', 3, 7, 14, 5, 13, 14, 3, 4.8)],
    2000:[group('Zinc barrel house', 4, 5, 4, 7, 17, 14, 2, 2.6), group('Terrace bungalow', 5, 4, 15, 8, 22, 16, 1, 1.7, {WallH:3.45}), group('Terracotta pavilion', 3, 1, 13, 2, 17, 17, 1, 3.35)],
    2100:[group('Glass rotunda', 1, 2, 9, 12, 17, 19, 3, 3.2), group('Wave house', 5, 6, 12, 11, 22, 16, 2, 2.5), group('Sky garden', 2, 4, 9, 10, 18, 16, 4, 2.1)],
}
export function home(year:number, index:number){
    const variation = collection[year]?.[index - 1]
    return normalize({...preset(year), ...variation?.params})
}
export const typicalProfile = (p:{form:number, style:number})=>p.form === 1 || p.form === 2 ? [0, 1, 2, 1, 2][p.style] : [0, 1, 3, 5, 6][p.style]
