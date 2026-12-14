import {EventListener2, Matrix4, Object3D} from 'three'
import {Class, JSUndoManager, onChange, safeSetProperty, serialize} from 'ts-browser-helpers'
import {AViewerPluginEventMap, AViewerPluginSync, ThreeViewer} from '../../viewer'
import {bindToValue, ObjectPicker} from '../../three'
import {
    deleteObjects,
    duplicateObjects,
    IGeometry,
    IMaterial,
    IObject3D,
    IScene,
    ISceneEventMap,
    ITexture,
    IWidget,
    LineMaterial2,
    PhysicalMaterial,
    UnlitLineMaterial,
    UnlitMaterial,
} from '../../core'
import {UiObjectConfig} from 'uiconfig.js'
import {FrameFadePlugin} from '../pipeline/FrameFadePlugin'
import {type UndoManagerPlugin} from './UndoManagerPlugin'
import {ObjectPickerEventMap, SelectionObject} from '../../three/utils/ObjectPicker'
import {CameraViewPlugin} from '../animation/CameraViewPlugin'
import {DropzonePlugin, DropzonePluginEventMap} from './DropzonePlugin'
import {AssetImporter} from '../../assetmanager'
import {BoxSelectionWidget, SelectionWidget} from '../../three/widgets'
import {DuplicateTracker, type DuplicateMode} from './DuplicateTracker'
import type {ViewerAction} from '../../viewer/ViewerActions'
import {ObjectClipboard} from './ObjectClipboard'
import {ACTION_ICONS} from '../../ui/action-icons'

export interface PickingPluginEventMap extends AViewerPluginEventMap, ObjectPickerEventMap{
}

/**
 * The widget that `selected` belongs to (itself or a parent with `assetType` `'widget'`), or the first object on the way
 * up with `userData.allowPicking`; `selected` itself when there is neither.
 */
function getRootIfWidget(selected: IObject3D) {
    for (let o: IObject3D | null = selected; o; o = o.parent as IObject3D | null) {
        if (o.assetType === 'widget') return o
        if (o.userData.allowPicking) return o // this is diff from userSelectable, its for widgets
    }
    return selected
}

/**
 * The object a click on `hit` selects: the nearest of `hit` and its parents with `userData.selectWhole` (an object that
 * is selected as a whole, like a generated model or an imported group a plugin marks), else `hit`.
 */
export function selectWholeTarget(hit: IObject3D): IObject3D {
    for (let o: IObject3D | null = hit; o; o = o.parent as IObject3D | null)
        if (o.userData?.selectWhole) return o
    return hit
}

/** The parent of a selected object; none for a material, a geometry or a texture */
const parentOf = (o: SelectionObject | undefined) => (o as IObject3D | undefined)?.isObject3D ? (o as IObject3D).parent : undefined

/**
 * Whether the {@link PickingPlugin} can select `obj` (the selection condition of its {@link ObjectPicker}): an object
 * with a material (or with `userData.userSelectable` set to true, or a widget), in a model or a light, and neither it
 * nor a parent is hidden (from its widget, if it belongs to one), has `userData.userSelectable === false` or has
 * `userData.bboxVisible === false` (from its widget). A widget itself is checked as its parts are; the DOM icons of
 * `Object3DWidgetsPlugin` are checked on their widget.
 */
export function isPickable(obj: IObject3D): boolean {
    const hasMat = obj.material
    if (!hasMat && !obj.userData.userSelectable && obj.assetType !== 'widget') return false
    const root = getRootIfWidget(obj)
    // the parts between obj and its widget: one with userSelectable false (like a helper inside a widget) is not picked
    for (let p: IObject3D | null = obj; p && p !== root; p = p.parent as IObject3D | null)
        if (p.userData.userSelectable === false) return false
    let o: IObject3D | null = root
    let ret = false
    while (o) {
        if (!o.visible) return false
        if (o.assetType === 'model' || o.assetType === 'light') ret = true
        // else if (o.assetType === 'widget' && o !== obj) return false // only select widget if itself is selected (not its children)
        if (o.userData.userSelectable === false) return false
        if (o.userData.bboxVisible === false) return false
        // todo colorwrite?
        o = o.parent as IObject3D | null
    }
    return ret
}

export class PickingPlugin extends AViewerPluginSync<PickingPluginEventMap> {
    @serialize()
    @onChange(PickingPlugin.prototype.setDirty)
        enabled = true

    get picker(): ObjectPicker|undefined {
        return this._picker
    }
    static readonly PluginType = 'Picking'
    static readonly OldPluginType = 'PickingPlugin' // todo: swap
    private _picker?: ObjectPicker
    private _widget?: SelectionWidget
    private _extraWidgets: SelectionWidget[] = []
    private _selectionWidgetClass?: Class<SelectionWidget>
    private _hoverWidget?: SelectionWidget
    private _pickUi: boolean
    private _clipboard = new ObjectClipboard()
    private _undoManager?: JSUndoManager
    private _duplicateTracker = new DuplicateTracker()

    /**
     * Duplicate offset mode:
     * - `simple`: position/rotation/scale applied independently (Figma-style, straight lines)
     * - `compound`: full matrix delta (circular arrays, spirals)
     */
    duplicateMode: DuplicateMode = 'simple'

    dependencies = [CameraViewPlugin]

    get hoverEnabled() {
        return this._picker?.hoverEnabled ?? false
    }
    set hoverEnabled(v: boolean) {
        if (!this._picker) return
        this._picker.hoverEnabled = v
        this.uiConfig && this.uiConfig.uiRefresh?.()
    }

