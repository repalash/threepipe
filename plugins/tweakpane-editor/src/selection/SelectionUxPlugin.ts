import {
    AViewerPluginEventMap,
    AViewerPluginSync,
    Box3B,
    ICamera,
    IObject3D,
    Object3D,
    ObjectPicker,
    onChange,
    PickingPlugin,
    Raycaster,
    ThreeViewer,
    uiDropdown,
    uiFolderContainer,
    uiInput,
    uiToggle,
    Vector2,
    Vector3,
} from 'threepipe'
import type {PathToolPlugin, TransformControlsPlugin, ViewerAction} from 'threepipe'
import {
    childTargets,
    isFrame,
    levelTarget,
    modelParts,
    parentTarget,
    partTarget,
    resolveTarget,
    sameMaterialParts,
    sameSet,
    scopeObjects,
    SelectionLevel,
    selectionLevels,
    SelectionUnit,
    sharesMaterial,
    siblingTarget,
    toggleAll,
    wrappedChain,
} from './selectionHierarchy'
import {boxEdgesPath, boxInfo, BoxInfo, boxScreenRect, bracketsPath, frontFaces, isFiniteBox, ScreenPoint, ScreenRect, toScreen} from './selectionBox'
import {ElementPool} from './ElementPool'

export interface SelectionUxPluginEventMap extends AViewerPluginEventMap {
    /** The selection (`reason: 'selection'`) or the hovered object (`reason: 'hover'`) changed */
    uxUpdate: {reason: string}
}

/** How the overlay draws the box of the selection: a screen rectangle (as in Figma), the 3D box, or the corners of the 3D box */
export type SelectionBoxStyle = 'rect' | 'box' | 'brackets'

const SVG_NS = 'http://www.w3.org/2000/svg'

/**
 * A press of the left button on the canvas, until it is released (a click), moves (then the camera controls have it),
 * lasts too long, or starts a drag of the transform gizmo
 */
interface DragState {
    kind: 'press'
    start: Vector2
    time: number
    leaf: IObject3D | null
    shift: boolean
    deep: boolean
    /** A Shift+drag: the box of a box select, from `start` to this point (canvas pixels) */
    box?: Vector2
}

/** The click rules of {@link SelectionUxPlugin}: what a click and a Ctrl/Cmd+click select */
export interface SelectionClickRule {
    clickSelects: SelectionUnit
    modClickSelects: SelectionUnit
}

const UNITS = [
    {label: 'Group', value: 'group'},
    {label: 'Part', value: 'part'},
    {label: 'Material', value: 'material'},
]

/**
 * What took a pointer gesture from this plugin: the transform gizmo (an axis under the pointer, or its drag started), a
 * widget handle (the PickingPlugin selects it), another `hitObject` listener (it vetoed the pick), the camera controls
 * (a drag or a second touch), the length of the press, or a cancel of the pointer
 */
type GestureTaker = 'gizmo' | 'handle' | 'veto' | 'drag' | 'pinch' | 'long' | 'cancel'

/** Lines and points: thin targets that win over a surface at about the same depth */
function isThin(o: any) {
    return !!(o.isLine || o.isLine2 || o.isLineSegments2 || o.isPoints)
}

/**
 * Selection in the viewport for an editor, by levels of the hierarchy, by parts or by materials:
 * - What a click selects ({@link clickSelects}) and what a Ctrl/Cmd+click selects ({@link modClickSelects}), each one
 *   of: `group`, the outermost group under the pointer (a group with a single child is one level with that child, as
 *   glTF wrappers, and a top-level object that holds a whole file, a frame, passes the click to its parts); `part`, the
 *   object under the pointer; `material`, every part with its material (the same material, or one with the same
 *   name). {@link Presets}: `levels` (the default: group, Ctrl/Cmd the part), `parts` (part, Ctrl/Cmd the material:
 *   the iJewel Playground) and `materials` (material, Ctrl/Cmd the part).
 * - A click on the selection keeps it, a double click goes one step finer: one level inside the selected group, or one
 *   part of a multiple selection (the parts of a material). When a part of a group is selected, a click on another
 *   part of that group selects that part. With a widget handle (a curve point) selected, a click on its object selects
 *   the object, and the transform gizmo moves from the handle to the object.
 * - A click again on the same spot after a pause (not a double click) selects the next object behind
 *   ({@link clickBehind}).
 * - Shift+click adds or removes what the click selects. A click on empty space selects nothing; with Shift or
 *   Ctrl/Cmd (a missed click) the selection stays.
 * - Shift+drag selects with a box: what is inside the box joins the selection (its centre on the screen): the objects
 *   at the level of the selection for `group`, else the parts. The camera stays still meanwhile (the right button
 *   pans).
 * - Keys: Esc or Shift+Enter select the parent, Enter the children, Tab / Shift+Tab the next / previous sibling,
 *   Ctrl/Cmd+A all objects at the level of the selection (all parts when a click selects parts or materials), and
 *   "Select every part with this material" (no key). They are actions in `viewer.actions` ({@link actions}, group
 *   `Selection`), above the keys of the PickingPlugin (Esc clears, Mod+A selects all) and below the keys of a tool
 *   that is on (the path tool, the pivot edit). Each one runs only when it has something to do, so a key with nothing
 *   to select is left to the next action or the page (Enter on a line with no parts edits it with the path tool).
 * - A drag is not a click: the camera controls keep it. A press of {@link ObjectPicker.PointerClickMaxTime} or longer is
 *   not a click, as in the core picker. A press on the transform gizmo is not a click: it moves the object.
 * - A click that another `hitObject` listener vetoes does not select, as in the core picker: the listener sets
 *   `intersects.consumed`, or clears `intersects.selectedObject` of a hit (the DepthOfFieldPlugin sets the focus so).
 * - A double click after a gesture that is not a click (on the gizmo or a handle, vetoed, a drag) does not go in either.
 *
 * The selection is the selection of the {@link PickingPlugin} (added as a dependency): its events and its undo steps stay
 * as they are. While enabled, this plugin takes over the clicks and keys that select.
 * Each selection change is one undo step, when the viewer has an `UndoManagerPlugin`.
 *
 * The overlay ({@link overlay}) draws the selection over the canvas: its box ({@link boxStyle}), the boxes of the
 * objects of a multiple selection, the box of the hovered object, the name with its parent levels (a click on a parent
 * selects it) and the size. While it draws, the box and the hover box of the PickingPlugin are off.
 *
 * An editor setting: it is not saved in the viewer config.
 */
@uiFolderContainer('Selection UX')
export class SelectionUxPlugin extends AViewerPluginSync<SelectionUxPluginEventMap> {
    static readonly PluginType = 'SelectionUxPlugin'
    /** Off: the PickingPlugin selects on click as without this plugin */
    @uiToggle()
        enabled = true

    /** What a click selects: the outermost group (the default), the part under the pointer, or every part with its material */
    @onChange(SelectionUxPlugin.prototype._ruleChanged)
    @uiDropdown('Click selects', UNITS)
        clickSelects: SelectionUnit = 'group'

    /** What a Ctrl/Cmd+click selects (default: the part) */
    @onChange(SelectionUxPlugin.prototype._ruleChanged)
    @uiDropdown('Ctrl/Cmd click selects', UNITS)
        modClickSelects: SelectionUnit = 'part'

