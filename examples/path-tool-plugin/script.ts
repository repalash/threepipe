import {
    _testFinish,
    _testStart,
    CatmullRomCurve3,
    CubicBezierCurve3,
    Curve,
    CurvePath3,
    formatShortcut,
    GeometryGeneratorPlugin,
    getCurveEditPoints,
    IMaterial,
    IObject3D,
    LineCurve3,
    LineMaterial2,
    LoadingScreenPlugin,
    lucideIcon,
    Object3DWidgetsPlugin,
    PathToolPlugin,
    PickingPlugin,
    shortcutsOf,
    ThreeViewer,
    UndoManagerPlugin,
    UiObjectConfig,
    Vector3,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    msaa: true,
    // Object3DWidgetsPlugin shows the points of every line (LineHelper), PickingPlugin selects a line,
    // UndoManagerPlugin makes each change of the path tool one undo step
    plugins: [new LoadingScreenPlugin({preset: 'XYZ', colors: ['#e0a52c', '#3f8cf0', '#d63a7a']}), GeometryGeneratorPlugin, Object3DWidgetsPlugin, PickingPlugin, UndoManagerPlugin],
})

async function init() {
    viewer.scene.setBackgroundColor('#2a2a2a')
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')

    const paths = viewer.addPluginSync(new PathToolPlugin({color: '#ffd23f', linewidth: 3}))
    const generator = viewer.getPlugin(GeometryGeneratorPlugin)!
    const picking = viewer.getPlugin(PickingPlugin)!

    const curveOf = (o: IObject3D) => (o.geometry?.userData.generationParams as {curve?: Curve<Vector3>} | undefined)?.curve

    const addLine = (name: string, curve: Curve<Vector3>, color: string, z: number) => {
        const obj = viewer.scene.addObject(generator.generateObject('line', {curve, segments: 120}), {autoScale: false, autoCenter: false})
        obj.name = name
        obj.position.z = z
        const material = obj.material as LineMaterial2
        material.color.set(color)
        material.linewidth = 3
        return obj
    }

    // A spline through points, above the ground. A tube follows it (see below).
    const spline = addLine('Spline', new CatmullRomCurve3([
        new Vector3(-4, 0.5, 0),
        new Vector3(-2, 1.7, 0),
        new Vector3(0, 0.2, 0),
        new Vector3(2, 1.5, 0),
        new Vector3(4, 0.5, 0),
    ]), '#00d084', -3)

    // A path of cubic Beziers on the ground, sharing the points at the joints (like the pen makes)
    const a = new Vector3(-4, 0, 0), b = new Vector3(0, 0, 0), c = new Vector3(4, 0, 0)
    const path = new CurvePath3()
    path.add(new CubicBezierCurve3(a, new Vector3(-4, 0, -1.5), new Vector3(-1.5, 0, -1.5), b))
    path.add(new CubicBezierCurve3(b, new Vector3(1.5, 0, 1.5), new Vector3(4, 0, 1.5), c))
    const bezier = addLine('Bezier Path', path, '#ff6b3d', 0)

    // A straight line: a + makes it a path of two lines
    addLine('Straight Line', new LineCurve3(new Vector3(-4, 0, 0), new Vector3(4, 0, 0)), '#4aa3ff', 3)

    // A tube (a wire) along the spline. The tool changes the curve of the line; on each change (also undo and redo) the
    // tube takes the new curve. A child of the line, so it also follows a move of the line.
    const tube = generator.generateObject('tube', {path: curveOf(spline), tubularSegments: 160, radius: 0.08, radialSegments: 12})
    tube.name = 'Wire'
    tube.userData.userSelectable = false // a click on the tube does not select it
    const tubeMaterial = tube.material as IMaterial
    tubeMaterial.color?.set('#d4af37')
    tubeMaterial.roughness = 0.25
    tubeMaterial.metalness = 1
    spline.add(tube)
    paths.addEventListener('pointChange', ({object}) => {
        if (object !== spline) return
        generator.updateGeometry(tube.geometry!, {path: curveOf(spline)})
    })

    viewer.scene.mainCamera.position.set(0, 7, 10)
    if (innerWidth < innerHeight) viewer.scene.mainCamera.position.multiplyScalar(1.8) // a phone: farther, so the paths fit
    viewer.scene.mainCamera.target.set(0, 0, 0)
    viewer.scene.mainCamera.setDirty()

    setupToolbar(paths)
    paths.edit(bezier)

    // The settings of the tool and a list of the paths in the scene: a click on one selects and edits it
    const ui = viewer.addPluginSync(new TweakpaneUiPlugin())
    const lines = () => viewer.scene.modelRoot.children.filter(o => paths.canEdit(o))
    const pathList: UiObjectConfig = {
        type: 'folder',
        label: 'Paths',
        expanded: true,
        children: [() => lines().map(o => ({
            type: 'button',
            label: () => `${paths.editing === o ? '● ' : ''}${o.name || 'Path'} (${getCurveEditPoints(curveOf(o)).filter(p => p.kind === 'anchor').length} points)`,
            value: () => {
                picking.setSelectedObject(o)
                paths.edit(o)
            },
        }))],
    }
    ui.appendChild(pathList)
    ui.setupPluginUi(paths, {expanded: true})
    ui.setupPluginUi(PickingPlugin)
    // the list follows a new path (and its undo), the object that is edited and the number of its points
    const refreshList = () => pathList.uiRefresh?.(true, 'postFrame')
    paths.addEventListener('stateChange', refreshList)
    paths.addEventListener('created', refreshList)
    paths.addEventListener('pointChange', ({change}) => change !== 'move' && refreshList())
    viewer.actions.addEventListener('actionRun', refreshList)
}