    @bindToValue({obj: '_picker', key: 'selectionMode'})
        selectionMode: 'object' | 'material' | 'geometry' | 'texture' = 'object'

    @serialize()
        autoFocus

    // @serialize()  // todo
    autoFocusHover = false

    // @serialize()  // todo
    autoApplyMaterialOnDrop = true

    /** The owners that hide the box widget now ({@link setWidgetHidden}); before {@link widgetEnabled}, whose change reads it */
    private _widgetHiders = new Set<object>()

    /**
     * The box widget of the selection and of the hover. A plugin that shows the selection its own way (an outline, an
     * overlay) hides the box with {@link setWidgetHidden}, and leaves this setting to the app and the person.
     *
     * Note: this is for runtime use only, not serialized
     */
    @onChange(PickingPlugin.prototype._widgetEnabledChange)
        widgetEnabled = true

    /**
     * Hide the box widget of the selection and the hover for an owner, as long as it shows the selection its own way: an
     * outline (`OutlinePlugin`, `SelectionOutlinePlugin`), an overlay (`SelectionUxPlugin`). The box shows again when no
     * owner hides it, as {@link widgetEnabled} says. Each owner sets only its own wish, so two of them never undo each
     * other, and {@link widgetEnabled} stays the setting of the app.
     * @param owner - the object that hides the box (the plugin)
     * @param hidden - true to hide it, false to stop hiding it
     */
    setWidgetHidden(owner: object, hidden: boolean) {
        const had = this._widgetHiders.has(owner)
        if (had === hidden) return
        if (hidden) this._widgetHiders.add(owner)
        else this._widgetHiders.delete(owner)
        // shown or hidden only when the first owner hides it or the last one stops
        if (this._widgetHiders.size === (hidden ? 1 : 0)) this._widgetEnabledChange()
    }

    /** True when an owner hides the box widget ({@link setWidgetHidden}) */
    get widgetHidden() {
        return this._widgetHiders.size > 0
    }

    /** The box widget shows: {@link widgetEnabled}, and no owner hides it */
    private get _widgetShown() {
        return this.widgetEnabled && !this._widgetHiders.size
    }

    @bindToValue({obj: '_picker', key: 'multiSelectEnabled'})
        multiSelectEnabled = true

    /**
     * The UI of the plugin shows the settings of the selection: its uiConfig, its geometry and materials, and the Focus
     * button. Off: it shows only the picking settings, for an app that shows the selection in another place, like the
     * `InspectorPlugin` of `@threepipe/plugin-tweakpane-editor` (a uiConfig renders in one UI at a time).
     *
     * Note: this is for runtime use only, not serialized
     */
    @onChange(PickingPlugin.prototype._selectionUiChanged)
        selectionUi = true

    protected _selectionUiChanged() {
        this.refreshUiChildren(this.getSelectedObject())
    }

    protected _widgetEnabledChange() {
        // the hover widget too: its updates stop while the widgets are off, so it would stay on the last hovered object
        const hovered = this._picker?.hoverObject as IObject3D | undefined
        if (this._widgetShown && hovered?.isObject3D) this._hoverWidget?.attach(hovered)
        else this._hoverWidget?.detach()
        if (!this._widget) return
        if (this._widgetShown && (this._picker?.selectedObject as IObject3D)?.isObject3D)
            this._widget.attach(this._picker!.selectedObject as IObject3D)
        else
            this._widget.detach()
        this._updateExtraWidgets()
        this.uiConfig?.uiRefresh?.(true)
    }

    private _updateExtraWidgets() {
        if (!this._viewer || !this._selectionWidgetClass) return
        const allSelected = this._picker?.selectedObjects as IObject3D[] || []
        // Extra objects = all selected except the primary (index 0, handled by _widget)
        const extras = allSelected.filter((o, i) => i > 0 && o?.isObject3D)

        // Detach unused extra widgets
        for (let i = extras.length; i < this._extraWidgets.length; i++) {
            this._extraWidgets[i].detach()
        }

        // Create new widgets if needed, attach to objects
        for (let i = 0; i < extras.length; i++) {
            if (!this._extraWidgets[i]) {
                const w = new this._selectionWidgetClass()
                if (w.lineMaterial) {
                    w.lineMaterial.color!.set('#ff8844')
                    w.lineMaterial.opacity = 0.7
                }
                this._extraWidgets.push(w)
                this._viewer.scene.addObject(w, {addToRoot: true})
            }
            if (this._widgetShown) this._extraWidgets[i].attach(extras[i])
            else this._extraWidgets[i].detach()
        }
    }

    setDirty() {
        if (!this._viewer) return
        // Clearing the selection because the plugin was disabled is not something the user did, so it
        // is not an undo step (it used to be, which put a stray "deselect" on the stack every time edit
        // mode suspended picking).
        if (this.isDisabled() && this.getSelectedObject()) this.setSelectedObject(undefined, false, false)
        this._viewer.setDirty()
    }
    constructor(selection: Class<SelectionWidget>|undefined = BoxSelectionWidget, pickUi = true, autoFocus = false) {
        super()
        this._selectionWidgetClass = selection
        if (selection) {
            this._widget = new selection()
            this._hoverWidget = new selection()
            if (this._hoverWidget.lineMaterial) {
                this._hoverWidget.lineMaterial.linewidth! /= 2
                this._hoverWidget.lineMaterial.color!.set('#aa2222')
            }
        }
        this._pickUi = pickUi
        this.autoFocus = autoFocus
        this.dispatchEvent = this.dispatchEvent.bind(this)

    }

