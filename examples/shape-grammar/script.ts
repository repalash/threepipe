import * as tp from 'threepipe'
import {
    _testFinish, _testStart, BufferGeometry, Color, DirectionalLight2, IObject3D, Mesh, PCFSoftShadowMap, PlaneGeometry,
    Quaternion, RuntimeGeneratorPlugin, SSAOPlugin, ThreeViewer, TonemapPlugin, Vector3,
} from 'threepipe'
import type {Engine, GrammarText, ShapeModel} from './engine.js'
import {type Grip, Handles} from './handles.js'
import {copyOf, Made, newPose, type Piece} from './made.js'
import {at as poseAt, type How, inTurn, type Move, NEW, pairs, PLAIN, type Pose} from './motion.js'
import {type Derivation, derivation, type Node, Replay} from './replay.js'
import {AROUND, COTTAGE, RUINS, type Step} from './stories.js'

// import.meta.url through a const: the dev server rewrites `new URL('…', import.meta.url)` as an asset URL
const here = import.meta.url
const GENERATORS = new URL('../../generators/dist/', here).href
const GRAMMARS = new URL('../../generators/grammars/', here).href

/** which way a thing faces, and the values it is first shown with */
const FRONT: Record<string, number> = {cottage: -1}
const FIRST: Record<string, Record<string, number>> = {ruins: {Plan: 4}}
const THINGS: Record<string, {title: string, name: string}> = {ruins: {title: 'Ruins', name: 'ruin'}, cottage: {title: 'Cottage', name: 'cottage'}}
/** the step after the pieces */
const LAST: Record<string, string> = {ruins: 'Plant the strip at the back, and scatter what has fallen.', cottage: 'Plant the yard.'}
/** what of the cottage comes last; rules that lay one stone and call themselves for the rest */
const LATER = ['Tree', 'Shrub', 'Tufts', 'ShrubLayer', 'TreeLayer'], CHAINS = ['Wedges', 'Bend', 'Round', 'Turn', 'Seats', 'SeatTurn']
const ICONS = {
    play: '<svg viewBox="0 0 20 20" width="15" fill="currentColor"><path d="M5 3l12 7-12 7z"/></svg>',
    pause: '<svg viewBox="0 0 20 20" width="15" fill="currentColor"><path d="M4 3h4v14H4zM12 3h4v14h-4z"/></svg>',
    undo: '<svg viewBox="0 0 24 24" width="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7 4 12l5 5M4 12h10a6 6 0 0 1 0 12" transform="translate(0 -4)"/></svg>',
    redo: '<svg viewBox="0 0 24 24" width="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 7 5 5-5 5M20 12H10a6 6 0 0 0 0 12" transform="translate(0 -4)"/></svg>',
    dice: '<svg viewBox="0 0 24 24" width="24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="4" y="4" width="16" height="16" rx="4"/><g fill="currentColor" stroke="none"><circle cx="8.700" cy="8.700" r="1.400"/><circle cx="15.300" cy="8.700" r="1.400"/><circle cx="12" cy="12" r="1.400"/><circle cx="8.700" cy="15.300" r="1.400"/><circle cx="15.300" cy="15.300" r="1.400"/></g></svg>',
}
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

