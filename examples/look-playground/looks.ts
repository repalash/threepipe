import {type Role, ROLES} from './models.js'
import type {ShapeStyle} from './shapes.js'

// Looks as data. A look is one choice in each of nine layers; a preset is nine choices with a name. The layers and their
// codes are those of the Visual Styles guide (website/guide/visual-styles.md), with two changes: the games fix the layout,
// so its place is taken by the set (what stands around), and colour is a layer of its own, apart from the surface. Motion
// is new: how things move is as much of a look as how they are lit.
//
// Nothing here draws. shapes.ts, shade.ts, picture.ts and stage.ts each read their own layers.

export interface Option {id: string, code: string, name: string, note: string}

// ── 1 set ────────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface SetOption extends Option {
    fills: string
    /** nothing around the board but the paper it lies on */
    bare?: boolean
    /** how much of the land is grown over (0..1), and whether a stream runs before it */
    grass?: number
    water?: boolean
    /** the land lies this far below: the game is played on a roof */
    deep?: number
    /** how much larger the trees are */
    tall?: number
}
export const SETS: SetOption[] = [
    {id: 'glade', code: 'glade', name: 'Glade', note: 'A clearing by a stream, thick wood behind, flowers close to the lens', fills: 'glade', grass: 1, water: true, tall: 1.7},
    {id: 'garden', code: 'garden', name: 'Garden', note: 'Round trees, bushes, flowers, soft hills', fills: 'garden', grass: 1},
    {id: 'village', code: 'village', name: 'Village', note: 'Small houses with steep roofs between trees', fills: 'village', grass: 1},
    {id: 'desert', code: 'desert', name: 'Desert', note: 'Cacti, rocks, flat-topped mountains', fills: 'desert'},
    {id: 'coast', code: 'coast', name: 'Coast', note: 'Palms, rocks, a few houses', fills: 'coast', grass: 0.7},
    {id: 'city', code: 'city', name: 'City', note: 'On the roofs: towers below and around, a skyline', fills: 'city', deep: 11, tall: 1},
    {id: 'forest', code: 'forest', name: 'Forest', note: 'Pines, stumps, snowy peaks', fills: 'forest', grass: 0.8},
    {id: 'table', code: 'bare', name: 'Table top', note: 'Only the board, on plain paper: no land, no sky', fills: 'garden', bare: true},
]

// ── 2 view ───────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface ViewOption extends Option {
    /** degrees: round, down, and the lens; for a side-on game and for a board */
    side: [number, number, number], board: [number, number, number]
    /** behind the one who plays */
    behind?: boolean
}
export const VIEWS: ViewOption[] = [
    {id: 'front', code: 'V7', name: 'Side on', note: 'The game as it was first drawn. A board is seen from low in front', side: [0, 7, 26], board: [0, 34, 30]},
    {id: 'high', code: 'V3', name: 'High angle', note: 'Looking down, with a normal lens', side: [18, 24, 34], board: [0, 54, 32]},
    {id: 'iso', code: 'V4', name: 'Isometric', note: 'From a corner with a very long lens: far things stay as big as near ones', side: [32, 28, 4], board: [38, 42, 4]},
    {id: 'top', code: 'V5', name: 'Top down', note: 'Straight down on a board; steep on a side-on game', side: [0, 46, 24], board: [0, 86, 24]},
    {id: 'diorama', code: 'V6', name: 'Diorama', note: 'A long lens from above, made for strong blur: a small model on a table', side: [0, 12, 16], board: [22, 46, 14]},
    {id: 'behind', code: 'V2', name: 'Behind', note: 'Over the shoulder of the one who plays. Up runs on, down goes back', side: [0, 15, 58], board: [0, 27, 58], behind: true},
]

// ── 3 shape ──────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface ShapeOption extends Option, ShapeStyle {
    /** points snap to a coarse grid of the screen, so edges shiver: this many steps down its height */
    snap?: number
}
export const SHAPES: ShapeOption[] = [
    {id: 'tidy', code: 'S2', name: 'Tidy real', note: 'Real things tidied up: smooth, with a small bevel that catches light', round: 22, bevel: 0.045, steps: 2, fine: 26, leaves: 0.125, grass: {blades: 700, tall: 0.24, wide: 0.011, flowers: 3}},
    {id: 'puffy', code: 'S3', name: 'Puffy', note: 'Everything a little too thick, every corner soft', round: 24, bevel: 0.24, steps: 4, puff: 0.16, fine: 26, leaves: 0.22, grass: {blades: 300, tall: 0.24, wide: 0.022, flowers: 4}},
    {id: 'handmade', code: 'S3', name: 'Hand-cut', note: 'Nothing quite straight, as if cut with a knife', round: 14, bevel: 0.1, steps: 2, jitter: 0.055, puff: 0.06, fine: 20, leaves: 0.17, grass: {blades: 460, tall: 0.23, wide: 0.014, flowers: 4}},
    {id: 'facets', code: 'S4', name: 'Low poly', note: 'Few, visible, flat faces', round: 7, bevel: 0, steps: 0, jitter: 0.03, facet: true, fine: 8},
    {id: 'retro', code: 'S5', name: 'Retro low poly', note: 'Very few faces, shaded smooth over the corners; points shiver as they move', round: 6, bevel: 0, steps: 0, snap: 200, fine: 7},
    {id: 'blocks', code: 'S6', name: 'Plain blocks', note: 'Boxes only, sharp corners', round: 16, bevel: 0, steps: 0, blocky: true, fine: 0},
    {id: 'solids', code: 'S6', name: 'Clean solids', note: 'Balls, boxes and tubes with sharp rims', round: 32, bevel: 0, steps: 0, fine: 0},
    {id: 'smooth', code: 'S3', name: 'Smooth cartoon', note: 'One soft piece each, clean outlines, no leaves and no blades', round: 28, bevel: 0.05, steps: 3, puff: 0.05, fine: 30},
    {id: 'voxels', code: 'voxel', name: 'Voxels', note: 'All of it from small cubes', round: 8, bevel: 0, steps: 0, voxel: 0.11, fine: 0},
]

