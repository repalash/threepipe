import {Color, CubicBezierCurve3, Curve, Matrix3, Object3D, Plane, Ray, Vector2, Vector3} from 'three'
import {onChange} from 'ts-browser-helpers'
import {uiButton, uiColor, uiFolderContainer, UiObjectConfig, uiSlider, uiToggle} from 'uiconfig.js'
import {AViewerPluginEventMap, AViewerPluginSync, ThreeViewer} from '../../viewer'
import type {ViewerAction} from '../../viewer/ViewerActions'
import {IObject3D} from '../../core'
import {CurvePath3} from '../../three/utils/curve'
import {isInScene} from '../../three/utils/misc'
import {
    addCurvePoint,
    closeCurve,
    CurveEditPoint,
    curvePointMover,
    CurveSnapshot,
    curveToBezier,
    extendCurve,
    getCurveEditPoints,
    getCurveEnds,
    getCurvePointHandles,
    getCurveSegments,
    isCurvePointSmooth,
    removeCurvePoint,
    restoreCurve,
    setCurveEditPoint,
    setCurvePointSmooth,
    setCurveSmooth,
    snapshotCurve,
    updateCurveArcLengths,
} from '../../three/utils/curve-edit'
import {formatShortcut, isMacPlatform} from '../../utils/shortcuts'
import {GeometryGeneratorPlugin} from './GeometryGeneratorPlugin'
import type {PickingPlugin} from '../interaction/PickingPlugin'
import type {UndoManagerPlugin} from '../interaction/UndoManagerPlugin'
import {ScreenHandle, ScreenHandleDrag, ScreenHandles} from '../interaction/helpers/ScreenHandles'

export interface PathToolPluginEventMap extends AViewerPluginEventMap {
    /** The tool started on an object: {@link PathToolPlugin.edit}, or the second point of a new path made its object */
    editStart: {object: IObject3D}
    /** The tool ended on an object, or moved to another one */
    editEnd: {object: IObject3D}
    /**
     * The curve of the object changed: a point moved (each pointer move of a drag), was added (also by the pen) or
     * removed, a point or the path was made smooth or sharp, the path was closed, or an undo, a redo or an Esc put a state
     * back (`restore`)
     */
    pointChange: {object: IObject3D, change: 'move' | 'add' | 'remove' | 'smooth' | 'close' | 'restore'}
    /** The pen made a new path object (at its second point; not on undo or redo) */
    created: {object: IObject3D}
    /** The tool started or ended, the pen was turned on or off, or the selected point changed (for a UI) */
    stateChange: object
}

export interface PathToolOptions {
    /** Color of new paths. Default `'#ff6b3d'` */
    color?: string
    /** Width of new paths, in pixels. Default `3` */
    linewidth?: number
}

type Axis = 'x' | 'y' | 'z'
type PathHandle = {kind: 'point', index: number} | {kind: 'add', segment: number} | {kind: 'axis', index: number, axis: Axis} | {kind: 'draft'}

/** The handles of an anchor, as offsets from it (local); null: none, or on the anchor */
interface HandleOffsets {
    next: Vector3 | null
    prev: Vector3 | null
}

/** The anchors of a curve, as indices in its edit points, in order */
function anchorsOf(curve: Curve<any>) {
    return getCurveEditPoints(curve).map((p, i) => p.kind === 'anchor' ? i : -1).filter(i => i >= 0)
}

const v3 = (v: {x: number, y: number, z?: number}) => new Vector3(v.x, v.y, v.z ?? 0)

/** The cubic Bezier handles of an anchor as offsets from it; null when it has none off it (a corner) */
function handleOffsets(curve: Curve<any>, index: number): HandleOffsets | null {
    const points = getCurveEditPoints(curve), {next, prev} = getCurvePointHandles(curve, index)
    const a = v3(points[index].vec)
    const off = (i: number | null) => {
        const d = i === null ? null : v3(points[i].vec).sub(a)
        return d && d.lengthSq() > 1e-18 ? d : null
    }
    const res = {next: off(next), prev: off(prev)}
    return res.next || res.prev ? res : null
}

/** Set the handles of an anchor from offsets (none: on the anchor) */
function setHandleOffsets(curve: Curve<any>, index: number, offsets: HandleOffsets) {
    const points = getCurveEditPoints(curve), {next, prev} = getCurvePointHandles(curve, index)
    const a = v3(points[index].vec)
    const set = (i: number | null, d: Vector3 | null) => i !== null && points[i].vecs.forEach(v => v.copy(d ? a.clone().add(d) : a as any))
    set(next, offsets.next)
    set(prev, offsets.prev)
    updateCurveArcLengths(curve)
}

/** The state of a curve for undo: the curve object and each of its vectors with its value */
interface CurveState {
    object: IObject3D
    curve: Curve<any>
    values: CurveSnapshot
}

/** A press closer than this to the edited line is on the line, px */
const LINE_DISTANCE = 8
/** A double-click closer than this to a line edits it, px */
const PICK_DISTANCE = 8
/** The + of a segment shows when its points are farther apart than this on the screen, px */
const ADD_MIN_SPACING = 36
/** A press closer than this to the end that closes the path closes it, px */
const CLOSE_DISTANCE = 12
/** A pen drag shorter than this makes a corner, px */
const CORNER_DRAG = 4
/** Points for each segment, to find where on the line the pointer is */
const SEGMENT_SAMPLES = 24
/**
 * A pen point on a plane (the ground, the level plane) is at most this far from the camera, in times the distance from
 * the camera to its target; a click near the horizon is farther, and goes on the plane facing the camera instead
 */
const MAX_PLANE_DEPTH = 3
const UP = new Vector3(0, 1, 0)
const AXES: Record<Axis, Vector3> = {x: new Vector3(1, 0, 0), y: UP, z: new Vector3(0, 0, 1)}
/** The length of the axis arrows on the selected point, px */
const AXIS_LENGTH = 40
/** An axis shorter than this on the screen (the camera looks along it) has no arrow, px */
const AXIS_MIN = 12

/** The generator parameters of the geometry of an object (GeometryGeneratorPlugin) */
function genParams(o: IObject3D | null | undefined): {curve?: Curve<any>, closePath?: boolean} | undefined {
    return o?.geometry?.userData?.generationParams as any
}

function curveOf(o: IObject3D | null | undefined): Curve<any> | undefined {
    const c = genParams(o)?.curve
    return c && typeof c.getPoint === 'function' ? c : undefined
}

/** Points of the curve, for the overlay and the hit test (local space) */
function samples(curve: Curve<any>, closed: boolean): (Vector2 | Vector3)[] {
    const c = curve as any
    const pts: (Vector2 | Vector3)[] = Array.isArray(c.curves) ? c.getPoints(24) :
        c.isLineCurve || c.isLineCurve3 ? [c.v1, c.v2] :
            Array.isArray(c.points) ? c.getPoints(Math.max(32, 12 * c.points.length)) : c.getPoints(48)
    if (closed && pts.length) pts.push(pts[0])
    return pts
}

/** Where the ray hits the plane, null when it misses or starts on the plane (every hit would be the camera position) */
function onPlane(ray: Ray, plane: Plane): Vector3 | null {
    if (Math.abs(plane.distanceToPoint(ray.origin)) < 1e-6) return null
    return ray.intersectPlane(plane, new Vector3())
}

/** The Space key; by `code` too, as Option + Space on a Mac types a non-breaking space */
function isSpace(e: KeyboardEvent) {
    return e.code === 'Space' || e.key === ' '
}

/** True when the object and all its parents are visible (a raycast also hits the children of a hidden group) */
function isVisible(o: Object3D | null): boolean {
    for (; o; o = o.parent) if (!o.visible) return false
    return true
}