    getSelectedObject<T extends SelectionObject = SelectionObject>(): T|undefined {
        return this._picker?.selectedObject as T || undefined
    }

    getSelectedObjects<T extends SelectionObject = SelectionObject>(): T[] {
        return (this._picker?.selectedObjects || []) as T[]
    }

    toggleSelectedObject(object: SelectionObject) {
        if (!this._picker || this.isDisabled() || !object || !this.multiSelectEnabled) return
        const current = [...this._picker.selectedObjects] as any[]
        const idx = current.indexOf(object)
        if (idx >= 0) {
            current.splice(idx, 1)
        } else {
            current.unshift(object) // last clicked = primary (index 0)
        }
        this._picker.setSelected(current.length ? current.length === 1 ? current[0] : current : null, true)
    }

    selectAll() {
        if (!this._picker || !this._viewer || this.isDisabled() || !this.multiSelectEnabled) return
        const objects: IObject3D[] = []
        this._viewer.scene.modelRoot.traverse((o: any) => {
            if (o.isObject3D && o.visible && o.assetType === 'model' && o.userData.userSelectable !== false && o.material) {
                objects.push(o)
            }
        })
        if (objects.length) {
            this._picker.setSelected(objects.length === 1 ? objects[0] : objects as any, true)
        }
    }

    clearSelection() {
        if (!this._picker) return
        this._picker.setSelected(null, true)
    }

    /**
     * The keys of {@link actions}. Off: the actions have no keys (a UI still lists and runs them).
     * @deprecated set the keys in `viewer.actions`: `setShortcut(id, null)` for one action, or `enabled = false` for all
     * the keys (an app with its own keymap)
     */
    @onChange(PickingPlugin.prototype._keysChanged)
        keyboardShortcuts = true

    /**
     * An action of the selection; with no selection, a key of an action that needs one is left to other handlers
     * @param enabled - also needed to run, with a selection (Select the parent: the selected object has a parent)
     */
    private _action(id: string, label: string, keys: string | string[], run: () => void, needsSelection = true, icon?: string, enabled?: () => boolean): ViewerAction {
        const keysOn = () => this.keyboardShortcuts
        return {
            id: 'picking.' + id, label, group: 'Selection', icon,
            get shortcut() {
                return keysOn() ? keys : undefined
            },
            enabled: () => !this.isDisabled() && (!needsSelection || !!this.getSelectedObject()) && (!enabled || enabled()),
            run,
        }
    }

    /**
     * Hide or show ({@link toggleVisibilitySelected}). The label and the icon follow the first selected object, as the
     * toggle does: `'Show'` and the crossed eye while it is hidden, `'Hide'` and the eye while it is visible.
     */
    private _visibilityAction(): ViewerAction {
        const action = this._action('toggleVisibility', 'Hide or show', 'KeyH', () => this.toggleVisibilitySelected(), true, ACTION_ICONS.toggleVisibility)
        const first = () => this.getSelectedObjects<IObject3D>().find(o => o?.isObject3D)
        return Object.defineProperties(action, {
            label: {get: () => {
                const o = first()
                return !o ? 'Hide or show' : o.visible ? 'Hide' : 'Show'
            }, enumerable: true},
            icon: {get: () => first()?.visible === false ? ACTION_ICONS.toggleVisibilityHidden : ACTION_ICONS.toggleVisibility, enumerable: true},
        })
    }

    /**
     * The actions of the selection, registered in `viewer.actions` while the plugin is added (a UI lists them, the app
     * changes their keys there). The edit keys (Mod+A, Mod+D, Mod+C, Mod+X, Mod+V) are letters, as in other apps: they
     * follow the printed key on any layout. The other keys are places on the keyboard (`KeyboardEvent.code`). Mod is Cmd
     * on a Mac and Ctrl on other platforms.
     */
    readonly actions: ViewerAction[] = [
        this._action('selectAll', 'Select all', 'Mod+A', () => this.selectAll(), false),
        this._action('duplicate', 'Duplicate', 'Mod+D', () => this.duplicateSelected(), true, ACTION_ICONS.duplicate),
        this._action('duplicateOther', 'Duplicate (the other mode)', 'Mod+Shift+D', () => this.duplicateSelected(this.duplicateMode === 'simple' ? 'compound' : 'simple')),
        this._action('copy', 'Copy', 'Mod+C', () => this.copySelected()),
        this._action('cut', 'Cut', 'Mod+X', () => this.cutSelected()),
        this._action('paste', 'Paste', 'Mod+V', () => this.pasteFromClipboard(), false),
        this._action('clearSelection', 'Clear the selection', 'Escape', () => this.clearSelection()),
        this._action('delete', 'Delete', ['Delete', 'Backspace'], () => this.deleteSelected(), true, ACTION_ICONS.delete),
        this._visibilityAction(),
        this._action('unhideAll', 'Show all', 'Shift+KeyH', () => this.unhideAll(), false),
        // nothing selected: everything
        this._action('focus', 'Focus', 'KeyF', () => this.getSelectedObject() ? this.focusSelected() : this._viewer?.fitToView(), false, ACTION_ICONS.focus),
        this._action('selectParent', 'Select the parent', [], () => this.selectParent(), true, ACTION_ICONS.selectParent, () => !!parentOf(this.getSelectedObject())),
        this._action('resetPosition', 'Reset the position', 'Alt+KeyG', () => this.resetTransform('position')),
        this._action('resetRotation', 'Reset the rotation', 'Alt+KeyR', () => this.resetTransform('rotation')),
        this._action('resetScale', 'Reset the scale', 'Alt+KeyS', () => this.resetTransform('scale')),
    ]