    /** A click again on the same spot, after a pause (not a double click), selects the next object behind */
    @uiToggle('Click again: the one behind')
        clickBehind = true

    /**
     * Ready click rules ({@link usePreset}): `levels` (a click selects the group, Ctrl/Cmd+click the part: deep scenes),
     * `parts` (the part, Ctrl/Cmd every part with its material: the iJewel Playground) and `materials` (every part with
     * the material, Ctrl/Cmd the one part).
     */
    static Presets: Record<'levels' | 'parts' | 'materials', SelectionClickRule> = {
        levels: {clickSelects: 'group', modClickSelects: 'part'},
        parts: {clickSelects: 'part', modClickSelects: 'material'},
        materials: {clickSelects: 'material', modClickSelects: 'part'},
    }

    /** Set the click rules of a preset ({@link Presets}) */
    usePreset(name: keyof typeof SelectionUxPlugin.Presets) {
        Object.assign(this, SelectionUxPlugin.Presets[name])
    }

    protected _ruleChanged() {
        this._pointerDirty = true
        this.uiConfig?.uiRefresh?.(true)
    }

    dependencies = [PickingPlugin]
    toJSON: any = undefined

    /** Pointer movement in pixels after which a press is a drag, not a click */
    static ClickDistance = 4
    /**
     * A second click on the same spot after this time (ms) selects the object behind, this time after that click (a press
     * in between makes it a double click); a quicker second click is a double click
     */
    static ClickAgainDelay = 400

    /**
     * Draw the overlay over the canvas: the boxes of the selection and of the hovered object, the name and the size.
     * While it draws, the box and the hover box of the PickingPlugin are off (they come back when it stops).
     */
    @uiToggle('Overlay')
    @onChange(SelectionUxPlugin.prototype.redrawOverlay)
        overlay = true
    /** How the box of the selection is drawn: a screen rectangle (as in Figma), the 3D box, or the corners of the 3D box */
    @uiDropdown('Box style', ['rect', 'box', 'brackets'].map(label => ({label})))
    @onChange(SelectionUxPlugin.prototype.redrawOverlay)
        boxStyle: SelectionBoxStyle = 'rect'
    /** The box of one object turns with it (`local`) or follows the world axes (`world`); a box of several objects follows the world axes */
    @uiDropdown('Box space', ['local', 'world'].map(label => ({label})))
    @onChange(SelectionUxPlugin.prototype.redrawOverlay)
        boxSpace: 'local' | 'world' = 'local'
    /** With the `box` style, draw the edges that face away from the camera dashed */
    @uiToggle('X-ray')
    @onChange(SelectionUxPlugin.prototype.redrawOverlay)
        xray = true
    /** Draw a box around what a click at the pointer would select (see {@link hoveredTargets}) */
    @uiToggle('Show hover')
    @onChange(SelectionUxPlugin.prototype.redrawOverlay)
        showHover = true
    /** Show the name above the selection, after the names of its parent levels; a click on a parent name selects it */
    @uiToggle('Show name')
    @onChange(SelectionUxPlugin.prototype.redrawOverlay)
        showName = true
    /** Show the size of the box below the selection, in scene units (see {@link unit}) */
    @uiToggle('Show size')
    @onChange(SelectionUxPlugin.prototype.redrawOverlay)
        showSize = true
    /** The unit after the size, like `'cm'`; empty for none */
    @uiInput('Unit')
    @onChange(SelectionUxPlugin.prototype.redrawOverlay)
        unit = ''
    /** The colour of the overlay, a CSS colour */
    @uiInput('Accent')
    @onChange(SelectionUxPlugin.prototype.redrawOverlay)
        accent = '#0d99ff'

    private _picking?: PickingPlugin
    private _raycaster = new Raycaster()
    private _ndc = new Vector2()
    /** The last pointer position, in client pixels (no layout read per pointer move) */
    private _client = new Vector2()
    private _pointerInside = false
    private _pointerDirty = false
    /** A button is held while the pointer moves: the camera controls move the view */
    private _pointerHeld = false
    private _deepKey = false
    private _hover: IObject3D[] = []
    private _state: DragState | null = null
    private _lastClick: {p: Vector2, t: number, targets: IObject3D[], unit: SelectionUnit} | null = null
    /** The camera that a Shift press holds still (for a box select), and the box on the page */
    private _heldCamera?: ICamera
    private _boxEl?: HTMLDivElement
    /** A click behind that waits until a double click is ruled out (a press within {@link ClickAgainDelay} cancels it) */
    private _clickBehind?: ReturnType<typeof setTimeout>
    private _nextHoverAt = 0
    private _root?: HTMLDivElement
    private _lines?: ElementPool<SVGElement>
    private _labels?: ElementPool<HTMLElement>
    /** The objects of the parent names in the name label, by their index in `data-sux-crumb` */
    private _crumbs: IObject3D[] = []
    /** The hover setting of the PickingPlugin while the overlay draws, to restore it after */
    private _pickingHoverSaved?: boolean
    /** The overlay draws on the next frame: the view, the selection, the hover or a setting changed */
    private _overlayDirty = true
    private _overlayShown = false
    /** The transform gizmo whose drag start cancels the press (bound at a press: the TransformControlsPlugin can come later) */
    private _gizmo?: TransformControlsPlugin['transformControls']
    /**
     * The widget handle (a curve point) that the PickingPlugin selected with the selected object: the transform gizmo
     * is on it, not on the object
     */
    private _selectedHandle: Object3D | null = null
    /** The core picker of the PickingPlugin, whose hits this plugin reads last */
    private _picker?: ObjectPicker
    /**
     * What took the last pointer gesture on the canvas, null while it is this plugin's. Set by {@link _take}; kept from
     * the press until the next press, so a double click after the two clicks of a gesture reads it too
     */
    private _taken: GestureTaker | null = null
    private _unregisterActions?: () => void

    /**
     * The keys of the selection, as actions in `viewer.actions` (a UI lists them, the app changes their keys there).
     * Priority 0.5: above the keys of the PickingPlugin (0), below the keys of a tool that is on (the pivot edit: 1, the
     * path tool: 2).
     */
    readonly actions: ViewerAction[] = [
        this._action('selectParent', 'Select the parent level', ['Escape', 'Shift+Enter'], () => this.selected.length > 0, () => this.selectParent()),
        this._action('selectChildren', 'Select the parts', 'Enter', () => childTargets(this._modelRoot, this.selected).length > 0, () => this.selectChildren()),
        this._action('nextSibling', 'Select the next object', 'Tab', () => this._hasSibling(1), () => this.selectSibling(1)),
        this._action('previousSibling', 'Select the previous object', 'Shift+Tab', () => this._hasSibling(-1), () => this.selectSibling(-1)),
        // with Multi-Select off, Mod+A stays for the page
        this._action('selectAll', 'Select all at the level', 'Mod+A', () => this._multi, () => this.selectAllInScope()),
        this._action('selectSameMaterial', 'Select every part with this material', [], () => this._multi && this._sameMaterialTargets().length > this.selected.length, () => this.selectSameMaterial()),
    ]

