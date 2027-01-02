/** The picture of the game, drawn with threepipe. It reads the state and never changes it. */
import {
    BoxGeometry, Box3, BufferGeometry, CanvasTexture, CircleGeometry, Color, DirectionalLight2, HemisphereLight2, GBufferPlugin, InstancedMesh2, Matrix4, Mesh, Object3D, OrthographicCamera2,
    PhysicalMaterial, PlaneGeometry, Quaternion, RingGeometry, SphereGeometry, SRGBColorSpace, SSAOPlugin, ThreeViewer, UnlitMaterial, UnsignedByteType, Vector3, VignettePlugin,
} from 'threepipe'
import {
    ageGeometry, alongWire, appleGeometry, benchGeometry, bossOf, buildingGeometry, closedGeometry, coinsGeometry, crateGeometry, FLOOR, flowerGeometry, garageGeometry, homeGeometry, jobsGeometry, partyGeometry, garageLightGeometry, gardenGeometry, glowGeometry, hallGeometry, hallLidGeometry, lidGeometry, rackLightGeometry, rackPadGeometry, RACKED, RACKS, heapGeometry, inYours, lampGeometry, lookOf, officeGeometry,
    ARM, birdGeometry, bridgeGeometry, firmGeometry, HIP, onRoofGeometry, styleOf, sightGeometry, personParts, pieceGeometry, planksGeometry, Pose, puffGeometry, riverGeometry, SHOULDER, STAND_TOP, BOARD, wingGeometry, standGeometries, tableGeometry, thingGeometry, treeGeometry, tuftGeometry, COLORS, JUNK, windowsGeometry, wireGeometry, workGeometry, YOU,
} from './models.js'
import {
    AGES, BASES, BRIDGES, CITY, craftOf, Desk, EACH, eyes, FIELD, FLOORED, FlowId, FLOWS, Game, GARDENS, hallRect, signRect, HAS_TABLE, Placed, HEAPS, HOMES, hourOf, isConnected, isHome, isFound, isOpen, isResting, isSeen, lifeOf, lineOf, NETS, NPCS, officeAt, onPath, owns, packs, PATHS, Person, PIECES, MOST, officeOf, SIZES, Point, Rect, ResourceId, RIVERS,
    rowOf, SEEN, sees, SHELF, sides, SIGHTS, SQUARE, Stand, STAND, team, things, TradeId, trait, TREES, VIEW, waresOf, within, STUFF, StuffId, LOAD, kindAt, InOffice, builtOn, BuildingId, dayOf, floorsOf, isGrowing, YEARS,
} from './sim.js'

const mm = 0.001, GRASS = '#a7bd68'
import {highOf} from './looks.js'
/** Land that you have not seen yet is blank paper, by day and at night */
const PAPER = new Color('#eee5cf'), PAPER_NIGHT = new Color('#46505f')
/** How much of the paper lies on what you have seen, but do not see now */
const FAINT = 0.3
/** The camera looks from the south-east, down: it moves and zooms, and never turns */
export const YAW = 0.62
const PITCH = 0.72
const TALL = 0.78, BENCH_TOP = 1.02 + FLOOR

/** A computer with its pieces to show one by one */
interface Computer {all: Object3D, pieces: Mesh[], glow: Mesh}

/** What is not worth a look in the colours */
const PALE = '#ece8da'
/** Somebody, with what they hold */
/** A place for a thing: shows any resource */
interface Spot {at: Object3D, things: Map<string, Object3D>, size: number, /** something from a scrap heap: which of the things it can be */ kind?: number}
interface Figure {all: Object3D, /** all of them but the shadow on the ground bends a little */ body: Object3D, arms: Mesh[], legs: Mesh[], bent: Mesh[], /** where their hands are now */ reach: Vector3[], /** how far into a step */ stride: number, hands: Spot, coins: Mesh, angle: number, from: Point, to: Point}

/** Somebody of the houses, what they do it with, and the computer that takes its place */
interface Shown {figure: Figure, table?: {thing: Mesh, computer: Computer, /** the better computer */ better: Spot, /** finished pieces beside the table */ goods: Mesh[], lamp: Object3D}}
/** A table in the office: what is made there, and the computer that somebody keeps on it */
interface Bench {all: Object3D, lies: Spot[], loose: Mesh[], making: Computer, lamp: Object3D, /** when the newest piece went in: it drops into its place */ dropped: number, pieces: number}
/** You, or somebody who works for you: their place in `npcs` */
export type Mine = 'you' | number
/** How fast hands move at the table: typing, thinking about a move, sums */
const HASTE: Partial<Record<TradeId, number>> = {writer: 13, puzzler: 1.1, mapper: 6}

/** Pieces of a computer that are in: the first step takes the old thing apart, the last one switches it on */
const piecesIn = (t: Desk) => t.ready === 'computer' ? PIECES.length : t.work?.flow === 'build' ? Math.max(0, t.work.step - 1) : 0

/** An office, and what lies and stands in it */
interface OfficeShown {/** a small one is built anew when it grows */ isSmall: boolean, /** of the ground that is theirs */ corner: Point, /** walls and roof, from far away */ lid: Mesh, row: Record<StuffId | 'done' | 'cables', number>, /** what comes into the first one with the next age */ party?: Mesh, root: Object3D, rect: Rect, benches: Bench[], cables: Spot[], stuff: Record<StuffId, Spot[]>, yard: Spot[]}
/** A stand, piece by piece. The last piece is what the sign says */
interface StandShown {all: Object3D, level: number, parts: Mesh[], closed: Mesh, planks: Mesh, shelf: Spot[]}
/** A server hall: where cabinets can stand, those that are there, and their lights */
interface HallShown {at: Point, lid: Mesh, root: Object3D, rect: Rect, pads: Mesh[], spots: Spot[], lights: Mesh[]}
/** All that is drawn of a company */
interface Side {
    /** The garage and the office, and what is in them */
    root: Object3D
    boss: Figure
    /** Light in the window of the garage */
    light: Mesh
    /** What each age adds */
    house: Mesh
    jobs: Mesh
    ages: Mesh[]
    wires: Mesh[]
    /** What runs through the cables to the homes that are connected */
    pulses: {mesh: Mesh, way: Vector3[], long: number}[]
    /** Those who work there, in its colour, by their place in `npcs`: made when somebody is hired for the first time */
    workers: Map<number, Figure>
    offices: OfficeShown[]
    halls: HallShown[]
    /** One for each stand that was ever there */
    stands: StandShown[]
}

/** The squares that somebody sees from there */
function lightUp(lit: Uint8Array, p: Point) {
    const far = VIEW.far * 1000
    for (let row = Math.max(0, Math.floor((p.y - far - FIELD.y) / SQUARE)); row < SEEN.rows && FIELD.y + row * SQUARE < p.y + far; row++) for (let col = Math.max(0, Math.floor((p.x - far - FIELD.x) / SQUARE)); col < SEEN.cols && FIELD.x + col * SQUARE < p.x + far; col++) {
        if ((FIELD.x + (col + 0.5) * SQUARE - p.x) ** 2 + (FIELD.y + (row + 0.5) * SQUARE - p.y) ** 2 < far * far) lit[row * SEEN.cols + col] = 1
    }
}

export class GameView {
    readonly viewer: ThreeViewer
    /** Where the camera looks (m), and how much of the field is in its height (m) */
    x = 24
    y = 24
    zoom = 20
    private _root = new Object3D()
    private _solid = new PhysicalMaterial({color: '#ffffff', roughness: 0.95, metalness: 0})
    private _bright = new UnlitMaterial({color: '#ffffff'})
    /** What the wind moves */
    private _leaves = new PhysicalMaterial({color: '#ffffff', roughness: 0.95, metalness: 0})
    private _smoke: {mesh: Mesh, at: Vector3, age: number, house?: Rect}[] = []
    private _birds: {all: Object3D, wings: Mesh[], turn: number}[] = []
    private _gold = new Color('#ffb676')
    private _sun = new DirectionalLight2(0xfff1dc, 2.7)
    private _sides: Side[] = []
    private _npcs: Shown[] = []
    private _hemi = new HemisphereLight2(0xf4fbff, 0xb9ab8c, 2)
    private _glow = new UnlitMaterial({color: '#ffe08a', transparent: true, opacity: 0.32, depthWrite: false})
    /** The lit windows of each family */
    private _windows: {mesh: Mesh, people: number[], house: Rect}[] = []
    private _night = new Color('#7f9dff')
    private _day = new Color('#fff1dc')
    /** Grass and flowers: too small to see from far away */
    private _grass = new Object3D()
    /** Shapes that are used more than once */
    private _shapes = new Map<string, BufferGeometry>()
    private _rings: Mesh[] = []
    private _yellow = new UnlitMaterial({color: '#ffcf1a'})
    /** What stands somewhere for good: it is there from the time that you have seen the place */
    private _places: {o: Object3D, rect: Rect}[] = []
    private _tiles: {o: InstancedMesh2, all: Matrix4[]}[] = []
    private _paper = Object.assign(document.createElement('canvas'), {width: SEEN.cols, height: SEEN.rows})
    private _paperTexture = new CanvasTexture(this._paper)
    private _paperMaterial = new UnlitMaterial({color: '#ffffff', transparent: true, depthWrite: false})
    private _game?: Game
    /** All that you have seen (m): the picture stays there, so that nobody gets lost on blank paper */
    private _box = {left: FIELD.x * mm, right: (FIELD.x + FIELD.w) * mm, top: FIELD.y * mm, bottom: (FIELD.y + FIELD.h) * mm}
    private _drawn = -9
    private _today = -1
    /** Where something was built, so that the grass is taken away there */
    private _floors = ''
    private _lit = new Uint8Array(SEEN.cols * SEEN.rows)
    /** Who you give orders to: a ring lies under each */
    selected = new Set<Mine>()
    private _scrap: Mesh[] = []
    /** While it is there the field is pale, and each building has the colour that this says for who lives in it. What belongs to a company has the colour of that company */
    colours?: (people: number[]) => string
    private _coloured = -9
    private _ground: {material: any, color: Color}[] = []
    private _houses: {mesh: Mesh, people: number[]}[] = []
    /** What changes with the years: the companies, and what is on the roofs */
    private _grows: {mesh: Mesh, firm?: number, kind: BuildingId, nth: number, was: string}[] = []
    private _tints = new Map<string, any>()
    private _ghost = new Object3D()
    private _ghostMaterial = new UnlitMaterial({color: '#ffffff', transparent: true, opacity: 0.6, depthTest: false})
    private _ring!: Mesh
    private _ringAge = 1
    private _time = 0

