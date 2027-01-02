/** Where things are, and finding the way. Places are whole millimetres */
import {BUILDINGS, FIRMS, MIXED, NPCS, PLACES, PlaceId, PLAN, PLOT, plots, SightId, SIGHTS_THERE, SIZES, STUFF, StuffId, VIEW} from './data.js'
import {Game, MOST, officeOf, sides} from './engine.js'

export const MM = 1000
/** Cells of half a metre, for finding the way */
const CELL = 500

export interface Point {x: number, y: number}
export interface Rect extends Point {w: number, h: number}
const touch = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
export const within = (p: Point, r: Rect, by = 0) => p.x > r.x - by && p.x < r.x + r.w + by && p.y > r.y - by && p.y < r.y + r.h + by

/** The corner of a plot: your garage is in the middle of its own, a little to the back */
const HOMES_ = plots('Y'), cornerOf = ({col, row}: {col: number, row: number}): Point => ({x: (24 + (col - HOMES_[0].col - 0.5) * PLOT.w) * MM, y: (12 + (row - HOMES_[0].row) * PLOT.h) * MM})
/** All of the plots together, and a strip of grass around them */
export const FIELD: Rect = (() => {
    const o = cornerOf({col: 0, row: 0})
    return {x: o.x - 4 * MM, y: o.y - 4 * MM, w: (PLAN[0].length * PLOT.w + 8) * MM, h: (PLAN.length * PLOT.h + 8) * MM}
})()
const COLS = Math.round(FIELD.w / CELL), ROWS = Math.round(FIELD.h / CELL)
export const TABLE = {w: 2400, h: 950}

/** A floor without a roof, with a low wall at the back and at the left. Everybody who works there has a table */
export interface Office {
    office: Rect
    walls: Rect[]
    /** The middle of each table */
    tables: Point[]
    /** Where things lie on its floor: metal, wires and chips along the back wall, finished computers at the front, and cable at the left */
    metal: Point[]
    wires: Point[]
    chips: Point[]
    done: Point[]
    cables: Point[]
}
/** So many stand side by side in the office; the others are on top of them */
export const ROW = {metal: 3, wires: 3, chips: 3, done: 6, cables: 4}
const ROW_SMALL: typeof ROW = {metal: 2, wires: 2, chips: 2, done: 2, cables: 4}
export const rowOf = (o: {level?: number}) => o.level === 0 ? ROW_SMALL : ROW
/** How big each office is */
export const FLOORED = {w: 17 * MM, h: 13.5 * MM}
/** And a server hall */
export const HALL = {w: 11 * MM, h: 8 * MM}
export const hallRect = ({x, y}: Point): Rect => ({x: x - HALL.w / 2, y: y - HALL.h / 2, ...HALL})
/** The sign over the wall at the back of an office or a hall: whoever taps it means the building */
export const signRect = ({x, y, w}: Rect): Rect => ({x: x + w * 0.2, y: y - 300, w: w * 0.6, h: 900})
/** Where one stands to bring something in */
/** Racks in a row, and how far apart they are (mm) */
export const RACK_ROW = 6, RACK_STEP = 1620
/** Where one stands to put a server into this rack: in front of the hall, before its column */
export const beforeRack = ({x, y}: Point, rack: number): Point => ({x: x + (rack % RACK_ROW - (RACK_ROW - 1) / 2) * RACK_STEP, y: y + HALL.h / 2 + 900})
/** The garage of who begins alone: smaller than the home that it belongs to, and with one table. It stands at the front of the ground where the office will be, a little behind the door of the home */
const SMALL = {w: 6.2 * MM, h: 6.4 * MM, front: 9.5 * MM, back: 0.6 * MM}
/** The corner of that ground. The garage and the home are one building */
export const garageOf = ({garage: {x, y, w, h}}: {garage: Rect}): Point => ({x: x + w, y: y + h - SMALL.front})
export const isHome = (g: {side?: number, offices: Point[]}) => {
    const p = garageOf(baseOf(g)), o = g.offices[0]
    return o.x === p.x && o.y === p.y
}
const OFFICES = new Map<string, Office>()
/** All that is in an office whose corner is there */
export function officeAt({x, y, level = 1}: Point & {level?: number}): Office {
    if (!level) return garageAt(x, y + SMALL.front - SMALL.back - SMALL.h)
    const key = x + ' ' + y, office = {x, y, ...FLOORED}
    let o = OFFICES.get(key)
    if (!o) OFFICES.set(key, o = {
        office, walls: [{x, y, w: office.w, h: 200}, {x, y, w: 200, h: 7500}],
        // four in a row. The first two rows are far apart, so that there is room for two more when the office grows
        tables: Array.from({length: MOST.tables}, (_, i) => ({x: x + 2700 + i % 4 * 3900, y: y + [5000, 8900, 6950, 3050][i >> 2]})),
        ...Object.fromEntries(STUFF.map((k, n) => [k, Array.from({length: MOST[k]}, (_, i) => ({x: x + 1500 + (n * 3 + i % ROW[k]) * 1700 + n * 150, y: y + 1100}))])) as Pick<Office, StuffId>,
        done: Array.from({length: MOST.done}, (_, i) => ({x: x + 3000 + i % ROW.done * 2100, y: y + office.h - 2100})),
        cables: Array.from({length: MOST.cables}, (_, i) => ({x: x + 1000, y: y + 8700 + i % ROW.cables * 1050})),
    })
    return o
}
/** The garage is closed all around, but for its gate at the front on the left. All is for one person: a table, and a pile of each thing */
function garageAt(x: number, y: number): Office {
    const key = x + ' ' + y + ' small', {w, h} = SMALL, row = ROW_SMALL
    let o = OFFICES.get(key)
    if (!o) OFFICES.set(key, o = {
        office: {x, y, w, h}, walls: [{x, y, w, h: 200}, {x, y, w: 200, h}, {x: x + w - 200, y, w: 200, h}, {x: x + 3100, y: y + h - 200, w: w - 3100, h: 200}],
        tables: Array.from({length: MOST.tables}, () => ({x: x + 4000, y: y + 3400})),
        ...Object.fromEntries(STUFF.map((k, n) => [k, Array.from({length: MOST[k]}, (_, i) => ({x: x + 800 + n * 1900 + i % row[k] * 860, y: y + 950}))])) as Pick<Office, StuffId>,
        done: Array.from({length: MOST.done}, (_, i) => ({x: x + 3700 + i % row.done * 1450, y: y + h - 1850})),
        cables: Array.from({length: MOST.cables}, (_, i) => ({x: x + 800, y: y + 2600 + i % row.cables * 800})),
    })
    return o
}
/** What a company has on its land. All of them are the same, each in another place */
export interface Base extends Office {
    /** All of the ground that is theirs */
    lot: Rect
    /** The garage: its outer walls, and the door in the front one (mm) */
    garage: Rect
    door: {x: number, w: number}
    mid: Point
    /** Before the door of the garage: that is the way to bed */
    bed: Point
    /** The plot of the garage */
    home: {col: number, row: number}
}
export const BASES: Base[] = HOMES_.map((home, side) => {
    const o = cornerOf(home), lots = ['L', 'Y', 'O', 'W'].flatMap(k => plots(k)).filter(p => p.side === side), cols = lots.map(p => p.col), rows = lots.map(p => p.row)
    const corner = cornerOf({col: Math.min(...cols), row: Math.min(...rows)}), garage = {x: o.x + 6 * MM, y: o.y + 5.5 * MM, w: 9000, h: 7000}, floor = cornerOf(plots('O').find(p => p.side === side)!)
    const door = {x: garage.x + 5400, w: 2800}
    return {
        ...officeAt({x: floor.x + 2 * MM, y: floor.y + 2 * MM}), home, garage, door, lot: {...corner, w: (Math.max(...cols) - Math.min(...cols) + 1) * PLOT.w * MM, h: (Math.max(...rows) - Math.min(...rows) + 1) * PLOT.h * MM},
        mid: {x: garage.x + garage.w / 2, y: garage.y + garage.h / 2}, bed: {x: door.x + door.w / 2, y: garage.y + garage.h + 500},
    }
})
export const baseOf = (g: {side?: number}) => BASES[g.side ?? 0]
/** Yours */
export const [{garage: GARAGE, lot: LOT, door: DOOR, mid: MID, bed: AT_BED, office: OFFICE, tables: TABLES, done: OUT}] = BASES
/** All offices of a company, and where each table is */
export const officesOf = (g: Pick<Game, 'offices'>) => g.offices.map(o => officeAt(o))
const tableOf = (g: Pick<Game, 'offices'>, i: number): Point => officeAt(g.offices[officeOf(i)]).tables[i % MOST.tables]
/** Where one stands behind a table */
export const atTable = (g: Pick<Game, 'offices'>, i: number): Point => ({x: tableOf(g, i).x, y: tableOf(g, i).y - 1000})
/** On the land of a company: whose, or -1 */
export const landOf = (p: Point, by = 0) => BASES.findIndex(b => within(p, b.lot, by))