// ── 4 surface ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** What shade.ts can do to a surface, each from 0 (nothing) to 1 */
export interface Surface {
    /** the light in steps instead of a slope: how many, and how soft between them (0.5: a slope again) */
    toon: number, bands: number, soft: number
    /** no light at all; `face` then darkens sides against tops */
    flat: number, face: number
    facet: number
    /** brush patches, a warmer top and a cooler foot */
    paint: number
    /** few large stains, as a tiny texture stretched wide */
    blotch: number
    /** square texels a tile (0: none) */
    texels: number
    /** photographs of real grass, soil, brick, wood and stone */
    scan: number
    /** fibres and grain of paper */
    paper: number
    /** all of one fill, the palette's paper */
    mono: number
    /** along edges: lighter (above 0) or darker (below) */
    edge: number
    /** each thing its own shade */
    vary: number
    /** lines of light along the edges */
    neon: number
    rim: number
    /** thumb marks */
    prints: number
    /** dots where a toon's light ends, as printed; a highlight with a hard edge */
    dots: number, shine: number
    /** ink along the edges of parts: their width in pixels at 1080 high */
    ink: number
    rough: number, metal: number
}
const PLAIN: Surface = {toon: 0, bands: 2, soft: 0.03, flat: 0, face: 0, facet: 0, paint: 0, blotch: 0, texels: 0, scan: 0, paper: 0, mono: 0, edge: 0, vary: 0.15, neon: 0, rim: 0, prints: 0, dots: 0, shine: 0, ink: 0, rough: 0.7, metal: 0}
export interface SurfaceOption extends Option {surface: Surface}
const surface = (id: string, code: string, name: string, note: string, s: Partial<Surface>): SurfaceOption => ({id, code, name, note, surface: {...PLAIN, ...s}})
export const SURFACES: SurfaceOption[] = [
    surface('flat', 'M1', 'Flat colour', 'One colour a side; shadows still fall', {toon: 1, bands: 1, soft: 0.02, flat: 0.35, face: 0.16, vary: 0.05, ink: 0.9}),
    surface('cel', 'M2', 'Cel, two steps', 'Lit or not lit, with a hard edge between', {toon: 1, bands: 1, soft: 0.012, rim: 0.3, vary: 0, dots: 0.8, shine: 1, ink: 2, face: 0.1}),
    surface('cel3', 'M2', 'Cel, soft', 'Three steps with soft edges', {toon: 1, bands: 3, soft: 0.14, rim: 0.2, vary: 0.08}),
    surface('inked', 'M8', 'Inked edges', 'Plain light and dark, with a line on every edge', {rough: 1, vary: 0.1, ink: 1.6}),
    surface('faceted', 'M3', 'Faceted', 'Each face its own shade', {facet: 1, vary: 0.45, rough: 0.9}),
    surface('painted', 'M4', 'Hand-painted', 'Brush patches, light edges, a warm top and a cool foot', {paint: 1, edge: 0.55, vary: 0.5, rough: 0.86}),
    surface('clean', 'M5', 'Clean plaster', 'Even colour, no wear', {rough: 0.65, vary: 0.04}),
    surface('plastic', 'M5', 'Toy plastic', 'Smooth and shiny, with soft reflections of the sky', {rough: 0.2, vary: 0.04, rim: 0.15}),
    surface('clay', 'M5', 'Modelling clay', 'Dull, with thumb marks', {rough: 0.95, prints: 1, vary: 0.3, edge: 0.15}),
    surface('wet', 'M5', 'Wet and shiny', 'Dark and polished: lamps and sky show in it', {rough: 0.16, metal: 0.25, vary: 0.2, neon: 0.45}),
    surface('scanned', 'M6', 'Scanned', 'Photographs of real grass, soil, brick, wood and stone', {scan: 1, vary: 0.5, rough: 0.88, edge: 0.18}),
    surface('pixels', 'M7', 'Pixel texture', 'Sixteen square dots to a tile', {texels: 16, vary: 0.2, rough: 1, edge: -0.35}),
    surface('stretched', 'M7', 'Stretched texture', 'A tiny blurred texture over a large face, painted corners', {blotch: 1, paint: 0.25, vary: 0.35, rough: 1}),
    surface('cutout', 'M1', 'Cut paper', 'Flat sheets with fibres in them and shadows between', {toon: 1, bands: 1, soft: 0.2, flat: 0.25, paper: 1, vary: 0.3, face: 0.1}),
    surface('drawn', 'M8', 'Line only', 'One fill for all of it; the lines do the work', {toon: 1, bands: 1, soft: 0.02, flat: 0.8, mono: 1, vary: 0, face: 0.05}),
    surface('neon', 'M8', 'Lines of light', 'Dark faces with glowing edges', {neon: 1, rough: 0.3, metal: 0.2, vary: 0}),
]

// ── 5 palette ────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface PaletteOption extends Option {
    colours: Record<Role, string>
    /** the lines' colour, and the page's where there is no land or sky */
    ink: string, paper: string
    /** the day's sky, overhead and at the horizon (else the light's own) */
    sky?: [string, string]
}
/** What every palette has beside its own: the green snake and dinosaur everyone knows, water. A palette of few colours
 *  (`few`) takes them from its hero instead. A pipe has the leaves' greens in all of them */
const KNOWN: [Role, string][] = [['snake', '#58b83a'], ['snakeB', '#3f9438'], ['dino', '#6fae48'], ['dinoB', '#4c8440'], ['water', '#2f8fb8'], ['glass', '#4c78a8'], ['pipe', ''], ['pipeB', '']]
/** (where the green one would be lost on its ground) */
const OWN: Record<string, Partial<Record<Role, string>>> = {
    grey: {pickup: '#7a7a7a'}, white: {glass: '#6f9cc4'}, neon: {glass: '#16324c'},
    cartridge: {snake: '#f0b428', snakeB: '#c83c28'}, lantern: {pickup: '#383838', snake: '#2c2c2c', snakeB: '#4c4c4c'}}
