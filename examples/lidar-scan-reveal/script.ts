import {
    _testFinish,
    _testStart,
    AdditiveBlending,
    DoubleSide,
    IObject3D,
    LoadingScreenPlugin,
    MaterialExtension,
    Mesh,
    PlaneGeometry,
    Points,
    PointsMaterial2,
    shaderReplaceString,
    ThreeViewer,
    UnlitMaterial,
    Vector2,
} from 'threepipe'
import {PCDLoadPlugin} from '@threepipe/plugins-extra-importers'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'

// Airborne lidar of a field site from PCL's sample data (BSD-3): 1.37 million points, Z up
const terrainUrl = 'https://raw.githubusercontent.com/PointCloudLibrary/data/master/terrain/CSite1_orig-utm.pcd'

async function init() {

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        renderScale: 'auto',
        msaa: true,
        plugins: [LoadingScreenPlugin, PCDLoadPlugin],
    })
    viewer.scene.setBackgroundColor('#07080b')

    const scan = createScanExtension()
    const root = await viewer.load<IObject3D>(terrainUrl, {autoCenter: true, autoScale: true, pcdUpAxis: 'z'} as any)
    let points: Points | undefined
    root?.traverse((o: any) => {if (o.isPoints) points = o})
    if (!points) return
    const material = points.material as PointsMaterial2
    const geometry = points.geometry
    geometry.computeBoundingBox()
    const box = geometry.boundingBox!
    scan.setHeights(geometry)
    material.registerMaterialExtensions([scan.extension])
    material.minPixelSize = 1
    material.setDirty()

    // framed before the light sheet is added below, which would make the bounds bigger
    const camera = viewer.scene.mainCamera
    camera.position.set(-0.5, 1.3, 1)
    camera.target.set(0, 0, 0)
    camera.setDirty()
    await viewer.fitToView(root, 1.4, 0)

    // the scanner's sheet of laser light, at the front of the scan, in the cloud's own units (a child of the points)
    const length = box.max.x - box.min.x
    const sheet = new Mesh(
        new PlaneGeometry(1, 1),
        new UnlitMaterial({color: '#5ff2ff', transparent: true, opacity: 0.05, blending: AdditiveBlending, depthWrite: false, side: DoubleSide}),
    )
    sheet.rotation.y = Math.PI / 2 // facing along X, the direction of the scan
    const sheetHeight = (box.max.y - box.min.y) + length * 0.08
    sheet.scale.set(box.max.z - box.min.z, sheetHeight, 1)
    sheet.position.set(box.min.x, box.min.y + sheetHeight / 2, (box.min.z + box.max.z) / 2)
    points.add(sheet)

    const state = {
        playing: !window.TESTING, // still in the tests, part way through, for their screenshots
        progress: window.TESTING ? 0.6 : 0, // 0 to 1 across the terrain, then a short pause
        seconds: 8,
        beam: 0.04, // the width of the glowing band, as a part of the terrain's length
        loop: true,
    }
    const apply = () => {
        const front = box.min.x + Math.min(state.progress, 1) * length * 1.02
        scan.uniforms.scanFront.value = front
        scan.uniforms.scanBeam.value = Math.max(state.beam * length, 1e-6)
        sheet.position.x = front
        sheet.visible = state.progress < 1
        viewer.setDirty()
    }
    apply()
    viewer.addEventListener('preFrame', (ev) => {
        if (!state.playing) return
        state.progress += (ev.deltaTime ?? 16) / 1000 / state.seconds
        if (state.progress > 1.25) { // a quarter of a pass to look at the result
            if (state.loop) state.progress = 0
            else {
                state.progress = 1
                state.playing = false
            }
        }
        apply()
    })

    const settings = {
        get playing() {return state.playing},
        set playing(v: boolean) {state.playing = v},
        get seconds() {return state.seconds},
        set seconds(v: number) {state.seconds = v},
        get beam() {return state.beam * 100},
        set beam(v: number) {state.beam = v / 100; apply()},
        get loop() {return state.loop},
        set loop(v: boolean) {state.loop = v},
        get progress() {return Math.min(state.progress, 1) * 100},
        set progress(v: number) {state.progress = v / 100; apply()},
    }
    createExampleCard(viewer, {
        description: [
            'An airborne lidar survey (1.37 million points) appears as the scanner passes over it: points ahead of the beam are hidden, points under it glow, and the rest are coloured by height.',
            'All of it is one material extension on PointsMaterial2 with a few uniforms, updated each frame; the 1.37 million points stay on the GPU as they are.',
        ],
        actions: [
            {type: 'checkbox', label: 'Play', icon: 'play', property: [settings, 'playing']},
            {type: 'slider', label: 'Scanned (%)', property: [settings, 'progress'], bounds: [0, 100], stepSize: 0.5},
            {type: 'slider', label: 'Seconds per pass', property: [settings, 'seconds'], bounds: [2, 30], stepSize: 0.5},
            {type: 'slider', label: 'Beam width (%)', property: [settings, 'beam'], bounds: [0.5, 15], stepSize: 0.5},
            {type: 'checkbox', label: 'Loop', icon: 'refresh-cw', property: [settings, 'loop']},
        ],
    })

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    ui.appendChild(material.uiConfig)

}