    constructor(canvas: HTMLCanvasElement) {
        this.viewer = new ThreeViewer({canvas, msaa: true, renderScale: 'auto', tonemap: false, camera: {type: 'orthographic', controlsMode: ''}})
        const scene = this.viewer.scene
        scene.backgroundColor = new Color(GRASS)
        scene.addObject(this._root as any)
        this._solid.vertexColors = this._leaves.vertexColors = this._bright.vertexColors = this._ghostMaterial.vertexColors = true
        this._outside(this._solid)
        this._outside(this._leaves, 0.045)
        this._sun.castShadow = true
        this._sun.shadowMapSize.setScalar(2048)
        scene.addObject(this._sun)
        scene.addObject(this._hemi)
        this._build()
    }
    private get _you() {
        return this._sides[0].boss
    }
    private get _workers() {
        return this._sides[0].workers
    }

    private _ao?: SSAOPlugin
    private _edge?: VignettePlugin
    /** How much is done for a good picture: soft shade in corners, and as many points as the screen has */
    picture(how: 'best' | 'fast') {
        const best = how === 'best', {viewer} = this
        if (best && !this._ao) {
            viewer.addPluginSync(new GBufferPlugin())
            const ao = this._ao = viewer.addPluginSync(new SSAOPlugin(UnsignedByteType, 1)), edge = this._edge = viewer.addPluginSync(new VignettePlugin())
            Object.assign(ao.pass!, {intensity: 0.75, occlusionWorldRadius: 1.1, bias: 0.004, numSamples: 11})
            edge.power = 0.07
        }
        if (this._ao) this._ao.enabled = best
        if (this._edge) this._edge.enabled = best
        viewer.renderManager.renderScale = best ? Math.min(2, devicePixelRatio) : 1
        viewer.setDirty()
    }

    /** Shared by all that stands under the sky */
    private _sky = {time: {value: 0}, clouds: {value: 0.24}}
    /** The shadows of clouds wander over it. With `wind` it sways, more the higher it is */
    private _outside(material: any, wind = 0) {
        material.registerMaterialExtensions([{
            extraUniforms: {skyTime: this._sky.time, skyClouds: this._sky.clouds}, computeCacheKey: 'sky' + wind, isCompatible: () => true,
            parsVertexSnippet: 'varying vec3 vSky;\nuniform float skyTime;\n',
            parsFragmentSnippet: `varying vec3 vSky;
uniform float skyTime;
uniform float skyClouds;
float skyHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float skyNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(skyHash(i), skyHash(i + vec2(1., 0.)), f.x), mix(skyHash(i + vec2(0., 1.)), skyHash(i + vec2(1., 1.)), f.x), f.y); }
`,
            shaderExtender: (shader: any) => {
                const place = `vec4 skyAt = vec4(transformed, 1.);
#ifdef USE_INSTANCING
skyAt = instanceMatrix * skyAt;
#endif
skyAt = modelMatrix * skyAt;
`
                shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
{ ${place} ${wind ? `float skyLean = max(0., transformed.y - .8) * ${wind.toFixed(3)};
transformed.x += skyLean * (sin(skyTime * 1.3 + skyAt.x * .21 + skyAt.z * .13) + .4 * sin(skyTime * 3.1 + skyAt.x * .9));
transformed.z += skyLean * .6 * sin(skyTime * 1.1 + skyAt.z * .23);` : ''} vSky = skyAt.xyz; }`)
                shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `{ vec2 p = vSky.xz * .021 + vec2(skyTime * .011, skyTime * .006);
float c = skyNoise(p) * .62 + skyNoise(p * 2.3 + 7.) * .38;
outgoingLight *= 1. - skyClouds * smoothstep(.5, .68, c); }
#include <opaque_fragment>`)
            },
        }])
        return material
    }

    private _shape(key: string, make: () => BufferGeometry): BufferGeometry {
        let g = this._shapes.get(key)
        if (!g) this._shapes.set(key, g = make())
        return g
    }

    private _mesh(g: BufferGeometry, to: Object3D = this._root, material: any = this._solid) {
        const m = new Mesh(g, material)
        m.castShadow = m.receiveShadow = true
        to.add(m)
        return m
    }

    private _computer(to: Object3D = this._root): Computer {
        const all = new Object3D(), pieces = PIECES.map(p => this._mesh(this._shape(p, () => pieceGeometry(p)), all)), glow = this._mesh(this._shape('glow', glowGeometry), all, this._bright)
        glow.castShadow = false
        to.add(all)
        return {all, pieces, glow}
    }

    private _spot(to: Object3D, x: number, y: number, z: number, size = 1): Spot {
        const at = new Object3D()
        at.position.set(x, y, z)
        to.add(at)
        return {at, things: new Map(), size}
    }

    private _junk(what: StuffId, kind: number) {
        const k = kind % JUNK[what].length
        return this._shape('junk' + what + k, JUNK[what][k])
    }
    /** What lies in a spot, or is held: made when it is there for the first time */
    private _put(spot: Spot, what?: ResourceId) {
        const junk = spot.kind !== undefined && STUFF.includes(what as StuffId), key = junk ? what + ' ' + spot.kind : what
        if (what && key && !spot.things.has(key)) {
            const o = what === 'computer' ? this._computer(spot.at).all : this._mesh(junk ? this._junk(what as StuffId, spot.kind!) : this._shape(what, () => thingGeometry(what, trait(what, 'color'))), spot.at)
            o.scale.setScalar(spot.size)
            spot.things.set(key, o)
        }
        for (const [k, o] of spot.things) o.visible = k === key
    }

    /** What stands in a row, and more of it on top. If what was below is gone it stands on the floor */
    private _stack(spots: Spot[], things_: (ResourceId | undefined)[], row: number) {
        spots.forEach((k, i) => {
            this._put(k, things_[i])
            const under = things_[i] && i >= row ? things_[i - row] : undefined, o = under && spots[i - row].things.get(under)
            if (i >= row) k.at.position.y = FLOOR + 0.13 + (o ? this._height(under!, o) : 0)
        })
    }
    private _heights = new Map<string, number>()
    private _height(what: string, o: Object3D): number {
        let h = this._heights.get(what)
        if (h === undefined) this._heights.set(what, h = new Box3().setFromObject(o).max.y - o.getWorldPosition(new Vector3()).y)
        return h
    }

    private _figure(look: typeof YOU): Figure {
        const all = new Object3D(), body = new Object3D(), hands = new Object3D(), key = Object.values(look).join(), shapes = (k: 'body' | 'arm' | 'leg' | 'bent') => this._shape(k + key, () => personParts(look)[k])
        all.scale.setScalar(TALL)
        hands.position.set(0, 1.25, 0.85)
        all.add(body)
        body.add(hands)
        this._root.add(all)
        this._mesh(shapes('body'), body)
        const two = (k: 'arm' | 'leg' | 'bent', [x, y, z]: readonly number[], to: Object3D) => [-1, 1].map(side => {
            const m = this._mesh(shapes(k), to)
            m.position.set(x * side, y, z)
            return m
        })
        const f: Figure = {
            all, body, arms: two('arm', SHOULDER, body), legs: two('leg', HIP, all), bent: two('bent', [HIP[0], 0.55, 0], all), reach: [new Vector3(-0.58, 1.12, 0.12), new Vector3(0.58, 1.12, 0.12)], stride: 0,
            hands: {at: hands, things: new Map(), size: 1 / TALL}, coins: this._mesh(this._shape('coins', coinsGeometry), hands), angle: 0, from: {x: 0, y: 0}, to: {x: 0, y: 0},
        }
        f.coins.position.y = 0.2
        return f
    }