/**
 * PathToolPlugin draws and edits 3D paths on the screen, like the vector edit of Figma: one tool with an edit state
 * (move, add and remove points, make them smooth or sharp) and a pen (draw). It works on any object whose geometry has a curve in
 * `geometry.userData.generationParams.curve`: a `line` of {@link GeometryGeneratorPlugin}, a path it drew, a camera path.
 *
 * Start it with {@link draw} (a new path, with the pen on) or {@link edit} (an object), or double-click a line
 * (`editOnDoubleClick`). Its keys are actions in `viewer.actions`: Shift+P draws a path, Enter edits the selected line,
 * and while the tool is on: P turns the pen on or off, Enter is done, Esc cancels a drag, then turns the pen off, then
 * is done, Delete or Backspace removes the selected point (or the last drawn one), and during the drag of a point X, Y
 * or Z locks it to that world axis (the same key again unlocks it).
 *
 * Edit (the pen off):
 * - drag a point to move it, on a plane facing the camera through the point; hold <kbd>Shift</kbd> (also during the
 *   drag) to keep its height. Moving an anchor moves its Bezier handles, a joint moves both curves, and a handle of a
 *   smooth point keeps it smooth,
 * - drag an arrow of the selected point (red X, green Y, blue Z) to move it along that world axis,
 * - click a `+` between two points to add one there (and drag it),
 * - <kbd>Alt</kbd> + click a point to remove it, or select it and press <kbd>Delete</kbd> (a Bezier handle goes back to
 *   its anchor),
 * - double-click a point to make it smooth or sharp (a corner; also {@link toggleSmoothPoint}, a UI button), and
 *   <kbd>Ctrl</kbd> (<kbd>Cmd</kbd> on a Mac) + drag a point to pull out new handles; {@link smoothAll} and
 *   {@link sharpAll} change each point. A line or a spline becomes cubic Beziers, with the same points,
 * - a click away from the line ends the tool.
 *
 * Pen (the pen on):
 * - click to add a point at the active end of the path, drag to pull out smooth Bezier handles. A point goes on the
 *   surface under the pointer (also the visible ground of a ground plugin), else on the ground plane (at the height of
 *   the visible ground, else y = 0); with <kbd>Shift</kbd> (or above the horizon) on the level plane of the active end;
 *   near the horizon (too far), or when the camera looks level at the height of that plane, on a plane facing the camera,
 * - click the other end to close the path; click an end point to continue the path from it; click the line to add a
 *   point there; drag a point or a handle to move it,
 * - with no active end (a closed path), a click on the empty canvas starts a new path,
 * - hold <kbd>Space</kbd> or <kbd>Alt</kbd> and drag to rotate the camera; a double-click turns the pen off.
 *
 * A new path is a `line` object with a {@link CurvePath3} of cubic Beziers, made at its second point (so the line shows
 * while drawing), at the centre of its first points, in the model root. Its neighbouring curves share their end points.
 * Each change is one undo step with `UndoManagerPlugin`, the new object too. The curve is in the local space of the
 * object, so the object can be moved, rotated and scaled. The overlay (points, handles, a hint) is SVG in the viewer
 * container.
 *
 * @example
 * ```ts
 * viewer.addPluginSync(GeometryGeneratorPlugin)
 * const paths = viewer.addPluginSync(new PathToolPlugin({color: '#0d99ff'}))
 * paths.addEventListener('created', ({object}) => console.log('new path', object.name))
 * paths.draw() // or paths.edit(lineObject)
 * ```
 *
 * @category Plugins
 */
@uiFolderContainer('Path Tool')
export class PathToolPlugin extends AViewerPluginSync<PathToolPluginEventMap> {
    static readonly PluginType = 'PathToolPlugin'
    declare uiConfig: UiObjectConfig
    dependencies = [GeometryGeneratorPlugin]
    serializeWithViewer = false

    /** False ends the tool, and {@link edit} and {@link draw} do nothing */
    @uiToggle('Enabled')
    @onChange(PathToolPlugin.prototype._enabledChanged)
        enabled = true

    /** Double-click a generated line to edit it */
    @uiToggle('Edit on double-click')
        editOnDoubleClick = true

    /** Color of new paths */
    @uiColor('New path color')
        color: string

    /** Width of new paths, in pixels */
    @uiSlider('New path width', [1, 20], 0.5)
        linewidth: number

    /** The selected point (an index in {@link getPoints}), removed with Delete */
    @onChange(PathToolPlugin.prototype._selectedChanged)
        selectedPoint: number | null = null

    /**
     * The keys of the tool, as actions (registered in `viewer.actions`, where a UI lists them and the app changes their
     * keys). The keys of the tool while it is on are above the keys of the selection and of the pivot edit (`priority`).
     */
    readonly actions: ViewerAction[] = [{
        id: 'pathTool.draw', label: 'Draw a path', group: 'Path', shortcut: 'Shift+KeyP',
        enabled: () => !this.isDisabled() && !this._active,
        run: () => this.draw(),
    }, {
        id: 'pathTool.editSelected', label: 'Edit the points of the selected line', group: 'Path', shortcut: 'Enter',
        enabled: () => !this.isDisabled() && !this._active && this.canEdit(this._selected()),
        run: () => void this.edit(this._selected()),
    }, {
        id: 'pathTool.pen', label: 'Pen on or off', group: 'Path', shortcut: 'KeyP', priority: 2,
        enabled: () => this._active,
        run: () => this.setPen(!this._pen),
    }, {
        id: 'pathTool.done', label: 'Done with the path', group: 'Path', shortcut: 'Enter', priority: 2,
        enabled: () => this._active,
        run: () => this.stop(),
    }, {
        id: 'pathTool.back', label: 'Cancel the drag, stop drawing, or done', group: 'Path', shortcut: 'Escape', priority: 2,
        enabled: () => this._active,
        run: () => this._escape(),
    }, {
        id: 'pathTool.removePoint', label: 'Remove the selected point', group: 'Path', shortcut: ['Delete', 'Backspace'], priority: 2,
        enabled: () => this._active,
        run: () => this._removeKey(),
    }, {
        // no key: a double-click on the point does it, and a UI button
        id: 'pathTool.smoothPoint', label: 'Make the selected point smooth or sharp', group: 'Path', priority: 2,
        enabled: () => this._active && this._selectedAnchor() !== null,
        run: () => this.toggleSmoothPoint(),
    }, ...(['x', 'y', 'z'] as Axis[]).map((a): ViewerAction => {
        const A = a.toUpperCase()
        return {
            // also with Shift, held to keep the height when the key is pressed. Above the axis keys of a gizmo (priority
            // up to 2, gizmoKeyboardHandler), only during the drag of a point
            id: 'pathTool.axis' + A, label: `Lock the drag to the ${A} axis, or unlock it`, group: 'Path', shortcut: ['Key' + A, 'Shift+Key' + A], priority: 3,
            enabled: () => this._active && !!this._dragOrigin,
            run: () => this._lockAxis(a),
        }
    })]

    private _active = false
    private _pen = false
    /** The object of the path; null while a new path has fewer than 2 points */
    private _object: IObject3D | null = null
    /** The point of the last press on a handle, for a double-click on it */
    private _pressedPoint: number | null = null
    /**
     * The handles of a point before it was made sharp (local offsets from it), by the vector of the point: making it
     * smooth again puts them back. Kept while the curve object stays (an add or a remove makes a new one)
     */
    private _corners = new WeakMap<object, HandleOffsets>()
    /** The end of the path that the pen adds points to */
    private _activeEnd: 'start' | 'end' | null = null
    /** The first point of a new path, before its object (world), and its handle */
    private _draft: {p: Vector3, out: Vector3 | null} | null = null
    /** The free handle of the active end, from the drag of its point (world): the next point uses it */
    private _pending: Vector3 | null = null
    /** Where the next pen point goes, under the pointer (world) */
    private _hover: Vector3 | null = null
    /** The place on the line under the pointer, where a pen click adds a point */
    private _insert: {segment: number, t: number, position: Vector3} | null = null
    /** The object that the pen made in this run: selected when the tool ends */
    private _created: IObject3D | null = null
    private _count = 0
    /** Space held (outside a text field) */
    private _space = false
    /** Alt held, for the cursor; a pointer event has its own `altKey` */
    private _alt = false
    /** A left drag on the canvas that started with Space or Alt: the orbit controls own it until the release */
    private _orbit = false
    /** A pen drag that pulls out the handles of a point */
    private _pulling = false
    /** The world position of a 3D point at the press of its drag, during the drag: X, Y and Z lock an axis through it */
    private _dragOrigin: Vector3 | null = null
    /** The axis that the drag of a point is locked to (its arrow, or X, Y or Z during the drag) */
    private _lock: Axis | null = null
    private _unregister?: () => void