    private _unregisterActions?: () => void

    /** {@link keyboardShortcuts} changed: registered again, so `viewer.actions` sends `actionsChange` (a list of the keys updates) */
    private _keysChanged() {
        if (!this._unregisterActions || !this._viewer) return
        this._unregisterActions()
        this._unregisterActions = this._viewer.actions.register(this.actions)
    }

    /** Helper to setSelected from an array without recording undo */
    private _setSelectedFromArray(objects: IObject3D[] | null): void {
        if (!objects || !objects.length) this._picker?.setSelected(null, false)
        else if (objects.length === 1) this._picker?.setSelected(objects[0], false)
        else this._picker?.setSelected(objects as any, false)
    }

    // region Clipboard & Object Operations

    /**
     * Delete selected objects. Always shows a confirmation dialog.
     */
    async deleteSelected(): Promise<void> {
        const selected = this.getSelectedObjects<IObject3D>().filter(o => o?.isObject3D)
        if (!selected.length) return

        const result = await deleteObjects(selected)
        if (!result) return

        // Clear selection before recording undo (so undo restores selection properly)
        const prevSelection = [...selected]
        this._setSelectedFromArray(null)

        this._undoManager?.record({
            undo: () => {
                result.undo()
                this._setSelectedFromArray(prevSelection)
            },
            redo: () => {
                this._setSelectedFromArray(null)
                result.redo()
            },
        })
    }

    /**
     * Duplicate selected objects with smart offset support.
     * @param mode - override the duplicateMode setting for this operation
     */
    duplicateSelected(mode?: DuplicateMode): void {
        const effectiveMode = mode ?? this.duplicateMode
        const selected = this.getSelectedObjects<IObject3D>().filter(o => o?.isObject3D)
        if (!selected.length) return

        const {clones, undo, redo} = duplicateObjects(selected)
        if (!clones.length) return

        const savedState = this._duplicateTracker.saveState()
        const preOffsetMatrix = new Matrix4().compose(clones[0].position, clones[0].quaternion, clones[0].scale)
        this._duplicateTracker.applyOffset(clones, selected[0], effectiveMode)
        this._setSelectedFromArray(clones)
        this._duplicateTracker.onDuplicated(preOffsetMatrix)

        const prevSelection = [...selected]
        this._undoManager?.record({
            undo: () => {
                undo()
                this._setSelectedFromArray(prevSelection)
                this._duplicateTracker.restoreState(savedState)
            },
            redo: () => {
                redo()
                this._setSelectedFromArray(clones)
                this._duplicateTracker.onDuplicated(preOffsetMatrix)
            },
        })
    }

    /**
     * Copy selected objects to internal clipboard. No scene mutation.
     */
    copySelected(): void {
        const selected = this.getSelectedObjects<IObject3D>().filter(o => o?.isObject3D)
        if (!selected.length) return
        this._clipboard.copy(selected)
    }

    /**
     * Cut selected objects to internal clipboard. No scene mutation.
     */
    cutSelected(): void {
        const selected = this.getSelectedObjects<IObject3D>().filter(o => o?.isObject3D)
        if (!selected.length) return
        this._clipboard.cut(selected)
    }

    /**
     * Paste from internal clipboard.
     */
    pasteFromClipboard(): void {
        if (this._clipboard.isEmpty) return

        const destination = this._getPasteDestination()
        const result = this._clipboard.paste(destination)
        if (!result) return

        const prevSelection = this.getSelectedObjects<IObject3D>()
        this._setSelectedFromArray(result.objects)
        this._viewer?.setDirty()

        const {objects, undo, redo} = result
        this._undoManager?.record({
            undo: () => { undo(); this._setSelectedFromArray(prevSelection); this._viewer?.setDirty() },
            redo: () => { redo(); this._setSelectedFromArray(objects); this._viewer?.setDirty() },
        })
    }

    /**
     * Determine where pasted objects should go based on the current selection.
     * - Container selected (no material, no geometry, not light/camera) → paste into it
     * - Leaf object selected (mesh, light, camera) → paste as sibling (selected's parent)
     * - Nothing selected → null (use source parents)
     */
    private _getPasteDestination(): IObject3D | null {
        const selected = this.getSelectedObject() as IObject3D | undefined
        if (!selected?.isObject3D) return null
        if (this._isContainer(selected)) return selected
        return selected.parent as IObject3D | null
    }

    private _isContainer(obj: IObject3D): boolean {
        return !obj.material && !obj.geometry
            && !obj.isLight && !obj.isCamera
            && obj.assetType !== 'light' && obj.assetType !== 'camera' && obj.assetType !== 'widget'
    }

    // endregion

    // region Visibility

    /**
     * Toggle visibility of selected objects based on primary selected object's state.
     * If primary is visible → hide all selected. If primary is hidden → show all selected.
     */
    toggleVisibilitySelected(): void {
        const selected = this.getSelectedObjects<IObject3D>().filter(o => o?.isObject3D)
        if (!selected.length) return

        const primary = selected[0]
        const targetVisible = !primary.visible

        const prevStates = new Map<IObject3D, boolean>()
        for (const obj of selected) prevStates.set(obj, obj.visible)

        for (const obj of selected) {
            obj.visible = targetVisible
            obj.setDirty?.()
        }
        this._viewer?.setDirty()

        this._undoManager?.record({
            undo: () => {
                for (const [obj, was] of prevStates) {
                    obj.visible = was
                    obj.setDirty?.()
                }
                this._viewer?.setDirty()
            },
            redo: () => {
                for (const obj of selected) {
                    obj.visible = targetVisible
                    obj.setDirty?.()
                }
                this._viewer?.setDirty()
            },
        })
    }

