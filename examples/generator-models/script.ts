// PROTOTYPE (2026-12-05): the procedural models (catalog set `models`) as generators, one at a time, with their panel
// (style presets, colours and materials, level of detail, seed). Plan: issues/open/catalog-generators-plan-2026-12-05.md.
// The modules are built from threepipe-webgi's props library by scripts/build-generators.mjs into ../generator-prop/gen/.
//
// URL: ?model=<module name, e.g. model-barrel>&params=<json>&seed=<n>&lod=<0|1|2>&ui=0
// For checks (a test or an agent): window.models = {list, load, hash, setLod, frame, info}.
import {
    _testFinish,
    _testStart,
    Box3,
    DirectionalLight2,
    GeneratorPlugin,
    IObject3D,
    LoadingScreenPlugin,
    LOD,
    Mesh,
    PhysicalMaterial,
    PickingPlugin,
    PlaneGeometry,
    ThreeViewer,
    Vector3,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'

const gen = new URL('../generator-prop/gen/', location.href).href
const query = new URLSearchParams(location.search)

async function init() {
    const viewer = new ThreeViewer({
        renderScale: 'auto',
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        plugins: [LoadingScreenPlugin],
    })
    const generators = viewer.addPluginSync(GeneratorPlugin)
    const picking = viewer.addPluginSync(PickingPlugin)
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr', {setBackground: false})
    viewer.scene.backgroundColor?.set?.('#cfd3d6')
    viewer.scene.setDirty?.()

    // a sun for shape and shadows, a ground that takes them
    const sun = new DirectionalLight2(0xfff2e0, 2.2)
    sun.castShadow = true
    sun.shadowMapSize.setScalar(2048)
    sun.shadowBias = -0.0005
    viewer.scene.addObject(sun)
    const ground = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new PhysicalMaterial({color: '#b3aa9c', roughness: 1, envMapIntensity: 0.6}))
    ground.receiveShadow = true
    ground.name = 'Ground'
    ground.userData.userSelectable = false
    viewer.scene.addObject(ground)

    // the list of models: the build's index (every module it wrote)
    const list: string[] = await fetch(gen + 'index.json').then(r => r.ok ? r.json() : []).catch(() => [])
    const names = list.filter(n => n.startsWith('model-'))
    generators.known = Object.fromEntries(names.map(n => [n.slice(6), gen + n + '.js']))

    let current: IObject3D | undefined
    const state = {model: query.get('model') || names[0] || 'model-barrel', lod: query.get('lod') ?? 'auto', hash: '', info: ''}

    const lodOf = () => current?.children[0] as LOD | undefined
    /** Shows one level of the model (or lets the camera pick: 'auto') */
    function setLod(level: string | number) {
        state.lod = String(level)
        const lod = lodOf()
        if (!lod?.isLOD) return
        lod.autoUpdate = state.lod === 'auto'
        const k = state.lod === 'auto' ? -1 : Math.min(lod.levels.length - 1, Number(state.lod))
        lod.levels.forEach((l, i) => { l.object.visible = k < 0 ? i === 0 : i === k })
        viewer.setDirty()
    }

    /** Frames the object from a three-quarter view (the same for every model, so sheets compare) */
    function frame(dir = new Vector3(1, 0.55, 1.35), margin = 1.15) {
        if (!current) return
        const box = new Box3().setFromObject(current)
        if (box.isEmpty()) return
        const c = box.getCenter(new Vector3()), size = box.getSize(new Vector3())
        const r = size.length() / 2
        const cam = viewer.scene.mainCamera as any
        const fov = (cam.fov ?? 45) * Math.PI / 180
        const dist = r / Math.sin(fov / 2) * margin / Math.min(1, cam.aspect ?? 1)
        cam.position.copy(c).addScaledVector(dir.clone().normalize(), dist)
        cam.target.copy(c)
        cam.near = Math.max(0.01, dist / 200)
        cam.far = dist * 20
        cam.updateProjectionMatrix?.()
        cam.setDirty()
        // ground and sun follow the object's size
        const span = Math.max(4, Math.max(size.x, size.z) * 4)
        ground.scale.set(span, 1, span)
        // the ground at y = 0 (a sunk boulder or root stays sunk), under the object when it hangs or reaches well below
        // (a bridge into its river bed, a quay wall, a hull below the waterline)
        ground.position.set(c.x, box.min.y > 0.05 || box.min.y < -0.5 ? box.min.y : 0, c.z)
        // from the front left, so the shadow falls to the back right where the camera sees it
        // (DirectionalLight2 shines along its own -z: it is turned with lookAt)
        const sd = Math.max(8, r * 3)
        sun.position.copy(c).add(new Vector3(-0.5, 1, 0.7).normalize().multiplyScalar(sd))
        sun.lookAt(c)
        sun.shadowFrustum = r * 3.2
        sun.shadowNear = 0.1
        sun.shadowFar = sd * 2.5
        ground.setDirty?.()
        sun.setDirty?.()
        viewer.setDirty()
    }

    /** SHA-1 (12 hex) of every mesh's geometry under the object, all levels: same params and seed give the same hash */
    async function hash(object = current) {
        if (!object) return ''
        const parts: Uint8Array[] = []
        object.traverse((o: any) => {
            if (!o.geometry) return
            parts.push(new TextEncoder().encode(o.name + '|' + (o.material?.name ?? '')))
            for (const k of ['position', 'normal', 'color', 'grain', 'uv']) {
                const a = o.geometry.attributes[k]
                if (a) parts.push(new Uint8Array(a.array.buffer, a.array.byteOffset, a.array.byteLength))
            }
            const i = o.geometry.index
            if (i) parts.push(new Uint8Array(i.array.buffer, i.array.byteOffset, i.array.byteLength))
        })
        const all = new Uint8Array(parts.reduce((s, p) => s + p.byteLength, 0))
        let o = 0
        for (const p of parts) { all.set(p, o); o += p.byteLength }
        const d = await crypto.subtle.digest('SHA-1', all)
        return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 12)
    }

    function info() {
        const lod = lodOf()
        const tris = (lod?.levels ?? []).map(l => {
            let t = 0
            l.object.traverse((o: any) => { if (o.geometry) t += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 })
            return t
        })
        const box = current ? new Box3().setFromObject(current) : new Box3()
        const size = box.isEmpty() ? [0, 0, 0] : box.getSize(new Vector3()).toArray().map(v => +v.toFixed(2))
        const recipe = current?.userData.generator
        return {model: state.model, label: current?.name, tris, size, params: recipe ? {...recipe.params} : {}, seed: recipe?.seed,
            presets: Object.keys(generatorsInfo[state.model]?.presets ?? {})}
    }
    const generatorsInfo: Record<string, any> = {}

    /** Loads a model (replacing the current one) and selects it, so its Generator panel shows */
    async function load(name = state.model, params?: Record<string, any>, seed?: number) {
        state.model = name
        if (current) {
            current.removeFromParent()
            current.dispose?.()
            current = undefined
        }
        const url = gen + name + '.js'
        generatorsInfo[name] = (await generators.module(url)).generator
        const obj = await viewer.load<IObject3D>(url, {fileExtension: 'tpgen', params, seed})
        current = obj ?? undefined
        // a rebuild from the panel replaces the LOD under the root: keep the chosen level shown
        current?.addEventListener?.('objectUpdate' as any, () => setLod(state.lod))
        setLod(state.lod)
        frame()
        // selected: its Generator panel shows (not in the bare view used for screenshots)
        if (ui) picking.setSelectedObject(current ?? null)
        state.hash = await hash()
        state.info = JSON.stringify(info().tris)
        ui?.uiConfig?.uiRefresh?.(true, 'postFrame')
        return current
    }

    // rebuilds from the panel: keep the level and the hash current
    viewer.scene.addEventListener('sceneUpdate', () => {
        if (!current) return
        setLod(state.lod)
        hash().then(h => { state.hash = h; state.info = JSON.stringify(info().tris) })
    })

    const ui = query.get('ui') === '0' ? undefined : viewer.addPluginSync(new TweakpaneUiPlugin(true))
    if (ui) {
        ui.appendChild({
            type: 'folder', label: 'Models', expanded: true, children: [
                {type: 'dropdown', label: 'Model', property: [state, 'model'], children: names.map(n => ({label: n.slice(6), value: n})), onChange: () => load(state.model)},
                {type: 'dropdown', label: 'Level shown', property: [state, 'lod'], children: ['auto', '0', '1', '2'].map(v => ({label: v, value: v})), onChange: () => setLod(state.lod)},
                {type: 'button', label: 'Frame', value: () => frame()},
                {type: 'input', label: 'Geometry hash', property: [state, 'hash'], readOnly: true},
                {type: 'input', label: 'Triangles per level', property: [state, 'info'], readOnly: true},
            ],
        })
        ui.setupPluginUi(PickingPlugin)
    }

    const params = query.get('params')
    await load(state.model, params ? JSON.parse(params) : undefined, query.has('seed') ? Number(query.get('seed')) : undefined)

    ;(window as any).viewer = viewer
    ;(window as any).models = {list: names, load, hash, setLod, frame, info, get current() { return current }, generators}
}

_testStart()
init().finally(_testFinish)
