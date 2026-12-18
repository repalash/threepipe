/**
 * The liquid engine: a thrust plate at the top (the stack node), a mount (a V truss round a gimbal post, or a conical
 * thrust frame), an injector dome, a cylindrical combustion chamber, a converging cone and a throat, and an 80 % Rao
 * bell to the exit. The chamber and bell are one hollow wall, so the bell is open and its inside visible.
 *
 * Proportions: the exit diameter is 84 % of the class diameter (the bell fits under the stage), the throat follows
 * from the area ratio (`expansion`), the chamber is a contraction ratio of 3 and as long as it is wide, and the wall
 * is 1.2 % of the class diameter thick. The bell contour is the Rao TOP approximation (see profiles.ts).
 */

import type {Vec3} from '../../types'
import {circle, hollowLoft, pick, place, PLAN_Y, Pt, Shell, translate} from '../../std/geom'
import {anchor, num, result, schema, str} from '../../std/schema'
import type {KitPartDefinition} from '../connect'
import {raoNozzle} from './profiles'
import {around, classDiameter, lathe, offsetCurve, rod, SIZE_NAMES, stackTop, turnTo} from './shared'

export interface EngineParams {
    size?: string
    /** Exit area over throat area. */
    expansion?: number
    mount?: 'truss' | 'cone'
    /** Exit diameter, metres; default 0.84 x the class diameter. */
    exitDiameter?: number
    lod?: number
}

export interface EngineLayout {
    D: number
    Rt: number
    Re: number
    Rc: number
    /** Wall thickness. */
    t: number
    /** Inner wall `[r, y]` from the chamber top down to the exit (y = 0). */
    wall: Pt[]
    yChamberTop: number
    yDomeTop: number
    yPlate: number
    /** Overall height: the exit at y = 0, the top of the thrust plate (the stack node) at H. */
    H: number
    thetaN: number
    thetaE: number
    bellLength: number
}

/** The engine's dimensions for a class and area ratio, at a level of detail (the curve sampling only). */
export function engineLayout(size: string | undefined, expansion = 16, exitDiameter?: number, lod?: number): EngineLayout {
    const D = classDiameter(size)
    const eps = Math.max(2, expansion)
    const Re = Math.min(exitDiameter ?? 0.84 * D, 0.94 * D) / 2
    const Rt = Re / Math.sqrt(eps)
    const Rc = Rt * Math.sqrt(3)
    const t = 0.012 * D
    const noz = raoNozzle(Rt, eps, Rc, {arc: pick(lod, [6, 3, 2]), bell: pick(lod, [16, 8, 4])})
    const Lc = 2 * Rc
    const y = (x: number) => noz.length - x
    const yChamberTop = y(noz.xChamber - Lc)
    const wall: Pt[] = [[Rc, yChamberTop], ...noz.points.map(([x, r]) => [r, y(x)] as Pt)]
    wall[wall.length - 1] = [Re, 0]
    const hd = 0.5 * Rc
    const yDomeTop = yChamberTop + hd
    const yPlate = yDomeTop + 0.12 * D
    const H = yPlate + 0.03 * D
    return {D, Rt, Re, Rc, t, wall, yChamberTop, yDomeTop, yPlate, H, thetaN: noz.thetaN, thetaE: noz.thetaE, bellLength: noz.length}
}

function annulus(r0: number, r1: number, y0: number, y1: number, seg: number, group: string): Shell {
    return hollowLoft([place(circle(r1, seg), PLAN_Y, y0), place(circle(r1, seg), PLAN_Y, y1)], [place(circle(r0, seg), PLAN_Y, y0), place(circle(r0, seg), PLAN_Y, y1)], group)
}