    /** Where somebody is, which way they look and what they hold. `busy`: what they do on the spot, and how fast their hands are */
    private _move(f: Figure, u: Person, part: number, dt: number, busy?: Pose, holds: ResourceId | undefined = u.holds?.what, haste = 9) {
        if (!f.all.visible) return
        const dx = f.to.x - f.from.x, dy = f.to.y - f.from.y, moves = dx !== 0 || dy !== 0, x = f.from.x + dx * part, y = f.from.y + dy * part, now = this._time
        let turn = Math.atan2(u.faceX, u.faceY) - f.angle
        turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2
        f.angle += turn * Math.min(1, dt * 12)
        // a step is as long as the legs are: whoever is faster takes more of them
        const speed = Math.hypot(dx, dy) * mm * 20
        f.stride += dt * Math.min(16, 4 + speed * 1.9) * (moves ? 1 : 0)
        const pose: Pose = moves ? holds || u.holds ? 'carry' : 'walk' : busy ?? (u.holds || u.lift ? 'carry' : 'stand'), swing = moves ? Math.sin(f.stride) * Math.min(0.85, 0.45 + speed * 0.07) : 0, sits = pose === 'sit', isStuck = pose === 'stuck', hop = now * 5.5 + f.all.id, spin = (now + f.all.id * 0.7) % 3.4
        f.legs.forEach((m, i) => {
            m.visible = !sits
            m.rotation.x += ((i ? -swing : swing) - m.rotation.x) * Math.min(1, dt * 18)
        })
        f.bent.forEach(m => m.visible = sits)
        // the hands go where they are needed, not all at once
        const beat = now * haste + f.all.id
        f.arms.forEach((m, i) => {
            const side = i ? 1 : -1, up = Math.sin(beat + i * Math.PI), to = isStuck && !holds && !u.holds ? [side * (0.62 + up * 0.16), 2.52 + up * 0.12, 0.12] : pose === 'carry' || isStuck ? [side * 0.5, 1.42, 0.62] : pose === 'work' ? [side * 0.32, 1.55 + up * 0.2, 0.66 + up * 0.1] : sits ? [side * 0.24, 1.42 + up * 0.05, 0.62] : pose === 'walk' ? [side * 0.5, 1.12, (i ? swing : -swing) * 0.62] : [side * 0.52, 1.1 + Math.sin(now * 1.8 + f.all.id) * 0.012, 0.1]
            const hand = f.reach[i], k = Math.min(1, dt * 14), at = m.position
            hand.x += (to[0] - hand.x) * k
            hand.y += (to[1] - hand.y) * k
            hand.z += (to[2] - hand.z) * k
            this._way.copy(hand).sub(at)
            m.scale.set(1, Math.max(0.6, Math.min(1.35, this._way.length() / ARM)), 1)
            m.quaternion.setFromUnitVectors(this._down, this._way.normalize())
        })
        // up and down with each step, and a little forward
        f.body.position.y = (sits ? -0.4 : 0) + (isStuck ? Math.abs(Math.sin(hop)) * 0.34 : moves ? Math.abs(Math.cos(f.stride)) * 0.07 - 0.05 : Math.sin(now * 1.8 + f.all.id) * 0.008)
        f.body.rotation.x += ((moves ? 0.07 : pose === 'work' ? 0.1 : 0) - f.body.rotation.x) * Math.min(1, dt * 8)
        f.body.rotation.z = moves ? Math.sin(f.stride) * 0.035 : 0
        f.all.position.set(x * mm, this._sides.some(o => o.offices.some(({rect}) => within({x, y}, rect))) ? FLOOR : BRIDGES.some(o => within({x, y}, o)) ? 0.07 : 0, y * mm)
        // who is stuck turns around once in a while, so that one sees it from afar
        f.all.rotation.set(0, f.angle + (isStuck && spin < 0.9 ? spin / 0.9 * Math.PI * 2 : 0), 0)
        // from a scrap heap each time something else
        if (u.holds?.from !== 'heap') f.hands.kind = undefined
        else f.hands.kind ??= Math.floor(Math.random() * 12)
        this._put(f.hands, holds)
    }
    private _way = new Vector3()
    private _down = new Vector3(0, -1, 0)

    /** Many of the same, in squares of the field: only the squares in the picture are drawn */
    private _many(g: BufferGeometry, material: any, all: Matrix4[], into = this._root) {
        const squares = new Map<string, Matrix4[]>(), size = 26
        for (const m of all) {
            const key = Math.floor(m.elements[12] / size) + ',' + Math.floor(m.elements[14] / size), list = squares.get(key)
            if (list) list.push(m)
            else squares.set(key, [m])
        }
        for (const list of squares.values()) {
            const o = new InstancedMesh2(g as any, material, list.length)
            list.forEach((m, i) => o.setMatrixAt(i, m))
            o.computeBoundingSphere()
            o.receiveShadow = true
            into.add(o)
            this._tiles.push({o, all: list})
        }
    }

    /** From the time that you have seen the place it is there */
    private _at<T extends Object3D>(o: T, rect: Rect): T {
        this._places.push({o, rect})
        return o
    }

    /** Paper over what you have not seen, and nothing stands there. Not in every picture: people are not that fast */
    private _uncover(g: Game) {
        const now = performance.now() / 1000
        if (now - this._drawn < 0.12) return
        this._drawn = now
        for (const {o, rect} of this._places) o.visible = isFound(g, rect)
        const box = {left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity}
        const lit = this._lit.fill(0), pen = this._paper.getContext('2d')!, image = pen.createImageData(SEEN.cols, SEEN.rows)
        for (const p of eyes(g)) lightUp(lit, p)
        for (let i = 0; i < g.seen.length; i++) {
            const at = {x: FIELD.x + (i % SEEN.cols + 0.5) * SQUARE, y: FIELD.y + (Math.floor(i / SEEN.cols) + 0.5) * SQUARE}
            image.data[i * 4] = image.data[i * 4 + 1] = image.data[i * 4 + 2] = 255
            if (g.seen[i]) {
                box.left = Math.min(box.left, at.x * mm)
                box.right = Math.max(box.right, at.x * mm)
                box.top = Math.min(box.top, at.y * mm)
                box.bottom = Math.max(box.bottom, at.y * mm)
            }
            image.data[i * 4 + 3] = !g.seen[i] ? 255 : lit[i] || within(at, BASES[0].lot, 5000) || !VIEW.on ? 0 : FAINT * 255
        }
        this._box = box
        pen.putImageData(image, 0, 0)
        this._paperTexture.needsUpdate = true
        // no grass grows through the floor of what was built since
        const floors = sides(g).flatMap(c => [...c.offices.map(p => officeAt(p).office), ...c.halls.map(hallRect)]), plan = floors.map(r => r.x + ' ' + r.y).join(), isNew = plan !== this._floors
        this._floors = plan
        for (const {o, all} of this._tiles) {
            const there = all.filter(m => {
                const p = {x: m.elements[12] / mm, y: m.elements[14] / mm}
                return isSeen(g, p) && !(o.parent === this._grass && floors.some(r => within(p, r, 300)))
            })
            o.visible = there.length > 0
            if (o.count === there.length && !isNew) continue
            there.forEach((m, i) => o.setMatrixAt(i, m))
            o.count = there.length
            o.instanceMatrix.needsUpdate = true
        }
    }
    /** The paper as a picture, a dot for each square of the field */
    get paper() {
        return this._paper
    }

    private _build() {
        this._root.add(this._grass)
        const flat = (color: string) => {
            const material = this._outside(new PhysicalMaterial({color, roughness: 1, metalness: 0}))
            this._ground.push({material, color: new Color(color)})
            return material
        }
        const middle = [(FIELD.x + FIELD.w / 2) * mm, (FIELD.y + FIELD.h / 2) * mm] as const, land = this._mesh(new PlaneGeometry(800, 800).rotateX(-Math.PI / 2), this._root, flat(GRASS))
        land.castShadow = false
        land.position.set(middle[0], 0, middle[1])
        // the paper lies on the ground: its picture fits the field, and goes on around it
        const sheet = new PlaneGeometry(800, 800).rotateX(-Math.PI / 2), {position, uv} = sheet.attributes as any
        for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / (FIELD.w * mm) + 0.5, 0.5 - position.getZ(i) / (FIELD.h * mm))
        this._paperTexture.colorSpace = SRGBColorSpace
        this._paperMaterial.map = this._paperTexture as any
        const paper = this._mesh(sheet, this._root, this._paperMaterial)
        paper.castShadow = paper.receiveShadow = false
        paper.position.set(middle[0], 0.055, middle[1])
        paper.renderOrder = 1
        // the field: lighter and darker places, grass, a few flowers
        let seed = 7
        const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647
        const spread = (g: BufferGeometry, material: any, n: number, size: () => [number, number, number], y = 0, shadow = false) => {
            const all: Matrix4[] = [], q = new Quaternion(), up = new Vector3(0, 1, 0)
            for (let i = 0; i < n; i++) {
                let x = 0, z = 0
                do {
                    x = FIELD.x * mm - 14 + rand() * (FIELD.w * mm + 28)
                    z = FIELD.y * mm - 14 + rand() * (FIELD.h * mm + 28)
                } while ([...RIVERS, ...CITY ? [CITY] : []].some(o => within({x: x / mm, y: z / mm}, o, 4000)) || shadow && onPath({x: x / mm, y: z / mm}) || shadow && [...BASES.flatMap(b => [b.garage, b.office]), ...SIGHTS, ...HEAPS, ...GARDENS, ...HOMES.flatMap(h => [h.house, {x: h.table.x - 600, y: h.house.y + h.house.h, w: 3500, h: 3000}])].some(b => x > b.x * mm - 0.8 && x < (b.x + b.w) * mm + 0.8 && z > b.y * mm - 0.8 && z < (b.y + b.h) * mm + 3))
                all.push(new Matrix4().compose(new Vector3(x, y + i % 40 * 0.00005, z), q.setFromAxisAngle(up, rand() * 6.28), new Vector3(...size())))
            }
            this._many(g, material, all, shadow ? this._grass : this._root)
        }
        const disc = () => new CircleGeometry(1, 28).rotateX(-Math.PI / 2)
        const round = (a: number, b: number) => (): [number, number, number] => {
            const s = a + rand() * b
            return [s, 1, s * (0.6 + rand() * 0.4)]
        }
        if (CITY) {
            const paved = this._mesh(new PlaneGeometry(CITY.w * mm, CITY.h * mm + 8).rotateX(-Math.PI / 2), this._root, flat('#c6c2b4'))
            paved.castShadow = false
            paved.position.set((CITY.x + CITY.w / 2) * mm, 0.014, middle[1])
        }
        // water shines a little
        const water = this._outside(new PhysicalMaterial({color: '#ffffff', roughness: 0.55, metalness: 0}))
        water.vertexColors = true
        this._ground.push({material: water, color: new Color('#ffffff')})
        RIVERS.forEach((o, i) => [2.2, 0].forEach((grow, k) => {
            const m = this._mesh(riverGeometry(i, grow), this._root, water)
            m.castShadow = false
            m.position.set((o.x + o.w / 2) * mm, 0.018 + k * 0.008, (o.y + o.h / 2) * mm)
        }))
        BRIDGES.forEach((o, i) => this._at(this._mesh(bridgeGeometry(i)), o).position.set((o.x + o.w / 2) * mm, 0, (o.y + o.h / 2) * mm))
        for (const o of SIGHTS) this._at(this._mesh(this._shape(o.what, () => sightGeometry(o.what))), o).position.set((o.x + o.w / 2) * mm, 0, (o.y + o.h / 2) * mm)
        spread(disc(), flat('#b1c671'), 700, round(2, 4), 0.004)
        spread(disc(), flat('#9fb561'), 700, round(1.5, 3), 0.008)
        const even = (): [number, number, number] => {
            const s = 0.8 + rand() * 0.6
            return [s, s, s]
        }
        spread(tuftGeometry(), this._leaves, 4200, even, 0, true)
        spread(flowerGeometry(), this._leaves, 900, even, 0, true)

