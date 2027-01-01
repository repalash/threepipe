import {Body, Box, RevoluteJoint, Vec2, World} from 'planck'
import type {PartData} from './vehicle.js'

/** Collision categories: the car uses the default (1); the ground chains and the bridge planks have their own. */
export const CAT_CAR = 0x0001
export const CAT_PLANK = 0x0002
export const CAT_GROUND = 0x0004

export interface BridgeOptions {
    /** Plank length along the track, metres (the planks are fitted to the span, this is the target). */
    plank: number
    /** Plank thickness, metres. */
    thickness: number
    /** Mass of one plank, kg. */
    mass: number
    /** Sag of the middle at rest, as a fraction of the span. */
    sag: number
    friction: number
}

export const BRIDGE: BridgeOptions = {plank: 1.0, thickness: 0.16, mass: 18, sag: 0.025, friction: 0.9}

/**
 * A plank bridge over a gap, as in Prime Peaks and Hill Climb Racing: a chain of plank bodies joined end to end by
 * revolute joints, the two end planks pinned to the lips. The planks hang on a shallow parabola at rest (a little
 * slack, so the chain sags instead of fighting its joints) and give under the car. They collide with the car only
 * (not with the ground chains or with each other) and count as ground for the wheels and the driver's head.
 */
export class Bridge {
    readonly planks: Body[] = []
    /** Length of each plank, metres (they differ a little along the sag). */
    readonly lengths: number[] = []
    private readonly _anchor: Body

    constructor(readonly world: World, readonly x0: number, readonly y0: number, readonly x1: number, readonly y1: number, readonly o: BridgeOptions = BRIDGE) {
        const span = x1 - x0
        const n = Math.max(2, Math.round(span / o.plank))
        // joint points on the parabola; the plank centre line lies half a thickness below the road surface
        const pts: {x: number, y: number}[] = []
        for (let i = 0; i <= n; i++) {
            const t = i / n
            pts.push({x: x0 + span * t, y: y0 + (y1 - y0) * t - 4 * o.sag * span * t * (1 - t) - o.thickness / 2})
        }
        this._anchor = world.createBody({type: 'static'})
        let prev: Body = this._anchor
        for (let i = 0; i < n; i++) {
            const a = pts[i], b = pts[i + 1]
            const len = Math.hypot(b.x - a.x, b.y - a.y)
            const body = world.createBody({
                type: 'dynamic', position: Vec2((a.x + b.x) / 2, (a.y + b.y) / 2), angle: Math.atan2(b.y - a.y, b.x - a.x),
                linearDamping: 0.1, angularDamping: 0.6,
            })
            body.createFixture(new Box(len / 2, o.thickness / 2), {
                density: o.mass / (len * o.thickness), friction: o.friction,
                filterCategoryBits: CAT_PLANK, filterMaskBits: CAT_CAR,
                userData: {kind: 'ground'} as PartData,
            } as any)
            world.createJoint(new RevoluteJoint({collideConnected: false}, prev, body, Vec2(a.x, a.y)))
            this.planks.push(body)
            this.lengths.push(len)
            prev = body
        }
        world.createJoint(new RevoluteJoint({collideConnected: false}, prev, this._anchor, Vec2(pts[n].x, pts[n].y)))
    }

    destroy() {
        for (const b of this.planks) this.world.destroyBody(b)
        this.world.destroyBody(this._anchor)
        this.planks.length = 0
    }
}