    /**
     * Unhide all hidden objects in the model root.
     */
    unhideAll(): void {
        if (!this._viewer) return
        const hidden: IObject3D[] = []
        this._viewer.scene.modelRoot.traverse((o: any) => {
            if (o.isObject3D && !o.visible) hidden.push(o)
        })
        if (!hidden.length) return

        for (const obj of hidden) {
            obj.visible = true
            obj.setDirty?.()
        }
        this._viewer.setDirty()

        this._undoManager?.record({
            undo: () => {
                for (const obj of hidden) {
                    obj.visible = false
                    obj.setDirty?.()
                }
                this._viewer?.setDirty()
            },
            redo: () => {
                for (const obj of hidden) {
                    obj.visible = true
                    obj.setDirty?.()
                }
                this._viewer?.setDirty()
            },
        })
    }

    // endregion

    // region Focus & Transform Reset

    /**
     * Focus/zoom camera to fit the selected object(s).
     * When multiple objects are selected, fits the camera to encompass all of them.
     */
    focusSelected(): void {
        const selected = this.getSelectedObjects<IObject3D>().filter(o => o?.isObject3D)
        if (!selected.length) return
        this.focusObject(selected.length === 1 ? selected[0] : selected)
    }

    /**
     * Reset position, rotation, or scale of selected objects to identity.
     * All resets are in local space and undoable.
     */
    resetTransform(component: 'position' | 'rotation' | 'scale'): void {
        const selected = this.getSelectedObjects<IObject3D>().filter(o => o?.isObject3D)
        if (!selected.length) return

        const prevStates = selected.map(obj => ({
            obj,
            position: obj.position.clone(),
            quaternion: obj.quaternion.clone(),
            scale: obj.scale.clone(),
        }))

        const action = ()=>{
            for (const obj of selected) {
                if (component === 'position') obj.position.set(0, 0, 0)
                else if (component === 'rotation') obj.quaternion.identity()
                else obj.scale.set(1, 1, 1)
                obj.updateMatrixWorld(true)
                obj.setDirty?.({change: 'transform'})
            }
            this._viewer?.setDirty()
        }

        action()

        this._undoManager?.record({
            undo: () => {
                for (const s of prevStates) {
                    s.obj.position.copy(s.position)
                    s.obj.quaternion.copy(s.quaternion)
                    s.obj.scale.copy(s.scale)
                    s.obj.updateMatrixWorld(true)
                    s.obj.setDirty?.({change: 'transform'})
                }
                this._viewer?.setDirty()
            },
            redo: () => {
                action()
            },
        })
    }

    // endregion

    setSelectedObject(object: SelectionObject|undefined, focusCamera = false, trackUndo = true) { // todo: also listen to 'dispose' event on selected object (ObjectPicker only listens to '__unregister' for scene removal)
        const disabled = this.isDisabled()
        if (disabled && object) return
        if (!this._picker) return
        const t = this.autoFocus
        this.autoFocus = false
        this._picker.setSelected(object || null, trackUndo)
        this.autoFocus = t
        if (!disabled && object && this.selectionMode === 'object' && (t || focusCamera)) this.focusObject(object as IObject3D)
    }

    onAdded(viewer: ThreeViewer): void {
        super.onAdded(viewer)
        this.setDirty()
        this._picker = new ObjectPicker(viewer.scene.modelRoot, viewer.canvas, viewer.scene.mainCamera, isPickable)

        this._picker.extraObjects.push(...viewer.scene.children.filter(r=>r.userData.isWidgetRoot))
        this._viewer?.scene.addEventListener('addSceneObject', this._addSceneObject)
        this._viewer?.scene.addEventListener('sceneUpdate', this._sceneUpdate)

        if (this._widget) viewer.scene.addObject(this._widget, {addToRoot: true})
        if (this._hoverWidget) viewer.scene.addObject(this._hoverWidget, {addToRoot: true})

        this._picker.addEventListener('selectedObjectChanged', this._selectedObjectChanged)
        this._picker.addEventListener('hoverObjectChanged', this._hoverObjectChanged)
        this._picker.addEventListener('hitObject', this._onObjectHit)
        this._picker.addEventListener('selectionModeChanged', this._selectionModeChanged)
        this._picker.addEventListener('multiSelectChanged', this._multiSelectChanged)

        this._unregisterActions = viewer.actions.register(this.actions)

        viewer.scene.addEventListener('select', this._onObjectSelectEvent)
        viewer.scene.addEventListener('materialChanged', this._objCompChange)
        viewer.scene.addEventListener('geometryChanged', this._objCompChange)
        viewer.scene.addEventListener('texturesChanged', this._objCompChange)
        viewer.scene.addEventListener('mainCameraChange', this._mainCameraChange)

        viewer.forPlugin<DropzonePlugin>('DropzonePlugin', (dz)=>{
            dz.addEventListener('drop', this._onDrop)
        }, (dz)=>{
            dz.removeEventListener('drop', this._onDrop)
        })

        viewer.forPlugin<UndoManagerPlugin>('UndoManagerPlugin', (um)=>{
            if (!this._picker) return
            this._picker.undoManager = um.undoManager
            this._undoManager = um.undoManager
        }, ()=>{
            if (!this._picker) return
            this._picker.undoManager = undefined
            this._undoManager = undefined
        }, this)

    }

