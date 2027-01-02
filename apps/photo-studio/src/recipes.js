import {makePlaces} from './places.js'
import {makeSources} from './sources.js'
// Dimensions are expressed relative to the measured long axis of the subject.
export function panel(name, angle, elevation, dist, w, h, ev, color = '#ffffff') {
    return {name, angle, elevation, dist, w, h, ev, color, on: true}
}
const key = (...p) => panel('Key', ...p),
    rim = (...p) => panel('Rim', ...p),
    fill = (...p) => panel('Fill', ...p)
function projector(pattern, angle, height, cone, roll, feather, ev, color, shift = 0) {
    return {...panel('Projector', angle, height, 2.15, 0.34, 0.34, ev, color), kind: 'spot', pattern, cone, roll, feather, shift}
}
export const rigs = [
    [
        'Sunbeam',
        '#dda87a',
        0.46,
        [
            panel('Strip key', -48, 34, 2.3, 0.72, 2.3, 0.6, '#fff2dd'),
            rim(-130, 42, 2, 0.52, 1.4, 1.8, '#ffe2b7'),
            fill(56, 15, 2.1, 1, 1.5, -1.5),
        ],
    ],
    ['Soft wrap', '#dedfe2', 0.8, [key(-35, 33, 2.45, 2.7, 2, -1), fill(42, 18, 2, 1.4, 1.7, -2), rim(-169, 32, 2.2, 1.8, 0.6, -0.45)]],
    [
        'Dark field',
        '#262427',
        0.22,
        [
            panel('Edge L', -118, 8, 1.7, 0.29, 1.85, 1.4),
            panel('Edge R', 119, 10, 1.7, 0.38, 1.9, 1.2, '#fff2cc'),
            panel('Silk', 175, 70, 1.5, 1.2, 0.8, -0.6),
        ],
    ],
    [
        'Cool silver',
        '#b0c0d0',
        0.47,
        [key(48, 47, 2, 0.8, 1.65, 0.55, '#ddecff'), rim(-127, 19, 1.9, 0.42, 2, 1), fill(4, 6, 2, 0.5, 1.4, -2)],
    ],
    ['High key', '#ffffff', 1.17, [key(-75, 32, 2.15, 2, 2.6, -1), fill(65, 13, 2.2, 1, 2.3, -0.4), rim(176, 20, 1.9, 2.6, 2, 0.4)]],
    [
        'Hard cut',
        '#ce8c68',
        0.32,
        [key(53, 40, 2.65, 0.36, 0.75, 3, '#ffdfaf'), rim(-143, 20, 1.8, 0.5, 1.45, 0.6), fill(-35, 27, 2, 0.4, 1.8, -2)],
    ],
    [
        'Twin strips',
        '#55565b',
        0.42,
        [panel('Strip L', -63, 14, 2, 0.42, 1.96, 1.2), panel('Strip R', 63, 14, 2, 0.42, 1.96, 1.1), rim(160, 51, 2, 1.5, 1.7, 0)],
    ],
    [
        'Blue hour',
        '#364063',
        0.26,
        [key(-50, 10, 1.8, 0.7, 2, 1, '#86b8ff'), rim(97, 23, 1.65, 0.7, 1.8, 0.6, '#ffa48b'), fill(-142, 49, 1.9, 1, 1, 1.2, '#9293ff')],
    ],
    ['Porcelain', '#efdfcc', 0.82, [key(12, 68, 1.6, 2.3, 1.6, -1.3), fill(-76, 7, 1.35, 0.78, 1.4, -0.6), rim(146, 22, 2.1, 1, 1.2, 0.2)]],
    ['Silhouette', '#82828a', 0.12, [key(-137, 12, 1.5, 0.23, 1.87, 1.7), rim(136, 10, 1.7, 0.32, 2.18, 1.6)]],
    [
        'Window',
        '#d5d1cc',
        0.68,
        [
            panel('Window', -64, 34, 2.6, 1.2, 2.1, 0.78, '#dfebff'),
            panel('Card', 82, 16, 1.5, 0.7, 1.2, -0.7),
            rim(137, 31, 1.7, 0.3, 1.55, 0.6),
        ],
    ],
    [
        'Warm dusk',
        '#d58466',
        0.4,
        [
            key(32, 22, 2, 0.72, 1.48, 0.4, '#ffcc9e'),
            rim(-130, 12, 1.5, 1.16, 1.2, 1.3, '#ff9e5a'),
            fill(5, 55, 2.6, 1.2, 1.3, -1, '#cddeff'),
        ],
    ],
    [
        'Overhead silk',
        '#a5a1a0',
        0.36,
        [
            panel('Overhead', 0, 86, 1.65, 1.98, 0.84, 0.1),
            panel('Driver strip', -75, 21, 2, 0.2, 1.15, 0.7),
            rim(116, 22, 1.8, 0.3, 1.4, 1.5),
        ],
    ],
    [
        'Night drive',
        '#161930',
        0.15,
        [
            panel('Roof strip', 65, 72, 1.56, 2.5, 0.35, 1.4, '#e4e8ff'),
            rim(129, 5, 2, 0.12, 0.86, 2.8, '#ff402f'),
            fill(-57, 5, 1.3, 0.45, 0.86, 0.8, '#4f85ff'),
        ],
    ],
    ['Butterfly', '#b4a39c', 0.55, [key(0, 46, 1.8, 1.5, 1.45, -0.46), fill(12, -7, 1.6, 1.1, 0.4, -0.92), rim(159, 40, 2, 0.5, 1.4, 1)]],
    ['Crosslight', '#403c42', 0.28, [key(35, 34, 1.75, 1.24, 1.1, 0, '#ffe1c9'), rim(-125, 30, 1.65, 0.5, 2, 0.64, '#b8d2ff')]],
    [
        'Grand tour',
        '#898487',
        0.25,
        [
            panel('Ceiling silk', -86, 86, 0.645, 1.35, 0.68, -0.83, '#fff1de'),
            panel('Nose', -6, 15, 1.02, 0.13, 0.64, 0.95, '#ffdfbf'),
            rim(-132, 18, 1.15, 0.68, 0.09, 2.15, '#ffdaa9'),
            panel('Sill', 151, 13, 0.96, 0.14, 0.61, 1.34),
        ],
    ],
    [
        'Dial study',
        '#453934',
        0.54,
        [key(-42, 48, 1.9, 0.6, 1.3, -0.14, '#ffe8bc'), rim(107, 18, 1.3, 0.24, 1.45, 0.4), fill(-121, 24, 1.5, 0.42, 1.5, 0.45)],
    ],
    [
        'Rembrandt',
        '#685549',
        0.21,
        [
            key(-28, 32, 1.54, 1.3, 1.2, -0.32, '#ffe8d5'),
            fill(63, 15, 1.8, 1.35, 1.4, -2.6, '#ccdfff'),
            rim(139, 31, 1.57, 0.37, 1.27, 0.72, '#ffe6c6'),
        ],
    ],
    [
        'Showroom',
        '#c7c5c3',
        0.36,
        [
            panel('Raft', 22, 79, 1.2, 1.16, 1.14, -0.4),
            panel('Rail', -72, 18, 1.14, 0.94, 0.13, 0.7),
            panel('Rear', 148, 26, 1.45, 0.53, 1.1, 0.35),
            fill(4, 1, 1.8, 0.68, 0.38, -1.25),
        ],
    ],
    [
        'Venetian',
        '#bd845e',
        0.15,
        [
            projector(3, -21, 26, 37, -28, 0.024, 3.12, '#ffe1b1'),
            rim(138, 20, 1.7, 0.28, 1.6, 0.9, '#ffc395'),
            fill(46, 12, 2, 0.94, 1.5, -2, '#dfe2ff'),
        ],
    ],
    [
        'North window',
        '#9eabb9',
        0.32,
        [
            projector(2, -31, 29, 33, 12, 0.038, 3.32, '#e3efff', 0.31),
            rim(128, 20, 1.65, 0.36, 1.7, 0.64, '#fff6e9'),
            fill(56, 5, 1.7, 1.2, 1.6, -2.6),
        ],
    ],
    [
        'Pool of light',
        '#a78173',
        0.11,
        [
            projector(1, -28, 55, 24, 0, 0.31, 3.56, '#ffdcbb'),
            rim(110, 12, 1.62, 0.19, 1.66, 1.4, '#ffbc88'),
            fill(-155, 34, 2, 1.2, 0.32, 0.45, '#bacdff'),
        ],
    ],
    [
        'Prism cut',
        '#635467',
        0.18,
        [
            projector(4, 14, 19, 42, 32, 0.035, 3.5, '#f1e1ff'),
            rim(107, 13, 1.6, 0.23, 1.74, 1.55, '#ffa268'),
            fill(-97, 17, 1.7, 0.41, 1.61, 0.98, '#93abff'),
        ],
    ],
    [
        'Double slit',
        '#745660',
        0.17,
        [
            projector(5, -17, 15, 34, -46, 0.035, 3.28, '#ffd8b6'),
            rim(124, 20, 1.72, 0.21, 1.7, 1.18, '#ffd9ac'),
            fill(-100, 40, 2, 1, 1, -1, '#a5c6ff'),
        ],
    ],
    [
        'Gridded key',
        '#817c7c',
        0.21,
        [
            {...key(-36, 29, 1.56, 1, 1.1, 0.45, '#ffe3d4'), pattern: 6, cone: 27},
            rim(131, 29, 1.88, 0.19, 1.7, 1.57, '#b1ceff'),
            fill(64, 10, 1.86, 0.89, 1.5, -3),
        ],
    ],
]
// Named emitters are independent. Long axes follow the modifier's local X axis.
const strip = (name, angle, elevation, dist, w, h, ev, color, roll = 0, kind = 'panel') => ({
    ...panel(name, angle, elevation, dist, w, h, ev, color),
    roll,
    kind,
})
const silk = (a, e, d, w, h, ev, c) => strip('Overhead silk', a, e, d, w, h, ev, c, 0, 'silk')
const octa = (a, e, d, w, ev, c) => strip('Octa', a, e, d, w, w, ev, c, 0, 'octa')
const ice = '#cde2ff',
    cream = '#ffdfb9',
    white = '#fffefa',
    blue = '#6697ff',
    amber = '#ff884d'
