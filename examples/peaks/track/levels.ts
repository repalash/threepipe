import {Feature, FixedProfile, Knot, LogSpec, PlaceSpec, RootSpec, ViewSpec, WaterSpec} from './profile.js'
import {CoinRow, FixedItems} from './items.js'
import {WAY_HOME} from './wayHome.js'
import {LOG_BRIDGE} from '../forest/bridge.js'

/**
 * A fixed level, hand-authored like Prime Peaks' stages: the profile as knots (x, y in metres; `sharp` for a lip or
 * a wall edge), coins in rows, fuel cans, checkpoints and a finish. The game's modes are a few fixed levels and the
 * endless procedural track (track/procedural.ts); a level is one object of this type.
 */
export interface LevelDef {
    id: string
    name: string
    /** Biome id (biomes/). */
    biome: string
    knots: Knot[]
    startX: number
    finishX: number
    coins: CoinRow[]
    fuel: number[]
    checkpoints?: number[]
    /** Named stretches for scenery (no trees in a chasm, logs on bumps). */
    features?: Feature[]
    /** Logs to drive on, roots across the track, streams and puddles, and the models placed along it. */
    logs?: LogSpec[]
    roots?: RootSpec[]
    water?: WaterSpec[]
    places?: PlaceSpec[]
    /** The camera's framing from x on (blended between). */
    views?: ViewSpec[]
    blurb?: string
}

/** Builds the profile and items of a level. */
export function loadLevel(def: LevelDef) {
    const profile = new FixedProfile(def)
    const items = new FixedItems(profile, {coins: def.coins, fuel: def.fuel, checkpoints: def.checkpoints})
    return {profile, items}
}

const k = (x: number, y: number, sharp?: boolean): Knot => ({x, y, sharp})

/**
 * Meadow Run: a short first level of about 700 m. Rolling hills to learn the throttle, a row of bumps, a kicker
 * with an arc of coins, a long climb that needs a run-up, a checkpoint, a plank bridge over a ravine, a chasm to
 * jump, and a downhill to the finish flag.
 */
export const MEADOW_RUN: LevelDef = {
    id: 'meadow',
    name: 'Meadow Run',
    biome: 'forest',
    knots: [
        k(-60, 14), k(-44, 3, true), k(-40, 0), k(30, 0),
        // rolling hills
        k(55, 4), k(80, 1.5), k(105, 6), k(130, 2), k(150, 3),
        // bumps
        k(153, 3.5), k(155.5, 3), k(158, 3.6), k(160.5, 3), k(163, 3.7), k(165.5, 3), k(168, 3.6), k(170.5, 3), k(185, 3.2),
        // kicker and drop
        k(200, 3), k(205, 4), k(209, 6, true), k(211, 5.7, true), k(224, 1.5), k(240, 1),
        // valley, then a long climb in steps
        k(262, -3), k(282, -2.5), k(300, 6), k(306, 7), k(324, 16), k(330, 16.5), k(348, 25), k(360, 25.5),
        // plateau, checkpoint, rolling top
        k(380, 26), k(400, 28), k(408, 27.4),
        // a ravine with a plank bridge
        k(411, 27.2, true), k(411.6, 19, true), k(425.4, 18.6, true), k(426, 27.0, true), k(430, 26.9),
        k(440, 27),
        // chasm with a kicker before it
        k(458, 27), k(462, 27.6), k(465, 28.6, true), k(465.6, 28.4, true), k(466.1, 16, true), k(472.5, 16.3, true), k(473, 27.4, true), k(473.8, 27.3, true),
        k(490, 26),
        // the run down to the finish
        k(510, 20), k(530, 17), k(550, 10), k(575, 8), k(600, 3), k(625, 2), k(650, 4), k(680, 2),
        k(700, 2), k(720, 2), k(728, 8, true), k(732, 20),
    ],
    startX: 0,
    finishX: 690,
    coins: [
        {x: 40, n: 8, value: 5},
        {x: 96, n: 10, value: 5, rows: 2},
        {x: 172, n: 8, value: 25},
        {x: 212, n: 9, value: 25, dy: 2.2, arc: 1.6, spacing: 1.2},
        {x: 300, n: 6, value: 25, rows: 2},
        {x: 384, n: 12, value: 25, rows: 3},
        {x: 466, n: 6, value: 100, dy: 2.4, arc: 1.2, spacing: 1.1},
        {x: 520, n: 10, value: 25, rows: 2},
        {x: 610, n: 12, value: 100},
    ],
    fuel: [180, 410, 600],
    checkpoints: [375],
    features: [
        {kind: 'start', x0: -60, x1: 30},
        {kind: 'hill', x0: 30, x1: 150},
        {kind: 'bumps', x0: 150, x1: 185},
        {kind: 'jump', x0: 195, x1: 240},
        {kind: 'climb', x0: 282, x1: 360},
        {kind: 'chasm', x0: 409, x1: 428},
        {kind: 'bridge', x0: 411, x1: 426},
        {kind: 'chasm', x0: 455, x1: 490},
        {kind: 'descent', x0: 490, x1: 680},
        {kind: 'finish', x0: 680, x1: 732},
    ],
}

export const LEVELS: Record<string, LevelDef> = {[WAY_HOME.id]: WAY_HOME, [LOG_BRIDGE.id]: LOG_BRIDGE, [MEADOW_RUN.id]: MEADOW_RUN}
