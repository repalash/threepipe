import * as tp from 'threepipe'
import {
    _testFinish, _testStart, Box3, BufferGeometry, Color, DirectionalLight2, IObject3D, InstancedMesh, Matrix4, Mesh, PCFSoftShadowMap, PhysicalMaterial, PlaneGeometry,
    Quaternion, RuntimeGeneratorPlugin, SSAOPlugin, ThreeViewer, Vector3,
} from 'threepipe'
import type {Engine, GrammarText, ShapeModel} from './engine.js'
import {colourOf, derivation, type Node, Replay} from './replay.js'

// import.meta.url through a const: the dev server rewrites `new URL('…', import.meta.url)` as an asset URL
const here = import.meta.url
const GENERATORS = new URL('../../generators/dist/', here).href
const GRAMMARS = new URL('../../generators/grammars/', here).href

/** which way a thing faces, and the values it is first shown with */
const FRONT: Record<string, number> = {cottage: -1}
const FIRST: Record<string, Record<string, number>> = {}
const THINGS: Record<string, string> = {ruins: 'Ruins', cottage: 'Cottage', 'facade-street': 'Street'}
const ICONS = {
    play: '<svg viewBox="0 0 20 20" width="18" fill="currentColor"><path d="M5 3l12 7-12 7z"/></svg>',
    pause: '<svg viewBox="0 0 20 20" width="18" fill="currentColor"><path d="M4 3h4v14H4zM12 3h4v14h-4z"/></svg>',
    dice: '<svg viewBox="0 0 24 24" width="24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="4" y="4" width="16" height="16" rx="4"/><g fill="currentColor" stroke="none"><circle cx="8.700" cy="8.700" r="1.400"/><circle cx="15.300" cy="8.700" r="1.400"/><circle cx="12" cy="12" r="1.400"/><circle cx="8.700" cy="15.300" r="1.400"/><circle cx="15.300" cy="15.300" r="1.400"/></g></svg>',
}
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