    private _layer = new ScreenHandles<PathHandle>({
        draw: () => this._draw(),
        press: (h, e) => this._press(h, e),
        pressCanvas: (e, s) => this._pressCanvas(e, s),
        move: (e, s) => this._onMove(e, s),
        pointerUp: () => this._endOrbit(),
        click: (e) => this._click(e),
    }, 'path-tool')

    constructor(options: PathToolOptions = {}) {
        super()
        this.color = options.color ?? '#ff6b3d'
        this.linewidth = options.linewidth ?? 3
    }

    protected _enabledChanged() {
        if (!this.enabled) this.stop()
    }

    /** True while the tool is on (editing an object, or drawing a new path) */
    get active() {
        return this._active
    }

    /** True while the pen is on */
    get pen() {
        return this._pen
    }

    /** The object being edited, or null (also while a new path has fewer than 2 points) */
    get editing() {
        return this._object
    }

    /** The end of the path that the pen adds points to, or null */
    get activeEnd() {
        return this._activeEnd
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        this._layer.attach(viewer)
        // bubble on the canvas, for the edit on a double-click; the pen takes the double-click before (capture)
        viewer.canvas.addEventListener('dblclick', this._onDbl)
        this._unregister = viewer.actions?.register(this.actions)
    }

    onRemove(viewer: ThreeViewer) {
        this.stop()
        this._unregister?.()
        this._unregister = undefined
        viewer.canvas.removeEventListener('dblclick', this._onDbl)
        this._layer.detach()
        super.onRemove(viewer)
    }

    /** True when the object has a generated curve with points to edit */
    canEdit(object: IObject3D | null | undefined): boolean {
        return getCurveEditPoints(curveOf(object)).length > 0
    }

    /**
     * Edit the points of an object, with the pen off (and end the tool on another one).
     * @returns false when the plugin is disabled or the object has no curve to edit
     */
    edit(object: IObject3D | null | undefined): boolean {
        if (!object || !this._viewer || this.isDisabled() || !this.canEdit(object)) return false
        if (this._object === object) return true
        this.stop()
        this._start()
        this._setObject(object)
        this._update()
        return true
    }

    /** Draw a new path: the tool on with no object and the pen on (and end the tool on another object) */
    draw() {
        if (!this._viewer || this.isDisabled()) return
        this.stop()
        this._start()
        this._activeEnd = 'end'
        this._setPen(true)
        this._update()
    }

    /**
     * Turn the pen on or off while the tool is on; on with the tool off draws a new path. On an open path the pen goes on
     * at the selected end point, else at the last point.
     */
    setPen(on: boolean) {
        if (on === this._pen) return
        if (!this._active) {
            if (on) this.draw()
            return
        }
        if (!on && !this._object) {
            // a new path with one point: nothing to edit
            this.stop()
            return
        }
        this._setPen(on)
        this._update()
    }

    /** End the tool, and keep the path */
    stop() {
        if (!this._active) return
        this._layer.cancelDrag()
        const object = this._object, created = this._created
        this._setPen(false)
        this._object = null
        this._created = null
        this._draft = null
        this._activeEnd = null
        this.selectedPoint = null
        this._active = false
        this._layer.active = false
        if (object) this.dispatchEvent({type: 'editEnd', object})
        // the path that the pen made is selected, without an undo step of its own: one undo removes it
        if (created && isInScene(created)) this._viewer?.getPlugin<PickingPlugin>('PickingPlugin')?.setSelectedObject(created, false, false)
        this._update()
    }

    /** The UI button: draw a new path, turn the pen on, or off */
    @uiButton('Draw path', (p: PathToolPlugin) => ({label: () => p._pen ? 'Stop drawing' : p._active ? 'Pen' : 'Draw path'}))
    toggleDraw() {
        if (this._pen) this.setPen(false)
        else if (this._active) this.setPen(true)
        else this.draw()
    }

    /** Edit the line selected with `PickingPlugin`, or end the tool (the button in the UI) */
    @uiButton('Edit selected line', (p: PathToolPlugin) => ({label: () => p._active ? 'Done' : 'Edit selected line'}))
    toggleEditSelected() {
        if (this._active) this.stop()
        else this.edit(this._selected())
    }

    /** The points of the curve being edited (see `getCurveEditPoints`), in the local space of the object */
    getPoints(): CurveEditPoint[] {
        return getCurveEditPoints(curveOf(this._object))
    }

    /** Move a point of the curve being edited to a local position (one undo step) */
    movePoint(index: number, position: Vector3) {
        const object = this._object, curve = curveOf(object), point = getCurveEditPoints(curve)[index]
        if (!object || !curve || !point) return
        const before = this._snapshot(object)
        const from = this._world(object, point.vec)
        setCurveEditPoint(curve, index, position)
        this._movePending(object, index, from, this._world(object, position))
        this._changed(object, 'move')
        this._record(before, this._snapshot(object))
    }

    /**
     * Add a point at `t` of a segment of the curve being edited (default: its middle; one undo step).
     * @returns the index of the new point, null when the curve cannot have a point there
     */
    addPoint(segment: number, t = 0.5): number | null {
        const object = this._object, curve = curveOf(object)
        if (!object || !curve) return null
        const before = this._snapshot(object)
        const res = addCurvePoint(curve, segment, t)
        if (!res) return null
        this._setCurve(object, res.curve)
        this.selectedPoint = res.index
        this._changed(object, 'add')
        this._record(before, this._snapshot(object))
        return res.index
    }

    /**
     * Remove a point of the curve being edited (one undo step). The curve stays valid (see `removeCurvePoint`).
     * @returns false when the point cannot be removed (a curve keeps 2 points)
     */
    removePoint(index: number): boolean {
        const object = this._object, curve = curveOf(object)
        if (!object || !curve) return false
        const before = this._snapshot(object)
        const next = removeCurvePoint(curve, index)
        if (!next) return false
        this._setCurve(object, next)
        this.selectedPoint = null
        // with the pen on: the free handle of the (new) active end, the mirror of its handle
        this._pending = null
        this._syncPending(object)
        this._changed(object, 'remove')
        this._record(before, this._snapshot(object))
        return true
    }

    /** True when the point of the curve being edited is smooth (has a handle off it, see `isCurvePointSmooth`) */
    isPointSmooth(index: number): boolean {
        return isCurvePointSmooth(curveOf(this._object), index)
    }

    /**
     * Make an anchor of the curve being edited smooth (handles on one line through it, from its neighbours) or sharp
     * (a corner: handles on it), see `setCurvePointSmooth`; one undo step. A line or a spline becomes cubic Beziers.
     * Sharp keeps the handles of the point, and smooth puts them back (a double-click by mistake loses nothing), while
     * the curve object stays: an add or a remove of a point makes a new one.
     * @returns false when the point is already so, or is not an anchor
     */
    setPointSmooth(index: number, smooth: boolean): boolean {
        const object = this._object, curve = curveOf(object)
        const res = curve && setCurvePointSmooth(curve, index, smooth)
        if (!object || !res) return false
        const before = this._snapshot(object)
        // sharp keeps the handles (of a spline too: its tangents), smooth puts back the ones it kept
        const key = getCurveEditPoints(curve)[index].vec
        const kept = smooth ? this._corners.get(key) : null
        const bezier = smooth ? null : curveToBezier(curve, index)
        const offsets = bezier && bezier.index >= 0 ? handleOffsets(bezier.curve, bezier.index) : null
        const point = getCurveEditPoints(res.curve)[res.index].vec
        this._moveCorners(curve, res.curve)
        if (kept) setHandleOffsets(res.curve, res.index, kept)
        if (offsets) this._corners.set(point, offsets)
        this._setCurve(object, res.curve)
        this.selectedPoint = res.index
        this._syncPending(object)
        this._changed(object, 'smooth')
        this._record(before, this._snapshot(object))
        return true
    }