const FEW = ['grey', 'lantern', 'white', 'neon', 'blueprint', 'news']
/** The colours in the order of ROLES, up to `lamp`:
 *  ground soil path pathB rim block | blockB stone leaf leafB trunk hero | heroB skin enemy enemyB hazard pickup | accent white dark far cloud lamp */
function palette(id: string, name: string, note: string, ink: string, paper: string, colours: string, sky?: [string, string]): PaletteOption {
    const list = colours.trim().split(/\s+/)
    const own = ROLES.slice(0, -KNOWN.length)
    if (list.length !== own.length) throw new Error(`Palette ${id} has ${list.length} colours, not ${own.length}`)
    return {id, code: 'P', name, note, ink: '#' + ink, paper: '#' + paper, sky, colours: {...Object.fromEntries(own.map((r, i) => [r, '#' + list[i]])), ...Object.fromEntries(KNOWN.map(([r, c]) => [r, r.startsWith('pipe') ? '#' + list[own.indexOf(r === 'pipe' ? 'leaf' : 'leafB')] : FEW.includes(id) ? '#' + list[own.indexOf(r === 'water' ? 'soil' : r === 'glass' ? 'dark' : r.endsWith('B') ? 'heroB' : 'hero')] : c])), ...OWN[id]} as Record<Role, string>}
}
export const PALETTES: PaletteOption[] = [
    palette('grey', 'Grey study', 'No colour: judge shape, light and contrast alone', '222222', 'e4e4e4', `
        9a9a9a 7a7a7a b8b8b8 adadad cfcfcf 9c9c9c  8c8c8c a6a6a6 868686 767676 6f6f6f 4a4a4a  383838 d8d8d8 5a5a5a c2c2c2 474747 f2f2f2  6a6a6a f4f4f4 222222 b0b0b0 f0f0f0 ffffff`),
    palette('emerald', 'Emerald and lilac', 'Emerald grass, warm earth, lilac stone, small pure accents', '2c2a3c', 'efe6f2', `
        4f9a4a 8a5c40 cf9a68 c08a5a efe2cc c4553c  a8664c 8c86a4 3f8f3e 2b7a55 8a6248 d8392c  2f5fc0 f6c9a0 d8503c f4dcb8 e0364f ffcf33  f27f66 fff6e6 2c2a3c 7fb59a ffffff ffd98a`, ['#3f8ae0', '#cfe6ff']),
    palette('white', 'White and one red', 'Almost everything white. Red only for what matters', '1d3a5c', 'ffffff', `
        d4dbe2 b8c4d0 eef1f4 d3dce5 f4f6f8 e4442c  c9d2da dfe5ea e4eaee d3dce3 aab6c2 e8231c  2c3e54 ffd9c0 34485c e6ebf0 ff7a00 ffc400  e8231c f4f6f8 3a4854 cfdeea ffffff ffe9a0`, ['#0b74d6', '#9fdcff']),
    palette('cartridge', 'Cartridge', 'Strong primary colours, a little muddy', '20182c', 'c8d8e8', `
        3f9a34 9a6432 68b83e 5cab38 c8a060 b85c30  a04c28 a89c90 3a8c3a 2c7440 7c5230 d83028  2848b0 f0b888 8c4c28 e0b888 e03040 f8c820  e84898 f8f0e0 281c18 6aa878 f8f8ff f8d870`, ['#3c78e0', '#a8d0f8']),
    palette('sunbaked', 'Sunbaked', 'Dry grass, asphalt, dusty walls, one teal', '1c1a22', 'd8c8ac', `
        a0965c 8c6848 8a8783 807d79 cbb692 b98860  a5744f a89c8c 627a42 4c6438 6d5441 b8392c  34507c c58c63 7c2f2a c8a888 d8542c f0b040  1f9aa8 ece2ce 24222a 9488ac f4e4d0 ffd08a`),
    palette('neon', 'Black, red and cyan', 'Nearly black, then red, cyan and a little gold', '05060a', '0b0c14', `
        1a1e30 12141f 4c5468 3a4254 16a8c4 a82438  341828 3a4258 0f4d55 123c58 2a2030 f2e52e  2c3650 e0a080 ff2348 d8c8c0 ff2348 ffc02e  12dcff a4b0cc 06070c 151a2a 2a2436 ffb468`),
    palette('juicy', 'Juicy', 'Bright greens, orange roofs, warm paths', '4a2c1a', 'fff2d8', `
        79c23e b5793f ecc684 e0b574 f6ecd6 f28a34  de6c26 d2c8b4 4fb038 38944a 9b6a3e e2392c  2a6cc8 ffd0a4 e2463a ffe2b8 e83048 ffd028  ff6fa0 fffaf0 3a2820 8ccc74 ffffff ffe08a`, ['#3aa0ee', '#c8ecff']),
    palette('harbour', 'Harbour', 'Teal sea and sky, and every house another colour', '24424a', 'bfe3dc', `
        74bdb5 5aa39f f6ead4 f3cdb6 f08a4b e4572e  f2b134 dcd6ca 6cab5c 4f9468 8a5a44 d7263d  2f5a9a ffd8b8 3a4f9a e8e0d0 d7263d f6c945  f47ca0 fff8ea 26343c 96cfc8 e4f4ef fff0b0`, ['#74bdb5', '#c4e6df']),
    palette('autumn', 'Autumn paper', 'Ochre, rust and a dusty blue on cream paper', '5a4232', 'efe2c6', `
        d9c48c a8825a cbb56a bfa75a d98e4a b5532f  9c4628 bcb3a0 cc7a2c a3582a 7a5236 b8402c  4c6c8c f0cfa8 5e7f90 dcd0b4 b5432f f0b83c  6f9fb0 fbf3e0 4a3a30 c9b98c fbf4e4 ffdf98`),
    palette('sage', 'Sage and cream', 'Mint and sage greens, cream stone, purple flowers', '4c4a56', 'f2ecdc', `
        9cbf82 927e66 e0d6bc d5c9aa f3ebd6 cc947c  b87e68 d8cfba 7db286 5d9a7a 8f7560 c4483c  52709c f3cfae c8705c ecdcc0 c4566a f2cf63  b48cdc fffaea 46424e accbb0 fffdf4 ffe6a4`, ['#8fc4d8', '#eef3dc']),
    palette('mud', 'Mud and oak', 'Grey-brown wood, dull greens, muddy roads: nothing prettified', '2a2620', 'c8c4b8', `
        6d7844 5c4836 7a6954 706049 8c7c66 8c6850  7a5843 8f8a80 576b3a 465930 6a5c4e 9c3a30  44566c cfa07c 5a4a3a b0a088 8c3028 c8a048  8a5a38 d8d0be 2a2622 8c9c9c d8dcdc f0d090`, ['#8fb0c8', '#dbe4e6']),
    palette('cartoon', 'Saturday morning', 'As bright as the screen goes', '1b1533', 'fff3c4', `
        84d43c 4a3a6c fbf6ee ffd23c ffd23c f0442c  8a2038 6a74c4 3cbc48 1f9c5c 9c5a34 ff3424  2456ee ffcf9c c8642c ffe6bc ff2860 ffd800  ff4fa8 ffffff 1b1533 a4dcff ffffff fff08a`, ['#0a4ae0', '#4aa4ff']),
    palette('plasticine', 'Plasticine', 'Soft mixed colours, none of them pure', '3a2e34', 'e8dcd0', `
        86b46a a8765a e4b878 d9aa6a ecd8c0 d47a5a  bc6448 b4a8a4 6aa45c 4e8c62 96684c cc4038  3f74b8 f0c098 c4524a ecc8a4 cc3c50 f0c040  e08898 f8efe0 3c3034 98bca4 f8f4ec ffe0a0`, ['#8cc0dc', '#e0eef0']),
    palette('toybox', 'Toy box', 'Red, blue, yellow, green, straight from the mould', '14161c', 'f4f4f0', `
        22a848 8a5a30 f6f6f2 e8e8e4 f8c810 e02820  b81c18 a8acb4 18a040 0c8038 8a5428 e02820  1c64d8 ffcc98 e02820 f8c810 ff7010 ffd010  ff5aa0 ffffff 14161c 58b8e8 ffffff fff0a0`, ['#48b0f0', '#d8f0ff']),
    palette('lantern', 'Lantern', 'Greys far apart, for few colours: what matters is nearly white or nearly black', '000000', '000000', `
        5a5a5a 4c4c4c b4b4b4 a4a4a4 c8c8c8 e0e0e0  3a3a3a 585858 767676 5e5e5e 6a6a6a f0f0f0  383838 ffffff 5c5c5c f4f4f4 cccccc f4f4f4  dcdcdc ffffff 101010 3c3c3c 303030 ffffff`),
    palette('blueprint', 'Blueprint', 'White lines on blue', 'e4eeff', '1d4f9f', `
        1d4f9f 1a4892 2458a8 2054a4 2a60b0 2c62b4  2860b0 2458a8 2a62b4 2458a8 2054a4 5a8ad0  4a7ac4 6a98dc 3a70c0 2c62b4 6a98dc 9cc0f4  7aa8e8 88b4f0 12386f 1f54a6 2458a8 cfe2ff`, ['#1d4f9f', '#1d4f9f']),
    palette('news', 'Ink on newsprint', 'Black ink, cream paper, one red', '17120f', 'f3e9d2', `
        e6d9b8 c8b48c f0e4c6 e4d6b2 f6ecd6 d8442c  b83420 cfc2a4 c8bc94 a89c74 8c7a5c d8342c  24201c f4dcb8 2f4f6f e8dcc0 d8342c f2b82c  2f7f8f fdf6e4 1a1512 d8ccac fbf4e2 ffe08a`, ['#f0c84c', '#f8eccc']),
    palette('postcard', 'Postcard', 'Cream buildings, lavender shade, turquoise and green', '3a3450', 'f8efe4', `
        6cb45c c09a6c f0dfc0 e6d2b0 fbf1de e89c74  d6855c d8ccc4 4ca050 348a5c 94704c e0483c  3868b0 f0c49c 8c5cb0 f0e0d0 e84858 ffcc40  38b8b8 fffaf0 3a3450 9cbcc8 e8dcf4 ffe4a0`, ['#6cb8ec', '#efe2f4']),
    palette('market', 'Market town', 'Dark greens, red and cream walls, orange earth', '2a1e18', 'eadbc0', `
        54803a a8683a d09a5c c48c4e ece0c4 b8412c  9a3222 b0a490 3c6c30 2c5a34 74503a b8352a  2c5688 ecbc90 7c2c24 e4c89c c43024 ecb434  d8782c f8eed8 2a1e18 88a0a8 e8ecf0 ffd488`, ['#6ca4cc', '#e8e8dc']),
]