    onRemove(viewer: ThreeViewer) {
        this._unregisterActions?.()
        this._unregisterActions = undefined
        viewer.scene.removeEventListener('select', this._onObjectSelectEvent)
        viewer.scene.removeEventListener('materialChanged', this._objCompChange)
        viewer.scene.removeEventListener('geometryChanged', this._objCompChange)
        viewer.scene.removeEventListener('texturesChanged', this._objCompChange)
        viewer.scene.removeEventListener('mainCameraChange', this._mainCameraChange)
        viewer.scene.removeEventListener('addSceneObject', this._addSceneObject)
        viewer.scene.removeEventListener('sceneUpdate', this._sceneUpdate)

        this._widget?.removeFromParent()
        this._hoverWidget?.removeFromParent()
        for (const w of this._extraWidgets) w.removeFromParent()
        this._extraWidgets = []

        if (this._picker) {
            this._picker.removeEventListener('selectedObjectChanged', this._selectedObjectChanged)
            this._picker.removeEventListener('hoverObjectChanged', this._hoverObjectChanged)
            this._picker.removeEventListener('hitObject', this._onObjectHit)
            this._picker.removeEventListener('selectionModeChanged', this._selectionModeChanged)
            this._picker.removeEventListener('multiSelectChanged', this._multiSelectChanged)
            this._picker.dispose()
            this._picker.undoManager = undefined // because setting above
            this._picker = undefined
        }
        this._undoManager = undefined
        this._clipboard.clear()
        this._duplicateTracker.reset()
        super.onRemove(viewer)
    }

    dispose() {
        super.dispose()
        this._widget?.dispose?.()
        this._hoverWidget?.dispose?.()
        for (const w of this._extraWidgets) w.dispose?.()
        this._extraWidgets = []
    }

    private _mainCameraChange = ()=>{
        if (!this._picker || !this._viewer) return
        this._picker.camera = this._viewer.scene.mainCamera
    }

    private _addSceneObject: EventListener2<'addSceneObject', ISceneEventMap, IScene> = (e)=>{
        // to be able to pick widgets. see onObjectHit
        if (e.object?.userData?.isWidgetRoot && e.object.parent === this._viewer?.scene) {
            this._picker?.extraObjects.push(e.object)
        }
    }

    private _sceneUpdate = (e: any)=>{
        // Clean up extraObjects when widget roots are removed from scene
        if (e?.change === 'removedFromParent' && e.object?.userData?.isWidgetRoot && this._picker) {
            const idx = this._picker.extraObjects.indexOf(e.object)
            if (idx >= 0) this._picker.extraObjects.splice(idx, 1)
        }
    }

    private _objCompChange: EventListener2<'geometryChanged'|'materialChanged'|'texturesChanged', ISceneEventMap, IScene> = (e)=>{
        if (e.object && e.object === this.getSelectedObject()) {
            this.refreshUiChildren(e.object)
        }
    }

    private _onObjectSelectEvent: EventListener2<'select', ISceneEventMap, IScene> = (e)=>{
        if (e.source === PickingPlugin.PluginType) return
        if (e.object === undefined && e.value === undefined) console.error('PickingPlugin - Error handling object/material `select` event `e.object` or `e.value` must be set for picking, `value` can be null to unselect')
        else this.setSelectedObject(e.object || e.value, this.autoFocus || e.focusCamera, e.trackUndo ?? true)
    }

    private _selectedObjectChanged: EventListener2<'selectedObjectChanged', ObjectPickerEventMap, ObjectPicker> = (e: any) => {
        if (!this._viewer) return
        this._duplicateTracker.onSelectionChanged()
        this.dispatchEvent(e)

        const selected = this._picker?.selectedObject || undefined // or use e.object. doing this so that listeners can change the selected object in dispatch above

        const frameFade = this._viewer.getPlugin(FrameFadePlugin)
        if (frameFade) {
            if (selected) frameFade.disable(this)
            else frameFade.enable(this)
        }

        // for widgets etc, this can be removed when they are rendered in a separate pass
        if (selected) {
            this._viewer.scene.disableAutoNearFar('PickingPlugin')
        } else {
            this._viewer.scene.enableAutoNearFar('PickingPlugin')
        }

        this.refreshUiChildren(selected)

        const widget = this._widget
        if (widget && this._widgetShown) {
            if ((selected as IObject3D)?.isObject3D) widget.attach((selected as IObject3D))
            else widget.detach()
        }

        // Multi-selection: attach extra widgets to additional selected objects
        this._updateExtraWidgets()

        this._viewer.setDirty()

        if (this.autoFocus && this.selectionMode === 'object') {
            this.focusObject(selected as IObject3D | undefined)
        }

    }

    private _hoverObjectChanged = (e: any) => {
        if (!this._viewer) return
        this.dispatchEvent(e)
        const selected = this._picker?.hoverObject || undefined

        const widget = this._hoverWidget
        if (widget && this._widgetShown) {
            if ((selected as IObject3D)?.isObject3D) widget.attach((selected as IObject3D))
            else widget.detach()
        }

        this._viewer?.setDirty()

        if (this.autoFocusHover && this.selectionMode === 'object') {
            this.focusObject(selected as IObject3D | undefined)
        }

    }

