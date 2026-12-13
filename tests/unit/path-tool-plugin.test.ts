/**
 * PathToolPlugin: the edit state (drag, add, remove, undo), the pen (points from clicks and drags, the path object, close,
 * continue, insert on the line), the keys as viewer actions, the orbit keys, and the cleanup. LineHelper: its dots and
 * their picking. No DOM and no WebGL: small fakes for the elements, the window and the viewer.
 */
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi} from 'vitest'
import {
    CatmullRomCurve3,
    CubicBezierCurve3,
    EventDispatcher,
    LineCurve3,
    Mesh,
    MeshBasicMaterial,
    Object3D,
    OrthographicCamera,
    PerspectiveCamera,
    PlaneGeometry,
    Raycaster,
    Scene,
    SplineCurve,
    Vector2,
    Vector3,
} from 'three'

let tp: typeof import('threepipe')
// a cold import of the package entry can take longer than the default 10 s hook timeout
const timeout = 60_000
beforeAll(async() => {
    tp = await import('threepipe')
}, timeout)

type Listener = (e: any) => void

class Listeners {
    private _map = new Map<string, Listener[]>()
    addEventListener(type: string, f: Listener) {
        this._map.set(type, [...this._map.get(type) ?? [], f])
    }
    removeEventListener(type: string, f: Listener) {
        this._map.set(type, (this._map.get(type) ?? []).filter(x => x !== f))
    }
    count(type?: string) {
        return type ? this._map.get(type)?.length ?? 0 : [...this._map.values()].reduce((n, l) => n + l.length, 0)
    }
    fire(type: string, e: any) {
        for (const f of this._map.get(type) ?? []) f({type, ...e})
    }
}

// the node setup has no DOM: an element with what the plugin uses
class FakeElement extends Listeners {
    children: FakeElement[] = []
    parent?: FakeElement
    className = ''
    innerHTML = ''
    style: Record<string, any> = {}
    attributes: Record<string, string> = {}
    isConnected = true
    classList = {
        add: (c: string) => this._classes.add(c),
        remove: (c: string) => this._classes.delete(c),
        contains: (c: string) => this._classes.has(c),
    }
    private _classes = new Set<string>()
    constructor(readonly tagName: string) {
        super()
    }
    get childNodes() {
        return this.innerHTML ? [this.innerHTML] : []
    }
    /** Node.contains: this element or one inside it */
    contains(node: any): boolean {
        return node === this || this.children.some(c => c.contains(node))
    }
    setAttribute(k: string, v: string) {
        this.attributes[k] = v
    }
    appendChild(c: FakeElement) {
        c.parent = this
        this.children.push(c)
        return c
    }
    remove() {
        if (!this.parent) return
        this.parent.children = this.parent.children.filter(x => x !== this)
        this.parent = undefined
    }
}

/** A text field, for the keys typed in it */
const input = {tagName: 'INPUT', closest: (s: string) => s === 'input' ? {type: 'text'} : null}

const W = 800, H = 600
const doc = globalThis.document as any
const saved = {createElement: doc.createElement, createElementNS: doc.createElementNS}
let win: Listeners
beforeAll(() => {
    doc.createElement = (tag: string) => new FakeElement(tag)
    doc.createElementNS = (_: string, tag: string) => new FakeElement(tag)
})
afterAll(() => Object.assign(doc, saved))
beforeEach(() => {
    win = new Listeners()
    vi.stubGlobal('window', win)
    vi.stubGlobal('queueMicrotask', (f: () => void) => f())
})
/** The viewers of a test: their actions are taken off the page after it (`ViewerActions` tracks the viewers) */
const disposers: (() => void)[] = []
afterEach(() => {
    disposers.splice(0).forEach(f => f())
    vi.unstubAllGlobals()
})

/** The actions run async (`ViewerActions.run`): wait for them */
const settle = async() => {
    for (let i = 0; i < 5; i++) await Promise.resolve()
}

/**
 * A viewer with what the tool uses: a canvas in a container, a camera, a model root in a scene, the actions, undo and a
 * picking. `top`: the camera above the ground (for the pen), else in front of the xy plane (for the edit).
 */
function setup({top = false, withUndo = true} = {}) {
    const rect = {left: 20, top: 10, width: W, height: H}
    const container = Object.assign(new FakeElement('div'), {clientHeight: H, getBoundingClientRect: () => rect})
    const canvas = Object.assign(new FakeElement('canvas'), {clientHeight: H, getBoundingClientRect: () => rect})
    container.appendChild(canvas)
    const camera = new PerspectiveCamera(45, W / H, 0.1, 100)
    camera.position.set(0, top ? 10 : 0, 10)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    Object.assign(camera, {target: new Vector3()}) // the orbit target of a threepipe camera
    const scene = new Scene()
    const modelRoot = new Object3D()
    scene.add(modelRoot)
    const gen = new tp.GeometryGeneratorPlugin()
    const undoManager = new tp.JSUndoManager({bindHotKeys: false, limit: 100})
    let selected: any = null
    const picking = {setSelectedObject: vi.fn((o: any) => selected = o), getSelectedObject: () => selected}
    const viewer = new EventDispatcher() as any
    Object.assign(viewer, {
        container, canvas,
        scene: {mainCamera: camera, modelRoot, children: scene.children, setDirty: vi.fn()},
        getPlugin: (p: any) => p === tp.GeometryGeneratorPlugin ? gen : p === 'UndoManagerPlugin' && withUndo ? {undoManager} : p === 'PickingPlugin' ? picking : undefined,
    })
    viewer.actions = new tp.ViewerActions(viewer)
    disposers.push(() => viewer.actions.dispose())
    const plugin = new tp.PathToolPlugin()
    plugin.onAdded(viewer)

    const line = (curve: any, name = 'line') => {
        const o = gen.generateObject('line', {curve, segments: 20}) as any
        o.name = name
        modelRoot.add(o)
        o.updateMatrixWorld(true)
        return o
    }
    /** Client position of a world point */
    const screen = (p: Vector3 | number[]) => {
        const v = (Array.isArray(p) ? new Vector3(...p) : p.clone()).project(camera)
        return {clientX: rect.left + (v.x + 1) / 2 * W, clientY: rect.top + (1 - v.y) / 2 * H}
    }
    const ev = (pos: {clientX: number, clientY: number}, extra: any = {}) => ({
        target: canvas, button: 0, buttons: 0, shiftKey: false, altKey: false, pointerType: 'mouse',
        stopPropagation: vi.fn(), stopImmediatePropagation: vi.fn(), preventDefault: vi.fn(), ...pos, ...extra,
    })
    /** Draw the overlay (a frame) */
    const frame = () => viewer.dispatchEvent({type: 'postFrame'})
    const press = (p: Vector3 | number[], extra?: any) => {
        frame()
        const e = ev(screen(p), extra)
        win.fire('pointerdown', e)
        return e
    }
    const click = (p: Vector3 | number[], extra?: any) => {
        const down = press(p, extra)
        const up = ev(screen(p), extra)
        win.fire('pointerup', up)
        return {down, up}
    }
    const drag = (from: Vector3 | number[], to: Vector3 | number[], extra?: any) => {
        const down = press(from, extra)
        const move = ev(screen(to), {buttons: 1, ...extra})
        win.fire('pointermove', move)
        const up = ev(screen(to), extra)
        win.fire('pointerup', up)
        return {down, move, up}
    }
    /** A key down (the actions and the held keys), then `settle` for the action */
    const key = async(k: string, target: any = canvas, type = 'keydown') => {
        // a letter has its code, for the shortcuts by code (KeyP)
        const code = /^[a-z]$/i.test(k) ? 'Key' + k.toUpperCase() : undefined
        const e = {key: k, code, target, defaultPrevented: false, preventDefault: vi.fn(() => e.defaultPrevented = true), stopPropagation: vi.fn(), stopImmediatePropagation: vi.fn()}
        win.fire(type, e)
        await settle()
        return e
    }
    const svg = () => container.children.find(c => c.attributes.class?.includes('sh-overlay'))!
    const hint = () => container.children.find(c => c.className.includes('sh-hint'))!
    return {plugin, viewer, gen, container, canvas, camera, scene, modelRoot, undoManager, picking, line, screen, ev, frame, press, click, drag, key, svg, hint}
}

