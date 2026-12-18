/**
 * Running gear and interior of the vehicle kit: wheel hub mount (with coil-over suspension), wheel fork, seat,
 * steering wheel, engine and roll bar. Metres; grid connectors as in `grid.ts`.
 */

import type {Connector, KitPartDefinition} from '../connect'
import type {Vec3} from '../../types'
import {circle, filletPath, pick, Pt, revolved, rotateX, rotateZ, Shell, swept, transformShell, translate} from '../../std/geom'
import {anchor, bool, int, num, result, schema, str} from '../../std/schema'
import {boxConnectors, cellConnector, cells, HUB, PROP_SHAFT, roundedBox, U} from './grid'
import {parseTyre, wheelLayout} from './wheel'

const tube = (path: Vec3[], r: number, lod: number | undefined, group?: string) => swept(path, circle(r, pick(lod, [14, 10, 6])), {group})

/** A plate of `a` x `b` (y x z) and thickness `t` along +x from x = 0, centred on y and z. */
const sidePlate = (a: number, b: number, t: number, lod: number | undefined, group: string) =>
    ({...transformShell(roundedBox(a, t, b, 0.006, lod), q => [q[1], q[0], q[2]]), group})

/** A cylinder round +x from x0 to x1 at (y, z), radius r, with optional radius steps (a hub). */
function xCylinder(profile: Pt[], lod: number | undefined, at: Vec3, group: string): Shell {
    // profile [r, x] from the axis to the axis; revolved round +y then turned so +y becomes +x
    return {...translate(rotateZ(revolved(profile, pick(lod, [28, 18, 10])), -Math.PI / 2), at), group}
}

/** A helix of `turns` round the segment a -> b, radius r: `steps` points per turn. */
function helix(a: Vec3, b: Vec3, r: number, turns: number, steps: number): Vec3[] {
    const ax: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...ax)
    const w: Vec3 = [ax[0] / L, ax[1] / L, ax[2] / L]
    const ref: Vec3 = Math.abs(w[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]
    const u0: Vec3 = [w[1] * ref[2] - w[2] * ref[1], w[2] * ref[0] - w[0] * ref[2], w[0] * ref[1] - w[1] * ref[0]]
    const lu = Math.hypot(...u0), u: Vec3 = [u0[0] / lu, u0[1] / lu, u0[2] / lu]
    const v: Vec3 = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]]
    const n = Math.max(8, Math.round(turns * steps))
    return Array.from({length: n + 1}, (_, i) => {
        const t = i / n, ang = t * turns * Math.PI * 2, c = Math.cos(ang) * r, s = Math.sin(ang) * r
        return [a[0] + ax[0] * t + u[0] * c + v[0] * s, a[1] + ax[1] * t + u[1] * c + v[1] * s, a[2] + ax[2] * t + u[2] * c + v[2] * s] as Vec3
    })
}

// ---- hub mount

export interface HubMountParams {reach?: number, drop?: number, suspension?: 'coil' | 'rigid', lod?: number}

/**
 * A wheel hub on a mount plate: the plate's inboard face (x = 0) snaps to a side face cell (`mount`), two arms reach
 * out to a hub whose face (`axle`, `4x100`) is `reach` out and `drop` below the cell centre. `coil` adds a coil-over
 * strut from the lower arm up to the plate; `rigid` is a single stub arm. Symmetric front to back, so the same part
 * mounts on either side.
 */