    constructor(enabled = true) {
        super()
        this.enabled = enabled
        this._raycaster.params.Line2 = {threshold: 8} // fat lines: pixels added to the line width
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        this._picking = viewer.getPlugin(PickingPlugin)!
        const c = viewer.container
        c.addEventListener('pointerdown', this._onPointerDown, {capture: true})
        c.addEventListener('pointermove', this._onPointerMoveInside)
        c.addEventListener('pointerleave', this._onPointerLeave)
        c.addEventListener('dblclick', this._onDblClick, {capture: true})
        window.addEventListener('pointermove', this._onPointerMove)
        window.addEventListener('pointerup', this._onPointerUp)
        window.addEventListener('pointercancel', this._onPointerCancel)
        window.addEventListener('keydown', this._onKeyDown, {capture: true})
        window.addEventListener('keyup', this._onKeyUp, {capture: true})
        window.addEventListener('blur', this._onBlur)
        // a scroll of any element (scroll does not bubble: the capture phase sees it) or a resize can move the canvas in
        // the containing block of the overlay (a scrolled container between them), with no render
        window.addEventListener('scroll', this._onMoved, {capture: true, passive: true})
        window.addEventListener('resize', this._onMoved)
        viewer.addEventListener('preFrame', this._onPreFrame)
        viewer.addEventListener('postFrame', this._onPostFrame)
        viewer.addEventListener('preRender', this._onPreRender)
        // on the picker, after the PickingPlugin: its listener sends the hit to the listeners of the PickingPlugin first,
        // so this one reads their decision for the click (the picker reads it after this one)
        this._picker = this._picking.picker
        this._picker?.addEventListener('hitObject', this._onPickerHit)
        this._picking.addEventListener('selectedObjectChanged', this._onSelectionChanged)

        // the overlay: SVG lines, and HTML labels on top, over the canvas; only the parent names take the pointer
        const root = document.createElement('div')
        root.className = 'sux-overlay'
        root.setAttribute('style', 'position:absolute;pointer-events:none;overflow:hidden;display:none;' +
            'font:11px/16px var(--tp-font-family, ui-sans-serif, system-ui, sans-serif);')
        const svg = document.createElementNS(SVG_NS, 'svg')
        svg.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;overflow:visible;')
        const labels = document.createElement('div')
        labels.setAttribute('style', 'position:absolute;inset:0;')
        root.appendChild(svg)
        root.appendChild(labels)
        // next to the canvas: the same containing block, transforms and clip as the canvas
        const canvas = viewer.canvas
        if (canvas.parentElement) canvas.parentElement.insertBefore(root, canvas.nextSibling)
        else c.appendChild(root)
        this._root = root
        this._lines = new ElementPool(svg, t => document.createElementNS(SVG_NS, t) as SVGElement)
        this._labels = new ElementPool(labels, t => document.createElement(t))
        this._unregisterActions = viewer.actions.register(this.actions)
    }

    onRemove(viewer: ThreeViewer) {
        const c = viewer.container
        c.removeEventListener('pointerdown', this._onPointerDown, {capture: true})
        c.removeEventListener('pointermove', this._onPointerMoveInside)
        c.removeEventListener('pointerleave', this._onPointerLeave)
        c.removeEventListener('dblclick', this._onDblClick, {capture: true})
        window.removeEventListener('pointermove', this._onPointerMove)
        window.removeEventListener('pointerup', this._onPointerUp)
        window.removeEventListener('pointercancel', this._onPointerCancel)
        window.removeEventListener('keydown', this._onKeyDown, {capture: true})
        window.removeEventListener('keyup', this._onKeyUp, {capture: true})
        this._unregisterActions?.()
        this._unregisterActions = undefined
        window.removeEventListener('blur', this._onBlur)
        window.removeEventListener('scroll', this._onMoved, {capture: true})
        window.removeEventListener('resize', this._onMoved)
        viewer.removeEventListener('preFrame', this._onPreFrame)
        viewer.removeEventListener('postFrame', this._onPostFrame)
        viewer.removeEventListener('preRender', this._onPreRender)
        this._picker?.removeEventListener('hitObject', this._onPickerHit)
        this._picker = undefined
        this._taken = null
        this._picking?.removeEventListener('selectedObjectChanged', this._onSelectionChanged)
        this._takeOverPickingBox(false)
        this._root?.remove()
        this._root = this._lines = this._labels = undefined
        this._overlayShown = false
        this._overlayDirty = true
        this._crumbs = []
        this._picking = undefined
        this._bindGizmo(undefined)
        this._state = null
        this._lastClick = null
        this._cancelClickBehind()
        this._hover = []
        this._selectedHandle = null
        this._holdCamera(false)
        this._boxEl?.remove()
        this._boxEl = undefined
        super.onRemove(viewer)
    }

    /**
     * On, with the PickingPlugin on and picking objects. When the picker picks materials, geometries or textures, the
     * core picker keeps the clicks. Off while a tool owns the canvas (the path tool edits or draws a path): its clicks,
     * double clicks and keys are the tool's.
     */
    private get _active() {
        return this._on && !this._toolActive()
    }

    /** On, with the PickingPlugin on and picking objects, also while a tool owns the canvas */
    private get _on() {
        const picker = this._picking?.picker
        const mode = picker?.pickingMode === 'auto' ? picker.selectionMode : picker?.pickingMode
        return !this.isDisabled() && !!this._viewer && !!this._picking && !this._picking.isDisabled() && mode === 'object'
    }

    /** A tool that owns the canvas is on: the path tool (by its type name, so a bundle without it leaves it out) */
    private _toolActive() {
        return !!this._viewer?.getPlugin<PathToolPlugin>('PathToolPlugin')?.active
    }

    private _emit(reason: string) {
        this.dispatchEvent({type: 'uxUpdate', reason})
    }

    // region selection model

    /** The selected objects, the primary first (materials or other assets selected in the PickingPlugin are left out) */
    get selected(): IObject3D[] {
        return (this._picking?.getSelectedObjects() || []).filter(o => (o as IObject3D)?.isObject3D) as IObject3D[]
    }

    /**
     * The object that a click at the pointer would select (the first of {@link hoveredTargets}), null when there is none or
     * the pointer is not on the canvas
     */
    get hovered(): IObject3D | null {
        return this._hover[0] ?? null
    }

    /** What a click at the pointer would select: one object, or the parts of a material; empty when nothing */
    get hoveredTargets(): IObject3D[] {
        return this._hover
    }

    /**
     * Set the selection, the primary object first.
     * @param objs - the objects, empty to select nothing
     * @param record - add an undo step (when the viewer has an `UndoManagerPlugin` and the selection changes)
     */
    select(objs: IObject3D[], record = true) {
        this._picking?.picker?.setSelected(objs.length ? objs.length === 1 ? objs[0] : objs as any : null, record)
    }

    private get _modelRoot(): IObject3D {
        return this._viewer!.scene.modelRoot
    }

    /**
     * The levels of the hierarchy from the model root down to `node`, outermost first; empty when `node` is not in the
     * model. Each level is a chain that selects as one: a group with a single child is merged with that child
     * (glTF wrappers like "Scene" > "root"). A click selects the first object of a level.
     */
    levels(node: IObject3D): SelectionLevel[] {
        return selectionLevels(this._modelRoot, node)
    }

