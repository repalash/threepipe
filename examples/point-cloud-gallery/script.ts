import {
    _testFinish,
    _testStart,
    BufferGeometry,
    DropzonePlugin,
    IObject3D,
    LoadingScreenPlugin,
    MaterialExtension,
    PLYLoadPlugin,
    Points,
    PointsMaterial2,
    PointsShape,
    shaderReplaceString,
    ThreeViewer,
    Vector2,
} from 'threepipe'
import {PCDLoadOptions, PCDLoadPlugin, XYZLoadPlugin} from '@threepipe/plugins-extra-importers'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'

// Real scans of the kinds people work with. PCL's sample data is on GitHub (BSD-3); Open3D's sample data is in
// GitHub releases, which don't allow other sites to load them, so it goes through a CORS proxy.
const pcl = 'https://raw.githubusercontent.com/PointCloudLibrary/data/master/'
const open3d = 'https://cors-proxy.r2cache.com/https://github.com/isl-org/open3d_downloads/releases/download/20220201-data/'

type ColorBy = 'file' | 'height' | 'intensity'
interface Sample {
    name: string
    about: string
    url: string
    colorBy: ColorBy
    pcdUpAxis?: PCDLoadOptions['pcdUpAxis']
    /** Extra turn around X after loading, for formats without an up axis option (PLY) */
    rotateX?: number
    /** The direction the camera looks from, at the centre; it's moved back to fit the cloud */
    view: [number, number, number]
}
const samples: Sample[] = [{
    name: 'Lidar terrain',
    about: 'Airborne lidar of a field site in UTM coordinates, Z up: 1.37 million points, 9 MB. PCL sample data (BSD-3).',
    url: pcl + 'terrain/CSite1_orig-utm.pcd', pcdUpAxis: 'z', colorBy: 'height', view: [0.3, 1, 1],
}, {
    name: 'Laser scan with intensity',
    about: 'A table scene from a tilting laser scanner, with the strength of each return: 460 thousand points. PCL sample data (BSD-3).',
    url: pcl + 'tutorials/table_scene_lms400.pcd', pcdUpAxis: 'y', colorBy: 'intensity', view: [0, 0.8, 1],
}, {
    name: 'Depth camera room',
    about: 'A room fused from depth camera frames with KinectFusion: 990 thousand points. PCL sample data (BSD-3).',
    url: pcl + 'tutorials/kinfu_large_scale/using_kinfu_large_scale_output.pcd', pcdUpAxis: '-y', colorBy: 'height', view: [0.4, 0.6, 1],
}, {
    name: 'Colour RGB-D room',
    about: 'Part of a living room from the Redwood RGB-D dataset, with colours: 196 thousand points. Open3D sample data.',
    url: open3d + 'fragment.ply', rotateX: Math.PI, colorBy: 'file', view: [0, 0.3, 1],
}, {
    name: 'Photogrammetry eagle',
    about: 'A coloured photogrammetry scan of an eagle statue: 800 thousand points, 22 MB. Open3D sample data.',
    url: open3d + 'EaglePointCloud.ply', colorBy: 'file', view: [0.3, 0.1, 1],
}]

