import type {Object3D, ThreeViewer, Vector3} from 'threepipe'
import type {TerrainLayer} from '../kit/terrain.js'
import type {Look} from '../kit/look.js'
import type {Feature} from '../track/profile.js'
import type {TrackCharacter} from '../track/procedural.js'

/**
 * A biome is one file: the look (sky, sun, fog, grade, post settings), the ground (four scanned layers, how the
 * cross-section of the track band is shaped, how it is painted), the backdrop (receding hill layers), and the
 * scatter rules (trees, grass, rocks, props) applied to each streamed chunk. The diorama project's themes (alpine,
 * desert canyon, beach, arctic, volcano, savanna) plug in here.
 */
export interface Biome {
    id: string
    name: string
    look: Look
    ground: GroundStyle
    scatter: ScatterSpec[]
    /** Procedural props built in code per chunk (fences, hay bales, signs). */
    props?: ((ctx: PropContext) => void) | ((ctx: PropContext) => void)[]
    /** Track character for the endless stage: slopes, hill heights, roughness, feature mix (track/procedural.ts). */
    character?: TrackCharacter
    /** One line for the stage menu. */
    blurb?: string
    /** The stage's own physics: gravity, grip, bounce, drag, surface patches (track/surface.ts). */
    rules?: import('../track/surface.js').StageRules
    /** Damp earth: the wheels leave tracks and throw clods, no dust. */
    softGround?: boolean
    credits: string
    /** A stage rendered offline: the folder of its pictures, and where their origin lies on the track (render/painted.ts). */
    painted?: {url: string, at: [number, number]}
    /** Camera framing, focus, light shafts and the car it starts with. */
    real: RealStage
}

export interface RealStage {
    /** The car it starts with (vehicle/designs.ts), unless ?car= says another. */
    car: string
    camera: {fov: number, pitch: number, width: number, carAt: number, lookUp: number, zoomOut?: number}
    /** Depth of field on the car: fully sharp depth each way (m), the depth over which the blur grows, blur of what is nearer and farther (0..1). */
    focus: {sharp: number, range: number, near: number, far: number}
    /** Metres of track built behind and ahead of the view (the close camera sees ~25 m). */
    window: [number, number]
    shafts?: {color: string, strength: number}
    /** Mud on the truck at the start, 0..1. */
    mud?: number
    /** A frame the camera stays in: its middle between two x, and the height it looks at. */
    frame?: {x: [number, number], y: number, tallest: number}
}

/** A point of the ground band, for the paint rule. */
export interface GroundSample {
    x: number
    z: number
    y: number
    /** Height above the drivable line (negative on the face). */
    dy: number
    /** Up component of the normal (1 flat, 0 vertical). */
    up: number
    /** Which part of the cross-section: back slope, the road, the verge in front of it, the turf lip, the cut face. */
    zone: 'back' | 'road' | 'verge' | 'lip' | 'face' | 'front'
    /** 0..1: a stretch of wet mud (the track's 'mud' features). */
    mud: number
    /** Depth of water here (negative: height over the water beside it; -99 far from any). */
    wet: number
    /** Features of the track at x. */
    feature?: Feature['kind']
}

