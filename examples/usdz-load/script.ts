import {
    _testFinish,
    _testStart,
    DropzonePlugin,
    IObject3D,
    LoadingScreenPlugin,
    ThreeViewer,
    USDZLoadPlugin,
} from 'threepipe'
import {createExampleCard} from '../examples-utils/example-card.js'
import {modelStats} from '../examples-utils/model-stats.js'
import {arrange, frame, setupStage} from '../examples-utils/stage.js'

// Apollo 11, scanned by the Smithsonian's National Air and Space Museum (CC0): the museum's AR downloads, .usdz files
// whose root layer is binary USD (USDC), as Houdini, Omniverse and most USD tools write them
const base = 'https://samples.threepipe.org/loaders/usdz/'
const models = [
    {name: 'Crew hatch', file: 'smithsonian-apollo-11-hatch.usdz'},
    {name: 'Command module, inside', file: 'smithsonian-apollo-11-command-module-interior.usdz'},
]

async function init() {

    const viewer = new ThreeViewer({
        renderScale: 'auto',
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        dropzone: {
            allowedExtensions: ['usdz', 'usda', 'usdc', 'usd', 'hdr', 'exr'],
            addOptions: {disposeSceneObjects: true, autoSetEnvironment: true},
        },
        plugins: [new LoadingScreenPlugin({preset: 'Gold', colors: ['#d08a4f']}), USDZLoadPlugin],
    })
    setupStage(viewer, {background: '#1d1f24', shadow: '#000000'})

    const loadStart = performance.now()
    const [, ...loaded] = await Promise.all([
        viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr'),
        ...models.map(async m => viewer.load<IObject3D>(base + m.file, {autoCenter: false, autoScale: false})),
    ])
    const loadMs = Math.round(performance.now() - loadStart)

    loaded.forEach((o, i) => {
        if (!o) return
        o.name = models[i].name
        o.rotation.y = -0.6 // a three-quarter view
    })
    arrange(loaded, {size: 1.4, gap: 0.5})

    const state = {spin: !window.TESTING, focus: 'Both'} // still in the screenshot tests
    viewer.addEventListener('preFrame', (e: any) => {
        if (!state.spin) return
        loaded.forEach(o => o && (o.rotation.y += 0.0003 * (e.deltaTime ?? 16)))
        viewer.setDirty()
    })

    viewer.scene.mainCamera.position.set(0, 1.4, 3.4)
    viewer.scene.mainCamera.target.set(0, 0.6, 0)
    viewer.scene.mainCamera.setDirty()
    frame(viewer, 1.05)

    const stats = modelStats(viewer)
    const credit = document.createElement('p')
    credit.className = 'usdz-credit'
    credit.innerHTML = 'Smithsonian National Air and Space Museum, CC0. <a href="https://samples.threepipe.org/loaders/usdz/CREDITS.md" target="_blank" rel="noopener">Sources</a>'
    createExampleCard(viewer, {
        description: [
            'USDZLoadPlugin loads USD files: .usdz, .usdc (binary), .usda (text) and .usd. Two pieces of Apollo 11 scanned at the Smithsonian\'s National Air and Space Museum: the crew hatch, and the command module Columbia cut open to show its inside.',
            'Both are the museum\'s AR downloads: .usdz files whose root layer is binary USD (USDC), as Houdini, Omniverse and most USD tools write them. Drop your own .usdz, .usdc or .usda.',
        ],
        actions: [
            {
                type: 'dropdown', label: 'Look at', icon: 'eye',
                children: ['Both', ...models.map(m => m.name)].map(label => ({label, value: label})),
                getValue: () => state.focus,
                setValue: (name: string) => {
                    state.focus = name
                    const o = loaded.find(l => l?.name === name)
                    if (o) viewer.fitToView(o, 1.6, 800)
                    else frame(viewer, 1.05)
                },
            },
            {type: 'checkbox', label: 'Turntable', icon: 'rotate-ccw', getValue: () => state.spin, setValue: (v: boolean) => state.spin = v},
            {type: 'button', label: 'Open file…', icon: 'file-code', value: () => viewer.getPlugin(DropzonePlugin)?.promptForFile()},
            {type: 'monitor', label: 'Meshes', getValue: () => stats.meshes.toLocaleString()},
            {type: 'monitor', label: 'Triangles', getValue: () => stats.triangles.toLocaleString()},
            {type: 'monitor', label: 'Load time', getValue: () => `${(loadMs / 1000).toFixed(1)} s`},
        ],
        content: credit,
    })

}

_testStart()
init().finally(_testFinish)
