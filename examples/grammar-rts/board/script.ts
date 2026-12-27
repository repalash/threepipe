import {
    _testFinish, _testStart, ACESFilmicToneMapping, Box3, Color, DirectionalLight2, GBufferPlugin, GLTFMeshOptDecodePlugin, HemisphereLight2, type IMaterial, Matrix4, Mesh, Object3D, PCFSoftShadowMap, PhysicalMaterial,
    PlaneGeometry, ProgressivePlugin, RuntimeGeneratorPlugin, SSAAPlugin, SSAOPlugin, ThreeViewer, TonemapPlugin, Vector3,
} from 'threepipe'
import {BloomPlugin} from '@threepipe/webgi-plugins'
import {curve} from '../looklab/picture.js'
import {dressMaterial, KIND, STRENGTH, SUN} from '../looklab/style.js'
import {dress} from './dress.js'
import {Ledger, slug} from './ledger.js'
import {MapControls} from './map-controls.js'
import {Store} from './store.js'
import {batched, CULTURES, type Group, type Item, makeItems} from './items.js'

// Everything Gablecrown draws, laid out on one plane in the game's look (looklab): each kind of building at every age,
// people, engines, animals, trees, plants, rocks and the building kit, numbered. "As made" shows them all; "Finished or
// sketch" draws what is not finished in paper and ink. ?show=full|auto|sketch, ?folk=0|1|2, ?at=<section>, ?clean=1

const SHOWS = {full: 'As made', auto: 'Finished or sketch', sketch: 'All sketches'} as const
type Show = keyof typeof SHOWS

