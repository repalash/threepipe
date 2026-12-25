import {_testFinish, _testStart, IObject3D, LoadingScreenPlugin, ThreeViewer} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'

async function init() {

    const viewer = new ThreeViewer({
        renderScale: 'auto',
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    })

    // The look of the logo, and what to change in it. Without a preset, it is the one that fits the background of the scene.
    // All of them are in the Preset dropdown
    const loadingScreen = viewer.addPluginSync(new LoadingScreenPlugin({
        preset: 'Holographic',
        colors: ['#ff2d78', '#ff8a00', '#ffd500'], // one to three
        logoMode: '3d', // or 2d, or auto
    }))
    loadingScreen.loadingTextHeader = 'Loading Helmet 3D Model'
    loadingScreen.errorTextHeader = 'Error Loading Helmet 3D Model'
    loadingScreen.showFileNames = true
    loadingScreen.showProcessStates = true
    loadingScreen.showProgress = true
    loadingScreen.backgroundOpacity = 0.9 // 0-1
    loadingScreen.backgroundBlur = 28 // px

    // The other built-in loaders are in the Loader dropdown: Progress bar, Spinner 1, Progress ring, Race track, Handwriting
    // loadingScreen.loader = 'Race track'

    // Your own loader: html, and css that follows --loading-progress (0 to 1)
    loadingScreen.addLoader({
        name: 'Filling text (custom)',
        html: '<div class="filling-text">HELMET</div>',
        styles: `.filling-text {
            font: 900 64px/0.75 system-ui, sans-serif;
            color: transparent;
            background: linear-gradient(to top, #1b6cff calc(var(--loading-progress) * 100%), #8884 0) text;
        }`,
    }, false) // false: add it to the dropdown, do not select it

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    await viewer.load<IObject3D>('https://samples.threepipe.org/minimal/DamagedHelmet/glTF/DamagedHelmet.gltf')

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin())
    // Pick a Preset or a Loader and press Toggle preview to see it run
    ui.setupPluginUi(LoadingScreenPlugin, {expanded: true})

}

_testStart()
init().finally(_testFinish)
