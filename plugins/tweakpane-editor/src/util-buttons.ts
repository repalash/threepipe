import {
    CameraViewPlugin,
    Class,
    createDiv,
    downloadBlob,
    formatShortcut,
    FullScreenPlugin,
    IViewerPlugin,
    PickingPlugin,
    PivotControlsPlugin,
    PivotEditPlugin,
    shortcutsOf,
    ThreeViewer,
} from 'threepipe'
// a type only: with a threepipe that has no PathToolPlugin the editor still loads, with no Pen button
import type {PathToolPlugin} from 'threepipe'
import {
    autoRotateCC,
    collapse,
    download,
    expand,
    focus,
    loopCamViews,
    penTool,
    pivotEdit,
    playIcon,
    resetSettings,
    snapshot,
    trash,
} from './icons'
import tippy, {createSingleton} from 'tippy.js'

interface UtilButton {
    id: string
    icon: string
    tooltip: string
    /** A click flips the selected look of the button */
    toggle?: boolean
    /** The button shows only when this is true (at the setup) */
    available?: () => boolean
    /** The selected look follows a state, not the clicks: `active` is read when `listen` calls back */
    state?: {active: () => boolean, listen: (refresh: () => void) => void}
    onclick: () => Promise<void>
}

/** The key of an action now, like ` (Shift+P)`, or empty */
function keyOf(viewer: ThreeViewer, id: string) {
    const key = shortcutsOf(viewer.actions.shortcutOf(id))[0]
    return key ? ` (${formatShortcut(key)})` : ''
}

export function createUtilButtons(viewer: ThreeViewer, allPlugins: Class<IViewerPlugin>[]): UtilButton[] {
    const paths = viewer.getPlugin<PathToolPlugin>('PathToolPlugin')
    return [
        {
            id: 'reset-settings',
            icon: resetSettings,
            tooltip: 'Reset All Settings',
            onclick: async() => {
                if (!await viewer.dialog.confirm('Reset settings: Are you sure you want to reset all plugin settings?')) return
                const ps = allPlugins.map(p => viewer.getPlugin(p)!)
                for (const p of ps) {
                    await (p as any)?.resetDefaults?.() // set in TweakpaneUiPlugin
                }
            },
        },
        {
            id: 'clear-scene',
            icon: trash,
            tooltip: 'Clear Scene',
            onclick: async() => {
                if (!await viewer.dialog.confirm('Clear scene: Are you sure you want to clear the scene?')) return
                viewer.scene.disposeSceneModels()
            },
        },
        {
            id: 'fit-scene',
            icon: focus,
            tooltip: 'Fit Object/Scene',
            onclick: async() => {
                await viewer.fitToView(viewer.getPlugin(PickingPlugin)?.getSelectedObject() || undefined)
            },
        },
        {
            id: 'loop-cam-views',
            icon: loopCamViews,
            tooltip: 'Loop Camera Views',
            toggle: true,
            onclick: async() => {
                if (!viewer.getPlugin(CameraViewPlugin)) return
                viewer.getPlugin(CameraViewPlugin)!.viewLooping = !viewer.getPlugin(CameraViewPlugin)!.viewLooping
            },
        },
        {
            id: 'play-animations',
            icon: playIcon,
            tooltip: 'Animations',
            toggle: true,
            onclick: async() => {
                if (viewer.timeline.running) {
                    viewer.timeline.reset()
                    viewer.timeline.stop()
                } else {
                    viewer.timeline.reset()
                    viewer.timeline.start()
                }
            },
        },
        {
            id: 'auto-rotate-cc',
            icon: autoRotateCC,
            tooltip: 'Auto rotate',
            toggle: true,
            onclick: async() => {
                const controls = viewer.scene.mainCamera.controls
                if (controls?.autoRotate === undefined) return
                controls.autoRotate = !controls.autoRotate
            },
        },
        {
            id: 'pivot-controls',
            icon: pivotEdit,
            tooltip: 'Pivot Controls',
            toggle: true,
            onclick: async() => {
                const pcp = viewer.getPlugin(PivotControlsPlugin)
                if (!pcp) return
                pcp.enabled = !pcp.enabled
                // Also toggle PivotEditPlugin visibility with controls
                const pep = viewer.getPlugin(PivotEditPlugin)
                if (pep) pep.enabled = pcp.enabled
            },
        },
        {
            // the pen of the path tool: draw a new path; while the pen is on, done; while a path is edited, the pen on
            id: 'path-pen',
            icon: penTool,
            tooltip: 'Pen: draw a path' + keyOf(viewer, 'pathTool.draw'),
            available: () => !!paths,
            state: {
                active: () => !!paths?.pen,
                listen: refresh => paths?.addEventListener('stateChange', refresh),
            },
            onclick: async() => {
                if (!paths) return
                await viewer.actions.run(!paths.active ? 'pathTool.draw' : paths.pen ? 'pathTool.done' : 'pathTool.pen')
            },
        },
        {
            id: 'snapshot',
            icon: snapshot,
            tooltip: 'Capture Snapshot',
            onclick: async() => {
                const image = await viewer.getScreenshotBlob({mimeType: 'image/png'})
                image && downloadBlob(image, 'screenshot.png')
                // todo use this for waitForProgressive
                // const s = viewer.getPlugin(CanvasSnipperPlugin)
                // if (!s) {
                //     viewer.console.error('CanvasSnipperPlugin not added')
                //     return
                // }
                // await s.downloadSnapshot()
            },
        },
        {
            id: 'glb-export',
            icon: download,
            tooltip: 'Export GLB',
            onclick: async() => {
                const glb = await viewer.exportScene()
                glb && downloadBlob(glb, 'scene.glb')
                // todo use this for all export settings
                // const exporter = viewer.getPlugin(AssetExporterPlugin)
                // if (!exporter) {
                //     viewer.console.error('AssetExporterPlugin not added')
                //     return
                // }
                // await exporter?.downloadSceneGlb()
            },
        },
    ]
}