async function init() {
    const q = new URLSearchParams(location.search), info = document.getElementById('info')!, el = (id: string) => document.getElementById(id)!
    const phone = Math.min(innerWidth, innerHeight) < 640, culture = Number(q.get('folk') ?? 0)
    if (q.get('clean') === '1') document.body.classList.add('clean')
    const viewer = new ThreeViewer({
        canvas: el('mcanvas') as HTMLCanvasElement, msaa: true, renderScale: Math.min(phone ? 1.5 : 2, Number(q.get('scale')) || devicePixelRatio),
        plugins: [GLTFMeshOptDecodePlugin, GBufferPlugin, SSAOPlugin, ProgressivePlugin, SSAAPlugin, BloomPlugin],
    })
    viewer.renderManager.stableNoise = true
    // a phone: images over 1024 px scaled down on upload (a board of 2k maps ran phones out of memory: script.ts)
    const texCap = Number(q.get('textures')) || (matchMedia('(pointer: coarse)').matches ? 1024 : 0), caps = viewer.renderManager.webglRenderer.capabilities
    if (texCap) caps.maxTextureSize = Math.min(texCap, caps.maxTextureSize)
    viewer.renderManager.renderer.shadowMap.type = PCFSoftShadowMap
    viewer.scene.setBackgroundColor('#bfdcf6')
    const generators = viewer.addPluginSync(RuntimeGeneratorPlugin)
    generators.trustedUrls.push(new URL('../../../generators/dist/', import.meta.url).href)
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr').catch(e => console.warn('environment', e))

    // the look, all of it (looklab/script.ts), but the blur: here every piece is to be seen
    for (const s of Object.values(STRENGTH)) s.value = 1
    const sun = new DirectionalLight2('#fff3e2', 5), sky = new HemisphereLight2('#b4c0ff', '#a89cd8', 1.35)
    SUN.value = (sun.color.r * 0.2126 + sun.color.g * 0.7152 + sun.color.b * 0.0722) * sun.intensity
    viewer.scene.environmentIntensity = 0.12
    const tonemap = viewer.getPlugin(TonemapPlugin)!, ssao = viewer.getPlugin(SSAOPlugin)!, bloom = viewer.getPlugin(BloomPlugin)!
    Object.assign(tonemap, {toneMapping: ACESFilmicToneMapping, exposure: 1.08, saturation: 0.95, contrast: 1.04})
    curve(viewer).value = 1
    Object.assign(bloom.pass, {intensity: 0.18, threshold: 0.95})
    Object.assign(ssao.pass!, {intensity: 0.3, occlusionWorldRadius: 1.1, falloff: 1.3, numSamples: 11})
    viewer.getPlugin(ProgressivePlugin)!.maxFrameCount = Number(q.get('frames')) || (phone ? 12 : 24)
    sun.castShadow = true
    sun.shadowMapSize.setScalar(phone ? 2048 : 4096)
    sun.shadowNear = 1
    sun.shadowFar = 420
    sun.shadow.bias = -0.0003
    sun.shadow.normalBias = 0.04
    viewer.scene.addObject(sun, {addToRoot: true})
    viewer.scene.addObject(sky, {addToRoot: true})

    const store = new Store(), ledger = await new Ledger(store).load()
    const made = await makeItems(viewer, culture, s => { info.textContent = s })

    // what Palash marked on the review page counts over the grammars' own word
    const marked: Record<string, {finished?: boolean}> = JSON.parse(await store.get('board-notes').catch(() => null) ?? '{}')
    for (const g of made.groups) for (const i of g.items) i.final = marked[slug(g.name) + '/' + slug(i.name)]?.finished ?? i.final

    // ── laid out: a section a band, its groups in rows of up to about 95 m, from the front (-z) back; +x is left
    interface Placed {item: Item, group: Group, id: string, code: string, x: number, z: number, h: number, tag: HTMLElement}
    const placed: Placed[] = [], heads: {x: number, y: number, z: number, tag: HTMLElement}[] = [], names: typeof heads = [], sections = new Map<string, Box3>()
    // (the low before the tall: nothing hides what is behind it)
    const order = ['People', 'Nature', 'Homes', 'Work', 'Army', 'Town', 'Kit', 'Defence'], tags = el('tags')
    const tag = (cls: string, text: string) => { const t = document.createElement('div'); t.className = cls; t.textContent = text; tags.append(t); return t }
    const WIDE = 122, box = new Box3(), v = new Vector3()
    let z = 0, number = 0
    for (const section of order) {
        const bounds = new Box3()
        // people are small: their rows short, to be seen close
        const MAX = section === 'People' ? 44 : WIDE
        let x = 0, deep = 0
        for (const g of made.groups.filter(a => a.section === section)) {
            const gap = Math.max(1, Math.min(4, g.items[0].w * 0.3)), wide = g.items.reduce((s, i) => s + i.w + gap, 0)
            if (x > 0 && x + wide > MAX) { x = 0; z += deep + 5; deep = 0 }
            number++
            const head = {x: MAX / 2 - x - g.items[0].w / 2, y: 0, z: z + g.items[0].d / 2, tag: tag('group', `${number} ${g.name}`)}
            heads.push(head)
            for (const [i, item] of g.items.entries()) {
                const px = MAX / 2 - x - item.w / 2, pz = z + item.d / 2, at = new Matrix4().makeTranslation(px, 0, pz)
                for (const o of new Set([...item.full, ...item.sketch])) o.applyMatrix4(at)
                let h = item.h
                if (!h) { h = box.setFromObject(item.full[0]).max.y }
                if (!i) head.y = h + 0.7
                item.place?.(at)
                placed.push({item, group: g, id: slug(g.name) + '/' + slug(item.name), code: `${number}${'abcdefghijkl'[i]}`, x: px, z: pz, h, tag: tag('item', '')})
                bounds.expandByPoint(v.set(px - item.w / 2, 0, z)).expandByPoint(v.set(px + item.w / 2, h, z + item.d))
                x += item.w + gap
                deep = Math.max(deep, item.d)
            }
            x += 5
        }
        sections.set(section, bounds)
        names.push({x: bounds.max.x + 4, y: 0, z: (bounds.min.z + bounds.max.z) / 2, tag: tag('group', section)})
        z += deep + 9
    }
    for (const c of made.crowds) (c as any).flush?.()

    // ── three layers: the finished, the unfinished as made, the unfinished as sketches
    info.textContent = 'Putting them together…'
    const done = placed.filter(p => p.item.final), open = placed.filter(p => !p.item.final), none = () => {}
    const layers = {
        final: batched(done.flatMap(p => p.item.full), dress), open: batched(open.flatMap(p => p.item.full), m => { if (m.name !== 'Sketch') dress(m) }),
        sketch: batched(open.flatMap(p => p.item.sketch), none), finalSketch: new Object3D(), people: new Object3D(),
    }
    for (const c of made.crowds) if ((c as any).isMesh) { c.castShadow = c.receiveShadow = true; layers.people.add(c) }
    for (const l of Object.values(layers)) viewer.scene.addObject(l as any, {addToRoot: true})

    const ground = new Mesh(new PlaneGeometry(WIDE + 260, z + 260, 1, 1).rotateX(-Math.PI / 2).translate(0, -0.06, z / 2), new PhysicalMaterial({color: new Color('#8fa968'), roughness: 1}))
    ground.material.name = 'Lawn'
    dressMaterial(ground.material as unknown as IMaterial, {kind: KIND.painted, clean: '#83bd66'})
    ground.receiveShadow = true
    viewer.scene.addObject(ground, {addToRoot: true})

    // ── the view: a section fitted, from the front and above; the sun's shadow covers what is in view
    const cam = viewer.scene.mainCamera, target = new Vector3()
    cam.autoNearFar = false
    cam.near = 1
    cam.far = 900
    cam.fov = 26
    cam.updateProjectionMatrix()
    const map = new MapControls(viewer, cam, el('mcanvas') as HTMLCanvasElement, {x0: -WIDE / 2 - 10, x1: WIDE / 2 + 10, z0: -12, z1: z + 6})
    let first = true
    const fit = (b: Box3, pitch = 38 * Math.PI / 180) => {
        const s = b.getSize(new Vector3()), aspect = innerWidth / innerHeight, t = Math.tan(26 * Math.PI / 360)
        b.getCenter(target).setY(1)
        // a tall screen shows a section's left part close, not all of it far away
        // (the buttons cover the bottom: the section stands above them)
        const across = aspect < 1 ? Math.min(s.x, 26) : s.x
        if (across < s.x) target.x = b.max.x - across / 2
        const dist = Math.max(across / (2 * t * aspect) * 1.08, (s.z * 0.75 + s.y) / (2 * t) * 1.15, 18), yaw = 0.18
        target.z -= dist * (pitch > 0.8 ? -0.03 : 0.06)
        map.flyTo({x: target.x, z: target.z, dist, yaw, pitch}, first)
        first = false
    }
    let shadowKey = '', named = true
    const light = () => {
        const d = cam.position.distanceTo(cam.target), size = Math.min(230, Math.max(24, d * 1.15)), step = size / 12
        const x = Math.round(cam.target.x / step) * step, zz = Math.round(cam.target.z / step) * step, key = [x, zz, Math.round(Math.log2(size) * 3)].join()
        if (key === shadowKey) return
        shadowKey = key
        const to = new Vector3(x, 0, zz)
        sun.position.copy(to).addScaledVector(new Vector3(0.62, 0.74, -0.5).normalize(), 200)
        sun.lookAt(to)
        sun.shadowFrustum = size
        viewer.renderManager.resetShadows()
    }

    let show = 'full' as Show
    const setShow = (s: Show) => {
        show = s
        layers.open.visible = layers.people.visible = s === 'full'
        layers.sketch.visible = s !== 'full'
        for (const p of placed) {
            const full = s === 'full' || p.item.final
            p.tag.className = 'item' + (full ? '' : ' sketch')
            p.tag.dataset.name = `${p.code} ${p.item.name}${p.item.final ? ' ✓' : ''}`
            p.tag.dataset.stage = ledger.stage(p.id, p.item)
        }
        named = !named
        for (const b of el('modes').children) if ((b as HTMLElement).dataset.show) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.show === s))
        info.textContent = `${placed.length} pieces: ${done.length} finished ✓, ${open.length} not yet`
        viewer.renderManager.resetShadows()
        viewer.setDirty()
    }
    // ── a piece's card: how far along it is
    const card = el('card'), say = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
    let open_ = ''
    const showCard = (p: Placed) => {
        const e = ledger.of(p.id)
        open_ = p.id
        card.hidden = false
        card.replaceChildren(...[
            ['b', `${p.code} ${p.group.name}: ${p.item.name}`], ['span', `Stage: ${ledger.stage(p.id, p.item)}`], ['span', `Improved: ${say(e.passes, 'pass', 'passes')}`],
            ['span', `Looked at by agents: ${say(e.agents, 'time')}`], ['span', `Looked at by you: ${say(e.you, 'time')}`], ...e.note ? [['small', e.note]] : [],
        ].map(([t, text]) => Object.assign(document.createElement(t), {textContent: text})), Object.assign(document.createElement('a'), {href: '../review/index.html?piece=' + p.id, textContent: 'Open it on its own'}))
    }
    const tap = (p: Placed) => { if (open_ === p.id && !card.hidden) card.hidden = true; else { look(p); showCard(p) } }
    placed.forEach(p => { p.tag.onclick = () => tap(p) })
    card.onclick = () => { card.hidden = true }
    const look = (p: Placed) => { if (ledger.look(p.id) && open_ === p.id && !card.hidden) showCard(p) }
    // the piece you have looked at least (then the least worked on), close up
    const next = () => {
        const p = [...placed].sort((a, b) => { const x = ledger.of(a.id), y = ledger.of(b.id); return x.you - y.you || x.passes - y.passes || x.agents - y.agents })[0]
        fit(new Box3(new Vector3(p.x - p.item.w / 2, 0, p.z - p.item.d / 2), new Vector3(p.x + p.item.w / 2, p.h, p.z + p.item.d / 2)), 0.9)
        look(p)
        showCard(p)
    }
    const button = (to: string, text: string, onclick: () => void) => { const b = document.createElement('button'); b.textContent = text; b.onclick = onclick; el(to).append(b); return b }
    const all = [...sections.values()].reduce((a, b) => a.union(b), new Box3())
    button('places', 'Everything', () => fit(all))
    button('places', 'Least seen', next)
    for (const [name, b] of sections) button('places', name, () => fit(b))
    for (const [k, t] of Object.entries(SHOWS)) if (k !== 'sketch') button('modes', t, () => setShow(k as Show)).dataset.show = k
    CULTURES.forEach((c, i) => button('modes', c, () => { q.set('folk', String(i)); q.set('show', show); location.search = q.toString() }).setAttribute('aria-pressed', String(i === culture)))

    const since = new Map<string, number>()
    viewer.addEventListener('preRender', light)
    viewer.addEventListener('postFrame', () => {
        const d = cam.position.distanceTo(cam.target), near = d < 240, barTop = document.body.classList.contains('clean') ? 0 : el('bar').offsetHeight
        const put = (t: HTMLElement, x: number, y: number, zz: number, on: boolean) => {
            v.set(x, y, zz).project(cam as any)
            const out = !on || v.z > 1 || Math.abs(v.x) > 1.05 || v.y > 1.02 || v.y < -1 + 2 * barTop / innerHeight
            t.style.display = out ? 'none' : ''
            if (!out) t.style.transform = `translate(${((v.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - v.y) / 2 * innerHeight).toFixed(1)}px) translate(-50%, -100%)`
        }
        // far off, a piece's number only
        const long = d < 130
        if (long !== named) { named = long; for (const p of placed) p.tag.textContent = long ? p.tag.dataset.name! : p.code + (p.item.final ? ' ✓' : '') }
        // your looks: a piece near enough to judge, near the middle, for two seconds
        const now = performance.now(), size = innerHeight / (2 * Math.tan(26 * Math.PI / 360))
        for (const p of placed) {
            v.set(p.x, p.h / 2, p.z).project(cam as any)
            const near_ = v.z < 1 && Math.abs(v.x) < 0.8 && Math.abs(v.y) < 0.7 && Math.max(p.h, p.item.w * 0.6) * size / cam.position.distanceTo(new Vector3(p.x, 1, p.z)) > 110
            if (!near_) since.delete(p.id)
            else if (!since.has(p.id)) since.set(p.id, now)
            else if (now - since.get(p.id)! > 2000) look(p)
        }
        for (const p of placed) put(p.tag, p.x, 0, p.z - p.item.d / 2 - 0.3, near && (p.item.w > 4 || d < 75))
        for (const h of heads) put(h.tag, h.x, h.y, h.z, near)
        for (const h of names) put(h.tag, h.x, 0, h.z, !near)
    })
    setShow(q.get('show') === 'auto' ? 'auto' : 'full')
    fit(sections.get(q.get('at') ?? '') ?? (phone ? sections.get('Homes')! : all))
    let draws = 0
    const count = (o: Object3D) => { if ((o as any).isMesh) draws++ }
    for (const l of Object.values(layers)) l.traverse(count)
    ;(window as any).__board = {viewer, fit: (s: string) => fit(sections.get(s) ?? all), setShow, next, map, ledger, ids: placed.map(p => p.id), kinds: made.groups.map(g => [slug(g.name), g.section, g.items.map(i => slug(i.name))]), pieces: placed.length, final: done.length, draws, groups: heads.length,
        get progress() { return {frame: viewer.renderManager.frameCount} }}
}

_testStart()
init().catch(e => {
    console.error(e)
    document.getElementById('info')!.textContent = 'Could not start: ' + (e?.message ?? e)
}).finally(_testFinish)
