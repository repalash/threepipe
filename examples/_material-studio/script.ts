// The material studio, live: the same studio as the catalog's material stills (examples/_render-model/studio.ts), with
// orbit controls and panels for the material, the stand, the backdrop, the key light, the camera and every effect, to
// decide how the previews should look. ?material=<set>/<name> opens a catalog material.
import {
    _testFinish,
    _testStart,
    ACESFilmicToneMapping,
    AgXToneMapping,
    LinearToneMapping,
    Mesh,
    NeutralToneMapping,
    CircleGeometry,
    PlaneGeometry,
    RepeatWrapping,
    TonemapPlugin,
    Vector3,
    getUrlQueryParam,
    GBufferPlugin,
    LoadingScreenPlugin,
    ProgressivePlugin,
    SSAAPlugin,
    SSAOPlugin,
    ThreeViewer,
    UiObjectConfig,
} from 'threepipe'
import {AdvancedGroundPlugin, BloomPlugin, SSContactShadowsPlugin, SSGIPlugin, SSReflectionPlugin, TemporalAAPlugin, VelocityBufferPlugin} from '@threepipe/webgi-plugins'
import {extraImportPlugins} from '@threepipe/plugins-extra-importers'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {applyStandFinish, ballParts, boundsOf, DEFAULT_STAND, findSweep, frameBall, setupMaterialStudio, STAND_FINISHES} from '../_render-model/studio.js'

// Jesus Sandoval's shader ball with its parts named: Surface (the sphere), Stand_Body, Stand_Ring, Stand_Cap, Stand_Plate
const BALL = getUrlQueryParam('ball') || 'https://files.threepipe.org/s/catalog-review/shaderball-studio.glb'
const STUDIO_HDRI = 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/brown_photostudio_02_1k.hdr'
const CATALOG = 'https://cloud.threepipe.org/api/v1/table/threepipe_assets/select'
const SAMPLES = ['poly-haven/rusty_corrugated_iron', 'poly-haven/trident_maple_bark', 'poly-haven/rough_wood', 'ambientcg/Metal032',
    'ambientcg/AcousticFoam001', 'ambientcg/Fabric026', 'poly-haven/fabric_pattern_07', 'poly-haven/marble_01', 'ambientcg/Tiles074', 'ambientcg/Footsteps001']

