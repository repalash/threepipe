import * as tp from 'threepipe'
import {
    _testFinish, _testStart, Box3, BufferGeometry, Color, DirectionalLight2, IObject3D, InstancedMesh, Matrix4, Mesh, PCFSoftShadowMap, PhysicalMaterial, PlaneGeometry,
    Quaternion, RuntimeGeneratorPlugin, SSAOPlugin, ThreeViewer, TonemapPlugin, Vector3,
} from 'threepipe'
import type {Engine, GrammarText, ShapeModel} from './engine.js'
import {derivation, type Node, Replay} from './replay.js'
import {COTTAGE, RUINS, type Step} from './stories.js'

// import.meta.url through a const: the dev server rewrites `new URL('…', import.meta.url)` as an asset URL
const here = import.meta.url
const GENERATORS = new URL('../../generators/dist/', here).href
const GRAMMARS = new URL('../../generators/grammars/', here).href

/** which way a thing faces, and the values it is first shown with */
const FRONT: Record<string, number> = {cottage: -1}
const FIRST: Record<string, Record<string, number>> = {ruins: {Plan: 4}}
const THINGS: Record<string, {title: string, name: string}> = {ruins: {title: 'Ruins', name: 'ruin'}, cottage: {title: 'Cottage', name: 'cottage'}}
const ICONS = {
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

    const p = new Vector3(), q = new Quaternion(), s = new Vector3(), m = new Matrix4()
    const replay = new Replay(viewer)
    viewer.scene.addObject(replay.object, {addToRoot: true})

    // ── The thing: its boxes at once, from the grammar's text alone; the finished one when its pieces and materials are here
    const now = {name: '', seed: 0, text: '', params: {} as Record<string, number>, specs: {} as GrammarText['params'], meshes: undefined as Record<string, string> | undefined, /** where in the story: -1 the finished thing, then its steps, then the pieces, then one's own numbers; and how far into it (0 to 1) */ step: -1, f: 1, seen: 0}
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
        // (a story of another length: one's own numbers stay its last step)
        const atOwn = keep && now.step === OWN()
        now.specs = g.params
        now.params = {...Object.fromEntries(g.attrs.map(a => [a.name, a.value])), width: (g.lot ?? [16, 16])[0], depth: (g.lot ?? [16, 16])[1], ...FIRST[name], ...params}
        if (atOwn) now.step = OWN()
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
        replay.set(tree, shapes)
        from = to = stageOf(now.step)
        layKit(tree)
        // the pieces come from the ground up, and outwards
        const ys = tree.leaves.map(l => l.box.p.y - l.box.s.y / 2 + 0.05 * Math.hypot(l.box.p.x, l.box.p.z)), lo = Math.min(...ys), hi = Math.max(...ys)
        order = new Map(tree.leaves.map((l, i) => [l, (ys[i] - lo) / Math.max(1e-6, hi - lo)]))
        const old = keep ? thing : undefined
        if (!keep) { thing?.removeFromParent(); thing = undefined; shown = []; rest = [] }
        const size = new Box3().setFromPoints(tree.leaves.map(l => l.box.p)), far = Math.max(w, d, size.max.y * 3.1)
        const cam = viewer.scene.mainCamera, side = FRONT[name] ?? 1, narrow = innerWidth < 700 ? 2.1 : 1
        if (!keep) {
            cam.position.set(-far * 0.78 * side * narrow, far * 0.72 * narrow, far * 0.98 * side * narrow)
            cam.target.set(-w * (narrow > 1 ? 0.02 : 0.07) * side, -far * 0.1, d * 0.12 * side)
            cam.setDirty()
            knobs()
        }
        if (!keep) tell()
        draw()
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
        const g = grammar.parseGrammarText(now.text), [w, d] = g.lot ?? [16, 16], list = kinds.length > 12 ? [] : kinds.slice(0, 9), gap = Math.max(1.5, d * 0.95 / list.length)
        kit = list.map(([mesh, count], i) => {
            // the one of middle size stands for them
            const all = tree.leaves.filter(l => l.mesh === mesh).sort((a, b) => a.box.s.lengthSq() - b.box.s.lengthSq()), leaf = all[all.length >> 1]
            const box = new Mesh(new tp.BoxGeometry(), new PhysicalMaterial({color: new Color('#fbf7ee'), roughness: 0.85})), most = Math.max(leaf.box.s.x, leaf.box.s.y, leaf.box.s.z), big = Math.min(1.5, 1.25 / most)
            box.scale.copy(leaf.box.s).multiplyScalar(big)
            box.castShadow = box.receiveShadow = true
            const front = FRONT[now.name] ?? 1, at = new Vector3((-w / 2 - 2.4) * front, leaf.box.s.y * big / 2, (d * 0.16 - i * gap) * front)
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

    // ── The story: its steps, then the pieces, then one's own numbers
    const story = (): Step[] => now.name === 'ruins' ? RUINS[Math.round(now.params.Plan)] : COTTAGE
    const PIECES = () => story().length, OWN = () => story().length + 1
    const stageOf = (step: number) => { const l = story(), k = l[Math.max(0, Math.min(step, l.length - 1))]; return step < 0 || step >= l.length ? replay.stage([]) : replay.stage(k.whole, k.without) }
    let from: Node[] = [], to: Node[] = []

    function draw() {
        if (!replay.tree) return
        const making = now.step === PIECES(), done = now.step < 0 || now.step > PIECES(), full = !thing ? 0 : done ? 1 : making ? now.f : 0
        // a piece comes with a small bounce as its box goes, from the ground up
        const come = (l: Node) => Math.min(1, Math.max(0, full * 1.35 - order.get(l)!) / 0.35)
        // (until the pieces are here, what is finished is shown by its boxes)
        const boxes = replay.draw(from, to, making ? Math.min(1, now.f * 4) : now.f, come)
        if (thing) thing.visible = full > 0
        for (const o of rest) o.visible = full >= 1
        if (full > 0) for (const {of, leaf, matrices} of shown) {
            matrices.forEach((base, k) => {
                const x = come(leaf[k]), size = x >= 1 ? 1 : x <= 0 ? 0 : 1 - (1 - x) ** 3 * Math.cos(x * 5)
                base.decompose(p, q, s)
                m.compose(p, q, s.multiplyScalar(Math.max(1e-4, size)))
                if ((of as InstancedMesh).isInstancedMesh) (of as InstancedMesh).setMatrixAt(k, m)
                else m.decompose(of.position, of.quaternion, of.scale)
            })
            if ((of as InstancedMesh).isInstancedMesh) (of as InstancedMesh).instanceMatrix.needsUpdate = true
        }
        el('count').textContent = done || making ? '' : `${boxes} ${boxes === 1 ? 'box' : 'boxes'}`
        const kitOn = now.step >= PIECES()
        viewer.renderManager.resetShadows()
        for (const k of kit) { k.box.visible = kitOn && !k.more.length; for (const o of k.more) o.visible = kitOn }
        viewer.setDirty()
    }

    /** What the page says at this step */
    function tell() {
        const l = story(), at = now.step, name = THINGS[now.name].name, step = l[at]
        document.body.dataset.at = at < 0 ? 'start' : at < l.length ? 'step' : at === l.length ? 'pieces' : 'own'
        el('say').textContent = at < 0 ? `Nobody modelled this ${name}.` : step ? step.say
            : at === l.length ? `Put a real piece in every box. It takes ${model.terminals.length} pieces, but only ${kinds.length} kinds.` : 'Now change a number. The same rules run again.'
        el('more').textContent = at < 0 ? 'A few rules built it, out of a handful of pieces.' : ''
        el('next').textContent = at < 0 ? 'Show me how' : at < l.length - 1 ? 'Next' : at < l.length ? 'Add the pieces' : 'Change it'
        el('next').hidden = at > l.length
        el('back').hidden = at < 0
        el('back').textContent = at > l.length ? 'How is this one made?' : 'Back'
        el('dots').innerHTML = at < 0 ? '' : Array.from({length: l.length + 2}, (_, k) => `<i${k === at ? ' class="on"' : ''}></i>`).join('')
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
        from = on ? now.step < 0 ? [] : stageOf(now.step) : stageOf(step)
        now.step = step
        to = stageOf(step)
        // (only forwards does it play; back is at once)
        now.f = on && step <= PIECES() ? 0 : 1
        now.seen = 0
        tell()
        draw()
    }
    viewer.addEventListener('preFrame', () => {
        if (now.f >= 1) return
        const t = performance.now(), dt = now.seen ? Math.min(0.05, (t - now.seen) / 1000) : 0
        now.seen = t
        // (the pieces wait for their files)
        if (now.step !== PIECES() || thing) now.f = Math.min(1, now.f + dt / (now.step === PIECES() ? 2.6 : 1.5))
        draw()
    })
    el('next').onclick = () => goto(now.step + 1)
    el('back').onclick = () => goto(now.step > PIECES() ? 0 : now.step - 1)
    addEventListener('keydown', e => { if ((e.target as HTMLElement).matches('input')) return; if (e.key === 'ArrowRight' && !el('next').hidden) goto(now.step + 1); else if (e.key === 'ArrowLeft' && now.step >= 0) goto(now.step - 1) })
    el('dice').innerHTML = ICONS.dice + 'Roll the dice'
    el('dice').onclick = () => show(now.name, Math.floor(Math.random() * 1e6), now.params, true)
    el('things').innerHTML = Object.entries(THINGS).map(([k, {title}]) => `<button data-name="${k}">${title}</button>`).join('')
    el('things').onclick = e => { const n = (e.target as HTMLElement).dataset.name; if (n && n !== now.name) { now.step = -1; now.f = 1; void show(n) } }
    ;(window as any).__grammar = {viewer, now, draw, show, goto, replay, get ready() { return !!thing }, get steps() { return OWN() }}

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
    await show('ruins')
}

_testStart()
init().finally(_testFinish)