        // the paths, worn into the grass: discs along each line
        const spots = PATHS.flatMap(line => line.slice(1).flatMap(([x1, y1], i) => {
            const [x0, y0] = line[i], n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 450)
            return Array.from({length: n + 1}, (_, k) => [x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n])
        }))
        const street = (all: number[][], color: string, wide: number) => this._many(new CircleGeometry(1, 18).rotateX(-Math.PI / 2) as any, flat(color), all.map(([x, y], i) => {
                const size = wide + Math.sin(i * 1.7) * (wide > 1 ? 0 : 0.07)
                return new Matrix4().compose(new Vector3(x * mm, 0.034 + i % 40 * 0.0003, y * mm), new Quaternion(), new Vector3(size, 1, size))
            })), inCity = ([x, y]: number[]) => !!CITY && within({x, y}, CITY, 2000)
        street(spots.filter(p => !inCity(p)), '#d3c18b', 0.8)
        // in the city the streets are wide and grey
        if (CITY) street(spots.filter(inCity), '#8f9296', 1.35)
        GARDENS.forEach((o, i) => this._at(this._mesh(gardenGeometry(i)), o).position.set((o.x + o.w / 2) * mm, 0, (o.y + o.h / 2) * mm))

        this._many(treeGeometry(), this._leaves, TREES.map(({x, y, size}, i) => new Matrix4().compose(new Vector3(x * mm, 0, y * mm), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), i * 2.4), new Vector3(size, size, size))))
        // the last of them lie on top, and go first
        const lies = [...[[-0.95, -0.35], [-0.1, -0.65], [0.8, -0.45], [-0.75, 0.55], [0.15, 0.4], [1.0, 0.5], [-1.4, 0.2]].map(o => [...o, 0]), ...[[-0.5, -0.3], [0.4, -0.3], [-0.35, 0.35], [0.55, 0.3], [-1.0, 0.1]].map(o => [...o, 0.78]), ...[[0.05, -0.05], [-0.55, 0.1]].map(o => [...o, 1.5])]
        this._scrap = HEAPS.flatMap((o, k) => {
            const heap = new Object3D()
            heap.position.set((o.x + o.w / 2) * mm, 0, (o.y + o.h / 2) * mm)
            this._root.add(this._at(heap, o))
            this._mesh(this._shape('heap', heapGeometry), heap)
            return Array.from({length: EACH / LOAD}, (_, i) => {
                const [x, z, y] = lies[i % lies.length], m = this._mesh(this._junk(kindAt(k * EACH + i * LOAD), i * 5 + k), heap), turn = (i * 2.4 + k) % 6.28, lean = y ? Math.sin(i * 3 + k) * 0.2 : 0
                m.position.set(x, y + 0.06, z)
                m.rotation.set(lean, turn, lean)
                return m
            })
        })
        this._root.add(this._ghost)
        const {w: wide, h: deep} = FLOORED
        for (const p of [officeGeometry(0).translate(-wide / 2000, 0, -deep / 2000), hallGeometry(0), ...standGeometries()]) {
            // over everything: also where a house would hide it
            const m = this._mesh(p, this._ghost, this._ghostMaterial)
            m.castShadow = false
            m.renderOrder = 10
        }
        this._sides = BASES.map((_, side) => this._company(side))
        // every building once, and light on each floor for the family there
        const built = new Map<string, number>()
        HOMES.forEach(({house}, id) => {
            const {house: {col, row}, building, floor, family} = NPCS[id], key = col + ',' + row, at = [(house.x + house.w / 2) * mm, 0, (house.y + house.h / 2) * mm] as const
            if (!built.has(key)) {
                const paint = built.size, tables = NPCS.filter((n, k) => n.house.col === col && n.house.row === row && HAS_TABLE[k] && !n.place).length
                built.set(key, paint)
                const mesh = this._mesh(building === 'firm' ? this._shape('firm ' + NPCS[id].firm, () => firmGeometry(NPCS[id].firm!)) : buildingGeometry(building, paint, tables, NPCS[id].house.side))
                this._at(mesh, house).position.set(...at)
                if (building === 'firm') this._grows.push({mesh, firm: NPCS[id].firm, kind: building, nth: paint, was: ''})
                else {
                    const roof = this._mesh(this._shape(`roof ${building} 0`, () => onRoofGeometry(building, 0)))
                    this._at(roof, house).position.set(...at)
                    this._grows.push({mesh: roof, kind: building, nth: paint, was: ''})
                }
                this._houses.push({mesh, people: NPCS.flatMap((n, k) => n.house.col === col && n.house.row === row ? [k] : [])})
            }
            const known = this._windows[family]
            if (known) return void known.people.push(id)
            const mesh = this._mesh(this._shape(`windows ${building} ${floor}`, () => windowsGeometry(building, floor)), this._root, this._bright)
            mesh.position.set(...at)
            mesh.castShadow = false
            this._windows[family] = {mesh, people: [id], house}
        })
        this._npcs = HOMES.map(({table}, id) => {
            const {trade, seat, craft} = NPCS[id], stands = seat === 'stands', figure = this._figure(lookOf(id))
            if (!HAS_TABLE[id]) return {figure}
            const desk = new Object3D()
            desk.position.set((table.x + table.w / 2) * mm, 0.06, (table.y + table.h / 2) * mm)
            this._root.add(this._at(desk, table))
            this._mesh(this._shape('table' + trade, () => tableGeometry(trade)), desk)
            // they sit at its right, and what they work on looks at them
            const thing = this._mesh(this._shape('work' + trade, () => workGeometry(trade)), desk), computer = this._computer(desk)
            for (const o of [thing, computer.all]) {
                o.position.set(0, stands ? 0.95 : 0.92, stands ? -0.34 : -0.1)
                o.rotation.y = Math.PI / 2
            }
            computer.all.scale.setScalar(stands ? 0.68 : 0.85)
            const better = this._spot(desk, 0, stands ? 0.95 : 0.92, stands ? -0.34 : -0.1, stands ? 0.75 : 0.95)
            better.at.rotation.y = Math.PI / 2
            // Omar's apples lie on the stand, the others have a box
            const {gives = {}, most = 0} = (craft ? FLOWS[craft as FlowId] : {}), what = Object.keys(gives)[0] as ResourceId, crate = stands || !craft ? undefined : this._mesh(this._shape('crate', crateGeometry), desk)
            crate?.position.set(-0.1, 0, 1.08)
            const goods = Array.from({length: most}, (_, i) => {
                const m = this._mesh(what === 'apples' ? this._shape('apple', appleGeometry) : this._shape(what, () => thingGeometry(what, trait(what, 'color'))), desk)
                if (!crate) m.position.set((i % 4 - 1.5) * 0.21, 0.95, 0.18 + (i >> 2) * 0.2)
                else if (what === 'map') m.position.set(-0.1, 0.47 + (i > 2 ? 0.15 : 0), 0.9 + (i > 2 ? 1 : i) * 0.18)
                else m.position.set(-0.38 + i % 2 * 0.54, 0.47 + (i >> 1) * (what === 'book' ? 0.15 : 0.085), 1.08)
                return m
            })
            // after dark a lamp on the table
            const lamp = new Object3D(), pool = this._mesh(this._shape('pool', () => new CircleGeometry(1.9, 32).rotateX(-Math.PI / 2) as any), lamp, this._glow)
            pool.castShadow = pool.receiveShadow = false
            pool.position.set(0.5, 0.05, 0.1)
            const light = this._mesh(this._shape('lamp', lampGeometry), lamp, this._bright)
            light.castShadow = false
            light.position.set(-0.3, 0.92, -0.55)
            desk.add(lamp)
            return {figure, table: {thing, computer, better, goods, lamp}}
        })

        // smoke over the chimneys, and a few birds
        const grey = new UnlitMaterial({color: '#f4f0e6', transparent: true, opacity: 0.5, depthWrite: false}), chimneys = [...built.keys()].flatMap(key => {
            const i = NPCS.findIndex(n => n.house.col + ',' + n.house.row === key), {house} = HOMES[i]
            return ['block', 'tower', 'firm'].includes(NPCS[i].building) ? [] : [{house, at: new Vector3((house.x + house.w / 2) * mm + 1.6, 5.1, (house.y + house.h / 2) * mm - 0.9)}]
        })
        this._smoke = chimneys.flatMap(({house, at}, k) => Array.from({length: 6}, (_, i) => {
            const mesh = this._mesh(this._shape('puff', puffGeometry as any), this._root, grey)
            mesh.castShadow = mesh.receiveShadow = false
            return {mesh, at, age: i / 6 + k * 0.13, house}
        }))
        this._birds = Array.from({length: 7}, (_, i) => {
            const all = new Object3D(), wings = [-1, 1].map(side => {
                const m = this._mesh(this._shape('wing', wingGeometry), all)
                m.scale.x = side
                return m
            })
            this._mesh(this._shape('bird', birdGeometry), all)
            this._root.add(all)
            return {all, wings, turn: i * 0.35}
        })
        this._ring = this._mesh(new RingGeometry(0.8, 1, 36).rotateX(-Math.PI / 2), this._root, new UnlitMaterial({color: '#ffffff', transparent: true}))
        this._ring.castShadow = this._ring.receiveShadow = false
        this._ring.visible = false
        this.ghost()
    }

    /** The land of a company, with all that can be on it */
    private _company(side: number): Side {
        const {mid} = BASES[side], root = new Object3D()
        this._root.add(root)
        const light = this._mesh(this._shape('garage light', garageLightGeometry), root, this._bright), at = (o: Object3D, p: Point, y = 0) => o.position.set(p.x * mm, y, p.y * mm)
        // who begins alone has a home beside their garage
        const house = this._mesh(this._shape('garage ' + side, () => garageGeometry(side)), root)
        for (const m of [house, light]) at(m, mid)
        light.castShadow = false
        const ages = AGES.map((_, i) => {
            const m = this._mesh(this._shape('age' + i, () => ageGeometry(i)), root)
            at(m, mid)
            return m
        })
        const wires = NETS[side].wires.map(w => this._mesh(wireGeometry(w, side))), shines = new UnlitMaterial({color: side ? '#ff8a5a' : '#ffcf1a'})
        const pulses = NETS[side].routes.map(({wires: pieces}) => {
            // from pole to pole, whichever way round a piece was given
            const way: Vector3[] = []
            for (const i of pieces) {
                const points = alongWire(NETS[side].wires[i], side).map(p => new Vector3(p[0], p[1] + 0.14, p[2])), last = way[way.length - 1]
                if (last && last.distanceTo(points[0]) > last.distanceTo(points[points.length - 1])) points.reverse()
                way.push(...points)
            }
            const mesh = this._mesh(this._shape('pulse', () => new SphereGeometry(0.2, 10, 8) as any), this._root, shines)
            mesh.castShadow = mesh.receiveShadow = false
            return {mesh, way, long: way.slice(1).reduce((n, p, i) => n + p.distanceTo(way[i]), 0)}
        })
        const jobs = this._mesh(this._shape('jobs ' + side, () => jobsGeometry(side)), root)
        return {jobs, root, house, light, ages, wires, pulses, offices: [], stands: [], halls: [], workers: new Map(), boss: this._figure(bossOf(side))}
    }
    private _hall(side: number, p: Point): HallShown {
        const root = new Object3D()
        root.position.set(p.x * mm, 0, p.y * mm)
        this._root.add(root)
        this._mesh(this._shape('hall ' + side, () => hallGeometry(side)), root)
        const pads = RACKS.map(({x, z}) => {
            const m = this._mesh(this._shape('rack pad', rackPadGeometry), root)
            m.position.set(x, FLOOR, z)
            return m
        })
        const lights = RACKS.map(({x, z}, i) => {
            const m = this._mesh(this._shape('rack light ' + i % 6, () => rackLightGeometry(i % 6)), root, this._bright)
            m.position.set(x, FLOOR + 0.03, z)
            m.scale.setScalar(RACKED)
            m.castShadow = m.receiveShadow = false
            return m
        })
        return {at: {x: p.x, y: p.y}, lid: this._mesh(this._shape('hall lid ' + side, () => hallLidGeometry(side)), root), root, rect: hallRect(p), pads, lights, spots: RACKS.map(({x, z}) => this._spot(root, x, FLOOR + 0.03, z, RACKED))}
    }
    /** An office: a floor, and a table for everybody. The first one is the headquarters */
    private _office(side: number, corner: Point & {level: number}, sign: string): OfficeShown {
        const {office, tables, done, cables, ...lie} = officeAt(corner), root = new Object3D(), at = (o: Object3D, p: Point, y = 0) => o.position.set(p.x * mm, y, p.y * mm)
        const spots = (all: Point[], y: number, size = 1) => all.map(p => this._spot(root, p.x * mm, y, p.y * mm, size))
        this._root.add(root)
        at(this._mesh(this._shape(`office ${side} ${Math.min(1, corner.level)} ${sign}`, () => officeGeometry(side, Math.min(1, corner.level), sign)), root), office)
        const benches = tables.map((t): Bench => {
            const bench = new Object3D(), top = new Object3D(), lamp = new Object3D()
            at(bench, t)
            // work on the left, and room for a computer to keep on the right
            top.position.set(-0.42, BENCH_TOP, 0)
            top.scale.setScalar(0.9)
            bench.add(top, lamp)
            root.add(bench)
            this._mesh(this._shape('bench', benchGeometry), bench).position.y = FLOOR
            const over = this._mesh(this._shape('over', () => new CircleGeometry(2.2, 40).rotateX(-Math.PI / 2) as any), lamp, this._glow), bulb = this._mesh(this._shape('lamp', lampGeometry), lamp, this._bright)
            over.castShadow = over.receiveShadow = bulb.castShadow = false
            over.position.y = 0.1
            bulb.position.set(-1.08, BENCH_TOP, -0.32)
            return {
                all: bench, lies: [-0.7, 0, 0.7].map(x => this._spot(top, x, 0, 0, 0.6)), making: this._computer(top), lamp, dropped: -9, pieces: 0,
                // the pieces wait at both ends until they go in
                loose: PIECES.map((p, i) => {
                    const m = this._mesh(this._shape(p, () => pieceGeometry(p)), top)
                    m.scale.setScalar(0.45)
                    m.position.set([-0.72, 0.72, -0.72, 0.72][i], 0, [0.28, 0.32, -0.3, -0.25][i])
                    return m
                }),
            }
        })
        const lid = this._mesh(this._shape(`lid ${side} ${Math.min(1, corner.level)} ${sign}`, () => lidGeometry(side, Math.min(1, corner.level), sign)), root)
        at(lid, office)
        return {isSmall: !corner.level, corner: {x: corner.x, y: corner.y}, lid, row: rowOf(corner), root, rect: office, benches, cables: spots(cables, FLOOR, 1.1), stuff: {metal: spots(lie.metal, FLOOR + 0.13), wires: spots(lie.wires, FLOOR + 0.13), chips: spots(lie.chips, FLOOR + 0.13)}, yard: spots(done, FLOOR + 0.13)}
    }
    private _stand(side: number, level: number): StandShown {
        const all = new Object3D(), planks = this._mesh(this._shape('planks', planksGeometry), all)
        this._root.add(all)
        planks.position.set(0, 0, 0.1)
        return {all, level, planks, parts: standGeometries(side, level).map(p => this._mesh(p, all)), closed: this._mesh(this._shape('closed' + level, () => closedGeometry(level)), all), shelf: Array.from({length: SIZES.stand[level].shelves}, (_, i) => this._spot(all, SHELF[i % SHELF.length] * mm, STAND_TOP + Math.floor(i / SHELF.length) * BOARD, i < SHELF.length ? 0.02 : -0.16, 0.78))}
    }

    private get _camera() {
        return this.viewer.scene.mainCamera as unknown as OrthographicCamera2
    }

    aim() {
        this.x = Math.max(this._box.left, Math.min(this._box.right, this.x))
        this.y = Math.max(this._box.top, Math.min(this._box.bottom, this.y))
        this.zoom = Math.max(9, Math.min(230, this.zoom))
        this._grass.visible = this.zoom < 80
        const cam = this._camera, d = 260
        cam.position.set(this.x + Math.sin(YAW) * Math.cos(PITCH) * d, Math.sin(PITCH) * d, this.y + Math.cos(YAW) * Math.cos(PITCH) * d)
        cam.target.set(this.x, 0, this.y)
        // no more depth than there is in the picture: the soft shade in corners needs it exact
        const deep = this.zoom * 1.35 + 25
        cam.autoNearFar = false
        cam.near = Math.max(1, d - deep)
        cam.far = d + deep
        cam.frustumSize = this.zoom
        cam.setDirty()
        const canvas = this.viewer.canvas, wide = canvas.clientWidth / Math.max(1, canvas.clientHeight)
        this._sun.position.set(this.x - 24, 48, this.y + 21)
        this._sun.lookAt(this.x, 0, this.y)
        const f = Math.ceil(this.zoom * Math.max(1.5, wide * 1.15) / 8) * 8
        if (this._sun.shadowFrustum !== f) this._sun.shadowFrustum = f
    }

    /** The point of the field (mm) under a point of the page, some metres up */
    ground(clientX: number, clientY: number, height = 0): Point {
        const r = this.viewer.canvas.getBoundingClientRect(), nx = (clientX - r.left) / r.width * 2 - 1, ny = 1 - (clientY - r.top) / r.height * 2, cam = this._camera as any
        cam.updateMatrixWorld()
        const a = new Vector3(nx, ny, -1).unproject(cam), b = new Vector3(nx, ny, 1).unproject(cam), t = (a.y - height) / (a.y - b.y)
        return {x: Math.round((a.x + (b.x - a.x) * t) / mm), y: Math.round((a.z + (b.z - a.z) * t) / mm)}
    }

    /** What it shows now, as a picture. Nobody draws a page that is hidden: then it asks for one more frame itself */
    async shot(): Promise<string> {
        const frame = this.viewer.nextFrame()
        if (document.hidden) this.viewer.renderManager.dispatchEvent({type: 'animationLoop', deltaTime: 16, time: performance.now()} as any)
        await frame
        return this.viewer.canvas.toDataURL('image/jpeg', 0.92)
    }

    /** The point of the page over a point of the field (mm), some metres up */
    page(x: number, y: number, height = 0): Point {
        const r = this.viewer.canvas.getBoundingClientRect(), v = new Vector3(x * mm, height, y * mm).project(this._camera as any)
        return {x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height}
    }

    /** Which office of yours is under a point of the page, or -1 */
    onOffice(clientX: number, clientY: number): number {
        return this._sides[0].offices.findIndex(o => this._on(o.rect, 1.2, clientX, clientY) || this._on(signRect(o.rect), 3.2, clientX, clientY))
    }

    /** Somebody who is not yours, under a point of the page: a place in `npcs`, or a worker of the other company (-1 is their boss) */
    onOther(g: Game, clientX: number, clientY: number): {what: 'neighbour' | 'other', at: number, side: number} | undefined {
        const all = [...this._npcs.map(({figure}, at) => ({figure, what: 'neighbour' as const, at, side: 0})), ...sides(g).slice(1).flatMap(c => [{figure: this._sides[c.side].boss, what: 'other' as const, at: -1, side: c.side}, ...[...this._sides[c.side].workers].map(([at, figure]) => ({figure, what: 'other' as const, at, side: c.side}))])]
        const near = all.filter(o => o.figure.all.visible).map(o => {
            const q = o.figure.all.position, p = this.page(q.x / mm, q.z / mm, 1.1)
            return {o, far: Math.hypot(p.x - clientX, p.y - clientY)}
        }).sort((a, b) => a.far - b.far)[0] as {o: typeof all[number], far: number} | undefined
        return near && near.far < Math.max(24, 1.1 * this.viewer.canvas.clientHeight / this.zoom) ? {what: near.o.what, at: near.o.at, side: near.o.side} : undefined
    }
    /** Which of these is under a point of the page: what one sees first from above, and that is the one in front */
    first<T extends {rect: Rect, high: number}>(all: T[], clientX: number, clientY: number): T | undefined {
        for (let h = 18; h >= 0; h -= 0.4) {
            const p = this.ground(clientX, clientY, h), o = all.find(({rect: r, high}) => high >= h && p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h)
            if (o) return o
        }
        return undefined
    }
    /** A yellow frame on the ground around what you look at, or a ring under somebody */
    looksAt?: Rect | {what: 'neighbour' | 'other', at: number, side: number}
    private _frame?: Object3D
    private _drawFrame() {
        const o = this.looksAt, on = !!o && 'w' in o
        if (!this._frame) {
            this._frame = new Object3D()
            this._root.add(this._frame)
            for (let i = 0; i < 4; i++) {
                const m = this._mesh(this._shape('frame', () => new BoxGeometry(1, 0.05, 1) as any), this._frame, this._yellow)
                m.castShadow = m.receiveShadow = false
            }
        }
        this._frame.visible = on
        if (!on) return
        const wide = 0.28, x = o.x * mm - 0.5, z = o.y * mm - 0.5, w = o.w * mm + 1, d = o.h * mm + 1
        ;[[x + w / 2, z, w + wide, wide], [x + w / 2, z + d, w + wide, wide], [x, z + d / 2, wide, d], [x + w, z + d / 2, wide, d]].forEach(([a, b, c, e], i) => {
            const m = this._frame!.children[i]
            m.position.set(a, 0.1, b)
            m.scale.set(c, 1, e)
        })
    }

    /** Whose house or table is under a point of the page: a place in `npcs`, or -1. Of two houses the one in front */
    onHome(clientX: number, clientY: number): number {
        const all = HOMES.map((h, i) => ({i, front: h.house.x * Math.sin(YAW) + h.house.y * Math.cos(YAW), on: this._on(h.house, highOf(i, dayOf(this._game!)), clientX, clientY) || HAS_TABLE[i] && this._on(h.table, 1.4, clientX, clientY)}))
        return all.filter(o => o.on && isFound(this._game!, HOMES[o.i].house)).sort((a, b) => b.front - a.front)[0]?.i ?? -1
    }

    /** The scrap heap under a point of the page: a place in HEAPS, or -1 */
    onHeap(clientX: number, clientY: number): number {
        return HEAPS.findIndex(o => isFound(this._game!, o) && this._on(o, 1.8, clientX, clientY))
    }

    /** The server hall under a point of the page, or -1 */
    onHall(clientX: number, clientY: number): number {
        return this._sides[0].halls.findIndex(o => o.root.visible && (this._on(o.rect, 1.8, clientX, clientY) || this._on(signRect(o.rect), 3.4, clientX, clientY)))
    }

    /** Which of these stands is under a point of the page, or -1 */
    onStand(all: Point[], clientX: number, clientY: number): number {
        return all.findIndex(s => this._on({x: s.x - STAND.w / 2, y: s.y - STAND.h / 2, w: STAND.w, h: STAND.h}, 3.5, clientX, clientY))
    }

    /** Shows a stand or an office where it might be, red where it does not fit */
    ghost(at?: Point, fits = true, what: Placed = 'stand') {
        this._ghost.visible = !!at
        if (!at) return
        this._ghost.children.forEach((o, i) => o.visible = what === 'office' ? !i : what === 'hall' ? i === 1 : i > 1)
        this._ghost.position.set(at.x * mm, 0.03, at.y * mm)
        this._ghostMaterial.color.set(fits ? '#ffffff' : '#ff6a50')
    }

    /** What is going to stand there as soon as all of it is there */
    private _plan?: Object3D
    plan(at?: Point, what: Placed = 'stand') {
        if (!this._plan) {
            this._plan = this._ghost.clone()
            this._root.add(this._plan)
        }
        this._plan.visible = !!at
        if (!at) return
        this._plan.children.forEach((o, i) => o.visible = what === 'office' ? !i : what === 'hall' ? i === 1 : i > 1)
        this._plan.position.set(at.x * mm, 0.03, at.y * mm)
    }

    private _on(o: Rect, top: number, clientX: number, clientY: number) {
        for (let h = 0; h <= top; h += 0.4) {
            const p = this.ground(clientX, clientY, h)
            if (p.x > o.x && p.x < o.x + o.w && p.y > o.y && p.y < o.y + o.h) return true
        }
        return false
    }

    /** The point of the page over somebody, some metres up */
    over(who: 'you' | number | {id: number}, height: number) {
        const f = who === 'you' ? this._you : typeof who === 'number' ? this._npcs[who].figure : this._workers.get(who.id), p = (f ?? this._you).all.position
        return this.page(p.x / mm, p.z / mm, height)
    }

    /** One sees them: not when they are indoors, or work for you */
    shows = (i: number) => this._npcs[i].figure.all.visible

    /** A ring where somebody was sent */
    mark(p: Point) {
        this._ring.position.set(p.x * mm, 0.05, p.y * mm)
        this._ringAge = 0
    }

    /** You and all who work for you, as far as one sees them, and where on the page they are */
    private _mine(g: Game): {who: Mine, at: Point}[] {
        return team(g).flatMap(u => {
            const w = g.workers.find(o => o === u)
            if (u.away || w && !this._workers.has(w.id)) return []
            return [{who: w ? w.id : 'you', at: this.over(w ?? 'you', 1.1)}]
        })
    }
    /** You, or who works for you, under a point of the page */
    onMine(g: Game, clientX: number, clientY: number): Mine | undefined {
        const reach = Math.max(26, 1.1 * this.viewer.canvas.clientHeight / this.zoom), far = ({at}: {at: Point}) => Math.hypot(at.x - clientX, at.y - clientY)
        return this._mine(g).filter(o => far(o) < reach).sort((a, b) => far(a) - far(b))[0]?.who
    }
    /** The same for all in a box on the page */
    within(g: Game, a: Point, b: Point): Mine[] {
        return this._mine(g).filter(({at}) => at.x > Math.min(a.x, b.x) && at.x < Math.max(a.x, b.x) && at.y > Math.min(a.y, b.y) && at.y < Math.max(a.y, b.y)).map(o => o.who)
    }
    private _everybody(g: Game): [Figure, Person][] {
        const crews = sides(g).flatMap((c, i) => [[this._sides[i].boss, c.you] as [Figure, Person], ...c.workers.flatMap(w => {
            const f = this._sides[i].workers.get(w.id)
            return f ? [[f, w] as [Figure, Person]] : []
        })])
        return [...crews, ...g.npcs.map((n, i) => [this._npcs[i].figure, n] as [Figure, Person])]
    }

    reset(g: Game) {
        for (const [f, u] of this._everybody(g)) {
            f.from = f.to = {x: u.x, y: u.y}
            f.angle = Math.atan2(u.faceX, u.faceY)
        }
        for (const o of this._sides) {
            for (const f of o.workers.values()) f.all.visible = false
            for (const {benches} of o.offices) for (const b of benches) b.pieces = 0
        }
        this.selected = new Set()
        this._drawn = -9
        this._ringAge = 1
    }

    /** After every tick: where everybody was, and is */
    stepped(g: Game) {
        sides(g).forEach((c, i) => {
            const {workers, offices} = this._sides[i]
            c.offices.forEach((o, k) => {
                if (offices[k]?.isSmall === !o.level && offices[k].corner.x === o.x && offices[k].corner.y === o.y) return
                offices[k]?.root.removeFromParent()
                offices[k] = this._office(i, o, k ? 'OFFICE' : 'HQ')
                if (!k) offices[k].party = this._mesh(this._shape('party ' + Math.min(1, o.level), () => partyGeometry(Math.min(1, o.level))), offices[k].root)
                offices[k].party?.position.set(offices[k].rect.x * mm, 0, offices[k].rect.y * mm)
            })
            // who takes a job gets a shirt in the colour of the company
            for (const w of c.workers) {
                let f = workers.get(w.id)
                if (f?.all.visible || w.away) continue
                if (!f) workers.set(w.id, f = this._figure(inYours(lookOf(w.id), i)))
                f.from = f.to = {x: w.x, y: w.y}
            }
            offices.flatMap(o => o.benches).slice(0, c.tables.length).forEach((b, k) => {
                const pieces = piecesIn(c.tables[k])
                if (pieces > b.pieces) b.dropped = this._time
                b.pieces = pieces
            })
        })
        for (const [f, u] of this._everybody(g)) {
            f.from = f.to
            f.to = {x: u.x, y: u.y}
        }
    }

    private _tint(color: string) {
        let m = this._tints.get(color)
        if (!m) this._tints.set(color, m = this._outside(new PhysicalMaterial({color, roughness: 0.95, metalness: 0})))
        return m
    }
    /** All that shows whose it is, or not */
    private _colour() {
        const on = !!this.colours
        if (on === this._coloured < 0) {
            // pale: one colour for all that has many
            for (const m of [this._solid, this._leaves] as any[]) {
                m.vertexColors = !on
                m.color.set(on ? PALE : '#ffffff')
                m.needsUpdate = true
            }
            for (const {material, color} of this._ground) material.color.copy(color).lerp(new Color(PALE), on ? 0.72 : 0)
        } else if (!on || this._time - this._coloured < 0.25) return
        this._coloured = on ? this._time : -9
        for (const {mesh, people} of this._houses) mesh.material = (on ? this._tint(this.colours!(people)) : this._solid) as any
        this._sides.forEach(({root, wires, offices, stands, workers, boss}, i) => {
            const mine = this._tint(COLORS[i][0])
            for (const o of [root, ...wires, ...offices.map(p => p.root), ...this._sides[i].halls.map(p => p.root), ...stands.map(p => p.all), ...[...workers.values(), boss].map(p => p.all)]) o.traverse((m: any) => {
                if (m.material === (on ? this._solid : mine)) m.material = on ? mine : this._solid
            })
        })
    }

    /** The area as it is on this day. A company that builds on gets the look of that year, and the roofs of the homes change one after the other */
    private _years(g: Game) {
        const day = dayOf(g), yearAt = (d: number) => YEARS.first + YEARS.each * Math.max(0, d)
        if (day === this._today) return
        this._today = day
        for (const o of this._grows) {
            const {firm, kind, nth} = o
            let key = '', make: () => BufferGeometry
            if (firm === undefined) {
                const style = styleOf(yearAt(day - nth % 3))
                key = `roof ${kind} ${style}`
                make = () => onRoofGeometry(kind, style)
            } else {
                const floors = floorsOf(firm, day), style = styleOf(yearAt(builtOn(firm, day))), grows = isGrowing(firm, day)
                key = `firm ${firm} ${floors} ${style} ${grows}`
                make = () => firmGeometry(firm, floors, style, grows)
            }
            if (key === o.was) continue
            o.was = key
            o.mesh.geometry = this._shape(key, make) as any
        }
    }

    /** How far the buildings are closed: 0 is open, 1 is with a roof */
    private _closed = 0
    /** From far away one sees houses, and no people in them: then offices and halls have walls and a roof. They rise when one goes away, and sink when one comes near */
    private _close(dt: number) {
        const isFar = this.viewer.canvas.clientHeight / this.zoom < (this._closed > 0.5 ? 13 : 12)
        this._closed = Math.max(0, Math.min(1, this._closed + (isFar ? dt : -dt) * 4))
        for (const {offices, halls} of this._sides) for (const {lid} of [...offices, ...halls]) {
            lid.visible = this._closed > 0
            lid.scale.y = Math.max(0.01, 1 - (1 - this._closed) ** 2)
        }
    }
    /** `part`: how much of the next tick has gone by. `dt`: seconds for all that moves by itself */
    draw(g: Game, part: number, dt: number) {
        this._years(g)
        this._time += dt
        this._game = g
        this._close(dt)
        this._uncover(g)
        this._colour()
        const now = this._time, look = eyes(g), all = sides(g), crews = all.flatMap(c => c.workers)
        // the light of the hour: full by day, blue at night, never so dark that one sees nothing
        const hour = hourOf(g), sunny = Math.max(0, Math.min(1, (hour - 5) / 2, (20.5 - hour) / 2)), dark = sunny < 0.45
        this._sun.intensity = 0.75 + 1.95 * sunny
        // gold in the morning and in the evening
        const low = Math.max(0, 1 - Math.abs(sunny - 0.55) / 0.45)
        this._sun.color.copy(this._night).lerp(this._day, sunny).lerp(this._gold, low * 0.7)
        this._sky.time.value = now
        this._sky.clouds.value = 0.3 * sunny
        this._weather(g, dt, sunny)
        this._hemi.intensity = 0.75 + 1.25 * sunny
        this._hemi.color.copy(this._night).lerp(this._day, sunny)
        this._paperMaterial.color.copy(PAPER_NIGHT).lerp(PAPER, sunny)
        all.forEach((c, i) => this._drawCompany(g, c, this._sides[i], look, part, dt, dark))
        this._drawFrame()
        const o = this.looksAt, seen = o && !('w' in o) ? o.what === 'neighbour' ? this._npcs[o.at]?.figure : o.at < 0 ? this._sides[o.side].boss : this._sides[o.side].workers.get(o.at) : undefined
        const under = [...[...this.selected].map(k => k === 'you' ? this._you : this._workers.get(k)), seen].filter(f => f?.all.visible)
        while (this._rings.length < under.length) {
            const m = this._mesh(this._shape('under', () => new RingGeometry(0.62, 0.8, 36).rotateX(-Math.PI / 2) as any), this._root, this._yellow)
            m.castShadow = m.receiveShadow = false
            this._rings.push(m)
        }
        this._rings.forEach((m, i) => {
            const at = under[i]?.all.position
            m.visible = !!at
            if (at) m.position.set(at.x, at.y + 0.05, at.z)
        })
        for (const {mesh, people, house} of this._windows) mesh.visible = dark && isFound(g, house) && people.some(i => g.npcs[i].doing !== 'sleeps' && (g.npcs[i].doing !== 'works' || !!crews.find(w => w.id === i)?.away && hour < 22 && hour > 6))
        g.npcs.forEach((n, i) => {
            const {figure, table} = this._npcs[i], pays = n.doing === 'pays' || n.doing === 'buys', eats = n.doing === 'eats', sits = (n.doing === 'home' || eats) && NPCS[i].seat === 'sits' && !!table, rests = isResting(lifeOf(n), hour), own = owns(n, 'computers')
            const bench = n.doing === 'strolls' && n.goal?.what === 'garden' && !n.path.length && n.x === n.goal.x && n.y === n.goal.y
            // who has no table is indoors at home
            figure.all.visible = n.doing !== 'sleeps' && n.doing !== 'works' && (!!table || n.doing !== 'home' && !eats) && sees(look, n)
            this._move(figure, n, part, dt, sits || bench ? 'sit' : pays || eats ? 'carry' : undefined, eats ? 'apples' : n.holds?.what, bench ? 0.5 : eats ? 5 : rests ? 0.6 : own ? 22 : (HASTE[NPCS[i].trade] ?? 7) * 1.4)
            // on a bench: back onto it, and still
            if (bench) {
                figure.all.position.x -= n.goal!.looks.x * mm * 0.4
                figure.all.position.z -= n.goal!.looks.y * mm * 0.4
            }
            if (sits) figure.all.position.y = 0.06
            figure.coins.visible = pays
            if (!table) return
            const {thing, computer, better, goods, lamp} = table, best = things('desktops').find(k => owns(n, k))
            lamp.visible = dark && (n.doing === 'home' || eats)
            thing.visible = !own
            const lies = craftOf(n) ? packs(n, waresOf(n)) : 0
            goods.forEach((m, k) => m.visible = k < lies)
            computer.all.visible = own && !best
            this._put(better, best)
        })

        this._scrap.forEach((m, i) => m.visible = !!g.places.heap[i * LOAD])
        this._ringAge = Math.min(1, this._ringAge + dt * 2)
        this._ring.visible = this._ringAge < 1
        this._ring.scale.setScalar(0.35 + this._ringAge * 0.5)
        ;(this._ring.material as any).opacity = 1 - this._ringAge
        this.aim()
        this.viewer.renderManager.resetShadows()
        this.viewer.setDirty()
    }

    /** Smoke rises, and birds circle by day */
    private _weather(g: Game, dt: number, sunny: number) {
        const now = this._time
        for (const o of this._smoke) {
            o.age = (o.age + dt * 0.16) % 1
            o.mesh.visible = isFound(g, o.house!) && this.zoom < 90
            const k = o.age, s = 0.35 + k * 1.25
            o.mesh.position.set(o.at.x + k * k * 2.6 + Math.sin(now + o.at.x + k * 5) * 0.16, o.at.y + k * 3.4, o.at.z - k * 0.8)
            // it gets thin at the end
            o.mesh.scale.setScalar(k > 0.7 ? s * (1 - k) / 0.3 : s)
        }
        this._birds.forEach(({all, wings, turn}, i) => {
            const k = now * 0.11 + turn * 0.4, x = 105 + Math.sin(k) * 82, z = 66 + Math.sin(k * 1.7 + 1) * 48, side = i % 2 ? 1 : -1, row = (i + 1) >> 1
            all.visible = sunny > 0.5
            all.position.set(x, 17 + Math.sin(k * 3) * 1.5, z)
            all.rotation.set(0, Math.atan2(Math.cos(k) * 82, Math.cos(k * 1.7 + 1) * 48 * 1.7), 0)
            all.translateX(side * row * 1.3)
            all.translateZ(-row * 1.2)
            wings.forEach((m, w) => m.rotation.z = (w ? 1 : -1) * (Math.sin(now * 9 + i) * 0.55 + 0.1))
        })
    }

    /** A company: `c` is the game from its side, and `look` where yours look from. Of the others one sees only what one has found, and people only while somebody of yours is near */
    private _drawCompany(g: Game, c: Game, o: Side, look: Point[], part: number, dt: number, dark: boolean) {
        const u = c.you, now = this._time, mine = c.side === 0, near = (p: Point) => mine || sees(look, p), found = mine || isFound(g, BASES[c.side].office) || isFound(g, BASES[c.side].garage)
        o.root.visible = found
        o.boss.all.visible = !u.away && !c.over && near(u)
        this._move(o.boss, u, part, dt, u.busy ? 'work' : u.job === 'stuck' ? 'stuck' : undefined, u.holds?.what)
        o.boss.coins.visible = false
        for (const [id, figure] of o.workers) {
            const w = c.workers.find(k => k.id === id), {all} = figure
            figure.coins.visible = false
            all.visible = !!w && !w.away && near(w)
            if (!w || w.away) continue
            this._move(figure, w, part, dt, w.busy ? 'work' : w.job === 'stuck' ? 'stuck' : undefined, w.holds?.what)
        }
        c.stands.forEach(({level}, k) => {
            if (o.stands[k]?.level === level) return
            o.stands[k]?.all.removeFromParent()
            o.stands[k] = this._stand(c.side, level)
        })
        o.stands.forEach(({all, parts, closed, planks, shelf}, k) => {
            const s = c.stands[k] as Stand | undefined
            all.visible = !!s && (mine || isSeen(g, s))
            if (!s) return
            all.position.set(s.x * mm, 0, s.y * mm)
            parts.forEach((m, i) => m.visible = s.done || i < (s.work?.step ?? 0))
            closed.visible = s.done && !isOpen(c, k)
            if (closed.visible) parts[parts.length - 1].visible = false
            planks.visible = !s.done && (s.work?.step ?? 0) < 3
            shelf.forEach((spot, i) => this._put(spot, s.shelf[i]))
        })
        const {wires, routes} = NETS[c.side]
        o.wires.forEach((m, i) => m.visible = c.wires[i] && (mine || wires[i].line.some(p => isSeen(g, p))))
        o.pulses.forEach(({mesh, way, long}, i) => {
            mesh.visible = isConnected(c, i) && lineOf(g, i) === c.side && (mine || isFound(g, routes[i].house))
            if (!mesh.visible) return
            let left = (now * 14 + i * 17) % long
            for (let k = 1; k < way.length; k++) {
                const d = way[k].distanceTo(way[k - 1])
                if (left <= d || k === way.length - 1) {
                    mesh.position.lerpVectors(way[k - 1], way[k], Math.min(1, left / Math.max(d, 0.01)))
                    break
                }
                left -= d
            }
        })
        c.halls.forEach((h, k) => {
            // in another game it stands somewhere else
            if (o.halls[k] && (o.halls[k].at.x !== h.x || o.halls[k].at.y !== h.y)) o.halls[k].root.removeFromParent()
            if (o.halls[k]?.at.x !== h.x || o.halls[k].at.y !== h.y) o.halls[k] = this._hall(c.side, h)
            const {root, rect, pads, spots, lights} = o.halls[k]
            root.visible = mine || isFound(g, rect)
            pads.forEach((m, i) => m.visible = i < h.racks.length)
            spots.forEach((spot, i) => this._put(spot, h.racks[i]))
            lights.forEach((m, i) => m.visible = !!h.racks[i] && Math.sin(now * (3 + i % 5) + i * 1.9) > -0.35)
        })
        // another game: that hall is not there
        o.halls.forEach(({root}, k) => root.visible &&= k < c.halls.length)
        for (const p of o.offices) p.root.visible = false
        if (!found && c.offices.length < 2) return
        o.light.visible = dark && !c.over && !isHome(c)
        const geometry = isHome(c) ? this._shape('home ' + c.side, () => homeGeometry(c.side)) : this._shape('garage ' + c.side, () => garageGeometry(c.side))
        if (o.house.geometry !== geometry as any) o.house.geometry = geometry as any
        o.ages.forEach((m, n) => m.visible = n > 0 && n <= c.age)
        if (o.offices[0]?.party) o.offices[0].party.visible = c.age > 0
        const first = officeAt(c.offices[0]).office
        o.jobs.visible = c.hires.length > 0
        o.jobs.position.set((first.x + (c.offices[0].level ? 11500 : 4700)) * mm, 0, (first.y + first.h + 1300) * mm)
        const crew = team(c)
        o.offices.forEach(({root, rect, stuff, yard, cables, row}, n) => {
            root.visible = n < c.offices.length && (!n ? found : mine || isFound(g, rect))
            if (!root.visible) return
            const part_ = (k: InOffice) => c.places[k].slice(n * MOST[k], (n + 1) * MOST[k])
            for (const k of STUFF) this._stack(stuff[k], part_(k), row[k])
            this._stack(yard, part_('done'), row.done)
            this._stack(cables, part_('cables'), row.cables)
        })
        // on each table: what it is made from, its pieces, and the computer they become
        o.offices.flatMap(p => p.benches).slice(0, c.tables.length).forEach(({all, lies, loose, making, lamp, dropped}, k) => {
            const t = c.tables[k], {work: w, ready} = t, old = w?.flow === 'build', apart = old && w!.step === 0, pieces = piecesIn(t), who = crew.find(p => p.table === k), rests = (Object.entries(t.lies) as [ResourceId, number][]).flatMap(([what, n]) => Array.from({length: n}, () => what))
            all.visible = k % MOST.tables < SIZES.office[c.offices[officeOf(k)].level].tables
            // goods that wait there for the others
            const joins = apart ? [...STUFF] : w?.flow === 'desktop' ? w.step < 2 ? [...STUFF].slice(w.step) : ['desktop'] : w?.flow === 'server' ? w.step < 2 ? ['metal', 'chips'] : ['server'] : ready && ready !== 'computer' ? [ready] : rests
            lies.forEach((p, i) => this._put(p, joins[i] as ResourceId | undefined))
            loose.forEach((m, i) => m.visible = old && !apart && i >= pieces)
            making.pieces.forEach((m, i) => {
                m.visible = i < pieces
                const drop = i === pieces - 1 && !ready ? Math.min(1, (now - dropped) / 0.3) : 1
                m.position.y = (1 - drop * drop) * 0.9
            })
            // before it is on for good, it flickers
            making.glow.visible = ready === 'computer' || old && pieces === PIECES.length && w!.done > 6 && Math.sin(w!.done * 1.7) > 0
            lamp.visible = dark && !!who?.busy
        })
    }
}