const arr = (p: {x: number, y: number, z?: number}) => [p.x, p.y, p.z ?? 0].map(v => +v.toFixed(4) || 0)
const near = (a: {x: number, y: number, z: number}, b: number[], d = 1e-3) =>
    Math.abs(a.x - b[0]) < d && Math.abs(a.y - b[1]) < d && Math.abs(a.z - b[2]) < d
const curveOf = (o: any) => o.geometry.userData.generationParams.curve
/** The world positions of the anchors of a path object */
const anchors = (o: any) => {
    o.updateMatrixWorld(true)
    return tp.getCurveEditPoints(curveOf(o)).filter(p => p.kind === 'anchor').map(p => arr((p.vec as Vector3).clone().applyMatrix4(o.matrixWorld)))
}
/** The cursor of the pen over the canvas */
const cursor = (plugin: any): string => plugin._layer.canvasCursor

function spline() {
    return new CatmullRomCurve3([new Vector3(-3, 0, 0), new Vector3(0, 2, 0), new Vector3(3, 0, 0)])
}

function bezierPath() {
    const a = new Vector3(-3, 0, 0), b = new Vector3(0, 0, 0), c = new Vector3(3, 0, 0)
    const path = new tp.CurvePath3()
    path.add(new CubicBezierCurve3(a, new Vector3(-3, 1.5, 0), new Vector3(-1, 1.5, 0), b))
    path.add(new CubicBezierCurve3(b, new Vector3(1, -1.5, 0), new Vector3(3, -1.5, 0), c))
    return path
}

/** Two lines with a shared middle joint */
function twoLines() {
    const a = new Vector3(-3, 0, 0), b = new Vector3(0, 0, 0), c = new Vector3(3, 0, 0)
    const path = new tp.CurvePath3()
    path.add(new LineCurve3(a, b))
    path.add(new LineCurve3(b, c))
    return path
}

