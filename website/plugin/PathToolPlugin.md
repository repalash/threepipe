---
prev:
    text: 'ShapeTubeExtrudePlugin'
    link: './ShapeTubeExtrudePlugin'

next:
    text: 'GLTFKHRMaterialVariantsPlugin'
    link: './GLTFKHRMaterialVariantsPlugin'

---

# PathToolPlugin

[Example](https://threepipe.org/examples/#path-tool-plugin/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/src/plugins/geometry/PathToolPlugin.ts) &mdash;
[API Reference](https://threepipe.org/docs/classes/PathToolPlugin.html)

PathToolPlugin draws and edits 3D paths on the screen, like the vector edit of Figma: one tool with two states, **edit** (move, add and remove points, make them smooth or sharp) and **pen** (draw). It works on any object whose geometry has a curve in `geometry.userData.generationParams.curve`: a `line` of [GeometryGeneratorPlugin](./GeometryGeneratorPlugin), a path that the pen drew, a camera path. A new path is a `line` object with a `CurvePath3` of cubic Bezier curves, so it stays editable as a generated geometry and is saved in a glb.

```typescript
import {ThreeViewer, GeometryGeneratorPlugin, PathToolPlugin, UndoManagerPlugin, PickingPlugin} from 'threepipe'

const viewer = new ThreeViewer({...})
viewer.addPluginSync(GeometryGeneratorPlugin) // required (added as a dependency when missing)
viewer.addPluginSync(UndoManagerPlugin) // optional: each change is one undo step
viewer.addPluginSync(PickingPlugin) // optional: Enter edits the selected line, and a new path is selected

const paths = viewer.addPluginSync(new PathToolPlugin({
    color: '#ff6b3d', // of new paths, default
    linewidth: 3, // px, default
}))

paths.draw() // a new path, with the pen on (or press Shift+P)
paths.edit(lineObject) // edit the points of an object (or double-click it, or select it and press Enter)
paths.setPen(true) // the pen on, at the selected end of the path
paths.stop() // done

paths.active // the tool is on
paths.pen // the pen is on
paths.editing // the object, or null (also while a new path has one point)

paths.setPointSmooth(3, true) // an anchor gets handles on one line through it (false: a corner); one undo step
paths.setSmooth(false) // each anchor a corner: straight segments, the points stay

paths.addEventListener('created', ({object}) => console.log('new path', object.name)) // not on undo or redo
paths.addEventListener('pointChange', ({object, change}) => {}) // 'move' | 'add' | 'remove' | 'smooth' | 'close' | 'restore'
paths.addEventListener('stateChange', () => updateToolbar(paths.active, paths.pen, paths.selectedPoint))
```

## Edit (the pen off)

| Input | Action |
|---|---|
| Drag a point | Move it, on a plane facing the camera through the point. An anchor moves its Bezier handles, a joint moves both curves, a handle of a smooth point keeps it smooth |
| <kbd>Shift</kbd> (also pressed during the drag) | Keep the height of the point (a level plane) |
| Drag an arrow of the selected point | Move it along that world axis: red X, green Y, blue Z (no arrow for an axis that points at the camera) |
| <kbd>X</kbd>, <kbd>Y</kbd> or <kbd>Z</kbd> during a drag | Lock the drag to that world axis (a dashed line shows it; the point goes on the axis, nearest to the pointer). The same key again unlocks it, and the point goes back under the pointer. <kbd>Shift</kbd> does nothing while an axis is locked |
| Click a `+` between two points | Add a point there (a Bezier is split, the shape stays); drag it in the same gesture |
| <kbd>Alt</kbd> + click a point | Remove it (a Bezier handle goes back to its anchor) |
| Click a point, then <kbd>Delete</kbd> or <kbd>Backspace</kbd> | Remove it |
| Double-click a point | Make it smooth (handles on one line through it, parallel to the line between its neighbours, a third of the distance to each), or a corner (sharp: the handles on the point) |
| <kbd>Ctrl</kbd> (<kbd>⌘</kbd> on a Mac) + drag a point | Pull out new handles, like the bend tool of Figma: the handle towards the next point follows the pointer, the other one is its mirror. A <kbd>Ctrl</kbd>-click makes the point a corner |
| <kbd>P</kbd> | Turn the pen on |
| <kbd>Enter</kbd>, <kbd>Esc</kbd>, or a click away from the line | Done |

## Pen (the pen on)

| Input | Action |
|---|---|
| Click | Add a corner point at the active end of the path |
| Click and drag | Add a smooth point and pull out its Bezier handles (symmetric) |
| Click the other end | Close the path (it stays closed in a saved file: `autoClose`) |
| Click the line | Add a point there |
| Drag a point or a handle | Move it; <kbd>Ctrl</kbd> (<kbd>⌘</kbd>) + drag a point pulls out new handles, as in the edit |
| Click (a closed path, no active end) | Start a new path |
| <kbd>Shift</kbd> while clicking | Keep the height of the active end (draw in the air) |
| <kbd>Space</kbd> or <kbd>Alt</kbd> + drag | Rotate the camera (the pen adds no point) |
| <kbd>Delete</kbd> or <kbd>Backspace</kbd> | Remove the selected point, else the last drawn one |
| <kbd>P</kbd>, <kbd>Esc</kbd> or double-click | Turn the pen off (a new path with one point ends) |
| <kbd>Enter</kbd> | Done |

A point goes on the visible surface of a model under the pointer, or on the visible ground of a ground plugin (`ContactShadowGroundPlugin` and the others of `BaseGroundPlugin`), else on the ground plane (at the height of the visible ground, else y = 0), else (above the horizon) on the level plane through the active end. A plane hit farther than 3 times the distance from the camera to its target (a click near the horizon), or no hit (the camera looks level at the height of the plane), goes on a plane facing the camera, through the active end, else through the camera target; so a point is never far away. A drag pulls the handles on a level plane through the point, or on a plane facing the camera when the camera looks along the ground. The path object is made at the second point, so the line shows while drawing; it is in the model root, at the centre of its first two points.

The pen turns on at the selected end point of an open path (click it first), else at its last point. While the pen is on, it takes the left button on the canvas: no selection and no orbit. To rotate the camera, hold <kbd>Space</kbd> (like the hand tool of Figma) or <kbd>Alt</kbd> and drag. A drag that starts as a rotation stays one until the button is released. The right button still pans, the middle button and the wheel still zoom. Some Linux desktops use <kbd>Alt</kbd> + drag to move windows; use <kbd>Space</kbd> there.

## Keys

The keys are actions in `viewer.actions` (group `Path`), so a UI lists them and an app changes them with `viewer.actions.setShortcut`:

| Action | Key | When |
|---|---|---|
| `pathTool.draw` | <kbd>Shift</kbd>+<kbd>P</kbd> | The tool is off |
| `pathTool.editSelected` | <kbd>Enter</kbd> | The tool is off and a line is selected |
| `pathTool.pen` | <kbd>P</kbd> | The tool is on |
| `pathTool.done` | <kbd>Enter</kbd> | The tool is on |
| `pathTool.back` | <kbd>Esc</kbd> | The tool is on: cancel a drag, else turn the pen off, else done |
| `pathTool.removePoint` | <kbd>Delete</kbd>, <kbd>Backspace</kbd> | The tool is on |
| `pathTool.smoothPoint` | none (a double-click on the point) | The tool is on and an anchor is selected: smooth or sharp |
| `pathTool.axisX`, `pathTool.axisY`, `pathTool.axisZ` | <kbd>X</kbd>, <kbd>Y</kbd>, <kbd>Z</kbd> (also with <kbd>Shift</kbd>) | During the drag of a point of a 3D curve |

While the tool is on, its keys are above the keys of the selection and of the pivot edit (`priority: 2`); the axis locks are also above the axis keys of a gizmo (`priority: 3`, only during a drag). <kbd>Space</kbd> and <kbd>Alt</kbd> are held keys, not actions. A key typed in a text field does nothing.

## Smooth and sharp points

A point is smooth when it has a handle off it; a corner (sharp) has its handles on it, and they are not drawn. The pen makes a corner with a click and a smooth point with a drag; a `+` keeps the shape, so its point is smooth. To change a point, double-click it, <kbd>Ctrl</kbd>-drag it, or select it and use the **Smooth point** / **Sharp point** button in the UI of the plugin (no keyboard needed, so it works on a phone; `pathTool.smoothPoint` for a toolbar). **Smooth all points** and **Sharp all points** change each point of the path and keep the points: sharp makes straight segments.

Sharp keeps the handles of the point (as offsets from it), and smooth puts them back, also after the point moved: a double-click by mistake, then another one, loses nothing. Only a point with no kept handles (a corner from the pen) gets new ones from its neighbours. The handles are kept while the curve stays the same object: adding or removing a point makes a new curve, and its points start with nothing kept.

A line, a quadratic Bezier or a spline has no handles of its own, so a change of a point makes the curve cubic Beziers first, with the same anchors (`curveToBezier`): a line keeps its shape, a quadratic Bezier too, and a spline gets handles along its tangents. The functions are also in `threepipe` for any curve: `isCurvePointSmooth`, `setCurvePointSmooth`, `setCurveSmooth`, `curveToBezier` and `getCurvePointHandles`.

## Overlay, undo and touch

The overlay is SVG in the viewer container: the line, the points (squares with the pen), the handles, the `+` markers, the axis arrows of the selected point (a 3D curve, the pen off), a preview of the next segment, and a hint at the bottom of the viewer that names the keys of the state (it wraps on a narrow screen; the CSS variable `--sh-hint-bottom` on the viewer container puts it above a bar at the bottom). Each drag, add, remove, smooth or sharp change and close is one undo step with `UndoManagerPlugin`, and the new path object is one too (undo removes it). An undo during a drag ends the drag first. A finger hits a point from at least 22 px. The curve is in the local space of the object, so the object can be moved, rotated and scaled.

The dots of `LineHelper` ([Object3DWidgetsPlugin](./Object3DWidgetsPlugin): the points of a line in the scene) are pickable: a click on one picks the line, so it can be selected and edited.

## In an editor

A toolbar runs the same actions as the keys, so a button and its key do the same, and it shows the key that the app set. `stateChange` tells when the buttons change:

```typescript
import {formatShortcut, shortcutsOf} from 'threepipe'

const button = (label: string, action: () => string) => {
    const el = document.createElement('button')
    el.onclick = () => viewer.actions.run(action())
    const refresh = () => {
        const id = action(), a = viewer.actions.get(id)
        el.disabled = !a || !!a.enabled && !a.enabled()
        el.textContent = `${label} ${shortcutsOf(viewer.actions.shortcutOf(id)).map(k => formatShortcut(k)).join(', ')}`
    }
    paths.addEventListener('stateChange', refresh)
    viewer.actions.addEventListener('actionsChange', refresh)
    refresh()
    return el
}
toolbar.append(
    button('Pen', () => paths.active ? 'pathTool.pen' : 'pathTool.draw'), // a new path, else the pen on or off
    button('Edit', () => 'pathTool.editSelected'),
    button('Done', () => 'pathTool.done'),
)
```

An object that follows a path takes the new curve on `pointChange` (also on undo and redo, `restore`). A tube along a line:

```typescript
const curveOf = (o: IObject3D) => o.geometry?.userData.generationParams?.curve
const tube = generator.generateObject('tube', {path: curveOf(line), radius: 0.05})
line.add(tube) // it moves with the line
paths.addEventListener('pointChange', ({object}) => {
    if (object === line) generator.updateGeometry(tube.geometry, {path: curveOf(line)})
})
```

The tweakpane editor has a Pen button in its tool bar (a new path; while the pen is on, done) when the plugin is added.

A [follow path constraint](../notes/follow-path-constraint) reads the line each frame, so its object follows an edit with no code. The examples: [path-tool-plugin](https://threepipe.org/examples/#path-tool-plugin/) (a toolbar, a list of the paths, a tube on a line), [follow-path-constraint](https://threepipe.org/examples/#follow-path-constraint/) (double-click the path) and [tweakpane-editor](https://threepipe.org/examples/#tweakpane-editor/) (the Interaction mode).

The curve helpers are exported from `three/utils` for other tools: `getCurveEditPoints`, `setCurveEditPoint`, `addCurvePoint`, `removeCurvePoint`, `getCurveEnds`, `extendCurve`, `closeCurve`, `snapshotCurve`, `restoreCurve`.