/**
 * A material extension for PointsMaterial2: points past `scanFront` (along X) are hidden, points within `scanBeam`
 * behind it glow cyan, and the rest are coloured by height with the Turbo colour map.
 */
function createScanExtension() {
    const uniforms = {
        scanFront: {value: 0},
        scanBeam: {value: 0.05},
        scanHeights: {value: new Vector2(0, 1)},
    }
    const extension: MaterialExtension = {
        isCompatible: (material) => !!(material as any).isPointsMaterial2,
        extraUniforms: uniforms,
        computeCacheKey: () => 'lidarScan',
        parsVertexSnippet: `
            uniform float scanFront;
            uniform float scanBeam;
            uniform vec2 scanHeights;
            varying float vScan;
            varying float vScanHeight;
        `,
        parsFragmentSnippet: `
            varying float vScan;
            varying float vScanHeight;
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
            vec3 scanSRGBToLinear( vec3 c ) {
                c = clamp( c, 0.0, 1.0 );
                return mix( pow( c * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), c * 0.0773993808, vec3( lessThanEqual( c, vec3( 0.04045 ) ) ) );
            }
        `,
        shaderExtender: (shader) => {
            shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <project_vertex>', `
                vScan = ( transformed.x - scanFront ) / scanBeam; // > 0: not scanned yet, -1 to 0: under the beam
                vScanHeight = ( transformed.y - scanHeights.x ) / max( scanHeights.y - scanHeights.x, 1e-6 );
            `, {prepend: true})
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#glMarker mainStart', `
                if ( vScan > 0.0 ) discard;
            `, {prepend: true})
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, 'outgoingLight = diffuseColor.rgb;', `
                float scanGlow = smoothstep( - 1.0, 0.0, vScan );
                diffuseColor.rgb = mix( scanSRGBToLinear( turbo( vScanHeight ) ), vec3( 0.5, 2.2, 2.6 ), scanGlow * scanGlow );
            `, {prepend: true})
        },
    }
    return {
        extension,
        uniforms,
        /** The 2nd and 98th percentile of the heights, so a few outliers don't squash the rest into one colour */
        setHeights(geometry: {getAttribute(name: 'position'): {count: number, getY(i: number): number}}) {
            const position = geometry.getAttribute('position')
            const values: number[] = []
            const step = Math.max(1, Math.floor(position.count / 20000))
            for (let i = 0; i < position.count; i += step) values.push(position.getY(i))
            values.sort((a, b) => a - b)
            uniforms.scanHeights.value.set(values[Math.floor(values.length * 0.02)], values[Math.floor(values.length * 0.98)])
        },
    }
}

_testStart()
init().finally(_testFinish)