// ── 6 light ──────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface LightOption extends Option {
    /** degrees round from the camera's right towards it, degrees high; colour, strength; how soft its shadows are */
    sun: {az: number, up: number, colour: string, power: number, soft: number}
    /** from above, from the ground, how much; the sky as surroundings (reflections and soft light) */
    fill: {sky: string, ground: string, power: number, around: number}
    /** the colour the shade leans to, and how much */
    shade: {colour: string, k: number}
    sky: {top: string, low: string, glow: string, stars?: boolean}
    /** by day the palette may have its own sky */
    day?: boolean
    /** where it starts and how far it takes, in depths of the scene; how thick at the most */
    haze: {colour: string, from: number, over: number, most: number}
    /** how brightly lamps, windows and signs burn */
    lamps: number
    /** leaves between the sun and the ground: how much they take, how large their gaps are (tiles); and a clear pool of this
     *  radius round the one who plays, outside of which little sun comes through */
    leaves?: {k: number, size: number, pool: number}
    /** one beam from above on the one who plays */
    beam?: {colour: string, k: number}
    /** shafts of light behind the scene */
    rays?: {colour: string, k: number}
    /** what drifts or falls in the air */
    air?: 'motes' | 'petals' | 'rain'
}
export const LIGHTS: LightOption[] = [
    {id: 'pool', code: 'T1', name: 'Pool of sun', note: 'A strong sun through leaves: a bright clearing, and teal, nearly black shade around it', sun: {az: 128, up: 50, colour: '#fff0d0', power: 7.4, soft: 1.6}, fill: {sky: '#8cd0dc', ground: '#4c9c90', power: 1.5, around: 0.15}, shade: {colour: '#2a8c9c', k: 0.9}, sky: {top: '#0c3438', low: '#1c5450', glow: '#dff0b0'}, haze: {colour: '#114a4c', from: 0.9, over: 3.4, most: 0.7}, lamps: 0.3, leaves: {k: 0.9, size: 1.7, pool: 9}, air: 'motes'},
    {id: 'shafts', code: 'T2', name: 'Light through leaves', note: 'Soft green light, pale shafts between the trees', sun: {az: 140, up: 46, colour: '#fff2c4', power: 6, soft: 4}, fill: {sky: '#c4e0c8', ground: '#7c8c60', power: 1.0, around: 0.2}, shade: {colour: '#5c9080', k: 0.6}, sky: {top: '#40604c', low: '#a4c098', glow: '#fff8d0'}, haze: {colour: '#7c9c84', from: 0.4, over: 3, most: 0.85}, lamps: 0.3, leaves: {k: 0.8, size: 2.2, pool: 6}, rays: {colour: '#fff4c8', k: 0.5}, air: 'petals'},
    {id: 'beam', code: 'T7', name: 'One beam', note: 'Darkness, and one hard beam from above on the one who plays', sun: {az: 100, up: 66, colour: '#ffffff', power: 5, soft: 0.8}, fill: {sky: '#8090a0', ground: '#404850', power: 0.5, around: 0}, shade: {colour: '#808890', k: 0}, sky: {top: '#000000', low: '#000000', glow: '#000000'}, haze: {colour: '#000000', from: 0.6, over: 5, most: 0.7}, lamps: 1.2, leaves: {k: 1, size: 60, pool: 4.2}, beam: {colour: '#ffffff', k: 0.62}},
    {id: 'noon', code: 'T1', name: 'Clear midday', note: 'A strong, nearly white sun; shade turns violet-blue', day: true, sun: {az: 128, up: 48, colour: '#fff3e2', power: 5, soft: 2.5}, fill: {sky: '#b4c0ff', ground: '#a89cd8', power: 1.35, around: 0.25}, shade: {colour: '#8a86ee', k: 0.75}, sky: {top: '#3f8ae0', low: '#cfe6ff', glow: '#fff4dc'}, haze: {colour: '#c4dcff', from: 0.8, over: 5, most: 0.7}, lamps: 0.1},
    {id: 'hard', code: 'T1', name: 'Hard blue midday', note: 'White sun, sharp-edged pure blue shadows', day: true, sun: {az: 140, up: 50, colour: '#fffaf2', power: 3.7, soft: 0.6}, fill: {sky: '#c4e0ff', ground: '#dce6f0', power: 1.15, around: 0.15}, shade: {colour: '#3f8cf0', k: 1}, sky: {top: '#0b74d6', low: '#9fdcff', glow: '#ffffff'}, haze: {colour: '#bfe6ff', from: 2.2, over: 7, most: 0.6}, lamps: 0},
    {id: 'soft', code: 'T2', name: 'Bright and soft', note: 'High-key: gentle sun, light shadows', day: true, sun: {az: 120, up: 55, colour: '#fff6e6', power: 3, soft: 6}, fill: {sky: '#dce8ff', ground: '#cfc6c8', power: 1.55, around: 0.3}, shade: {colour: '#a49cf0', k: 0.5}, sky: {top: '#6fb6f0', low: '#e8f5ff', glow: '#ffffff'}, haze: {colour: '#e4f0fa', from: 1.1, over: 6, most: 0.7}, lamps: 0.1},
    {id: 'overcast', code: 'T3', name: 'Overcast', note: 'No sun to be seen, almost no shadows', sun: {az: 110, up: 70, colour: '#f0f4f8', power: 0.9, soft: 10}, fill: {sky: '#dfe6ec', ground: '#a8a498', power: 2.6, around: 0.55}, shade: {colour: '#a8b4c0', k: 0.15}, sky: {top: '#a4b4c0', low: '#dbe2e4', glow: '#e8ecec'}, haze: {colour: '#ccd4d6', from: 0.5, over: 4, most: 0.85}, lamps: 0.3},
    {id: 'golden', code: 'T4', name: 'Golden hour', note: 'Low orange sun, long violet shadows, warm haze', sun: {az: 155, up: 19, colour: '#ffb468', power: 6, soft: 3}, fill: {sky: '#aca6c0', ground: '#c89878', power: 1.25, around: 0.3}, shade: {colour: '#806c94', k: 0.6}, sky: {top: '#5c90cc', low: '#ffd8a4', glow: '#ffb050'}, haze: {colour: '#f8c896', from: 0.7, over: 5, most: 0.82}, lamps: 0.6},
    {id: 'sunset', code: 'T5', name: 'Sunset', note: 'The sun nearly down, orange to red', sun: {az: 34, up: 16, colour: '#ff8240', power: 8, soft: 3}, fill: {sky: '#7c70d0', ground: '#b05c6c', power: 1.15, around: 0.4}, shade: {colour: '#5044a8', k: 0.65}, sky: {top: '#34306c', low: '#ff8c58', glow: '#ffd070'}, haze: {colour: '#ec7f62', from: 1.1, over: 5.5, most: 0.82}, lamps: 1},
    {id: 'mist', code: 'T6', name: 'Mist', note: 'Far things go; what is near stands alone', sun: {az: 100, up: 60, colour: '#f4f0e4', power: 1.1, soft: 9}, fill: {sky: '#dce8e8', ground: '#a4b0ac', power: 2.2, around: 0.4}, shade: {colour: '#90a8ac', k: 0.3}, sky: {top: '#c0d0d0', low: '#dce6e2', glow: '#f4f4ec'}, haze: {colour: '#d4e0dc', from: 0.02, over: 1.1, most: 1}, lamps: 0.8},
    {id: 'night', code: 'T7', name: 'Moonlight', note: 'Blue and dark; lit windows become the focus', sun: {az: 130, up: 50, colour: '#a0bcff', power: 2.6, soft: 2}, fill: {sky: '#4460c8', ground: '#2c3470', power: 0.7, around: 0.35}, shade: {colour: '#3444b0', k: 0.6}, sky: {top: '#060a24', low: '#26386c', glow: '#8ca4e0', stars: true}, haze: {colour: '#22346c', from: 1.2, over: 6, most: 0.8}, lamps: 4},
    {id: 'signs', code: 'T7', name: 'City night', note: 'Red and cyan light from signs, a smoggy glowing sky', sun: {az: 25, up: 32, colour: '#ff5a68', power: 5, soft: 4}, fill: {sky: '#3cc4e4', ground: '#a83050', power: 3.4, around: 1.1}, shade: {colour: '#2460a0', k: 0.6}, sky: {top: '#0c1224', low: '#4c2a48', glow: '#ff7a70'}, haze: {colour: '#33213c', from: 0.7, over: 3.4, most: 0.88}, lamps: 1.7, air: 'rain'},
    {id: 'fogwall', code: 'T6', name: 'Fog wall', note: 'Plain day, and then a wall of fog that hides the distance', day: true, sun: {az: 120, up: 60, colour: '#ffffff', power: 3.4, soft: 0.5}, fill: {sky: '#d8e0f0', ground: '#a8a090', power: 1.7, around: 0}, shade: {colour: '#7880a8', k: 0.2}, sky: {top: '#5c90e0', low: '#a8c8f0', glow: '#c8dcf4'}, haze: {colour: '#a8c8f0', from: 0.12, over: 0.75, most: 1}, lamps: 0.2},
    {id: 'brown', code: 'T8', name: 'Brown filmic', note: 'What to avoid: yellow sun, weak sky, brown shadows, haze like dust', sun: {az: 150, up: 30, colour: '#ffc878', power: 4, soft: 3}, fill: {sky: '#a89070', ground: '#5c4830', power: 0.7, around: 0.1}, shade: {colour: '#6c5030', k: 0.7}, sky: {top: '#a89470', low: '#d8c090', glow: '#ffe0a0'}, haze: {colour: '#c4a874', from: 0.2, over: 3, most: 0.85}, lamps: 0.4},
]