    /**
     * Whether `o` is a frame: a top-level object that holds a whole file (an imported file root, or the only top-level
     * object with meshes) with two or more parts. A click selects its parts.
     */
    isFrame(o: IObject3D): boolean {
        return isFrame(this._modelRoot, o)
    }

    /** The objects at the level of the primary selection. With nothing selected: the top level, a frame stands for its parts. */
    scopeObjects(): IObject3D[] {
        return scopeObjects(this._modelRoot, this.selected)
    }

    /**
     * The object that a click on `leaf` selects with the current selection, null when `leaf` is not in the model.
     * The selected level of the leaf stays selected (with `drill`: the next level inside it), a leaf in the same group as
     * the primary selection selects its sibling, else the top level (a frame passes the click to its part).
     * @param leaf - the object under the pointer (see {@link raycastLeaf})
     * @param deep - the deepest level (Ctrl/Cmd+click)
     * @param drill - one level inside a selected group (double click)
     */
    resolveTarget(leaf: IObject3D, deep: boolean, drill: boolean): IObject3D | null {
        return resolveTarget(this._modelRoot, this.selected, leaf, deep, drill)
    }

    /**
     * What a click on `leaf` selects with a unit ({@link clickSelects}) and the current selection: the group
     * ({@link resolveTarget}), the part, or every part with its material (the part of `leaf` first). Empty when `leaf` is
     * not in the model.
     */
    targetsOf(leaf: IObject3D, unit: SelectionUnit = this.clickSelects): IObject3D[] {
        if (unit === 'material') return sameMaterialParts(this._modelRoot, leaf, this._selectable)
        const t = unit === 'part' ? partTarget(this._modelRoot, leaf) : this.resolveTarget(leaf, false, false)
        return t ? [t] : []
    }

    /** Select every part that shares a material with the selection (the same material, or one with the same name), the primary first */
    selectSameMaterial() {
        const targets = this._sameMaterialTargets()
        if (targets.length && this._multi) this.select(targets)
    }

    /** The parts that share a material with a part in the selection (in a selected group too), the selection first */
    private _sameMaterialTargets(): IObject3D[] {
        const sel = this.selected
        if (!sel.length) return []
        const parts = modelParts(this._modelRoot, this._selectable)
        const inside = (o: Object3D) => {
            for (let p: Object3D | null = o; p; p = p.parent) if (sel.includes(p as IObject3D)) return true
            return false
        }
        const own = parts.filter(p => inside(p.leaf))
        // a part inside the selection (a selected group) is selected already
        const more = parts.filter(p => !inside(p.leaf) && own.some(q => sharesMaterial(p.leaf, q.leaf))).map(p => p.part)
        return more.length ? [...sel, ...more] : sel
    }

    /** The selection check of the picker (`selectionCondition`), as for a click */
    private get _selectable() {
        const picker = this._picking?.picker
        return picker ? (o: IObject3D) => picker.selectionCondition(o) : undefined
    }

    /** Select the parent level of the primary selection, or nothing at the top level */
    selectParent() {
        if (!this.selected.length) return
        const p = parentTarget(this._modelRoot, this.selected)
        this.select(p ? [p] : [])
    }

    private get _multi() {
        return this._picking?.picker?.multiSelectEnabled !== false
    }

    /** Select the children of the selected objects (with Multi-Select off in the PickingPlugin: the first child) */
    selectChildren() {
        const children = childTargets(this._modelRoot, this.selected)
        if (children.length) this.select(this._multi ? children : children.slice(0, 1))
    }

    /** Select the next (1) or previous (-1) object at the level of the primary selection */
    selectSibling(dir: 1 | -1) {
        const next = siblingTarget(this._modelRoot, this.selected, dir)
        if (next) this.select([next])
    }

    /**
     * Select all objects at the level of the primary selection (with nothing selected: the top level); when a click
     * selects parts or materials ({@link clickSelects}), all parts. Does nothing with Multi-Select off in the
     * PickingPlugin, as its `selectAll()`.
     */
    selectAllInScope() {
        if (!this._multi) return
        const scope = this.clickSelects === 'group' ? this.scopeObjects() : modelParts(this._modelRoot, this._selectable).map(p => p.part)
        if (scope.length) this.select(scope)
    }

    // endregion

    // region raycast

    /** The canvas rectangle: the rendered view (it can be smaller than the container, or offset in it) */
    private _size() {
        const r = this._viewer!.canvas.getBoundingClientRect()
        return {w: r.width, h: r.height, left: r.left, top: r.top}
    }

    /**
     * The size of a pixel in world units at the camera target (the origin when the camera has none)
     * @param h - the canvas height in pixels
     */
    private _worldPerPixel(h: number) {
        const cam = this._viewer!.scene.mainCamera
        const c = cam as any
        if (c.isOrthographicCamera) return (c.top - c.bottom) / c.zoom / h
        const dist = c.target ? cam.position.distanceTo(c.target) : cam.position.length()
        return 2 * dist * Math.tan((c.fov || 45) * Math.PI / 360) / (c.zoom || 1) / h
    }

    /** The objects to raycast: the model, and the widget roots of the PickingPlugin (a widget stands for its object) */
    private _rayRoots(): Object3D[] {
        return [this._modelRoot, ...this._picking?.picker?.extraObjects ?? []]
    }

    /**
     * The selectable object of a raycast hit: the object of a widget, else the hit object or its first parent that the
     * PickingPlugin can select (as the core picker does)
     */
    private _hitLeaf(o: IObject3D): IObject3D | null {
        // a raycast also hits hidden objects: an object that is hidden, or in a hidden parent, is not on the screen
        for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return null
        let w: any = o
        while (w && !(w.assetType === 'widget' && w.object)) w = w.parent
        let leaf: IObject3D | null = w ? w.object.visible ? w.object : null : o
        if (!w) while (leaf && !this._picking?.picker?.selectionCondition(leaf)) leaf = leaf.parent as IObject3D | null
        return leaf && this.levels(leaf).length ? leaf : null
    }

    /**
     * The raycast hits at a screen point, front to back as a click sees them: a line or a point is hit within a few
     * pixels, and wins over a surface at about the same depth (a line on a surface is hit at about the surface's distance)
     */
    private _intersect(sx: number, sy: number, {w, h}: {w: number, h: number}) {
        this._raycaster.setFromCamera(this._ndc.set(sx / w * 2 - 1, -(sy / h) * 2 + 1), this._viewer!.scene.mainCamera)
        const wpp = this._worldPerPixel(h)
        this._raycaster.params.Line.threshold = wpp * 5
        this._raycaster.params.Points.threshold = wpp * 5
        const hits = this._raycaster.intersectObjects(this._rayRoots(), true)
        const tol = wpp * 12
        const depth = (hit: typeof hits[number]) => hit.distance - (isThin(hit.object) ? tol : 0)
        return hits.sort((a, b) => depth(a) - depth(b))
    }

    /**
     * The object that a press at a screen point is on. The selection wins over what is in front of it, like in Figma,
     * and a line or point wins over a surface at about the same depth. `handle` is set when the press is on a widget
     * handle (a curve point): the PickingPlugin selects it, so the transform gizmo can move it.
     * @param sx - x in pixels from the left of the viewer canvas
     * @param sy - y in pixels from the top of the viewer canvas
     */
    raycastLeaf(sx: number, sy: number): {leaf: IObject3D, point: Vector3, handle?: Object3D} | null {
        if (!this._viewer || !this._picking?.picker) return null
        return this._raycastLeaf(sx, sy, this._size(), this.selected)
    }