    /**
     * Make each anchor of the curve being edited smooth or sharp (straight segments), see `setCurveSmooth`; the points
     * stay, and each one keeps or gets back its handles as with {@link setPointSmooth}. One undo step.
     * @returns false when each anchor is already so
     */
    setSmooth(smooth: boolean): boolean {
        const object = this._object, curve = curveOf(object)
        const next = curve && setCurveSmooth(curve, smooth)
        if (!object || !next) return false
        const before = this._snapshot(object)
        // the same anchors, in the same order: the selected one keeps its place among them, and each one its handles
        // (as in setPointSmooth)
        const anchor = this._selectedAnchor()
        const res = anchor === null ? null : curveToBezier(curve, anchor)
        const points = getCurveEditPoints(curve), bezier = smooth ? null : curveToBezier(curve)
        const kept = smooth ? anchorsOf(curve).map(i => this._corners.get(points[i].vec)) : []
        const offsets = bezier ? anchorsOf(bezier.curve).map(i => handleOffsets(bezier.curve, i)) : []
        const nextPoints = getCurveEditPoints(next)
        this._moveCorners(curve, next)
        anchorsOf(next).forEach((i, k) => {
            if (kept[k]) setHandleOffsets(next, i, kept[k]!)
            if (offsets[k]) this._corners.set(nextPoints[i].vec, offsets[k]!)
        })
        this._setCurve(object, next)
        this.selectedPoint = res && res.index >= 0 ? res.index : null
        this._syncPending(object)
        this._changed(object, 'smooth')
        this._record(before, this._snapshot(object))
        return true
    }

    /**
     * The kept handles ({@link _corners}) of each anchor of `from` go to the same anchor of `to`, a copy of the curve with
     * new vectors and the same anchors in the same order
     */
    private _moveCorners(from: Curve<any>, to: Curve<any>) {
        const a = getCurveEditPoints(from), b = getCurveEditPoints(to)
        const ia = anchorsOf(from), ib = anchorsOf(to)
        if (ia.length !== ib.length) return
        ia.forEach((i, k) => {
            const offsets = this._corners.get(a[i].vec)
            if (offsets) this._corners.set(b[ib[k]].vec, offsets)
        })
    }

    /** Make the selected point smooth or sharp (the UI button; a double-click on a point does it too) */
    @uiButton('Smooth point', (p: PathToolPlugin) => ({
        label: () => p._selectedAnchor() !== null && p.isPointSmooth(p.selectedPoint!) ? 'Sharp point' : 'Smooth point',
        hidden: () => !p._active || p._selectedAnchor() === null,
    }))
    toggleSmoothPoint() {
        const i = this._selectedAnchor()
        if (i === null) return
        this.setPointSmooth(i, !this.isPointSmooth(i))
        this._update()
    }

    /** Make each point of the path smooth (the UI button) */
    @uiButton('Smooth all points', (p: PathToolPlugin) => ({hidden: () => !p._active || !p._object}))
    smoothAll() {
        this.setSmooth(true)
        this._update()
    }

    /** Make each point of the path sharp: straight segments (the UI button) */
    @uiButton('Sharp all points', (p: PathToolPlugin) => ({hidden: () => !p._active || !p._object}))
    sharpAll() {
        this.setSmooth(false)
        this._update()
    }

    // region state

    /** The selected point when it is an anchor, else null */
    private _selectedAnchor() {
        const i = this.selectedPoint
        return i !== null && this.getPoints()[i]?.kind === 'anchor' ? i : null
    }

    private _selectedChanged() {
        this.uiConfig?.uiRefresh?.(true, 'postFrame')
        this.dispatchEvent({type: 'stateChange'})
    }

    private _selected(): IObject3D | null {
        return this._viewer?.getPlugin<PickingPlugin>('PickingPlugin')?.getSelectedObject() ?? null
    }

    private _start() {
        this._active = true
        this._layer.active = true
    }

    private _setObject(object: IObject3D | null) {
        this._object = object
        this.selectedPoint = null
        this._pending = null
        if (object) this.dispatchEvent({type: 'editStart', object})
    }

    private _setPen(on: boolean) {
        if (on === this._pen) return
        this._pen = on
        this._hover = null
        this._insert = null
        if (on) {
            // continue from the selected end, else the last point; a closed path has no end
            const ends = getCurveEnds(curveOf(this._object))
            if (this._object) this._activeEnd = !ends || this._closed() ? null : this.selectedPoint === ends.start ? 'start' : 'end'
            this._pending = null
            // a smooth end goes on smooth: the free handle is the mirror of its handle
            if (this._object) this._syncPending(this._object)
            window.addEventListener('keydown', this._onKey, {capture: true})
            window.addEventListener('keyup', this._onKeyUp, {capture: true})
            // not capture: the blur of an element does not bubble, only the window blur reaches here
            window.addEventListener('blur', this._onBlur)
            window.addEventListener('dblclick', this._onPenDbl, {capture: true})
        } else {
            this._activeEnd = null
            this._pending = null
            this._draft = null
            this._space = false
            this._alt = false
            this._orbit = false
            this._pulling = false
            window.removeEventListener('keydown', this._onKey, {capture: true})
            window.removeEventListener('keyup', this._onKeyUp, {capture: true})
            window.removeEventListener('blur', this._onBlur)
            window.removeEventListener('dblclick', this._onPenDbl, {capture: true})
        }
    }

    /** The hint, the cursor, the overlay and the UI follow the state */
    private _update() {
        this._setHint()
        this._cursor()
        this._layer.redraw()
        this.uiConfig?.uiRefresh?.(true)
        this.dispatchEvent({type: 'stateChange'})
    }

    /** The hint of the state: the keys of the drag of a point during one */
    private _setHint() {
        if (!this._active) return
        const k = (id: string) => {
            const key = this._viewer?.actions?.shortcutOf(id)
            const first = Array.isArray(key) ? key[0] : key
            return first ? `<kbd>${formatShortcut(first)}</kbd> ` : ''
        }
        const axes = (['x', 'y', 'z'] as Axis[]).filter(a => a !== this._lock).map(a => k('pathTool.axis' + a.toUpperCase())).join('')
        // the pen with no active end: the path is closed
        const drawing = this._pen && (this._activeEnd || !this._object)
        this._layer.hint = this._dragOrigin ?
            this._lock ?
                `On the ${this._lock.toUpperCase()} axis · ${k('pathTool.axis' + this._lock.toUpperCase())}Unlock · ${axes}Another axis · ${k('pathTool.back')}Cancel` :
                `${axes}Lock an axis · <kbd>Shift</kbd> Keep the height · ${k('pathTool.back')}Cancel` :
            !this._pen ?
                `Drag a point to move it${this._arrowPoint() !== null ? ', or an arrow along its axis' : ''} · Click <b>+</b> to add a point · <kbd>Alt</kbd>-click a point to remove it · Double-click a point: smooth or sharp · ${k('pathTool.pen')}Pen · ${k('pathTool.done')}Done` :
                drawing ?
                    `Click to add a point, drag to curve it · ${this._object ? 'Click the first point to close · ' : ''}<kbd>Shift</kbd> Keep the height · <kbd>Space</kbd>-drag Rotate the view · ${k('pathTool.back')}Stop drawing` :
                    `Click the line to add a point · Click elsewhere for a new path · ${k('pathTool.back')}Stop drawing`
    }

    /** X, Y or Z during the drag of a point: lock its axis, or unlock it (the same key again) */
    private _lockAxis(axis: Axis) {
        this._lock = this._lock === axis ? null : axis
        this._layer.updateDrag()
        this._setHint()
        this._layer.redraw()
    }

    private _closed() {
        return !!getCurveEnds(curveOf(this._object))?.closed || !!genParams(this._object)?.closePath
    }

    // endregion

    // region curve

    private _setCurve(object: IObject3D, curve: Curve<any>) {
        const g = object.geometry
        const params = genParams(object)
        if (!g || !params) return
        params.curve = curve
        // the generator ui follows the type and the number of points of the curve
        ;(g.userData as any).__generationParamsUiType = ''
    }

    /** Regenerate the geometry; `final` (not during a drag) also refreshes its ui and the overlay */
    private _changed(object: IObject3D, change: PathToolPluginEventMap['pointChange']['change'], final = true) {
        const g = object.geometry
        g?.setDirty?.({regenerate: true})
        if (final) {
            (g as any)?.uiConfig?.uiRefresh?.(true, 'postFrame')
            this._layer.redraw()
        }
        this.dispatchEvent({type: 'pointChange', object, change})
    }