// ── 7 light transport ────────────────────────────────────────────────────────────────────────────────────────────────
export interface TransportOption extends Option {shadows: boolean, corners: number, bounce: boolean}
export const TRANSPORTS: TransportOption[] = [
    {id: 'none', code: 'R1', name: 'Unlit', note: 'No light, no shadows', shadows: false, corners: 0, bounce: false},
    {id: 'direct', code: 'R2', name: 'Direct', note: 'The sun and its shadows, one even fill', shadows: true, corners: 0, bounce: false},
    {id: 'corners', code: 'R4', name: 'Direct and corners', note: 'And darker corners, worked out from the screen (SSAO)', shadows: true, corners: 0.55, bounce: false},
    {id: 'bounce', code: 'R4', name: 'Bounced', note: 'Light that bounces, worked out from the screen (SSGI). Heavy: for a real graphics card', shadows: true, corners: 0, bounce: true},
]

// ── 8 effects ────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface Effects {
    curve: 'aces' | 'neutral' | 'agx' | 'none'
    exposure: number, saturation: number, contrast: number
    /** colours laid over the darks and the lights, and how much */
    darks: string, lights: string, grade: number
    /** glow: how much, and above which brightness */
    glow: [number, number]
    /** blur in front of and behind what is played */
    blur: number
    /** lines: pixels wide (at 1080 high), how strong, how unsteady; colour: the palette's ink when not given */
    line: number, lineK: number, shake: number, lineColour?: string
    /** lines are light on what is dark and dark on what is light */
    turned?: boolean
    /** the picture is this many dots high (0: as sharp as the screen) */
    dots: number
    /** steps a colour (0: all of them), and a dither between them */
    levels: number, dither: number
    /** only these colours, dark to light */
    ramp?: string[]
    /** printed dots */
    print: number
    paper: number, grain: number, vignette: number, fringe: number, scan: number
}
const NOTHING: Effects = {curve: 'neutral', exposure: 1, saturation: 1, contrast: 1, darks: '#000000', lights: '#ffffff', grade: 0, glow: [0, 1], blur: 0, line: 0, lineK: 1, shake: 0, dots: 0, levels: 0, dither: 0, print: 0, paper: 0, grain: 0, vignette: 0, fringe: 0, scan: 0}
export interface EffectsOption extends Option {fx: Effects}
const effects = (id: string, code: string, name: string, note: string, e: Partial<Effects>): EffectsOption => ({id, code, name, note, fx: {...NOTHING, ...e}})
export const EFFECTS: EffectsOption[] = [
    effects('none', 'E1', 'Nothing', 'A neutral curve that keeps the colours, nothing else', {}),
    effects('miniature', 'E1 E3 E4', 'Miniature', 'Pure colours, a soft glow, blur in front and behind', {exposure: 1.0, contrast: 1, saturation: 1.05, glow: [0.24, 0.95], blur: 1, vignette: 0.35}),
    effects('crisp', 'E1', 'Crisp', 'High contrast and nothing soft', {exposure: 1.06, contrast: 1.03, saturation: 1.0, glow: [0.08, 1.1]}),
    effects('poster', 'E1 E2 E3', 'Film poster', 'Filmic curve, teal darks and orange lights, a little glow and grain', {curve: 'aces', exposure: 1.12, contrast: 1.05, saturation: 1.05, darks: '#0c3844', lights: '#ffb878', grade: 0.32, glow: [0.22, 1], blur: 0.25, grain: 0.25, vignette: 0.4}),
    effects('signs', 'E3 E7 E8', 'Neon lens', 'Strong glow, coloured fringes, grain', {curve: 'aces', exposure: 1.35, contrast: 1.04, saturation: 1.1, glow: [0.5, 0.95], blur: 0.3, fringe: 1, grain: 0.3, vignette: 0.45}),
    effects('photo', 'E1 E7', 'Holiday photo', 'Soft, a little grey, as a phone takes it', {curve: 'agx', exposure: 1.3, saturation: 0.95, contrast: 1.06, grain: 0.12}),
    effects('dreamy', 'E1 E3', 'Soft glow', 'Light spills over; the darks are lifted', {exposure: 1, contrast: 1, darks: '#5c6890', grade: 0.08, glow: [0.32, 0.85], blur: 0.35}),
    effects('thinline', 'E6', 'Thin ink line', 'A fine line round things, a little grain', {line: 1.3, lineK: 0.75, grain: 0.18, exposure: 1.02}),
    effects('thickline', 'E6', 'Thick outline', 'A strong dark line, flat pure colour', {curve: 'none', line: 3, lineK: 1, saturation: 1.05, glow: [0.12, 1.2]}),
    effects('sketch', 'E6', 'Pencil', 'Unsteady lines on paper that are drawn again and again', {curve: 'none', line: 2, lineK: 0.9, shake: 1, paper: 0.7}),
    effects('whiteline', 'E6', 'Drawn lines', 'Even lines and faint paper, for a plan', {curve: 'none', line: 1.7, lineK: 1, paper: 0.35}),
    effects('comic', 'E6 E7', 'Comic print', 'Printed dots, thick lines, cheap paper', {curve: 'none', contrast: 1.12, line: 3, lineK: 1, print: 1, paper: 0.5}),
    effects('console', 'dots', 'Old console', '240 lines, few colours, dither, a soft tube', {curve: 'none', dots: 240, levels: 24, dither: 1, scan: 0.12, saturation: 1.1}),
    effects('sprites', 'dots', 'Pixel art', '180 lines, few colours, a dark line one dot wide', {curve: 'none', dots: 180, levels: 10, dither: 0.35, line: 1, lineK: 0.8, saturation: 1.1}),
    effects('pocket', 'dots', 'Pocket screen', '144 lines in four greens', {curve: 'none', dots: 144, levels: 4, dither: 0.75, contrast: 1.2, ramp: ['#1a2e16', '#3f6a34', '#8aa83c', '#c4d264'], line: 1, lineK: 0.7}),
    effects('onebit', 'dots', 'One bit', 'Two colours: lines first, all shade by dots', {curve: 'none', dots: 432, levels: 2, dither: 0.62, contrast: 1, ramp: ['#2e2a14', '#d9fbf4'], line: 1, lineK: 1, turned: true}),
    effects('craft', 'E4', 'Craft table', 'Paper grain, a shallow lens, a soft dark corner', {exposure: 1.04, blur: 0.8, paper: 0.45, vignette: 0.35, glow: [0.08, 1]}),
]