    /** {@link raycastLeaf} with the canvas size and the selection, read once by the caller */
    private _raycastLeaf(sx: number, sy: number, size: {w: number, h: number}, sel: IObject3D[]) {
        const hits = this._intersect(sx, sy, size)
        const selSet = new Set<Object3D>(sel)
        const inSelection = (o: Object3D | null) => {
            for (let p = o; p; p = p.parent) if (selSet.has(p)) return true
            return false
        }
        let first: {leaf: IObject3D, point: Vector3, handle?: Object3D} | null = null
        for (const hit of hits) {
            const leaf = this._hitLeaf(hit.object as IObject3D)
            if (!leaf) continue
            const handle = hit.object.userData.isWidgetHandle ? hit.object : undefined
            if (!sel.length || inSelection(leaf)) return {leaf, point: hit.point.clone(), handle}
            first ??= {leaf, point: hit.point.clone(), handle}
        }
        return first
    }

    /**
     * What a click selects at a screen point, front to back, for each object under it ({@link targetsOf}): a list for
     * each, one object or the parts of a material, each object once
     * @param x - x in pixels from the left of the viewer canvas
     * @param y - y in pixels from the top of the viewer canvas
     * @param unit - what a click selects (default: {@link clickSelects})
     */
    targetsAt(x: number, y: number, unit: SelectionUnit = this.clickSelects): IObject3D[][] {
        if (!this._viewer || !this._picking?.picker) return []
        const out: IObject3D[][] = []
        for (const hit of this._intersect(x, y, this._size())) {
            const leaf = this._hitLeaf(hit.object as IObject3D)
            const t = leaf ? this.targetsOf(leaf, unit) : []
            if (t.length && !out.some(l => l.includes(t[0]))) out.push(t)
        }
        return out
    }

    // endregion

    // region pointer

    private _onPickerHit = (e: {intersects: {consumed?: boolean, selectedHandle?: unknown, selectedObject?: unknown, intersect?: unknown}}) => {
        const i = e.intersects
        // another listener vetoed the pick: it set `consumed`, or cleared `selectedObject` of a hit (a miss is not a veto),
        // as the DepthOfFieldPlugin (edit: a click sets the focus) or the PivotEditPlugin (a click on its marker) do. The
        // core picker sends the hit of its click on the canvas release, before the release reaches the window
        if (i.consumed || i.intersect && !i.selectedObject) this._take('veto')
        // this plugin selects on click; the PickingPlugin keeps the state, and selects a widget handle itself
        if (this._active && !i.selectedHandle) i.consumed = true
    }

    private _onSelectionChanged = (e: {intersects?: {selectedHandle?: Object3D | null}}) => {
        this._selectedHandle = e.intersects?.selectedHandle ?? null
        // the hover target depends on the selection (inside a selected group: the part a double click selects)
        this._pointerDirty = true
        this._overlayDirty = true
        this._emit('selection')
    }

    private _local(e: MouseEvent) {
        const {left, top} = this._size()
        return new Vector2(e.clientX - left, e.clientY - top)
    }

    private _onPointerMoveInside = () => {
        this._pointerInside = true
    }

    private _onPointerLeave = () => {
        this._pointerInside = false
        this._pointerDirty = true
    }

    private _onPointerDown = (e: PointerEvent) => {
        if (e.isPrimary === false) {
            // a second touch: a pinch or a two-finger pan of the camera, not a click; no hover until the release
            this._take('pinch')
            this._pointerHeld = true
            return
        }
        // also while a tool is on: a click away from the path ends the tool on its release, then the click selects
        if (!this._on) return
        // a parent name in the name label of the overlay (shown while this plugin selects): select that parent
        const crumb = (e.target as Element | null)?.getAttribute?.('data-sux-crumb')
        if (crumb != null && e.button === 0 && this._active) {
            e.stopPropagation()
            e.preventDefault()
            const o = this._crumbs[Number(crumb)]
            if (o) this.select([o])
            return
        }
        if (e.target !== this._viewer!.canvas) return
        // the camera controls prevent the default, so a focused text field would keep the focus and the keys
        const ae = document.activeElement as HTMLElement | null
        if (ae && ae !== document.body && ae !== this._viewer!.canvas) ae.blur()
        if (e.button !== 0) return
        // the second press of a double click: the click behind of the first one does not happen
        this._cancelClickBehind()
        this._taken = null
        // the transform gizmo gets the press when the pointer is on one of its axes. A mouse hover finds the axis
        // before the press; a touch has no hover (nor a press after a release, which clears the axis), and the gizmo
        // finds its axis after this listener: its drag start (_onGizmoDrag) takes the gesture then
        const tc = this._viewer!.getPlugin<TransformControlsPlugin>('TransformControlsPlugin')
        if (tc && !tc.isDisabled() && tc.transformControls?.axis) return this._take('gizmo')
        this._bindGizmo(tc?.transformControls)
        const p = this._local(e)
        this._client.set(e.clientX, e.clientY)
        const hit = this.raycastLeaf(p.x, p.y)
        // a widget handle (a curve point): the PickingPlugin selects it with its intersection, for the transform gizmo
        if (hit?.handle) return this._take('handle')
        this._state = {kind: 'press', start: p, time: performance.now(), leaf: hit?.leaf ?? null, shift: e.shiftKey, deep: e.ctrlKey || e.metaKey}
        // Shift: a drag draws a box (a box select), so the camera stays still until the release; a mouse or a pen
        if (e.shiftKey && this._multi && this._active && e.pointerType !== 'touch') this._holdCamera(true)
    }

    /** A Shift press holds the camera still, so a drag draws a box and does not pan; released at the end of the press */
    private _holdCamera(on: boolean) {
        if (on && !this._heldCamera) {
            this._heldCamera = this._viewer!.scene.mainCamera
            // the view does not change: no setDirty, so a progressive render does not start again
            this._heldCamera.setInteractions(false, SelectionUxPlugin.PluginType, false)
        } else if (!on && this._heldCamera) {
            this._heldCamera.setInteractions(true, SelectionUxPlugin.PluginType, false)
            this._heldCamera = undefined
        }
    }

    /** Shows the box of a box select from `a` to `b` (canvas pixels), or hides it */
    private _showBox(a?: Vector2, b?: Vector2) {
        let el = this._boxEl
        if (!a || !b) {
            if (el) el.style.display = 'none'
            return
        }
        if (!el) {
            el = this._boxEl = document.createElement('div')
            el.className = 'sux-select-box'
            el.style.cssText = 'position:fixed;pointer-events:none;z-index:20;box-sizing:border-box;border-radius:2px;' +
                'border:1px dashed var(--sux-accent, #0d99ff);background:rgba(13, 153, 255, 0.08);'
            this._viewer!.container.appendChild(el)
        }
        const {left, top} = this._size()
        el.style.display = ''
        el.style.left = (left + Math.min(a.x, b.x)).toFixed(1) + 'px'
        el.style.top = (top + Math.min(a.y, b.y)).toFixed(1) + 'px'
        el.style.width = Math.abs(b.x - a.x).toFixed(1) + 'px'
        el.style.height = Math.abs(b.y - a.y).toFixed(1) + 'px'
    }