export interface GroundStyle {
    /** Layers: 0 top (grass), 1 road, 2 accent (mud, sand), 3 cut face (projected from three axes). */
    layers: TerrainLayer[]
    textureRes?: '1k' | '2k'
    /** Folder of the layers' repacked textures (kit/terrain.ts), instead of Poly Haven's files. */
    textures?: string
    /** Half width of the driven road, metres (the physics line is z = 0). */
    road: number
    /** Front edge of the top surface (the lip), metres in front of the road centre; varies by `lipWobble`. */
    lip: number
    lipWobble: number
    /** Radius of the rounded turf lip, metres. */
    lipRadius: number
    /** How far the cut face falls below the surface, metres, and how much it leans back (z per metre of depth). */
    faceDepth: number
    faceLean: number
    /** Rock relief on the face, metres. */
    faceRelief: number
    /** How far the top surface extends behind the road, metres, and the height of the mounds on it. */
    back: number
    backMounds: number
    /** Flat grass behind the road before the ground falls away, metres, and how far it falls by the back edge. */
    shoulder: number
    backFall: number
    /** Puddles on the road (reflective water with SSR on the high tier): per metre of flat road, water and mud colours. */
    puddles?: {perMeter: number, water: string, mud: string}
    /** Splat weights (w[0..3]) and a tint (linear rgb multiplier) for a point. */
    paint: (s: GroundSample, w: number[], tint: number[]) => void
    /** Extra relief of the cut face at (x, y), metres toward the viewer (the beds of a strata spec, ledges). */
    faceShape?: (x: number, y: number) => number
    /**
     * An open world in front of the track instead of the cut face (a prototype): the land runs on toward the camera,
     * falling `drop` metres over `depth` metres in front of the lip, then rolling gently (zone 'front').
     */
    front?: {depth: number, drop: number, roll?: number}
    /** More rows across the band (1 is the cross-section's default), for relief finer than hills. */
    detail?: number
    /** Height added off the road (m): mounds of moss, roots under the soil. Fades in from the road's edge. */
    relief?: (x: number, z: number) => number
}

export interface ScatterSpec {
    /** World asset id (worlds-assets manifest), or a variant of a multi-object scan with `variant: true`. */
    asset: string
    /** The model's file, when it is not a world asset (the asset catalog's; `asset` is then its name). */
    url?: string
    /** Scales the model so that it is 1 m high, or 1 m across, before `scale`. */
    unit?: 'height' | 'width'
    /** Changes the model's materials (copies of them): leaves that let light through, wet stones. */
    material?: (m: any) => void
    /** A model built in code instead of the asset (`asset` is then its name). */
    make?: (viewer: ThreeViewer) => Object3D | Promise<Object3D>
    /** Albedo multiplier for the model's materials (on copies of them). */
    tint?: [number, number, number]
    variants?: boolean
    /** At most this many variants (each is its own draw call). */
    maxVariants?: number
    /** Instances per metre of track. */
    perMeter: number
    /** z range (metres, + toward the camera). */
    z: [number, number]
    scale: [number, number]
    /** Sink into the ground in units of scale. */
    sink?: number
    /** Tilt with the ground normal (0..1). */
    align?: number
    /** Keep off the road and its edge. */
    offRoad?: boolean
    /** Along the turf lip (a fringe of grass over the edge); `z` is ignored. */
    lip?: boolean
    /** In the open land in front of the track (GroundStyle.front): `z` is metres in front of the lip. */
    front?: boolean
    /** Instead of single models, patches of `count` of them over `radius` (in the model's own units), in `kinds` variations. */
    patch?: {count: number, radius: number, kinds: number}
    /** How far ahead of the view its shadow is still seen, metres (default: its height). */
    reach?: number
    /** Only where the water's depth is in this range (negative: that far above its level). Without it, off the water. */
    water?: [number, number]
    /** On the flanks of the track's logs (perMeter along each). */
    onLogs?: boolean
    /** Feature kinds to avoid (no trees in a chasm). */
    avoid?: Feature['kind'][]
    /** Probability multiplier along x (clearings, groves). */
    density?: (x: number, z: number) => number
    seed: number
    castShadow?: boolean
}

export interface PropContext {
    x0: number
    x1: number
    /** Height of the ground band at (x, z). */
    groundAt: (x: number, z: number) => number
    normalAt: (x: number, z: number, out?: Vector3) => Vector3
    /** A point of the cut face `depth` metres below the top (y, z), the lip's z and the top height there. */
    faceAt: (x: number, depth: number) => {y: number, z: number, lip: number, top: number}
    lipZ: (x: number) => number
    /** Half width of the road. */
    road: number
    /** Detail density of the quality tier (1 on desktop), for grass and small props. */
    density: number
    features: Feature[]
    /** Add a mesh to this chunk (removed with it). */
    add: (o: any) => void
    rand: () => number
}