/** Where somebody lives, the table where they do what they do, and the way they look there. Who runs a place has the table there. In one building the tables stand in a row */
export interface Home {house: Rect, table: Rect, seat: Point, looks: Point}
/** Not in rows like soldiers: each building a little to the side, always the same */
const aside = (i: number, most: number) => ((i * 7919 + 13) % 101 / 100 - 0.5) * 2 * most * MM
const hasTable = (i: number) => !!NPCS[i].craft && !NPCS[i].place
export const HOMES: Home[] = NPCS.map(({house: plot, building, place, seat, firm}, i) => {
    const o = cornerOf(plot), {w, h} = {...BUILDINGS[building], ...firm !== undefined && FIRMS[firm].w && {w: FIRMS[firm].w!, h: FIRMS[firm].h!}}, k = plot.row * PLAN[0].length + plot.col, x = Math.round(o.x + 2.5 * MM + aside(k, 1)), y = Math.round(o.y + 3 * MM + aside(k + 50, 0.8)), behind = seat === 'stands', at = place && cornerOf(place)
    // who has no table of their own stands before the house
    const row = NPCS.slice(0, i).filter((n, j) => n.house.col === plot.col && n.house.row === plot.row && hasTable(j)).length
    const table = at ? {x: at.x + 3300, y: at.y + 10600, w: 900, h: 1400} : {x: x + 3450 + row * 3700, y: y + h * MM + 900, w: 900, h: 1400}
    // without a table they are indoors when they are at home
    if (!hasTable(i) && !at) return {house: {x, y, w: w * MM, h: h * MM}, table, seat: {x: x + 1300, y: y + h * MM + 450}, looks: {x: 0, y: 1000}}
    return {house: {x, y, w: w * MM, h: h * MM}, table, seat: behind ? {x: table.x + 450, y: table.y - 450} : {x: table.x + 1550, y: table.y + 700}, looks: behind ? {x: 0, y: 1000} : {x: -1000, y: 0}}
})
/** Those with a table at home: only they have one there */
export const HAS_TABLE = NPCS.map((n, i) => hasTable(i) || !!n.place)
/** Before the door of a house */
export const doorOf = (h: Home): Point => ({x: h.house.x + 1300, y: h.house.y + h.house.h + 450})
/** Where one stands to buy from somebody: before their table */
export const counter = (h: Home): Point => ({x: h.table.x + 450, y: h.table.y + 2300})
/** Somewhere to spend time: benches around a pond or a bed of flowers, chairs before a screen, or around tables. One sits before the seat, looking away from its back */
export interface Garden extends Rect {what: 'pond' | 'flowers' | 'cinema' | 'cafe', middle: Rect, benches: (Point & {looks: Point})[], /** who runs it, and is paid for it: a place in NPCS */ host?: number}
const DOWN = {x: 0, y: 1000}, UP = {x: 0, y: -1000}, RIGHT = {x: 1000, y: 0}, LEFT = {x: -1000, y: 0}
const KINDS: Record<string, Garden['what']> = {P: 'pond', F: 'flowers', M: 'cinema', C: 'cafe'}
export const GARDENS: Garden[] = Object.keys(KINDS).flatMap(k => plots(k)).map(p => {
    const o = cornerOf(p), what = KINDS[p.what], host = NPCS.findIndex(n => n.place === p || n.place?.col === p.col && n.place.row === p.row)
    if (what === 'cinema') {
        // three rows, and the screen at the back
        const x = o.x + 5500, y = o.y + 2500, w = 11500, h = 9500
        return {what, x, y, w, h, host, middle: {x: x + 2000, y: y + 300, w: 7500, h: 500}, benches: [0, 1, 2].flatMap(r => [0, 1, 2, 3, 4].map(c => ({x: x + 2550 + c * 1600, y: y + 3700 + r * 1900, looks: UP})))}
    }
    if (what === 'cafe') {
        const x = o.x + 5500, y = o.y + 5000, w = 11000, h = 9000
        return {what, x, y, w, h, host, middle: {x: x + 5000, y: y + 4000, w: 1000, h: 1000}, benches: [[0, 0], [1, 0], [0, 1], [1, 1]].flatMap(([c, r]) => [{x: x + 1500 + c * 6000, y: y + 2300 + r * 4400, looks: RIGHT}, {x: x + 3900 + c * 6000, y: y + 2300 + r * 4400, looks: LEFT}])}
    }
    const w = 9000, h = 8000, x = o.x + 6000, y = o.y + 4000
    return {
        what, x, y, w, h, middle: {x: x + w / 2 - 1700, y: y + h / 2 - 1200, w: 3400, h: 2400},
        benches: [-2100, 0, 2100].map(a => ({x: x + w / 2 + a, y: y + 1000, looks: DOWN})).concat([-1100, 1100].flatMap(b => [{x: x + 900, y: y + h / 2 + b, looks: RIGHT}, {x: x + w - 900, y: y + h / 2 + b, looks: LEFT}])),
    }
})
const benchRect = ({x, y, looks}: Garden['benches'][0]): Rect => looks.x ? {x: looks.x > 0 ? x - 750 : x + 300, y: y - 600, w: 450, h: 1200} : {x: x - 600, y: looks.y > 0 ? y - 750 : y + 300, w: 1200, h: 450}
/** Where a river runs: from one end of the field to the other. Its banks are a little inside of the plots */
const RIVER = 'RQ', BANK = 3500
const RIVER_COLS = [...PLAN[0]].flatMap((c, col) => RIVER.includes(c) ? [col] : [])
export const RIVERS: Rect[] = RIVER_COLS.map(col => ({x: cornerOf({col, row: 0}).x + BANK, y: FIELD.y, w: PLOT.w * MM - 2 * BANK, h: FIELD.h}))
/** A bridge for each path over it: at the lower edge of its plot */
export const BRIDGES: Rect[] = plots('Q').map(p => ({x: cornerOf(p).x + BANK - 1500, y: cornerOf({col: 0, row: p.row + 1}).y + MM - 2300, w: PLOT.w * MM - 2 * BANK + 3000, h: 4600}))
/** The water, without what is under a bridge */
const WATER: Rect[] = RIVERS.flatMap(r => {
    const over = BRIDGES.filter(b => touch(b, r)).sort((a, b) => a.y - b.y), ends = [r.y, ...over.flatMap(b => [b.y, b.y + b.h]), r.y + r.h]
    return Array.from({length: ends.length / 2}, (_, i) => ({x: r.x, y: ends[2 * i], w: r.w, h: ends[2 * i + 1] - ends[2 * i]}))
})
/** The city lies between the two rivers */
export const CITY: Rect | undefined = RIVERS.length > 1 ? {x: RIVERS[0].x + RIVERS[0].w + 1200, y: FIELD.y, w: RIVERS[1].x - RIVERS[0].x - RIVERS[0].w - 2400, h: FIELD.h} : undefined
/** Where people go for a walk, with its front to the path */
export const SIGHTS: (Rect & {what: SightId})[] = (Object.keys(SIGHTS_THERE) as SightId[]).flatMap(what => {
    const {letter, w, h} = SIGHTS_THERE[what]
    return plots(letter).map(p => ({what, x: cornerOf(p).x + (PLOT.w - w) / 2 * MM, y: cornerOf(p).y + (15.5 - h) * MM, w: w * MM, h: h * MM}))
})
/** Paths, as lines: one from your door past your office and off your lot, and on from there to every place, the nearest first, each the shortest way along the plots to where there is a path already. One can walk anywhere, but on a path it goes better */
/** A piece of the way that a cable takes, from one end to the other */
export interface Wire {line: Point[]}
const NET: {ways: number[][], homes: {col: number, row: number, x: number, y: number, at: number}[], wide: number} = {ways: [], homes: [], wide: 1}
export const PATHS: [number, number][][] = (() => {
    const o = cornerOf({col: 0, row: 0}), wide = PLAN[0].length + 1, X_ = (col: number) => o.x + col * PLOT.w * MM, Y_ = (row: number) => o.y + ((row + 1) * PLOT.h + 1) * MM, lines: [number, number][][] = []
    const corner = (col: number, row: number) => row * wide + col, first = BASES[0].home, done = new Set<number>()
    NET.wide = wide
    /** The shortest way along the plots from one of these corners to where there is a path already, not across anybody's lot */
    const wayFrom = (open: number[]) => {
        const from = new Map<number, number>()
        open.forEach(c => from.set(c, -1))
        let end = open.find(c => done.has(c))
        for (let i = 0; end === undefined && i < open.length; i++) {
            const c = open[i], a = c % wide, b = Math.floor(c / wide)
            for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
                const next = corner(a + dx, b + dy), mid = {x: X_(a + dx / 2), y: Y_(b + dy / 2)}
                if (a + dx < 0 || a + dx >= wide || b + dy < 0 || b + dy >= PLAN.length || from.has(next) || dx && RIVER_COLS.includes(Math.min(a, a + dx)) && PLAN[b][Math.min(a, a + dx)] !== 'Q' || BASES.some(({home, lot}) => b + dy !== home.row && within(mid, lot, 500))) continue
                from.set(next, c)
                open.push(next)
                if (done.has(next)) {
                    end = next
                    break
                }
            }
        }
        const way: number[] = []
        for (let c = end ?? open[0]; c >= 0; c = from.get(c)!) way.push(c)
        return way
    }
    const add = (way: number[]) => {
        NET.ways.push(way)
        way.forEach(c => done.add(c))
    }
    // the main streets first: one over each pair of bridges, from bank to bank and on, and in the city some from top to bottom
    if (CITY) {
        const row = (r: number, from: number, to: number) => Array.from({length: to - from + 1}, (_, i) => corner(from + i, r)), [a, b] = RIVER_COLS, streets: number[][] = []
        const rows = [...new Set(plots('Q').map(p => p.row))], isFree = (c: number, r: number) => !BASES.some(({lot}) => within({x: X_(c + 0.5), y: Y_(r)}, lot, 500))
        for (const r of rows) {
            let from = a - 2, to = b + 3
            while (!isFree(from, r)) from++
            while (!isFree(to - 1, r)) to--
            streets.push(row(r, from, to))
        }
        for (const col of [a + 1, Math.round((a + b + 1) / 2), b]) streets.push(Array.from({length: PLAN.length - 1}, (_, r) => corner(col, r)))
        for (const way of streets) {
            lines.push(way.map(c => [X_(c % wide), Y_(Math.floor(c / wide))]))
            add(way)
        }
    }
    BASES.forEach(({home, bed, office}, side) => {
        const lefts = side ? 1 : 0, own = Array.from({length: 3 + lefts}, (_, i) => corner(home.col - lefts + i, home.row))
        lines.push([[bed.x, bed.y + 200], [bed.x, Y_(home.row)]], [[lefts ? X_(home.col - 1) : bed.x, Y_(home.row)], [X_(home.col + 2), Y_(home.row)]], [[office.x + office.w / 2, office.y + office.h], [office.x + office.w / 2, Y_(home.row)]], [[bed.x, bed.y + 1400], [office.x + 1000, bed.y + 1400]])
        // from their door a way to the streets, or to yours
        const way = side || CITY ? wayFrom(side ? [own[0], own[own.length - 1]] : [own[2]]) : []
        if (way.length) lines.push(way.map(c => [X_(c % wide), Y_(Math.floor(c / wide))]))
        add(own)
        if (way.length) add(way)
    })
    // every place: where the way to it begins, and its plot
    const places = [...new Map(NPCS.map(({house}, i) => [house.col + ',' + house.row, {x: doorOf(HOMES[i]).x, y: doorOf(HOMES[i]).y + 300, ...house}])).values(), ...plots('PFMCTIVJ' + Object.values(SIGHTS_THERE).map(({letter}) => letter).join('')).map(p => {
        const c = cornerOf(p)
        return {...p, x: c.x + PLOT.w / 2 * MM, y: c.y + (p.what === 'T' ? 11 : p.what === 'C' ? 14.5 : 'PFM'.includes(p.what) ? 12.5 : 16) * MM}
    })].sort((a, b) => Math.abs(a.col - first.col) + Math.abs(a.row - first.row) - Math.abs(b.col - first.col) - Math.abs(b.row - first.row))
    for (const {x, y, col, row} of places) {
        // on somebody's own lot straight to the path that is there
        const own = BASES.find(b => within({x, y}, b.lot))?.home
        if (own) {
            const side = X_(own.col + 1)
            lines.push(row > own.row ? [[x, y - 4000], [x, Y_(own.row)]] : [[x, y], [x, Y_(row)], [side, Y_(row)], [side, Y_(own.row)]])
            continue
        }
        // from both corners of the plot at once
        const way = wayFrom([corner(col, row), corner(col + 1, row)])
        lines.push([[x, y], [x, Y_(row)]], [...way.map(c => [X_(c % wide), Y_(Math.floor(c / wide))] as [number, number]), [x, Y_(row)]])
        NET.homes.push({col, row, x, y, at: way[way.length - 1]})
        add(way)
    }
    return lines
})()
const HALF_PATH = 850