// ── 9 motion ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface MotionOption extends Option {
    /** pictures a second of the things (0: as many as the screen); the game itself always runs at 60 */
    fps: number
    /** squash and stretch, and how far limbs swing */
    squash: number, swing: number
    /** each picture a little different, as made by hand */
    boil: number
}
export const MOTIONS: MotionOption[] = [
    {id: 'smooth', code: '60', name: 'Smooth', note: 'As many pictures as the screen shows, natural weight', fps: 0, squash: 0.35, swing: 1, boil: 0},
    {id: 'bouncy', code: '60', name: 'Bouncy', note: 'Squash and stretch, big steps', fps: 0, squash: 1.3, swing: 1.35, boil: 0},
    {id: 'stiff', code: '60', name: 'Stiff', note: 'Nothing bends', fps: 0, squash: 0, swing: 0.8, boil: 0},
    {id: 'twos', code: '12', name: 'Stop motion', note: 'Twelve pictures a second, each touched by hand', fps: 12, squash: 0.8, swing: 1.1, boil: 1},
    {id: 'old', code: '20', name: 'Old console', note: 'Twenty pictures a second', fps: 20, squash: 0, swing: 1, boil: 0},
]

// ── a look ───────────────────────────────────────────────────────────────────────────────────────────────────────────
/** The layers, in the order they are laid on */
export const LAYERS = {
    set: {name: 'Set', asks: 'What stands around?', options: SETS},
    view: {name: 'View', asks: 'Where do we look from?', options: VIEWS},
    shape: {name: 'Shape', asks: 'How are the forms cut?', options: SHAPES},
    palette: {name: 'Palette', asks: 'Which colours?', options: PALETTES},
    surface: {name: 'Surface', asks: 'What are things made of?', options: SURFACES},
    light: {name: 'Light', asks: 'What time and weather is it?', options: LIGHTS},
    transport: {name: 'Light transport', asks: 'How is the light worked out?', options: TRANSPORTS},
    effects: {name: 'Effects', asks: 'What happens to the picture at the end?', options: EFFECTS},
    motion: {name: 'Motion', asks: 'How do things move?', options: MOTIONS},
} as const
export type Layer = keyof typeof LAYERS
export const LAYER_IDS = Object.keys(LAYERS) as Layer[]
export type Look = Record<Layer, string>