export const hubMount: KitPartDefinition<HubMountParams> = {
    id: 'kit/vehicle/hub-mount',
    title: 'Wheel hub mount (suspension arms, coil-over)',
    tags: ['vehicle', 'kit', 'hub', 'suspension', 'axle', 'wheel mount', 'strut', 'coil-over'],
    params: schema({
        reach: num('Hub face distance out from the mount face, metres (0.08 to 0.6). Default 0.12.', {default: 0.12}),
        drop: num('Hub centre below the mount cell centre, metres (negative raises it). Default 0.', {default: 0}),
        suspension: str('coil (double arms and a coil-over) or rigid (a stub arm). Default coil.', ['coil', 'rigid'], {default: 'coil'}),
    }),
    build(p) {
        const reach = p.reach ?? 0.12, drop = p.drop ?? 0, lod = p.lod
        if (!(reach >= 0.08 && reach <= 0.6)) throw new Error('reach must be 0.08 to 0.6 m')
        const hy = -drop, kx = reach - 0.06 // the knuckle: the hub's inboard end
        const shells: Shell[] = [sidePlate(0.8 * U, 0.8 * U, 0.02, lod, 'mount')]
        // hub: a barrel and a flange, its face at x = reach
        shells.push(xCylinder([[0, kx - 0.01], [0.042, kx - 0.01], [0.042, reach - 0.009], [0.07, reach - 0.009], [0.07, reach], [0, reach]], lod, [0, hy, 0], 'hub'))
        if ((p.suspension ?? 'coil') === 'rigid') {
            shells.push(tube([[0.035, 0, 0], [kx, hy, 0]], 0.03, lod, 'arms')) // starts a radius out, so its tilted end stays off the mount face
        } else {
            const lowerOut: Vec3 = [kx, hy - 0.035, 0], upperOut: Vec3 = [kx, hy + 0.035, 0]
            for (const z of [-0.06, 0.06]) {
                shells.push(tube([[0.015, -0.07, z], [kx - 0.01, hy - 0.035, z * 0.3]], 0.012, lod, 'arms'))
                shells.push(tube([[0.015, 0.03, z], [kx - 0.01, hy + 0.035, z * 0.3]], 0.01, lod, 'arms'))
            }
            shells.push(tube([lowerOut, [kx + 0.02, hy - 0.035, 0]], 0.018, lod, 'arms'), tube([upperOut, [kx + 0.02, hy + 0.035, 0]], 0.016, lod, 'arms'))
            // coil-over: from the lower arm near the knuckle up to the top of the mount plate
            const bot: Vec3 = [Math.max(0.05, kx - 0.03), hy - 0.03, 0], top: Vec3 = [0.035, 0.1, 0]
            const len = Math.hypot(top[0] - bot[0], top[1] - bot[1])
            if (len > 0.08) {
                const w: Vec3 = [(top[0] - bot[0]) / len, (top[1] - bot[1]) / len, 0]
                const at = (t: number): Vec3 => [bot[0] + w[0] * len * t, bot[1] + w[1] * len * t, 0]
                shells.push(tube([at(0), at(0.55)], 0.02, lod, 'strut'), tube([at(0.45), at(1)], 0.009, lod, 'strut'))
                shells.push(tube([at(0.94), at(1)], 0.034, lod, 'strut'), tube([at(0.12), at(0.17)], 0.034, lod, 'strut'))
                if (pick(lod, [true, true, false])) {
                    const turns = Math.max(3, Math.round(len / 0.03))
                    shells.push(swept(helix(at(0.17), at(0.94), 0.03, turns, pick(lod, [16, 10, 6])), circle(0.0055, pick(lod, [8, 6, 4])), {group: 'spring'}))
                }
            }
        }
        return result(shells, {mount: anchor([0, 0, 0], [-1, 0, 0]), hub: anchor([reach, hy, 0], [1, 0, 0])}, 35)
    },
    connectors: p => [
        cellConnector('mount', [0, 0, 0], [-1, 0, 0], [0, 1, 0]),
        {name: 'axle', position: [p.reach ?? 0.12, -(p.drop ?? 0), 0], normal: [1, 0, 0], up: [0, 1, 0], kind: 'axle', size: HUB},
    ],
}

// ---- fork

export interface ForkParams {size?: string, drop?: number, cells?: number, lod?: number}