/** The middle of each open plot, without trees: there is room for an office */
export const MEADOWS: Point[] = plots('_').map(p => ({x: cornerOf(p).x + PLOT.w / 2 * MM, y: cornerOf(p).y + (PLOT.h / 2 + 0.5) * MM}))
/** Trees on the plots with nothing else */
export const TREES: (Point & {size: number})[] = plots('.').flatMap(p => {
    const o = cornerOf(p), k = p.row * PLAN[0].length + p.col
    return Array.from({length: 3 + k % 4}, (_, i) => ({x: Math.round(o.x + (3 + (i * 37 + k * 13) % 15) * MM), y: Math.round(o.y + (3 + (i * 23 + k * 7) % 12) * MM), size: 0.85 + (i * 5 + k) % 7 / 12}))
})
/** The scrap heaps: people throw away there what they do not need. What it is mostly, or some of everything. The nearest is the last one */
export const HEAPS: (Rect & {what?: StuffId})[] = plots('TIVJ').map(p => {
    const o = cornerOf(p)
    return {x: o.x + 8800, y: o.y + 6500, w: 3400, h: 2600, what: ({I: 'metal', V: 'wires', J: 'chips'} as Record<string, StuffId>)[p.what]}
}).sort((a, b) => Math.hypot(b.x - MID.x, b.y - MID.y) - Math.hypot(a.x - MID.x, a.y - MID.y))
/** The same for each company, the nearest first: places in HEAPS */
export const HEAPS_OF = BASES.map(({mid}) => HEAPS.map((_, i) => i).sort((a, b) => Math.hypot(HEAPS[a].x - mid.x, HEAPS[a].y - mid.y) - Math.hypot(HEAPS[b].x - mid.x, HEAPS[b].y - mid.y)))
/** So many pieces fit on each */
export const EACH = PLACES.heap.room / HEAPS.length
/** What people throw onto this spot of the heaps */
export const kindAt = (i: number): StuffId => HEAPS[Math.floor(i / EACH)].what ?? MIXED[Math.floor(i % EACH / 3) % MIXED.length]
/** The stand where things are for sale: a table with a sign over it. Its middle is where you want it */
export const STAND = {w: 4300, h: 1000}
/** Its places for what is for sale, from its middle */
export const SHELF = [-500, 500, -1500, 1500]
/** From how far away one sees what is for sale */
export const SIGHT = 11000


