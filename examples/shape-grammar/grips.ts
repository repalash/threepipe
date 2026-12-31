import type {Grip} from './handles.js'
import type {Pose} from './motion.js'

// The grips of each thing: which of its numbers can be pulled, where the grip sits, and which way it goes.

const LAND = '#126bc0', UP = '#b4501b', DARK = '#2b3a67', MANY = '#853e1c'

export interface Thing {
    name: string
    kinds: string[]
    side: number
    value: (k: string) => number
    /** the boxes of some rules that are there by now */
    box: (rules: string[]) => Pose[]
    /** how far the story is */
    grown: boolean
    aged: boolean
    finished: boolean
    /** it has flown away */
    gone: boolean
}

export function grips({name, kinds, value, box, grown, aged, finished, gone}: Thing): Grip[] {
    const near = (rules: string[], x: number, z: number): Pose | null => { const l = box(rules); return l.length ? l.reduce((a, b) => b.p.x * x + b.p.z * z > a.p.x * x + a.p.z * z ? b : a) : null }
    const percent = (v: number) => `${Math.round(v * 100)}%`
    const plot: Grip[] = [
        {key: 'width', color: LAND, icon: 'arrow', land: true, axis: 0, per: 0.5, at: (x, z) => [x * value('width') / 2, 0.36, z * value('depth') * 0.14], face: x => ({center: [x * value('width') / 2, 0.46, 0], size: [value('depth'), 0.92]}), text: v => `Width  ${v} m`},
        {key: 'depth', color: LAND, icon: 'arrow', land: true, axis: 2, per: 0.5, at: (x, z) => [-x * value('width') * 0.12, 0.36, z * value('depth') / 2], face: (_, z) => ({center: [0, 0.46, z * value('depth') / 2], size: [value('width'), 0.92]}), text: v => `Depth  ${v} m`},
    ]
    if (name === 'cottage') {
        const wall = near(['Storey'], 0, 0), foot = box(['PlinthMass'])[0]
        const flat = (y: number) => ({center: [wall!.p.x, y, wall!.p.z] as [number, number, number], size: [wall!.s.x + 1.1, wall!.s.z + 1.1] as [number, number]}), eave = () => (foot ? foot.s.y : 0.55) + value('WallH')
        const roof = box(['RoofDeck']).length > 0
        return [...plot, ...wall ? [
            {key: 'WallH', color: UP, icon: 'arrow', axis: 1, per: 1, at: (x, z) => [wall.p.x + x * wall.s.x / 2, eave(), wall.p.z + z * wall.s.z * 0.44], face: () => flat(eave()), text: v => `Wall height  ${v} m`},
            ...roof ? [{key: 'RoofH', color: UP, icon: 'arrow', axis: 1, per: 1, at: () => [wall.p.x, eave() + value('RoofH') + 0.3, wall.p.z], face: () => flat(eave() + value('RoofH')), text: (v: number) => `Roof height  ${v} m`} as Grip] : [],
            ...finished || grown ? [{key: 'Wear', color: DARK, icon: 'crack', dots: 12, at: (x: number, z: number) => [wall.p.x - x * wall.s.x * 0.34, wall.p.y, wall.p.z + z * wall.s.z / 2], text: (v: number) => `Wear  ${percent(v)}`} as Grip] : [],
        ] as Grip[] : [], ...grown ? [{key: 'Grass', color: DARK, icon: 'leaf', dots: 9, at: (x: number, z: number) => [x * value('width') * 0.4, 0.3, z * value('depth') * 0.4], text: (v: number) => `Grass  ${v} tufts a m²`} as Grip] : []]
    }
    if (name === 'rocket') {
        if (gone) return plot
        const nose = box(['Nose']).reduce<Pose | null>((a, b) => !a || b.p.y > a.p.y ? b : a, null), skirt = near(['Engines'], 0, 0), booster = near(['BoosterBody'], -1, 1), fin = near(['FinAt'], -1, 1)
        return [...plot, ...nose ? [{key: 'Height', color: UP, icon: 'arrow', axis: 1, per: 1, at: () => [nose.p.x, nose.p.y + nose.s.y / 2 + 0.7, nose.p.z], text: (v: number) => `Height  ${v} m`} as Grip] : [],
            ...skirt ? [{key: 'Radius', color: UP, icon: 'arrow', axis: 0, per: 0.5, at: (x: number) => [skirt.p.x + x * (value('Radius') + 0.25), 1.6 + value('Height') * 0.72, skirt.p.z], text: (v: number) => `Radius  ${v} m`} as Grip] : [],
            ...nose ? [{key: 'Boosters', color: MANY, icon: 'kinds', dots: 24, badge: (v: number) => String(v), at: () => booster ? [booster.p.x, booster.p.y, booster.p.z + booster.s.z / 2] : [nose.p.x, 1.6 + value('Height') * 0.4, nose.p.z + value('Radius')], text: (v: number) => v === 1 ? '1 booster' : `${v} boosters`} as Grip] : [],
            ...fin ? [{key: 'Fins', color: DARK, icon: 'kinds', dots: 30, badge: (v: number) => String(v), at: () => [fin.p.x, fin.p.y - 0.9, fin.p.z], text: (v: number) => `${v} fins`} as Grip] : []]
    }
    const kind = Math.round(value('Plan')), tall = kind === 1 ? ['WallBay'] : kind === 4 ? ['Column'] : null, body = [[], ['WallBay'], ['Pier'], ['Tier'], ['Column'], ['Stage']][kind]
    return [...plot,
        ...tall && box(tall).length ? [{key: 'WallH', color: UP, icon: 'arrow', axis: 1, per: 1, at: (x: number, z: number) => { const o = near(tall, x, z); return o && [o.p.x, (kind === 4 ? 0.6 : 0) + value('WallH'), o.p.z] }, text: (v: number) => `Wall height  ${v} m`} as Grip] : [],
        ...aged ? [{key: 'Decay', color: DARK, icon: 'crack', dots: 11, at: (x: number, z: number) => { const o = near(body, -x, z); return o && [o.p.x, o.p.y + (kind === 5 ? 0.5 : 0), o.p.z] }, text: (v: number) => `Decay  ${percent(v)}`} as Grip] : [],
        ...grown ? [{key: 'Trees', color: DARK, icon: 'leaf', dots: 20, badge: (v: number) => String(v), at: () => [0, 0.5, -value('depth') / 2 + 0.8], text: (v: number) => v === 1 ? '1 tree' : `${v} trees`} as Grip] : [],
        ...finished ? [{key: 'Plan', color: MANY, icon: 'kinds', dots: 46, badge: (v: number) => kinds[v], at: (x: number, z: number) => [x * value('width') * 0.28, 0.2, z * (value('depth') / 2 - 0.2)], text: (v: number) => `Kind of ruin  ${kinds[v]}`} as Grip] : [],
    ]
}