    /**
     * A move with the pen on, for the free handle of the active end (the one of the next point, world): it moves with the
     * active end; it turns with the other handle of a smooth end (as `curvePointMover` turns the other handle), its
     * length stays
     */
    private _movePending(object: IObject3D, index: number, from: Vector3, to: Vector3) {
        const curve = curveOf(object), ends = getCurveEnds(curve)
        const end = !ends ? -1 : this._activeEnd === 'start' ? ends.start : this._activeEnd === 'end' ? ends.end : -1
        if (!this._pending || object !== this._object || end < 0) return
        if (index === end) {
            this._pending.add(to).sub(from)
            return
        }
        const points = getCurveEditPoints(curve), c = points[index]
        if (c?.kind !== 'control' || c.anchors.length !== 1 || c.anchors[0] !== end) return
        const a = this._world(object, points[end].vec)
        const d0 = from.clone().sub(a), d1 = this._pending.clone().sub(a), dir = a.clone().sub(to)
        const l0 = d0.length(), l1 = d1.length()
        if (l0 < 1e-9 || l1 < 1e-9 || d0.dot(d1) / (l0 * l1) > -0.9999 || dir.lengthSq() < 1e-18) return
        this._pending.copy(a).addScaledVector(dir.normalize(), l1)
    }

    /** With the pen on: the free handle of the active end is the mirror of its handle in the curve, none for a corner */
    private _syncPending(object: IObject3D) {
        const curve = curveOf(object), ends = getCurveEnds(curve)
        if (!this._pen || object !== this._object || !ends || !this._activeEnd) return
        const m = this._mirror(getCurveEditPoints(curve), this._activeEnd === 'start' ? ends.start : ends.end)
        this._pending = m ? this._world(object, m) : null
    }

    private _snapshot(object: IObject3D): CurveState {
        const curve = curveOf(object)!
        return {object, curve, values: snapshotCurve(curve)}
    }

    private _restore = (s: CurveState) => {
        // an undo or redo during a drag: the drag ends first (its press state comes back, with no undo step)
        this._layer.cancelDrag()
        if (curveOf(s.object) !== s.curve) this._setCurve(s.object, s.curve)
        restoreCurve(s.curve, s.values)
        const n = getCurveEditPoints(s.curve).length
        if (this.selectedPoint !== null && this.selectedPoint >= n) this.selectedPoint = null
        if (s.object === this._object) {
            this._pending = null
            // an undo of a close with the pen on: the pen goes on from the end again
            if (this._closed()) this._activeEnd = null
            else if (this._pen && !this._activeEnd) this._activeEnd = 'end'
            // the free handle of a smooth active end: the mirror of its handle, as the pen made it
            this._syncPending(s.object)
        }
        this._changed(s.object, 'restore')
        if (s.object === this._object) this._update()
    }

    private _record(before: CurveState, after: CurveState) {
        this._viewer?.getPlugin<UndoManagerPlugin>('UndoManagerPlugin')?.undoManager?.record({
            undo: () => this._restore(before),
            redo: () => this._restore(after),
        })
    }

    private _world(object: IObject3D, p: {x: number, y: number, z?: number}) {
        return new Vector3(p.x, p.y, p.z ?? 0).applyMatrix4(object.matrixWorld)
    }

    private _local(object: IObject3D, p: Vector3) {
        return object.worldToLocal(p.clone())
    }

    private _samplesWorld(object: IObject3D, curve: Curve<any>) {
        return samples(curve, !!genParams(object)?.closePath).map(p => this._world(object, p))
    }

    /** The world position of the active end, or of the first point of a new path */
    private _endPoint(): Vector3 | null {
        if (this._draft) return this._draft.p
        const object = this._object, curve = curveOf(object), ends = getCurveEnds(curve)
        if (!object || !ends || !this._activeEnd) return null
        return this._world(object, getCurveEditPoints(curve)[this._activeEnd === 'start' ? ends.start : ends.end].vec)
    }

    /** The handle of an anchor that is not on the side of a new curve, mirrored: a smooth joint (local), or none */
    private _mirror(points: CurveEditPoint[], anchor: number): Vector3 | undefined {
        const c = points.find(q => q.kind === 'control' && q.anchors.length === 1 && q.anchors[0] === anchor)
        const a = points[anchor].vec as Vector3
        if (!c || (c.vec as Vector3).distanceToSquared(a) < 1e-12) return undefined
        return a.clone().multiplyScalar(2).sub(c.vec as Vector3)
    }

    // endregion

    // region pen