async function init() {
    const viewer = new ThreeViewer({canvas: el<HTMLCanvasElement>('mcanvas'), msaa: true, renderScale: 'auto', plugins: [SSAOPlugin]})
    viewer.scene.setBackgroundColor('#f0ebdf')
    // (the background as it is, not as a lit thing)
    viewer.getPlugin(TonemapPlugin)!.tonemapBackground = false
    const grammar = await import(/* @vite-ignore */ GENERATORS + 'lib/grammar/index.js') as Engine
    const generators = viewer.addPluginSync(RuntimeGeneratorPlugin)
    generators.trustedUrls.push(GENERATORS)

    const sun = viewer.scene.addObject(new DirectionalLight2(0xfff1da, 6.2), {addToRoot: true})
    sun.position.set(-18, 22, 4)
    sun.lookAt(0, 0, 0)
    sun.castShadow = true
    sun.shadowMapSize.setScalar(4096)
    sun.shadowNear = 1
    sun.shadowFar = 90
    sun.shadowFrustum = 40
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.03
    viewer.renderManager.renderer.shadowMap.type = PCFSoftShadowMap
    void viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.environmentIntensity = 1.25
    const floor = new Mesh(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new tp.ShadowMaterial({color: new Color('#5a4a35'), opacity: 0.3}) as any)
    floor.position.y = -0.01
    floor.receiveShadow = true
    viewer.scene.addObject(floor, {addToRoot: true})

    const p = new Vector3(), q = new Quaternion(), s = new Vector3()
    const side = () => FRONT[now.name] ?? 1
    const replay = new Replay(viewer), made = new Made()
    viewer.scene.addObject(replay.object, {addToRoot: true})
    viewer.scene.addObject(made.leaving, {addToRoot: true})

    // ── The thing: its boxes at once, from the grammar's text alone; the finished one when its pieces and materials are here
    const now = {
        name: '', seed: 0, text: '', params: {} as Record<string, number>, specs: {} as GrammarText['params'], meshes: undefined as Record<string, string> | undefined, colors: {} as Record<string, string>,
        /** where in the story: -1 the finished thing, then its steps, the pieces, what lies about it, and one's own numbers */
        step: -1,
        /** how long this movement has gone on, and how long it takes (seconds) */
        t: 0, end: 0, seen: 0, /** the story goes on by itself */ playing: false, waited: 0, /** (for looking at single moments) */ held: false,
    }
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    let model: ShapeModel, kinds: [string, number][] = [], asked = 0, building: Promise<void> | undefined

    /** What the rules make of some numbers: the tree of boxes, and the shapes of those pieces that are no box (a gable, a round pool) */
    interface Derived {model: ShapeModel, tree: Derivation, shapes: Map<Node, BufferGeometry>}
    const derived = new Map<string, Derived>()
    function derive(params: Record<string, number>): Derived {
        const key = JSON.stringify([now.name, now.seed, params]), had = derived.get(key)
        if (had) return had
        const g = grammar.parseGrammarText(now.text), interp = grammar.grammarInterpreter(g), {width: w, depth: d} = params
        interp.seed = now.seed
        interp.traces = []
        for (const {name: k} of g.attrs) interp.setAttr(k, params[k])
        const of = interp.derive(grammar.scopeNew([-w / 2, 0, -d / 2], [0, 0, 0, 1], [w, 0, d]), g.root ?? 'Lot'), tree = derivation(of, interp.traces), shapes = new Map<Node, BufferGeometry>()
        const plain = grammar.buildObject(tp, of, grammar.grammarRegistry({meshes: now.meshes}, tp, new Map()).registry, {instancing: false})
        for (const o of plain.children as unknown as Mesh[]) {
            const i = (o.userData as {terminals: number[]}).terminals[0], t = of.terminals[i]
            if (t.face_profile !== 'Rectangle' || now.meshes?.[t.mesh_id] === 'round') shapes.set(tree.leaves[i], o.geometry)
        }
        if (derived.size > 40) derived.clear()
        const out = {model: of, tree, shapes}
        derived.set(key, out)
        return out
    }

    let eased: (() => void) | null = null
    const placed = new Vector3(1e9, 0, 0)
    /** The whole thing in the picture. After a change of size it goes there gently, unless one has moved the view oneself */
    function fit(tree: Derivation, first = false) {
        const {width: w, depth: d} = now.params, cam = viewer.scene.mainCamera, high = Math.max(...tree.leaves.filter(l => !late(l)).map(l => l.box.p.y + l.box.s.y / 2)), narrow = innerWidth < 700 ? 2.1 : 1
        if (!first && !eased && cam.position.distanceTo(placed) > 0.05) return
        const far = Math.max(w, d, high * 2.8), to = new Vector3(-far * 0.78 * side() * narrow, far * 0.72 * narrow, far * 0.98 * side() * narrow), aim = new Vector3(-w * (narrow > 1 ? 0.02 : 0.05) * side(), -far * 0.09, d * 0.12 * side())
        eased?.()
        if (first || calm) { cam.position.copy(to); cam.target.copy(aim); cam.setDirty(); placed.copy(cam.position); return }
        const from = cam.position.clone(), looked = cam.target.clone(), begun = performance.now()
        const step = () => {
            const x = Math.min(1, (performance.now() - begun) / 520), k = x * x * (3 - 2 * x)
            cam.position.lerpVectors(from, to, k)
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
    viewer.canvas.addEventListener('pointerdown', () => { if (eased) { eased(); placed.set(1e9, 0, 0) } })
    viewer.canvas.addEventListener('wheel', () => { if (eased) { eased(); placed.set(1e9, 0, 0) } }, {passive: true})

    /** `keep`: the same thing with other numbers: the view stays, and its pieces go to their new places */
    async function show(name: string, seed?: number, params: Record<string, number> = {}, keep = false) {
        const ask = ++asked
        if (name !== now.name) {
            const [text, json] = await Promise.all([fetch(GRAMMARS + name + '.cga').then(async r => r.text()), fetch(GRAMMARS + name + '.json').then(async r => r.json())])
            if (ask !== asked) return
            now.name = name
            now.text = text
            now.meshes = json.meshes
            now.colors = Object.fromEntries(Object.entries(json.materials as Record<string, {color?: string}>).map(([k, o]) => [k, o.color ?? '#cccccc']))
            undone.length = redone.length = 0
            keep = false
        }
        const g = grammar.parseGrammarText(now.text), atOwn = keep && now.step === OWN()
        now.seed = seed ?? g.seed ?? 0
        now.specs = g.params
        now.params = {...Object.fromEntries(g.attrs.map(a => [a.name, a.value])), width: (g.lot ?? [16, 16])[0], depth: (g.lot ?? [16, 16])[1], ...FIRST[name], ...params}
        // (a story of another length: one's own numbers stay its last step)
        if (atOwn) now.step = OWN()
        const all = derive(now.params), {tree} = all
        model = all.model
        const counts = new Map<string, number>()
        for (const t of model.terminals) counts.set(t.mesh_id, (counts.get(t.mesh_id) ?? 0) + 1)
        kinds = [...counts].sort((a, b) => b[1] - a[1])
        if (!keep) {
            made.object?.removeFromParent()
            made.object = undefined
            made.pieces = []
            made.rest = []
            fit(tree, true)
            tell()
            // (until the pieces are here, what is finished is shown by its boxes)
            settle()
        }
        for (const b of el('things').children as unknown as HTMLElement[]) b.setAttribute('aria-pressed', String(b.dataset.name === name))
        // (one build at a time: what was asked meanwhile is made after it, and only the last of it)
        const mine = {seed: now.seed, params: {...now.params}}
        while (building) await building
        if (ask !== asked) return
        const old = keep ? made.object : undefined, before = old ? made.pieces.filter(o => o.now).map(o => ({pose: copyOf(o.now!), kind: o.leaf.mesh!, ghost: made.ghost(o)})) : []
        for (const o of before) o.ghost.mesh.visible = false
        let object: IObject3D | undefined
        building = (async() => { if (old) { await generators.regenerate(old, mine); object = old } else object = await viewer.import<IObject3D>(GENERATORS + 'model-grammar-' + name + '.js', {fileExtension: 'tpgen', ...mine}) })().finally(() => { building = undefined })
        await building
        if (ask !== asked && !old || !object) return
        made.set(object, tree)
        if (!old) viewer.scene.addObject(object, {addToRoot: true})
        layKit(tree)
        if (old) fit(tree)
        if (old && landing) land(before); else if (old && now.step === OWN()) change(before); else { for (const o of before) o.ghost.mesh.removeFromParent(); settle() }
    }

    // ── The kit: one of each kind of piece beside the thing, with how many of it there are
    interface Sample {at: Vector3, tag: HTMLElement, parts: Mesh[]}
    let kit: Sample[] = []
    function layKit(tree: Derivation) {
        for (const k of kit) { for (const o of k.parts) o.removeFromParent(); k.tag.remove() }
        const g = grammar.parseGrammarText(now.text), [w, d] = g.lot ?? [16, 16], list = kinds.length > 12 ? [] : kinds.slice(0, 9), gap = Math.max(1.5, d * 0.95 / list.length)
        kit = list.flatMap(([mesh, count], i) => {
            // the one of middle size stands for them
            const all = tree.leaves.filter(l => l.mesh === mesh).sort((a, b) => a.box.s.lengthSq() - b.box.s.lengthSq()), leaf = all[all.length >> 1], {box} = leaf
            const big = Math.min(1.5, 1.25 / Math.max(box.s.x, box.s.y, box.s.z)), front = side(), turn = box.q.clone().invert()
            const place = new Vector3((-w / 2 - 2.4) * front, box.s.y * big / 2, (d * 0.16 - i * gap) * front), tag = document.createElement('span')
            tag.innerHTML = `×${count}<small>${grammar.plainName(mesh)}</small>`
            el('kit').append(tag)
            const parts = made.pieces.filter(o => o.leaf === leaf).map(({of, base}) => {
                const o = new Mesh(of.geometry, of.material as any)
                base.decompose(p, q, s)
                // where the piece is in its own box, turned upright and brought to the kit's place
                o.position.copy(p).sub(box.p).applyQuaternion(turn).multiplyScalar(big).add(place)
                o.quaternion.copy(turn).multiply(q)
                o.scale.copy(s).multiplyScalar(big)
                o.castShadow = o.receiveShadow = true
                viewer.scene.addObject(o, {addToRoot: true})
                return o
            })
            return [{at: place, tag, parts}]
        })
    }
    const seenAt = new Vector3()
    viewer.addEventListener('postFrame', () => {
        const cam = viewer.scene.mainCamera, r = viewer.canvas.getBoundingClientRect()
        for (const k of kit) {
            seenAt.set(k.at.x - 1.1 * side(), 0, k.at.z).project(cam)
            k.tag.style.transform = `translate(${((seenAt.x + 1) / 2 * r.width).toFixed(1)}px, ${((1 - seenAt.y) / 2 * r.height).toFixed(1)}px) translate(-100%, -50%)`
        }
    })

    // ── The story: its steps, then the pieces, what lies about, and one's own numbers
    const story = (): Step[] => now.name === 'ruins' ? RUINS[Math.round(now.params.Plan)] : COTTAGE
    const PIECES = () => story().length, OWN = () => story().length + 2
    const late = (n: Node) => { for (let u: Node | null = n; u; u = u.up) if (u.rules.some(k => (now.name === 'ruins' ? AROUND : LATER).includes(k))) return true; return false }

    interface Shown {node: Node, pose: Pose, kind: string}
    /** The boxes of a step, and the tree they are of */
    function stage(step: number): {of: Derived, boxes: Shown[]} {
        const l = story(), last = l.length - 1, k = l[Math.min(step, last)], of = derive(k?.young ? {...now.params, Decay: 0} : now.params)
        if (step < 0 || step > PIECES()) return {of, boxes: []}
        const nodes = replay.stage(of.tree, k.whole, k.without)
        return {of, boxes: (step > last ? nodes.filter(n => n.leaf === undefined) : nodes).map(node => {
            const pose = copyOf(node.box)
            // (only its spot on the ground yet)
            if (k.flat && (node.rules.some(q2 => k.flat!.includes(q2)) || k.flat.includes(node.mesh!))) { pose.p.y -= pose.s.y / 2 - 0.01; pose.s.y = 0.02 }
            return {node, pose, kind: node.mesh ?? node.rules[node.rules.length - 1]}
        })}
    }

    // what moves: boxes, pieces, and pieces of what was here before
    let boxes: {node: Node, move: Move, fresh: boolean}[] = [], pieces: {piece: Piece, move: Move}[] = [], ghosts: {ghost: ReturnType<Made['ghost']>, move: Move}[] = []
    const pose = newPose(), color = new Color()

    /** the order in which some come: from the ground up, round the middle, or from the left to the right as one looks at it */
    function keys(l: readonly Pose[], order?: Step['order']): number[] {
        const across = l.map(o => (o.p.x + o.p.z * 0.6) * side())
        if (order === 'up') { const wide = Math.max(1, ...across.map(Math.abs)); return l.map((o, i) => o.p.y - o.s.y / 2 + across[i] / wide * 0.12) }
        if (order === 'round') { const c = l.reduce((sum, o) => sum.add(o.p), new Vector3()).divideScalar(Math.max(1, l.length)); return l.map(o => (Math.atan2(o.p.z - c.z, o.p.x - c.x) * side() + Math.PI * 3.25) % (Math.PI * 2)) }
        return across
    }
    const TIME: Record<How, [time: number, apart: number, most: number]> = {cut: [0.85, 0.07, 1.3], raise: [0.7, 0.11, 1.5], drop: [0.75, 0.16, 1.5], lay: [0.42, 0.11, 3.2], pop: [0.45, 0.02, 1.9], leave: [0.45, 0.012, 0.5], fall: [1.1, 0.14, 1.6], go: [0.95, 0.008, 0.6], stay: [0, 0, 0]}
    const moves = (to: readonly Pose[], how: How, order?: Step['order'], wait = 0): Move[] => { const [time, apart, most] = TIME[how], few = to.length < 5 && how !== 'leave', starts = inTurn(keys(to, order), few ? time * 0.6 : apart, few ? 9 : most); return to.map((o, i) => ({from: null, to: o, how, start: wait + starts[i], time})) }

    /** the part of a box that lies in another one, both turned alike; null when they are not */
    function within(o: Pose, big: Pose): Pose | null {
        if (o.q.angleTo(big.q) > 0.08) return null
        const back = o.q.clone().invert(), a = o.p.clone().applyQuaternion(back), b = big.p.clone().applyQuaternion(back)
        const lo = a.clone().addScaledVector(o.s, -0.5).max(b.clone().addScaledVector(big.s, -0.5)), hi = a.clone().addScaledVector(o.s, 0.5).min(b.clone().addScaledVector(big.s, 0.5)).max(lo.clone().addScalar(0.01))
        return {p: lo.clone().add(hi).multiplyScalar(0.5).applyQuaternion(o.q), q: o.q, s: hi.sub(lo)}
    }

    /** From one step of boxes to the next */
    function build(was: ReturnType<typeof stage>, next: ReturnType<typeof stage>, step: Step) {
        const out: typeof boxes = [], stays: Shown[] = [], fresh: {o: Shown, from: Pose | null, cut: Shown | null}[] = [], old = new Map(was.boxes.map(o => [o.node, o])), used = new Set<Shown>()
        if (was.of !== next.of) {
            // time has passed: what is left is as it was, or has moved a little; what is gone falls
            const pair = pairs(was.boxes, next.boxes, 1.2), kept = new Set(pair)
            next.boxes.forEach((o, j) => out.push({node: o.node, fresh: false, move: {from: pair[j] < 0 ? null : was.boxes[pair[j]].pose, to: o.pose, how: 'go', start: 0.5, time: pair[j] < 0 ? 0 : 0.5}}))
            const gone = was.boxes.filter((_, i) => !kept.has(i))
            moves(gone.map(o => o.pose), 'fall').forEach((move, i) => out.push({node: gone[i].node, fresh: true, move}))
            return out
        }
        for (const o of next.boxes) {
            const same = old.get(o.node)
            if (same) {
                used.add(same)
                if (same.pose.s.distanceTo(o.pose.s) < 1e-3) stays.push(o); else fresh.push({o, from: same.pose, cut: null})
                continue
            }
            let cut: Shown | undefined
            for (let u = o.node.up; u && !cut; u = u.up) cut = old.get(u)
            const from = cut && step.how === 'cut' ? within(o.pose, cut.pose) : null
            fresh.push({o, from, cut: from ? cut! : null})
        }
        for (const o of stays) out.push({node: o.node, fresh: false, move: {from: null, to: o.pose, how: 'stay', start: 0, time: 0}})
        // what is cut, each from its one end; several at a time, one a little after the other
        const cuts = new Map<Shown, typeof fresh>()
        for (const f of fresh) if (f.cut) cuts.set(f.cut, [...cuts.get(f.cut) ?? [], f])
        const all = [...cuts], [time, apart, most] = TIME.cut, begins = inTurn(keys(all.map(([o]) => o.pose), step.order), 0.12, 1.1)
        all.forEach(([big, parts], g) => {
            const c = parts.map(f => f.o.pose.p.clone().sub(big.pose.p).applyQuaternion(big.pose.q.clone().invert())), spread = (k: 'x' | 'y' | 'z') => Math.max(...c.map(o => o[k])) - Math.min(...c.map(o => o[k]))
            const axis = (['x', 'y', 'z'] as const).reduce((a, b) => spread(b) > spread(a) ? b : a), dir = new Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0).applyQuaternion(big.pose.q)
            // (it starts at the end nearer to the left of the picture, and never lifts what stands on the ground)
            const flip = axis !== 'y' && (dir.x + dir.z * 0.6) * side() < 0 ? -1 : 1, starts = inTurn(c.map(o => o[axis] * flip), apart, most), gap = Math.min(0.16, 0.8 / parts.length)
            const rank = c.map((_, i) => i).sort((a, b) => c[a][axis] * flip - c[b][axis] * flip)
            rank.forEach((i, k) => { const f = parts[i]; out.push({node: f.o.node, fresh: true, move: {from: f.from, to: f.o.pose, how: 'cut', start: begins[g] + starts[i], time, along: dir.clone().multiplyScalar(gap * k * flip)}}) })
        })
        const plain = fresh.filter(f => !f.cut), how = step.how === 'cut' ? 'raise' : step.how
        if (how === 'lay') {
            // stone after stone, in the order the rules laid them; several rows at the same time
            const rows = new Map<string, typeof plain>()
            for (const f of plain) { let u = f.o.node; while (u.up && u.up.parts.length < 3) u = u.up; const root = rowOf(u), l = rows.get(root); if (l) l.push(f); else rows.set(root, [f]) }
            const [t, gapT, longest] = TIME.lay
            ;[...rows.values()].forEach((l, g) => { const each = Math.min(gapT, longest / l.length); l.forEach((f, i) => out.push({node: f.o.node, fresh: true, move: {from: i ? l[i - 1].o.pose : null, to: f.o.pose, how, start: Math.min(1.4, g * 0.18) + i * each, time: t}})) })
        } else moves(plain.map(f => f.o.pose), how, step.order).forEach((move, i) => out.push({node: plain[i].o.node, fresh: true, move: {...move, from: plain[i].from}}))
        // what the next step does without, or has built over, goes down (what is cut the other way round, once its parts are there)
        for (const o of was.boxes) if (!used.has(o) && !cuts.has(o)) out.push({node: o.node, fresh: false, move: {from: o.pose, to: o.pose, how: 'leave', start: step.how === 'cut' ? 1.3 : 0, time: 0.35}})
        return out
    }
    /** what a chain of stones is of: each stone is laid by a rule that calls itself for the rest */
    function rowOf(n: Node): string { let u = n; while (u.up && (u.up.rules.some(k => k === u.rules[0]) || CHAINS.some(k => u.rules.includes(k)))) u = u.up; let id = ids.get(u); if (id === undefined) ids.set(u, id = ids.size); return String(id) }
    const ids = new Map<Node, number>()

    function begin(wait = 0) {
        now.t = calm ? 1e3 : -wait
        now.seen = 0
        now.waited = 0
        now.end = Math.max(0, ...boxes.map(o => o.move.start + o.move.time), ...pieces.map(o => o.move.start + o.move.time), ...ghosts.map(o => o.move.start + o.move.time))
        draw()
    }
    const clear = () => { for (const {ghost} of ghosts) ghost.mesh.removeFromParent(); ghosts = [] }
    const still = (o: Pose): Move => ({from: null, to: o, how: 'stay', start: 0, time: 0})

    /** This step as it is when all has come to rest */
    function settle() {
        clear()
        const {of, boxes: l} = stage(now.step), done = now.step < 0 || now.step > PIECES(), all = !made.object && (done || now.step === PIECES()) ? of.tree.leaves.map(node => ({node, pose: node.box, kind: ''})) : l
        replay.set(of.shapes, of.tree.leaves.length)
        boxes = all.map(o => ({node: o.node, fresh: false, move: still(o.pose)}))
        pieces = done || now.step === PIECES() ? made.pieces.filter(o => done || !late(o.leaf)).map(piece => ({piece, move: still(piece.home)})) : []
        begin()
    }

    /** One step on */
    function forward() {
        clear()
        const step = now.step, l = story(), was = stage(step - 1), next = stage(step)
        replay.set(new Map([...was.of.shapes, ...next.of.shapes]), was.of.tree.leaves.length + next.of.tree.leaves.length)
        pieces = []
        if (step === 0) {
            // the finished thing goes, from the top down, and leaves its plot
            const tops = keys(made.pieces.map(o => o.home), 'up').map(k => -k), starts = inTurn(tops, 0.008, 0.8)
            pieces = made.pieces.map((piece, i) => ({piece, move: {from: piece.home, to: piece.home, how: 'leave', start: starts[i], time: 0.4}}))
            boxes = next.boxes.map(o => ({node: o.node, fresh: true, move: {from: null, to: o.pose, how: 'raise', start: 0.9, time: 0.6}}))
        } else if (step < l.length) boxes = build(was, next, l[step])
        else if (step === PIECES()) {
            // a real piece for every box, from the ground up in one sweep
            const main = made.pieces.filter(o => !late(o.leaf)), come = moves(main.map(o => o.home), 'pop', 'up'), when = new Map(main.map((o, i) => [o.leaf, come[i].start]))
            pieces = main.map((piece, i) => ({piece, move: come[i]}))
            const plates = new Set(next.boxes.map(o => o.node))
            boxes = was.boxes.map(o => ({node: o.node, fresh: false, move: plates.has(o.node) ? still(o.pose) : {from: o.pose, to: o.pose, how: 'leave', start: when.get(o.node) ?? 0, time: 0.22}}))
        } else {
            // what grows about it grows, what lies about comes down
            const main = made.pieces.filter(o => !late(o.leaf)), rest = made.pieces.filter(o => late(o.leaf)), grows = (o: Piece) => /tree|shrub|tuft/i.test(o.leaf.mesh!)
            const green = rest.filter(grows), lies = rest.filter(o => !grows(o))
            pieces = [...main.map(piece => ({piece, move: still(piece.home)})), ...moves(green.map(o => o.home), 'pop').map((move, i) => ({piece: green[i], move: {...move, time: 0.9, start: move.start * 4}})), ...moves(lies.map(o => o.home), 'drop').map((move, i) => ({piece: lies[i], move: {...move, start: 0.3 + move.start * 0.7}}))]
            boxes = step === PIECES() + 1 ? was.boxes.map(o => ({node: o.node, fresh: false, move: {from: o.pose, to: o.pose, how: 'leave', start: 0, time: 0.4}})) : []
            if (step === OWN()) pieces = made.pieces.map(piece => ({piece, move: still(piece.home)}))
        }
        begin()
    }

    /** Other numbers: each piece goes to its new place, the nearest of its kind; what is too many goes, what is new comes */
    function change(before: {pose: Pose, kind: string, ghost: ReturnType<Made['ghost']>}[]) {
        clear()
        boxes = []
        const after = made.pieces.map(o => ({pose: o.home, kind: o.leaf.mesh!})), pair = pairs(before, after), kept = new Set(pair)
        const far = Math.max(0, ...pair.map((i, j) => i < 0 ? 0 : before[i].pose.p.distanceTo(after[j].pose.p))), fresh = pair.filter(i => i < 0).length, big = far > 1.5 || fresh + before.length - kept.size > after.length * 0.12
        const starts = big ? inTurn(keys(after.map(o => o.pose), 'up'), TIME.go[1], TIME.go[2]) : after.map(() => 0)
        pieces = made.pieces.map((piece, j) => ({piece, move: pair[j] < 0 ? {from: null, to: piece.home, how: 'pop', start: big ? 0.35 + starts[j] : 0, time: 0.4} : {from: before[pair[j]].pose, to: piece.home, how: 'go', start: starts[j], time: big ? TIME.go[0] : 0.26}}))
        const goes = inTurn(keys(before.map(o => o.pose), 'up').map(k => -k), 0.012, 0.35)
        ghosts = before.flatMap((o, i) => { if (kept.has(i)) { o.ghost.mesh.removeFromParent(); return [] } return [{ghost: o.ghost, move: {from: o.pose, to: o.pose, how: (big ? 'fall' : 'leave') as How, start: big ? goes[i] : 0, time: big ? 0.75 : 0.3}}] })
        begin()
    }

    // ── Pulling: plain blocks in the colours of the materials follow the hand; the real thing is made when it lets go
    let live: Derived | null = null, landing = false
    // eslint-disable-next-line prefer-const
    let handles!: Handles
    const painted = new Map<string, Color>()
    function block(of: Derived, i: number): Color {
        const {mesh_id: mesh, material} = of.model.terminals[i], hex = /tree|shrub|tuft/i.test(mesh) ? '#7fa052' : now.colors[material?.id ?? ''] ?? '#e6dcc8'
        let c = painted.get(hex)
        if (!c) painted.set(hex, c = new Color(hex).multiplyScalar(0.8))
        return c
    }
    function preview() {
        live = derive(now.params)
        replay.set(live.shapes, live.tree.leaves.length)
        draw()
    }
    /** Let go: each block becomes its piece, from the ground up, quickly */
    function land(before: {ghost: ReturnType<Made['ghost']>}[]) {
        landing = false
        for (const o of before) o.ghost.mesh.removeFromParent()
        clear()
        const come = inTurn(keys(made.pieces.map(o => o.home), 'up'), 0.004, 0.3), when = new Map(made.pieces.map((o, i) => [o.leaf, come[i]]))
        pieces = made.pieces.map((piece, i) => ({piece, move: {from: null, to: piece.home, how: 'pop', start: come[i], time: 0.34}}))
        boxes = live ? live.tree.leaves.map(node => ({node, fresh: false, move: {from: node.box, to: node.box, how: 'leave', start: when.get(node) ?? 0, time: 0.16}})) : []
        begin()
    }

    function draw() {
        const {t} = now
        replay.begin()
        if (live && (handles.pulling || landing)) {
            live.tree.leaves.forEach((n, i) => { if (!/tuft/i.test(n.mesh!)) replay.put(n, n.box, block(live!, i)) })
            replay.end()
            for (const o of made.pieces) if (o.now) made.put(o, null)
            for (const o of made.rest) o.visible = false
            viewer.renderManager.resetShadows()
            viewer.setDirty()
            return
        }
        let count = 0
        for (const {node, move, fresh} of boxes) {
            if (!poseAt(move, t, pose)) continue
            if (move.how !== 'leave' && move.how !== 'fall') count++
            // what this step made is warm, and cools down as it comes to rest
            color.copy(PLAIN)
            if (live && now.step === OWN()) color.copy(block(live, node.leaf ?? 0)); else if (fresh) color.lerp(NEW, move.how === 'cut' && t < move.start ? 0 : 1 - 0.62 * Math.min(1, Math.max(0, (t - now.end) / 0.5)))
            replay.put(node, pose, color)
        }
        replay.end()
        const seen = new Set<Piece>()
        for (const {piece, move} of pieces) { seen.add(piece); made.put(piece, poseAt(move, t, pose) ? copyOf(pose) : null) }
        for (const o of made.pieces) if (!seen.has(o) && o.now) made.put(o, null)
        for (const {ghost, move} of ghosts) ghost.put(poseAt(move, t, pose) ? pose : null)
        const resting = t >= now.end
        for (const o of made.rest) o.visible = resting && (now.step < 0 || now.step >= PIECES())
        const l = story().length
        el('count').textContent = now.step >= 0 && now.step < l ? `${count} ${count === 1 ? 'box' : 'boxes'}` : ''
        for (const k of kit) for (const o of k.parts) o.visible = now.step >= l && now.step < OWN()
        viewer.renderManager.resetShadows()
        viewer.setDirty()
    }

    /** What the page says at this step */
    function tell() {
        const l = story(), at = now.step, name = THINGS[now.name].name, step = l[at]
        document.body.dataset.at = at < 0 ? 'start' : at < l.length ? 'step' : at < OWN() ? 'pieces' : 'own'
        el('say').textContent = at < 0 ? `Nobody modelled this ${name}.` : step ? step.say
            : at === l.length + 1 ? LAST[now.name] : at === l.length ? `Put a real piece in every box. It takes ${model.terminals.length} pieces, but only ${kinds.length} kinds.` : 'Now pull a handle: the same rules run again.'
        el('more').textContent = at < 0 ? 'A few rules built it, out of a handful of pieces.' : ''
        el('next').textContent = at < 0 ? 'Show me how' : at === l.length - 1 ? 'Add the pieces' : at === l.length + 1 ? 'Change it' : 'Next'
        el('next').hidden = at >= OWN()
        el('play').hidden = at < 0 || at >= OWN()
        el('play').innerHTML = now.playing ? ICONS.pause : ICONS.play
        el('play').setAttribute('aria-label', now.playing ? 'Stop' : 'Go on by itself')
        el('back').hidden = at < 0
        el('back').textContent = at >= OWN() ? 'How is this one made?' : 'Back'
        el('dots').innerHTML = at < 0 ? '' : Array.from({length: OWN() + 1}, (_, k) => `<i${k === at ? ' class="on"' : ''}></i>`).join('')
        const lines = step && ruleText(step.rule)
        el('code').hidden = !lines
        el('rule-text').innerHTML = lines ? paint(lines) : ''
    }
    /** a rule's own lines in the grammar's text */
    const ruleText = (rule: string) => new RegExp(`^${rule}\\b[^\\n]*-->[^\\n]*(\\n\\s+\\|[^\\n]*)*`, 'm').exec(now.text)?.[0].replace(/[ \t]+/g, ' ')
    const paint = (text: string) => text.replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'})[c]!)
        .replace(/^(\w+)(.*?--&gt;)/, '<b>$1</b><i>$2</i>').replace(/([{|}])/g, '<i>$1</i>')

    function goto(step: number) {
        const on = step === now.step + 1
        now.step = step
        tell()
        live = null
        handles.refresh(step === OWN())
        // (only forwards does it play; back is at once)
        if (on) forward(); else settle()
    }
    viewer.addEventListener('preFrame', () => {
        if (now.held) return
        const t = performance.now(), dt = now.seen ? Math.min(0.05, (t - now.seen) / 1000) : 0
        now.seen = t
        // (the pieces wait for their files; what is warm cools down for half a second more)
        if (now.t < now.end + 0.5) { if (now.step < PIECES() || made.object) now.t += dt; draw() } else if (now.playing) {
            // time to look, and to read the next sentence
            viewer.setDirty()
            if ((now.waited += dt) > 1.1) { if (now.step + 1 >= OWN()) now.playing = false; goto(now.step + 1) }
        } else now.seen = 0
    })
    const go = (step: number) => { now.playing = false; goto(step) }
    el('play').onclick = () => { now.playing = !now.playing; now.waited = 1; tell(); viewer.setDirty() }
    el('next').onclick = () => go(now.step + 1)
    el('back').onclick = () => go(now.step === OWN() ? 0 : now.step - 1)
    addEventListener('keydown', e => { if ((e.target as HTMLElement).matches('input')) return; if (e.key === 'ArrowRight' && !el('next').hidden) go(now.step + 1); else if (e.key === 'ArrowLeft' && now.step >= 0) go(now.step - 1) })
    el('dice').innerHTML = ICONS.dice + 'Roll the dice'
    el('dice').onclick = () => { keepStep(numbers()); live = null; void show(now.name, Math.floor(Math.random() * 1e6), now.params, true).then(() => handles.refresh()) }
    el('things').innerHTML = Object.entries(THINGS).map(([k, {title}]) => `<button data-name="${k}">${title}</button>`).join('')
    el('things').onclick = e => { const n = (e.target as HTMLElement).dataset.name; if (n && n !== now.name) { now.step = -1; now.playing = false; live = null; handles.refresh(false); void show(n) } }
    ;(window as any).__grammar = {viewer, now, draw, show, goto, made, handles, get ready() { return !!made.object }, get resting() { return now.t >= now.end }, get steps() { return OWN() }}

    // ── Its numbers, each a grip on the thing itself
    const LAND = '#126bc0', UP = '#b4501b', DARK = '#143e32'
    const KINDS = ['', 'Hall', 'Arcade', 'Shrine', 'Temple', 'Theatre']
    /** the ones that change how large it is are pulled as blocks; the others change the pieces themselves */
    const SIZES = new Set(['width', 'depth', 'WallH', 'RoofH'])
    const val = (k: string) => now.params[k]
    /** of the boxes of some rules, the one furthest to a side */
    function boxNear(rules: string[], x: number, z: number): Pose | null {
        const l = replay.stage(derive(now.params).tree, rules).filter(n => n.rules.some(k => rules.includes(k)))
        return l.length ? l.reduce((a, b2) => b2.box.p.x * x + b2.box.p.z * z > a.box.p.x * x + a.box.p.z * z ? b2 : a).box : null
    }
    const top = (o: Pose | null): [number, number, number] | null => o && [o.p.x, o.p.y + o.s.y / 2, o.p.z]
    const plot = (): Grip[] => [
        {key: 'width', color: LAND, icon: 'arrow', land: true, axis: 0, per: 0.5, at: (x, z) => [x * val('width') / 2, 0.15, z * val('depth') * 0.14], face: x => ({center: [x * val('width') / 2, 0.45, 0], size: [val('depth'), 0.9]}), text: v => `Width  ${v} m`},
        {key: 'depth', color: LAND, icon: 'arrow', land: true, axis: 2, per: 0.5, at: (x, z) => [-x * val('width') * 0.12, 0.15, z * val('depth') / 2], face: (_, z) => ({center: [0, 0.45, z * val('depth') / 2], size: [val('width'), 0.9]}), text: v => `Depth  ${v} m`},
    ]
    function grips(): Grip[] {
        if (now.name === 'cottage') {
            const wall = () => boxNear(['Storey'], 0, 0), flat = (y: number) => { const o = wall()!; return {center: [o.p.x, y, o.p.z] as [number, number, number], size: [o.s.x + 0.9, o.s.z + 0.9] as [number, number]} }
            const eave = () => { const o = wall()!; return o.p.y + o.s.y / 2 }
            return [...plot(),
                {key: 'WallH', color: UP, icon: 'arrow', axis: 1, per: 1, at: (x, z) => { const o = wall(); return o && [o.p.x + x * o.s.x / 2, eave(), o.p.z + z * o.s.z * 0.44] }, face: () => flat(eave()), text: v => `Wall height  ${v} m`},
                {key: 'RoofH', color: UP, icon: 'arrow', axis: 1, per: 1, at: () => { const o = wall(); return o && [o.p.x, eave() + val('RoofH') + 0.2, o.p.z] }, face: () => flat(eave() + val('RoofH')), text: v => `Roof height  ${v} m`},
                {key: 'Wear', color: DARK, icon: 'crack', dots: 12, at: (x, z) => { const o = wall(); return o && [o.p.x - x * o.s.x * 0.34, o.p.y, o.p.z + z * o.s.z / 2] }, text: v => `Wear  ${Math.round(v * 100)}%`},
                {key: 'Grass', color: DARK, icon: 'leaf', dots: 9, at: (x, z) => [x * val('width') * 0.4, 0.25, z * val('depth') * 0.4], text: v => `Grass  ${v} tufts a m²`},
            ]
        }
        const kind = Math.round(val('Plan')), tall = kind === 1 ? ['WallBay'] : kind === 4 ? ['Column'] : null, body = [[], ['WallBay'], ['Pier'], ['Tier'], ['Column'], ['RingRow']][kind]
        return [...plot(),
            ...tall ? [{key: 'WallH', color: UP, icon: 'arrow', axis: 1, per: 1, at: (x, z) => { const o = boxNear(tall, x, z); return o && [o.p.x, (kind === 4 ? 0.6 : 0) + val('WallH'), o.p.z] }, text: v => `Wall height  ${v} m`} as Grip] : [],
            {key: 'Decay', color: DARK, icon: 'crack', dots: 11, at: (x, z) => { const o = kind === 5 ? boxNear(['Stage'], 0, 0) : boxNear(body, -x, z); return o && (kind === 5 ? top(o) : [o.p.x, o.p.y, o.p.z]) }, text: v => `Decay  ${Math.round(v * 100)}%`},
            {key: 'Trees', color: DARK, icon: 'leaf', dots: 20, badge: v => String(v), at: () => [0, 0.4, -val('depth') / 2 + 0.8], text: v => v === 1 ? '1 tree' : `${v} trees`},
            {key: 'Plan', color: '#853e1c', icon: 'kinds', dots: 46, badge: v => KINDS[v], at: (x, z) => [x * val('width') * 0.28, 0.1, z * (val('depth') / 2 - 0.2)], text: v => `Kind of ruin  ${KINDS[v]}`},
        ]
    }

    // one pull, or one throw of the dice, is one step back
    interface Numbers {seed: number, params: Record<string, number>}
    const undone: Numbers[] = [], redone: Numbers[] = [], numbers = (): Numbers => ({seed: now.seed, params: {...now.params}})
    let start: Numbers | null = null
    function keepStep(from: Numbers) { undone.push(from); redone.length = 0; steps() }
    function steps() { el<HTMLButtonElement>('undo').disabled = !undone.length; el<HTMLButtonElement>('redo').disabled = !redone.length }
    const back = (from: Numbers[], to: Numbers[]) => { const o = from.pop(); if (!o) return; to.push(numbers()); steps(); live = null; void show(now.name, o.seed, o.params, true).then(() => handles.refresh()) }

    handles = new Handles(viewer, el('handles'), {
        grips, value: val,
        range: k => { const {min, max, step} = now.specs[k]; return {min, max, step: step ?? 0.1} },
        begin: k => {
            start = numbers()
            if (SIZES.has(k)) preview(); else live = null
        },
        pull: (k, v2) => {
            const params = {...now.params, [k]: v2}
            if (SIZES.has(k)) { now.params = params; preview() } else void show(now.name, now.seed, params, true)
        },
        end: (k, changed) => {
            if (changed && start) keepStep(start)
            if (SIZES.has(k)) { landing = true; void show(now.name, now.seed, now.params, true).then(() => handles.refresh()) } else void (building ?? Promise.resolve()).then(() => handles.refresh())
        },
    })
    el('undo').innerHTML = ICONS.undo
    el('redo').innerHTML = ICONS.redo
    el('undo').onclick = () => back(undone, redone)
    el('redo').onclick = () => back(redone, undone)
    addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && now.step === OWN()) { e.preventDefault(); if (e.shiftKey) back(redone, undone); else back(undone, redone) } })
    steps()
    await show('ruins')
}

_testStart()
init().finally(_testFinish)
