import {_testFinish, _testStart, type IObject3D, LoadingScreenPlugin, ProgressivePlugin, SSAAPlugin, ThreeViewer, type UiObjectConfig} from 'threepipe'
import {type CharacterComponent, CharacterPlugin} from '@threepipe/plugin-character'
import {AreaLightShadowPlugin, PortraitCameraPlugin, SoftboxPlugin} from '@threepipe/webgi-plugins'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {portraitStudio} from '../examples-utils/portrait-studio.js'

// A person from a GLB that Face Maker saved: skin, eyes, strands of hair and expressions, without what made it.
// Head mesh and skin: "nobody" by Ediz Ege Mercan (MIT, https://github.com/EddizEge/nobody). How heads and expressions
// differ: GNM by Google (Apache 2.0, https://github.com/google/gnm)
const PERSON = new URLSearchParams(location.search).get('file') ?? 'https://files.threepipe.org/b/threepipe/pr-468/person.glb'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    msaa: true, rgbm: false, tonemap: false, maxQueuedFrames: 2,
    plugins: [LoadingScreenPlugin, new ProgressivePlugin(64), SSAAPlugin, AreaLightShadowPlugin, SoftboxPlugin, CharacterPlugin, new PortraitCameraPlugin(1.85)],
})

async function init() {
    const studio = portraitStudio(viewer, viewer.getPlugin(PortraitCameraPlugin)!), ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    let person!: CharacterComponent
    const head = {yaw: -7, nod: 5}, turn = () => person.turn(head.yaw, head.nod)
    studio.focusOn(() => person?.rig?.eyes as any)

    const slider = (label: string, min: number, max: number, get: () => number, set: (v: number) => void) => ({type: 'slider', label, bounds: [min, max], getValue: get, setValue: set})
    const panel: UiObjectConfig = {
        type: 'folder', label: 'Character', expanded: true, children: [
            // each character has its own expressions
            {type: 'folder', label: 'Expression', expanded: true, children: [
                () => person?.expressions.map(name => slider(name, 0, 1, () => person.expression[name] ?? 0, v => person.setExpression({[name]: v}))),
            ]},
            {type: 'checkbox', label: 'Blinks', getValue: () => person?.blinking ?? false, setValue: (v: boolean) => { person.blinking = v }},
            {type: 'dropdown', label: 'Looks', getValue: () => person?.gaze ?? 'camera', setValue: (v: any) => { person.gaze = v }, children: [{label: 'at you', value: 'camera'}, {label: 'ahead', value: 'ahead'}]},
            slider('Head turns too', 0, 1, () => person?.headShare ?? 0, v => { person.headShare = v }),
            slider('Turn', -35, 35, () => head.yaw, v => { head.yaw = v; turn() }), slider('Nod', -20, 20, () => head.nod, v => { head.nod = v; turn() }),
            {type: 'button', label: 'Open a GLB of Face Maker', value: () => {
                const input = document.createElement('input')
                input.type = 'file'
                input.accept = '.glb'
                input.onchange = () => { if (input.files?.[0]) open(input.files[0]).catch(async e => viewer.dialog.alert(e.message)) }
                input.click()
            }},
            studio.lightUi, studio.cameraUi,
        ] as any,
    }

    const open = async(file: string | File) => {
        const object = await viewer.load<IObject3D>(file, {autoCenter: false, autoScale: false}), character = CharacterPlugin.Get(object)
        if (!character) {
            object?.dispose?.(true)
            throw new Error('There is no character in this file')
        }
        person?.object.dispose?.(true)
        person = character
        person.gaze = 'camera'
        turn()
        panel.uiRefresh?.(true)
        ;(window as any).person = person
    }
    await open(PERSON)
    ui.appendChild(panel)
}

_testStart()
init().finally(_testFinish)
