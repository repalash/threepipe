// The HDRI studio of the catalog's HDRI previews (examples/_render-model/hdri-studio.ts), live: a catalog HDRI as the
// place, the references standing on its projected ground, its own shadows (EnvShadowsPlugin, threepipe-webgi #45), its
// measurements. Not an example: a tool page, like examples/_material-studio.
// ?hdri=<set>/<name> &layout=spheres|four|ball|hero &ground=projected|checker &hero=<model URL> &res=4k &sun=<degrees>
// &fill=<0..1> &height=<m> &back=1 (the other half of the place) &env=<HDR or EXR URL> &exposure=<n>
// &tonemap=agx&look=punchy (the Poly Haven look)
import {_testFinish, _testStart, AgXToneMapping, getUrlQueryParam, HDRiGroundPlugin, ShaderChunk, ThreeViewer, TonemapPlugin} from 'threepipe'
import * as webgi from '@threepipe/webgi-plugins'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {setupCatalogEffects} from '../_render-model/studio.js'
import {frameHdri, framePolyHaven, HdriGround, HdriLayout, HdriStudio, setupHdriStudio} from '../_render-model/hdri-studio.js'

const BALL = 'https://samples.threepipe.org/blender/shaderball-jesus-sandoval-studio-draco.glb'
const CATALOG = 'https://cloud.threepipe.org/api/v1/table/threepipe_assets/select'
// a sunny, an overcast, a sunset and an indoor studio HDRI (Poly Haven, CC0)
const SAMPLES = ['poly-haven/rural_asphalt_road', 'poly-haven/overcast_soil', 'poly-haven/venice_sunset', 'poly-haven/brown_photostudio_02']
const num = (k: string, d: number) => { const v = parseFloat(getUrlQueryParam(k) || ''); return Number.isFinite(v) ? v : d }

