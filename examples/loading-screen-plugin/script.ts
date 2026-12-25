import {_testFinish, _testStart, IObject3D, LoadingScreenPlugin, ThreeViewer} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'

async function init() {

    const viewer = new ThreeViewer({
        renderScale: 'auto',
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    })

    const loadingScreen = viewer.addPluginSync(new LoadingScreenPlugin())
    loadingScreen.loadingTextHeader = 'Loading Helmet 3D Model'
    loadingScreen.errorTextHeader = 'Error Loading Helmet 3D Model'
    loadingScreen.showFileNames = true
    loadingScreen.showProcessStates = true
    loadingScreen.showProgress = true
    loadingScreen.backgroundOpacity = 0.4 // 0-1
    loadingScreen.backgroundBlur = 28 // px

    // The built-in loaders, in the Loader dropdown: Progress bar (the default), Spinner 1, Progress ring, Race track, Handwriting
    loadingScreen.loader = 'Race track'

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
    // Pick a Loader and press Toggle preview to see it run
    ui.setupPluginUi(LoadingScreenPlugin, {expanded: true})

}

_testStart()
init().finally(_testFinish)
