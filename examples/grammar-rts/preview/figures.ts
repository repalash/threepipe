import {_testFinish, _testStart, Color, DirectionalLight2, Matrix4, Mesh, PCFSoftShadowMap, PhysicalMaterial, PlaneGeometry, Quaternion, SSAOPlugin, ThreeViewer, Vector3} from 'threepipe'
import {FigureCrowds, type FigureLook} from '../view/figures.js'
import {bit, CLIPS, FIGURE_KINDS, type FigureKind, ITEM, teamCoat, WOOLS} from '../view/figure-rig.js'

// Gablecrown's figure preview: every figure kind (rows) in clips (columns), animating, for checking the period figures
// (view/figure-rig.ts) close up. URL: ?clips=idle,walk,strike&kinds=hewer,folkMan&items=axe,loadWood&age=2&t=0.5
// (t: hold every clip at that time; age: the soldiers' kit of that age; items: extra items by name).

const q = new URLSearchParams(location.search)
const clips = (q.get('clips') ?? 'idle,walk,guard,strike,chop,carry,ride,die').split(',').filter(c => CLIPS.some(d => d.name === c))
const kinds = (q.get('kinds') ?? FIGURE_KINDS.join(',')).split(',') as FigureKind[]
const age = Number(q.get('age') ?? 1)
const hold = q.has('t') ? Number(q.get('t')) : undefined
const extra = (q.get('items') ?? '').split(',').filter(Boolean).reduce((m, k) => m | bit((ITEM as any)[k] ?? 0), 0)

/** The soldiers' kit by age (as the game's units.ts) */
export const AGE_KIT = [bit(ITEM.coif), bit(ITEM.kettle) | bit(ITEM.tabard), bit(ITEM.nasal) | bit(ITEM.tabard), bit(ITEM.greathelm) | bit(ITEM.tabard) | bit(ITEM.plate)]

async function init() {
    const viewer = new ThreeViewer({canvas: document.getElementById('mcanvas') as HTMLCanvasElement, msaa: true, renderScale: 'auto', plugins: [SSAOPlugin]})
    viewer.scene.setBackgroundColor('#cfd8e2')
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.environmentIntensity = 0.6
    const sun = viewer.scene.addObject(new DirectionalLight2(0xfff1dc, 3.4), {addToRoot: true})
    viewer.renderManager.renderer.shadowMap.type = PCFSoftShadowMap
    const ground = new Mesh(new PlaneGeometry(200, 200), new PhysicalMaterial({color: new Color('#8a9768'), roughness: 1}))
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    viewer.scene.addObject(ground, {addToRoot: true})
    const crowds = new FigureCrowds(() => undefined)
    for (const m of crowds.live) viewer.scene.addObject(m, {addToRoot: true})
    const gap = 1.6, W = (clips.length - 1) * gap, H = (kinds.length - 1) * gap * 1.4
    const look = (kind: FigureKind, i: number): FigureLook => {
        const soldier = !kind.startsWith('folk')
        const tools = [ITEM.axe, ITEM.pick, ITEM.hammer, ITEM.hoe, ITEM.basket, ITEM.loadWood, ITEM.loadFood, ITEM.loadStone]
        const mask = (soldier ? AGE_KIT[age] : bit([ITEM.cap, ITEM.felt, 0][i % 3]) | bit(i % 2 ? ITEM.beard : 0) | bit(kind === 'folkWoman' ? ITEM.bonnet : 0) | bit(i % 4 === 1 ? ITEM.satchel : 0)
            | bit(tools[i % tools.length])) | extra
        return {mask, coat: teamCoat(new Color('#2f6fd6'), WOOLS[i % WOOLS.length], soldier ? 0.8 : 0.5), skin: new Color([0xbb8462, 0xe1b18a, 0x996242, 0xcd936e][i % 4]),
            hair: new Color([0x573729, 0x70472d, 0x3a2920, 0x846853][i % 4]), cloth: new Color(soldier ? (age >= 2 ? 0x7d8287 : 0x9b835d) : [0x54433a, 0x565045, 0x5a5e42][i % 3])}
    }
    const m = new Matrix4(), qq = new Quaternion(), s = new Vector3(1, 1, 1), p = new Vector3()
    const t0 = performance.now()
    viewer.addEventListener('preFrame', () => {
        const t = hold ?? (performance.now() - t0) / 1000
        kinds.forEach((kind, r) => clips.forEach((clip, c) => {
            const d = CLIPS.find(x => x.name === clip)!
            const tc = d.loop ? t : (hold ?? t % (d.duration + 0.8))
            crowds.push(kind, m.compose(p.set(c * gap - W / 2, clip.startsWith('ride') ? 0.6 : 0, r * gap * 1.4 - H / 2), qq.identity(), s), crowds.row(clip, Math.min(tc, d.duration)), look(kind, r + c))
        }))
        crowds.flush()
        viewer.setDirty()
    })
    const camera = viewer.scene.mainCamera
    const dist = Number(q.get('dist') ?? Math.max(W, H) * 1.1 + 3)
    const yaw = Number(q.get('yaw') ?? 20) * Math.PI / 180, pitch = Number(q.get('pitch') ?? 25) * Math.PI / 180
    camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist + 0.9, Math.cos(yaw) * Math.cos(pitch) * dist)
    camera.target.set(0, 0.9, 0)
    camera.setDirty()
    sun.position.set(-8, 14, 10)
    sun.lookAt(0, 0, 0)
    sun.castShadow = true
    sun.shadowMapSize.setScalar(2048)
    sun.shadowFrustum = Math.max(W, H) + 4
    sun.shadow.bias = -0.0004
    document.getElementById('info')!.innerHTML = `rows: ${kinds.join(', ')} · columns: ${clips.join(', ')} · age ${age}<br>` +
        kinds.map(k => `${k} ${crowds.triangles.get(k)} tris`).join(' · ')
    ;(window as any).__preview = {done: true, triangles: Object.fromEntries(crowds.triangles)}
}

_testStart()
init().catch(e => {
    document.getElementById('info')!.textContent = String(e?.message ?? e)
    ;(window as any).__preview = {error: String(e?.message ?? e)}
    throw e
}).finally(_testFinish)