/** Where each spot of a place is: those of the first office come first, then those of the next */
export function spotOf(g: Game, place: PlaceId, i: number): Point {
    if (place !== 'heap') return officeAt(g.offices[Math.floor(i / MOST[place])])[place][i % MOST[place]]
    const o = HEAPS[Math.floor(i / EACH)]
    return {x: o.x, y: o.y + o.h / 2}
}
/** Where one stands to put something there, or to take it */
export function beside(g: Game, place: PlaceId, i: number): Point {
    const s = spotOf(g, place, i)
    return place === 'cables' ? {x: s.x - 1500, y: s.y} : place === 'heap' ? {x: s.x - 700, y: s.y} : {x: s.x, y: s.y + 1150}
}

/** In an office, or on the way in */
export const inOffice = (g: Game, p: Point) => officesOf(g).some(o => within(p, o.office, 1000))

// ── the way ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const tableRect = (t: Point): Rect => ({x: t.x - TABLE.w / 2, y: t.y - TABLE.h / 2, w: TABLE.w, h: TABLE.h})
const SOLID = [...BASES.map(b => b.garage), ...TREES.map(t => ({x: t.x - 300, y: t.y - 300, w: 600, h: 600})), ...HEAPS, ...WATER, ...SIGHTS, ...GARDENS.flatMap(o => [o.middle, ...o.benches.map(benchRect)]), ...HOMES.flatMap((h, i) => HAS_TABLE[i] ? [h.house, h.table] : [h.house])]
const standRect = (s: Point): Rect => ({x: s.x - STAND.w / 2, y: s.y - STAND.h / 2, w: STAND.w, h: STAND.h})
/** This is free: nothing is on it, it is on the field and not on the land of others */
function isOpenGround(g: Game, room: Rect): boolean {
    const {side} = g, others = [...BASES.flatMap(({garage: b, lot}, i) => i === side ? [{x: b.x, y: b.y + b.h, w: b.w, h: 2900}] : [lot]), ...sides(g).flatMap(c => [...c.stands.map(standRect), // there is room to grow
        ...c.offices.map(({x, y}) => ({x, y, ...FLOORED})), ...c.halls.map(hallRect)]), ...GARDENS, ...SOLID, ...HOMES.map(h => ({x: h.table.x - 600, y: h.house.y + h.house.h, w: 2900, h: 3600}))]
    if (room.x < FIELD.x + 3 * MM || room.y < FIELD.y + 3 * MM || room.x + room.w > FIELD.x + FIELD.w - 3 * MM || room.y + room.h > FIELD.y + FIELD.h - 3 * MM) return false
    return !others.some(b => touch(room, b))
}
/** What one chooses a place for */
export type Placed = keyof typeof SIZES
/** A stand fits there, with its middle at this point, and room for people in front of it. An office and a hall too, but not over a path */
export function canPlace(g: Game, x: number, y: number, what: Placed = 'stand'): boolean {
    if (what === 'stand') {
        const o = standRect({x, y})
        return isOpenGround(g, {x: o.x - 900, y: o.y - 900, w: o.w + 1800, h: o.h + 4200})
    }
    const {w, h} = what === 'hall' ? HALL : FLOORED, o = {x: x - w / 2, y: y - h / 2, w, h}
    if (!isOpenGround(g, {x: o.x - 1500, y: o.y - 1500, w: w + 3000, h: h + 3000})) return false
    for (let a = o.x; a <= o.x + w; a += CELL) for (let b = o.y; b <= o.y + h; b += CELL) if (PAVED[cellOf({x: a, y: b})]) return false
    return true
}
const APART = 250
/** So many cells ahead a way is made straight */
const AHEAD = 60
const middleOf = (cell: number): Point => ({x: FIELD.x + (cell % COLS + 0.5) * CELL, y: FIELD.y + (Math.floor(cell / COLS) + 0.5) * CELL})
const cellOf = (p: Point) => Math.floor((p.y - FIELD.y) / CELL) * COLS + Math.floor((p.x - FIELD.x) / CELL)
/** The cells whose middle is in one of these, or so near to it */
function cellsIn(all: Rect[], by: number, has: (p: Point) => boolean): boolean[] {
    const out = Array.from({length: COLS * ROWS}, () => false)
    for (const o of all) for (let row = Math.max(0, Math.floor((o.y - by - FIELD.y) / CELL)); row < ROWS && FIELD.y + row * CELL < o.y + o.h + by; row++) for (let col = Math.max(0, Math.floor((o.x - by - FIELD.x) / CELL)); col < COLS && FIELD.x + col * CELL < o.x + o.w + by; col++) {
        const i = row * COLS + col
        out[i] ||= has(middleOf(i))
    }
    return out
}
/** What stands in or right beside each cell, so that one has to look only at that */
const AROUND = (() => {
    const out: (Rect[] | undefined)[] = Array.from({length: COLS * ROWS})
    for (const o of SOLID) cellsIn([o], APART + CELL, () => true).forEach((is, i) => is && (out[i] ??= []).push(o))
    return out
})()
/** What never moves is in the way: walls, houses, tables, the edge of the field */
function fixed(p: Point): boolean {
    if (!within(p, FIELD, -MM)) return true
    return !!AROUND[cellOf(p)]?.some(o => within(p, o, APART))
}
/** The same for the middle of every cell, worked out once */
const FIXED = cellsIn([...SOLID, ...[[0, 0, 1, 0], [0, 1, 1, 0], [0, 0, 0, 1], [1, 0, 0, 1]].map(([x, y, w, h]) => ({x: FIELD.x + x * FIELD.w - MM, y: FIELD.y + y * FIELD.h - MM, w: w * FIELD.w + 2 * MM, h: h * FIELD.h + 2 * MM}))], APART, fixed)
/** What comes and goes is in the way: scrap, computers, stands and offices. For who does not work there only what is bigger */
interface Moved {key: string, near: Uint8Array, busy: Uint8Array, stops: (p: Point) => boolean}
const MOVED: Partial<Record<'all' | 'big', Moved>> = {}
/** The pallets that something lies on: a number for each in all offices of a company. How much of it is there does not matter for who walks around it */
function pallets(c: Pick<Game, 'places' | 'offices'>): Record<StuffId | 'done', number[]> {
    const out = {} as Record<StuffId | 'done', number[]>
    for (const k of [...STUFF, 'done'] as const) {
        const all = c.places[k], full: number[] = out[k] = []
        for (const [n, o] of c.offices.entries()) for (let col = 0, row = rowOf(o)[k], office = n * MOST[k]; col < row; col++) for (let i = office + col; i < office + MOST[k]; i += row) if (all[i]) {
            full.push(office + col)
            break
        }
    }
    return out
}
/** Kept for as long as nothing of it changes */
function movedIn(g: Game, all = true): Moved {
    const name = all ? 'all' : 'big', key = sides(g).map(c => c.offices.map(o => o.x + ' ' + o.y + ' ' + o.level) + c.halls.map(o => o.x + ' ' + o.y).join() + c.stands.map(o => o.work || o.done ? o.x + ' ' + o.y : '').join() + (all ? Object.values(pallets(c)).join('/') : '')).join('|'), last = MOVED[name]
    if (last?.key === key) return last
    const spots: Point[] = [], rects: Rect[] = []
    for (const c of sides(g)) {
        // so wide that there is no way between them and the wall behind them
        if (all) for (const [k, full] of Object.entries(pallets(c))) for (const i of full) spots.push(spotOf(c, k as StuffId, i))
        rects.push(...c.halls.map(hallRect), ...c.stands.filter(o => o.work || o.done).map(standRect), ...officesOf(c).flatMap((o, k) => [...o.walls, ...o.tables.slice(0, SIZES.office[c.offices[k].level].tables).map(tableRect)]))
    }
    const wide = [...rects.map(o => ({x: o.x - APART, y: o.y - APART, w: o.w + 2 * APART, h: o.h + 2 * APART})), ...spots.map(p => ({x: p.x - 700, y: p.y - 800, w: 1400, h: 1600}))]
    const near = last?.near.fill(0) ?? new Uint8Array(COLS * ROWS), busy = last?.busy.fill(0) ?? new Uint8Array(COLS * ROWS), hit = (p: Point) => wide.some(o => within(p, o))
    for (const o of wide) for (let y = o.y - CELL; y <= o.y + o.h + CELL; y += CELL) for (let x = o.x - CELL; x <= o.x + o.w + CELL; x += CELL) {
        const i = cellOf({x, y})
        near[i] = 1
        if (hit(middleOf(i))) busy[i] = 1
    }
    return MOVED[name] = {key, near, busy, stops: p => !!near[cellOf(p)] && hit(p)}
}
export const blocked = (g: Game, p: Point) => fixed(p) || movedIn(g).stops(p)