/**
 * A toolbar like in an editor: each button runs an action of `viewer.actions`, the same as its key, and shows the key
 * from there (a key that the app changes with `viewer.actions.setShortcut` shows here too).
 */
function setupToolbar(paths: PathToolPlugin) {
    const actions = viewer.actions
    const keyOf = (id: string) => shortcutsOf(actions.shortcutOf(id)).slice(0, 1).map(k => formatShortcut(k)).join('')
    const can = (id: string) => {
        const action = actions.get(id)
        return !!action && (!action.enabled || action.enabled())
    }

    // a line icon like the Lucide icons of the UI (lucideIcon), for the three that it does not have
    const icon = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
    interface Tool {
        label: string,
        /** SVG markup */
        icon: string,
        /** The action that the button runs now */
        action: () => string,
        pressed?: () => boolean,
    }
    const tools: Tool[] = [{
        // off: draw a new path; on: the pen on or off
        label: 'Pen', icon: icon('<path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.6 7.6"/><circle cx="11" cy="11" r="2"/>'),
        action: () => paths.active ? 'pathTool.pen' : 'pathTool.draw',
        pressed: () => paths.pen,
    }, {
        // off: edit the selected line; with the pen on: the pen off; editing: done
        label: 'Edit', icon: icon('<path d="M4 4l7 17 2.5-7.5L21 11z"/>'),
        action: () => !paths.active ? 'pathTool.editSelected' : paths.pen ? 'pathTool.pen' : 'pathTool.done',
        pressed: () => paths.active && !paths.pen,
    }, {
        // the selected point: smooth (pressed) or sharp, as a double-click on it
        label: 'Smooth', icon: icon('<path d="M3 18C7 10 17 10 21 18"/><path d="M6 12h12"/><circle cx="12" cy="12" r="2"/>'),
        action: () => 'pathTool.smoothPoint',
        pressed: () => paths.selectedPoint !== null && paths.isPointSmooth(paths.selectedPoint),
    }, {
        label: 'Delete', icon: lucideIcon('trash-2')!,
        action: () => 'pathTool.removePoint',
    }, {
        label: 'Done', icon: lucideIcon('check')!,
        action: () => 'pathTool.done',
    }, {
        label: 'Undo', icon: lucideIcon('undo-2')!,
        action: () => 'undo',
    }, {
        label: 'Redo', icon: lucideIcon('redo-2')!,
        action: () => 'redo',
    }]

    const bar = document.createElement('div')
    bar.id = 'path-toolbar'
    const buttons = tools.map(tool => {
        const button = document.createElement('button')
        button.innerHTML = `${tool.icon}<span></span><kbd></kbd>`
        button.querySelector('span')!.textContent = tool.label
        // no focus on a click: Enter and the other keys stay with the viewer
        button.onpointerdown = e => e.preventDefault()
        button.onclick = async() => {
            await actions.run(tool.action())
            refresh()
        }
        bar.appendChild(button)
        return button
    })
    viewer.container.appendChild(bar)

    const refresh = () => tools.forEach((tool, i) => {
        const button = buttons[i], id = tool.action()
        button.disabled = !can(id)
        button.classList.toggle('pressed', !!tool.pressed?.())
        const key = keyOf(id)
        button.querySelector('kbd')!.textContent = key
        button.title = `${actions.get(id)?.label ?? tool.label}${key ? ` (${key})` : ''}`
    })
    refresh()
    paths.addEventListener('stateChange', refresh)
    viewer.getPlugin(PickingPlugin)!.addEventListener('selectedObjectChanged', refresh)
    actions.addEventListener('actionsChange', refresh)
    actions.addEventListener('actionRun', refresh)
}

_testStart()
init().finally(_testFinish)
