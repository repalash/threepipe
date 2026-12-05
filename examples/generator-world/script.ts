// PROTOTYPE (2026-12-05): a procedural world as a generator module. issues/open/catalog-generators-plan-2026-12-05.md
//
// gen/: the generator modules built from threepipe-webgi's worlds/generators (scripts/build-generators.mjs), with
// THREEPIPE_DIST = a threepipe ES build and WEBGI_DIST = vendor/webgi-plugins.js.
// vendor/webgi-plugins.js: an ES build of threepipe-webgi's plugins (the GI series SSGI the worlds are tuned for),
// threepipe external. Neither is committed (examples/**/*.js is ignored).
//
// ?load=0 starts without the world; ?seed=<n> and ?<parameter>=<value> (view, time, terrainResolution, ...) set the recipe.
import {
    _testFinish,
    _testStart,
    GeneratorPlugin,
    getUrlQueryParam,
    IObject3D,
    LoadingScreenPlugin,
    PickingPlugin,
    ThreeViewer,
    UiObjectConfig,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
// @ts-expect-error a local build, no types
import * as webgi from './vendor/webgi-plugins.js'

async function init() {
    const viewer = new ThreeViewer({
        renderScale: 'auto',
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        plugins: [LoadingScreenPlugin],
    })
    const generators = viewer.addPluginSync(GeneratorPlugin)
    // the worlds use the webgi plugins (SSGI, SSR, bloom...): the app hands its copy to the generator modules
    generators.provided['@threepipe/webgi-plugins'] = webgi
    const gen = new URL('./gen/', location.href).href
    generators.known = {tile_harbour: gen + 'tile_harbour.js'}
    const picking = viewer.addPluginSync(PickingPlugin)

    // the app's own look, which the world replaces while it is loaded and gives back when it is removed
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.background = null
    viewer.scene.setBackgroundColor('#d8dde3')

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    ui.setupPluginUi(PickingPlugin)

    const url = gen + 'tile_harbour.js'
    let world: IObject3D | undefined
    // the plugin keeps the generate() result (views, times) to itself; the page reads it to offer them (see the report)
    const result = () => world ? (generators as any)._live.get(world)?.result : undefined
    const load = async(params: Record<string, any> = {}, seed?: number) => {
        world = await viewer.load<IObject3D>(url, {fileExtension: 'tpgen', params, seed})
        if (world) picking.setSelectedObject(world)
        worldUi.uiRefresh?.(true, 'postFrame')
        return world
    }
    const state = {view: '', time: ''}
    const worldUi: UiObjectConfig = {
        type: 'folder', label: 'World', expanded: true, children: [
            {type: 'dropdown', label: 'View', property: [state, 'view'], children: () => Object.keys(result()?.views ?? {}).map(v => ({label: v, value: v})),
                onChange: () => result()?.views[state.view]?.()},
            {type: 'dropdown', label: 'Time', property: [state, 'time'], children: () => Object.keys(result()?.times ?? {}).map(v => ({label: v, value: v})),
                onChange: () => result()?.times[state.time]?.()},
            {type: 'button', label: 'Load the world', value: () => load()},
            {type: 'button', label: 'Remove it (dispose)', value: () => { world?.dispose(); world = undefined }},
            {type: 'button', label: 'Remove it (removeSceneModels)', value: () => { viewer.scene.removeSceneModels(); world = undefined }},
        ],
    }
    ui.appendChild(worldUi)

    ;(window as any).world = {viewer, generators, webgi, load, result, get root() { return world }, snapshot: () => snapshot(viewer)}
    if (getUrlQueryParam('load') !== '0') {
        const params: Record<string, any> = {}
        const q = new URLSearchParams(location.search)
        for (const [k, v] of q) if (!['load', 'seed', 'shadow'].includes(k)) params[k] = v === 'true' ? true : v === 'false' ? false : v !== '' && !isNaN(+v) ? +v : v
        await load(params, q.has('seed') ? +q.get('seed')! : undefined)
    }
}

/** The viewer's state, to compare before a world is loaded and after it is removed */
function snapshot(viewer: ThreeViewer) {
    const scene = viewer.scene as any
    const cam = scene.mainCamera as any
    const r = (v: any) => v?.toArray ? v.toArray().map((x: any) => typeof x === 'number' ? +x.toFixed(5) : x) : v
    const tex = (t: any) => t ? typeof t === 'string' ? t : `${t.uuid} ${t.name ?? ''}` : null
    const plugins: Record<string, any> = {}
    for (const [type, p] of Object.entries(viewer.plugins)) {
        let json: any
        try {
            json = JSON.stringify((p as any).toJSON?.() ?? null)
        } catch (e) {
            json = 'toJSON failed: ' + e
        }
        plugins[type] = {enabled: (p as any).enabled, disabled: (p as any).isDisabled?.(), json}
    }
    const gb = (viewer.getPlugin('GBuffer') ?? viewer.getPlugin('GBufferPlugin') as any)?.material
    const listeners: Record<string, number> = {}
    for (const [k, v] of Object.entries((viewer as any)._listeners ?? {})) listeners['viewer.' + k] = (v as any[]).length
    for (const [k, v] of Object.entries(scene._listeners ?? {})) listeners['scene.' + k] = (v as any[]).length
    for (const [k, v] of Object.entries(viewer.object3dManager as any).filter(([k]) => k === '_listeners')) for (const [e, l] of Object.entries(v as any)) listeners['object3dManager.' + e] = (l as any[]).length
    let objects = 0
    scene.traverse(() => objects++)
    return {
        plugins,
        scene: {
            environment: tex(scene.environment), background: tex(scene.background), backgroundColor: scene.backgroundColor?.getHexString() ?? null,
            backgroundIntensity: scene.backgroundIntensity, environmentIntensity: scene.environmentIntensity,
            environmentRotation: r(scene.environmentRotation), backgroundRotation: r(scene.backgroundRotation), fog: scene.fog ? scene.fog.constructor.name : null,
            autoDisposeSceneMaps: scene.autoDisposeSceneMaps, objects, modelRoot: scene.modelRoot.children.map((c: any) => c.name),
            managedObjects: viewer.object3dManager.getObjects().length,
        },
        camera: {position: r(cam.position), target: r(cam.target), quaternion: r(cam.quaternion), fov: cam.fov, near: cam.near, far: cam.far, autoNearFar: cam.autoNearFar, zoom: cam.zoom},
        renderer: {shadowMapType: viewer.renderManager.renderer.shadowMap.type, renderScale: viewer.renderManager.renderScale},
        gbufferMaterial: gb ? {alphaFix: !!gb.userData.__alphaFix, ownMap: Object.prototype.hasOwnProperty.call(gb, 'map'), ownOnBeforeRender: Object.prototype.hasOwnProperty.call(gb, 'onBeforeRender')} : null,
        listeners,
    }
}

_testStart()
init().finally(_testFinish)
