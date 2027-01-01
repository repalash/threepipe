import * as tp from 'threepipe'
import {_testFinish, _testStart, Box3B, BufferGeometry, Color, IObject3D, Mesh, RuntimeGeneratorPlugin, SSAOPlugin, ThreeViewer, Vector3} from 'threepipe'
import {Blocks, type Derivation, derivation, type Node, picked, roundShape, softShapes} from './blocks.js'
import {type Body, build, drawn, type Event, groundAt, pieces, standing} from './build.js'
import {Dust, Fire} from './dust.js'
import type {Engine, GrammarText, ShapeModel} from './engine.js'
import {fall, type Fallen, physics} from './fall.js'
import {grips} from './grips.js'
import {Handles} from './handles.js'
import {Made, type Piece} from './made.js'
import {Marks} from './marks.js'
import {copyOf, extent, from, grown, inTurn, landings, lifted, lowered, type Pose, poseOf, recorded, still, until, type Way} from './motion.js'
import {above, FALL, type Other, others, pack, Trees, which} from './many.js'
import {hit, lineage, Outline} from './pick.js'
import {Blend, Place} from './scene.js'
import {LATE, type Step, storyOf} from './stories.js'

// import.meta.url through a const: the dev server rewrites `new URL('…', import.meta.url)` as an asset URL
const here = import.meta.url
const GENERATORS = new URL('../../generators/dist/', here).href
const GRAMMARS = new URL('../../generators/grammars/', here).href

const THINGS: Record<string, {title: string, name: string, /** which way it faces */ side: number, first: Record<string, number>}> = {
    ruins: {title: 'Ruins', name: 'ruin', side: 1, first: {Plan: 4}},
    cottage: {title: 'Cottage', name: 'cottage', side: -1, first: {}},
    rocket: {title: 'Rocket', name: 'rocket', side: 1, first: {}},
}
/** a longer lens stands further off (from 42 degrees to the original's 29) */
const LENS = Math.tan(21 * Math.PI / 180) / Math.tan(14.5 * Math.PI / 180)
const KINDS = ['', 'Hall', 'Arcade', 'Shrine', 'Temple', 'Theatre']
const ICONS = {
    undo: 'M9 5l-6 6 6 6M3 11h12q6 0 6 8', redo: 'M15 5l6 6-6 6m6-6H9q-6 0-6 8', fit: 'M3 9V4h6m6 0h6v5m0 6v5h-6m-6 0H3v-5M9 9h6v6H9z', reset: 'M3 12a9 9 0 1 0 2-5L3 9m0-5v5h5',
    many: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', dice: 'M7 3h10q4 0 4 4v10q0 4-4 4H7q-4 0-4-4V7q0-4 4-4zM8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01', play: 'M7 4l13 8-13 8z', pause: 'M8 4v16M16 4v16', next: 'M9 5l7 7-7 7', back: 'M15 5l-7 7 7 7',
}
const svg = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

/** What the rules make of some numbers: the model, its tree of boxes, and the shapes of those pieces that are no box */
interface Derived {model: ShapeModel, tree: Derivation, shapes: Map<Node, BufferGeometry>}
interface Numbers {seed: number, params: Record<string, number>}