export const engine: KitPartDefinition<EngineParams> = {
    id: 'kit/rocket/engine',
    title: 'Liquid rocket engine (80 % bell)',
    tags: ['rocket', 'engine', 'nozzle', 'bell', 'thruster', 'kit'],
    params: schema({
        size: str('Diameter class of the thrust plate and stack node. Default 1.6m.', SIZE_NAMES),
        expansion: num('Nozzle area ratio (exit / throat): about 10 to 20 for a first stage, 40 to 50 for a vacuum stage. Default 16.', {minimum: 2}),
        mount: str('truss (V struts round a gimbal post) or cone (a conical thrust frame). Default truss.', ['truss', 'cone']),
        exitDiameter: num('Exit diameter, metres. Default 0.84 x the class diameter.'),
    }),
    build(p) {
        const L = engineLayout(p.size, p.expansion, p.exitDiameter, p.lod)
        const {D, Rc, t, wall, yChamberTop: yct, yDomeTop, yPlate, H} = L
        const seg = pick(p.lod, [48, 24, 14]), small = pick(p.lod, [16, 10, 6])
        // chamber and bell: dome over the chamber, the outer wall down to the lip, the inner wall back up to the injector face
        const outer = offsetCurve(wall, t)
        outer[outer.length - 1] = [L.Re + t / Math.cos(L.thetaE * Math.PI / 180), 0]
        const nd = pick(p.lod, [6, 3, 2])
        const dome: Pt[] = []
        for (let k = 1; k < nd; k++) { const a = k / nd * Math.PI / 2; dome.push([(Rc + t) * Math.sin(a), yct + (yDomeTop - yct) * Math.cos(a)]) }
        const inner = wall.slice(1).reverse()
        const body: Pt[] = [[0, yDomeTop], ...dome, ...outer, ...inner, [Rc, yct - t], [0, yct - t]]
        const shells: Shell[] = [lathe(body, seg, 'bell')]
        // thrust plate (the stack face) with a chamfered top edge
        const Rp = 0.47 * D, c = 0.006 * D
        shells.push(lathe([[0, yPlate], [Rp, yPlate], [Rp, H - c], [Rp - c, H], [0, H]], seg, 'plate'))
        // collar round the chamber top: the mount's lower ring
        const rw = 0.03 * D + 0.15 * Rc
        shells.push(annulus(Rc + t * 0.5, Rc + t + rw, yct - 0.6 * rw, yct, seg, 'mount'))
        if ((p.mount ?? 'truss') === 'cone') {
            shells.push(lathe([[0, yct], [Rc + t + rw, yct], [0.4 * D, yPlate], [0, yPlate]], seg, 'mount'))
        } else {
            // gimbal post from the dome to the plate, and a V truss from the plate to the collar
            const rg = Math.max(0.35 * Rc, 0.03 * D)
            shells.push(lathe([[0, yDomeTop - 0.1 * Rc], [rg, yDomeTop - 0.1 * Rc], [rg, yPlate], [0, yPlate]], small, 'mount'))
            shells.push(lathe([[0, (yDomeTop + yPlate) / 2 - 0.4 * rg], [rg * 1.5, (yDomeTop + yPlate) / 2 - 0.4 * rg], [rg * 1.5, (yDomeTop + yPlate) / 2 + 0.4 * rg], [0, (yDomeTop + yPlate) / 2 + 0.4 * rg]], small, 'mount'))
            const n = pick(p.lod, [4, 3, 3]), rr = 0.011 * D, rTop = 0.34 * D, rBot = Rc + t + rw * 0.6
            const at = (r: number, a: number, y: number): Vec3 => { const d = around(a); return [d[0] * r, y, d[2] * r] }
            for (let j = 0; j < n; j++) {
                const top = at(rTop, 2 * Math.PI * j / n, yPlate)
                for (const s of [-0.5, 0.5]) shells.push(rod(top, at(rBot, 2 * Math.PI * (j + s) / n, yct), rr, pick(p.lod, [10, 6, 4]), 'mount'))
            }
        }
        if ((p.lod ?? 0) < 2) {
            // turbopump beside the chamber, its discharge duct into the dome
            const rp = Math.max(0.4 * Rc, 0.04 * D), hp = Math.min(3 * rp, yPlate - yct)
            const a = p.mount === 'cone' ? 0 : Math.PI / pick(p.lod, [4, 3, 3]) / 2, d = around(a)
            const cx = Rc + t + rw + rp * 1.1, top = yPlate - 0.01 * D
            const pump = lathe([[0, top - hp], [rp * 0.7, top - hp], [rp, top - hp + 0.3 * rp], [rp, top], [0, top]], small, 'pump')
            shells.push(turnTo(translate(pump, [cx, 0, 0]), a))
            const yd = top - hp * 0.5
            shells.push(rod([d[0] * cx, yd, d[2] * cx], [d[0] * Rc * 0.3, Math.min(yd, yDomeTop - 0.05 * Rc), d[2] * Rc * 0.3], 0.35 * rp, small, 'pump'))
        }
        return result(shells, {
            top: anchor([0, H, 0], [0, 1, 0]),
            exit: anchor([0, 0, 0], [0, -1, 0]),
            throat: anchor([0, L.bellLength, 0], [0, -1, 0]),
        }, 40)
    },
    connectors: p => [stackTop(engineLayout(p.size, p.expansion, p.exitDiameter).H, p.size ?? '1.6m')],
}