    private _onObjectHit = (e: PickingPluginEventMap['hitObject']&{type: 'hitObject'})=>{
        if (!this._viewer) return
        if (this.isDisabled()) {
            e.intersects.selectedObject = null
            return
        }
        let selected = e.intersects.selectedObject
        // if a widget is picked, select the object its bound to instead
        if (selected) {
            const obj = selected
            selected = getRootIfWidget(selected)
            if (selected.assetType === 'widget' && (selected as IObject3D&IWidget).object) {
                e.intersects.selectedObject = (selected as IObject3D&IWidget).object
                e.intersects.selectedWidget = (selected as IObject3D&IWidget)
                e.intersects.selectedHandle = obj.userData.isWidgetHandle ? obj : undefined
            } else if (this._picker && (this._picker.pickingMode === 'auto' ? this._picker.selectionMode : this._picker.pickingMode) === 'object') {
                // a part of an object selected as a whole; picking a material, a geometry or a texture keeps the part
                e.intersects.selectedObject = selectWholeTarget(obj)
            }
        }
        this.dispatchEvent(e)
    }

    private _selectionModeChanged = (e: any)=>{
        if (!this._viewer) return
        this.dispatchEvent(e)
        if (this.isDisabled()) return
        this.uiConfig?.uiRefresh?.(true, 'postFrame', 1)
    }

    private _multiSelectChanged = (e: any)=>{
        if (!this._viewer) return
        this.dispatchEvent(e)
        // When disabling, reduce to primary object only
        if (!this.multiSelectEnabled && this._picker && this._picker.selectedObjects.length > 1) {
            const primary = this._picker.selectedObject
            this._picker.setSelected(primary, false)
        }
    }

    public async focusObject(selected?: Object3D|Object3D[]|null): Promise<void> {
        this._viewer?.fitToView(selected ?? undefined, 1.25, 1000, 'easeOut')
    }

    // todo this should be done with undo support, see UndoManagerPlugin.recordAction
    private _onDrop = async(e: DropzonePluginEventMap['drop'])=>{
        if (!this._viewer || !this.autoApplyMaterialOnDrop) return
        const obj = e.assets
        const assetMat = obj?.find(m=>(m as IMaterial).isMaterial) as IMaterial
        const selected = this.getSelectedObject()
        if (selected
            && (selected as IObject3D)?.isObject3D
            && assetMat
            && await this._viewer.dialog.confirm('Applying material: Apply material to the selected object?')
        ) {
            let oldMat = (selected as IObject3D).material
            if (Array.isArray(oldMat)) {
                console.warn('Dropping on material array not yet fully supported.')
                oldMat = oldMat[0]
            }
            let meshes = Array.from(oldMat?.appliedMeshes ?? [])
            const c = meshes.length > 1 ? !await this._viewer.dialog.confirm('Applying material: Apply to all objects using this material?') : meshes.length < 1
            if (c) meshes = [selected as IObject3D]
            for (const mesh of meshes) {
                if (mesh) mesh.material = assetMat
            }
        }
    }

    private _pickPromptUi: UiObjectConfig = {
        type: 'button',
        label: 'Select an object to see its properties',
        readOnly: true,
        hidden: () => this.getSelectedObject() !== undefined || !this.selectionUi,
    }
    private _uiConfigChildren: UiObjectConfig[] = [
        {
            label: 'Enabled',
            type: 'checkbox',
            property: [this, 'enabled'],
        },
        {
            label: 'Hover Enabled',
            type: 'checkbox',
            property: [this, 'hoverEnabled'],
            onChange: ()=>this.uiConfig.uiRefresh?.(true), // for autoFocusHover
        },
        // {
        //     label: 'Selection Mode',
        //     type: 'dropdown',
        //     children: ['object', 'material'].map(v=>({label: v, value: v})),
        //     onChange: ()=>this.uiConfig.uiRefresh?.(true),
        // },
        {
            label: 'Auto Focus',
            type: 'checkbox',
            property: [this, 'autoFocus'],
            onChange: ()=>{
                const o = this.getSelectedObject()
                if (this.autoFocus && o) this.setSelectedObject(o, true)
            },
        },
        {
            label: 'Auto Focus on Hover',
            type: 'checkbox',
            hidden: ()=>!this.hoverEnabled,
            property: [this, 'autoFocusHover'],
        },
        {
            label: 'Widget Enabled',
            type: 'checkbox',
            property: [this, 'widgetEnabled'],
        },
        {
            label: 'Multi-Select',
            type: 'checkbox',
            property: [this, 'multiSelectEnabled'],
        },
        {
            label: 'Duplicate Mode',
            type: 'dropdown',
            property: [this, 'duplicateMode'],
            children: ['simple', 'compound'].map(v => ({label: v, value: v})),
        },
    ]

    uiConfig: UiObjectConfig = {
        type: 'folder',
        label: 'Picker',
        expanded: true,
        children: [
            ...this._uiConfigChildren,
            this._pickPromptUi,
        ],
    }

    get widget(): SelectionWidget | undefined {
        return this._widget
    }

    // UI utils

