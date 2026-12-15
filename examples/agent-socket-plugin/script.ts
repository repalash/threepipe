import {_testFinish, _testStart, getOrCall, getUrlQueryParam, UiConfigMethods} from 'threepipe'
import {AgentSocketPlugin} from '@threepipe/plugin-agent-socket'
import {EditorModeBar, TweakpaneEditorPlugin} from '@threepipe/plugin-tweakpane-editor'
import {startThreeEditor, ThreeEditor} from '../tweakpane-editor/ThreeEditor'

/**
 * Let an AI agent use the threepipe editor (the tweakpane-editor example), with `@threepipe/plugin-agent-socket`.
 *
 * On this page: the "AI Agent" mode in the mode bar has "Connect AI (copy link)"; paste what it copies into any
 * agent's chat (Claude, ChatGPT, a shell with curl). The agent reads and changes the settings of every plugin of the
 * editor, renders the view to see it, lists and selects objects, loads models and moves the camera. Its changes are
 * undoable, with yours.
 *
 * The same script also runs inside an AI chat that shows MCP Apps (claude.ai), through agent-socket's app mode
 * (chat-app.ts): there the editor starts when the person clicks Open on the app's card, in the card's view, and the
 * scene is kept for a later card.
 */

const ai = new AgentSocketPlugin({
    appId: 'threepipe-agent-socket-example',
    appDescription: 'The threepipe editor with a model: the settings of every plugin, render, scene, loading and camera.',
    // The agent may run JavaScript in this page (one script per call, with the helpers as `h`, `viewer` and `THREE`).
    codeMode: true,
    agentsMd: `## The editor

- Modes: the editor shows one mode's settings at a time (\`mode()\` lists them; \`mode(name)\` switches, as the mode
  bar does). \`outline()\` shows the current mode; \`find()\` searches every mode and marks the others' settings hidden.
  \`set()\` works on any of them, shown or not.
- Common settings: \`viewer/scene/background-color\`, \`viewer/scene/environment-intensity\`,
  \`viewer/rendering/shadow-map-type\`, \`ground-plane-contact-shadows/visible\`, \`tonemapping/exposure\`,
  \`tonemapping/saturation\`, \`bloom-plugin/bloom-pass/intensity\` (and \`threshold\`, \`radius\`). Check a path
  with \`find()\` first: the plugins of an app decide them.
- Shapes with parameters (box, sphere, cylinder, torus, text...): \`viewer.getPlugin('GeometryGeneratorPlugin')
  .generateObject(type, params)\` makes a mesh (not in the scene yet: \`h.add()\` it). The types are the keys of the
  plugin's \`generators\`; a mesh's parameters are in \`mesh.geometry.userData.generationParams\`.`,
})

const defaultModel = 'https://samples.threepipe.org/minimal/DamagedHelmet/glTF/DamagedHelmet.gltf'

// The editor shows the settings of one mode at a time (the mode bar): the folders of the other modes are hidden, so the
// agent's outline() and find() leave them out. This helper lists the modes and switches them, as the mode bar does.
ai.agent.addHelper({
    name: 'mode',
    signature: 'mode(name?: string): string',
    description: 'The editor shows the settings of one mode at a time (Viewer, Interaction, Post-processing, Export, ...): outline() shows the current mode\'s folders, find() searches all of them (the other modes\' settings marked hidden; set() works on them too). Without a name: the modes and their folders, the current one marked. With a name: switches the editor to it, as the mode bar does, and lists its folders.',
}, (name?: string) => {
    const viewer = (window as any).viewer as ThreeEditor | undefined
    const editor = viewer?.getPlugin(TweakpaneEditorPlugin)
    if (!viewer || !editor) throw new Error('the editor is not ready yet')
    const folders = (i: number) => editor.modePlugins[i].map(p => viewer.getPlugin(p)?.uiConfig).filter(c => !!c)
    const shown = (i: number) => folders(i).some(c => !getOrCall(c!.hidden, c))
    if (name !== undefined) {
        const i = editor.modeKeys.findIndex(k => k.toLowerCase() === String(name).toLowerCase())
        if (i < 0) throw new Error(`no mode "${name}": ${editor.modeKeys.join(', ')}`)
        editor.setSelectedMode(i)
    }
    return editor.modeKeys.map((k, i) => `${shown(i) ? '* ' : '  '}${k}: ${folders(i).map(c => UiConfigMethods.GetLabel(c!)).join(', ')}`).join('\n')
})

function start(canvas: HTMLCanvasElement, model: string, inChat: boolean) {
    return startThreeEditor({
        canvas, model,
        beforeInit: (viewer: ThreeEditor) => {
            viewer.editorPlugins.push(ai)
            // the link door's Connect button, in its own mode; in a chat the agent is there already
            if (!inChat) {
                viewer.editorModes['AI Agent'] = [AgentSocketPlugin]
                EditorModeBar.Looks['AI Agent'] = {color: '#d97757', icon: '<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2.5v3M10 14.5v3M2.5 10h3M14.5 10h3M4.7 4.7l2.1 2.1M13.2 13.2l2.1 2.1M4.7 15.3l2.1-2.1M13.2 6.8l2.1-2.1"/></svg>'}
            }
        },
    })
}

async function init() {
    if ((window as any).AgentSocketLoader) {
        // Inside an AI chat: the card shows first, the editor starts on Open, with the open tool's model_url
        await ai.connect({
            boot: async(el, options) => {
                el.innerHTML = '<div id="canvas-container"><canvas id="mcanvas"></canvas></div>'
                const model = typeof options.model_url === 'string' && options.model_url ? options.model_url : defaultModel
                const viewer = await start(el.querySelector('canvas')!, model, true)
                Object.assign(window as never, {viewer, ai})
            },
        })
        return
    }
    const viewer = await start(document.getElementById('mcanvas') as HTMLCanvasElement, getUrlQueryParam('model') || getUrlQueryParam('m') || defaultModel, false)
    Object.assign(window as never, {viewer, ai})
}

_testStart()
init().finally(_testFinish)