async function init() {
    // ?tonemap=agx&look=punchy: AgX with Blender's 'Punchy' look (iolite / Filament agxLook: power 1.35, saturation 1.4,
    // after the sigmoid), as Poly Haven's thumbnails look. A sample-only patch of three.js's shader chunk: the proper
    // place is a look option of TonemapPlugin (a core change, to be agreed)
    if (getUrlQueryParam('look') === 'punchy' && !ShaderChunk.tonemapping_pars_fragment.includes('agxPunchy')) {
        ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace('color = AgXOutsetMatrix * color;',
            '/* agxPunchy */ color = pow( max( color, vec3( 0.0 ) ), vec3( 1.35 ) ); float agxLuma = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ); color = agxLuma + 1.4 * ( color - agxLuma );\n\tcolor = AgXOutsetMatrix * color;')
    }
    const viewer = new ThreeViewer({canvas: document.getElementById('mcanvas') as HTMLCanvasElement, msaa: false, rgbm: false, renderScale: Math.min(2, devicePixelRatio)})
    viewer.addPluginSync(HDRiGroundPlugin) // before any environment: it patches the background shader
    setupCatalogEffects(viewer)
    // the HDRI's own shadows (threepipe-webgi #45; not in the released plugins yet)
    const EnvShadows = (webgi as any).EnvShadowsPlugin
    const envShadows = EnvShadows ? viewer.addPluginSync(new EnvShadows()) : undefined
    if (!envShadows) console.warn('EnvShadowsPlugin is not in this build of @threepipe/webgi-plugins: no shadows')
    ;(window as any).__viewer = viewer

    const state = {hdri: getUrlQueryParam('hdri') || SAMPLES[0], layout: (getUrlQueryParam('layout') || 'spheres') as HdriLayout,
        sun: num('sun', 110), fill: num('fill', 0.5), height: num('height', 0.9), back: getUrlQueryParam('back') === '1', measured: '',
        ground: (getUrlQueryParam('ground') || 'projected') as HdriGround, res: getUrlQueryParam('res') || '1k',
        hero: getUrlQueryParam('hero') || 'https://samples.threepipe.org/khronos/SheenChair.glb'}
    const row = await catalogRow(state.hdri)
    const metadata = JSON.parse(row?.metadata || '{}')
    // the 1k HDR: the measurements and the floor read its pixels
    // ?env=<url>: a file of the HDRI the catalog doesn't list as hdr/exr (ambientCG's preview EXR: its files are zips)
    const file = getUrlQueryParam('env') ? {url: getUrlQueryParam('env')!} :
        metadata.files?.find((f: any) => (f.resolution || '').toLowerCase() === state.res && f.format === 'hdr') ?? {url: row?.url}
    if (!file?.url) throw new Error('not in the catalog: ' + state.hdri)
    const env = await viewer.setEnvironmentMap(file.url, {setBackground: true})
    if (!env) throw new Error('the HDRI did not load')
    const tonemap = viewer.getPlugin(TonemapPlugin)
    if (tonemap) tonemap.exposure = num('exposure', metadata.exposure || 1)


    const ball = state.layout === 'ball' ? await viewer.load<any>(BALL) : undefined
    const hero = state.layout === 'hero' ? await viewer.load<any>(state.hero) : undefined
    const make = () => setupHdriStudio(viewer, {layout: state.layout, ground: state.ground, sunAngle: state.sun + (state.back ? 180 : 0), ball, hero})
    let studio: HdriStudio = make()
    // after the studio (it sets PBR Neutral): AgX for the Poly Haven look
    const agx = () => { if (tonemap && getUrlQueryParam('tonemap') === 'agx') { tonemap.toneMapping = AgXToneMapping as any; tonemap.contrast = 1; tonemap.saturation = 1; tonemap.setDirty?.() } }
    agx()
    const describe = () => {
        const m = studio.measure
        state.measured = `sun ${m.sun.elevation.toFixed(0)}° up, ${(m.sunShare * 100).toFixed(0)}% of the light; ${m.dynamicRange.toFixed(1)} stops; ${Math.round(m.kelvin)} K`
        document.title = state.hdri + ' · ' + state.measured
    }
    describe()
    const rebuild = async() => { studio.dispose(); studio = make(); agx(); describe(); await frameHdri(viewer, studio, state.fill, state.height) }

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    const reload = () => { location.search = '?' + new URLSearchParams({hdri: state.hdri, layout: state.layout, sun: String(state.sun), fill: String(state.fill), height: String(state.height), back: state.back ? '1' : '0'}) }
    ui.appendChild({
        type: 'folder', label: 'HDRI studio', expanded: true, children: [
            {type: 'dropdown', label: 'HDRI', property: [state, 'hdri'], children: SAMPLES.map(s => ({label: s, value: s})), onChange: reload},
            {type: 'dropdown', label: 'References', property: [state, 'layout'], children: [{label: 'Three spheres', value: 'spheres'}, {label: 'Shader ball + grey sphere', value: 'ball'}], onChange: reload},
            {type: 'slider', label: 'Sun around (°)', bounds: [0, 360], stepSize: 5, property: [state, 'sun'], onChange: rebuild},
            {type: 'checkbox', label: 'The other side', property: [state, 'back'], onChange: rebuild},
            {type: 'slider', label: 'Fill', bounds: [0.15, 0.9], stepSize: 0.05, property: [state, 'fill'], onChange: () => frameHdri(viewer, studio, state.fill, state.height)},
            {type: 'slider', label: 'Camera height (m)', bounds: [0.2, 2], stepSize: 0.05, property: [state, 'height'], onChange: () => frameHdri(viewer, studio, state.fill, state.height)},
            {type: 'input', label: 'Measured', property: [state, 'measured'], disabled: true},
        ],
    })
    ui.setupPlugins(TonemapPlugin, HDRiGroundPlugin, ...[EnvShadows, webgi.SSReflectionPlugin, webgi.BloomPlugin, webgi.TemporalAAPlugin].filter(Boolean))

    if (state.layout === 'polyhaven') framePolyHaven(viewer)
    else await frameHdri(viewer, studio, state.fill, state.height)
    ;(window as any).__studio = {state, studio: () => studio, rebuild}
}

async function catalogRow(id: string) {
    const [set, name] = id.split('/')
    const rows = await fetch(CATALOG + '?' + new URLSearchParams({where: `set_name == ${JSON.stringify(set)} & name == ${JSON.stringify(name)}`, limit: '1'})).then(r => r.json())
    return rows[0]
}

_testStart()
init().finally(_testFinish)