/**
 * A wheel fork for one wheel on the centre line (a tail or nose wheel, a trike's front): a top plate that snaps under a
 * bottom face (`py-<a>-0`, 1 or 2 cells, so it centres under 1 or 2 cells), two legs, and an axle (`axle`, `4x100`) on
 * the left leg placed so the wheel for tyre `size` runs centred under the plate, its centre `drop` below.
 */
export const fork: KitPartDefinition<ForkParams> = {
    id: 'kit/vehicle/fork',
    title: 'Wheel fork (centre-line wheel)',
    tags: ['vehicle', 'kit', 'fork', 'tail wheel', 'nose wheel', 'caster', 'landing gear'],
    params: schema({
        size: str('Tyre size of the wheel it carries. Default 145/80R10.', undefined, {default: '145/80R10'}),
        drop: num('Wheel centre below the plate, metres. Default the tyre radius + 0.08.'),
        cells: int('Plate width in cells, 1 or 2. Default 1.', {minimum: 1, maximum: 2, default: 1}),
    }),
    build(p) {
        const t = parseTyre(p.size ?? '145/80R10'), {centre, Ro} = wheelLayout(t), lod = p.lod
        const n = cells('cells', p.cells, 1, 2), drop = p.drop ?? Ro + 0.08
        if (drop < Ro + 0.04) throw new Error(`drop must be at least the tyre radius + 0.04 (${(Ro + 0.04).toFixed(3)} m)`)
        const xl = -(centre + 0.014), xr = centre + 0.012 // leg centre lines: the left one on the hub face, the right clear of the tyre
        const crownY = -0.05
        const shells: Shell[] = [
            {...roundedBox(n * U * 0.8, 0.02, U * 0.8, 0.005, lod, -0.02), group: 'plate'},
            {...translate(roundedBox(xr - xl + 0.05, 0.04, 0.07, 0.01, lod, crownY - 0.02), [(xl + xr) / 2, 0, 0]), group: 'crown'},
            {...translate(revolved([[0, 0], [0.025, 0], [0.025, 0.04], [0, 0.04]], pick(lod, [16, 10, 6])), [0, crownY, 0]), group: 'crown'},
        ]
        for (const x of [xl, xr]) shells.push(tube([[x, crownY, 0], [x, -drop - 0.025, 0]], 0.014, lod, 'legs'))
        shells.push(xCylinder([[0, xl - 0.012], [0.012, xl - 0.012], [0.012, xr + 0.012], [0, xr + 0.012]], lod, [0, -drop, 0], 'axle'))
        return result(shells, {top: anchor([0, 0, 0], [0, 1, 0]), axle: anchor([-centre, -drop, 0], [1, 0, 0])}, 35)
    },
    connectors(p) {
        const t = parseTyre(p.size ?? '145/80R10'), {centre, Ro} = wheelLayout(t), n = cells('cells', p.cells, 1, 2)
        const out: Connector[] = boxConnectors(n, 1, 1, {faces: ['py'], y0: -U})
        out.push({name: 'axle', position: [-centre, -(p.drop ?? Ro + 0.08), 0], normal: [1, 0, 0], up: [0, 1, 0], kind: 'axle', size: HUB})
        return out
    },
}

// ---- seat

export interface SeatParams {lean?: number, lod?: number}

