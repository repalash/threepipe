import {forest} from './stage.js'
import type {Biome} from '../biomes/types.js'
import type {LevelDef} from '../track/levels.js'

/** Where the pictures' origin (the middle of the stream, tools/bridge/scene.py) lies on the track. */
const AT = 40

/** The log bridge, as the concept art peaks-concept-forest-log-bridge: the forest rendered offline, the truck live. */
export const bridgeStage: Biome = {
    ...forest,
    id: 'bridge',
    name: 'The Log Bridge',
    painted: {url: 'https://files.threepipe.org/a/30a5bf3cbdcce222/', at: [AT, 0]},
    look: {
        ...forest.look,
        fill: 2.3,
        backgroundIntensity: 0,
        // the light of the pictures: behind the track on the right, soft
        sun: {azimuth: -51, elevation: 37, intensity: 9, kelvin: 5200},
        exposure: 1.15,
        fog: {color: '#55603f', density: 0.0001},
        grade: {shadows: [1, 1, 1], highlights: [1, 1, 1], saturation: 1},
        plugins: {...forest.look.plugins, bloom: {threshold: 1.6, intensity: 0.08}},
    },
    real: {
        car: 'pickup',
        camera: {fov: 28.1, pitch: 5.73, width: 33, carAt: 0.36, lookUp: 0, zoomOut: 0},
        focus: {sharp: 7, range: 60, near: 1, far: 0.55},
        window: [10, 10],
        shafts: {color: '#ffe9b8', strength: 0.13},
        mud: 0.1,
        frame: {x: [AT - 8, AT + 9], y: 3.75, tallest: 20},
    },
    scatter: [],
    softGround: false,
    credits: 'The Log Bridge: rendered with Blender from Poly Haven scans (CC0) and TreeGen Studio ferns (MIT).',
}

const k = (x: number, y: number) => ({x: AT + x, y})
export const LOG_BRIDGE: LevelDef = {
    id: 'bridge',
    name: 'The Log Bridge',
    blurb: 'One stretch of forest, the new look',
    biome: 'bridge',
    startX: AT - 25,
    finishX: AT + 25,
    // the land of the pictures at the road, and a wall out of view at each end
    knots: [k(-46, 16), k(-40, 6.4), k(-34, 5.94), k(-30, 5.94), k(-26, 6.0), k(-22, 5.9), k(-18, 5.72), k(-15, 5.27), k(-12, 4.85), k(-10, 3.87), k(-8, 2.76), k(-6, 0.4), k(-4, -0.84), k(0, -0.84), k(4, -0.87), k(7, -0.47), k(9, 2.16), k(11, 4.08), k(13, 5.73), k(16, 7.31), k(18, 8.21),
        k(20, 8.98), k(22, 9.47), k(25, 9.91), k(28, 10.24), k(32, 10.55), k(36, 10.65), k(42, 12), k(46, 20)],
    logs: [{r: 0.95, pts: ([[-13.0, 4.72], [-10.6, 4.12], [-8.3, 3.62], [-5.9, 3.13], [-3.5, 2.63], [-1.2, 2.21], [1.2, 1.88], [3.4, 1.91], [5.3, 2.64], [7.2, 3.98], [9.1, 5.46], [11.1, 6.96], [13.4, 8.13], [15.9, 8.88], [18.3, 9.28], [20.8, 9.48], [22.5, 9.52]] as [number, number][]).map(([x, y]) => [AT + x, y])}],
    places: [],
    coins: [],
    fuel: [],
    checkpoints: [],
    features: [{kind: 'start', x0: AT - 46, x1: AT - 14}, {kind: 'chasm', x0: AT - 12, x1: AT + 18}],
}