/** On a path */
export const onPath = (p: Point) => PATHS.some(line => line.some(([x, y], i) => {
    if (!i) return false
    const [x0, y0] = line[i - 1], dx = x - x0, dy = y - y0, k = Math.max(0, Math.min(1, ((p.x - x0) * dx + (p.y - y0) * dy) / (dx * dx + dy * dy)))
    return (x0 + dx * k - p.x) ** 2 + (y0 + dy * k - p.y) ** 2 <= HALF_PATH * HALF_PATH
}))
const PAVED = cellsIn(PATHS.flatMap(line => line.slice(1).map(([x1, y1], i) => ({x: Math.min(x1, line[i][0]), y: Math.min(y1, line[i][1]), w: Math.abs(x1 - line[i][0]), h: Math.abs(y1 - line[i][1])}))), HALF_PATH, onPath)

/** The land of the companies: who has nothing to do there goes around it */
const PRIVATE = cellsIn(BASES.map(b => b.lot), 0, p => landOf(p) >= 0)
/** The cost of the best way to each cell so far, where one came from, and in which search that was: kept, so that nothing has to be made anew */
const COST = new Float64Array(COLS * ROWS), BEFORE = new Int32Array(COLS * ROWS), SEARCH = new Int32Array(COLS * ROWS)
let search = 0
/** The best way over free cells, where a path counts as shorter than grass; then with the corners cut that one can walk past. To the nearest free point if `to` is not free */
export function findPath(g: Game, from: Point, to: Point): Point[] {
    const strange = landOf(from) < 0 && landOf(to) < 0, {stops: things, busy} = movedIn(g, !strange), mid = middleOf, stops = (p: Point) => fixed(p) || things(p)
    const clear = (a: Point, b: Point, paved = false) => {
        const n = Math.ceil(Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2) / 100)
        for (let i = 1; i <= n; i++) {
            const p = {x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n}
            // no corner is cut over somebody's land
            if (strange && PRIVATE[cellOf(p)]) return false
            if (paved ? !PAVED[cellOf(p)] || things(p) || fixed(p) : stops(p)) return false
        }
        return true
    }
    // a few steps: straight
    if ((from.x - to.x) ** 2 + (from.y - to.y) ** 2 < 4000 ** 2 && !stops(to) && clear(from, to)) return [{...to}]
    const isFree = (i: number) => !FIXED[i] && !busy[i]
    const nearest = (p: Point) => {
        const own = cellOf(p)
        if (within(p, FIELD) && isFree(own)) return own
        // ring after ring around it, and one more once there is one: a corner is further away than a side
        const col = Math.max(0, Math.min(COLS - 1, Math.floor((p.x - FIELD.x) / CELL))), row = Math.max(0, Math.min(ROWS - 1, Math.floor((p.y - FIELD.y) / CELL)))
        let best = row * COLS + col, d = Infinity
        for (let ring = 0, last = Infinity; ring <= Math.min(last, COLS + ROWS); ring++) for (let y = row - ring; y <= row + ring; y++) for (let x = col - ring; x <= col + ring; x += !ring || y === row - ring || y === row + ring ? 1 : 2 * ring) {
            const i = y * COLS + x
            if (x < 0 || y < 0 || x >= COLS || y >= ROWS || FIXED[i]) continue
            const m = mid(i), e = (m.x - p.x) ** 2 + (m.y - p.y) ** 2
            if (e < d && !things(m)) {
                d = e
                best = i
                last = Math.min(last, Math.ceil(ring * 1.5) + 1)
            }
        }
        return best
    }
    const start = nearest(from), end = nearest(to), endX = end % COLS, endY = Math.floor(end / COLS)
    // what is left at least: straight steps on a path cost 10, slanted ones 14
    const left = (i: number) => {
        const dx = Math.abs(i % COLS - endX), dy = Math.abs(Math.floor(i / COLS) - endY)
        return 10 * Math.max(dx, dy) + 4 * Math.min(dx, dy)
    }
    // one ring of cells after the other, by what the whole way costs at least; more on grass
    const id = ++search, first = left(start), rings: number[][] = [[start]]
    COST[start] = 0
    SEARCH[start] = id
    BEFORE[start] = -1
    for (let ring = 0, found = start === end; ring < rings.length && !found; ring++) for (const list = rings[ring] ?? []; list.length;) {
        const i = list.pop()!, c = COST[i]
        if (c + left(i) !== ring + first) continue
        if (i === end) {
            found = true
            break
        }
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const n = i + dy * COLS + dx, v = c + (dx && dy ? PAVED[n] ? 14 : 24 : PAVED[n] ? 10 : 17) + (strange && PRIVATE[n] ? 60 : 0)
            if (SEARCH[n] === id && v >= COST[n] || !isFree(n) || dx && dy && !(isFree(i + dx) && isFree(i + dy * COLS))) continue
            COST[n] = v
            SEARCH[n] = id
            BEFORE[n] = i
            ;(rings[v + left(n) - first] ??= []).push(n)
        }
    }
    const way = [stops(to) ? mid(end) : to], paved = [false]
    for (let i = SEARCH[end] === id ? BEFORE[end] : -1; i >= 0 && i !== start; i = BEFORE[i]) {
        way.unshift(mid(i))
        paved.unshift(PAVED[i])
    }
    const out: Point[] = []
    let at = from
    for (let i = 0; i < way.length;) {
        // not further than one looks ahead: the corners are not further apart than that
        let k = Math.min(way.length - 1, i + AHEAD)
        // never off a path that the way takes
        while (k > i && !clear(at, way[k], paved.slice(i, k).includes(true))) k--
        out.push(at = way[k])
        i = k + 1
    }
    return out
}