    /**
     * The surface under the pointer (a model, or the visible ground of a ground plugin), else the ground plane: at the
     * height of the visible ground, else y = 0. With `keepHeight` (Shift), or when the pointer misses the ground (above
     * the horizon), the level plane through the active end. A plane hit farther than {@link MAX_PLANE_DEPTH} (near the
     * horizon), or none (the camera looks level, at the height of the plane), goes on a plane facing the camera through
     * the active end, else the camera target.
     */
    private _place(s: Vector2, keepHeight = false): Vector3 | null {
        const viewer = this._viewer!
        const camera = viewer.scene.mainCamera
        const ray = this._layer.raycasterAt(s)
        const end = this._endPoint()
        const maxDistance = MAX_PLANE_DEPTH * camera.position.distanceTo(camera.target)
        const near = (p: Vector3 | null) => p && p.distanceTo(ray.ray.origin) <= maxDistance ? p : null
        // the ground mesh of a ground plugin (BaseGroundPlugin) is in the scene, outside the model root
        const ground = viewer.scene.children.find(o => o.userData.isGroundMesh && (o as any).isMesh && isVisible(o))
        const groundY = ground ? new Vector3().setFromMatrixPosition(ground.matrixWorld).y : 0
        if (!(keepHeight && end)) {
            const hit = ray.intersectObjects(ground ? [viewer.scene.modelRoot, ground] : [viewer.scene.modelRoot], true)
                // not a fat line (its quads face the camera): LineSegments2, also Line2 and the MeshLine classes
                .find(h => (h.object as any).isMesh && !(h.object as any).isLineSegments2 && isVisible(h.object))
            if (hit) return hit.point.clone()
            const onGround = near(onPlane(ray.ray, new Plane(UP, -groundY)))
            if (onGround) return onGround
        }
        const level = near(onPlane(ray.ray, new Plane(UP, -(end?.y ?? groundY))))
        if (level) return level
        return onPlane(ray.ray, new Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new Vector3()), end ?? camera.target))
    }

    /** The place on the edited line nearest to a point in the container, within {@link LINE_DISTANCE} */
    private _lineAt(s: Vector2): {segment: number, t: number, position: Vector3} | null {
        const object = this._object, curve = curveOf(object)
        if (!object || !curve) return null
        const viewport = this._layer.viewport()
        let best: {segment: number, t: number, position: Vector3} | null = null, bestD = LINE_DISTANCE
        const a = new Vector2(), b = new Vector2(), ab = new Vector2()
        for (const seg of getCurveSegments(curve)) {
            let prev: {x: number, y: number} | null = null
            for (let i = 0; i <= SEGMENT_SAMPLES; i++) {
                const q = this._layer.project(this._world(object, seg.at(i / SEGMENT_SAMPLES)), viewport)
                if (q.behind) {
                    prev = null
                    continue
                }
                if (prev) {
                    a.set(prev.x, prev.y)
                    b.set(q.x, q.y)
                    ab.subVectors(b, a)
                    const u = Math.max(0, Math.min(1, s.clone().sub(a).dot(ab) / (ab.lengthSq() || 1)))
                    const d = a.clone().addScaledVector(ab, u).distanceTo(s)
                    if (d < bestD) {
                        bestD = d
                        const t = (i - 1 + u) / SEGMENT_SAMPLES
                        best = {segment: seg.index, t, position: this._world(object, seg.at(t))}
                    }
                }
                prev = q
            }
        }
        // not at an end of a segment: that is a point
        return best && best.t > 0.02 && best.t < 0.98 ? best : null
    }

    /**
     * A pen drag that pulls out the handles of a new point: `set` gets the free handle (world; null: a corner), as
     * the release would make it. On a level plane, so a path on the floor stays on it; on a plane facing the camera when
     * the camera looks along the floor.
     */
    private _pull(p: Vector3, start: Vector2, set: (out: Vector3 | null) => void, undo?: {before: CurveState, object: IObject3D}): ScreenHandleDrag<CurveState | null> {
        const view = this._viewer!.scene.mainCamera.getWorldDirection(new Vector3())
        const n = Math.abs(view.y) > 0.25 ? UP.clone() : view.negate()
        this._pulling = true
        return {
            origin: p,
            plane: new Plane().setFromNormalAndCoplanarPoint(n, p),
            // with no undo step (the first point, the second one that made the object): a cancel (Esc) puts back the
            // corner of the press, null
            before: undo ? undo.before : null,
            record: undo ? 'always' : undefined,
            snapshot: undo ? () => this._snapshot(undo.object) : undefined,
            restore: (s) => s ? this._restore(s) : set(null),
            move: (hit, e) => {
                set(this._layer.pointer(e).distanceTo(start) < CORNER_DRAG ? null : hit.clone())
                this._layer.redraw()
            },
            // also a lost release (window blur, pointercancel, a move with no button): the handles of the last move stay
            end: () => {
                this._pulling = false
                this._cursor()
            },
        }
    }

    /** The handle (vector) of the new end point towards the curve, to set while pulling */
    private _inHandle(curve: Curve<any>, index: number) {
        return getCurveEditPoints(curve).find(q => q.kind === 'control' && q.anchors.length === 1 && q.anchors[0] === index)
    }

    /** A pen point on the empty canvas: the first one of a new path, the second one (the object), or one more */
    private _penPoint(e: PointerEvent, s: Vector2): ScreenHandleDrag<CurveState | null> | boolean {
        if (!this._activeEnd && this._object) {
            // no end to add to (a closed path): a new path
            this.draw()
        }
        const p = this._place(s, e.shiftKey)
        if (!p) return true
        this._hover = null
        const draft = this._draft
        if (!this._object && !draft) {
            const d = this._draft = {p, out: null as Vector3 | null}
            this._update()
            return this._pull(p, s, (out) => d.out = out)
        }
        if (!this._object && draft) {
            const object = this._create(draft.p, draft.out, p)
            if (!object) return true
            this._draft = null
            const curve = curveOf(object)!
            const index = getCurveEditPoints(curve).length - 1
            this.selectedPoint = index
            this._update()
            return this._pullIn(object, curve, index, p, s)
        }
        const object = this._object!, curve = curveOf(object)!
        const before = this._snapshot(object)
        const res = extendCurve(curve, this._activeEnd === 'start', this._local(object, p), {
            endHandle: this._pending ? this._local(object, this._pending) : undefined,
            cubic: true,
        })
        if (!res) return true
        this._setCurve(object, res.curve)
        this._pending = null
        this.selectedPoint = res.index
        this._changed(object, 'add')
        this._update()
        return this._pullIn(object, res.curve, res.index, p, s, before)
    }

    /** The drag after a new end point: its handles (a cubic), or the point itself (a spline) */
    private _pullIn(object: IObject3D, curve: Curve<any>, index: number, p: Vector3, s: Vector2, before?: CurveState): ScreenHandleDrag<CurveState | null> | boolean {
        const handle = this._inHandle(curve, index)
        const undo = before ? {before, object} : undefined
        if (!handle) return this._pointDrag(object, index, before) ?? true
        return this._pull(p, s, (out) => {
            this._pending = out
            const inside = out ? p.clone().multiplyScalar(2).sub(out) : p
            handle.vecs.forEach(v => (v as Vector3).copy(this._local(object, inside)))
            this._changed(object, 'move', false)
        }, undo)
    }

    /** The new path object from its first two points (world) and the handle of the first one */
    private _create(a: Vector3, aOut: Vector3 | null, b: Vector3): IObject3D | undefined {
        const viewer = this._viewer
        const gen = viewer?.getPlugin(GeometryGeneratorPlugin)
        if (!viewer || !gen) return undefined
        // the path goes in the model root, which can be moved or scaled (modelRootScale)
        const root = viewer.scene.modelRoot
        root.updateWorldMatrix(true, false)
        const toRoot = (v: Vector3) => root.worldToLocal(v.clone())
        const ra = toRoot(a), rb = toRoot(b), rOut = aOut ? toRoot(aOut) : ra.clone()
        const center = ra.clone().add(rb).multiplyScalar(0.5)
        const path = new CurvePath3()
        const p0 = ra.sub(center), p1 = rb.sub(center)
        path.add(new CubicBezierCurve3(p0, rOut.sub(center), p1.clone(), p1))
        // 32 divisions for each curve, so every point of the path is a vertex of the line
        const obj = gen.generateObject('line', {curve: path, segments: 32, samplePerCurve: true}) as IObject3D
        // the default line material: LineMaterial2 (fat lines), or a basic line material with `UseMeshLines` false
        const material = obj.material as {color?: Color, linewidth?: number} | undefined
        material?.color?.set(this.color)
        if (material?.linewidth !== undefined) material.linewidth = this.linewidth
        obj.name = `Path ${++this._count}`
        obj.position.copy(center)
        const add = () => {
            root.add(obj)
            viewer.scene.setDirty({refreshScene: true})
        }
        const remove = () => {
            obj.removeFromParent()
            viewer.scene.setDirty({refreshScene: true})
        }
        add()
        obj.updateWorldMatrix(true, false)
        viewer.getPlugin<UndoManagerPlugin>('UndoManagerPlugin')?.undoManager?.record({undo: remove, redo: add})
        this._created = obj
        this._setObject(obj)
        this.dispatchEvent({type: 'created', object: obj})
        return obj
    }

    /** Close the path from the active end to the other one (one undo step). False when it cannot close */
    private _close(): boolean {
        const object = this._object, curve = curveOf(object), ends = getCurveEnds(curve)
        if (!object || !curve || !ends || !this._activeEnd) return false
        const points = getCurveEditPoints(curve)
        const pending = this._pending ? this._local(object, this._pending) : undefined
        const atStart = this._activeEnd === 'start'
        const next = closeCurve(curve, atStart ?
            {startHandle: pending, endHandle: this._mirror(points, ends.end)} :
            {endHandle: pending, startHandle: this._mirror(points, ends.start)})
        if (!next) return false
        const before = this._snapshot(object)
        this._setCurve(object, next)
        this._activeEnd = null
        this._pending = null
        this.selectedPoint = null
        this._changed(object, 'close')
        this._record(before, this._snapshot(object))
        this._update()
        return true
    }

    // endregion

    // region overlay

    private _draw() {
        const object = this._object, layer = this._layer
        const curve = curveOf(object)
        if (object && (!curve || !isInScene(object))) {
            // removed from the scene (e.g. an undo of its creation) or no curve anymore
            queueMicrotask(() => this._object === object && this.stop())
            return
        }
        const end = this._endPoint()
        if (object && curve) {
            object.updateWorldMatrix(true, false)
            layer.polyline(this._samplesWorld(object, curve))
            const points = getCurveEditPoints(curve)
            const world = points.map(p => this._world(object, p.vec))
            points.forEach((p, i) => p.anchors.forEach(a => layer.line(world[i], world[a])))
            if (!this._pen) {
                const viewport = layer.viewport()
                for (const seg of getCurveSegments(curve)) {
                    const a = layer.project(world[seg.from], viewport), b = layer.project(world[seg.to], viewport)
                    if (a.behind || b.behind || Math.hypot(a.x - b.x, a.y - b.y) < ADD_MIN_SPACING) continue
                    layer.handle({id: 'add' + seg.index, position: this._world(object, seg.mid), shape: 'plus', size: 12, cursor: 'copy', data: {kind: 'add', segment: seg.index}})
                }
            }
            const ends = getCurveEnds(curve)
            const active = this._activeEnd && ends ? this._activeEnd === 'start' ? ends.start : ends.end : -1
            const other = this._activeEnd && ends ? this._activeEnd === 'start' ? ends.end : ends.start : -1
            points.forEach((p, i) => {
                // a handle on its point (a corner): not drawn, so a press there takes the point
                if (p.kind === 'control' && p.anchors.length === 1 && (p.vec as Vector3).equals(points[p.anchors[0]].vec as Vector3)) return
                const closes = this._pen && i === other
                layer.handle({
                    id: 'p' + i,
                    position: world[i],
                    shape: p.kind === 'anchor' ? this._pen ? 'square' : 'dot' : 'ring',
                    size: p.kind === 'anchor' ? 9 : 7,
                    selected: this.selectedPoint === i || i === active,
                    hitRadius: closes ? CLOSE_DISTANCE : undefined,
                    cursor: closes ? 'pointer' : undefined,
                    data: {kind: 'point', index: i},
                })
            })
            const arrows = this._arrowPoint()
            if (arrows !== null) this._drawArrows(world[arrows], arrows)
            if (this._lock && this._dragOrigin) {
                // the line of the locked axis, through the point at the press
                const camera = this._viewer!.scene.mainCamera
                const length = 2 * camera.position.distanceTo(this._dragOrigin), dir = AXES[this._lock]
                const guide = Array.from({length: 21}, (_, i) => this._dragOrigin!.clone().addScaledVector(dir, length * (i / 10 - 1)))
                layer.polyline(guide, `sh-line sh-guide sh-axis-${this._lock}`)
            }
        }
        if (this._draft) layer.handle({id: 'draft', position: this._draft.p, shape: 'square', size: 9, selected: true, data: {kind: 'draft'}})
        const free = this._draft?.out ?? this._pending
        if (end && free) {
            layer.line(end, free)
            layer.handle({id: 'pending', position: free, shape: 'ring', size: 7, hitRadius: 0, data: {kind: 'draft'}})
        }
        if (!this._pen) return
        if (this._insert) layer.handle({id: 'insert', position: this._insert.position, shape: 'plus', size: 12, hitRadius: 0, data: {kind: 'draft'}})
        else if (this._hover && end && !this._pulling) {
            // the next segment, to the pointer: a 3D cubic, sampled (its projection is not an SVG cubic)
            const c = new CubicBezierCurve3(end.clone(), (free ?? end).clone(), this._hover.clone(), this._hover.clone())
            layer.polyline(c.getPoints(20), 'sh-path sh-preview')
        }
        if (this._hover && !this._insert && !this._pulling) layer.handle({id: 'pointer', position: this._hover, shape: 'dot', size: 7, hitRadius: 0, data: {kind: 'draft'}})
    }

    /** The selected point when it has the axis arrows (edit, a 3D curve, no drag), else null */
    private _arrowPoint() {
        const i = this.selectedPoint
        if (this._pen || i === null || this._layer.dragging) return null
        const point = getCurveEditPoints(curveOf(this._object))[i]
        return (point?.vec as Vector3 | undefined)?.isVector3 ? i : null
    }

    /** The arrows of the world axes on a point, a drag of one moves the point along its axis */
    private _drawArrows(position: Vector3, index: number) {
        const layer = this._layer, camera = this._viewer!.scene.mainCamera
        const viewport = layer.viewport()
        const o = layer.project(position, viewport)
        if (o.behind) return
        // the world length of AXIS_LENGTH px at the point, from a short step to the right of the camera
        const step = camera.position.distanceTo(position) * 0.01 || 1
        const r = layer.project(position.clone().addScaledVector(new Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize(), step), viewport)
        const px = Math.hypot(r.x - o.x, r.y - o.y) / step
        if (!(px > 0)) return
        for (const axis of ['x', 'y', 'z'] as Axis[]) {
            const tip = position.clone().addScaledVector(AXES[axis], AXIS_LENGTH / px)
            const t = layer.project(tip, viewport)
            if (t.behind || Math.hypot(t.x - o.x, t.y - o.y) < AXIS_MIN) continue
            layer.line(position, tip, `sh-line sh-axis sh-axis-${axis}`)
            layer.handle({id: 'axis' + axis, position: tip, shape: 'diamond', size: 10, className: `sh-axis-${axis}`, data: {kind: 'axis', index, axis}})
        }
    }

    /** A crosshair with the pen; grab while Space or Alt is held, grabbing during the orbit */
    private _cursor() {
        this._layer.canvasCursor = !this._pen ? '' : this._orbit ? 'grabbing' : !this._pulling && (this._space || this._alt) ? 'grab' : this._insert ? 'copy' : 'crosshair'
    }

    // endregion

    // region input

    /**
     * The drag of point `index`; Shift (also pressed during the drag) keeps its height. A 3D point moves along an axis
     * while it is locked ({@link _lock}: its arrow, or X, Y or Z during the drag).
     */
    private _pointDrag(object: IObject3D, index: number, before?: CurveState): ScreenHandleDrag<CurveState> | undefined {
        const curve = curveOf(object)
        const point = getCurveEditPoints(curve)[index]
        // the vectors of the point from the press: the drag moves them also over another point
        const mover = curve && curvePointMover(curve, index)
        if (!curve || !point || !mover) return undefined
        const origin = this._world(object, point.vec)
        const camera = this._viewer!.scene.mainCamera
        let plane: ScreenHandleDrag['plane']
        if (!(point.vec as Vector3).isVector3) plane = this._planeOf2D(object, origin)
        else {
            // the height stays while Shift is held: a level plane through the point now, or the camera plane at its height
            // when the camera looks along the floor
            plane = (e, current) => e.shiftKey && Math.abs(camera.getWorldDirection(new Vector3()).y) > 0.2 ?
                new Plane().setFromNormalAndCoplanarPoint(UP, current) : undefined
        }
        let lastY = origin.y, keepY: number | null = null
        const last = origin.clone()
        const is3 = (point.vec as Vector3).isVector3
        if (is3) this._dragOrigin = origin
        this._setHint()
        return {
            origin,
            plane,
            axis: is3 ? () => this._lock ? AXES[this._lock] : undefined : undefined,
            before,
            record: before ? 'always' : 'moved',
            snapshot: () => this._snapshot(object),
            restore: this._restore,
            move: (p, e) => {
                if (is3 && e.shiftKey && !this._lock) {
                    keepY ??= lastY
                    p.y = keepY
                } else keepY = null
                lastY = p.y
                mover(this._local(object, p))
                this._movePending(object, index, last, p)
                last.copy(p)
                this._changed(object, 'move', false)
            },
            end: () => {
                this._dragOrigin = null
                this._lock = null
                this._setHint()
                ;(object.geometry as any)?.uiConfig?.uiRefresh?.(true, 'postFrame')
            },
        }
    }

    private _press(h: ScreenHandle<PathHandle>, e: PointerEvent): ScreenHandleDrag<CurveState | null> | boolean | undefined {
        const object = this._object
        const d = h.data
        this._pressedPoint = d.kind === 'point' ? d.index : null
        if (this._pen && this._orbitKey(e)) return undefined
        // the first point of a new path: a press on it does nothing (the second click of a double-click)
        if (d.kind === 'draft') return true
        if (!object) return undefined
        if (d.kind === 'add') {
            if (e.altKey) return true
            return this._insertAt(object, d.segment, 0.5, e)
        }
        if (d.kind === 'axis') {
            if (e.altKey) return true
            this._lock = d.axis
            const drag = this._pointDrag(object, d.index)
            if (!drag) this._lock = null
            return drag
        }
        if (e.altKey) {
            this.removePoint(d.index)
            this._update()
            return true
        }
        // Cmd on a Mac (Ctrl-click is the context menu there)
        if ((isMacPlatform() ? e.metaKey : e.ctrlKey) && this.getPoints()[d.index]?.kind === 'anchor') return this._bend(object, d.index, this._layer.pointer(e))
        const curve = curveOf(object), ends = getCurveEnds(curve)
        if (this._pen && ends && !this._closed()) {
            const active = this._activeEnd === 'start' ? ends.start : this._activeEnd === 'end' ? ends.end : -1
            const other = this._activeEnd === 'start' ? ends.end : this._activeEnd === 'end' ? ends.start : -1
            if (d.index === other && this._close()) return true
            if (d.index !== active && (d.index === ends.start || d.index === ends.end)) {
                // an end point: a click continues the path from it, a drag moves it
                const which = d.index === ends.start ? 'start' : 'end'
                const drag = this._pointDrag(object, d.index)
                if (!drag) return undefined
                const end = drag.end
                drag.end = (moved) => {
                    end?.(moved)
                    if (moved) return
                    this._activeEnd = which
                    this._pending = null
                    this._update()
                }
                this.selectedPoint = d.index
                return drag
            }
        }
        this.selectedPoint = d.index
        return this._pointDrag(object, d.index)
    }

    /**
     * The plane of a 2D curve (the xy plane of the object) through a world point, for a drag of one of its points;
     * undefined (the plane facing the camera) when the camera looks along it
     */
    private _planeOf2D(object: IObject3D, origin: Vector3): Plane | undefined {
        // the normal matrix: with a sheared world matrix (a rotated child of a non-uniform scale) the z axis is not the normal
        const n = new Vector3(0, 0, 1).applyMatrix3(new Matrix3().getNormalMatrix(object.matrixWorld)).normalize()
        const view = this._viewer!.scene.mainCamera.getWorldDirection(new Vector3())
        return Math.abs(n.dot(view)) > 0.15 ? new Plane().setFromNormalAndCoplanarPoint(n, origin) : undefined
    }

    /**
     * Ctrl-drag (Cmd on a Mac) of an anchor: pull out new handles, as the bend tool of Figma. The handle towards the next
     * anchor follows the pointer, the other one is its mirror; a click makes the point a corner. One undo step; a line
     * or a spline becomes cubic Beziers first.
     */
    private _bend(object: IObject3D, index: number, s: Vector2): ScreenHandleDrag<CurveState | null> | boolean {
        const curve = curveOf(object)
        const res = curve && curveToBezier(curve, index)
        if (!res || res.index < 0) return true
        const before = this._snapshot(object)
        if (res.curve !== curve) this._setCurve(object, res.curve)
        const points = getCurveEditPoints(res.curve)
        const {next, prev} = getCurvePointHandles(res.curve, res.index)
        const a = points[res.index].vec
        const anchor = new Vector3(a.x, a.y, (a as Vector3).z ?? 0)
        this.selectedPoint = res.index
        this._changed(object, 'smooth')
        this._update()
        const set = (out: Vector3 | null) => {
            const o = out ? this._local(object, out) : anchor
            const m = anchor.clone().multiplyScalar(2).sub(o)
            if (next !== null) points[next].vecs.forEach(v => v.copy(o as any))
            if (prev !== null) points[prev].vecs.forEach(v => v.copy(m as any))
            this._syncPending(object)
            this._changed(object, 'move', false)
        }
        const drag = this._pull(this._world(object, a), s, set, {before, object})
        // the handles of a 2D curve stay in its plane, not on the level plane of the pen
        if (!(a as Vector3).isVector3) drag.plane = this._planeOf2D(object, drag.origin)
        const {end, restore} = drag
        // a cancel (Esc, an undo) restores the press state first: no corner then
        let cancelled = false
        drag.restore = (state) => {
            cancelled = true
            restore?.(state)
        }
        drag.end = (moved) => {
            if (!moved && !cancelled) set(null)
            end?.(moved)
        }
        return drag
    }

    /** Add a point at `t` of a segment and drag it: one undo step for both, from the state before the add */
    private _insertAt(object: IObject3D, segment: number, t: number, e?: PointerEvent): ScreenHandleDrag<CurveState> | boolean {
        const curve = curveOf(object)
        if (!curve) return true
        const before = this._snapshot(object)
        const res = addCurvePoint(curve, segment, t)
        if (!res) return true
        this._setCurve(object, res.curve)
        this.selectedPoint = res.index
        this._insert = null
        this._changed(object, 'add')
        if (e) this._update()
        return this._pointDrag(object, res.index, before) ?? true
    }

    /** A left press on the canvas that no handle took: the pen takes it (a point, or a point on the line) */
    private _pressCanvas(e: PointerEvent, s: Vector2): ScreenHandleDrag<CurveState | null> | boolean | undefined {
        this._pressedPoint = null
        if (!this._pen || !this._viewer) return undefined
        // Space or Alt: the orbit controls rotate, until the button is released
        this._orbit = this._orbitKey(e)
        if (this._orbit) {
            this._hover = null
            this._cursor()
            this._layer.redraw()
            return undefined
        }
        const on = this._object ? this._lineAt(s) : null
        if (on) return this._insertAt(this._object!, on.segment, on.t, e)
        return this._penPoint(e, s)
    }

    private _click(e: PointerEvent) {
        const object = this._object, curve = curveOf(object)
        if (this._pen || !object || !curve) return
        // a click on the line keeps editing, a click away from it (empty space or another object) ends it
        if (this._layer.distanceTo(this._layer.pointer(e), this._samplesWorld(object, curve)) > LINE_DISTANCE) this.stop()
        else if (this.selectedPoint !== null) {
            this.selectedPoint = null
            this._layer.redraw()
        }
    }

    /** Space or Alt is held: a left drag rotates the camera */
    private _orbitKey(e: {altKey: boolean}) {
        return this._space || e.altKey
    }

    private _held(space: boolean, alt: boolean) {
        if (space === this._space && alt === this._alt) return
        this._space = space
        this._alt = alt
        this._hover = null // no preview to the pointer while rotating; the next move places it again
        this._cursor()
        this._layer.redraw()
    }

    /** The end of an orbit drag: its release, a window blur, or a move with no button (a missed release) */
    private _endOrbit() {
        if (!this._orbit) return
        this._orbit = false
        this._cursor()
        this._layer.redraw()
    }

    /** A pointer move that is not a drag of the layer: the pen preview, or the end of an orbit */
    private _onMove(e: PointerEvent, s: Vector2) {
        if (!this._pen) return
        if (e.buttons === 0) this._endOrbit()
        this._held(this._space, e.altKey)
        if (this._orbit) return
        const free = e.target === this._viewer?.canvas && !e.buttons && !this._orbitKey(e) && !this._layer.hovered
        this._insert = free && this._object ? this._lineAt(s) : null
        this._hover = free && !this._insert && (this._activeEnd || !this._object) ? this._place(s, e.shiftKey) : null
        this._cursor()
        this._layer.redraw()
    }

    /** Escape: cancel the drag, else turn the pen off (a new path with one point ends), else end the tool */
    private _escape() {
        if (this._layer.dragging) this._layer.cancelDrag()
        else if (this._pen) this.setPen(false)
        else this.stop()
    }

    /** Delete or Backspace: remove the selected point, else (drawing) the last drawn one */
    private _removeKey() {
        if (this._layer.dragging) return
        if (this.selectedPoint !== null) this.removePoint(this.selectedPoint)
        else if (this._pen && this._draft) this._draft = null
        else if (this._pen && this._activeEnd) {
            const ends = getCurveEnds(curveOf(this._object))
            if (ends) this.removePoint(this._activeEnd === 'start' ? ends.start : ends.end)
        }
        this._update()
    }

    private _onDbl = (e: MouseEvent) => {
        const viewer = this._viewer
        if (!viewer || this.isDisabled() || this._pen) return
        // on a point of the edited path (its second press, no hover on a touch screen): smooth or sharp
        const i = this._pressedPoint
        this._pressedPoint = null
        if (this._active && i !== null && this.getPoints()[i]?.kind === 'anchor') {
            this.setPointSmooth(i, !this.isPointSmooth(i))
            this._update()
            return
        }
        if (!this.editOnDoubleClick) return
        const s = this._layer.pointer(e)
        const found = {object: null as IObject3D | null, d: PICK_DISTANCE}
        viewer.scene.modelRoot.traverseVisible((o) => {
            const object = o as IObject3D
            const curve = curveOf(object)
            if (!curve || !this.canEdit(object)) return
            object.updateWorldMatrix(true, false)
            const d = this._layer.distanceTo(s, this._samplesWorld(object, curve))
            if (d <= found.d) {
                found.object = object
                found.d = d
            }
        })
        if (found.object) this.edit(found.object)
    }

    /** A double-click with the pen turns it off (its second click was on the point of the first one: nothing added) */
    private _onPenDbl = (e: MouseEvent) => {
        if (e.target !== this._viewer?.canvas || this._orbitKey(e)) return
        e.stopPropagation()
        this.setPen(false)
    }

    /** Space and Alt are held keys (not actions): Space with a drag rotates the camera while the pen is on */
    private _onKey = (e: KeyboardEvent) => {
        if (e.key === 'Alt') this._held(this._space, true) // not taken: only for the cursor
        if (!isSpace(e) || !this._layer.ownsKey(e)) return
        // no page scroll and no other handler; also each key repeat
        e.preventDefault()
        e.stopImmediatePropagation()
        this._held(true, this._alt)
    }

    private _onKeyUp = (e: KeyboardEvent) => {
        if (isSpace(e)) {
            // a focused element clicks on the keyup of Space
            if (this._layer.ownsKey(e)) {
                e.preventDefault()
                e.stopImmediatePropagation()
            }
            this._held(false, this._alt)
        } else if (e.key === 'Alt') this._held(this._space, false)
    }

    /** A keyup or a pointerup after the window lost the focus never comes (the layer ends a drag of a point) */
    private _onBlur = () => {
        this._endOrbit()
        this._held(false, false)
    }

    // endregion
}