/** A bucket seat on a 2 x 2 cell footprint (`ny-<a>-<b>`), facing +z: cushion, bolsters, reclined back, headrest. */
export const seat: KitPartDefinition<SeatParams> = {
    id: 'kit/vehicle/seat',
    title: 'Seat (bucket, 2 x 2 cells)',
    tags: ['vehicle', 'kit', 'seat', 'interior', 'cockpit'],
    params: schema({lean: num('Back recline from vertical, degrees. Default 15.', {default: 15})}),
    build(p) {
        const lod = p.lod, lean = -(p.lean ?? 15) * Math.PI / 180
        const back = (s: Shell, z0: number) => translate(rotateX(s, lean), [0, 0.1, z0])
        const zb = -0.2
        const shells: Shell[] = [
            {...roundedBox(0.4, 0.05, 0.4, 0.01, lod), group: 'base'},
            {...roundedBox(0.46, 0.08, 0.44, 0.03, lod, 0.05), group: 'cushion'},
            ...[-1, 1].map(s => ({...translate(roundedBox(0.07, 0.06, 0.4, 0.025, lod, 0.11), [s * 0.2, 0, 0.01]), group: 'bolsters'})),
            {...back(roundedBox(0.46, 0.62, 0.08, 0.03, lod), zb), group: 'back'},
            ...[-1, 1].map(s => ({...back(translate(roundedBox(0.07, 0.5, 0.1, 0.025, lod), [s * 0.205, 0.04, 0.045]), zb), group: 'bolsters'})),
            {...back(roundedBox(0.26, 0.16, 0.08, 0.03, lod, 0.66), zb), group: 'headrest'},
        ]
        return result(shells, {base: anchor([0, 0, 0], [0, -1, 0]), hip: anchor([0, 0.13, -0.1], [0, 1, 0])}, 35)
    },
    connectors: () => boxConnectors(2, 1, 2, {faces: ['ny']}),
}

// ---- steering wheel

export interface SteeringParams {cells?: number, diameter?: number, column?: number, tilt?: number, lod?: number}

/**
 * A steering wheel on a column that rises from a floor plate (`ny-<a>-0`, 1 or 2 cells) and leans back towards the
 * driver (-z) by `tilt` from vertical; the wheel is square to the column, three spokes.
 */
export const steering: KitPartDefinition<SteeringParams> = {
    id: 'kit/vehicle/steering-wheel',
    title: 'Steering wheel on a column',
    tags: ['vehicle', 'kit', 'steering wheel', 'column', 'control', 'interior', 'yoke'],
    params: schema({
        cells: int('Floor plate width in cells, 1 or 2 (2 centres the column between two cells). Default 1.', {minimum: 1, maximum: 2, default: 1}),
        diameter: num('Wheel outer diameter, metres. Default 0.36.', {default: 0.36}),
        column: num('Column length from the plate to the hub, metres. Default 0.55.', {default: 0.55}),
        tilt: num('Column lean back from vertical, degrees. Default 40.', {default: 40}),
    }),
    build(p) {
        const lod = p.lod, n = cells('cells', p.cells, 1, 2)
        const R = (p.diameter ?? 0.36) / 2, L = p.column ?? 0.55, tilt = (p.tilt ?? 40) * Math.PI / 180
        if (!(R > 0.05) || !(L > 0.1)) throw new Error('diameter must be over 0.1 m and column over 0.1 m')
        const dir: Vec3 = [0, Math.cos(tilt), -Math.sin(tilt)]
        const c: Vec3 = [0, 0.02 + dir[1] * L, dir[2] * L]
        const rt = 0.016
        // the wheel built round +y at the origin, then turned onto the column and moved to its end
        const ring: Pt[] = circle(rt, pick(lod, [10, 8, 6])).map(([a, b]) => [R - rt + a, b] as Pt)
        const torus = {...revolved(ring, pick(lod, [40, 24, 12])), group: 'rim'}
        const local: Shell[] = [torus, {...revolved([[0, -0.03], [0.045, -0.03], [0.045, 0.02], [0.03, 0.035], [0, 0.035]], pick(lod, [20, 12, 8])), group: 'hub'}]
        for (const d of [[1, 0, 0], [-1, 0, 0], [0, 0, -1]] as Vec3[]) local.push(tube([[d[0] * 0.03, 0, d[2] * 0.03], [d[0] * (R - rt), -0.012, d[2] * (R - rt)]], 0.011, lod, 'spokes'))
        const wheel = local.map(s => ({...translate(rotateX(s, -tilt), c), group: s.group}))
        const shells: Shell[] = [
            {...roundedBox(n * U * 0.8, 0.02, U * 0.6, 0.005, lod), group: 'plate'},
            tube([[0, 0.015, 0], [c[0] - dir[0] * 0.03, c[1] - dir[1] * 0.03, c[2] - dir[2] * 0.03]], 0.02, lod, 'column'),
            ...wheel,
        ]
        return result(shells, {base: anchor([0, 0, 0], [0, -1, 0]), wheel: anchor(c, dir)}, 35)
    },
    connectors: p => boxConnectors(cells('cells', p.cells, 1, 2), 1, 1, {faces: ['ny']}),
}