// ── what you have seen ───────────────────────────────────────────────────────────────────────────────────────────────

/** The field in squares of two metres: which of them you have seen */
export const SQUARE = 2000, SEEN = {cols: Math.ceil(FIELD.w / SQUARE), rows: Math.ceil(FIELD.h / SQUARE)}
const squareOf = (p: Point) => Math.floor((p.y - FIELD.y) / SQUARE) * SEEN.cols + Math.floor((p.x - FIELD.x) / SQUARE)
/** At the start: their lot with a little around it, and their first neighbours */
export function firstSeen(side = 0): boolean[] {
    const {lot, mid} = BASES[side], far = (p: Point, o: Point) => Math.hypot(p.x - o.x, p.y - o.y), house = HOMES.filter((_, i) => NPCS[i].building !== 'quarters').map(h => ({x: h.house.x + h.house.w / 2, y: h.house.y + h.house.h / 2})).sort((a, b) => far(a, mid) - far(b, mid))[0]
    return Array.from({length: SEEN.cols * SEEN.rows}, (_, i) => {
        const p = {x: FIELD.x + (i % SEEN.cols + 0.5) * SQUARE, y: FIELD.y + (Math.floor(i / SEEN.cols) + 0.5) * SQUARE}
        return !VIEW.on || within(p, lot, 5000) || far(p, house) < VIEW.far * MM
    })
}
/** Somebody of yours is there, and looks around */
export function lookAround(g: Game, p: Point) {
    const far = VIEW.far * MM
    for (let y = p.y - far; y <= p.y + far; y += SQUARE) for (let x = p.x - far; x <= p.x + far; x += SQUARE) {
        const o = {x, y}
        if (within(o, FIELD) && (x - p.x) ** 2 + (y - p.y) ** 2 <= far * far) g.seen[squareOf(o)] = true
    }
}
export const isSeen = (g: Game, p: Point) => within(p, FIELD) && g.seen[squareOf(p)]
/** Any corner of it, or its middle */
export const isFound = (g: Game, o: Rect) => [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]].some(([a, b]) => isSeen(g, {x: o.x + a * o.w, y: o.y + b * o.h}))