async function init() {
    const cover = {
        /** how far the page is, 0 to 1 */
        to(k: number) { el('cover').style.setProperty('--done', String(k)) },
        off() { el('cover').classList.add('off') },
    }
    const viewer = new ThreeViewer({canvas: el<HTMLCanvasElement>('mcanvas'), msaa: true, renderScale: Math.min(2, devicePixelRatio), plugins: [SSAOPlugin]})
    viewer.renderEnabled = false
    const place = new Place(viewer), blend = new Blend(viewer), blocks = new Blocks(), marks = new Marks(), dust = new Dust(), fire = new Fire(), outline = new Outline(), made = new Made()
    const generators = viewer.addPluginSync(RuntimeGeneratorPlugin)
    generators.trustedUrls.push(GENERATORS)
    for (const o of [blocks, marks, dust, fire, outline, made.leaving]) viewer.scene.addObject(o, {addToRoot: true})
    cover.to(0.12)

    // how much of its files is here, for whatever is being made
    const files = new Map<string, number>()
    viewer.assetManager.importer.addEventListener('importFile', (e: any) => {
        files.set(e.path, e.state === 'done' || e.state === 'error' ? 1 : e.progress ? Math.min(0.95, e.progress / 100) : files.get(e.path) ?? 0)
        const k = [...files.values()].reduce((a, b) => a + b, 0) / files.size
        cover.to(0.3 + 0.65 * k)
        el('busy').style.setProperty('--done', String(k))
    })
    /** something is being made: said, with how far it is */
    const busy = (what: string | null) => { el('busy').hidden = !what; if (what) { files.clear(); el('busy').style.setProperty('--done', '0'); el('busy-what').textContent = what } }

    const [grammar] = await Promise.all([
        import(/* @vite-ignore */ GENERATORS + 'lib/grammar/index.js') as Promise<Engine>, place.load(),
        viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr').catch(() => console.warn('The meadow goes without its surroundings')),
    ])
    cover.to(0.3)

    const now = {
        name: '', seed: 0, text: '', params: {} as Record<string, number>, specs: {} as GrammarText['params'], first: {} as Record<string, number>,
        meshes: undefined as Record<string, string> | undefined, colors: {} as Record<string, string>,
        /** the step of the story, or -1: the finished thing */
        step: -1,
        t: 0, end: 0, seen: 0, playing: false, waited: 0, /** (a film goes on by its own clock) */ held: false, /** how much faster than in the world everything goes: nobody waits for a step */ speed: 2,
    }
    /**
     * Counts what is asked to be made, and the steps gone to: neither puts an end to the other. What is asked last is
     * done: whatever waits (for a file, a picture, the physics) looks after it whether it was overtaken, and stops then
     */
    let model: ShapeModel, asked = 0, stepped = 0, building: Promise<unknown> | undefined
    const side = () => THINGS[now.name].side, story = (): Step[] => storyOf(now.name, now.params)
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

    const kept = new Map<string, Derived>(), soft = softShapes()
    let round: Record<string, BufferGeometry> = {}
    function derive(params: Record<string, number>, seed = now.seed): Derived {
        const key = JSON.stringify([now.name, seed, Object.entries(params).filter(([k]) => k in now.specs || k in now.first)]), had = kept.get(key)
        if (had) return had
        const g = grammar.parseGrammarText(now.text), interp = grammar.grammarInterpreter(g), {width: w, depth: d} = params
        interp.seed = seed
        interp.traces = []
        for (const {name: k} of g.attrs) interp.setAttr(k, params[k])
        const of = interp.derive(grammar.scopeNew([-w / 2, 0, -d / 2], [0, 0, 0, 1], [w, 0, d]), g.root ?? 'Lot'), tree = derivation(of, interp.traces), shapes = new Map<Node, BufferGeometry>()
        const plain = grammar.buildObject(tp, of, grammar.grammarRegistry({meshes: now.meshes}, tp, new Map()).registry, {instancing: false})
        for (const o of plain.children as unknown as Mesh[]) {
            const i = (o.userData as {terminals: number[]}).terminals[0], t = of.terminals[i]
            if (t.face_profile !== 'Rectangle' || now.meshes?.[t.mesh_id] === 'round') shapes.set(tree.leaves[i], o.geometry)
        }
        for (const n of tree.leaves) if (soft[n.mesh!] ?? round[n.mesh!]) shapes.set(n, soft[n.mesh!] ?? round[n.mesh!])
        if (kept.size > 60) kept.clear()
        const out = {model: of, tree, shapes}
        kept.set(key, out)
        return out
    }
    /** as it was before the years went by, and as it is */
    const young = () => derive('Decay' in now.params ? {...now.params, Decay: 0} : now.params), old = () => derive(now.params)
    const yearsAt = () => story().findIndex(k => k.years), carveAt = () => story().findIndex(k => k.carve), growAt = () => { const k = story().findIndex(o => o.grow); return k < 0 ? Infinity : k }, flyAt = () => { const k = story().findIndex(o => o.fly); return k < 0 ? Infinity : k }

    // ── The colours of the blocks: their materials', a little paler, so that a block is not taken for the real thing
    const painted = new Map<string, Color>()
    function paint(n: Node): Color {
        // (a block of several pieces: as most of them are)
        const all = pieces(n), times = new Map<string | undefined, number>()
        for (const o of all) times.set(o.material, (times.get(o.material) ?? 0) + 1)
        const most = [...times].reduce((a, b) => b[1] > a[1] ? b : a)[0], of = all.find(o => o.material === most)!
        const hex = /tree|shrub|tuft/i.test(of.mesh!) ? '#7fa052' : now.colors[of.material ?? ''] ?? '#e6dcc8'
        let c = painted.get(hex)
        if (!c) painted.set(hex, c = new Color(hex).multiplyScalar(0.7))
        return c
    }
    const DUST = new Color('#b8a684'), SAWDUST = new Color('#d9ccb0'), SMOKE = new Color('#e9e6e0')
    /** only stone knocks up dust: a plank, a panel or a turf does not */
    const stony = (n: Node | undefined) => !!n && /stone|cobble|slate|paver|marble|drum|rock/i.test(n.leaf === undefined ? pieces(n)[0].material ?? '' : n.material ?? '')

    // ── What is to be seen now: blocks, real pieces, and what lies about
    let bodies: Body[] = [], real: {piece: Piece, way: Way}[] = [], litter: {piece: Piece, put(o: Pose | null): void, home: Pose, way: Way}[] = [], events: Event[] = [], grass: readonly Pose[] = []
    /** what fell when the years went by, for these numbers */
    let ruin: {key: string, fallen: Fallen[], gone: Node[]} | null = null
    const out = poseOf()

    function clearLitter() { for (const o of [...made.leaving.children]) o.removeFromParent(); litter = [] }

    /** What the years leave standing, what they bring down, and how it falls */
    async function decline(): Promise<{fallen: Fallen[], gone: Node[]}> {
        const key = JSON.stringify([now.name, now.seed, now.params])
        if (ruin?.key === key) return ruin
        const at = yearsAt(), before = standing(young().tree, story(), at - 1), after = picked(old().tree, [{not: ['Grove']}]).filter(n => !LATE.includes(n.mesh!))
        const left = new Set<Node>(), stays: Node[] = []
        for (const n of before) {
            const o = after.find(k => !left.has(k) && k.mesh === (n.mesh ?? k.mesh) && k.box.p.distanceToSquared(n.box.p) < 0.02)
            if (o) { left.add(o); stays.push(n) }
        }
        const kept2 = new Set(stays), gone = before.filter(n => !kept2.has(n) && n.mesh !== 'Water')
        // from one side to the other, the upper ones of a place first
        const order = gone.map(n => (n.box.p.x + n.box.p.z * 0.6) * side() * 0.6 - n.box.p.y * 1.4)
        const fallen = gone.length ? await fall(stays.map(n => n.box), gone.map(n => n.box), inTurn(order, Math.min(0.16, 1.7 / gone.length), 0.5), 5) : []
        const fell = {key, fallen, gone}
        // (for the numbers it was worked out for)
        if (key === JSON.stringify([now.name, now.seed, now.params])) ruin = fell
        return fell
    }
    /** the blocks a step leaves, with what has fallen where it lies */
    function resting(step: number): {bodies: Body[], fallen: Fallen[]} {
        const at = yearsAt(), past = at >= 0 && step >= at, of = past ? young().tree : young().tree, gone = past && ruin ? new Set(ruin.gone) : null
        return {bodies: standing(of, story(), Math.min(step, at < 0 ? step : Math.min(step, at))).filter(n => !gone?.has(n)).map(n => ({node: n, of: n, pose: n.box, way: still(n.box)})), fallen: past && ruin ? ruin.fallen : []}
    }
    const lying = ({pose, track}: Fallen): Pose => { const o = copyOf(pose), a = track.length - 7; o.p.set(track[a], track[a + 1], track[a + 2]); o.q.set(track[a + 3], track[a + 4], track[a + 5], track[a + 6]); return o }
    const debris = (l: readonly Fallen[], start = 0, gone = ruin?.gone): Body[] => l.map(o => ({node: null, of: gone![o.of], pose: o.pose, way: start < 0 ? still(lying(o)) : recorded(o.pose, o.track, start)}))
    /** what fell, as real stones: each a copy of one like it */
    function strew(l: readonly Fallen[], when: (o: Pose) => number) {
        clearLitter()
        for (const f of l) {
            const {mesh} = ruin!.gone[f.of], like = made.pieces.filter(o => o.leaf.mesh === mesh), o = lying(f)
            if (!like.length) continue
            const piece = like.reduce((a, b) => a.home.s.distanceToSquared(f.pose.s) < b.home.s.distanceToSquared(f.pose.s) ? a : b), copy = made.ghost(piece)
            litter.push({piece, put: copy.put, home: o, way: from(still(o), when(o))})
        }
    }

    function begin(end: number) {
        now.t = calm ? 1e3 : 0
        now.seen = now.waited = 0
        now.end = end
        dust.settle()
        draw()
    }

    /** the pieces that go up */
    const flying = () => new Set(picked(old().tree, story()[flyAt()].fly!.map(rule => ({rule}))))

    /** This step (or the finished thing) with everything at rest */
    function settle() {
        const step = now.step, finished = step < 0, carve = carveAt()
        marks.all = finished ? [] : drawn(young().tree, story(), Math.min(step, carve - 1), side(), false).marks
        events = []
        const real2 = finished || step >= carve
        if (real2 && made.object) {
            const up = !finished && step >= flyAt() ? flying() : null
            real = made.pieces.filter(o => !up?.has(o.leaf) && (finished || step >= growAt() || !LATE.includes(o.leaf.mesh!))).map(piece => ({piece, way: still(piece.home)}))
            bodies = []
            // (what fell in the story stays lying, until its numbers are others)
            if (finished && ruin?.key !== JSON.stringify([now.name, now.seed, now.params])) clearLitter(); else strew(ruin?.fallen ?? [], () => 0)
        } else {
            real = []
            clearLitter()
            // (the real pieces are not here yet: their blocks)
            const all = resting(real2 ? carve - 1 : step)
            bodies = finished ? old().tree.leaves.map(n => ({node: n, of: n, pose: n.box, way: still(n.box)})) : [...all.bodies, ...debris(all.fallen, -1)]
        }
        room()
        begin(0)
    }
    const room = () => { const a = young(), b = old(); blocks.room(new Map([...a.shapes, ...b.shapes]), a.tree.leaves.length + b.tree.leaves.length + 200) }

    /** The step, as it is done */
    async function play() {
        const step = now.step, k = story()[step], ask = asked, turn2 = stepped
        room()
        real = []
        if ((k.carve || k.grow || k.fly) && !made.object) {
            // these are done with the real pieces, which are still being made: the blocks stand till then, and `show` plays it
            const rest = resting(step)
            marks.all = drawn(young().tree, story(), step - 1, side(), false).marks
            bodies = [...rest.bodies, ...debris(rest.fallen, -1)]
            events = []
            begin(1)
            return
        }
        if (k.years) {
            // the sun goes round, and what the dice have chosen falls
            const {fallen} = await decline(), rest = resting(step), start = 0.7
            if (ask !== asked || turn2 !== stepped) return
            bodies = [...rest.bodies, ...debris(fallen, start)]
            events = fallen.flatMap(o => o.hits.map(([t, speed]): Event => ({t: t + start, what: 'hit', pose: o.pose, of: ruin!.gone[o.of], much: speed}))).sort((a, b) => a.t - b.t)
            marks.all = drawn(young().tree, story(), step - 1, side(), false).marks
            begin(Math.max(3.2, ...fallen.map(o => start + quiet(o))))
            return
        }
        if (k.fly) {
            const up = flying(), start = 0.9
            marks.all = drawn(young().tree, story(), step - 1, side(), false).marks
            bodies = []
            real = made.pieces.map(piece => ({piece, way: up.has(piece.leaf) ? lifted(piece.home, start, 5) : still(piece.home)}))
            const engines = made.pieces.filter(o => o.leaf.mesh === 'Nozzle').map(o => o.home), under = poseOf(new Vector3(engines[0].p.x, 0.62, engines[0].p.z).lerp(new Vector3(engines.at(-1)!.p.x, 0.62, engines.at(-1)!.p.z), 0.5), undefined, new Vector3(3, 0.2, 3))
            events = Array.from({length: 26}, (_, i): Event => ({t: 0.25 + i * 0.1, what: 'blast', pose: under, much: i < 16 ? 1 : 1 - (i - 16) / 10}))
            begin(4.6)
            return
        }
        if (k.carve || k.grow) {
            const main = made.pieces.filter(o => !LATE.includes(o.leaf.mesh!)), late = made.pieces.filter(o => LATE.includes(o.leaf.mesh!)), rest = resting(step)
            marks.all = drawn(young().tree, story(), step - 1, side(), false).marks
            grass = main.map(o => o.home)
            if (k.carve) {
                // the work goes over it from one side to the other: where it has been, the block is its real piece
                const across = (o: Pose) => (o.p.x + o.p.z * 0.6) * side() + o.p.y * 0.35, l = [...main.map(o => across(o.home)), ...rest.fallen.map(o => across(lying(o)))], lo = Math.min(...l), hi = Math.max(...l)
                const when = (o: Pose) => 0.3 + 3.4 * (across(o) - lo) / Math.max(0.1, hi - lo)
                real = main.map(piece => ({piece, way: from(still(piece.home), when(piece.home))}))
                // (what a finishing touch draws, a path's paving, comes with it at the end: its block waits for that)
                const worked = new Set(main.map(o => o.leaf.box.p.toArray().map(v => v.toFixed(2)).join()))
                bodies = [...rest.bodies, ...debris(rest.fallen, -1)].map(b => { const o = poseOf(); b.way.at(0, o); const own = !b.node || b.node.leaf === undefined || worked.has(b.node.box.p.toArray().map(v => v.toFixed(2)).join()); return {...b, way: until(still(copyOf(o)), own ? when(o) : 3.9)} })
                strew(rest.fallen, when)
                events = main.map((o): Event => ({t: when(o.home), what: 'work', pose: o.home, of: o.leaf, much: Math.cbrt(o.home.s.x * o.home.s.y * o.home.s.z)})).sort((a, b) => a.t - b.t)
                begin(3.9)
                return
            }
            strew(rest.fallen, () => 0)
            bodies = []
            const plants = late.filter(o => o.leaf.mesh !== 'Jar'), jars = late.filter(o => o.leaf.mesh === 'Jar'), order = plants.map(o => (o.home.p.x + o.home.p.z * 0.6) * side()), starts = inTurn(order, Math.min(0.22, 1.6 / Math.max(1, plants.length)), 0.2)
            const down = landings(jars.map(o => o.home), inTurn(jars.map(o => o.home.p.x), 0.35, 1.7))
            real = [...main.map(piece => ({piece, way: still(piece.home)})), ...plants.map((piece, i) => ({piece, way: grown(piece.home, starts[i], /tuft/i.test(piece.leaf.mesh!) ? 0.9 : 2)})), ...jars.map((piece, i) => ({piece, way: lowered(piece.home, down[i])}))]
            events = [...plants.map((o, i): Event => ({t: starts[i], what: 'grow', pose: o.home, of: o.leaf, much: 1})), ...jars.map((o, i): Event => ({t: down[i], what: 'land', pose: o.home, of: o.leaf, much: 0.4}))].sort((a, b) => a.t - b.t)
            begin(Math.max(1, ...real.map(o => o.way.end)))
            return
        }
        clearLitter()
        const all = build(young().tree, story(), step, side())
        bodies = all.bodies
        marks.all = all.marks
        events = all.events
        begin(all.end)
    }
    /** when a fallen thing has come to rest */
    function quiet({track}: Fallen): number { const n = track.length / 7; let i = n - 1; while (i > 0 && Math.hypot(track[i * 7] - track[(n - 1) * 7], track[i * 7 + 1] - track[(n - 1) * 7 + 1], track[i * 7 + 2] - track[(n - 1) * 7 + 2]) < 0.03) i--; return i / 60 }

    /** the others round it, when one looks at many */
    let crowd: Other[] = [], clock = 0
    const trees = new Trees()
    viewer.scene.addObject(trees.object, {addToRoot: true})

    // ── A frame
    let live: Derived | null = null, heard = 0
    /** what of the events is heard or raises dust, up to now */
    function happen(until2: number, since: number) {
        for (const e of events) {
            if (e.t <= since || e.t > until2) continue
            const c = e.of ? paint(e.of) : DUST
            switch (e.what) {
            case 'land':
                if (stony(e.of)) dust.ring(e.pose, DUST, Math.min(1, 0.2 + e.much * 0.4))
                break
            case 'hit': {
                const b = bodies.find(o => o.pose === e.pose)
                if (!b) break
                b.way.at(e.t, out)
                dust.ring(out, DUST, Math.min(1, e.much / 7))
                dust.chips(out, c, Math.round(Math.min(5, e.much)), groundAt(out.p.x, out.p.z, out.p.y, []))
                break
            }
            case 'work':
                dust.chips(e.pose, c, /glass|water/i.test(e.of?.mesh ?? '') ? 0 : 3, groundAt(e.pose.p.x + 0.4, e.pose.p.z + 0.4, e.pose.p.y - extent(e.pose).y - 0.05, grass))
                break
            case 'blast':
                dust.smoke(e.pose, SMOKE, e.much)
                break
            case 'saw':
                dust.ring({...e.pose, s: e.pose.s.clone().multiplyScalar(0.6)}, SAWDUST, 0.12)
            }
        }
    }
    function draw() {
        const {t} = now
        blocks.begin()
        let count = 0
        if (live) live.tree.leaves.forEach(n => { if (n.mesh !== 'Tuft') blocks.put(n, n.box, paint(n)) }); else for (const {node, of, way} of bodies) if (way.at(t, out)) { count++; blocks.put(node, out, paint(of)) }
        blocks.end()
        marks.draw(live ? -1 : t)
        const seen = new Set<Piece>()
        if (!live) for (const {piece, way} of real) { seen.add(piece); made.put(piece, way.at(t, out) ? copyOf(out) : null) }
        for (const o of made.pieces) if (!seen.has(o) && o.now) made.put(o, null)
        fire.draw(!live && now.step === flyAt() ? made.pieces.filter(o => o.leaf.mesh === 'Nozzle' && o.now).map(o => o.now!) : [], t - 0.35)
        for (const {put, piece, home, way} of litter) if (live || !way.at(t, out)) put(null); else put({p: home.p, q: home.q.clone().multiply(piece.home.q.clone().invert()).multiply(piece.home.q), s: home.s})
        for (const o of made.rest) o.visible = !live && (now.step < 0 || now.step >= carveAt() && t >= now.end)
        // a few hundred years: the sun goes round and round
        const years = now.step >= 0 && !!story()[now.step].years && t < now.end && !live, x = years ? Math.min(1, t / 3) : 1
        place.bearing = (years ? 360 * 4 * (x * x * (3 - 2 * x)) : 0)
        place.plot(now.params.width, now.params.depth, crowd)
        place.light(side(), large())
        el('count').textContent = now.step >= 0 && now.step < carveAt() ? count ? `${count} ${count === 1 ? 'block' : 'blocks'}` : 'Nothing yet' : `${made.pieces.length || model.terminals.length} pieces, ${kinds().length} kinds`
        viewer.setDirty()
    }
    const large = () => crowd.length ? Math.hypot(now.specs.width.max, now.specs.depth.max) * 5 : Math.max(18, Math.hypot(now.params.width, now.params.depth) * 1.25)
    const kinds = () => [...new Set(model.terminals.map(o => o.mesh_id))]
    function advance(dt: number) {
        const was = now.t
        now.t += dt
        if (was <= now.end + 0.05) { happen(now.t, was); draw() }
        if (dust.step(dt)) viewer.setDirty()
    }
    viewer.addEventListener('preFrame', () => {
        if (now.held || !model) return
        const t = performance.now(), dt = now.seen ? Math.min(0.05, (t - now.seen) / 1000) : 0
        now.seen = t
        let falling = false
        if (crowd.length) {
            clock += dt
            for (const o of crowd) if (o.object) { const y = above(o, clock); o.object.visible = y !== null; if (o.object.position.y !== (y ?? 0)) falling = true; o.object.position.y = y ?? 0; if (y === null) falling = true } else falling = true
            if (falling) { trees.place(); viewer.renderManager.resetShadows(); viewer.setDirty() }
        }
        // (the pieces wait for their files)
        if (now.step >= 0 && (story()[now.step].carve || story()[now.step].grow || story()[now.step].fly) && !made.object) return
        const moving = now.t < now.end + 1.6
        if (moving) { advance(dt * now.speed); viewer.setDirty() } else if (!now.playing && !falling) now.seen = 0
        if (now.playing && now.t > now.end) {
            viewer.setDirty()
            // time to look, and to read the next sentence
            if ((now.waited += dt) > 0.6) { if (now.step + 1 >= story().length) { now.playing = false; tell() } else void goto(now.step + 1) }
        }
        heard = now.t
    })

    // ── The view
    let eased: (() => void) | null = null
    const placed = new Vector3(1e9, 0, 0)
    /** The whole thing in the picture; gently, and not when one has moved the view oneself */
    function fit(how: 'now' | 'gently' | 'asked') {
        const wide = crowd.length ? 3.9 : 1, w = now.params.width * wide, d = now.params.depth * wide, cam = viewer.scene.mainCamera, high = Math.max(...old().tree.leaves.filter(l => !LATE.includes(l.mesh!)).map(l => l.box.p.y + l.box.s.y / 2)), narrow = innerWidth < 700
        if (how === 'gently' && !eased && cam.position.distanceTo(placed) > 0.05) return
        // (a tall thing: as far as its height needs, and its middle higher in the picture)
        const tall = Math.max(0, high - Math.max(w, d) * 0.55), far = Math.max(w, d, Math.min(high * 2.6, high * 1.18 + Math.max(w, d) * 0.6)) * (narrow ? 1.95 : 1.04) * LENS, to = new Vector3(-far * 0.72 * side(), far * 0.44, far * 0.98 * side()), aim = new Vector3(0, high * 0.27 + tall * 0.2 - far / LENS * (narrow ? 0.03 : 0.085), d * 0.05 * side())
        eased?.()
        if (how === 'now' || calm) { cam.position.copy(to); cam.target.copy(aim); cam.setDirty(); placed.copy(cam.position); return }
        const start = cam.position.clone(), looked = cam.target.clone(), begun = performance.now()
        const step = () => {
            const x = Math.min(1, (performance.now() - begun) / 445), k = x * x * (3 - 2 * x)
            cam.position.lerpVectors(start, to, k)
            cam.target.lerpVectors(looked, aim, k)
            cam.setDirty()
            viewer.setDirty()
            placed.copy(cam.position)
            if (x >= 1) eased?.()
        }
        eased = () => { viewer.removeEventListener('preFrame', step); eased = null }
        viewer.addEventListener('preFrame', step)
        viewer.setDirty()
    }
    const mine = () => { if (eased) eased(); placed.set(1e9, 0, 0) }
    viewer.canvas.addEventListener('pointerdown', mine)
    viewer.canvas.addEventListener('wheel', mine, {passive: true})

    // ── Making the thing
    /** another thing, or the same with other numbers (`keep`) */
    async function show(name: string, numbers: Partial<Numbers> = {}, keep = false) {
        const ask = ++asked
        choose(null)
        alone()
        if (name !== now.name) {
            const [text, json] = await Promise.all([fetch(GRAMMARS + name + '.cga').then(async r => r.text()), fetch(GRAMMARS + name + '.json').then(async r => r.json())])
            if (ask !== asked) return
            if (now.name) await blend.keep()
            if (ask !== asked) { blend.go(); return }
            alone()
            stepped++
            Object.assign(now, {name, text, meshes: json.meshes, step: -1, playing: false, colors: Object.fromEntries(Object.entries(json.materials as Record<string, {color?: string}>).map(([k, o]) => [k, o.color ?? '#cccccc']))})
            undone.length = redone.length = 0
            kept.clear()
            round = Object.fromEntries(Object.entries(json.pieces as Record<string, Parameters<typeof roundShape>[0]> ?? {}).flatMap(([k, o]) => { const g = roundShape(o); return g ? [[k, g]] : [] }))
            ruin = null
            keep = false
        }
        const g = grammar.parseGrammarText(now.text)
        now.seed = numbers.seed ?? g.seed ?? 0
        now.specs = g.params
        now.first = {...Object.fromEntries(g.attrs.map(a => [a.name, a.value])), width: g.lot![0], depth: g.lot![1], ...THINGS[name].first}
        now.params = {...now.first, ...numbers.params}
        ;({model} = old())
        for (const b of el('things').children as unknown as HTMLElement[]) b.setAttribute('aria-pressed', String(b.dataset.name === name))
        if (!keep) {
            made.object?.removeFromParent()
            made.object = undefined
            made.pieces = []
            made.rest = []
            live = null
            fit('now')
            settle()
            tell()
            handles.refresh(true)
            blend.go()
        }
        const making = {seed: now.seed, params: {...now.params}}, slow = setTimeout(() => { if (ask === asked) busy(`Building the ${THINGS[name].name}…`) }, keep ? 500 : 60)
        // (the same thing is made anew one time after the other: what was asked meanwhile comes after it, and only the last of it)
        const began = stepped
        while (keep && building) await building.catch(() => {})
        const had = keep ? made.object : undefined
        let object: IObject3D | undefined
        if (ask === asked) {
            // (always a new one: the importer keeps what it made for the same numbers, and the grips have changed that since)
            const mine2 = building = (async() => { if (had) { await generators.regenerate(had, making); object = had } else object = await viewer.import<IObject3D>(GENERATORS + 'model-grammar-' + name + '.js', {fileExtension: 'tpgen', forceImport: true, ...making}) })().catch(e => { console.warn(`The ${THINGS[name].name} could not be made`, e) }).finally(() => { if (building === mine2) building = undefined })
            await mine2
        }
        clearTimeout(slow)
        /** overtaken: made anew, and still what stands here, its pieces are other ones now; gone meanwhile, it is let go */
        const leave = () => {
            blend.go()
            if (!object) return
            // (by its own numbers: another build of it may have come in while this one waited)
            const {params, seed} = object.userData.generator as Numbers
            if (had && made.object === had) made.set(object, derive(params, seed).tree); else generators.release(object)
        }
        if (ask !== asked) { leave(); return }
        if (!object) { busy(null); return }
        busy(null)
        if (now.step >= 0 && stepped !== began) {
            // the story went on meanwhile: the real thing is kept until its step, which may be waiting for it
            made.set(object, old().tree)
            if (!had) viewer.scene.addObject(object, {addToRoot: true})
            if (now.step >= carveAt() && yearsAt() >= 0) await decline()
            if (ask !== asked) return
            if (now.step < carveAt()) draw(); else if (now.t < now.end) await play(); else settle()
            return
        }
        // the blocks go over into the real thing
        await blend.keep()
        if (ask !== asked) { leave(); return }
        live = null
        made.set(object, old().tree)
        if (!had) viewer.scene.addObject(object, {addToRoot: true})
        if (yearsAt() >= 0 && now.step >= yearsAt()) await decline()
        if (ask !== asked) return
        settle()
        blend.go(keep ? 380 : 620)
    }

    const escape = (s: string) => s.replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'})[c]!), coded = (s: string) => escape(s).replace(/^(\w+)(.*?--&gt;)/, '<b>$1</b>$2')

    // ── The story
    async function goto(step: number) {
        const on = step === now.step + 1 && step > 0, turn2 = ++stepped
        live = null
        choose(null)
        alone()
        // a step on is played; anything else is no movement, and one picture goes over into the other
        if (!on) await blend.keep()
        if (turn2 !== stepped) { blend.go(); return }
        now.step = step >= story().length ? -1 : step
        if (yearsAt() >= 0 && now.step >= yearsAt() && !(on && now.step === yearsAt())) await decline()
        if (turn2 !== stepped) { blend.go(); return }
        tell()
        if (now.step >= 0 && (on || step === 0)) await play(); else settle()
        handles.refresh(true)
        if (!on) blend.go()
        if (now.step >= Math.max(0, yearsAt() - 3)) void physics()
    }
    function tell() {
        const l = story(), at = now.step, step = l[at], {name, title} = THINGS[now.name], kind = now.name === 'ruins' ? KINDS[Math.round(now.params.Plan)] : title
        document.body.dataset.at = at < 0 ? 'done' : 'step'
        el('many')?.setAttribute('aria-pressed', String(!!crowd.length))
        el('kind').textContent = at < 0 ? kind : `${kind} · ${at + 1} of ${l.length}`
        el('say').textContent = crowd.length ? 'The same rules, other numbers. Click one to take it.' : at < 0 ? `Nobody modelled this ${name}. ${l.length} small steps made it.` : step.carve ? `Work every block into its real piece. There are only ${kinds().length} kinds of them.` : step.say
        el('timeline').innerHTML = [...l, null].map((_, k) => `<button data-step="${k}" aria-label="${k === l.length ? 'Finished' : `Step ${k + 1}`}"${(at < 0 ? l.length : at) === k ? ' class="current"' : ''}><i></i></button>`).join('')
        el('timeline').style.setProperty('--count', String(l.length + 1))
        el('timeline').style.setProperty('--at', String(at < 0 ? l.length : at))
        el('play').innerHTML = svg(now.playing ? ICONS.pause : ICONS.play)
        el('play').setAttribute('aria-label', now.playing ? 'Stop' : 'Play the story')
        el('next').innerHTML = crowd.length ? 'Back to one' : at < 0 ? 'Show me how' : at === l.length - 1 ? 'Finish' : `Next${svg(ICONS.next)}`
        el<HTMLButtonElement>('back').disabled = at < 1
        const lines = step?.rule ? new RegExp(`^${step.rule}\\b[^\\n]*-->[^\\n]*(\\n\\s+\\|[^\\n]*)*`, 'm').exec(now.text)?.[0].replace(/[ \t]+/g, ' ') : undefined
        // (in the story its line keeps its place, so that Next stays under the pointer)
        el('rule').hidden = at < 0
        el('rule').style.visibility = lines ? '' : 'hidden'
        el('rule-text').innerHTML = lines ? coded(lines) : ''
        steps()
    }
    const go = (step: number) => { now.playing = false; void goto(step) }
    const forth = () => { if (crowd.length) void many(); else if (now.step < 0) { now.playing = true; void goto(0) } else go(now.step + 1) }
    el('back').innerHTML = svg(ICONS.back)
    el('next').onclick = forth
    el('back').onclick = () => go(now.step - 1)
    el('play').onclick = () => { now.playing = !now.playing; now.waited = 1; tell(); if (now.playing && now.step < 0) void goto(0); viewer.setDirty() }
    el('timeline').onclick = e => { const b = (e.target as HTMLElement).closest('button'); if (b) go(+b.dataset.step!) }
    el('things').innerHTML = Object.entries(THINGS).map(([k, {title}]) => `<button data-name="${k}"><span>${title}</span></button>`).join('')
    el('things').onclick = e => { const n = (e.target as HTMLElement).closest('button')?.dataset.name; if (n && n !== now.name) void show(n) }

    // ── A piece one clicks: the rules it came from, each with its box
    let chosen: ReturnType<typeof lineage> | null = null, level = 0
    /** from the eye through a point of the picture */
    function rayAt(x: number, y: number): [Vector3, Vector3] {
        const box = viewer.canvas.getBoundingClientRect(), cam = viewer.scene.mainCamera, from2 = cam.getWorldPosition(new Vector3())
        return [from2, new Vector3((x - box.left) / box.width * 2 - 1, 1 - (y - box.top) / box.height * 2, 0.5).unproject(cam as any).sub(from2).normalize()]
    }
    /** the piece under a point of the picture */
    function pointed(x: number, y: number): Node | null {
        const [from2, way] = rayAt(x, y)
        let best: Node | null = null, near = Infinity
        const look = (n: Node, o: Pose) => { const far = hit(from2, way, o); if (far < near) { near = far; best = n } }
        for (const {of, node, way: moved} of bodies) if (moved.at(now.t, out)) look(node ?? of, out)
        for (const {piece} of real) if (piece.now) look(piece.leaf, piece.now)
        return best
    }
    function choose(n: Node | null, at = 0) {
        chosen = n && lineage(n).length ? lineage(n) : null
        level = Math.min(at, (chosen?.length ?? 1) - 1)
        const box = el('piece')
        box.hidden = !chosen
        outline.show(chosen ? chosen[level].node.box : null, Math.max(0.03, viewer.scene.mainCamera.position.distanceTo(viewer.scene.mainCamera.target) * 0.0013))
        if (chosen) {
            const {rule, branch, node} = chosen[level], [told] = grammar.explainRules(now.text, [{rule, branch}]), {s} = node.box, metres = [s.x, s.y, s.z].map(v => v < 0.1 ? v.toFixed(2) : v.toFixed(1)).join(' × ')
            el('piece-way').innerHTML = chosen.map((o, i) => `<button data-level="${i}"${i === level ? ' aria-current="true"' : ''}>${grammar.plainName(o.rule)}</button>`).reverse().join('<i>›</i>')
            el('piece-says').innerHTML = (told?.says ?? []).map(t => `<span>${escape(t)}.</span>`).join(' ')
            el('piece-size').textContent = `${metres} m`
            el('piece-rule').innerHTML = coded((told?.text ?? '').replace(/[ \t]+(-->)/, ' $1'))
            el('piece-way').querySelector('[aria-current]')?.scrollIntoView({block: 'nearest', inline: 'center'})
        }
        viewer.setDirty()
    }
    el('piece-way').onclick = e => { const b = (e.target as HTMLElement).closest('button'); if (b && chosen) { level = +b.dataset.level!; const first = chosen[0].node; choose(first, level) } }
    el('piece-close').onclick = () => choose(null)
    // ── The same rules with other numbers, all round it
    async function many() {
        const ask = asked
        if (crowd.length) {
            await blend.keep()
            if (ask === asked) { alone(); tell(); handles.refresh(true); fit('asked') }
            blend.go()
            return
        }
        if (now.step >= 0) await goto(-1)
        if (ask !== asked || now.step >= 0 || crowd.length) return
        choose(null)
        const mine2 = crowd = others(now.specs, now.params, 24), {name} = now
        clock = 0
        viewer.renderManager.renderScale = Math.min(1.5, devicePixelRatio)
        handles.refresh(false)
        tell()
        draw()
        fit('asked')
        const wait = setTimeout(() => { if (crowd === mine2) busy('Building two dozen more…') }, 350)
        for (const [i, o] of mine2.entries()) {
            const object = await viewer.import<IObject3D>(GENERATORS + 'model-grammar-' + name + '.js', {fileExtension: 'tpgen', forceImport: true, seed: o.seed, params: 'Grass' in o.params ? {...o.params, Grass: 0.2} : o.params}).catch(() => undefined)
            clearTimeout(wait)
            busy(null)
            if (crowd !== mine2) { if (object) generators.release(object); return }
            if (!object) continue
            const thing = pack(object, trees)
            // (what stands here is the packed copy)
            generators.release(object)
            thing.position.set(o.at.x, 0, o.at.z)
            thing.visible = false
            o.object = thing
            o.size.set(o.params.width, Math.max(3, new Box3B().setFromObject(thing, false).max.y), o.params.depth)
            o.lands = Math.max(clock + FALL, 1.1 + i * 0.09)
            viewer.scene.addObject(thing, {addToRoot: true})
            viewer.setDirty()
        }
    }
    /** only the one again */
    function alone() {
        const l = crowd
        crowd = []
        trees.clear()
        // (their materials are the page's: only the shapes go)
        for (const {object} of l) if (object) { object.removeFromParent(); object.traverse(o => (o as Mesh).geometry?.dispose()) }
        if (l.length) { viewer.renderManager.renderScale = Math.min(2, devicePixelRatio); draw() }
    }
    async function take({seed, params}: Other) {
        const ask = asked
        await blend.keep()
        if (ask !== asked) { blend.go(); return }
        keepStep(numbers())
        alone()
        handles.refresh(true)
        placed.copy(viewer.scene.mainCamera.position)
        await turn({seed, params})
        fit('asked')
    }
    let pressed: {x: number, y: number, t: number} | null = null
    viewer.canvas.addEventListener('pointerdown', e => { pressed = e.isPrimary && e.button === 0 ? {x: e.clientX, y: e.clientY, t: performance.now()} : null })
    viewer.canvas.addEventListener('pointerup', e => {
        if (pressed && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < 5 && performance.now() - pressed.t < 400) if (crowd.length) { const o = which(crowd, ...rayAt(e.clientX, e.clientY)); if (o) void take(o) } else choose(pointed(e.clientX, e.clientY))
        pressed = null
    })

    // ── Its numbers: grips on the thing itself, at every step. While one is pulled, plain blocks follow the hand
    const undone: Numbers[] = [], redone: Numbers[] = [], numbers = (): Numbers => ({seed: now.seed, params: {...now.params}})
    let start: Numbers | null = null
    const handles = new Handles(viewer, el('handles'), {
        grips: () => grips({
            name: now.name, kinds: KINDS, value: k => now.params[k], side: side(),
            // (in the story: the blocks that are there by now)
            box: rules => { const l = now.step >= 0 ? standing(young().tree, story(), Math.min(now.step, yearsAt() < 0 ? carveAt() - 1 : yearsAt())) : null, all = picked(old().tree, rules.map(rule => ({rule, whole: true}))); return l ? all.filter(n => l.some(o => o.box.p.distanceTo(n.box.p) < Math.max(n.box.s.x, n.box.s.y, n.box.s.z) / 2 + 0.01)).map(n => n.box) : all.map(n => n.box) },
            grown: now.step < 0 || now.step >= growAt(), gone: now.step >= flyAt(), aged: now.step < 0 || yearsAt() >= 0 && now.step >= yearsAt(), finished: now.step < 0,
        }),
        value: k => now.params[k],
        range: k => { const {min, max, step} = now.specs[k]; return {min, max, step: step ?? 0.1} },
        begin: () => { choose(null); start = numbers(); asked++; now.playing = false },
        pull: (k, v) => {
            now.params = {...now.params, [k]: v}
            ;({model} = old())
            room()
            if (now.step < 0 || now.step >= carveAt()) live = old(); else { ruin = null; now.step = Math.min(now.step, yearsAt() < 0 ? now.step : yearsAt()); settle() }
            if (k === 'Plan') tell()
            draw()
        },
        end: (_k, changed) => {
            if (changed) keepStep(start!)
            // (what was being made when it was taken hold of was given up)
            if (changed || !made.object) void again(); else { live = null; draw() }
        },
    })
    /** made again with the numbers as they are, where the story is */
    async function again() { fit('gently'); tell(); await show(now.name, numbers(), true); handles.refresh(true) }
    function keepStep(o: Numbers) { undone.push(o); redone.length = 0; steps() }
    function steps() { el<HTMLButtonElement>('undo').disabled = !undone.length; el<HTMLButtonElement>('redo').disabled = !redone.length }
    async function turn(o: Numbers) {
        // (at once: a second undo begins where this one ends)
        const ask = ++asked
        Object.assign(now, {seed: o.seed, params: {...o.params}})
        ;({model} = old())
        ruin = null
        await blend.keep()
        if (ask !== asked) { blend.go(); return }
        if (now.step >= story().length) now.step = -1
        await again()
    }
    const back = (a: Numbers[], b: Numbers[]) => { const o = a.pop(); if (!o) return; b.push(numbers()); steps(); void turn(o) }
    const tools: [string, string, () => void][] = [
        ['undo', 'Undo', () => back(undone, redone)], ['redo', 'Redo', () => back(redone, undone)],
        ['many', 'Many of them', () => { void many() }],
        ['dice', 'Roll the dice', () => { keepStep(numbers()); void turn({seed: Math.floor(Math.random() * 1e6), params: now.params}) }],
        ['reset', 'As it was', () => { keepStep(numbers()); void turn({seed: grammar.parseGrammarText(now.text).seed ?? 0, params: {...now.first}}) }], ['fit', 'All of it in the picture', () => fit('asked')],
    ]
    el('tools').innerHTML = tools.map(([k, title]) => `<button id="${k}" title="${title}" aria-label="${title}">${svg(ICONS[k as keyof typeof ICONS])}</button>`).join('')
    for (const [k, , f] of tools) el(k).onclick = f
    addEventListener('keydown', e => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) back(redone, undone); else back(undone, redone) } else if (e.key === 'Escape') choose(null); else if (e.key === 'ArrowRight' && now.step >= 0) go(now.step + 1); else if (e.key === 'ArrowLeft' && now.step > 0) go(now.step - 1); else if (e.key === ' ' && !(e.target as HTMLElement).closest('button')) { e.preventDefault(); el('play').click() }
    })
    addEventListener('resize', () => fit('gently'))

    ;(window as any).__grammar = {
        viewer, now, draw, show, goto, made, handles, place, fit, advance, get events() { return events }, get ready() { return !!made.object && !building }, get resting() { return now.t >= now.end }, get steps() { return story().length }, get heard() { return heard },
    }
    await show('ruins')
    viewer.renderEnabled = true
    viewer.setDirty()
    cover.to(1)
    cover.off()
}

_testStart()
init().catch(e => { const cover = document.getElementById('cover')!; cover.dataset.failed = ''; cover.querySelector('p')!.textContent = 'This page could not be loaded. Is there a connection?'; throw e }).finally(_testFinish)