// ---- engine

export interface EngineParams {cylinders?: number, d?: number, lod?: number}

/**
 * An inline engine on a 2 x d cell footprint (`ny-<a>-<b>`): oil pan, block, head and a ribbed valve cover, intake
 * runners to a plenum on the right (+x), exhaust headers to a collector on the left, a pulley at the front and an
 * output shaft (`shaft`, axle `prop-shaft`) out of the front (+z) for a propeller or a fan.
 */
export const engine: KitPartDefinition<EngineParams> = {
    id: 'kit/vehicle/engine',
    title: 'Engine (inline, 2 x d cells)',
    tags: ['vehicle', 'kit', 'engine', 'motor', 'inline', 'powertrain'],
    params: schema({
        cylinders: int('Cylinders in line, 1 to 8. Default 4.', {minimum: 1, maximum: 8, default: 4}),
        d: int('Footprint length in cells (z). Default 3.', {minimum: 2, default: 3}),
    }),
    build(p) {
        const lod = p.lod, n = Math.round(p.cylinders ?? 4), d = cells('d', p.d, 3)
        if (n < 1 || n > 8) throw new Error('cylinders must be 1 to 8')
        const L = d * U, pitch = 0.095
        if (n * pitch + 0.16 > L) throw new Error(`${n} cylinders need a footprint of at least ${Math.ceil((n * pitch + 0.16) / U)} cells`)
        const zc = (i: number) => (i - (n - 1) / 2) * pitch - 0.02
        const shells: Shell[] = [
            {...roundedBox(0.3, 0.1, L - 0.14, 0.02, lod), group: 'block'},
            {...roundedBox(0.4, 0.21, L - 0.1, 0.015, lod, 0.08), group: 'block'},
            {...roundedBox(0.36, 0.08, L - 0.12, 0.01, lod, 0.28), group: 'head'},
            {...roundedBox(0.28, 0.06, L - 0.16, 0.025, lod, 0.355), group: 'cover'},
            {...translate(roundedBox(0.38, 0.3, 0.05, 0.015, lod, 0.04), [0, 0, -L / 2 + 0.045]), group: 'block'}, // bell housing
            {...translate(roundedBox(0.26, 0.24, 0.04, 0.015, lod, 0.05), [0, 0, L / 2 - 0.07]), group: 'block'}, // timing cover
        ]
        if (pick(lod, [true, true, false])) for (let i = 0; i < n; i++) shells.push({...translate(roundedBox(0.3, 0.012, 0.02, 0.004, lod, 0.405), [0, 0, zc(i)]), group: 'cover'})
        // the front: pulley and the output shaft along +z
        const zf = L / 2 - 0.05
        const zCyl = (prof: Pt[], group: string): Shell => ({...translate(rotateX(revolved(prof, pick(lod, [28, 18, 10])), Math.PI / 2), [0, 0.15, 0]), group})
        shells.push(zCyl([[0, zf], [0.075, zf], [0.075, zf + 0.012], [0.06, zf + 0.018], [0.075, zf + 0.024], [0.075, zf + 0.035], [0, zf + 0.035]], 'pulley'))
        shells.push(zCyl([[0, zf + 0.03], [0.03, zf + 0.03], [0.03, L / 2 + 0.04], [0, L / 2 + 0.04]], 'shaft'))
        // intake: runners from the head's right side up into a plenum; exhaust: headers down to a collector
        const r = 0.017, bend = pick(lod, [6, 3, 1])
        const plenum = {...translate(roundedBox(0.07, 0.08, n * pitch + 0.02, 0.02, lod, 0.43), [0.2, 0, zc((n - 1) / 2)]), group: 'intake'}
        shells.push(plenum)
        for (let i = 0; i < n; i++) {
            const z = zc(i)
            shells.push(tube(filletPath([[0.17, 0.32, z], [0.23, 0.33, z], [0.22, 0.46, z]], 0.03, bend), r, lod, 'intake'))
            shells.push(tube(filletPath([[-0.17, 0.32, z], [-0.22, 0.3, z], [-0.22, 0.14, zc(0) - 0.08]], 0.05, bend), r, lod, 'exhaust'))
        }
        shells.push(tube([[-0.22, 0.14, zc(0) - 0.06], [-0.22, 0.14, -L / 2 - 0.03]], 0.026, lod, 'exhaust'))
        return result(shells, {base: anchor([0, 0, 0], [0, -1, 0]), shaft: anchor([0, 0.15, L / 2 + 0.04], [0, 0, 1])}, 35)
    },
    connectors(p) {
        const d = cells('d', p.d, 3)
        const out: Connector[] = boxConnectors(2, 1, d, {faces: ['ny']})
        out.push({name: 'shaft', position: [0, 0.15, d * U / 2 + 0.04], normal: [0, 0, 1], up: [0, 1, 0], kind: 'axle', size: PROP_SHAFT})
        return out
    },
}