// ── cables ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The pieces that a company can put up. And for each building with homes the pieces from its office to the door, in order. The buildings are the same for all of them */
export interface Net {wires: Wire[], routes: {house: Rect, wires: number[]}[]}
export const NETS: Net[] = BASES.map(({office, home}) => {
    const o = cornerOf({col: 0, row: 0}), at = (c: number): Point => ({x: o.x + c % NET.wide * PLOT.w * MM, y: o.y + ((Math.floor(c / NET.wide) + 1) * PLOT.h + 1) * MM}), wires: Wire[] = [], next = new Map<number, [number, number][]>()
    const root = home.row * NET.wide + home.col + 2, mid = office.x + office.w / 2
    wires.push({line: [{x: mid, y: office.y + office.h}, {x: mid, y: at(root).y}, at(root)]})
    for (const way of NET.ways) way.slice(1).forEach((b, i) => {
        const a = way[i]
        if (next.get(a)?.some(([c]) => c === b)) return
        const id = wires.push({line: [at(a), at(b)]}) - 1
        next.set(a, [...next.get(a) ?? [], [b, id]])
        next.set(b, [...next.get(b) ?? [], [a, id]])
    })
    // the shortest way from the office to every corner
    const from = new Map<number, [number, number] | undefined>([[root, undefined]]), open = [root]
    for (const c of open) for (const [b, id] of next.get(c) ?? []) if (!from.has(b)) {
        from.set(b, [c, id])
        open.push(b)
    }
    const routes: Net['routes'] = []
    HOMES.forEach(({house}, i) => {
        const {house: plot, building} = NPCS[i], place = NET.homes.find(h => h.col === plot.col && h.row === plot.row)
        if (building === 'quarters' || !place || routes.some(q => q.house.x === house.x && q.house.y === house.y)) return
        const pieces: number[] = []
        for (let c = place.at, step = from.get(c); step; c = step[0], step = from.get(c)) pieces.unshift(step[1])
        const road = {x: place.x, y: at(place.at).y}
        // the cable goes along the last wire that is already there, as far as the way to the door
        routes.push({house, wires: [0, ...pieces, wires.push({line: [at(place.at), road, {x: place.x, y: place.y}]}) - 1]})
    })
    return {wires, routes}
})
/** Yours */
export const [{wires: WIRES, routes: ROUTES}] = NETS
export const netOf = (g: {side?: number}) => NETS[g.side ?? 0]
/** Which of the buildings somebody lives in, a place in ROUTES, or -1 */
export const ROUTE_OF = HOMES.map(({house}) => ROUTES.findIndex(q => q.house.x === house.x && q.house.y === house.y))
/** The cable of a company goes all the way to a building */
export const isConnected = (g: Game, route: number) => route >= 0 && netOf(g).routes[route].wires.every(i => g.wires[i])