async function init() {
    const viewer = new ThreeViewer({canvas: el<HTMLCanvasElement>('mcanvas'), msaa: true, renderScale: 'auto', plugins: [SSAOPlugin]})
    viewer.scene.setBackgroundColor('#f0ebdf')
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

    const p = new Vector3(), q = new Quaternion(), s = new Vector3(), m = new Matrix4()
    const replay = new Replay(viewer)
    viewer.scene.addObject(replay.object, {addToRoot: true})

    // ── The thing: its boxes at once, from the grammar's text alone; the finished one when its pieces and materials are here
    const now = {name: '', seed: 0, text: '', params: {} as Record<string, number>, specs: {} as GrammarText['params'], meshes: undefined as Record<string, string> | undefined, at: 0, playing: false}
    let thing: IObject3D | undefined, shown: {of: InstancedMesh | Mesh, leaf: Node[], matrices: Matrix4[]}[] = [], rest: IObject3D[] = [], model: ShapeModel
    let kinds: [string, number][] = [], asked = 0, building: Promise<void> | undefined, order = new Map<Node, number>()

    /** `keep`: the same thing with other values: the view stays, and what stands there stands until the new one is made */
    async function show(name: string, seed?: number, params: Record<string, number> = {}, keep = false) {
        const ask = ++asked
        if (name !== now.name) {
            const [text, json] = await Promise.all([fetch(GRAMMARS + name + '.cga').then(async r => r.text()), fetch(GRAMMARS + name + '.json').then(async r => r.json())])
            if (ask !== asked) return
            now.name = name
            now.text = text
            now.meshes = json.meshes
            keep = false
        }
        const g = grammar.parseGrammarText(now.text), interp = grammar.grammarInterpreter(g)
        now.seed = seed ?? g.seed ?? 0
        interp.seed = now.seed
        interp.traces = []
        now.specs = grammar.parseGrammarText(now.text).params
        now.params = {...Object.fromEntries(g.attrs.map(a => [a.name, a.value])), width: (g.lot ?? [16, 16])[0], depth: (g.lot ?? [16, 16])[1], ...FIRST[name], ...params}
        for (const {name: k} of g.attrs) interp.setAttr(k, now.params[k])
        const {width: w, depth: d} = now.params
        model = interp.derive(grammar.scopeNew([-w / 2, 0, -d / 2], [0, 0, 0, 1], [w, 0, d]), g.root ?? 'Lot')
        const tree = derivation(model, interp.traces), counts = new Map<string, number>()
        for (const t of model.terminals) counts.set(t.mesh_id, (counts.get(t.mesh_id) ?? 0) + 1)
        // the pieces that are no box, by the engine's own shapes (a gable's triangle, a round column)
        const {meshes} = now
        const plain = grammar.buildObject(tp, model, grammar.grammarRegistry({meshes} as any, tp, new Map()).registry as any, {instancing: false}), shapes = new Map<Node, BufferGeometry>()
        for (const o of plain.children as unknown as Mesh[]) {
            const i = (o.userData as {terminals: number[]}).terminals[0], t = model.terminals[i]
            if (t.face_profile !== 'Rectangle' || meshes?.[t.mesh_id] === 'round') shapes.set(tree.leaves[i], o.geometry)
        }
        kinds = [...counts].sort((a, b) => b[1] - a[1])
        replay.set(tree, [...counts.keys()], shapes)
        layKit(tree)
        // the pieces come from the ground up, and outwards
        const ys = tree.leaves.map(l => l.box.p.y - l.box.s.y / 2 + 0.05 * Math.hypot(l.box.p.x, l.box.p.z)), lo = Math.min(...ys), hi = Math.max(...ys)
        order = new Map(tree.leaves.map((l, i) => [l, (ys[i] - lo) / Math.max(1e-6, hi - lo)]))
        const old = keep ? thing : undefined
        if (!keep) { thing?.removeFromParent(); thing = undefined; shown = []; rest = [] }
        const size = new Box3().setFromPoints(tree.leaves.map(l => l.box.p)), far = Math.max(w, d, size.max.y * 1.4)
        const cam = viewer.scene.mainCamera, side = FRONT[name] ?? 1, narrow = innerWidth < 700 ? 1.9 : 1
        if (!keep) {
            cam.position.set(-far * 0.78 * side * narrow, far * 0.72 * narrow, far * 0.98 * side * narrow)
            cam.target.set(-w * 0.09 * side, size.max.y * 0.16, d * 0.1 * side)
            cam.setDirty()
            knobs()
        }
        if (!keep || now.at < 1) draw()
        for (const b of el('things').children as unknown as HTMLElement[]) b.setAttribute('aria-pressed', String(b.dataset.name === name))
        // (one build at a time: what was asked meanwhile is made after it, and only the last of it)
        const mine = {seed: now.seed, params: {...now.params}}
        while (building) await building
        if (ask !== asked) return
        let made: IObject3D | undefined
        building = (async() => { if (old) { await generators.regenerate(old, mine); made = old } else made = await viewer.import<IObject3D>(GENERATORS + 'model-grammar-' + name + '.js', {fileExtension: 'tpgen', ...mine}) })().finally(() => { building = undefined })
        await building
        if (ask !== asked || !made) return
        thing = made
        shown = []
        rest = []
        made.traverse(o => {
            if (!o.isMesh) return
            o.castShadow = o.receiveShadow = true
            const at = (o.userData as {terminals: number[]}).terminals, i = o as unknown as InstancedMesh
            if (!at) { rest.push(o); return }
            const matrices = i.isInstancedMesh ? at.map((_, k) => { const own = new Matrix4(); i.getMatrixAt(k, own); return own }) : (o.updateMatrix(), [o.matrix.clone()])
            shown.push({of: i, leaf: at.map(t => tree.leaves[t]), matrices})
        })
        if (!old) viewer.scene.addObject(made, {addToRoot: true})
        dressKit()
        draw()
    }

    // ── The kit: one of each kind of piece beside the thing, with how many of it there are
    interface Sample {mesh: string, count: number, at: Vector3, box: Mesh, tag: HTMLElement, big: number, leaf: Node, more: Mesh[]}
    let kit: Sample[] = []
    function layKit(tree: ReturnType<typeof derivation>) {
        for (const k of kit) { k.box.removeFromParent(); for (const o of k.more) o.removeFromParent(); k.tag.remove() }
        const g = grammar.parseGrammarText(now.text), [w, d] = g.lot ?? [16, 16], list = kinds.slice(0, 9), gap = Math.max(1.5, d * 0.95 / list.length)
        kit = list.map(([mesh, count], i) => {
            // the one of middle size stands for them
            const all = tree.leaves.filter(l => l.mesh === mesh).sort((a, b) => a.box.s.lengthSq() - b.box.s.lengthSq()), leaf = all[all.length >> 1]
            const box = new Mesh(new tp.BoxGeometry(), new PhysicalMaterial({color: colourOf(replay.meshes, mesh).clone(), roughness: 0.85})), most = Math.max(leaf.box.s.x, leaf.box.s.y, leaf.box.s.z), big = Math.min(1.5, 1.25 / most)
            box.scale.copy(leaf.box.s).multiplyScalar(big)
            box.castShadow = box.receiveShadow = true
            const front = FRONT[now.name] ?? 1, at = new Vector3((-w / 2 - 2.4) * front, leaf.box.s.y * big / 2, (d * 0.3 - i * gap) * front)
            box.position.copy(at)
            viewer.scene.addObject(box, {addToRoot: true})
            const tag = document.createElement('span')
            tag.innerHTML = `×${count}<small>${grammar.plainName(mesh)}</small>`
            el('kit').append(tag)
            return {mesh, count, at, box, tag, big, leaf, more: []}
        })
    }
    /** The kit's boxes become the pieces themselves, once those are here */
    function dressKit() {
        thing!.updateMatrixWorld(true)
        for (const k of kit) for (const {of, leaf, matrices} of shown) {
            const i = leaf.indexOf(k.leaf)
            if (i < 0) continue
            if (k.box.geometry.type === 'BoxGeometry' && k.box.parent) k.box.removeFromParent()
            const o = new Mesh(of.geometry, of.material as any), turn = k.leaf.box.q.clone().invert()
            matrices[i].decompose(p, q, s)
            // where the piece is in its own box, turned upright and brought to the kit's place
            o.position.copy(p.applyMatrix4(of.parent!.matrixWorld)).sub(k.leaf.box.p).applyQuaternion(turn).multiplyScalar(k.big).add(k.at)
            o.quaternion.copy(turn).multiply(q)
            o.scale.copy(s).multiplyScalar(k.big)
            o.castShadow = o.receiveShadow = true
            viewer.scene.addObject(o, {addToRoot: true})
            k.more.push(o)
        }
        viewer.setDirty()
    }
    const v = new Vector3()
    viewer.addEventListener('postFrame', () => {
        const cam = viewer.scene.mainCamera, r = viewer.canvas.getBoundingClientRect()
        for (const k of kit) {
            v.set(k.at.x - 1.1 * (FRONT[now.name] ?? 1), 0, k.at.z).project(cam)
            k.tag.style.transform = `translate(${((v.x + 1) / 2 * r.width).toFixed(1)}px, ${((1 - v.y) / 2 * r.height).toFixed(1)}px) translate(-100%, -50%)`
        }
    })

    /** the slider: the first nine tenths are the rules, the last the pieces */
    const RULES = 0.78
    const moment = () => { const tree = replay.tree!; return {t: Math.min(1, now.at / RULES) * tree.levels, made: Math.max(0, (now.at - RULES) / (1 - RULES))} }
    function draw() {
        if (!replay.tree) return
        const {t, made} = moment(), full = thing ? made : 0
        const come = (l: Node) => { const x = Math.min(1, Math.max(0, full * 1.35 - order.get(l)! * 1)) / 0.35; return Math.min(1, x) }
        const step = made > 0 ? undefined : replay.tree.steps[Math.min(replay.tree.steps.length - 1, Math.floor(t + 1e-6))]
        const boxes = replay.at(t, come, step?.nodes)
        if (thing) thing.visible = full > 0
        for (const o of rest) o.visible = full >= 1
        if (full > 0) for (const {of, leaf, matrices} of shown) {
            matrices.forEach((base, k) => {
                const x = come(leaf[k]), size = x >= 1 ? 1 : x <= 0 ? 0 : 1 - (1 - x) ** 3 * Math.cos(x * 5)
                base.decompose(p, q, s)
                m.compose(p, q, s.multiplyScalar(Math.max(1e-4, size)))
                if ((of as InstancedMesh).isInstancedMesh) (of as InstancedMesh).setMatrixAt(k, m)
                else { m.decompose(of.position, of.quaternion, of.scale) }
            })
            if ((of as InstancedMesh).isInstancedMesh) (of as InstancedMesh).instanceMatrix.needsUpdate = true
        }
        const said = step && grammar.explainRules(now.text, step.branches.map(branch => ({rule: step.rule, branch})))[0]
        el('rule-says').textContent = said?.says[0] ?? ''
        el('rule-text').innerHTML = said ? paint(said.text) : ''
        el('rule').hidden = !el('rule-text').innerHTML
        el('counts').innerHTML = `${made > 0 ? model.terminals.length : boxes}<small>${made > 0 ? 'pieces' : boxes === 1 ? 'box' : 'boxes'}</small>`
        el<HTMLInputElement>('step').value = String(now.at)
        viewer.setDirty()
    }
    const paint = (text: string) => text.replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'})[c]!).replace(/\s+/g, ' ')
        .replace(/^(\w+)(.*?--&gt;)/, '<b>$1</b><i>$2</i>').replace(/([{|}])/g, '<i>$1</i>')

    // ── Play
    el('play').innerHTML = ICONS.play
    el('dice').innerHTML = ICONS.dice
    const play = (on: boolean) => { now.playing = on; el('play').innerHTML = on ? ICONS.pause : ICONS.play; el('play').setAttribute('aria-label', on ? 'Pause' : 'Play') }
    viewer.addEventListener('preFrame', () => {
        if (!now.playing) return
        now.at = Math.min(1, now.at + 1 / 60 / 14)
        if (now.at >= 1) play(false)
        draw()
    })
    el('play').onclick = () => { if (now.at >= 1) now.at = 0; play(!now.playing); viewer.setDirty() }
    el<HTMLInputElement>('step').oninput = e => { play(false); now.at = +(e.target as HTMLInputElement).value; draw() }
    el('dice').onclick = () => show(now.name, Math.floor(Math.random() * 1e6), now.params, true)

    // ── Its knobs: the attrs of the grammar and the size of its lot, with the ranges its `// @param` lines give
    function knobs() {
        el('knobs').innerHTML = Object.entries(now.specs).map(([k, {min, max, step, label}]) =>
            `<label><span>${label ?? k}</span><output>${now.params[k]}</output><input type="range" data-knob="${k}" min="${min}" max="${max}" step="${step ?? 0.1}" value="${now.params[k]}"></label>`).join('')
    }
    el('knobs').oninput = e => {
        const i = e.target as HTMLInputElement
        i.previousElementSibling!.textContent = i.value
        void show(now.name, now.seed, {...now.params, [i.dataset.knob!]: +i.value}, true)
    }
    el('things').innerHTML = Object.entries(THINGS).map(([k, title]) => `<button data-name="${k}">${title}</button>`).join('')
    el('things').onclick = e => { const n = (e.target as HTMLElement).dataset.name; if (n) void show(n) }
    ;(window as any).__grammar = {viewer, now, draw, show, replay, get ready() { return !!thing }}
    await show('ruins')
    play(true)
    viewer.setDirty()
}

_testStart()
init().finally(_testFinish)