// ---- roll bar

export interface RollBarParams {w?: number, height?: number, d?: number, brace?: boolean, lod?: number}

/**
 * A roll hoop of bent tube: feet on cells 0 and w - 1 of a row (`ny-0-0`, `ny-<w-1>-0`), up `height`, across, with
 * true bends and an optional diagonal brace.
 */
export const rollBar: KitPartDefinition<RollBarParams> = {
    id: 'kit/vehicle/roll-bar',
    title: 'Roll bar (tube hoop)',
    tags: ['vehicle', 'kit', 'roll bar', 'roll cage', 'hoop', 'tube'],
    params: schema({
        w: int('Cells from foot to foot, counting both. Default 4.', {minimum: 2, default: 4}),
        height: num('Height over the feet, metres. Default 0.9.', {default: 0.9}),
        d: num('Tube diameter, metres. Default 0.045.', {default: 0.045}),
        brace: bool('A diagonal brace across the hoop. Default true.', {default: true}),
    }),
    build(p) {
        const w = cells('w', p.w, 4), H = p.height ?? 0.9, d = p.d ?? 0.045, lod = p.lod
        if (w < 2) throw new Error('w must be at least 2')
        if (!(H > 0.2)) throw new Error('height must be over 0.2 m')
        const x0 = -(w - 1) * U / 2, x1 = -x0
        const path = filletPath([[x0, 0.012, 0], [x0, H, 0], [x1, H, 0], [x1, 0.012, 0]], Math.min(0.18, (x1 - x0) / 3), pick(lod, [8, 4, 2]))
        const shells: Shell[] = [tube(path, d / 2, lod, 'hoop')]
        for (const x of [x0, x1]) shells.push({...translate(roundedBox(0.14, 0.015, 0.14, 0.004, lod), [x, 0, 0]), group: 'feet'})
        if (p.brace ?? true) shells.push(tube([[x0 + d * 0.3, 0.15, 0], [x1 - d * 0.3, H - 0.2, 0]], d * 0.4, lod, 'brace'))
        return result(shells, {top: anchor([0, H, 0], [0, 1, 0])}, 35)
    },
    connectors(p) {
        const w = cells('w', p.w, 4)
        return boxConnectors(w, 1, 1, {faces: ['ny'], keep: (_f, a) => a === 0 || a === w - 1})
    },
}