    refreshUiChildren(selected: IObject3D | IMaterial | ITexture | IGeometry | undefined) {
        if (this._pickUi) {
            const ui = this.uiConfig
            ui.children = [...this._uiConfigChildren]
            if (!this.selectionUi) {
                // the app shows the selection in another place
            } else if (selected) {
                if ((selected as IObject3D).isObject3D) {
                    const obj = (selected as IObject3D)
                    ui.children.push(...this.objectSelectionUiConfig(obj))
                }
                const c = selected.uiConfig
                if (c?.type === 'folder') safeSetProperty(c, 'expanded', true, true)
                if (c) ui.children.push(c)

                const object = (selected as IObject3D)?.isObject3D ? (selected as IObject3D) : undefined
                const materials1 = (selected as IMaterial)?.isMaterial ? selected as IMaterial : object?.material
                const materials = materials1 ? Array.isArray(materials1) ? materials1 : [materials1] : []
                const geometry = (selected as IGeometry)?.isBufferGeometry ? selected as IGeometry : object?.geometry

                if (geometry?.uiConfig && geometry !== selected) {
                    const c1 = geometry.uiConfig
                    if (c1.type === 'folder') safeSetProperty(c1, 'expanded', true, true)
                    ui.children.push(c1)
                }
                materials.forEach(m => {
                    if (m?.uiConfig && m !== selected) ui.children?.push(m.uiConfig)
                })
                if ((selected as IObject3D).isObject3D) {
                    ui.children.push(...this.objectMaterialManageUiConfig(selected as IObject3D))
                }

            } else {
                ui.children.push(this._pickPromptUi)
            }

            ui.uiRefresh?.()
        }
    }

    objectSelectionUiConfig(obj: IObject3D): UiObjectConfig[] {
        return [
            {
                type: 'button',
                label: 'Focus',
                value: () => {
                    if (!obj.isObject3D) return
                    // const selected = this.getSelectedObject()
                    if (obj.assetType && obj.parentRoot) // todo also check if acceptChildEvents is set on some parent?
                        obj.dispatchEvent({
                            type: 'select',
                            ui: true,
                            object: obj,
                            bubbleToParent: true,
                            focusCamera: true,
                        })
                    else
                        this.setSelectedObject(obj, true)
                },
            },
            {
                type: 'button',
                label: 'Select Parent',
                hidden: () => !obj.parent,
                value: () => this.selectParent(obj),
            },
        ]
    }

    /**
     * Selects the parent of an object (the action `picking.selectParent`, and the Select Parent button of the selection UI)
     * @param obj - the object; default: the selected object
     */
    selectParent(obj: SelectionObject | undefined = this.getSelectedObject()): void {
        const parent = parentOf(obj)
        if (!parent) return
        if (parent.assetType && parent.parentRoot) // todo also check if acceptChildEvents is set on some parent?
            parent.dispatchEvent({
                type: 'select',
                ui: true,
                bubbleToParent: true,
                object: parent,
            })
        else
            this.setSelectedObject(parent, false)
    }

    objectMaterialManageUiConfig(obj: IObject3D): UiObjectConfig[] {
        return [
            {
                label: 'Remove Material(s)',
                type: 'button',
                hidden: ()=>!this.canRemoveMaterial(obj),
                value: ()=> this.removeMaterial(obj),
            },
            ...this.materialTypes.map(matType=>({
                label: `New ${matType.name} Material`,
                type: 'button',
                hidden: matType.line ?
                    // ()=>(!obj.isLineSegments2 && !obj.isLine && !obj.isLineSegments) || !(!obj.materials?.length || obj.materials.length === 1 && obj.materials[0].userData?.isPlaceholder) :
                    ()=>!obj.isLineSegments2 && !obj.isLine && !obj.isLineSegments && !obj.isWireframe || !(!obj.materials?.length || obj.materials.length === 1 && obj.materials[0] === matType.def) :
                    ()=>!(!obj.materials?.length || obj.materials.length === 1 && obj.materials[0].userData?.isPlaceholder) || !obj.isMesh,
                value: ()=>{
                    const mat = obj.material
                    obj.material = new matType.cls()
                    return ()=> obj.material = mat
                },
            })),
        ]
    }

    canRemoveMaterial = (obj: IObject3D)=>{
        if (!obj.material) return false
        const materials = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : []
        // return materials.length && (materials.length !== 1 || !(this.materialTypes.map(m=>m.def) as IMaterial[]).includes(materials[0]))
        return materials.length && (materials.length !== 1 || !materials[0].userData?.isPlaceholder)
    }

    removeMaterial = (obj: IObject3D)=>{
        if (!obj.material) return
        const matC = obj.material
        obj.material = this.getPlaceholderMaterial(obj)
        return ()=> obj.material = matC // returns undo function
    }

    getPlaceholderMaterial(obj: IObject3D): IMaterial {
        const def = [this.materialTypes[0].def!]
        if (!def[0]) throw new Error('No default material found')
        const mat = obj.isLineSegments2 || obj.isWireframe ? this.materialTypes.find(m => m.cls === LineMaterial2)?.def :
            obj.isLine || obj.isLineSegments ? this.materialTypes.find(m => m.cls === UnlitLineMaterial)?.def :
                null
        return mat ? mat : def[0]
    }

    // to be able to remove material from object
    materialTypes = [{
        cls: UnlitMaterial,
        def: AssetImporter.DummyMaterial,
        name: 'Unlit',
    }, {
        cls: UnlitLineMaterial,
        def: AssetImporter.DummyLineBasicMaterial,
        line: true,
        name: 'Basic Line',
    }, {
        cls: LineMaterial2,
        def: AssetImporter.DummyLineMaterial,
        line: true,
        name: 'Line',
    }, {
        cls: PhysicalMaterial,
        // def: new PhysicalMaterial(),
        name: 'Physical',
    }]

}

