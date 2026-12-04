import {_testFinish, _testStart, htmlDialogWrapper, IDialogToastOptions, LoadingScreenPlugin, ThreeViewer} from 'threepipe'
import {createExampleCard, exampleAction} from '../examples-utils/example-card.js'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    msaa: true,
    plugins: [LoadingScreenPlugin],
})

async function init() {
    // The dialog of the viewer shows the toasts. The UI plugins (TweakpaneUiPlugin, BlueprintJsUiPlugin) set the HTML
    // dialog; without one, the default dialog writes a toast to the console. This example has no UI plugin, so it sets it.
    ThreeViewer.Dialog = htmlDialogWrapper

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    await viewer.load('https://samples.threepipe.org/minimal/DamagedHelmet/glTF/DamagedHelmet.gltf', {autoCenter: true, autoScale: true})

    const container = viewer.container
    const toast = (message: string, options?: IDialogToastOptions) => viewer.dialog.toast?.(message, {container, ...options})

    // An app wraps toast once to change the toasts of one source or one error. Here: the error toasts of the upload
    // actions (source: the id of the action) get a friendlier message and a Retry button that runs the same action
    // again; an offline error (what the action threw, with its code) says so.
    const base = htmlDialogWrapper
    const state = {wrap: false, top: 12}
    const setWrap = (on: boolean) => {
        ThreeViewer.Dialog = !on ? base : {...base, toast: (message, options) => {
            const source = options?.source
            if (source?.startsWith('example.upload') && options?.kind === 'error') {
                const offline = (options.error as {code?: string} | undefined)?.code === 'OFFLINE'
                message = offline ? 'You are offline. Try again when you are back.' : 'The upload did not finish.'
                options = {...options, action: {label: 'Retry', onClick: () => viewer.actions.run(source)}}
            }
            base.toast?.(message, options)
        }}
    }

    createExampleCard(viewer, {
        description: [
            'viewer.dialog.toast shows a short message in the viewer: a chip at the top centre that goes after some seconds. Point at a toast to keep it; click it to close it.',
            'An action of viewer.actions shows its error in a toast, with source (its id) and the error. Turn on "Wrap toast" to change the toasts of the upload actions with them.',
        ],
        actions: [
            {type: 'folder', label: 'Kinds', children: [
                {type: 'button', label: 'Info', icon: 'info', value: () => toast('Link copied')},
                {type: 'button', label: 'Warning', icon: 'triangle', value: () => toast('The file is large: the export takes a while', {kind: 'warn'})},
                {type: 'button', label: 'Error', icon: 'x', value: () => toast('Export failed: no write access', {kind: 'error'})},
                // an action: a button after the message; the toast stays longer (8 s)
                {type: 'button', label: 'With a button (Undo)', icon: 'undo-2', value: () => toast('Object deleted', {action: {label: 'Undo', onClick: () => toast('Restored')}})},
                // duration 0: it stays until a click
                {type: 'button', label: 'Stays until a click', icon: 'timer', value: () => toast('Click me to close', {duration: 0})},
                // at most 3 in a container: a new one takes out the oldest one without a button first
                {type: 'button', label: 'Five at once (3 stay)', icon: 'layers', value: () => {
                    for (let i = 1; i <= 5; i++) toast('Toast ' + i)
                }},
                // without a container: fixed at the top centre of the page
                {type: 'button', label: 'On the page', icon: 'maximize', value: () => viewer.dialog.toast?.('A toast on the page')},
            ]},
            {type: 'folder', label: 'Actions', children: [
                // viewer.actions shows the error of an action in a toast of the viewer (toastResults), with source and error
                exampleAction(viewer, {
                    id: 'example.upload', label: 'Upload (fails)', icon: 'arrow-up', shortcut: 'Shift+U',
                    run: async() => ({error: 'Upload failed: no server in this example'}),
                }),
                exampleAction(viewer, {
                    id: 'example.uploadOffline', label: 'Upload offline (throws)', icon: 'arrow-up', shortcut: 'Shift+O',
                    run: () => {
                        throw Object.assign(new Error('Network down'), {code: 'OFFLINE'})
                    },
                }),
                {type: 'checkbox', label: 'Wrap toast (by source and error)', icon: 'wand-sparkles', property: [state, 'wrap'], onChange: () => setWrap(state.wrap)},
            ]},
            {type: 'folder', label: 'Place and look', children: [
                // the place and the look: CSS variables of the dialog on the container (or the page)
                {type: 'slider', label: 'Top', bounds: [0, 200], stepSize: 1, property: [state, 'top'], onChange: () => container.style.setProperty('--dialog-toast-top', state.top + 'px')},
                // at the bottom: a CSS rule of the page (see index.html) moves the toasts to the bottom centre
                {type: 'button', label: 'At the bottom (on or off)', icon: 'arrow-down', value: () => {
                    document.body.classList.toggle('toasts-bottom')
                    toast(document.body.classList.contains('toasts-bottom') ? 'The toasts are at the bottom' : 'The toasts are at the top')
                }},
                {type: 'button', label: 'Dark blue toasts', icon: 'palette', value: () => container.style.setProperty('--dialog-toast-bg', '#1d3b8b')},
            ]},
        ],
    })
}

_testStart()
init().finally(_testFinish)