async function init() {
    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: false, rgbm: false, renderScale: 'auto',
        plugins: [LoadingScreenPlugin, ProgressivePlugin, GBufferPlugin, SSAOPlugin, SSAAPlugin, VelocityBufferPlugin, TemporalAAPlugin,
            SSReflectionPlugin, SSGIPlugin, SSContactShadowsPlugin, BloomPlugin, AdvancedGroundPlugin, ...extraImportPlugins],
    })
    viewer.renderManager.stableNoise = true
    viewer.getPlugin(AdvancedGroundPlugin)!.visible = false
    await viewer.setEnvironmentMap(STUDIO_HDRI)

    // the ball: centred and scaled without its 4 m sweep, which is put back under the same root
    const ball = await viewer.load<any>(BALL)
    if (!ball) throw new Error('the shader ball did not load')
    const sweep = findSweep(ball), sweepParent = sweep?.parent
    sweep?.removeFromParent()
    ball.autoCenter?.(); ball.autoScale?.(1)
    if (sweep && sweepParent) sweepParent.add(sweep)
    const studio = setupMaterialStudio(viewer, ball, {stageColor: '#8f8f8f'})

    const state = {material: getUrlQueryParam('material') || SAMPLES[0], shape: 'ball', stageColor: '#8f8f8f',
        toneMapping: NeutralToneMapping as number, realScale: true, tiling: 'none', rotateLight: false, size: 'unknown', stand: getUrlQueryParam('stand') || DEFAULT_STAND}
    applyStandFinish(studio.stand, state.stand)
    let current: any
    // the material's real size in metres, [width, height]: Poly Haven's API gives it in mm (ambientCG's is mostly 0)
    let realSize: [number, number] | null = null

    // 1. tone mapping: Khronos PBR Neutral shows base colours as they are (filmic curves shift hue and saturation)
    const tonemap = viewer.getPlugin(TonemapPlugin)
    const applyToneMapping = () => { if (tonemap) { tonemap.toneMapping = state.toneMapping as any; tonemap.setDirty() } }
    applyToneMapping()

    // 2. real-world scale: the sphere's metres per UV unit, measured from its own triangles (file units are metres:
    // the sphere is 44 cm across), against the material's real size; else tiling 1
    const metresPerUv = (meshes: any[]) => {
        let edge = 0, uvEdge = 0
        const a = new Vector3(), b = new Vector3()
        for (const m of meshes) {
            const g = m.geometry, p = g.attributes.position, uv = g.attributes.uv, index = g.index
            if (!uv) continue
            const count = index ? index.count : p.count
            for (let t = 0; t + 2 < count; t += 3) for (let e = 0; e < 3; e++) {
                const i = index ? index.getX(t + e) : t + e, j = index ? index.getX(t + (e + 1) % 3) : t + (e + 1) % 3
                edge += a.fromBufferAttribute(p, i).distanceTo(b.fromBufferAttribute(p, j))
                uvEdge += Math.hypot(uv.getX(i) - uv.getX(j), uv.getY(i) - uv.getY(j))
            }
        }
        return uvEdge ? edge / uvEdge : 1
    }
    const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'displacementMap', 'bumpMap', 'alphaMap']
    function applyTiling() {
        if (!current) return
        const meshes = ballMeshes().filter(m => m.material === current)
        const k = state.realScale && realSize ? metresPerUv(meshes) : 0
        for (const key of MAPS) {
            const tex = current[key]; if (!tex) continue
            tex.userData.studioRepeat ??= tex.repeat.clone()
            tex.wrapS = tex.wrapT = RepeatWrapping
            if (k && realSize) tex.repeat.set(k / realSize[0], k / realSize[1])
            else tex.repeat.copy(tex.userData.studioRepeat)
            tex.needsUpdate = true
        }
        current.setDirty?.()
        state.size = realSize ? realSize.map(x => x.toFixed(2)).join(' × ') + ' m' + (k ? ', tiling ' + (k / realSize[0]).toFixed(2) : '') : 'unknown'
        viewer.setDirty()
    }

    // 3. the material flat, repeated, to show its seams and how it tiles. Three layouts to compare: a round platter on the
    // floor under the stand (a ring of it shows around the stand), a square panel on the backdrop behind the ball, or a
    // tile on the floor at the side
    const swatch = new Mesh()
    swatch.name = 'Tiling swatch'
    swatch.receiveShadow = true
    function placeSwatch() {
        swatch.removeFromParent()
        if (state.tiling === 'none' || !current) return viewer.setDirty()
        viewer.scene.updateMatrixWorld(true)
        const box = boundsOf(ballParts(ball)), size = box.getSize(new Vector3()), center = box.getCenter(new Vector3())
        const width = Math.max(size.x, size.z)
        const repeat = 3
        swatch.rotation.set(0, 0, 0)
        // the view's direction on the floor: from the file's own camera, as frameBall uses, so the layout is centred in the view
        let own: any
        ball.traverse((o: any) => { if (!own && o.isPerspectiveCamera) own = o })
        const toCamera = own ? new Vector3().setFromMatrixPosition(own.matrixWorld).sub(center).setY(0).normalize() : new Vector3(0, 0, 1)
        if (state.tiling === 'platter') {
            // a round mat of the material under the stand: a ring of it shows evenly around the stand
            swatch.geometry = new CircleGeometry(0.5, 128).rotateX(-Math.PI / 2)
            swatch.scale.setScalar(width * 1.45)
            swatch.position.set(center.x, box.min.y + 0.002, center.z)
        } else if (state.tiling === 'panel') {
            // a square panel behind the ball, facing the camera, framing the ball
            swatch.geometry = new PlaneGeometry(1, 1)
            swatch.scale.setScalar(size.y * 1.5)
            swatch.position.copy(center).addScaledVector(toCamera, -width * 1.2).setY(center.y + size.y * 0.1)
            swatch.lookAt(swatch.position.clone().add(toCamera))
        } else {
            swatch.geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
            swatch.scale.setScalar(width * 0.7)
            swatch.position.set(box.max.x + width * 0.5, box.min.y + 0.002, center.z + size.z * 0.25)
        }
        // at the material's real size when known (the same scale as the sphere): the ball file is in metres, scaled by the
        // model's world scale; else 3 x 3
        const metres = swatch.scale.x / ball.getWorldScale(new Vector3()).x
        const reps = state.realScale && realSize ? [metres / realSize[0], metres / realSize[1]] : [repeat, repeat]
        const m = current.clone()
        for (const key of MAPS) if (current[key]) { m[key] = current[key].clone(); m[key].repeat.set(reps[0], reps[1]); m[key].wrapS = m[key].wrapT = RepeatWrapping; m[key].needsUpdate = true }
        swatch.material = m
        viewer.scene.addObject(swatch)
        viewer.setDirty()
    }

    // 4. the light turns around the ball: the HDRI and the key light together, so highlights sweep over the material
    const keyOffset = studio.key.position.clone().sub(studio.key.target.position)
    let angle = 0, last = performance.now()
    viewer.addEventListener('preFrame', () => {
        const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now
        if (!state.rotateLight) return
        angle += dt * 0.6
        viewer.scene.environmentRotation.y = angle
        studio.key.position.copy(keyOffset).applyAxisAngle(new Vector3(0, 1, 0), angle).add(studio.key.target.position)
        studio.key.updateMatrixWorld()
        viewer.setDirty()
    })
    // the shape: the ball's sphere (part Surface) or its cloth wears the material; the cloth shows alone (it sits apart
    // from the stand in the file); everything else keeps the studio's materials
    for (const m of ballMeshes()) m.userData.studioMaterial = m.material
    function ballMeshes() {
        const list: any[] = []
        ball.traverse((m: any) => { if (m.isMesh && /^shader[ _]ball/i.test(m.name)) list.push(m) })
        return list
    }
    function dress() {
        for (const m of ballMeshes()) {
            const cloth = /cloth/i.test(m.name), sphere = m.userData.studioMaterial?.name === 'Surface'
            m.visible = state.shape === 'cloth' ? cloth : !cloth
            m.material = (state.shape === 'cloth' ? cloth : sphere) && current ? current : m.userData.studioMaterial
        }
        viewer.setDirty()
    }
    async function loadMaterial() {
        const [set, name] = state.material.split('/')
        document.title = 'Loading ' + state.material + '…'
        const rows = await fetch(CATALOG + '?' + new URLSearchParams({where: `set_name == ${JSON.stringify(set)} & name == ${JSON.stringify(name)}`, limit: '1'})).then(r => r.json())
        const row = rows[0]
        if (!row) { document.title = 'Not in the catalog: ' + state.material; return }
        const file = JSON.parse(row.metadata || '{}').files?.[0] ?? {url: row.url}
        const loaded = await viewer.load<any>(file.url, {fileExtension: file.load_as})
        const material = Array.isArray(loaded) ? loaded.find(x => x?.isMaterial) : loaded
        if (!material?.isMaterial) { document.title = 'Could not load ' + state.material; return }
        current = material
        dress()
        realSize = null
        if (set === 'poly-haven') {
            const info = await fetch('https://api.polyhaven.com/info/' + encodeURIComponent(name)).then(r => r.json()).catch(() => null)
            if (info?.dimensions?.length === 2) realSize = [info.dimensions[0] / 1000, info.dimensions[1] / 1000]
        }
        applyTiling()
        placeSwatch()
        materialUi.children = [current.uiConfig].filter(Boolean)
        materialUi.uiRefresh?.(true)
        document.title = state.material + ' (' + (row.license || 'licence unknown') + ') · Material studio'
    }
    function applyShape() {
        dress()
        applyTiling()
        frameBall(viewer, ball, 1.2, state.shape === 'cloth')
    }

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    const materialUi: UiObjectConfig = {type: 'folder', label: 'Sphere material', expanded: false, children: []}
    ui.appendChild({
        type: 'folder', label: 'Studio', expanded: true, children: [
            {type: 'dropdown', label: 'Material', property: [state, 'material'], children: SAMPLES.map(s => ({label: s, value: s})), onChange: () => loadMaterial()},
            {type: 'input', label: 'Catalog id', property: [state, 'material'], onChange: () => loadMaterial()},
            {type: 'dropdown', label: 'Shape', property: [state, 'shape'], children: [{label: 'Shader ball', value: 'ball'}, {label: 'Cloth', value: 'cloth'}], onChange: applyShape},
            {type: 'color', label: 'Backdrop colour', property: [state, 'stageColor'], onChange: () => {
                studio.backdrop?.color.set(state.stageColor); studio.backdrop?.setDirty()
                viewer.scene.backgroundColor?.set(state.stageColor); viewer.setDirty()
            }},
            {type: 'dropdown', label: 'Tone mapping', property: [state, 'toneMapping'], onChange: applyToneMapping, children: [
                {label: 'PBR Neutral (Khronos)', value: NeutralToneMapping}, {label: 'AgX', value: AgXToneMapping},
                {label: 'ACES filmic', value: ACESFilmicToneMapping}, {label: 'Linear', value: LinearToneMapping}]},
            {type: 'checkbox', label: 'Real-world scale', property: [state, 'realScale'], onChange: () => { applyTiling(); placeSwatch() }},
            {type: 'input', label: 'Material size', property: [state, 'size'], disabled: true},
            {type: 'dropdown', label: 'Stand', property: [state, 'stand'], onChange: () => applyStandFinish(studio.stand, state.stand),
                children: Object.entries(STAND_FINISHES).map(([value, f]) => ({label: f.label, value}))},
            {type: 'dropdown', label: 'Tiling view', property: [state, 'tiling'], onChange: placeSwatch, children: [
                {label: 'None', value: 'none'}, {label: 'Platter under the stand', value: 'platter'},
                {label: 'Panel behind the ball', value: 'panel'}, {label: 'Tile at the side', value: 'side'}]},
            {type: 'checkbox', label: 'Rotate the light', property: [state, 'rotateLight']},
            {type: 'button', label: 'Frame the ball', value: () => frameBall(viewer, ball, 1.2, state.shape === 'cloth')},
            {type: 'button', label: 'Save a 2048 px still', value: async() => {
                const blob = await viewer.getScreenshotBlob({mimeType: 'image/png'})
                if (!blob) return
                const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = state.material.replace('/', '__') + '-studio.png'; a.click()
            }},
        ],
    })
    ui.appendChild(materialUi)
    // each object's own panel (its uiConfig), under a name that says what it is in the studio
    const panels: [string, UiObjectConfig | undefined][] = [['Stand body', studio.stand.body.uiConfig], ['Stand rings', studio.stand.metal.uiConfig],
        ['Stand plate', studio.stand.rubber.uiConfig], ['Backdrop', studio.backdrop?.uiConfig],
        ['Key light', studio.key.uiConfig], ['Camera', viewer.scene.mainCamera.uiConfig]]
    for (const [label, config] of panels) if (config) ui.appendChild(config, {label, expanded: false})
    ui.setupPlugins(SSReflectionPlugin, SSAOPlugin, SSContactShadowsPlugin, SSGIPlugin, BloomPlugin, TemporalAAPlugin, ProgressivePlugin)

    await loadMaterial()
    await frameBall(viewer, ball, 1.2)
    ;(window as any).__viewer = viewer
    // for scripted checks and the console: the studio's state and what applies it
    ;(window as any).__studio = {state, applyTiling, placeSwatch, applyToneMapping, loadMaterial}
}

_testStart()
init().finally(_testFinish)