async function init() {

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        renderScale: 'auto',
        msaa: true,
        plugins: [LoadingScreenPlugin, PLYLoadPlugin, PCDLoadPlugin, XYZLoadPlugin],
    })
    viewer.scene.setBackgroundColor('#101114')

    const colorBy = createColorByExtension(() => viewer.setDirty())
    const state = {
        sample: 0,
        points: 0,
        memory: 0,
        loadTime: 0,
        hasColor: false,
        hasIntensity: false,
        sizeScale: 1,
        shape: 'circle' as PointsShape,
        minPixelSize: 1,
    }
    let clouds: {points: Points, material: PointsMaterial2, size: number}[] = []

    // after a file loads (a sample, or one dropped on the page): colour it, size it, and count it
    function setup(root: IObject3D | undefined, view?: Sample['view']) {
        clouds = []
        root?.traverse((o: any) => {
            if (o.isPoints && o.material?.isPointsMaterial2) clouds.push({points: o, material: o.material, size: o.material.size})
        })
        let count = 0, bytes = 0
        state.hasColor = false
        state.hasIntensity = false
        for (const c of clouds) {
            const g = c.points.geometry as BufferGeometry
            count += g.getAttribute('position').count
            for (const name of Object.keys(g.attributes)) bytes += (g.getAttribute(name).array as ArrayLike<number> & {byteLength: number}).byteLength
            state.hasColor ||= g.hasAttribute('color')
            state.hasIntensity ||= g.hasAttribute('intensity')
            colorBy.setRanges(g)
            c.material.registerMaterialExtensions([colorBy.extension])
            c.material.size = c.size * state.sizeScale
            c.material.shape = state.shape
            c.material.minPixelSize = state.minPixelSize
            c.material.setDirty()
        }
        state.points = count
        state.memory = bytes
        if (root && view) {
            const camera = viewer.scene.mainCamera
            camera.position.set(...view)
            camera.target.set(0, 0, 0)
            camera.setDirty()
            viewer.fitToView(root, 1.3, 0)
        }
    }

    // the latest scan asked for: one picked while another downloads replaces it, and the one that finishes last doesn't win
    let request = 0
    async function loadSample(index: number) {
        const sample = samples[index]
        const token = ++request
        state.sample = index
        colorBy.set(sample.colorBy)
        const start = performance.now()
        const options = {
            autoCenter: true, autoScale: true, disposeSceneObjects: true,
            pcdUpAxis: sample.pcdUpAxis, fileExtension: sample.url.split('.').pop(),
        } as any
        // imported first, added to the scene (in place of the shown scan) only if no other scan was picked meanwhile
        const imported = await viewer.assetManager.importer.import<IObject3D>(sample.url, options)
        if (token !== request) {
            imported?.forEach(o => (o as any)?.dispose?.())
            return
        }
        const [root] = (await viewer.assetManager.loadImported(imported ?? [], options)) as (IObject3D | undefined)[]
        state.loadTime = performance.now() - start
        if (root && sample.rotateX) {
            // turn the clouds themselves and centre them again (the root was moved to centre them as they were)
            root.traverse((o: any) => {
                if (!o.isPoints) return
                o.geometry.rotateX(sample.rotateX)
                o.geometry.center()
            })
            root.position.set(0, 0, 0)
            root.setDirty?.()
        }
        setup(root, sample.view)
        about.textContent = sample.about
    }

    // drop your own point cloud (pcd, ply, xyz) on the page
    const dropzone = viewer.addPluginSync(new DropzonePlugin({
        allowedExtensions: ['pcd', 'ply', 'xyz'],
        addOptions: {autoCenter: true, autoScale: true, disposeSceneObjects: true},
    }))
    dropzone.addEventListener('drop', ({assets}) => {
        const root = assets?.find(a => (a as IObject3D)?.isObject3D) as IObject3D | undefined
        state.loadTime = 0
        setup(root, [0, 0.4, 1])
        about.textContent = 'Your file.'
    })

    const forEachMaterial = (f: (m: PointsMaterial2, size: number) => void) => clouds.forEach(c => {f(c.material, c.size); c.material.setDirty()})
    const number = (n: number) => n >= 1e6 ? (n / 1e6).toFixed(2) + ' million' : n >= 1e3 ? Math.round(n / 1e3) + ' thousand' : String(n)
    const settings = {
        get sample() {return state.sample},
        set sample(v: number) {loadSample(v)},
        get colorBy() {return colorBy.mode},
        set colorBy(v: ColorBy) {colorBy.set(v)},
        get size() {return state.sizeScale},
        set size(v: number) {state.sizeScale = v; forEachMaterial((m, size) => m.size = size * v)},
        get shape() {return state.shape},
        set shape(v: PointsShape) {state.shape = v; forEachMaterial(m => m.shape = v)},
        get minPixelSize() {return state.minPixelSize},
        set minPixelSize(v: number) {state.minPixelSize = v; forEachMaterial(m => m.minPixelSize = v)},
        get autoRotate() {return !!controls?.autoRotate},
        set autoRotate(v: boolean) {if (controls) controls.autoRotate = v},
    }
    const controls = viewer.scene.mainCamera.controls as {autoRotate?: boolean} | undefined

    const about = document.createElement('p')
    about.className = 'example-card-text'
    createExampleCard(viewer, {
        description: [
            'Point clouds as people get them: airborne lidar, a laser scanner with intensity, a depth camera room, an RGB-D room with colours and a photogrammetry scan, from 200 thousand to 1.4 million points. Each loads as Points with a PointsMaterial2, sized from its own point spacing.',
            'Colour by height or intensity is a small material extension (the Turbo colour map). Drop your own .pcd, .ply or .xyz file on the page.',
        ],
        actions: [
            {type: 'dropdown', label: 'Scan', icon: 'scan', property: [settings, 'sample'], children: samples.map((s, i) => ({label: s.name, value: i}))},
            {type: 'monitor', label: 'Points', getValue: () => number(state.points)},
            {type: 'monitor', label: 'Memory', getValue: () => (state.memory / 1e6).toFixed(1) + ' MB'},
            {type: 'monitor', label: 'Load time (download and parse)', getValue: () => state.loadTime ? (state.loadTime / 1000).toFixed(1) + ' s' : '–'},
            {type: 'dropdown', label: 'Colour by', icon: 'palette', property: [settings, 'colorBy'], children: [
                {label: 'File colours', value: 'file'}, {label: 'Height', value: 'height'}, {label: 'Intensity', value: 'intensity'},
            ]},
            {type: 'slider', label: 'Point size ×', property: [settings, 'size'], bounds: [0.25, 4], stepSize: 0.05},
            {type: 'slider', label: 'Min pixels', property: [settings, 'minPixelSize'], bounds: [0, 6], stepSize: 0.5},
            {type: 'dropdown', label: 'Shape', icon: 'shapes', property: [settings, 'shape'], children: ['circle', 'square'].map(label => ({label}))},
            {type: 'checkbox', label: 'Auto rotate', icon: 'rotate-3d', property: [settings, 'autoRotate']},
        ],
        content: about,
    })

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    ui.setupPluginUi(DropzonePlugin)

    // the coloured room first: the lidar terrain is the scan in lidar-scan-reveal
    await loadSample(3)

}

