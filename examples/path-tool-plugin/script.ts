import {
    _testFinish,
    _testStart,
    CatmullRomCurve3,
    CubicBezierCurve3,
    CurvePath3,
    GeometryGeneratorPlugin,
    LineCurve3,
    LineMaterial2,
    LoadingScreenPlugin,
    Object3DWidgetsPlugin,
    PathToolPlugin,
    PickingPlugin,
    ThreeViewer,
    UndoManagerPlugin,
    Vector3,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    msaa: true,
    // Object3DWidgetsPlugin shows the points of every line (LineHelper); PathToolPlugin edits them and draws new paths
    plugins: [LoadingScreenPlugin, GeometryGeneratorPlugin, Object3DWidgetsPlugin, PickingPlugin, UndoManagerPlugin],
})

async function init() {
    viewer.scene.setBackgroundColor('#2a2a2a')
    const paths = viewer.addPluginSync(new PathToolPlugin({color: '#ffd23f', linewidth: 3}))
    const generator = viewer.getPlugin(GeometryGeneratorPlugin)!

    const addLine = (name: string, curve: any, color: string, z: number) => {
        const obj = viewer.scene.addObject(generator.generateObject('line', {curve, segments: 120}), {autoScale: false, autoCenter: false})
        obj.name = name
        obj.position.z = z
        const material = obj.material as LineMaterial2
        material.color.set(color)
        material.linewidth = 3
        return obj
    }

    // A spline through points, above the ground
    addLine('Spline', new CatmullRomCurve3([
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

    viewer.scene.mainCamera.position.set(0, 7, 10)
    viewer.scene.mainCamera.target.set(0, 0, 0)
    viewer.scene.mainCamera.setDirty()

    // Edit: drag a point (Shift keeps its height), click + to add one, Alt+click (or select and Delete) to remove one.
    // Double-click a line, or select it and press Enter, to edit it. Enter, Esc or a click away is done.
    // Pen: P turns it on (at the selected end point), Shift+P draws a new path. Click to add a point, drag to curve it,
    // click the other end to close, click the line to add a point; hold Space or Alt and drag to rotate the view.
    // Ctrl/Cmd+Z undoes each change.
    paths.edit(bezier)

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    ui.setupPluginUi(paths, {expanded: true})
    ui.setupPluginUi(PickingPlugin)
}

_testStart()
init().finally(_testFinish)