interface Options {set: SetOption, view: ViewOption, shape: ShapeOption, palette: PaletteOption, surface: SurfaceOption, light: LightOption, transport: TransportOption, effects: EffectsOption, motion: MotionOption}
export function option<L extends Layer>(layer: L, id: string): Options[L] {
    const list = LAYERS[layer].options as unknown as Options[L][]
    return list.find(o => o.id === id) ?? list[0]
}

/** Where every look starts: grey, plain, evenly lit. What the layers do is seen against it */
export const BASE: Look = {set: 'garden', view: 'front', shape: 'solids', palette: 'grey', surface: 'clean', light: 'soft', transport: 'direct', effects: 'none', motion: 'stiff'}

export interface Preset {
    id: string, name: string
    /** the two or three things that make it itself */
    signature: string
    /** the game or craft whose public pictures it was learned from (a description, none of its work) */
    after: string
    look: Look
}
const preset = (id: string, name: string, after: string, signature: string, layers: string): Preset =>
    ({id, name, after, signature, look: Object.fromEntries(layers.split(' ').map((v, i) => [LAYER_IDS[i], v])) as Look})

// The first twelve are the games of the guide's table, one each; the rest are looks that table does not have.
// The layers in order:                                            set view shape palette surface light transport effects motion
export const PRESETS: Preset[] = [
    preset('miniature', 'Painted miniature', 'Tiny Delivery', 'Violet-blue shade. Blurred edges, like a model. Painted light on real things', 'glade diorama tidy emerald painted pool corners miniature smooth'),
    preset('whitecity', 'White city', 'Mirror’s Edge', 'Almost everything is white. One pure colour. Hard blue shadows', 'city high tidy white clean hard corners crisp smooth'),
    preset('cartridge', 'Cartridge', 'Nintendo 64 games', 'Stretched, blurry textures on few triangles. Fog hides the distance', 'garden front retro cartridge stretched fogwall direct console old'),
    preset('goldencoast', 'Golden coast', 'Grand Theft Auto V', 'Low orange sun. Dusty real surfaces. Film-poster contrast', 'coast front tidy sunbaked scanned golden corners poster smooth'),
    preset('neon', 'Neon rain', 'Cyberpunk 2077', 'Red neon edges on black. Smoggy, glowing sky. Shiny dark surfaces', 'city front tidy neon wet signs corners signs smooth'),
    preset('market', 'Market town', 'Anno 1800', 'Warm sun on dark greens. Red and cream walls. Detail everywhere', 'village iso tidy market scanned noon corners crisp smooth'),
    preset('oak', 'Mud and oak', 'Kingdom Come: Deliverance', 'Looks like a holiday photo. Nothing prettified. Cloudy, even light', 'village front tidy mud scanned overcast corners photo smooth'),
    preset('postcard', 'Postcard', 'Tropico 6', 'Cream-white buildings. Lavender shadows. A holiday', 'coast high tidy postcard clean soft corners dreamy smooth'),
    preset('swollen', 'Swollen village', 'Pioneers of Pagonia', 'Swollen, curvy roofs. Flowers everywhere. Juicy greens', 'village front puffy juicy painted soft corners miniature bouncy'),
    preset('leaflight', 'Leaf light', 'Tiny Glade', 'Soft sage light. Hand-cut stone. Brush strokes', 'glade diorama handmade sage painted shafts corners dreamy smooth'),
    preset('harbour', 'Harbour blocks', 'Townscaper', 'Rainbow blocks. Thin ink lines. Empty teal sea and sky', 'coast iso smooth harbour flat soft direct thinline smooth'),
    preset('tabletop', 'Autumn table top', 'Dorfromantik', 'Tiles on coloured paper. The world ends at their edge. Autumn', 'table iso facets autumn faceted soft corners thinline smooth'),
    preset('saturday', 'Saturday cartoon', 'TV cartoons', 'Two steps of light, thick outlines, colours as bright as they go', 'city front smooth cartoon cel noon direct thickline bouncy'),
    preset('clay', 'Stop-motion clay', 'Clay films', 'Thumb marks. Twelve pictures a second. A small set under lamps', 'garden diorama handmade plasticine clay soft corners craft twos'),
    preset('toybox', 'Toy box', 'Moulded plastic toys', 'Shiny primary colours with soft corners and sky in them', 'garden high puffy toybox plastic soft corners none bouncy'),
    preset('voxel', 'Voxel day', 'Voxel games', 'Small cubes with square dots on them, in clear light', 'forest high voxels juicy pixels noon corners crisp stiff'),
    preset('papercut', 'Paper cut-out', 'Paper theatre', 'Flat sheets with soft shadows between them', 'forest front solids sage cutout soft direct craft twos'),
    preset('comic', 'Comic print', 'Cheap print', 'Printed dots, thick black lines, cheap cream paper', 'city front solids news cel hard direct comic smooth'),
    preset('blueprint', 'Blueprint', 'Technical drawings', 'White lines on one blue', 'city iso solids blueprint drawn soft none whiteline stiff'),
    preset('pocket', 'Pocket screen', 'Handhelds of 1989', 'Four greens, 144 lines', 'garden front solids grey cel noon direct pocket old'),
    preset('onebit', 'One bit', 'Early home computers', 'Two colours; all shade is dots', 'village front smooth lantern inked beam direct onebit smooth'),
    preset('glowgrid', 'Lines of light', 'Arcade vector screens', 'Black, and edges that glow', 'city high blocks neon neon signs direct signs stiff'),
    preset('sunset', 'Desert dusk', 'Low-poly posters', 'Flat faces, a red sun, long shadows', 'desert front facets sunbaked faceted sunset corners dreamy smooth'),
    preset('moon', 'Lit windows', 'Night illustrations', 'Blue night; only the windows are warm', 'village front handmade plasticine painted night corners dreamy smooth'),
]