/**
 * A material extension for PointsMaterial2 that colours points by their height (Y, after the loader turned the cloud
 * upright) or by an `intensity` attribute (laser scanners), through the Turbo colour map. `'file'` leaves the colours
 * as they are. The ranges are the 2nd to 98th percentile of the geometry's heights and intensities, so a few outliers
 * don't squash the rest into one colour.
 */
function createColorByExtension(onChange: () => void) {
    const modes: ColorBy[] = ['file', 'height', 'intensity']
    let mode: ColorBy = 'file'
    const uniforms = {
        colorByHeight: {value: new Vector2(0, 1)},
        colorByIntensity: {value: new Vector2(0, 1)},
    }
    const extension: MaterialExtension = {
        isCompatible: (material) => !!(material as any).isPointsMaterial2,
        extraUniforms: uniforms,
        extraDefines: {COLOR_BY: () => modes.indexOf(mode)},
        computeCacheKey: () => 'colorBy',
        parsVertexSnippet: `
            uniform vec2 colorByHeight;
            uniform vec2 colorByIntensity;
            varying float vColorBy;
            #if COLOR_BY == 2
                attribute float intensity;
            #endif
        `,
        parsFragmentSnippet: `
            varying float vColorBy;
            // Turbo colour map, polynomial fit by Google (Apache-2.0): https://gist.github.com/mikhailov-work/0d177465a8151eb6ede1768d51d476c7
            vec3 turbo( float x ) {
                const vec4 kRedVec4 = vec4( 0.13572138, 4.61539260, - 42.66032258, 132.13108234 );
                const vec4 kGreenVec4 = vec4( 0.09140261, 2.19418839, 4.84296658, - 14.18503333 );
                const vec4 kBlueVec4 = vec4( 0.10667330, 12.64194608, - 60.58204836, 110.36276771 );
                const vec2 kRedVec2 = vec2( - 152.94239396, 59.28637943 );
                const vec2 kGreenVec2 = vec2( 4.27729857, 2.82956604 );
                const vec2 kBlueVec2 = vec2( - 89.90310912, 27.34824973 );
                x = clamp( x, 0.0, 1.0 );
                vec4 v4 = vec4( 1.0, x, x * x, x * x * x );
                vec2 v2 = v4.zw * v4.z;
                return vec3( dot( v4, kRedVec4 ) + dot( v2, kRedVec2 ), dot( v4, kGreenVec4 ) + dot( v2, kGreenVec2 ), dot( v4, kBlueVec4 ) + dot( v2, kBlueVec2 ) );
            }
            // sRGB to linear (the map's colours are sRGB; the shader works in linear colours)
            vec3 colorBySRGBToLinear( vec3 c ) {
                c = clamp( c, 0.0, 1.0 );
                return mix( pow( c * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), c * 0.0773993808, vec3( lessThanEqual( c, vec3( 0.04045 ) ) ) );
            }
        `,
        shaderExtender: (shader) => {
            shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <project_vertex>', `
                #if COLOR_BY == 1
                    vColorBy = ( transformed.y - colorByHeight.x ) / max( colorByHeight.y - colorByHeight.x, 1e-6 );
                #elif COLOR_BY == 2
                    vColorBy = ( intensity - colorByIntensity.x ) / max( colorByIntensity.y - colorByIntensity.x, 1e-6 );
                #else
                    vColorBy = 0.0;
                #endif
            `, {prepend: true})
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, 'outgoingLight = diffuseColor.rgb;', `
                #if COLOR_BY > 0
                    diffuseColor.rgb = colorBySRGBToLinear( turbo( vColorBy ) );
                #endif
            `, {prepend: true})
        },
    }
    return {
        extension,
        get mode() {return mode},
        set(value: ColorBy) {
            if (mode === value) return
            mode = value
            extension.setDirty?.() // recompiles the materials with the new COLOR_BY
            onChange()
        },
        setRanges(geometry: BufferGeometry) {
            percentiles(geometry.getAttribute('position'), 1, uniforms.colorByHeight.value)
            const intensity = geometry.getAttribute('intensity')
            if (intensity) percentiles(intensity, 0, uniforms.colorByIntensity.value)
        },
    }
}

/** The 2nd and 98th percentile of one component of an attribute, from a sample of 20 thousand values */
function percentiles(attribute: {count: number, getComponent(i: number, c: number): number}, component: number, target: Vector2) {
    const values: number[] = []
    const step = Math.max(1, Math.floor(attribute.count / 20000))
    for (let i = 0; i < attribute.count; i += step) values.push(attribute.getComponent(i, component))
    values.sort((a, b) => a - b)
    target.set(values[Math.floor(values.length * 0.02)] ?? 0, values[Math.floor(values.length * 0.98)] ?? 1)
}

_testStart()
init().finally(_testFinish)
