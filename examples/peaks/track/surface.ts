import {rng} from './procedural.js'

/**
 * A stage's own rules (after Hill Climb Racing's stages, each with its own feel): gravity, the grip and bounce of its
 * ground, drag (mud), and patches of a different surface along the track (ice on the alpine pass, oil slicks in the
 * oil field, mud in the farmland) that the physics and the road's paint both read from `patchAt`.
 */
export interface StageRules {
    /** A short line for the menu and the loading screen. */
    label: string
    /** m/s^2 (default 9.8). */
    gravity?: number
    /** Ground friction (default 0.9; Box2D mixes it with the tyres' as sqrt(a * b)). */
    friction?: number
    restitution?: number
    /** Linear damping of the car's bodies (mud, thick air), 1/s. */
    drag?: number
    patches?: PatchSpec
}

export interface PatchSpec {
    kind: 'ice' | 'oil' | 'mud'
    /** Metres between patches (a range) and their length (a range). */
    every: [number, number]
    length: [number, number]
    friction: number
    /** Road tint (linear multiplier) and how glossy the patch looks (0..1, for the paint). */
    tint: [number, number, number]
}

export interface Patch {x0: number, x1: number, spec: PatchSpec}

/** The patches of a stage: deterministic in (seed, x), cached per block of 1 km. */
export class Surface {
    private _blocks = new Map<number, Patch[]>()

    constructor(readonly rules: StageRules | undefined, readonly seed: number, readonly startX = 0) {}

    /** Patches overlapping [x0, x1]. */
    patches(x0: number, x1: number): Patch[] {
        const p = this.rules?.patches
        if (!p) return []
        const out: Patch[] = []
        for (let b = Math.floor(x0 / 1000) - 1; b <= Math.floor(x1 / 1000); b++) {
            for (const q of this._block(b, p)) if (q.x1 > x0 && q.x0 < x1) out.push(q)
        }
        return out
    }

    patchAt(x: number): Patch | undefined {
        return this.patches(x, x)[0]
    }

    /** Ground friction at x. */
    frictionAt(x: number) {
        return this.patchAt(x)?.spec.friction ?? this.rules?.friction ?? 0.9
    }

    private _block(b: number, p: PatchSpec) {
        let list = this._blocks.get(b)
        if (list) return list
        list = []
        const r = rng(this.seed * 7907 + b * 31337 + 11)
        let x = b * 1000 + p.every[0] * r()
        while (x < (b + 1) * 1000) {
            const len = p.length[0] + (p.length[1] - p.length[0]) * r()
            // none on the run-up (the first 150 m)
            if (x > this.startX + 150) list.push({x0: x, x1: x + len, spec: p})
            x += len + p.every[0] + (p.every[1] - p.every[0]) * r()
        }
        this._blocks.set(b, list)
        return list
    }
}