// ── strengths ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** What can be turned down (to 0) or up (to 2) over any look; 1 is the look as it is */
export const TUNES = {
    shade: 'Shade colour', haze: 'Haze', texture: 'Surface detail', corners: 'Dark corners', line: 'Outline', glow: 'Glow', blur: 'Blur', colour: 'Saturation', exposure: 'Exposure',
} as const
export type Tune = Record<keyof typeof TUNES, number>
export const EVEN = Object.fromEntries(Object.keys(TUNES).map(k => [k, 1])) as Tune

/** A look written down as the guide asks (its last chapter): for a person or a coding agent to build from */
export function sheet(look: Look, tune: Tune, from?: Preset) {
    const p = option('palette', look.palette), used = Object.entries(tune).filter(([, v]) => v !== 1)
    return [
        ...from ? [`Name:       ${from.name}`, `Signature:  ${from.signature}`] : [],
        ...LAYER_IDS.map(l => { const o = option(l, look[l]); return `${(LAYERS[l].name + ':').padEnd(17)}${o.code} ${o.name}: ${o.note}` }),
        `Colours:    ${(['ground', 'path', 'block', 'leaf', 'hero', 'enemy', 'pickup', 'accent'] as const).map(r => `${r} ${p.colours[r]}`).join(', ')}`,
        ...used.length ? [`Strengths:  ${used.map(([k, v]) => `${TUNES[k as keyof Tune].toLowerCase()} ×${v}`).join(', ')}`] : [],
        `Settings:   ${JSON.stringify(look)}`,
    ].join('\n')
}