const settings = new Map()
function rig(title, bg, ambient, lighting, exposure, sheen, surface = 'auto', textureAmount = 0.55, bounce = 0.14) {
    settings.set(rigs.length, {exposure, sheen, surface, textureAmount, bounce})
    rigs.push([title, bg, ambient, lighting])
}
// 26–29 • automotive
rig(
    'Sculpted GT',
    '#696f7d',
    0.31,
    [
        silk(-88, 85, 0.74, 1.57, 0.56, -1.12, white),
        strip('Hood sweep', -31, 22, 1.09, 0.16, 0.68, 0.47, ice, -20),
        strip('Shoulder', -136, 21, 1.14, 0.88, 0.084, 1.69, cream, -9),
        strip('Rocker', 149, 8, 1.13, 0.13, 0.52, 1.06, ice),
        strip('Wheels', 68, 6, 1.3, 0.72, 0.14, -0.62, white),
        strip('Roofline', -82, 34, 1.2, 1.18, 0.062, 0.94, white),
    ],
    -0.48,
    0.38,
    'concrete',
    0.29
)
rig(
    'Cobalt tunnel',
    '#171d33',
    0.15,
    [
        silk(90, 82, 0.88, 1.4, 0.16, 0.65, ice),
        strip('Portal L', -106, 14, 1.08, 1.17, 0.069, 1.6, blue),
        strip('Portal R', 106, 14, 1.08, 1.17, 0.069, 0.38, blue),
        strip('Tail', 166, 8, 0.97, 0.16, 0.53, 2.19, '#ff493c'),
        strip('Headlight', -15, 6, 1.07, 0.06, 0.61, 2.05, white),
        fill(36, 27, 1.3, 0.85, 0.35, -1.46, ice),
    ],
    -0.26,
    0.68,
    'bench',
    0.28
)
rig(
    'White hangar',
    '#e3e6e9',
    0.57,
    [
        silk(88, 84, 0.97, 1.44, 0.87, -1.48),
        strip('Side wall', -98, 16, 1.3, 1.39, 0.32, -0.49, ice),
        strip('Rear wall', 176, 18, 1.21, 1.12, 0.44, -0.46, white),
        strip('Wheel wash', 69, 12, 1.31, 1.14, 0.33, -1.16),
        strip('Fender', -22, 24, 1.32, 0.16, 0.76, 0.83, cream, 18),
    ],
    -0.43,
    0.17,
    'paper',
    0.14
)
rig(
    'Copper horizon',
    '#a46648',
    0.22,
    [
        strip('Sunset', -129, 6, 1.09, 1.35, 0.15, 1.65, amber),
        silk(84, 76, 1.08, 1.43, 0.66, -1.22, cream),
        strip('Nose', -18, 9, 1.16, 0.12, 0.77, 1.16, white),
        strip('Rear flare', 127, 26, 1.12, 0.67, 0.08, 1.9, cream, -24),
        strip('Lower door', 71, 4, 1.4, 0.96, 0.27, -0.56, ice),
    ],
    -0.46,
    0.42,
    'concrete',
    0.34
)
// 30–33 • polished metals and enamel
rig(
    'Atelier teal',
    '#304042',
    0.46,
    [
        strip('West silk', -54, 39, 1.58, 0.72, 1.44, -0.59, cream, -12, 'softbox'),
        strip('Crystal line', -12, 26, 1.42, 0.16, 1.43, -1.68, white, 24),
        strip('Crown', 99, 8, 1.27, 0.21, 1.39, 0.33, white),
        strip('Bracelet', -133, 15, 1.37, 0.28, 1.5, 0.48, ice),
        silk(7, 79, 1.53, 1.44, 0.49, -0.42, white),
        fill(45, 7, 1.72, 1.14, 0.68, -2.46, ice),
    ],
    -0.37,
    0.38,
    'bench',
    0.32
)
rig(
    'Pearl sweep',
    '#e2d6c8',
    0.68,
    [
        octa(-37, 31, 1.96, 1.48, -0.88, white),
        strip('Fine edge', -103, 12, 1.26, 0.17, 1.22, 0.68, cream),
        silk(-5, 78, 1.36, 1.38, 0.42, -0.64),
        strip('Cool edge', 122, 19, 1.51, 0.28, 1.57, 0.59, ice),
        fill(44, 12, 1.71, 1.16, 0.69, -1.58),
    ],
    -0.38,
    0.24,
    'silk',
    0.23
)
rig(
    'Black ceramic',
    '#17171b',
    0.19,
    [
        strip('Blade', -64, 14, 1.31, 0.12, 1.63, 1.45, white, -22),
        strip('Reverse', 141, 24, 1.49, 0.24, 1.2, 1.48, ice),
        strip('Lip', -142, 37, 1.26, 0.77, 0.086, 1.57, cream, 14),
        silk(0, 78, 1.63, 1.25, 0.31, -0.47),
        strip('Dial', -23, 5, 1.72, 0.71, 0.91, -1.69, white),
    ],
    -0.18,
    0.51,
    'rubber',
    0.22
)
rig(
    'Amber facets',
    '#674634',
    0.31,
    [
        strip('Lustre', -50, 21, 1.32, 0.35, 1.13, 0.18, cream),
        strip('Rim', 125, 29, 1.46, 0.15, 1.22, 1.47, amber),
        strip('Kicker', -144, 12, 1.31, 0.18, 1.52, 0.6, ice),
        projector(1, 31, 48, 25, -15, 0.35, 2.72, cream),
        silk(0, 81, 1.42, 1.23, 0.58, -1.32),
    ],
    -0.25,
    0.39,
    'walnut',
    0.24
)
// 34–36 • shoes and soft goods
rig(
    'Trackside',
    '#c8c3b9',
    0.49,
    [
        strip('Upper', -58, 35, 1.98, 1.48, 0.94, -0.21, white, -27, 'softbox'),
        strip('Knit rake', 84, 13, 1.46, 0.28, 1.68, 0.02, cream),
        strip('Heel', -146, 14, 1.43, 0.26, 1.32, 0.46, ice),
        silk(43, 78, 1.8, 1.34, 0.64, -0.84),
        strip('Tread', -5, 6, 1.55, 1.35, 0.19, -1.25, ice),
    ],
    -0.39,
    0.08,
    'concrete',
    0.55
)
rig(
    'Afterburn',
    '#53352f',
    0.21,
    [
        projector(4, -9, 25, 55, 31, 0.12, 3.56, cream),
        strip('Amber edge', -129, 22, 1.5, 0.49, 1.5, 0.66, amber),
        strip('Ice edge', 123, 37, 1.46, 0.28, 1.4, 0.87, ice),
        octa(-35, 39, 1.83, 1.18, -1.61, white),
    ],
    -0.3,
    0.17,
    'rubber',
    0.43
)
rig(
    'Cool catalog',
    '#bfcbd7',
    0.68,
    [
        silk(-72, 82, 1.74, 1.72, 1.03, -1.32, ice),
        octa(-28, 32, 1.85, 1.53, -0.73, white),
        strip('Seam', 124, 16, 1.52, 0.31, 1.61, 0.36, white),
        fill(63, 15, 1.53, 1.04, 0.74, -1.62),
    ],
    -0.48,
    0.18,
    'paper',
    0.2
)
// 37–39 • skin and sculpture
rig(
    'Sculptor',
    '#7d6a62',
    0.23,
    [
        octa(-27, 31, 1.63, 1.28, -0.41, '#ffe7d2'),
        strip('Shoulder', 138, 22, 1.58, 0.29, 1.13, 0.41, cream),
        strip('Crown', -155, 47, 1.74, 1.13, 0.35, 0.15, ice),
        fill(62, 14, 1.82, 1.26, 1.45, -2.62, ice),
    ],
    -0.92,
    0,
    'paper',
    0.35,
    0.09
)
rig(
    'Beauty dish',
    '#c9b9b1',
    0.46,
    [
        octa(12, 36, 1.52, 1.06, -0.31, white),
        strip('Chin card', 9, -6, 1.23, 1.22, 0.36, -1.37, cream),
        strip('Left ear', -122, 17, 1.87, 0.31, 1.34, 0.17, ice),
        strip('Right ear', 139, 19, 1.86, 0.29, 1.31, 0.13, white),
    ],
    -0.97,
    0,
    'paper',
    0.13
)
rig(
    'Two gels',
    '#29223f',
    0.15,
    [
        octa(-28, 21, 1.92, 1.13, -0.04, '#ffe1d4'),
        strip('Ultraviolet', 108, 14, 1.49, 0.57, 1.42, 0.21, '#aa72ff'),
        strip('Cyan', -126, 21, 1.61, 0.37, 1.48, 0.62, '#5eddff'),
        silk(64, 82, 1.56, 0.93, 0.3, -0.66, ice),
    ],
    -0.75,
    0,
    'paper',
    0.32
)
// 40–41 • fragrance and jewellery
rig(
    'Glass contour',
    '#715541',
    0.3,
    [
        strip('Left line', -112, 6, 1.34, 0.18, 1.61, 0.87, cream),
        strip('Right line', 117, 12, 1.27, 0.12, 1.68, 0.75, white),
        strip('Label', -22, 26, 1.81, 0.71, 0.86, -0.98, white),
        strip('Through glass', 175, 6, 1.28, 0.52, 1.02, 0.21, cream),
        silk(-7, 83, 1.47, 1.22, 0.48, -0.36),
        strip('Cap', 67, 34, 1.37, 0.19, 0.63, 0.34, ice, -18),
    ],
    -0.45,
    0.58,
    'bench',
    0.15
)
rig(
    'Eight facets',
    '#413f48',
    0.28,
    [
        ...Array.from({length: 7}, (_, i) =>
            strip(
                'Facet ' + (i + 1),
                [-150, -105, -58, -16, 39, 94, 145][i],
                [18, 38, 12, 41, 26, 9, 43][i],
                1.5,
                0.12,
                i % 2 ? 0.84 : 1.29,
                [0.87, 0.63, 0.55, -0.72, 0.24, 1.08, 0.63][i],
                [cream, white, ice, white, cream, white, ice][i],
                i % 2 ? 27 : -14
            )
        ),
        silk(-64, 84, 1.43, 1.13, 0.56, -1.19),
    ],
    -0.32,
    0.42,
    'aluminium',
    0.18
)
/** The first of the ten scenes of motivated lighting (sources.js), in the order of its `ids` */
export const SOURCES_AT = rigs.length
makeSources(panel, rig)
/** The first of the walk-in studios (places.js), in the order of `placeIDs` */
export const PLACES_AT = rigs.length
makePlaces(panel, rig, settings, () => rigs.length - 1)
export const recommended = {
    aster: [0, 40, 20, 21, 22, 23, 24, 25],
    car: [26, 27, 28, 29, 16, 19, 13, 12, 9, 6],
    watch: [30, 31, 32, 33, 41, 17, 2, 6, 13, 9, 3],
    digital: [17, 30, 32, 33, 31, 2],
    portrait: [37, 38, 39, 18, 25, 20, 21, 23, 7],
    shoe: [34, 35, 36, 28, 1, 20, 21, 7, 23, 22],
    ring: [2, 41, 33, 32, 31, 40, 17, 22, 24, 9, 6, 13, 3],
}
export const BUILT_IN = rigs.length
const added = new Map()
// A lighting preset from outside the app, the person's own or the catalog's: the rig's index. `info`: its key (one rig per
// key), where it comes from ('mine' or 'catalog') and its drive item or its credit.
export function addRig(lighting, info) {
    const known = [...added].find(([, a]) => a.info.key === info.key)?.[0]
    const i = known ?? rigs.length
    let title = lighting.title,
        n = 2
    while (rigs.some((r, j) => j !== i && r[0] === title)) title = lighting.title.slice(0, 54).trim() + ' (' + n++ + ')' // a title has up to 60 characters (setup.js)
    rigs[i] = [title, lighting.bg, lighting.ambient, lighting.lamps]
    added.set(i, {lighting: {...structuredClone(lighting), title}, info})
    return i
}
export const rigInfo = i => added.get(i)?.info
// Out of the lists; shots that use it keep their own copy of the lights
export function removeRig(i) {
    if (added.has(i)) added.get(i).info.removed = true
}
export const listed = i => !added.get(i)?.info.removed
export function recipe(i) {
    if (added.has(i)) return structuredClone(added.get(i).lighting)
    const [title, bg, ambient, lamps] = rigs[i]
    return {
        title,
        bg,
        ambient,
        surface: 'auto',
        textureScale: 1,
        textureAmount: 0.78,
        bounce: i >= 20 ? 0.39 : 0.18,
        lamps: structuredClone(lamps),
        exposure: i === 18 ? -0.96 : i === 16 ? -0.44 : 0,
        solo: -1,
        shadow: true,
        room: 'studio',
        sheen: i === 2 ? 0.76 : i === 6 ? 0.34 : i === 16 ? 0.27 : i === 17 ? 0.49 : i === 18 ? 0 : 0.12,
        beam: i === 0 ? 1 : i === 5 ? 0.58 : i === 10 ? 0.94 : 0,
        tilt: i === 10 ? -30 : 22,
        ...settings.get(i),
    }
}
