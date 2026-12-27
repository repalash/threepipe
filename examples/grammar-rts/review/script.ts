import {_testFinish, _testStart, Box3, Matrix4, type Mesh, type Object3D, Vector3} from 'threepipe'
import {batched, type Group, type Item, makeItems} from '../board/items.js'
import {dress} from '../board/dress.js'
import {Ledger, slug} from '../board/ledger.js'
import {calm, Crew, Rise, type Site, Work} from '../board/show.js'
import {Store} from '../board/store.js'
import {makeViewer} from './look.js'
import {plainModel} from './model.js'
import {type Attached, Notes} from './notes.js'
import {Stages} from './stage.js'

// Gablecrown's pieces one at a time, for a phone or a tablet: previous and next, the piece in the look's garden or as it
// was, as made or as a sketch, notes, files up and down, and the word that it is finished (Palash's: board/store.ts).
// ?piece=<kind>/<piece>, #me=<key>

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
    let reach = 5

    const frame = () => {
        const c = viewer.canvas, aspect = Math.max(0.3, c.clientWidth / Math.max(1, c.clientHeight)), t = Math.tan(10 * Math.PI / 180), p = 34 * Math.PI / 180, yaw = 0.6
        // all of it in sight, across and up and down, with a little garden round it
        const across = (size.x * Math.cos(yaw) + size.z * Math.sin(yaw)) / 2 + 0.7, up = (size.y * Math.cos(p) + (size.x * Math.sin(yaw) + size.z * Math.cos(yaw)) * Math.sin(p)) / 2 + 0.5
        const d = Math.max(across / (t * aspect), up / t) * 1.1 + size.z / 2
        cam.near = Math.max(0.5, d * 0.1)
        cam.far = d + 160
        cam.target.copy(centre)
        cam.position.set(centre.x + Math.sin(yaw) * Math.cos(p) * d, centre.y + Math.sin(p) * d, centre.z - Math.cos(yaw) * Math.cos(p) * d)
        cam.updateProjectionMatrix()
        cam.setDirty()
        const o = cam.controls as any
        if (o) Object.assign(o, {minDistance: d * 0.18, maxDistance: d * 1.6, maxPolarAngle: 1.5, minPolarAngle: 0.2, enablePan: true, screenSpacePanning: true})
    }

    const facts = () => {
        const p = pieces[at], e = ledger.of(p.id), done = finished(p)
        el('facts').textContent = `${p.code} · ${e.passes} ${e.passes === 1 ? 'pass' : 'passes'} · seen ${e.you}× by you, ${e.agents}× by agents`
        el('finished').setAttribute('aria-pressed', String(done))
        el('finished').textContent = done ? 'Finished ✓' : 'Finished?'
        options.get(p.id)!.textContent = optionText(p)
    }

    function drop(o: Object3D | null) {
        if (!o) return
        o.removeFromParent()
        // (its geometries and materials are shared; a batch's own buffers are not)
        o.traverse(c => { if ((c as any).isBatchedMesh && !(c as any).userData.at) (c as Mesh).geometry.dispose() })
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
        for (const o of objects) box.expandByObject(o)
        box.getSize(size)
        box.getCenter(centre)
        reach = Math.max(size.x, size.z, size.y) / 2
        setLook(look, centre, reach)
        if (aimed !== pieces[at].id) frame()
        aimed = pieces[at].id
    }

    /** the ink drawing gives way to the scene */
    const ready_ = () => el('ink').classList.add('off')
    async function show() {
        const p = pieces[at], me = ++turn, n = notes.of(p.id)
        where.value = p.id
        el<HTMLTextAreaElement>('text').value = n.text ?? ''
        facts()
        files()
        // (what was going up for the piece before stops)
        rising = null
        site = null
        work.restart()
        history.replaceState(null, '', '?' + new URLSearchParams({...Object.fromEntries(q), piece: p.id}) + store.tail)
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
    const go = (d: number) => { clearTimeout(seen); at = (at + d + pieces.length) % pieces.length; void show() }

    // ── files: a thumbnail each, tapped to save it, its corner to take it off
    const thumbs = new Map<string, string>()
    function files() {
        const p = pieces[at], list = el('files')
        list.replaceChildren(...(notes.of(p.id).files ?? []).map(a => {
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
            x.onclick = () => { if (confirm(`Remove ${a.name}?`)) void run(x, async() => { await notes.remove(p.id, a as Attached); files() }) }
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
    el('sketch').onclick = () => { sketch = !sketch; el('sketch').setAttribute('aria-pressed', String(sketch)); void show() }
    el('finished').onclick = () => { const p = pieces[at]; notes.set(p.id, {finished: !finished(p)}); facts() }
    const text = el<HTMLTextAreaElement>('text')
    text.oninput = () => notes.set(pieces[at].id, {text: text.value})
    text.onblur = () => { facts(); void notes.flush() }
    el('upload').onclick = () => { if (notes.shared) el('file').click(); else status('Open your own link to add files.') }
    el<HTMLInputElement>('file').onchange = e => {
        const input = e.target as HTMLInputElement, list = [...input.files ?? []], p = pieces[at]
        input.value = ''
        void run(el('upload'), async() => { for (const f of list) { await notes.attach(p.id, f); if (pieces[at] === p) files() } })
    }
    const menu = el('menu')
    el('download').onclick = e => { e.stopPropagation(); el('model').disabled = !pieces[at].item.full.length || sketch; menu.hidden = !menu.hidden }
    document.addEventListener('click', () => { menu.hidden = true })
    const name = () => 'gablecrown-' + pieces[at].id.replace('/', '-')
    el('picture').onclick = () => run(el('download'), async() => {
        const url = await viewer.getScreenshotDataUrl({mimeType: 'image/png'})
        await save(new File([await (await fetch(url!)).blob()], name() + '.png', {type: 'image/png'}))
    })
    el('model').onclick = () => run(el('download'), async() => {
        status('Making the model…')
        const blob = await viewer.export(plainModel(pieces[at].item.full) as any, {exportExt: 'glb', maxTextureSize: 1024} as any)
        if (!blob) throw new Error('The model could not be made.')
        status(`Model: ${(blob.size / 1e6).toFixed(1)} MB`)
        await save(new File([blob], name() + '.glb', {type: 'model/gltf-binary'}))
    })
    addEventListener('keydown', e => { if ((e.target as HTMLElement).matches('textarea, select')) return; if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1) })
    new ResizeObserver(() => { if (shown) frame() }).observe(el('stage'))

    ;(window as any).__review = {viewer, pieces: pieces.map(p => p.id), go, notes, shown: '', get progress() { return viewer.renderManager.frameCount }}
    await show()
}

_testStart()
init().catch(e => {
    console.error(e)
    document.getElementById('busy')!.textContent = 'Could not start: ' + (e?.message ?? e)
}).finally(_testFinish)