    /**
     * The box select: what is inside the box from `a` to `b` (canvas pixels), by the centre of its box on the screen,
     * joins the selection: the objects at the level of the selection when a click selects groups, else the parts
     */
    private _boxSelect(a: Vector2, b: Vector2) {
        const [minX, maxX, minY, maxY] = [Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.y, b.y), Math.max(a.y, b.y)]
        const candidates = this.clickSelects === 'group' ? this.scopeObjects() : modelParts(this._modelRoot, this._selectable).map(p => p.part)
        const camera = this._viewer!.scene.mainCamera, {w, h} = this._size(), c = new Vector3()
        const inside = candidates.filter(o => {
            const box = new Box3B().expandByObject(o, false, true)
            if (box.isEmpty()) return false
            box.getCenter(c).project(camera)
            if (c.z < -1 || c.z > 1) return false
            const x = (c.x + 1) / 2 * w, y = (1 - c.y) / 2 * h
            return x >= minX && x <= maxX && y >= minY && y <= maxY
        })
        this._lastClick = null
        if (!inside.length) return
        const sel = this.selected
        this.select([...sel, ...inside.filter(o => !sel.includes(o))])
    }

    private _bindGizmo(gizmo: SelectionUxPlugin['_gizmo']) {
        if (gizmo === this._gizmo) return
        this._gizmo?.removeEventListener('mouseDown', this._onGizmoDrag)
        this._gizmo = gizmo
        this._gizmo?.addEventListener('mouseDown', this._onGizmoDrag)
    }

    private _onGizmoDrag = () => {
        this._take('gizmo')
    }

    /**
     * Something else took the current pointer gesture: it does not select, not on its release ({@link _click}) and not
     * by a double click after it, until the next press
     */
    private _take(by: GestureTaker) {
        this._taken ??= by
        this._state = null
        this._holdCamera(false)
        this._showBox()
    }

    private _onPointerMove = (e: PointerEvent) => {
        if (!this._active || e.isPrimary === false) return
        this._setDeepKey(e.ctrlKey || e.metaKey)
        this._client.set(e.clientX, e.clientY)
        // a held button moves the camera: no hover while it moves (a raycast per frame costs frames on a big model)
        this._pointerHeld = !!e.buttons
        if (!e.buttons) this._pointerDirty = true
        const s = this._state
        if (!s) return
        const p = this._local(e)
        // Shift+drag: the box of a box select (the camera is held); another drag is the camera's
        if (s.shift && this._heldCamera && (s.box || s.start.distanceTo(p) >= SelectionUxPlugin.ClickDistance)) {
            s.box = p
            this._showBox(s.start, p)
        } else if (s.start.distanceTo(p) >= SelectionUxPlugin.ClickDistance) this._take('drag')
    }

    private _onPointerUp = (e: PointerEvent) => {
        if (e.isPrimary === false) return
        const s = this._state
        this._state = null
        this._pointerHeld = false
        this._pointerDirty = true
        this._holdCamera(false)
        this._showBox()
        if (!s || !this._active) return
        if (s.box) return this._boxSelect(s.start, s.box)
        // a long press is not a click, as in the core picker
        if (performance.now() - s.time >= ObjectPicker.PointerClickMaxTime) return this._take('long')
        this._click(s)
    }

    private _onPointerCancel = () => {
        this._take('cancel')
        this._pointerHeld = false
    }

    private _onDblClick = (e: MouseEvent) => {
        // a double click on the gizmo, a handle, or after a vetoed click or a drag: the gesture is not this plugin's
        if (!this._active || e.target !== this._viewer!.canvas || this._taken) return
        const p = this._local(e)
        const hit = this.raycastLeaf(p.x, p.y)
        if (!hit || hit.handle) return
        // one step finer: one part of a multiple selection (the parts of a material), else one level inside the selected
        // group. Nothing deeper on a selected curve (a generated line): the double click goes on, so the path tool edits it
        const sel = this.selected
        const part = partTarget(this._modelRoot, hit.leaf)
        const tgt = sel.length > 1 && part && sel.includes(part) ? part : this.resolveTarget(hit.leaf, false, true)
        if (!tgt) return
        if (sel.length === 1 && sel[0] === tgt && (tgt.geometry?.userData as any)?.generationParams?.curve) return
        this.select([tgt])
        e.stopPropagation()
    }

    private _cancelClickBehind() {
        clearTimeout(this._clickBehind)
        this._clickBehind = undefined
    }

    private _click(s: DragState) {
        const sel = this.selected
        if (!s.leaf) {
            // a click on empty space selects nothing, as in the PickingPlugin; with Shift or Ctrl/Cmd (a missed click
            // while adding to the selection) the selection stays
            if (!s.shift && !s.deep) this.select([])
            this._lastClick = null
            return
        }
        const unit = s.deep ? this.modClickSelects : this.clickSelects
        const targets = this.targetsOf(s.leaf, unit)
        if (!targets.length) return
        // with Multi-Select off in the PickingPlugin, Shift+click is a click and one object is selected, as in the core picker
        const shift = s.shift && this._multi
        const pick = this._multi ? targets : targets.slice(0, 1)
        // a click again on the same spot (not a double click) goes behind: the next object under the pointer, like Blender
        const now = performance.now()
        const last = this._lastClick
        if (this.clickBehind && !shift && last && last.unit === unit && last.p.distanceTo(s.start) < SelectionUxPlugin.ClickDistance &&
            now - last.t > SelectionUxPlugin.ClickAgainDelay && sameSet(sel, last.targets)) {
            const under = this.targetsAt(s.start.x, s.start.y, unit).map(l => this._multi ? l : l.slice(0, 1))
            if (under.length > 1) {
                const behind = under[(under.findIndex(l => sameSet(l, last.targets)) + 1) % under.length]
                this._lastClick = {p: s.start.clone(), t: now, targets: last.targets, unit}
                // it can be the first click of a double click (which goes one step finer): wait until that is ruled out
                this._cancelClickBehind()
                const from = last.targets
                this._clickBehind = setTimeout(() => {
                    this._clickBehind = undefined
                    // the selection changed meanwhile (Esc, Tab, another panel) or the plugin is off: that wins
                    if (!this._active || !sameSet(this.selected, from)) return
                    if (this._lastClick) this._lastClick.targets = behind
                    this.select(behind)
                }, SelectionUxPlugin.ClickAgainDelay)
                return
            }
        }
        this._lastClick = {p: s.start.clone(), t: now, targets: pick, unit}
        if (shift) this.select(toggleAll(sel, targets))
        // a click on the selection keeps it, but with a handle of it selected, the click selects the object itself (the
        // gizmo moves from the handle to the object)
        else if (!(sameSet(sel, pick) && !this._selectedHandle)) this.select(pick)
    }

    // endregion

    // region hover

    private _onPreFrame = () => {
        if (!this._active) {
            this._setHover([])
            return
        }
        if (!this._pointerDirty || this._state || performance.now() < this._nextHoverAt) return
        this._pointerDirty = false
        const t = performance.now()
        this._setHover(this._hoverTargets())
        // a heavy scene: hover less often, so the raycast does not take every frame
        const dt = performance.now() - t
        this._nextHoverAt = dt > 4 ? performance.now() + dt * 3 : 0
    }

    private _onPreRender = () => {
        // the view changed under a still pointer (a zoom, a camera view transition, the damping after a release, a moved
        // object): the viewer resets the frame count on a change, not on the progressive frames of the same view
        if (this._viewer!.renderManager.frameCount !== 0) return
        if (this._pointerInside && !this._pointerHeld) this._pointerDirty = true
        this._overlayDirty = true
    }

    /** What a click at the pointer would select (Ctrl/Cmd held: a Ctrl/Cmd+click); inside a selected group, the part that a double click selects */
    private _hoverTargets(): IObject3D[] {
        if (!this._pointerInside || !this._picking?.picker) return []
        // over a panel or a button on top of the canvas
        const {x, y} = this._client
        if (document.elementFromPoint(x, y) !== this._viewer!.canvas) return []
        const size = this._size()
        const sel = this.selected
        const hit = this._raycastLeaf(x - size.left, y - size.top, size, sel)
        if (!hit) return []
        const unit = this._deepKey ? this.modClickSelects : this.clickSelects
        if (unit !== 'group') return this.targetsOf(hit.leaf, unit)
        const tgt = resolveTarget(this._modelRoot, sel, hit.leaf, false, false)
        const t = tgt && sel.includes(tgt) ? resolveTarget(this._modelRoot, sel, hit.leaf, false, true) : tgt
        return t ? [t] : []
    }

    private _setHover(h: IObject3D[]) {
        if (h.length === this._hover.length && h.every((o, i) => o === this._hover[i])) return
        this._hover = h
        this._overlayDirty = true
        this._emit('hover')
    }

    // endregion

    // region overlay

    /**
     * The name shown for an object. For a chain of wrappers that selects as one (glTF "Scene" > "root" > "Watch"): the
     * innermost name that is not a generic one (Scene, root, RootNode, glTF, group). Else its name, or its type.
     */
    displayName(o: IObject3D): string {
        // the levels end at `o`: the chain goes on below it
        const level = this.levels(o).find(l => l.includes(o)) ?? [o]
        const chain = [...level, ...wrappedChain(o).slice(1)]
        const named = chain.reverse().find(n => n.name && !/^(scene|root|rootnode|gltf|group)$/i.test(n.name))
        return named?.name || o.name || o.type
    }

    /**
     * The box around objects, as the overlay draws it
     * @param space - default: {@link boxSpace}
     */
    boxInfo(objs: IObject3D[], space = this.boxSpace): BoxInfo {
        return boxInfo(objs, space, this._pointSize)
    }

    /** The point on the canvas, in pixels from its top left corner, where the main camera shows a world point */
    toScreen(v: Vector3): ScreenPoint {
        const {w, h} = this._size()
        return toScreen(v, this._viewer!.scene.mainCamera, w, h)
    }

    /** A light, a camera or an empty object is a cube of about 5% of its distance to the camera, so it keeps a size on screen */
    private _pointSize = (o: IObject3D) => Math.max(1e-3, this._eye().distanceTo(o.getWorldPosition(new Vector3())) * 0.05)

    private _eye() {
        return this._viewer!.scene.mainCamera.getWorldPosition(new Vector3())
    }

    /** The faces of a box that face the main camera; an orthographic camera by its view direction (see {@link frontFaces}) */
    private _frontFaces(info: BoxInfo) {
        const cam = this._viewer!.scene.mainCamera
        return frontFaces(info, this._eye(), (cam as any).isOrthographicCamera ? cam.getWorldDirection(new Vector3()) : undefined)
    }

    /**
     * While the overlay draws, the box widget of the PickingPlugin is hidden (`setWidgetHidden`: another plugin that hides
     * it, as the SelectionOutlinePlugin, is not undone), and its hover is off: the overlay shows what a click selects,
     * not the object under the pointer. After, the hover is as before.
     */
    private _takeOverPickingBox(on: boolean) {
        const p = this._picking
        if (!p || on === (this._pickingHoverSaved !== undefined)) return
        if (on) {
            this._pickingHoverSaved = p.hoverEnabled
            // the object hovered now: cleared, the PickingPlugin keeps it when its hover turns off
            p.picker?.setHoverObject(null)
            p.hoverEnabled = false
        } else {
            // as before, unless the app turned the hover on meanwhile
            if (!p.hoverEnabled) p.hoverEnabled = this._pickingHoverSaved!
            this._pickingHoverSaved = undefined
        }
        // `?.`: a threepipe without setWidgetHidden keeps the box
        p.setWidgetHidden?.(this, on)
    }

    /** The canvas can move on the page without a render: place the overlay again on the next frame, when it is shown */
    private _onMoved = () => {
        if (this._overlayShown) this._overlayDirty = true
    }

    /**
     * An element without the overlay is fullscreen (the canvas itself, as `FullScreenPlugin.enter()` does): the page
     * shows only that element, so the overlay cannot show and the box of the PickingPlugin draws the selection instead
     */
    private _fullscreenHides(root: HTMLElement) {
        const fs = document.fullscreenElement || (document as any).webkitFullscreenElement as Element | null | undefined
        return !!fs && !fs.contains(root)
    }

    private _onPostFrame = () => {
        const root = this._root
        if (!root) return
        const on = this.overlay && this._active && !this._fullscreenHides(root)
        this._takeOverPickingBox(on)
        if (on !== this._overlayShown) {
            this._overlayShown = on
            root.style.display = on ? '' : 'none'
            this._overlayDirty = true
        }
        // a frame with no change (a progressive frame, or no render) leaves the overlay as it is: no layout read, no DOM write
        if (!on || !this._overlayDirty) return
        this._overlayDirty = false
        // over the canvas, in its CSS px (they do not change with a transform). The layout box of the canvas places the
        // overlay in most pages (a scrolled parent, a static body, a transform), as they are siblings. A container
        // between the overlay and its containing block can still move the canvas (a scrolled container, a table cell):
        // the difference of their boxes on the screen, in the scale of the overlay, corrects that.
        const canvas = this._viewer!.canvas
        const w = canvas.offsetWidth, h = canvas.offsetHeight
        root.style.left = px(canvas.offsetLeft)
        root.style.top = px(canvas.offsetTop)
        root.style.width = px(w)
        root.style.height = px(h)
        const c = canvas.getBoundingClientRect(), r = root.getBoundingClientRect()
        const dx = (c.left - r.left) / (r.width / w || 1), dy = (c.top - r.top) / (r.height / h || 1)
        if (Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05) {
            root.style.left = px(canvas.offsetLeft + dx)
            root.style.top = px(canvas.offsetTop + dy)
        }
        this._draw(w, h)
    }

    /**
     * Draw the overlay on the next frame. It draws by itself when the view renders after a change, the selection or the
     * hover changes, or a setting of the overlay changes; call this after a change that it does not see, like the name of
     * a selected object.
     */
    redrawOverlay() {
        this._overlayDirty = true
    }

    /**
     * The canvas points of box corners, for a canvas of `w`×`h` pixels (measured once per draw, see {@link toScreen})
     */
    private _project(corners: Vector3[], w: number, h: number) {
        const cam = this._viewer!.scene.mainCamera
        return corners.map(c => toScreen(c, cam, w, h))
    }

    private _draw(w: number, h: number) {
        const L = this._lines!, T = this._labels!
        L.begin()
        T.begin()
        this._crumbs = []
        const sel = this.selected
        // what a click would select, each in a thin box (the parts of a material)
        if (this.showHover) this._hover.forEach((o, i) => !sel.includes(o) && this._drawBox('hover' + i, [o], 1, 1, w, h))
        // each object of a multiple selection in a thin box
        if (sel.length > 1) sel.forEach((o, i) => this._drawBox('part' + i, [o], 1, 0.55, w, h))
        if (sel.length) this._drawSelection(sel, w, h)
        L.end()
        T.end()
    }

    /** A thin box: the screen rectangle (`rect` style), else the edges of the 3D box that face the camera */
    private _drawBox(key: string, objs: IObject3D[], width: number, opacity: number, w: number, h: number) {
        const info = this.boxInfo(objs)
        if (!isFiniteBox(info)) return
        const stroke = {fill: 'none', stroke: this.accent, strokeWidth: width, opacity}
        if (this.boxStyle !== 'rect') {
            const sc = this._project(info.corners, w, h)
            this._lines!.get(key, 'path', {...stroke, strokeLinejoin: 'round', d: boxEdgesPath(sc, this._frontFaces(info), 'visible')})
            return
        }
        const r = boxScreenRect(info.corners, this._viewer!.scene.mainCamera, w, h)
        if (r) this._lines!.get(key, 'rect', {...stroke, ...rectAttrs(r)})
    }

    private _drawSelection(sel: IObject3D[], w: number, h: number) {
        const L = this._lines!
        const info = this.boxInfo(sel)
        // a NaN or an infinite value in a transform: nothing to draw, and no NaN in the page
        if (!isFiniteBox(info)) return
        const sc = this._project(info.corners, w, h)
        // clipped at the near plane: a selection that reaches behind the camera covers the screen, not its front corners
        const rect = boxScreenRect(info.corners, this._viewer!.scene.mainCamera, w, h)
        if (!rect) return
        const stroke = {fill: 'none', stroke: this.accent}
        if (this.boxStyle === 'rect') L.get('sel', 'rect', {...stroke, strokeWidth: 1.5, ...rectAttrs(rect)})
        else if (this.boxStyle === 'brackets') L.get('sel', 'path', {...stroke, strokeWidth: 2, strokeLinecap: 'round', d: bracketsPath(sc)})
        else {
            const front = this._frontFaces(info)
            L.get('sel', 'path', {...stroke, strokeWidth: 1.5, strokeLinejoin: 'round', d: boxEdgesPath(sc, front, 'visible')})
            if (this.xray) L.get('sel-hidden', 'path', {...stroke, strokeWidth: 1, strokeDasharray: '3 3', opacity: 0.6, d: boxEdgesPath(sc, front, 'hidden')})
        }
        this._drawLabels(sel, info, rect)
    }

    /** The name with its parent levels above the box, and the size below it */
    private _drawLabels(sel: IObject3D[], info: BoxInfo, rect: ScreenRect) {
        const T = this._labels!
        const label = 'position:absolute;left:0;top:0;white-space:nowrap;'
        if (this.showName) {
            const tag = T.get('name', 'div', {style: `${label}font-weight:500;color:${this.accent};transform:translate(${px(rect.minX)}, ${px(rect.minY - 4)}) translateY(-100%);`})
            if (sel.length === 1) {
                const levels = this.levels(sel[0])
                this._crumbs = levels.slice(0, Math.max(0, levels.findIndex(l => l.includes(sel[0])))).map(levelTarget)
            }
            const names = sel.length > 1 ? [`${sel.length} selected`] : [...this._crumbs, sel[0]].map(o => this.displayName(o))
            const key = names.join('\n')
            // the elements change only with the names, so a parent name under the pointer stays the same element
            if (tag.getAttribute('data-names') !== key) {
                tag.setAttribute('data-names', key)
                const parts: HTMLElement[] = []
                names.forEach((n, k) => {
                    if (k) parts.push(span('/', 'opacity:.4;margin:0 4px;'))
                    const parent = k < this._crumbs.length
                    const s = span(n, parent ? 'opacity:.65;cursor:pointer;pointer-events:auto;' : '')
                    if (parent) s.setAttribute('data-sux-crumb', String(k))
                    parts.push(s)
                })
                tag.replaceChildren(...parts)
            }
        }
        if (this.showSize) {
            const s = info.size
            const text = `${fmt(s.x)} × ${fmt(s.y)} × ${fmt(s.z)}${this.unit ? ' ' + this.unit : ''}`
            const pill = T.get('size', 'div', {style: `${label}color:#fff;background:${this.accent};border-radius:3px;padding:0 5px;font-variant-numeric:tabular-nums;` +
                    `transform:translate(${px((rect.minX + rect.maxX) / 2)}, ${px(rect.maxY + 8)}) translateX(-50%);`})
            if (pill.textContent !== text) pill.textContent = text
        }
    }

    // endregion

    // region keyboard

    /** Ctrl/Cmd is down: the hover shows the deepest object. A change updates the hover, other keys do not raycast. */
    private _setDeepKey(deep: boolean) {
        if (deep === this._deepKey) return
        this._deepKey = deep
        this._pointerDirty = true
    }

    private _onBlur = () => {
        this._setDeepKey(false)
        // a release outside the window never comes: no box, and the camera moves again
        if (this._state) this._take('cancel')
    }

    private _onKeyUp = (e: KeyboardEvent) => {
        this._setDeepKey(e.ctrlKey || e.metaKey)
    }

    /** The level of the selection has another object (the sibling of one object alone at its level is itself) */
    private _hasSibling(dir: 1 | -1) {
        const sel = this.selected
        const next = sel.length ? siblingTarget(this._modelRoot, sel, dir) : null
        return !!next && next !== sel[0]
    }

    /** Ctrl/Cmd for the hover; the keys that select are {@link actions} */
    private _onKeyDown = (e: KeyboardEvent) => {
        this._setDeepKey(e.ctrlKey || e.metaKey)
    }

    /**
     * An action of the selection: enabled while the plugin selects and `can()` (it has something to do), so its key is
     * left to the next action or the page otherwise
     */
    private _action(id: string, label: string, shortcut: string | string[], can: () => boolean, run: () => void): ViewerAction {
        return {
            id: 'selectionUx.' + id, label, group: 'Selection', shortcut, priority: 0.5,
            enabled: () => this._active && can(),
            run,
        }
    }

    // endregion
}

function px(v: number) {
    return v.toFixed(1) + 'px'
}

function rectAttrs(r: ScreenRect) {
    return {x: r.minX.toFixed(1), y: r.minY.toFixed(1), width: (r.maxX - r.minX).toFixed(1), height: (r.maxY - r.minY).toFixed(1)}
}

/** A length with 3 significant digits at most: 123, 12.3, 1.23 */
function fmt(v: number) {
    const a = Math.abs(v)
    return a >= 100 ? v.toFixed(0) : a >= 10 ? v.toFixed(1) : v.toFixed(2)
}

function span(text: string, style: string) {
    const s = document.createElement('span')
    s.textContent = text
    if (style) s.setAttribute('style', style)
    return s
}