describe('PathToolPlugin', {timeout}, () => {
    describe('the tool', () => {
        test('settings in its UI (uiconfig decorators), and the buttons follow the state', () => {
            const {plugin, line} = setup()
            const children = (plugin.uiConfig.children ?? []).map((c: any) => typeof c === 'function' ? c() : c).flat()
            const label = (c: any) => typeof c.label === 'function' ? c.label() : c.label
            expect(plugin.uiConfig.label).toBe('Path Tool')
            expect(children.map(label)).toEqual(['Enabled', 'Edit on double-click', 'New path color', 'New path width', 'Draw path', 'Edit selected line', 'Smooth point', 'Smooth all points', 'Sharp all points'])
            const [draw, edit, smooth, smoothAll] = [children[4], children[5], children[6], children[7]]
            const hidden = (c: any) => !!c.hidden?.()
            expect([hidden(smooth), hidden(smoothAll)]).toEqual([true, true])
            plugin.edit(line(spline()))
            expect([label(draw), label(edit)]).toEqual(['Pen', 'Done'])
            // the point buttons with a selected anchor, the path buttons while editing
            expect([hidden(smooth), hidden(smoothAll)]).toEqual([true, false])
            plugin.selectedPoint = 1
            expect(hidden(smooth)).toBe(false)
            expect(label(smooth)).toBe('Sharp point') // a point of a spline is smooth
            plugin.setPen(true)
            expect(label(draw)).toBe('Stop drawing')
            plugin.enabled = false
            expect(plugin.active).toBe(false)
            expect([label(draw), label(edit)]).toEqual(['Draw path', 'Edit selected line'])
        })

        test('the keys are actions of the viewer, removed with the plugin', () => {
            const {plugin, viewer} = setup()
            const ids = viewer.actions.list('Path').map((a: any) => a.id)
            const tool = ['pathTool.pen', 'pathTool.done', 'pathTool.back', 'pathTool.removePoint', 'pathTool.smoothPoint']
            const axes = ['pathTool.axisX', 'pathTool.axisY', 'pathTool.axisZ']
            expect(ids).toEqual(['pathTool.draw', 'pathTool.editSelected', ...tool, ...axes])
            expect(viewer.actions.shortcutOf('pathTool.draw')).toBe('Shift+KeyP')
            expect(viewer.actions.shortcutOf('pathTool.axisX')).toEqual(['KeyX', 'Shift+KeyX'])
            // the keys of the active tool are above the selection and the pivot edit
            expect(plugin.actions.filter(a => a.priority === 2).map(a => a.id)).toEqual(tool)
            // the axis locks (during a drag) are above the axis keys of a gizmo too
            expect(plugin.actions.filter(a => a.priority === 3).map(a => a.id)).toEqual(axes)
            plugin.onRemove(viewer)
            expect(viewer.actions.list('Path')).toEqual([])
        })

        test('edit and stop: events, the overlay, the hint', () => {
            const {plugin, line, frame, svg, hint} = setup()
            const o = line(spline())
            const events: string[] = []
            plugin.addEventListener('editStart', ({object}) => events.push('start ' + object.name))
            plugin.addEventListener('editEnd', ({object}) => events.push('end ' + object.name))
            expect(plugin.canEdit(o)).toBe(true)
            expect(plugin.canEdit(new Object3D() as any)).toBe(false)
            expect(plugin.edit(o)).toBe(true)
            expect(plugin.editing).toBe(o)
            expect(plugin.pen).toBe(false)
            frame()
            // 3 points and 2 + markers
            expect(svg().innerHTML.match(/class="sh-dot/g)).toHaveLength(3)
            expect(svg().innerHTML.match(/class="sh-plus/g)).toHaveLength(2)
            expect(hint().classList.contains('sh-shown')).toBe(true)
            expect(hint().innerHTML).toContain('Drag a point')
            plugin.stop()
            expect(plugin.editing).toBe(null)
            expect(svg().innerHTML).toBe('')
            expect(hint().classList.contains('sh-shown')).toBe(false)
            expect(events).toEqual(['start line', 'end line'])
        })

        test('disabled: no edit and no draw', () => {
            const {plugin, line} = setup()
            plugin.enabled = false
            expect(plugin.edit(line(spline()))).toBe(false)
            plugin.draw()
            expect(plugin.active).toBe(false)
        })

        test('Enter edits the selected line, Shift+P draws, and the keys of the tool run only while it is on', async() => {
            const {plugin, line, picking, key} = setup()
            const o = line(spline())
            const enter = await key('Enter')
            expect(enter.preventDefault).not.toHaveBeenCalled() // nothing selected: not taken
            picking.setSelectedObject(o)
            await key('Enter')
            expect(plugin.editing).toBe(o)
            await key('Enter') // done
            expect(plugin.active).toBe(false)
            const p = await key('p')
            expect(p.preventDefault).not.toHaveBeenCalled() // the pivot edit keeps P
            await key('P', undefined)
            expect(plugin.active).toBe(false)
            const e = {key: 'P', code: 'KeyP', shiftKey: true, target: undefined}
            win.fire('keydown', {...e, preventDefault: vi.fn(), stopPropagation: vi.fn()})
            await settle()
            expect(plugin.active).toBe(true)
            expect(plugin.pen).toBe(true)
        })

        test('a key in a text field is not taken', async() => {
            const {plugin, line, key} = setup()
            plugin.edit(line(spline()))
            const typed = await key('Escape', input)
            expect(typed.preventDefault).not.toHaveBeenCalled()
            expect(plugin.active).toBe(true)
        })

        test('onRemove ends the tool and removes its listeners and elements', () => {
            const {plugin, line, viewer, container, canvas} = setup()
            plugin.edit(line(spline()))
            plugin.setPen(true)
            plugin.onRemove(viewer)
            expect(plugin.active).toBe(false)
            expect(win.count()).toBe(0)
            expect(canvas.count('dblclick')).toBe(0)
            expect(container.children.filter(c => c !== canvas)).toHaveLength(0)
            expect(plugin.serializeWithViewer).toBe(false)
        })
    })

    describe('edit', () => {
        test('drag a point: it moves on the plane facing the camera, the press is taken, one undo step', () => {
            const {plugin, line, drag, undoManager} = setup()
            const curve = spline()
            const o = line(curve)
            const setDirty = vi.spyOn(o.geometry, 'setDirty')
            plugin.edit(o)
            const changes: string[] = []
            plugin.addEventListener('pointChange', ({change}) => changes.push(change))
            const {down, move, up} = drag(new Vector3(0, 2, 0), new Vector3(1, 3, 0))
            expect(down.stopPropagation).toHaveBeenCalled()
            expect(move.stopPropagation).toHaveBeenCalled()
            expect(up.stopPropagation).toHaveBeenCalled()
            expect(arr(curve.points[1])).toEqual([1, 3, 0])
            expect(setDirty).toHaveBeenCalledWith({regenerate: true})
            expect(changes).toContain('move')
            expect(plugin.selectedPoint).toBe(1)
            undoManager.undo()
            expect(arr(curve.points[1])).toEqual([0, 2, 0])
            undoManager.redo()
            expect(arr(curve.points[1])).toEqual([1, 3, 0])
        })

        test('the selected point has the arrows of the axes: a drag of one moves the point along its axis only, one undo step', () => {
            const {plugin, line, click, frame, ev, screen, svg, undoManager} = setup()
            const curve = spline()
            plugin.edit(line(curve))
            expect(svg().innerHTML).not.toContain('sh-axis')
            click(new Vector3(0, 2, 0))
            expect(plugin.selectedPoint).toBe(1)
            frame()
            // the camera looks along z: no z arrow
            expect(svg().innerHTML).toContain('sh-axis-x')
            expect(svg().innerHTML).toContain('sh-axis-y')
            expect(svg().innerHTML).not.toContain('sh-axis-z')
            // the x arrow is 40 px to the right of the point; drag it 100 px to the right, then up
            const s = screen(new Vector3(0, 2, 0))
            const at = (dx: number, dy: number, extra?: any) => ev({clientX: s.clientX + dx, clientY: s.clientY + dy}, extra)
            const down = at(40, 0)
            win.fire('pointerdown', down)
            expect(down.stopPropagation).toHaveBeenCalled()
            win.fire('pointermove', at(140, 0, {buttons: 1}))
            const unit = H / (2 * 10 * Math.tan(22.5 * Math.PI / 180)) // px for a world unit at the point
            expect(near(curve.points[1], [100 / unit, 2, 0])).toBe(true)
            win.fire('pointermove', at(140, -80, {buttons: 1}))
            expect(curve.points[1].y).toBeCloseTo(2)
            expect(curve.points[1].z).toBeCloseTo(0)
            // no arrows during the drag, a guide line along the axis
            expect(svg().innerHTML).not.toContain('sh-diamond')
            expect(svg().innerHTML).toContain('sh-guide sh-axis-x')
            win.fire('pointerup', at(140, -80))
            expect(svg().innerHTML).toContain('sh-axis-x')
            undoManager.undo()
            expect(arr(curve.points[1])).toEqual([0, 2, 0])
        })

        test('X, Y and Z during the drag of a point lock its axis, the same key again unlocks it; Shift is not used while locked', async() => {
            const {plugin, viewer, line, press, ev, screen, key, hint, svg, undoManager} = setup()
            const curve = spline()
            plugin.edit(line(curve))
            expect(viewer.actions.get('pathTool.axisX').enabled()).toBe(false)
            press(new Vector3(0, 2, 0))
            expect(hint().innerHTML).toContain('Lock an axis')
            win.fire('pointermove', ev(screen(new Vector3(1, 3, 0)), {buttons: 1}))
            expect(arr(curve.points[1])).toEqual([1, 3, 0])
            // locked: on the x line through the point at the press, nearest to the pointer
            await key('x')
            expect(curve.points[1].y).toBeCloseTo(2)
            expect(curve.points[1].z).toBeCloseTo(0)
            expect(curve.points[1].x).toBeGreaterThan(0.5)
            expect(hint().innerHTML).toContain('On the X axis')
            expect(svg().innerHTML).toContain('sh-guide sh-axis-x')
            win.fire('pointermove', ev(screen(new Vector3(2, 5, 1)), {buttons: 1}))
            expect(curve.points[1].y).toBeCloseTo(2)
            expect(curve.points[1].z).toBeCloseTo(0)
            // unlocked: the point goes back under the pointer, on the plane facing the camera
            await key('x')
            const pointer = screen(new Vector3(2, 5, 1)), point = screen(curve.points[1].clone())
            expect(Math.hypot(point.clientX - pointer.clientX, point.clientY - pointer.clientY)).toBeLessThan(0.5)
            expect(svg().innerHTML).not.toContain('sh-guide')
            win.fire('pointermove', ev(screen(new Vector3(2, 4, 0)), {buttons: 1}))
            expect(arr(curve.points[1])).toEqual([2, 4, 0])
            // y, with Shift held: the height changes, x and z stay at the press
            await key('y')
            win.fire('pointermove', ev(screen(new Vector3(3, 0, 0)), {buttons: 1, shiftKey: true}))
            expect(near(curve.points[1], [0, 0, 0])).toBe(true)
            win.fire('pointerup', ev(screen(new Vector3(3, 0, 0))))
            expect(viewer.actions.get('pathTool.axisX').enabled()).toBe(false)
            expect(hint().innerHTML).not.toContain('Lock an axis')
            undoManager.undo()
            expect(arr(curve.points[1])).toEqual([0, 2, 0])
        })

        test('an undo during a drag ends the drag first: the point comes back, no undo step on release', () => {
            const {plugin, line, press, ev, screen, undoManager} = setup()
            const curve = spline()
            plugin.edit(line(curve))
            plugin.movePoint(0, new Vector3(-4, 0, 0))
            press(new Vector3(0, 2, 0))
            win.fire('pointermove', ev(screen(new Vector3(1, 3, 0)), {buttons: 1}))
            undoManager.undo()
            expect(arr(curve.points[1])).toEqual([0, 2, 0])
            expect(arr(curve.points[0])).toEqual([-3, 0, 0])
            win.fire('pointermove', ev(screen(new Vector3(2, 3, 0)), {buttons: 1}))
            win.fire('pointerup', ev(screen(new Vector3(2, 3, 0))))
            expect(arr(curve.points[1])).toEqual([0, 2, 0])
            expect(undoManager.canUndo()).toBe(false)
        })

        test('a press away from the handles and the line is not taken (orbit, picking)', () => {
            const {plugin, line, press} = setup()
            plugin.edit(line(spline()))
            expect(press(new Vector3(-2, -2, 0)).stopPropagation).not.toHaveBeenCalled()
            expect(press(new Vector3(0, 2, 0), {button: 2}).stopPropagation).not.toHaveBeenCalled()
        })

        test('a point behind an orthographic camera is not drawn', () => {
            const {plugin, line, frame, svg, viewer} = setup()
            const camera = new OrthographicCamera(-8, 8, 6, -6, 0.1, 100)
            camera.position.set(0, 0, 10)
            camera.lookAt(0, 0, 0)
            camera.updateMatrixWorld()
            viewer.scene.mainCamera = camera
            plugin.edit(line(new CatmullRomCurve3([new Vector3(-3, 0, 0), new Vector3(0, 2, 20), new Vector3(3, 0, 0)])))
            frame()
            expect(svg().innerHTML.match(/class="sh-dot/g)).toHaveLength(2)
        })

        test('a 2D curve under a sheared parent is dragged on its plane: the point follows the pointer', () => {
            const {plugin, line, drag, screen, modelRoot} = setup()
            const curve = new SplineCurve([new Vector2(-2, 0), new Vector2(0, 1), new Vector2(2, 0)])
            const o = line(curve)
            const parent = new Object3D()
            parent.scale.set(3, 1, 1)
            modelRoot.add(parent)
            parent.add(o)
            o.rotation.y = Math.PI / 4
            parent.updateMatrixWorld(true)
            plugin.edit(o)
            const from = new Vector3(0, 1, 0).applyMatrix4(o.matrixWorld)
            const target = screen(new Vector3(1.5, 2, 0))
            drag(from, new Vector3(1.5, 2, 0))
            const p = screen(new Vector3(curve.points[1].x, curve.points[1].y, 0).applyMatrix4(o.matrixWorld))
            expect(Math.hypot(p.clientX - target.clientX, p.clientY - target.clientY)).toBeLessThan(0.5)
        })

        test('the object can be moved and scaled: the drag is in its local space', () => {
            const {plugin, line, drag} = setup()
            const curve = spline()
            const o = line(curve)
            o.position.set(1, 0, 0)
            o.scale.setScalar(2)
            o.updateMatrixWorld(true)
            plugin.edit(o)
            drag(new Vector3(1, 4, 0), new Vector3(3, 4, 0))
            expect(arr(curve.points[1])).toEqual([1, 2, 0])
        })

        test('a joint of a Bezier path moves both curves and its handles', () => {
            const {plugin, line, drag} = setup()
            const path = bezierPath()
            plugin.edit(line(path))
            drag(new Vector3(0, 0, 0), new Vector3(0, 1, 0))
            const [c0, c1] = path.curves as CubicBezierCurve3[]
            expect(arr(c0.v3)).toEqual([0, 1, 0])
            expect(c0.v3).toBe(c1.v0)
            expect(arr(c0.v2)).toEqual([-1, 2.5, 0])
            expect(arr(c1.v1)).toEqual([1, -0.5, 0])
        })

        test('Shift keeps the height, also when it is pressed during the drag', () => {
            const {plugin, line, press, ev, screen, camera} = setup()
            camera.position.set(0, 8, 8)
            camera.lookAt(0, 0, 0)
            camera.updateMatrixWorld()
            const curve = spline()
            plugin.edit(line(curve))
            press(new Vector3(0, 2, 0))
            win.fire('pointermove', ev(screen(new Vector3(0.5, 3, 0)), {buttons: 1}))
            const y = curve.points[1].y
            expect(y).toBeGreaterThan(2.1) // free: on the plane facing the camera
            // the move that presses Shift changes the plane, with no jump: the next moves follow the pointer on it
            win.fire('pointermove', ev(screen(new Vector3(0.6, 3, 0)), {buttons: 1, shiftKey: true}))
            const x = curve.points[1].x
            win.fire('pointermove', ev(screen(new Vector3(2, 1, 1)), {buttons: 1, shiftKey: true}))
            expect(curve.points[1].y).toBeCloseTo(y)
            expect(curve.points[1].x - x).toBeGreaterThan(0.5)
            // the point stays under the pointer when Shift goes (no jump)
            const before = screen(curve.points[1].clone())
            win.fire('pointermove', ev(before, {buttons: 1}))
            const after = screen(curve.points[1].clone())
            expect(Math.hypot(after.clientX - before.clientX, after.clientY - before.clientY)).toBeLessThan(0.5)
            win.fire('pointerup', ev(before))
        })

        test('a finger hits a point from farther away than the mouse', () => {
            const {plugin, line, screen, ev, frame} = setup()
            const curve = spline()
            plugin.edit(line(curve))
            frame()
            const s = screen(new Vector3(0, 2, 0))
            const off = {clientX: s.clientX + 18, clientY: s.clientY}
            const mouse = ev(off)
            win.fire('pointerdown', mouse)
            win.fire('pointerup', ev(off))
            expect(plugin.selectedPoint).toBe(null)
            frame()
            const touch = ev(off, {pointerType: 'touch'})
            win.fire('pointerdown', touch)
            expect(touch.stopPropagation).toHaveBeenCalled()
            win.fire('pointerup', ev(off, {pointerType: 'touch'}))
            expect(plugin.selectedPoint).toBe(1)
        })

        test('+ adds a point and drags it, one undo step for both', () => {
            const {plugin, line, drag, undoManager} = setup()
            const o = line(spline())
            plugin.edit(o)
            const old = curveOf(o)
            const mid = old.getPoint(0.25)
            drag(mid, mid.clone().add(new Vector3(0, -1, 0)))
            const next = curveOf(o) as CatmullRomCurve3
            expect(next).not.toBe(old)
            expect(next.points).toHaveLength(4)
            expect(next.points[1].y).toBeCloseTo(mid.y - 1)
            undoManager.undo()
            expect(curveOf(o)).toBe(old)
            undoManager.redo()
            expect(curveOf(o)).toBe(next)
        })

        test('Alt + click removes a point (one undo step), a curve keeps two', () => {
            const {plugin, line, click, undoManager} = setup()
            const o = line(spline())
            plugin.edit(o)
            click(new Vector3(0, 2, 0), {altKey: true})
            expect(curveOf(o).points.map(arr)).toEqual([[-3, 0, 0], [3, 0, 0]])
            click(new Vector3(3, 0, 0), {altKey: true})
            expect(curveOf(o).points).toHaveLength(2)
            undoManager.undo()
            expect(curveOf(o).points).toHaveLength(3)
        })

        test('Delete removes the selected point and is not left to the picking; Esc ends', async() => {
            const {plugin, line, click, key} = setup()
            const o = line(spline())
            plugin.edit(o)
            expect((await key('Delete')).preventDefault).toHaveBeenCalled()
            expect(curveOf(o).points).toHaveLength(3)
            click(new Vector3(-3, 0, 0))
            expect(plugin.selectedPoint).toBe(0)
            await key('Backspace')
            expect(curveOf(o).points.map(arr)).toEqual([[0, 2, 0], [3, 0, 0]])
            await key('Escape')
            expect(plugin.active).toBe(false)
        })

        test('Esc during a drag puts the point back, without an undo step, and the tool stays', async() => {
            const {plugin, line, press, ev, screen, key, undoManager} = setup()
            const curve = spline()
            plugin.edit(line(curve))
            press(new Vector3(0, 2, 0))
            win.fire('pointermove', ev(screen(new Vector3(2, 2, 0)), {buttons: 1}))
            expect(curve.points[1].x).toBeCloseTo(2)
            await key('Escape')
            expect(arr(curve.points[1])).toEqual([0, 2, 0])
            expect(plugin.active).toBe(true)
            win.fire('pointerup', ev(screen(new Vector3(2, 2, 0))))
            expect(undoManager.canUndo()).toBe(false)
        })

        test('a click away from the line ends the tool, a click on it does not', () => {
            const {plugin, line, click} = setup()
            plugin.edit(line(spline()))
            const {down} = click(spline().getPoint(0.6))
            expect(down.stopPropagation).not.toHaveBeenCalled()
            expect(plugin.active).toBe(true)
            click(new Vector3(0, -3, 0))
            expect(plugin.active).toBe(false)
        })

        test('double-click a point: smooth, again: sharp; lines become cubic Beziers; one undo step each', () => {
            const {plugin, viewer, line, click, canvas, ev, screen, undoManager, hint} = setup()
            const lines = twoLines()
            const o = line(lines)
            plugin.edit(o)
            expect(hint().innerHTML).toContain('Double-click a point: smooth or sharp')
            const changes: string[] = []
            plugin.addEventListener('pointChange', ({change}) => changes.push(change))
            const dbl = (p: number[]) => {
                click(p)
                click(p)
                canvas.fire('dblclick', ev(screen(p)))
            }
            dbl([0, 0, 0])
            expect(changes).toEqual(['smooth'])
            const curve = curveOf(o)
            expect(curve.curves.map((c: any) => c.type)).toEqual(['CubicBezierCurve3', 'CubicBezierCurve3'])
            expect(plugin.selectedPoint).toBe(3)
            expect(plugin.isPointSmooth(3)).toBe(true)
            const {next, prev} = tp.getCurvePointHandles(curve, 3)
            expect(arr(plugin.getPoints()[next!].vec)).toEqual([1, 0, 0])
            expect(arr(plugin.getPoints()[prev!].vec)).toEqual([-1, 0, 0])
            // the action of the selected point (a UI button, the toolbar of the example)
            expect(viewer.actions.get('pathTool.smoothPoint').enabled()).toBe(true)
            dbl([0, 0, 0])
            expect(plugin.isPointSmooth(3)).toBe(false)
            undoManager.undo()
            expect(plugin.isPointSmooth(3)).toBe(true)
            undoManager.undo()
            // the lines come back
            expect(curveOf(o)).toBe(lines)
            expect(anchors(o)).toEqual([[-3, 0, 0], [0, 0, 0], [3, 0, 0]])
            // a double-click away from the points: no change, the tool stays on the line
            canvas.fire('dblclick', ev(screen([1.5, 0, 0])))
            expect(curveOf(o)).toBe(lines)
            expect(plugin.editing).toBe(o)
        })

        test('sharp, then smooth again: the point gets back its handles (also after a move); Sharp all, then Smooth all too', () => {
            const {plugin, line, click, canvas, ev, screen} = setup()
            const o = line(bezierPath())
            plugin.edit(o)
            const vectors = () => tp.getCurveVectors(curveOf(o)).map(arr)
            const start = vectors()
            const dbl = (p: number[]) => {
                click(p)
                click(p)
                canvas.fire('dblclick', ev(screen(p)))
            }
            dbl([0, 0, 0])
            expect(plugin.isPointSmooth(3)).toBe(false)
            dbl([0, 0, 0])
            // not the handles from the neighbours (they would be level): the ones it had
            expect(vectors()).toEqual(start)
            dbl([0, 0, 0])
            plugin.movePoint(3, new Vector3(0, 1, 0))
            dbl([0, 1, 0])
            const {next, prev} = tp.getCurvePointHandles(curveOf(o), 3)
            expect(arr(plugin.getPoints()[next!].vec)).toEqual([1, -0.5, 0])
            expect(arr(plugin.getPoints()[prev!].vec)).toEqual([-1, 2.5, 0])
            plugin.movePoint(3, new Vector3(0, 0, 0))
            expect(vectors()).toEqual(start)
            plugin.sharpAll()
            plugin.smoothAll()
            expect(vectors()).toEqual(start)
            // a spline: its tangents are kept too
            const s = line(spline(), 's')
            plugin.edit(s)
            plugin.setPointSmooth(0, false)
            const tangent = tp.getCurveVectors(curveOf(s)).map(arr)
            plugin.setPointSmooth(3, false)
            plugin.setPointSmooth(3, true)
            expect(tp.getCurveVectors(curveOf(s)).map(arr)).toEqual(tangent)
        })

        test('the kept handles of a sharp point stay while another point is made sharp, and through Sharp all', () => {
            const {plugin, line} = setup()
            const o = line(bezierPath())
            plugin.edit(o)
            const vectors = () => tp.getCurveVectors(curveOf(o)).map(arr)
            const start = vectors()
            plugin.setPointSmooth(3, false)
            plugin.setPointSmooth(0, false)
            plugin.setPointSmooth(3, true)
            plugin.setPointSmooth(0, true)
            expect(vectors()).toEqual(start)
            // a point that is already sharp keeps its handles through Sharp all
            plugin.setPointSmooth(3, false)
            plugin.sharpAll()
            plugin.smoothAll()
            expect(vectors()).toEqual(start)
        })

        test('Ctrl-drag a point pulls out mirrored handles, one undo step; a Ctrl-click makes it a corner', () => {
            const {plugin, line, drag, click, undoManager} = setup()
            const lines = twoLines()
            const o = line(lines)
            plugin.edit(o)
            drag([0, 0, 0], [1, 1, 0], {ctrlKey: true})
            const curve = curveOf(o)
            expect(curve).not.toBe(lines)
            const {next, prev} = tp.getCurvePointHandles(curve, 3)
            // on the plane facing the camera (it looks along z)
            expect(near(plugin.getPoints()[next!].vec as Vector3, [1, 1, 0])).toBe(true)
            expect(near(plugin.getPoints()[prev!].vec as Vector3, [-1, -1, 0])).toBe(true)
            expect(anchors(o)).toEqual([[-3, 0, 0], [0, 0, 0], [3, 0, 0]])
            click([0, 0, 0], {ctrlKey: true})
            expect(plugin.isPointSmooth(3)).toBe(false)
            undoManager.undo()
            expect(plugin.isPointSmooth(3)).toBe(true)
            undoManager.undo()
            expect(curveOf(o)).toBe(lines)
        })

        test('Ctrl-drag a point of a 2D curve with a tilted camera: the handles stay in the plane of the curve', () => {
            const {plugin, line, drag} = setup({top: true})
            const o = line(new SplineCurve([new Vector2(-2, 0), new Vector2(0, 1), new Vector2(2, 0)]))
            plugin.edit(o)
            drag([0, 1, 0], [1, 2, 0], {ctrlKey: true})
            const curve = curveOf(o)
            const {next, prev} = tp.getCurvePointHandles(curve, 3)
            const at = (i: number) => {
                const q = plugin.getPoints()[i].vec
                return [q.x, q.y]
            }
            expect(at(next!)[0]).toBeCloseTo(1)
            expect(at(next!)[1]).toBeCloseTo(2)
            expect(at(prev!)[0]).toBeCloseTo(-1)
            expect(at(prev!)[1]).toBeCloseTo(0)
        })

        test('Smooth all and Sharp all: each point, the points stay; Esc cancels a Ctrl-drag', async() => {
            const {plugin, line, press, ev, screen, key, undoManager} = setup()
            const o = line(bezierPath())
            plugin.edit(o)
            plugin.selectedPoint = 3
            plugin.sharpAll()
            const pts = plugin.getPoints()
            expect(pts.filter(p => p.kind === 'control').every(p => p.vec.equals(pts[p.anchors[0]].vec))).toBe(true)
            expect(plugin.selectedPoint).toBe(3)
            expect(plugin.setSmooth(false)).toBe(false)
            plugin.smoothAll()
            expect([0, 3, 6].map(i => plugin.isPointSmooth(i))).toEqual([true, true, true])
            expect(anchors(o)).toEqual([[-3, 0, 0], [0, 0, 0], [3, 0, 0]])
            const smooth = tp.snapshotCurve(curveOf(o)).map(([, v]) => arr(v))
            press([0, 0, 0], {ctrlKey: true})
            win.fire('pointermove', ev(screen([1, 2, 0]), {buttons: 1, ctrlKey: true}))
            await key('Escape')
            expect(tp.snapshotCurve(curveOf(o)).map(([, v]) => arr(v))).toEqual(smooth)
            undoManager.undo()
            undoManager.undo()
            expect(arr(plugin.getPoints()[1].vec)).toEqual([-3, 1.5, 0])
        })

        test('double-click on a line edits it', () => {
            const {plugin, line, canvas, screen, ev} = setup()
            const a = line(spline(), 'a')
            const b = line(new LineCurve3(new Vector3(-3, -2, 0), new Vector3(3, -2, 0)), 'b')
            canvas.fire('dblclick', ev(screen(new Vector3(-1.5, -2, 0))))
            expect(plugin.editing).toBe(b)
            canvas.fire('dblclick', ev(screen(spline().getPoint(0.3))))
            expect(plugin.editing).toBe(a)
            plugin.stop()
            plugin.editOnDoubleClick = false
            canvas.fire('dblclick', ev(screen(new Vector3(-1.5, -2, 0))))
            expect(plugin.editing).toBe(null)
        })

        test('an object removed from the scene ends the tool', () => {
            const {plugin, line, frame} = setup()
            const o = line(spline())
            plugin.edit(o)
            o.removeFromParent()
            frame()
            expect(plugin.active).toBe(false)
        })

        test('the API: movePoint, addPoint (at t), removePoint, each one undo step', () => {
            const {plugin, line, undoManager} = setup()
            const o = line(bezierPath())
            plugin.edit(o)
            plugin.movePoint(0, new Vector3(-4, 0, 0))
            expect(arr(plugin.getPoints()[0].vec)).toEqual([-4, 0, 0])
            expect(arr(plugin.getPoints()[1].vec)).toEqual([-4, 1.5, 0])
            const i = plugin.addPoint(1, 0.25)!
            expect(plugin.getPoints().filter(p => p.kind === 'anchor')).toHaveLength(4)
            expect(plugin.removePoint(i)).toBe(true)
            undoManager.undo()
            undoManager.undo()
            undoManager.undo()
            expect(arr(plugin.getPoints()[0].vec)).toEqual([-3, 0, 0])
        })

        test('a drag of the last point onto the first and on: the same point moves; Esc puts it back', async() => {
            const {plugin, line, press, ev, screen, key} = setup()
            const o = line(twoLines())
            plugin.edit(o)
            press(new Vector3(3, 0, 0))
            win.fire('pointermove', ev(screen(new Vector3(-3, 0, 0)), {buttons: 1}))
            win.fire('pointermove', ev(screen(new Vector3(-2, 1, 0)), {buttons: 1}))
            const pts = tp.getCurveEditPoints(curveOf(o))
            expect(arr(pts[0].vec)).toEqual([-3, 0, 0])
            expect(arr(pts[2].vec)).toEqual([-2, 1, 0])
            await key('Escape')
            expect(tp.getCurveEditPoints(curveOf(o)).map((p: any) => p.vec.x)).toEqual([-3, 0, 3])
        })

        test('works without UndoManagerPlugin', () => {
            const {plugin, line, drag} = setup({withUndo: false})
            const curve = spline()
            plugin.edit(line(curve))
            drag(new Vector3(0, 2, 0), new Vector3(0, 1, 0))
            expect(arr(curve.points[1])).toEqual([0, 1, 0])
        })
    })

    describe('pen', () => {
        test('the first point has no object; the second makes it (one undo step); more clicks add cubic corners', async() => {
            const {plugin, modelRoot, picking, click, key, undoManager} = setup({top: true})
            const created = vi.fn()
            plugin.addEventListener('created', created)
            plugin.draw()
            expect(plugin.pen).toBe(true)
            const {down} = click([-2, 0, 0])
            expect(down.stopPropagation).toHaveBeenCalled() // no selection, no orbit
            expect(modelRoot.children).toHaveLength(0)
            expect(plugin.editing).toBe(null)
            click([0, 0, 2])
            const obj = modelRoot.children[0] as any
            expect(plugin.editing).toBe(obj)
            expect(created).toHaveBeenCalledWith(expect.objectContaining({object: obj}))
            expect(obj.name).toBe('Path 1')
            expect(obj.material.color.getHexString()).toBe('ff6b3d')
            expect(obj.material.linewidth).toBe(3)
            click([2, 0, 0])
            expect(anchors(obj)).toEqual([[-2, 0, 0], [0, 0, 2], [2, 0, 0]])
            const curves = curveOf(obj).curves
            expect(curves.every((c: any) => c.isCubicBezierCurve3)).toBe(true)
            expect(curves[0].v3).toBe(curves[1].v0)
            expect(curves[0].v1.equals(curves[0].v0)).toBe(true) // corners
            // at the centre of its first two points
            expect(near(obj.position, [-1, 0, 1])).toBe(true)
            await key('Enter')
            expect(plugin.active).toBe(false)
            expect(picking.setSelectedObject).toHaveBeenCalledWith(obj, false, false)
            // two undo steps: the third point, then the object
            undoManager.undo()
            expect(anchors(obj)).toHaveLength(2)
            undoManager.undo()
            expect(modelRoot.children).toHaveLength(0)
            undoManager.redo()
            expect(modelRoot.children).toEqual([obj])
        })

        test('a drag pulls out symmetric handles, also for the first point', () => {
            const {plugin, modelRoot, drag} = setup({top: true})
            plugin.draw()
            drag([-2, 0, 0], [-2, 0, -1])
            drag([0, 0, 0], [1, 0, 0])
            const obj = modelRoot.children[0] as any
            const [c0] = curveOf(obj).curves
            const w = (v: Vector3) => arr(v.clone().add(obj.position))
            expect(w(c0.v1)).toEqual([-2, 0, -1])
            expect(w(c0.v2)).toEqual([-1, 0, 0])
            expect(w(c0.v3)).toEqual([0, 0, 0])
        })

        test('the out handle of a drag is the first handle of the next curve', () => {
            const {plugin, modelRoot, click, drag} = setup({top: true})
            plugin.draw()
            click([-2, 0, 0])
            drag([0, 0, 0], [1, 0, 0])
            click([2, 0, 2])
            const obj = modelRoot.children[0] as any
            const [, c1] = curveOf(obj).curves
            expect(arr(c1.v1.clone().add(obj.position))).toEqual([1, 0, 0])
        })

        test('a click on the first point closes the path; the pen then has no end, and a click elsewhere starts a new path', () => {
            const {plugin, modelRoot, click, hint, frame} = setup({top: true})
            const changes: string[] = []
            plugin.addEventListener('pointChange', ({change}) => changes.push(change))
            plugin.draw()
            click([-2, 0, 0])
            click([0, 0, 2])
            click([2, 0, 0])
            click([-2, 0, 0])
            const obj = modelRoot.children[0] as any
            const curves = curveOf(obj).curves
            expect(curves).toHaveLength(3)
            expect(curves[2].v3).toBe(curves[0].v0)
            expect(changes).toContain('close')
            expect(plugin.pen).toBe(true)
            expect(plugin.activeEnd).toBe(null)
            frame()
            expect(hint().innerHTML).toContain('Click elsewhere for a new path')
            click([0, 0, -3])
            expect(plugin.editing).toBe(null)
            click([3, 0, -3])
            expect(modelRoot.children).toHaveLength(2)
        })

        test('an undo of the close, with the pen on: the pen goes on from the end of the open path', () => {
            const {plugin, modelRoot, click, undoManager} = setup({top: true})
            plugin.draw()
            click([-2, 0, 0])
            click([0, 0, 2])
            click([2, 0, 0])
            click([-2, 0, 0])
            expect(plugin.activeEnd).toBe(null)
            undoManager.undo()
            const obj = modelRoot.children[0] as any
            expect(curveOf(obj).curves).toHaveLength(2)
            expect(plugin.activeEnd).toBe('end')
            // the next click extends the path, it does not start a new one
            click([0, 0, -3])
            expect(modelRoot.children).toHaveLength(1)
            expect(plugin.editing).toBe(obj)
            expect(curveOf(obj).curves).toHaveLength(3)
        })

        test('Esc during the pull of the first and the second point puts back a corner; the pen stays on', async() => {
            const {plugin, modelRoot, press, ev, screen, key, click} = setup({top: true})
            plugin.draw()
            for (const [from, to] of [[[-2, 0, 0], [-2, 0, -1]], [[0, 0, 0], [1, 0, 0]]]) {
                press(from)
                win.fire('pointermove', ev(screen(to), {buttons: 1}))
                await key('Escape')
                win.fire('pointerup', ev(screen(to)))
                expect(plugin.pen).toBe(true)
            }
            click([2, 0, 2])
            const obj = modelRoot.children[0] as any
            const [c0, c1] = curveOf(obj).curves
            const w = (v: Vector3) => arr(v.clone().add(obj.position))
            expect(w(c0.v1)).toEqual([-2, 0, 0])
            expect(w(c0.v2)).toEqual([0, 0, 0])
            // no free handle left from the cancelled pull
            expect(w(c1.v1)).toEqual([0, 0, 0])
        })

        test('a move of the active end moves its free handle too, so the next curve keeps the point smooth', () => {
            const {plugin, modelRoot, click, drag} = setup({top: true})
            plugin.draw()
            click([-2, 0, 0])
            drag([0, 0, 0], [1, 0, 0])
            // the active end, at the same height (Shift)
            drag([0, 0, 0], [0, 0, 1], {shiftKey: true})
            const obj = modelRoot.children[0] as any
            const w = (v: Vector3) => arr(v.clone().add(obj.position))
            expect(w(curveOf(obj).curves[0].v3)).toEqual([0, 0, 1])
            // and with movePoint
            const end = tp.getCurveEnds(curveOf(obj))!.end
            plugin.movePoint(end, new Vector3(0, 0, 2).sub(obj.position))
            click([2, 0, 3])
            const [c0, c1] = curveOf(obj).curves
            expect(w(c0.v2)).toEqual([-1, 0, 2])
            expect(w(c1.v0)).toEqual([0, 0, 2])
            expect(w(c1.v1)).toEqual([1, 0, 2])
        })

        test('a drag of the other handle of a smooth active end turns its free handle, so the next curve keeps the point smooth', () => {
            const {plugin, modelRoot, click, drag} = setup({top: true})
            plugin.draw()
            click([-2, 0, 0])
            drag([0, 0, 0], [1, 0, 0])
            drag([-1, 0, 0], [-1, 0, -1], {shiftKey: true})
            click([2, 0, 3])
            const obj = modelRoot.children[0] as any
            const [c0, c1] = curveOf(obj).curves
            const w = (v: Vector3) => v.clone().add(obj.position)
            expect(arr(w(c0.v2))).toEqual([-1, 0, -1])
            // opposite to the dragged handle, with its length (1)
            const out = w(c1.v1)
            expect(out.x).toBeCloseTo(Math.SQRT1_2)
            expect(out.y).toBeCloseTo(0)
            expect(out.z).toBeCloseTo(Math.SQRT1_2)
        })

        test('an undo of a point, and Esc during a drag of the active end, keep its free handle for the next curve', async() => {
            const {plugin, modelRoot, click, drag, press, ev, screen, key, undoManager} = setup({top: true})
            plugin.draw()
            click([-2, 0, 0])
            drag([0, 0, 0], [1, 0, 0])
            click([2, 0, 2])
            const obj = modelRoot.children[0] as any
            const w = (v: Vector3) => arr(v.clone().add(obj.position))
            expect(w(curveOf(obj).curves[1].v1)).toEqual([1, 0, 0])
            undoManager.undo()
            expect(curveOf(obj).curves).toHaveLength(1)
            press([0, 0, 0])
            win.fire('pointermove', ev(screen([0, 0, 1]), {buttons: 1, shiftKey: true}))
            await key('Escape')
            win.fire('pointerup', ev(screen([0, 0, 1])))
            click([2, 0, 2])
            const [c0, c1] = curveOf(obj).curves
            expect(w(c0.v3)).toEqual([0, 0, 0])
            expect(w(c1.v1)).toEqual([1, 0, 0])
        })

        test('a click on the line adds a point there (one undo step)', () => {
            const {plugin, modelRoot, click, undoManager} = setup({top: true})
            plugin.draw()
            click([-2, 0, 0])
            click([2, 0, 0])
            const obj = modelRoot.children[0] as any
            click([0.5, 0, 0])
            const added = anchors(obj)
            expect(added).toHaveLength(3)
            expect(added[1][0]).toBeCloseTo(0.5, 2)
            undoManager.undo()
            expect(anchors(obj)).toHaveLength(2)
        })

        test('P turns the pen on at the selected end: the next point goes before the first one', async() => {
            const {plugin, line, click, key} = setup({top: true})
            const o = line(twoLines())
            plugin.edit(o)
            click([-3, 0, 0])
            expect(plugin.selectedPoint).toBe(0)
            await key('p')
            expect(plugin.pen).toBe(true)
            expect(plugin.activeEnd).toBe('start')
            click([-3, 0, 3])
            expect(anchors(o)[0]).toEqual([-3, 0, 3])
            await key('p')
            expect(plugin.pen).toBe(false)
            expect(plugin.active).toBe(true)
        })

        test('the pen off and on again (P) at a smooth end: the next curve keeps it smooth', async() => {
            const {plugin, modelRoot, click, drag, key} = setup({top: true})
            plugin.draw()
            click([-2, 0, 0])
            drag([0, 0, 0], [1, 0, 0])
            await key('p')
            expect(plugin.pen).toBe(false)
            await key('p')
            expect(plugin.activeEnd).toBe('end')
            click([2, 0, 2])
            const obj = modelRoot.children[0] as any
            expect(arr(curveOf(obj).curves[1].v1.clone().add(obj.position))).toEqual([1, 0, 0])
        })

        test('the pen continues a spline line (the default line of GeometryGeneratorPlugin): the spline gets the point', async() => {
            const {plugin, line, click, key} = setup({top: true})
            const curve = new CatmullRomCurve3([new Vector3(-3, 0, 0), new Vector3(0, 0, 2), new Vector3(3, 0, 0)])
            const o = line(curve)
            plugin.edit(o)
            await key('p')
            expect(plugin.activeEnd).toBe('end')
            click([3, 0, -3])
            expect(curveOf(o).points.map(arr)).toEqual([[-3, 0, 0], [0, 0, 2], [3, 0, 0], [3, 0, -3]])
        })

        test('Esc stops drawing, then ends; a new path with one point ends at once', async() => {
            const {plugin, modelRoot, click, key} = setup({top: true})
            plugin.draw()
            click([-2, 0, 0])
            await key('Escape')
            expect(plugin.active).toBe(false)
            expect(modelRoot.children).toHaveLength(0)
            plugin.draw()
            click([-2, 0, 0])
            click([2, 0, 0])
            await key('Escape')
            expect(plugin.active).toBe(true)
            expect(plugin.pen).toBe(false)
            await key('Escape')
            expect(plugin.active).toBe(false)
        })

        test('Backspace removes the last drawn point, and the first point of a new path', async() => {
            const {plugin, modelRoot, click, key} = setup({top: true})
            plugin.draw()
            click([-2, 0, 0])
            click([0, 0, 2])
            click([2, 0, 0])
            const obj = modelRoot.children[0] as any
            plugin.selectedPoint = null
            await key('Backspace')
            expect(anchors(obj)).toEqual([[-2, 0, 0], [0, 0, 2]])
            plugin.stop()
            plugin.draw()
            click([-2, 0, 2])
            await key('Backspace')
            click([1, 0, 1])
            expect(modelRoot.children).toHaveLength(1) // the draft went: this is the first point again
            expect(plugin.editing).toBe(null)
        })

        test('Backspace of the last drawn point: the smooth end before it goes on smooth', async() => {
            const {plugin, modelRoot, click, drag, key} = setup({top: true})
            plugin.draw()
            click([-2, 0, 0])
            drag([0, 0, 0], [1, 0, 0])
            click([2, 0, 2])
            await key('Backspace')
            const obj = modelRoot.children[0] as any
            expect(curveOf(obj).curves).toHaveLength(1)
            click([2, 0, 2])
            expect(arr(curveOf(obj).curves[1].v1.clone().add(obj.position))).toEqual([1, 0, 0])
        })

        test('a fat line (LineSegments2, Line2) under the pointer takes no pen point', () => {
            const {plugin, modelRoot, click} = setup({top: true})
            const fat = Object.assign(new Mesh(new PlaneGeometry(4, 4).rotateX(-Math.PI / 2).translate(0, 1, 0), new MeshBasicMaterial()), {isLineSegments2: true})
            modelRoot.add(fat)
            modelRoot.updateMatrixWorld(true)
            plugin.draw()
            click([-1, 0, 0])
            click([1, 0, 0])
            expect(anchors(modelRoot.children[1] as any)).toEqual([[-1, 0, 0], [1, 0, 0]])
        })

        test('points go on the model under the pointer; Shift keeps the height of the active end', () => {
            const {plugin, modelRoot, click} = setup({top: true})
            const box = new Mesh(new PlaneGeometry(4, 4).rotateX(-Math.PI / 2).translate(0, 1, 0), new MeshBasicMaterial())
            modelRoot.add(box)
            modelRoot.updateMatrixWorld(true)
            plugin.draw()
            click([0, 1, 0])
            click([0, 1, 4], {shiftKey: true}) // off the model: the level plane at y = 1
            const obj = modelRoot.children[1] as any
            click([-3, 0, -3]) // off the model, no Shift: the ground
            expect(anchors(obj)).toEqual([[0, 1, 0], [0, 1, 4], [-3, 0, -3]])
        })

        test('a level camera (at the height of the ground): the points go on a plane facing the camera', () => {
            const {plugin, modelRoot, click} = setup()
            plugin.draw()
            click([-2, -1, 0]) // no end yet: through the camera target
            click([2, -1, 0])
            click([0, 1, 0])
            expect(anchors(modelRoot.children[0])).toEqual([[-2, -1, 0], [2, -1, 0], [0, 1, 0]])
        })

        test('the visible ground of a ground plugin (outside the model root) takes the points, and sets the ground height', () => {
            const {plugin, scene, modelRoot, click} = setup({top: true})
            // like BaseGroundPlugin: a plane at the root of the scene, marked as the ground, here 4 x 4 at y = -1
            const ground = new Mesh(new PlaneGeometry(4, 4).rotateX(-Math.PI / 2), new MeshBasicMaterial())
            ground.userData.isGroundMesh = true
            ground.position.y = -1
            scene.add(ground)
            scene.updateMatrixWorld(true)
            plugin.draw()
            click([0, -1, 1]) // on the ground mesh
            click([3, -1, 0]) // off its edge: the ground plane at its height
            expect(anchors(modelRoot.children[0])).toEqual([[0, -1, 1], [3, -1, 0]])
        })

        test('a click near the horizon goes on the plane facing the camera, not far away on the ground', () => {
            const {plugin, camera, modelRoot, click} = setup({top: true})
            plugin.draw()
            click([0, 0, 0])
            click([0, 0, -200]) // on the ground, 15 times the distance to the target: too far
            const p = new Vector3(...anchors(modelRoot.children[0])[1])
            const dir = camera.getWorldDirection(new Vector3())
            // through the active end (the first point, at the target), facing the camera
            expect(p.dot(dir)).toBeCloseTo(0, 3)
            expect(p.distanceTo(camera.position)).toBeLessThan(3 * camera.position.length())
        })

        test('surfaces under a hidden parent take no points', () => {
            const {plugin, modelRoot, click} = setup({top: true})
            const group = new Object3D()
            group.visible = false
            group.add(new Mesh(new PlaneGeometry(4, 4).rotateX(-Math.PI / 2).translate(0, 1, 0), new MeshBasicMaterial()))
            modelRoot.add(group)
            modelRoot.updateMatrixWorld(true)
            plugin.draw()
            click([0, 0, 0]) // over the hidden plane at y = 1: the ground
            click([2, 0, 0])
            expect(anchors(modelRoot.children[1])).toEqual([[0, 0, 0], [2, 0, 0]])
        })

        test('the path is in the model root space: a scaled and moved model root keeps it on the drawn points', () => {
            const {plugin, modelRoot, click} = setup({top: true})
            modelRoot.scale.setScalar(2)
            modelRoot.position.set(1, 0, 0)
            modelRoot.updateMatrixWorld(true)
            plugin.draw()
            click([-2, 0, 0])
            click([0, 0, 2])
            click([2, 0, 0])
            expect(anchors(modelRoot.children[0])).toEqual([[-2, 0, 0], [0, 0, 2], [2, 0, 0]])
        })

        test('a double-click turns the pen off without the extra point of its second click', () => {
            const {plugin, modelRoot, click, ev, screen} = setup({top: true})
            plugin.draw()
            click([-2, 0, 0])
            click([2, 0, 0])
            click([2, 0, 0]) // the second click of the double-click
            win.fire('dblclick', ev(screen([2, 0, 0])))
            expect(plugin.pen).toBe(false)
            expect(plugin.active).toBe(true)
            expect(curveOf(modelRoot.children[0]).curves).toHaveLength(1)
        })

        test('every point of the path is a vertex of the line', () => {
            const {plugin, gen, modelRoot, click, drag} = setup({top: true})
            plugin.draw()
            click([-4, 0, 0])
            click([0, 0, 0]) // a sharp corner
            click([0.3, 0, 0.2]) // a short segment
            drag([4, 0, 3], [5, 0, 1]) // a long curve
            const obj = modelRoot.children[0] as any
            const geometry = obj.geometry
            gen.updateGeometry(geometry) // the plugin is not on a viewer here: no regenerate on setDirty
            const vertices: number[][] = []
            for (const name of ['instanceStart', 'instanceEnd']) {
                const a = geometry.getAttribute(name)
                for (let i = 0; i < a.count; i++) vertices.push([a.getX(i), a.getY(i), a.getZ(i)])
            }
            for (const p of tp.getCurveEditPoints(curveOf(obj)).filter(q => q.kind === 'anchor')) {
                const v = p.vec as Vector3
                expect(Math.min(...vertices.map(q => Math.hypot(q[0] - v.x, q[1] - v.y, q[2] - v.z)))).toBeLessThan(1e-6)
            }
        })

        test('Space + drag rotates the camera: the pen does not take the pointer, also when Space is released mid-drag', async() => {
            const {plugin, click, key, ev, screen} = setup({top: true})
            plugin.draw()
            const down = await key(' ')
            expect(down.preventDefault).toHaveBeenCalled() // no page scroll
            expect(cursor(plugin)).toBe('grab')
            const e = ev(screen([0, 0, 0]))
            win.fire('pointerdown', e)
            expect(e.stopPropagation).not.toHaveBeenCalled() // the orbit controls get it
            expect(cursor(plugin)).toBe('grabbing')
            await key(' ', undefined, 'keyup')
            win.fire('pointermove', ev(screen([1, 0, 0]), {buttons: 1}))
            expect(cursor(plugin)).toBe('grabbing')
            win.fire('pointerup', ev(screen([1, 0, 0])))
            expect(cursor(plugin)).toBe('crosshair')
            expect(click([0, 0, 0]).down.stopPropagation).toHaveBeenCalled()
            plugin.stop()
        })

        test('Alt + drag rotates the camera; an Alt double-click does not turn the pen off', async() => {
            const {plugin, modelRoot, click, key, ev, screen} = setup({top: true})
            plugin.draw()
            click([-2, 0, 0])
            click([2, 0, 0])
            await key('Alt')
            expect(cursor(plugin)).toBe('grab')
            const {down} = click([0, 0, 2], {altKey: true})
            expect(down.stopPropagation).not.toHaveBeenCalled()
            expect(anchors(modelRoot.children[0])).toHaveLength(2)
            const dbl = ev(screen([0, 0, 2]), {altKey: true})
            win.fire('dblclick', dbl)
            expect(plugin.pen).toBe(true)
            await key('Alt', undefined, 'keyup')
            expect(cursor(plugin)).toBe('crosshair')
        })

        test('blur clears a held Space and ends an orbit', async() => {
            const {plugin, key, ev, screen, click} = setup({top: true})
            plugin.draw()
            await key(' ')
            win.fire('pointerdown', ev(screen([0, 0, 0])))
            expect(cursor(plugin)).toBe('grabbing')
            win.fire('blur', {})
            expect(cursor(plugin)).toBe('crosshair')
            expect(click([0, 0, 0]).down.stopPropagation).toHaveBeenCalled()
        })

        test('the middle button passes through untouched', () => {
            const {plugin, click, modelRoot} = setup({top: true})
            plugin.draw()
            const {down} = click([0, 0, 0], {button: 1})
            expect(down.stopPropagation).not.toHaveBeenCalled()
            click([1, 0, 0])
            click([2, 0, 0])
            expect(anchors(modelRoot.children[0])).toEqual([[1, 0, 0], [2, 0, 0]])
        })

        test('the overlay: the points and handles while drawing, the preview to the pointer, cleared after', () => {
            const {plugin, svg, frame, click, drag, ev, screen} = setup({top: true})
            plugin.draw()
            click([-2, 0, 0])
            drag([0, 0, 0], [1, 0, 0])
            win.fire('pointermove', ev(screen([-1, 0, 2])))
            frame()
            expect(svg().innerHTML.match(/class="sh-square/g)?.length).toBe(2)
            expect(svg().innerHTML).toContain('sh-preview')
            plugin.stop()
            expect(svg().innerHTML).toBe('')
        })
    })
})

describe('LineHelper', {timeout}, () => {
    test('draws the points of the curve, screen-constant, with no widget handles', () => {
        const gen = new tp.GeometryGeneratorPlugin()
        const o = gen.generateObject('line', {curve: bezierPath(), segments: 20}) as any
        o.updateMatrixWorld(true)
        const helper = new tp.LineHelper(o)
        const points = helper.children.find((c: any) => c.isPoints) as any
        // the shared joint once: 7 points
        expect(points.geometry.getAttribute('position').count).toBe(7)
        expect(points.material.sizeAttenuation).toBe(false)
        let handles = 0
        helper.traverse((c: any) => {
            if (c.userData.isWidgetHandle || c.userData.transformControls) handles++
        })
        expect(handles).toBe(0)
        helper.showPoints = false
        expect(points.visible).toBe(false)
        helper.dispose()
    })

    test('a ray near a dot on the screen hits it (pickRadius), also a handle off the line; not without a camera', () => {
        const gen = new tp.GeometryGeneratorPlugin()
        const o = gen.generateObject('line', {curve: bezierPath(), segments: 20}) as any
        o.updateMatrixWorld(true)
        const helper = new tp.LineHelper(o)
        helper.updateMatrixWorld(true)
        const points = helper.children.find((c: any) => c.isPoints) as any
        const camera = new PerspectiveCamera(45, 1, 0.1, 100)
        camera.position.set(0, 0, 10)
        camera.updateMatrixWorld()
        const ray = new Raycaster()
        // the view is 2 * 10 * tan(22.5°) = 8.28 high at the dots: 0.01 of it is 0.083
        const at = (x: number, y: number) => {
            ray.set(new Vector3(x, y, 10), new Vector3(0, 0, -1))
            ray.camera = camera
            return ray.intersectObject(points)
        }
        const handle = at(-1, 1.55) // the handle (-1, 1.5, 0), 0.05 away
        expect(handle).toHaveLength(1)
        expect(handle[0].index).toBe(2)
        expect(at(-1, 1.65)).toHaveLength(0) // 0.15 away
        helper.pickRadius = 0.02
        expect(at(-1, 1.65)).toHaveLength(1)
        ray.camera = null as any
        expect(ray.intersectObject(points)).toHaveLength(0)
        helper.dispose()
    })

    test('follows the curve after the geometry is regenerated (on the next preRender)', () => {
        const gen = new tp.GeometryGeneratorPlugin()
        const curve = spline()
        const o = gen.generateObject('line', {curve, segments: 20}) as any
        const helper = new tp.LineHelper(o)
        const points = helper.children.find((c: any) => c.isPoints) as any
        curve.points[1].set(0, 5, 0)
        gen.updateGeometry(o.geometry)
        helper.preRender()
        expect(Array.from(points.geometry.getAttribute('position').array).slice(3, 6)).toEqual([0, 5, 0])
    })
})
