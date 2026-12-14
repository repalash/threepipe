import {_testFinish, _testStart, getUrlQueryParam, IObject3D, LoadingScreenPlugin, PickingPlugin, ThreeViewer, TonemapPlugin} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {AgentSocketPlugin} from '@threepipe/plugin-agent-socket'

/**
 * Let an AI agent use a threepipe app, with `@threepipe/plugin-agent-socket`.
 *
 * On this page: click "Connect AI (copy link)" in the AI Agent folder, then paste what it copied into any agent's chat
 * (Claude, ChatGPT, a shell with curl). The agent reads and changes the same settings as the panel, renders the view
 * to see it, lists and selects objects, loads models and moves the camera. Its changes are undoable, with yours.
 *
 * The same script also runs inside an AI chat that shows MCP Apps (claude.ai), through agent-socket's app mode: there
 * the viewer starts when the person clicks Open on the app's card, in the card's view, and the scene is kept for a
 * later card.
 */

const ai = new AgentSocketPlugin({
    appId: 'threepipe-agent-socket-example',
    appDescription: 'A threepipe 3D viewer with a model: its settings, render, scene, loading and camera.',
    // The agent may run JavaScript in this page (one script per call, with the helpers as `h` and `viewer`).
    codeMode: true,
})

async function start(canvas: HTMLCanvasElement, uiContainer: HTMLElement | undefined, model: string, inChat = false) {
    const viewer = new ThreeViewer({
        canvas,
        msaa: true,
        renderScale: 'auto',
        plugins: [LoadingScreenPlugin, PickingPlugin],
    })
    viewer.addPluginSync(ai)

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true, true, uiContainer))
    if (!inChat) ui.setupPluginUi(AgentSocketPlugin) // the link door's Connect button; in a chat the agent is there already
    ui.appendChild(viewer.uiConfig)
    ui.setupPluginUi(TonemapPlugin)
    ui.setupPluginUi(PickingPlugin)

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    await viewer.load<IObject3D>(model, {autoCenter: true, autoScale: true})
    return viewer
}

const defaultModel = 'https://samples.threepipe.org/minimal/DamagedHelmet/glTF/DamagedHelmet.gltf'

async function init() {
    if ((window as any).AgentSocketLoader) {
        // Inside an AI chat: the card shows first, the viewer starts on Open, with the open tool's model_url
        await ai.connect({
            boot: async(el, options) => {
                el.innerHTML = '<div style="position:absolute;inset:0"><canvas style="width:100%;height:100%;display:block"></canvas></div><div style="position:absolute;top:0;right:0;max-height:100%;overflow:auto"></div>'
                const [canvasBox, uiBox] = Array.from(el.children) as HTMLElement[]
                await start(canvasBox.firstElementChild as HTMLCanvasElement, uiBox, typeof options.model_url === 'string' && options.model_url ? options.model_url : defaultModel, true)
            },
        })
        return
    }
    const viewer = await start(document.getElementById('mcanvas') as HTMLCanvasElement, undefined, getUrlQueryParam('model') || defaultModel)
    Object.assign(window as never, {viewer, ai})
}

_testStart()
init().finally(_testFinish)
