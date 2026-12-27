import {_testFinish, _testStart, Box3, BoxGeometry, type Material, Matrix4, Mesh, Object3D, Raycaster, Vector2, Vector3} from 'threepipe'
import {batched, type Group, type Item, makeItems} from '../board/items.js'
import {dress, lookColour} from '../board/dress.js'
import {Ledger, slug} from '../board/ledger.js'
import {release} from '../board/lighten.js'
import {type Apart, colourOf, materialWords, type PartInfo, SHAPES, split, type Split, swatch} from '../board/parts.js'
import {calm, Crew, Rise, type Site, Work} from '../board/show.js'
import {Store} from '../board/store.js'
import {makeViewer} from './look.js'
import {plainModel} from './model.js'
import {type Attached, Notes} from './notes.js'
import {Stages} from './stage.js'

// Gablecrown's pieces one at a time, for a phone or a tablet: previous and next, the piece in the look's garden or as it
// was, as made or as a sketch, notes, files up and down, and the word that it is finished (Palash's: board/store.ts).
// Each is made of parts, and those of parts: from the list, by a tap on the model, or taken apart; down to a material.
// ?piece=<kind>/<piece>&part=/roof/gable, #me=<key>

interface Piece {group: Group, item: Item, id: string, code: string}

async function init() {
    const el = <E extends HTMLElement = HTMLButtonElement>(id: string) => document.getElementById(id) as E, q = new URLSearchParams(location.search)
    const phone = Math.min(innerWidth, innerHeight) < 640
    const store = new Store(), status = (s: string) => { el('status').textContent = s }, notes = new Notes(store, status), ledger = new Ledger(store)
    const {viewer, setLook} = await makeViewer(el<HTMLCanvasElement>('mcanvas'), phone, Number(q.get('frames')) || (phone ? 16 : 32))
    const [made] = await Promise.all([makeItems(viewer, Number(q.get('folk') ?? 0), () => { /* one at a time here */ }, true), ledger.load(),
        notes.load().catch(e => status('Your notes did not load: ' + e.message))])
    const stages = new Stages(phone)

    // ── the wait: the sketch goes up as its files come, builders at it, then the real thing rises out of it
    const work = new Work(viewer, () => { if (rising && !rising.full) busy(work.text + '…', work.progress) }), crew = new Crew()
    let site: Site & {leave: number, key: string} | null = null, rising: {sketch: Rise, full?: Rise, since: number, k: number, end?: () => void} | null = null, last = performance.now(), dusty = false
    const busy = (text: string, done = 0) => { el('busy').textContent = text; el('busy').style.setProperty('--done', Math.round(done * 100) + '%'); el('busy').classList.remove('off') }
    viewer.addEventListener('preFrame', () => {
        const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000)
        last = now
        if (!site && !rising && !dusty) return
        if (rising) {
            if (!rising.full) {
                // the sketch as far up as the files are, never stopping quite still
                rising.k += (Math.min(1, 0.22 + work.progress * 0.78) - rising.k) * Math.min(1, dt * 3.5)
                rising.sketch.set(rising.k)
            } else {
                const t = (now - rising.since) / 1500
                rising.full.set(t)
                rising.sketch.set(t * 1.05)
                if (site) site.leave = Math.max(0, Math.min(1, t * 1.6 - 0.9))
                if (t >= 1.2) { const e = rising.end; rising.full.done(); rising = null; site = null; e?.() }
            }
            viewer.renderManager.resetShadows()
        }
        if (site) {
            const crowd = made.people()
            for (const m of crowd.live) if (!m.parent) { m.castShadow = m.receiveShadow = true; viewer.scene.addObject(m as any, {addToRoot: true}) }
            crew.push(crowd, [site], now / 1000)
            crowd.flush()
            viewer.renderManager.resetShadows()
        } else if (crewed) { made.people().flush() }
        crewed = !!site
        dusty = crew.step(dt)
        viewer.setDirty()
    })
    let crewed = false

    const pieces: Piece[] = made.groups.flatMap((group, n) => group.items.map((item, i) => ({group, item, id: slug(group.name) + '/' + slug(item.name), code: `${n + 1}${'abcdefghijkl'[i]}`})))
    const where = el<HTMLSelectElement>('where')
    // (his word on the page over the grammar's own)
    const finished = (p: Piece) => notes.of(p.id).finished ?? p.item.final
    const optionText = (p: Piece) => `${p.group.name}: ${p.item.name}${finished(p) ? ' ✓' : ''}${notes.of(p.id).text ? ' ✎' : ''}`
    const options = new Map<string, HTMLOptionElement>()
    for (const g of made.groups) {
        const og = document.createElement('optgroup')
        og.label = g.name
        for (const p of pieces.filter(x => x.group === g)) { const o = new Option(optionText(p), p.id); options.set(p.id, o); og.append(o) }
        where.append(og)
    }
    if (!store.key) status('Open your own link to keep notes for the agents. Without it they stay on this device.')

    let at = Math.max(0, pieces.findIndex(p => p.id === (q.get('piece') ?? 'homestead/hearth'))), look = true, sketch = false, shown: Object3D | null = null, turn = 0, seen = 0
    const centre = new Vector3(), box = new Box3(), size = new Vector3(), cam = viewer.scene.mainCamera
    cam.autoNearFar = false
    cam.fov = 20
    let reach = 5, moved = false

    /** how far back from the target, that way, for all the boxes to be in sight with a little garden round them */
    const distance = (boxes: Box3[], target: Vector3, back: Vector3) => {
        const c = viewer.canvas, aspect = Math.max(0.3, c.clientWidth / Math.max(1, c.clientHeight)), t = Math.tan(10 * Math.PI / 180)
        const right = new Vector3(0, 1, 0).cross(back).normalize(), up = back.clone().cross(right), v = new Vector3()
        let d = 0
        for (const b of boxes) for (let k = 0; k < 8; k++) {
            v.set(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z).sub(target)
            d = Math.max(d, v.dot(back) + Math.max((Math.abs(v.dot(right)) + 0.15) / (t * aspect), (Math.abs(v.dot(up)) + 0.15) / t) * 1.14)
        }
        return d
    }
    // the view before a piece was taken apart, and the way to another view
    interface View {position: Vector3, target: Vector3}
    let home: View | null = null, flight: {from: View, to: View, since: number} | null = null
    const view = (): View => ({position: cam.position.clone(), target: cam.target.clone()})
    const flyTo = (to: View) => { flight = {from: view(), to, since: calm() ? -Infinity : performance.now()}; viewer.setDirty() }
    const flying = () => {
        if (!flight) return
        const t = Math.min(1, (performance.now() - flight.since) / 650), k = t * t * (3 - 2 * t), {from, to} = flight
        const a = from.position.clone().sub(from.target), b = to.position.clone().sub(to.target), d = a.length() + (b.length() - a.length()) * k
        cam.target.lerpVectors(from.target, to.target, k)
        // (round the target, not through it)
        if (t < 1) cam.position.copy(a.normalize().lerp(b.normalize(), k).normalize().multiplyScalar(d).add(cam.target))
        else { cam.position.copy(to.position); flight = null }
        cam.setDirty()
        viewer.setDirty()
    }

    const frame = () => {
        if (box.isEmpty()) return
        const p = 34 * Math.PI / 180, yaw = 0.6, d = distance([box], centre, new Vector3(Math.sin(yaw) * Math.cos(p), Math.sin(p), -Math.cos(yaw) * Math.cos(p)))
        flight = null
        moved = false
        cam.near = Math.max(0.5, d * 0.1)
        cam.far = d + 160
        cam.target.copy(centre)
        cam.position.set(centre.x + Math.sin(yaw) * Math.cos(p) * d, centre.y + Math.sin(p) * d, centre.z - Math.cos(yaw) * Math.cos(p) * d)
        cam.updateProjectionMatrix()
        cam.setDirty()
        const o = cam.controls as any
        if (o) Object.assign(o, {minDistance: d * 0.18, maxDistance: d * 1.6, maxPolarAngle: 1.5, minPolarAngle: 0.2, enablePan: true, screenSpacePanning: true})
    }

    // ── parts: the piece's (or its part's) own, where we are in them, and it all taken apart
    let path = '', apart: Apart | null = null, splits: Split[] = [], pulled = false, pull = {k: 0, to: 0}, groups: {o: Object3D, by: Vector3, s: Split, tag?: HTMLElement}[] = []
    const shift = new Vector3(), trail: PartInfo[] = [], uses: {pieces: Record<string, {shape: string, in: string[]}>, materials: Record<string, {in: string[]}>} = {pieces: {}, materials: {}}
    void fetch(new URL('../../../generators/dist/grammar-parts.json', import.meta.url).href).then(r => r.json()).then(j => Object.assign(uses, j)).catch(() => undefined)
    /** what is on show, for notes and files: the piece, or a part of it */
    const key = () => pieces[at].id + (path ? '#' + path : '')
    const usedIn = (names: string[] | undefined) => {
        const of: Record<string, string> = {lumber: 'Sawpit', quarry: 'Quarry Lodge', smithy: 'Forge', hall: 'Hearthhall', monument: 'Lantern Spire', stable: 'Paddock', barracks: 'Muster Yard', range: 'Fletchery', workshop: 'Siegeworks', tower: 'Watchtower', house: 'Homestead', farm: 'Field', ram: 'Gatebreaker', caster: 'Stonecaster'}
        const list = (names ?? []).filter(n => n.startsWith('rts-')).map(n => n.slice(4)).map(n => of[n] ?? n[0].toUpperCase() + n.slice(1)), mine = pieces[at].group.name.replace(/,.*/, ''), others = list.filter(n => n !== mine)
        return others.length ? `Also in ${others.slice(0, 5).join(', ')}${others.length > 5 ? ` and ${others.length - 5} more` : ''}` : list.length ? 'Only used here' : ''
    }

    const facts = () => {
        const p = pieces[at], e = ledger.of(p.id), done = path ? !!notes.of(key()).finished : finished(p)
        if (path && apart) {
            const i = apart.info, m = path.includes('@') ? path.split('@')[1] : i.material
            el('facts').textContent = path.includes('@') ? ['Material', usedIn(uses.materials[m!]?.in)].filter(Boolean).join(' · ')
                : [i.count > 1 ? `${i.count} alike` : '', i.mesh ? `${materialWords(i.material ?? '')}, ${SHAPES[uses.pieces[i.mesh]?.shape ?? 'bevel']}` : i.inner ? `${i.inner} parts` : '', i.mesh ? usedIn(uses.pieces[i.mesh]?.in) : ''].filter(Boolean).join(' · ')
            el('finished').setAttribute('aria-pressed', String(done))
            el('finished').textContent = done ? 'Finished ✓' : 'Finished?'
            return
        }
        el('facts').textContent = `${p.code} · ${e.passes} ${e.passes === 1 ? 'pass' : 'passes'} · seen ${e.you}× by you, ${e.agents}× by agents`
        el('finished').setAttribute('aria-pressed', String(done))
        el('finished').textContent = done ? 'Finished ✓' : 'Finished?'
        options.get(p.id)!.textContent = optionText(p)
    }

    function drop(o: Object3D | null) {
        if (!o) return
        // (its geometries and materials are shared; a batch's own buffers are not)
        release(o)
    }

    const open = (p: Piece) => p.group.section === 'People' || p.group.section === 'Nature' || p.item.w < 5.5
    let garden: Object3D | null = null
    /** the garden in the scene, the one before it gone */
    async function place(lot: ReturnType<Stages['for']>) {
        const {root} = await lot
        if (root === garden) return
        viewer.scene.addObject(root as any, {addToRoot: true})
        garden?.removeFromParent()
        garden?.traverse(c => { (c as Mesh).geometry?.dispose() })
        garden = root
    }
    const swap = (o: Object3D) => { drop(shown); shown = o; viewer.scene.addObject(o as any, {addToRoot: true}) }
    /** the camera, the light and the blur on what is shown; the camera stays where it is for the same piece */
    let aimed = ''
    const aim = (objects: Object3D[]) => {
        box.makeEmpty()
        for (const o of objects) {
            box.expandByObject(o)
            // (the meshes it lent to the batch on show: ../board/items.ts)
            for (const m of o.userData.lent ?? []) { m.computeBoundingBox(); box.union(new Box3().copy(m.boundingBox).applyMatrix4(m.userData.at)) }
        }
        box.getSize(size)
        box.getCenter(centre)
        reach = Math.max(size.x, size.z, size.y) / 2
        setLook(look, centre, reach)
        if (aimed !== key()) frame()
        aimed = key()
    }

    /** the ink drawing gives way to the scene */
    const ready_ = () => el('ink').classList.add('off')
    // ── the list of parts, and the way back up
    function parts_() {
        const p = pieces[at], row = el('parts'), chips: HTMLElement[] = [], chip = (text: string, go_: () => void, colour?: string, name = '') => {
            const b = document.createElement('button')
            if (colour) { const c = document.createElement('i'); c.style.background = colour; b.append(c) }
            b.append(text)
            b.className = name
            b.onclick = go_
            chips.push(b)
            return b
        }
        const crumbs = el('crumbs')
        crumbs.hidden = !path
        if (path) crumbs.replaceChildren(...[{path: '', name: p.group.name + ' ' + p.item.name}, ...trail].map((t, i, all) => { const b = document.createElement('button'); b.textContent = t.name; b.disabled = i === all.length - 1; b.onclick = () => void enter(t.path === '/' ? '' : t.path); return b }))
        const parts = apart && !path.includes('@') ? apart.info.parts : []
        if (splits.length > 1 && !sketch) chip(pulled ? 'Put together' : 'Take apart', () => takeApart(!pulled), undefined, 'apart').setAttribute('aria-pressed', String(pulled))
        const visit = (i: number) => { at = i; go(0) }
        if (!path) for (const id of p.item.madeOf ?? []) { const i = pieces.findIndex(x => x.id === id); if (i >= 0) chip(pieces[i].group.name === 'Kit house' ? 'House' : pieces[i].item.name, () => visit(i)) }
        for (const t of parts) chip(t.name + (t.count > 1 ? ` ×${t.count}` : ''), () => void enter(t.path), t.material && !t.inner ? lookColour(t.material) ?? colourOf(materialOf(t.material)) : undefined)
        if (path && apart && !parts.length && apart.info.material && !path.includes('@')) chip('Made of ' + materialWords(apart.info.material).toLowerCase(), () => void enter(path + '@' + apart!.info.material), lookColour(apart.info.material) ?? colourOf(materialOf(apart.info.material)))
        rules_()
        row.replaceChildren(...chips)
        row.hidden = !chips.length
        row.scrollLeft = 0
    }
    /** how it is made: the rules that ran for it, in words, each with its own text a tap away */
    function rules_() {
        const box_ = el<HTMLDetailsElement>('rules'), info = apart && !path.includes('@') ? apart.info : null
        // (a rule that only hands on to the next says nothing by itself)
        const all = info?.rules ?? [], rules = all.some(r => !r.passes) ? all.filter(r => !r.passes) : all
        box_.hidden = !rules.length && !info?.note
        if (box_.hidden) return
        const make = (t: string, text: string, ...inner: Node[]) => { const x = document.createElement(t); x.append(text, ...inner); return x }
        const steps = rules.map(r => {
            const d = make('details', '', make('summary', r.choices > 1 ? `Rule, with its ${r.choices} choices` : 'Rule'), make('pre', r.text))
            return make('li', '', make('b', r.name), make('span', r.says.join(' / ')), d)
        })
        box_.replaceChildren(make('summary', rules.length ? `How it is made: ${rules.length} ${rules.length === 1 ? 'rule' : 'rules'}` : 'How it is made'), ...info!.note ? [make('p', info!.note)] : [], ...steps.length ? [make('ol', '', ...steps)] : [])
        // (on a phone the first two, so that the notes stay near)
        if (steps.length > 3 && innerWidth < 600) {
            const more = document.createElement('button')
            more.textContent = `Show all ${steps.length} rules`
            for (const s of steps.slice(2)) s.hidden = true
            more.onclick = () => { for (const s of steps) s.hidden = false; more.remove() }
            box_.append(more)
        }
        // (a part's are read, a whole building's are many)
        box_.open = !!path
    }
    const materialOf = (id: string): Material | undefined => {
        let m: Material | undefined
        apart?.object.traverse(o => { const x = (o as Mesh).material as Material | undefined; if (x?.name === id) m = x })
        return m
    }
    /** a flat part (a wall, a window) turned to show its outside, the side away from the middle of the piece */
    const facing = (o: Object3D) => {
        const b = new Box3().setFromObject(o), s = b.getSize(new Vector3()), c = b.getCenter(new Vector3()), alongX = s.x < s.z
        if (Math.min(s.x, s.z) > Math.max(s.x, s.z) * 0.45 || Math.abs(alongX ? c.x : c.z) < 0.3) return
        const a = alongX ? Math.atan2(Math.sign(c.x), 0) : Math.atan2(0, Math.sign(c.z))
        o.applyMatrix4(new Matrix4().makeRotationY(Math.PI - a))
        o.updateMatrixWorld(true)
    }
    /** an object at the middle of the garden; a small one on a stone table, out of the grass */
    const table = (o: Object3D): Object3D => {
        const root = new Object3D(), b = new Box3().setFromObject(o), s = b.getSize(new Vector3()), c = b.getCenter(new Vector3()), small = Math.max(s.x, s.z, s.y) < 3.2, h = small ? 0.5 : 0
        shift.set(-c.x, h - b.min.y, -c.z)
        o.applyMatrix4(new Matrix4().makeTranslation(shift.x, shift.y, shift.z))
        root.add(o)
        if (small) {
            const t = new Mesh(new BoxGeometry(s.x + 0.5, h, s.z + 0.5).translate(0, h / 2 - 0.01, 0), slab)
            t.name = 'Table'
            root.add(t)
        }
        return root
    }
    const slab = stages.stone()
    /** a part of the piece on its own (`` the piece itself again) */
    async function enter(to: string, push = true) {
        if (push) history.pushState(null, '')
        path = to
        address()
        if (!to) { trail.length = 0; aimed = ''; await show(true); return }
        const p = pieces[at], me = ++turn, [at_, material] = to.split('@')
        busy('Fetching it…')
        try {
            let a = await p.item.apart(at_)
            if (a.info.path !== at_) {
                const s = pick(a, at_)
                if (!s) throw new Error('no part ' + at_)
                a = {object: s.object, info: {...s.info, parts: []}}
            }
            if (me !== turn) return
            apart = a
            trail.length = 0
            // (the names on the way down)
            const steps = at_.split('/').slice(1)
            for (let i = 1; i < steps.length; i++) { const up = '/' + steps.slice(0, i).join('/'); trail.push({path: up, name: (await p.item.apart(up)).info.name, count: 1, inner: 1}) }
            trail.push(a.info)
            facing(a.object)
            if (material) trail.push({path: to, name: materialWords(material), count: 1, inner: 0})
            if (me !== turn) return
            splits = material ? [] : split(a)
            const o = material ? swatch(materialOf(material)!) : a.object, b = new Box3().setFromObject(o).getSize(new Vector3())
            const lot = stages.for(Math.max(b.x, 1), Math.max(b.z, 1), Math.max(b.x, b.z) < 4.5)
            await lot
            if (me !== turn) return
            await place(lot)
            for (const c of made.crowds as any[]) c.flush?.()
            still()
            const on = table(o)
            swap(batched([on], dress))
            if (!calm() && aimed !== key()) { const r = new Rise(shown!); r.set(0); pops.push({r, from: performance.now()}) }
            aim([on])
            el<HTMLTextAreaElement>('text').value = notes.of(key()).text ?? ''
            facts()
            files()
            parts_()
            ready_()
            el('busy').classList.add('off')
        } catch (e) {
            console.error(e)
            if (me === turn) busy('This part did not load.')
        }
        ;(window as any).__review.shown = key()
    }
    const pick = (a: Apart, at_: string) => split(a).find(x => x.info.path === at_)
    const pops: {r: Rise, from: number}[] = []
    const address = () => { const s = new URLSearchParams({...Object.fromEntries(q), piece: pieces[at].id}); if (path) s.set('part', path); else s.delete('part'); history.replaceState({at, path}, '', '?' + s + store.tail) }
    addEventListener('popstate', e => { if (e.state && e.state.at !== undefined) { const same = at === e.state.at; at = e.state.at; if (same && e.state.path) void enter(e.state.path, false); else { path = ''; aimed = ''; void (e.state.path ? enter(e.state.path, false) : show(same)) } } })

    /** nothing pulled apart */
    const still = () => { pulled = false; pull = {k: 0, to: 0}; for (const g of groups) g.tag?.remove(); groups = []; home = null }
    const backOff = () => {
        const boxes = groups.map(g => g.s.box.clone().translate(g.by).translate(g.o.parent!.position)), to = home!.target.clone(), back = home!.position.clone().sub(to), was = back.length()
        const d = Math.max(was, distance(boxes, to, back.normalize())), all = boxes.reduce((a, b) => a.union(b), new Box3())
        setLook(look, centre, Math.max(reach, centre.distanceTo(all.min), centre.distanceTo(all.max)) * 0.8)
        cam.far = Math.max(cam.far, d + 160)
        cam.updateProjectionMatrix()
        const o = cam.controls as any
        if (o) o.maxDistance = Math.max(o.maxDistance, d * 1.6)
        flyTo({target: to, position: back.multiplyScalar(d).add(to)})
    }
    /** every part moved up and out, with its name; and back */
    function takeApart(on: boolean) {
        pulled = on
        if (on && !groups.length) {
            const all = new Box3()
            for (const s of splits) all.union(s.box)
            const mid = all.getCenter(new Vector3()), span = all.getSize(new Vector3()).length(), tall = all.max.y - all.min.y, root = new Object3D()
            root.position.copy(path ? shift : new Vector3())
            let same = 0
            groups = splits.map(s => {
                const o = batched([s.object], dress), out = s.centre.clone().sub(mid), flat = s.box.max.y - all.min.y < span * 0.03
                // up, more than out: what stands on the ground beside it (a fence, the yard) stays where it is
                const low = !path && s.box.min.y - all.min.y < 0.25 && s.centre.y - all.min.y < tall * 0.3
                const by = new Vector3(low ? 0 : out.x * (path ? 0.5 : 0.2), flat || low ? 0 : (s.centre.y - all.min.y) * 1.05, low ? 0 : out.z * 0.2)
                // (things one behind the other, as a frame and its glass: to the front, one after another)
                if (out.length() < span * 0.1 && !flat) by.z -= span * 0.22 * same++
                root.add(o)
                const g: typeof groups[number] = {o, by, s}
                if (!s.alike) { const t = document.createElement('button'); t.textContent = s.info.name + (s.info.count > 1 ? ` ×${s.info.count}` : ''); t.onclick = () => void enter(s.info.path); el('labels').append(t); g.tag = t }
                return g
            })
            swap(root)
            home = view()
            moved = false
        }
        // the camera keeps looking where it did, only further off when they would not fit; and goes back to where it was
        if (on) backOff()
        else if (home) flyTo(home)
        pull.to = on ? 1 : 0
        if (calm()) pull.k = pull.to
        parts_()
    }
    viewer.addEventListener('preFrame', () => {
        const now = performance.now()
        for (const x of [...pops]) { const t = (now - x.from) / 520; x.r.set(t); if (t >= 1.13) { x.r.done(); pops.splice(pops.indexOf(x), 1) } viewer.renderManager.resetShadows(); viewer.setDirty() }
        flying()
        if (!groups.length) return
        if (Math.abs(pull.to - pull.k) > 0.001) {
            pull.k += (pull.to - pull.k) * 0.13
            viewer.renderManager.resetShadows()
            viewer.setDirty()
        } else if (!pull.to) { still(); void (path ? enter(path, false) : show(true)); return }
        for (const g of groups) { g.o.position.copy(g.by).multiplyScalar(pull.k); g.o.updateMatrixWorld(true) }
    })
    viewer.addEventListener('postFrame', () => {
        const v = new Vector3(), c = viewer.canvas, tags = groups.filter(g => g.tag).map(g => {
            v.copy(g.s.centre).setY(g.s.box.max.y).add(g.o.position).add(g.o.parent!.position).project(cam as any)
            return {tag: g.tag!, x: (v.x + 1) / 2 * c.clientWidth, y: (1 - v.y) / 2 * c.clientHeight, w: g.tag!.offsetWidth / 2 + 3, h: g.tag!.offsetHeight + 3}
        }).sort((a, b) => b.y - a.y)
        // (from the lowest up, each clear of those under it)
        for (const [i, a] of tags.entries()) {
            a.x = Math.min(c.clientWidth - a.w, Math.max(a.w, a.x))
            const was = a.y = Math.max(a.h * 1.15, a.y)
            for (let k = 0, again = true; again && k < tags.length; k++) {
                again = false
                for (const b of tags.slice(0, i)) if (Math.abs(a.x - b.x) < a.w + b.w && Math.abs(a.y - b.y) < a.h) { a.y = b.y - a.h; again = true }
            }
            // (pushed far from its part it says nothing: its name is in the row below too)
            const lost = was - a.y > a.h * 2.5 || a.y < a.h * 1.1
            if (lost) a.y = 1e5
            a.tag.style.visibility = lost ? 'hidden' : ''
            a.tag.style.opacity = String(Math.max(0, pull.k * 1.6 - 0.6))
            a.tag.style.transform = `translate(${a.x.toFixed(1)}px, ${Math.max(a.h * 1.15, a.y).toFixed(1)}px) translate(-50%, -110%)`
        }
    })
    // a tap on the model goes into the part that is there; a mouse over it says its name
    const ray = new Raycaster(), under = (x: number, y: number): Split | null => {
        if (!splits.length || sketch) return null
        const r = viewer.canvas.getBoundingClientRect()
        ray.setFromCamera(new Vector2((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2), cam as any)
        const from = ray.ray.origin.clone()
        let best: Split | null = null, near = Infinity
        for (const [i, s] of splits.entries()) {
            ray.ray.origin.copy(from).sub(path || groups.length ? groups[i]?.o.parent?.position ?? shift : new Vector3()).sub(groups[i]?.o.position ?? new Vector3())
            const h = ray.intersectObject(s.object, true)[0]
            if (h && h.distance < near) { near = h.distance; best = s }
        }
        return best
    }
    let press = {x: 0, y: 0, t: 0}, hover = 0
    // (a view of theirs is left alone: by a flight under way, by the page changing size)
    const theirs = () => { moved = true; flight = null }
    viewer.canvas.addEventListener('wheel', theirs, {passive: true})
    viewer.canvas.addEventListener('pointermove', e => { if (e.buttons && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) theirs() })
    viewer.canvas.addEventListener('pointerdown', e => { press = {x: e.clientX, y: e.clientY, t: performance.now()}; el('tip').hidden = true })
    viewer.canvas.addEventListener('pointerup', e => {
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8 || performance.now() - press.t > 450 || e.button) return
        const s = under(e.clientX, e.clientY)
        if (s) void enter(s.info.path)
        else if (path && apart?.info.material && !path.includes('@') && !apart.info.parts.length) void enter(path + '@' + apart.info.material)
    })
    viewer.canvas.addEventListener('pointermove', e => {
        if (e.pointerType !== 'mouse' || e.buttons || performance.now() - hover < 60) return
        hover = performance.now()
        const s = under(e.clientX, e.clientY), tip = el('tip')
        tip.hidden = !s
        viewer.canvas.style.cursor = s ? 'pointer' : ''
        if (s) { tip.textContent = s.info.name; tip.style.transform = `translate(${e.offsetX + 14}px, ${e.offsetY + 14}px)` }
    })

    async function show(again = false) {
        const p = pieces[at], me = ++turn, n = notes.of(p.id)
        path = ''
        trail.length = 0
        if (!again) { apart = null; splits = [] }
        still()
        parts_()
        where.value = p.id
        el<HTMLTextAreaElement>('text').value = n.text ?? ''
        facts()
        files()
        // (what was going up for the piece before stops)
        rising = null
        site = null
        work.restart()
        address()
        try {
            // while its materials come: the garden, and the building as a sketch in it
            const ready = p.item.load(), lot = stages.for(p.item.w, p.item.d, open(p))
            ready.catch(() => undefined)
            if (p.item.quick && await Promise.race([ready.then(() => false, () => false), new Promise(r => setTimeout(() => r(true), 350))])) {
                const [o] = await Promise.all([p.item.quick(), lot])
                if (me !== turn) return
                await place(lot)
                if (!p.item.full.length) {
                    const drawn = batched([o], () => undefined)
                    swap(drawn)
                    aim([o])
                    if (!crew.dust.parent) viewer.scene.addObject(crew.dust as any, {addToRoot: true})
                    if (!calm()) {
                        rising = {sketch: new Rise(drawn), since: 0, k: 0}
                        rising.sketch.set(0)
                        site = {x: 0, z: 0, w: p.item.w, d: p.item.d, hands: p.item.w > 9 ? 5 : 3, leave: 0, key: p.id}
                    }
                    busy(work.text + '…', work.progress)
                    ready_()
                    ;(window as any).__review.first ??= performance.now()
                }
            }
            await ready
            await lot
            if (me !== turn) return
            await place(lot)
            facts()
            const next = batched(sketch ? p.item.sketch : p.item.full, m => { if (m.name !== 'Sketch') dress(m) }), show_ = rising as typeof rising
            if (show_ && !sketch) {
                // out of the sketch, from the ground up
                const old = shown
                shown = next
                show_.sketch.done()
                Object.assign(show_, {sketch: new Rise(old!, true), full: new Rise(next), since: performance.now(), end: () => { drop(old) }})
                show_.full!.set(0)
                viewer.scene.addObject(next as any, {addToRoot: true})
                crew.ring({x: 0, z: 0, w: p.item.w, d: p.item.d, hands: 0})
                busy('Ready!', 1)
            } else {
                rising = null
                site = null
                crewed = false
                // people and horses are drawn by their crowd: this one only (or none)
                if (p.item.place && !sketch) p.item.place(new Matrix4())
                for (const c of made.crowds as any[]) {
                    if (c.isMesh && !c.parent) { c.castShadow = c.receiveShadow = true; viewer.scene.addObject(c, {addToRoot: true}) }
                    c.flush?.()
                }
                swap(next)
            }
            ready_()
            aim(sketch || !p.item.full.length ? p.item.sketch : p.item.full)
            setTimeout(() => { if (me === turn) el('busy').classList.add('off') }, show_ ? 900 : 0)
            seen = window.setTimeout(() => { if (me === turn && ledger.look(p.id)) facts() }, 2000)
            // what it is made of
            void p.item.apart('/').then(a => { if (me !== turn) return; apart = a; splits = split(a); parts_() }).catch(e => { console.warn('parts:', p.id, e) })
            // the next one ready before it is asked for
            setTimeout(() => { if (me === turn) pieces[(at + 1) % pieces.length].item.load().catch(() => undefined) }, 600)
        } catch (e) {
            console.error(e)
            rising = null
            site = null
            ready_()
            if (me === turn) busy('This piece did not load. Try the next one.')
        }
        ;(window as any).__review.shown = p.id
    }
    const go = (d: number) => {
        clearTimeout(seen)
        // (in a part: the parts beside it)
        if (path && d) { void beside(d); return }
        history.pushState(null, '')
        at = (at + d + pieces.length) % pieces.length
        void show()
    }
    async function beside(d: number) {
        const up = path.split('@')[0].split('/').slice(0, -1).join('/') || '/', all = (await pieces[at].item.apart(up)).info.parts, i = all.findIndex(x => x.path === path.split('@')[0])
        void enter(all[(i + d + all.length) % all.length].path)
    }

    // ── files: a thumbnail each, tapped to save it, its corner to take it off
    const thumbs = new Map<string, string>()
    function files() {
        const id = key(), files_ = el('files')
        files_.replaceChildren(...(notes.of(id).files ?? []).map(a => {
            const d = document.createElement('div'), b = document.createElement('button'), x = document.createElement('button'), s = document.createElement('span')
            b.className = 'thumb'
            b.setAttribute('aria-label', 'Save ' + a.name)
            b.textContent = a.type.startsWith('image/') ? '' : a.name.split('.').pop()!.toUpperCase()
            if (thumbs.has(a.id)) b.style.backgroundImage = `url(${thumbs.get(a.id)})`
            else if (a.type.startsWith('image/')) void notes.open(a).then(f => { thumbs.set(a.id, URL.createObjectURL(f)); b.style.backgroundImage = `url(${thumbs.get(a.id)})` }).catch(() => { b.textContent = 'Image' })
            b.onclick = () => run(b, async() => save(await notes.open(a)))
            x.className = 'x'
            x.textContent = '×'
            x.setAttribute('aria-label', 'Remove ' + a.name)
            x.onclick = () => { if (confirm(`Remove ${a.name}?`)) void run(x, async() => { await notes.remove(id, a as Attached); files() }) }
            s.textContent = a.name
            d.append(b, x, s)
            return d
        }))
    }
    const run = async(b: HTMLButtonElement, f: () => Promise<unknown>) => {
        b.disabled = true
        try { await f() } catch (e) { if ((e as Error).name !== 'AbortError') status((e as Error).message) } finally { b.disabled = false }
    }
    /** saves a file: the share sheet on a phone or tablet (Save to Files, Photos…), a download elsewhere */
    async function save(f: File) {
        if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({files: [f]})) {
            try { return await navigator.share({files: [f]}) } catch (e) { if ((e as Error).name === 'AbortError') return }
        }
        const a = document.createElement('a')
        a.href = URL.createObjectURL(f)
        a.download = f.name
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    }

    el('prev').onclick = () => go(-1)
    el('next').onclick = () => go(1)
    where.onchange = () => { at = pieces.findIndex(p => p.id === where.value); go(0) }
    el('look').onclick = () => { look = !look; el('look').setAttribute('aria-pressed', String(look)); el('look').textContent = look ? 'New look' : 'Old look'; setLook(look, centre, reach) }
    el('sketch').onclick = () => { sketch = !sketch; aimed = ''; el('sketch').setAttribute('aria-pressed', String(sketch)); void show() }
    el('finished').onclick = () => { const p = pieces[at]; notes.set(key(), {finished: path ? !notes.of(key()).finished : !finished(p)}); facts() }
    const text = el<HTMLTextAreaElement>('text')
    text.oninput = () => notes.set(key(), {text: text.value})
    text.onblur = () => { facts(); void notes.flush() }
    el('upload').onclick = () => { if (notes.shared) el('file').click(); else status('Open your own link to add files.') }
    el<HTMLInputElement>('file').onchange = e => {
        const input = e.target as HTMLInputElement, list = [...input.files ?? []], id = key()
        input.value = ''
        void run(el('upload'), async() => { for (const f of list) { await notes.attach(id, f); if (key() === id) files() } })
    }
    const menu = el('menu')
    el('download').onclick = e => { e.stopPropagation(); el('model').disabled = !(path ? apart : pieces[at].item.full.length) || sketch || path.includes('@'); menu.hidden = !menu.hidden }
    document.addEventListener('click', () => { menu.hidden = true })
    const name = () => 'gablecrown-' + key().replace(/[^a-z0-9]+/gi, '-')
    el('picture').onclick = () => run(el('download'), async() => {
        const url = await viewer.getScreenshotDataUrl({mimeType: 'image/png'})
        await save(new File([await (await fetch(url!)).blob()], name() + '.png', {type: 'image/png'}))
    })
    el('model').onclick = () => run(el('download'), async() => {
        status('Making the model…')
        const blob = await viewer.export(plainModel(path && apart ? [apart.object] : pieces[at].item.full) as any, {exportExt: 'glb', maxTextureSize: 1024} as any)
        if (!blob) throw new Error('The model could not be made.')
        status(`Model: ${(blob.size / 1e6).toFixed(1)} MB`)
        await save(new File([blob], name() + '.glb', {type: 'model/gltf-binary'}))
    })
    addEventListener('keydown', e => { if ((e.target as HTMLElement).matches('textarea, select')) return; if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1) })
    new ResizeObserver(() => { if (!shown || moved) return; if (!groups.length) frame(); else if (pulled) backOff() }).observe(el('stage'))

    ;(window as any).__review = {viewer, pieces: pieces.map(p => p.id), apart: (id: string, at_ = '/') => pieces.find(p => p.id === id)!.item.apart(at_), split, go, notes, shown: '', get progress() { return viewer.renderManager.frameCount }}
    const first = q.get('part')
    await show()
    if (first) await enter(first, false)
}

_testStart()
init().catch(e => {
    console.error(e)
    document.getElementById('busy')!.textContent = 'Could not start: ' + (e?.message ?? e)
}).finally(_testFinish)