export function setupFullscreenButton(viewer: ThreeViewer) {
    const fullScreenButton = createDiv({
        innerHTML: expand,
        id: 'fsToggle',
        classList: ['round-button'],
        addToBody: false,
    })
    fullScreenButton.dataset.tippyContent = 'Full-Screen'
    viewer.getPlugin(FullScreenPlugin)?.addEventListener('enter', () => {
        fullScreenButton.innerHTML = collapse
        fullScreenButton.dataset.tippyContent = 'Exit Full-Screen'
    })
    viewer.getPlugin(FullScreenPlugin)?.addEventListener('exit', () => {
        fullScreenButton.innerHTML = expand
        fullScreenButton.dataset.tippyContent = 'Full-Screen'
    })
    fullScreenButton.onclick = () => {
        viewer.getPlugin(FullScreenPlugin)?.toggle(viewer.container)
    }
    viewer.container.appendChild(fullScreenButton)
    tippy(fullScreenButton, {
        placement: 'left',
    })
}

export function setupUtilButtonsBar(viewer: ThreeViewer, allPlugins: Class<IViewerPlugin>[]) {
    const utilButtonsContainer = createDiv({
        classList: ['button-bar', 'util-buttons-container'],
        addToBody: false,
    })
    viewer.container.appendChild(utilButtonsContainer)

    const utilButtons = createUtilButtons(viewer, allPlugins)

    for (const utilButton of utilButtons) {
        if (utilButton.available && !utilButton.available()) continue
        const button = createDiv({
            innerHTML: utilButton.icon,
            id: utilButton.id,
            classList: ['button-bar-button', 'util-button'],
            addToBody: false,
        })
        button.dataset.tippyContent = utilButton.tooltip
        button.onclick = () => {
            if (utilButton.toggle) {
                button.classList.toggle('button-bar-selected-box')
            }
            utilButton.onclick()
        }
        const state = utilButton.state
        if (state) state.listen(() => button.classList.toggle('button-bar-selected-box', state.active()))
        utilButtonsContainer.appendChild(button)
    }
    createSingleton(tippy('.util-button'), {
        moveTransition: 'transform 0.2s ease-out',
        placement: 'top',
    })
}
