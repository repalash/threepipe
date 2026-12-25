import {EventDispatcher, Intersection, Object3D, Raycaster, Vector2} from 'three'
import {JSUndoManager, now, onChangeDispatchEvent} from 'ts-browser-helpers'
import {ICamera, IMaterial, IObject3D, ITexture, IGeometry, IWidget} from '../../core'

export type SelectionObject = IObject3D | IMaterial | ITexture | IGeometry | null
export type SelectionObjectArr = IObject3D[] | IMaterial[] | ITexture[] | IGeometry[]
export type SelectionModeType = 'object' | 'material' | 'texture' | 'geometry'
export type PickingModeType = 'auto' | SelectionModeType

export interface HitIntersects{
    selectedObject: IObject3D | null,
    intersect: Intersection<IObject3D> | null,
    intersects: Intersection<IObject3D>[],
    mouse: Vector2,
    selectedWidget?: (IWidget&IObject3D) | null,
    selectedHandle?: Object3D | null,
    /** When set to true by a hitObject listener, the picker will skip selection changes for this click. */
    consumed?: boolean,
}

export interface ObjectPickerEventMap{
    hoverObjectChanged: {object: IObject3D | null, material: IMaterial | null, value: SelectionObject, intersects?: HitIntersects},
    selectedObjectChanged: {object: IObject3D | null, objects: SelectionObjectArr, material: IMaterial | null, value: SelectionObject, lastValue: SelectionObject, lastValues: SelectionObjectArr, intersects?: HitIntersects},
    hitObject: {time: number, intersects: HitIntersects} // selectedObject should be renamed to hitObject
    selectionModeChanged: {detail: {key: 'selectionMode', value: SelectionModeType, oldValue: SelectionModeType}}
    pickingModeChanged: {detail: {key: 'pickingMode', value: PickingModeType, oldValue: PickingModeType}}
    multiSelectChanged: {detail: {key: 'multiSelectEnabled', value: boolean, oldValue: boolean}}
}

export class ObjectPicker extends EventDispatcher<ObjectPickerEventMap> {
    private _firstHit: IObject3D | undefined

    hoverEnabled = false
    /** Allow selecting multiple objects with Shift/Ctrl+Click. */
    @onChangeDispatchEvent('multiSelectChanged')
        multiSelectEnabled = true
    @onChangeDispatchEvent('selectionModeChanged')
        selectionMode: SelectionModeType = 'object'
    @onChangeDispatchEvent('pickingModeChanged')
        pickingMode: PickingModeType = 'auto'

    /**
     * Clicking an object that is already selected cycles to the next object behind it under the cursor.
     * With `cycleWrap` the cycle wraps round to the front object instead of ending in an empty
     * selection, so clicking the only object under the cursor keeps it selected - Blender's behaviour.
     * Off by default: past the last object, the click clears the selection.
     */
    cycleWrap = false

    /**
     * Clicking an object that is already selected cycles through the other objects under the cursor (see
     * {@link cycleWrap}). Set to `false` to always pick the front object. Same flag as in webgi's ObjectPicker.
     */
    cycleThroughHits = true

    /**
     * Time threshold for a pointer click event
     */
    static PointerClickMaxTime = 200
    /**
     * Distance threshold for a pointer click event
     */
    static PointerClickMaxDistance = 0.1 // 1/20 of the canvas

    undoManager?: JSUndoManager
    private _root: IObject3D
    extraObjects: IObject3D[] = []
    private _camera: ICamera
    private _mouseDownTime: number
    private _mouseDownPos: Vector2 = new Vector2()
    private _mouseUpTime: number
    private _time: number
    public selectionCondition: (o: IObject3D) => boolean
    public raycaster: Raycaster
    public mouse: Vector2
    private _selected: SelectionObjectArr
    private _selectedIntersects: HitIntersects|undefined
    private _hovering: SelectionObjectArr
    private _hoveringIntersects: HitIntersects|undefined
    public cursorStyles: {default: string; down: string}
    public domElement: HTMLElement
    constructor(root: IObject3D, domElement: HTMLElement, camera: ICamera, selectionCondition?: (o:IObject3D)=>boolean) {
        super()
        this._root = root
        this._camera = camera
        this.domElement = domElement

        this._time = this.time
        this._mouseDownTime = 0
        this._mouseUpTime = 1

        this.selectionCondition = selectionCondition ?? (
            (selectedObject: any) => {
                return selectedObject.userData.userSelectable !== false && selectedObject.userData.bboxVisible !== false && selectedObject.material != null && selectedObject.material.type !== 'ShadowMaterial' // sample to select only mesh with material and not shadowmaterial.
            })

        this.raycaster = new Raycaster()
        this.raycaster.params.Line2 = {threshold: 0.01} // for picking fat lines. todo separate thresh for world and localspace?

        this.mouse = new Vector2()
        this._selected = []
        this._hovering = []

        this.cursorStyles = {
            default: 'grab',
            down: 'grabbing',
        }

        this.domElement.style.touchAction = 'none'
        // this.domElement.style.cursor = this.cursorStyles.default
        this.domElement.addEventListener('pointermove', this._onPointerMove)
        this.domElement.addEventListener('pointerleave', this._onPointerLeave)
        this.domElement.addEventListener('pointerout', this._onPointerLeave)
        this.domElement.addEventListener('pointercancel', this._onPointerCancel)
        this.domElement.addEventListener('pointerenter', this._onPointerEnter)
        this.domElement.addEventListener('pointerdown', this._onPointerDown)
        this.domElement.addEventListener('pointerup', this._onPointerUp)

    }

    dispose() {
        this.setSelected(null)
        this.setHoverObject(null)

        this.domElement.removeEventListener('pointermove', this._onPointerMove)
        this.domElement.removeEventListener('pointerleave', this._onPointerLeave)
        this.domElement.removeEventListener('pointerout', this._onPointerLeave)
        this.domElement.removeEventListener('pointercancel', this._onPointerCancel)
        this.domElement.removeEventListener('pointerenter', this._onPointerEnter)
        this.domElement.removeEventListener('pointerdown', this._onPointerDown)
        this.domElement.removeEventListener('pointerup', this._onPointerUp)
    }

    get camera() {
        return this._camera
    }

    set camera(value) {
        this._camera = value
    }

    get selectedObject(): SelectionObject {
        return this._selected.length > 0 ? this._selected[0] : null
    }

    get selectedObjects(): SelectionObjectArr {
        return [...this._selected] as SelectionObjectArr
    }

    // set selectedObject(object) {
    //     this.setSelected(object)
    // }

    protected _onSelectedRemoved = (e: {target: IObject3D|IMaterial}) => {
        const obj = e.target
        if (this._selected.includes(obj as any)) {
            const newSelection = this._selected.filter(o => o !== obj)
            this.setSelected(newSelection.length ? newSelection.length === 1 ? newSelection[0] : newSelection as any : null, false)
        }
    }

    setSelected(object: SelectionObject, record = true, intersects?: HitIntersects) {
        // Auto-switch selection mode based on object type (of the first item of a list)
        const first = Array.isArray(object) ? object[0] : object
        if (first) {
            if ((first as IObject3D)?.isObject3D && this.selectionMode !== 'object') {
                this.selectionMode = 'object'
            } else if ((first as IMaterial)?.isMaterial && this.selectionMode !== 'material') {
                this.selectionMode = 'material'
            } else if ((first as ITexture)?.isTexture && this.selectionMode !== 'texture') {
                this.selectionMode = 'texture'
            } else if ((first as IGeometry)?.isBufferGeometry && this.selectionMode !== 'geometry') {
                this.selectionMode = 'geometry'
            }
        }

        const currentIntersects = this._selectedIntersects
        // Check if selection actually changed
        if (Array.isArray(object)) {
            if (this._selected.length === object.length && this._selected.every((o, i) => o === (object as any)[i])) return
        } else {
            if (!this._selected.length && !object) return
            if (this._selected.length === 1 && this._selected[0] === object
                && currentIntersects?.selectedWidget === intersects?.selectedWidget
                && currentIntersects?.selectedHandle === intersects?.selectedHandle
            ) {
                // The same object hit again (a click that cycles round to it, or a click on an object that was
                // selected from code, so with no stored hit): not a selection change, keep the latest hit only.
                if (intersects) this._selectedIntersects = intersects
                return
            }
        }
        const current = [...this._selected]
        this._selected = object ? Array.isArray(object) ? [...object] : [object] : []
        this._selectedIntersects = intersects || undefined

        for (const currentElement of current) {
            if (!currentElement) continue
            // should work for all asset types, not just IObject3D, todo fix type
            ;(currentElement as IObject3D).removeEventListener && (currentElement as IObject3D).removeEventListener('__unregister', this._onSelectedRemoved)
        }
        for (const newElement of this._selected) {
            if (!newElement) continue
            // unregister event is for remove from scene
            ;(newElement as IObject3D).addEventListener && (newElement as IObject3D).addEventListener('__unregister', this._onSelectedRemoved)
        }

        const obj = this.selectedObject
        this.dispatchEvent({
            type: 'selectedObjectChanged',
            object: (obj as IObject3D)?.isObject3D ? (obj as IObject3D) : null,
            objects: [...this._selected] as SelectionObjectArr,
            material: (obj as IMaterial)?.isMaterial ? (obj as IMaterial) : null,
            value: obj,
            lastValue: current.length ? current[0] : null,
            lastValues: [...current] as SelectionObjectArr,
            intersects,
        })

        record && this.undoManager?.record({
            undo: () => this.setSelected(current.length ? current.length === 1 ? current[0] : current as any : null, false, currentIntersects),
            redo: () => this.setSelected(object, false, intersects),
        })
    }

    get hoverObject(): SelectionObject {
        return this._hovering.length > 0 ? this._hovering[0] : null
    }

    // set hoverObject(object: SelectionObject | SelectionObject[] | null) {
    setHoverObject(object: SelectionObject, _record = true, intersects?: HitIntersects) {
        if (!this._hovering.length && !object || this._hovering.length === 1 && this._hovering[0] === object
            && this._hoveringIntersects?.selectedObject === intersects?.selectedObject
            && this._hoveringIntersects?.selectedWidget === intersects?.selectedWidget
            && this._hoveringIntersects?.selectedHandle === intersects?.selectedHandle
        ) return
        this._hovering = (object ? Array.isArray(object) ? [...object] : [object] : []) as SelectionObjectArr
        this._hoveringIntersects = intersects || undefined

        const obj = this.hoverObject
        this.dispatchEvent({
            type: 'hoverObjectChanged',
            object: (obj as IObject3D)?.isObject3D ? (obj as IObject3D) : null,
            material: (obj as IMaterial)?.isMaterial ? (obj as IMaterial) : null,
            value: obj,
            intersects,
        })
    }

    get time() {
        this._time = now()
        return this._time
    }

    get isMouseDown() {
        return this.mouseDownDeltaTime < 0
    }

    get mouseDownDeltaTime() {
        return this._mouseUpTime - this._mouseDownTime
    }

    private _onPointerMove = (event: PointerEvent) => {
        if (event.isPrimary === false) return
        this.updateMouseFromEvent(event)

        if (this.hoverEnabled) this.hoverHit(this.checkIntersection())

    }

    /**
     * Sets the hover object from a hit as a pointer move on the canvas does, when {@link hoverEnabled}: sends
     * `hitObject`, applies the picking mode and sets the result as the hover object. `hit` null hovers nothing.
     * Used by the pointer moves of the canvas and by the DOM icons of `Object3DWidgetsPlugin`.
     */
    hoverHit(hit: HitIntersects | null) {
        if (!this.hoverEnabled) return
        const {obj, intersects} = this._hitObject(hit)
        this.setHoverObject(obj, true, intersects || undefined)
    }

    private _onPointerLeave = (event: PointerEvent) => {
        if (event.isPrimary === false) return
        this.domElement.style.cursor = this.cursorStyles.default

        // this.updateMouseFromEvent(event);

        if (this.hoverEnabled || this.hoverObject)
            this.setHoverObject(null)

    }

    private _onPointerEnter = (_: PointerEvent) => {
        // todo dispatch event?
    }
    private _onPointerCancel = (_: PointerEvent) => {
        // todo dispatch event?
    }

    updateMouseFromEvent(event: PointerEvent) {
        const rect = this.domElement.getBoundingClientRect()
        this.mouse.x = (event.clientX - rect.x) / rect.width * 2 - 1
        this.mouse.y = -((event.clientY - rect.y) / rect.height) * 2 + 1
    }

    private _onPointerDown = (event: PointerEvent) => {
        if (event.isPrimary === false) return
        this.domElement.style.cursor = this.cursorStyles.down

        this._mouseDownTime = this.time
        this._mouseDownPos.copy(this.mouse)

        return undefined
    }

    private _onPointerUp = (event: PointerEvent) => {
        if (event.isPrimary === false) return
        this.domElement.style.cursor = this.cursorStyles.default

        this._mouseUpTime = this.time
        const delta = this.mouseDownDeltaTime
        const dist = this._mouseDownPos.distanceTo(this.mouse)
        if (delta < ObjectPicker.PointerClickMaxTime && dist < ObjectPicker.PointerClickMaxDistance) {
            // click
            this._onPointerClick(event)
        }

        return undefined
    }

    private _onPointerClick = (event: PointerEvent) => {
        if (event.isPrimary === false) return
        this.updateMouseFromEvent(event)
        // a click that adds or removes (Shift, Ctrl or Cmd) takes the front object: cycling would toggle the object
        // behind a selected one, or nothing at the end of the cycle
        this.selectHit(this.checkIntersection(this.cycleThroughHits && !this._isToggle(event)), event)
    }

    /** The click adds or removes an object (Shift, Ctrl or Cmd with multi-select on, in object mode), see {@link selectHit} */
    private _isToggle(event?: {shiftKey?: boolean, ctrlKey?: boolean, metaKey?: boolean}) {
        return this.multiSelectEnabled && !!(event?.shiftKey || event?.ctrlKey || event?.metaKey) && this.selectionMode === 'object'
    }

    /**
     * Selects a hit as a click on the canvas does: sends `hitObject` (a listener can change the hit, or consume it to
     * keep the selection), applies the picking mode (object, material, texture, geometry), and selects the result, or
     * toggles it with shift, ctrl or cmd when multi-select is on. `hit` null is a click on nothing: it clears the selection,
     * but not with shift, ctrl or cmd (a missed click while adding to the selection).
     * Used by the pointer clicks of the canvas and by other ways to pick, like the DOM icons of `Object3DWidgetsPlugin`
     * (with a hit made by {@link selectableFor}), so all of them behave the same.
     */
    selectHit(hit: HitIntersects | null, event?: {shiftKey?: boolean, ctrlKey?: boolean, metaKey?: boolean}) {
        const {obj, intersects} = this._hitObject(hit)

        if (intersects?.consumed) return

        const toggle = this._isToggle(event)
        // a missed click while adding to the selection keeps it
        if (toggle && !obj) return
        if (toggle && obj) {
            // Multi-select toggle: add if not selected, remove if selected. Last clicked is primary (index 0).
            const current = [...this._selected] as IObject3D[]
            const idx = current.indexOf(obj as IObject3D)
            if (idx >= 0) {
                current.splice(idx, 1)
            } else {
                current.unshift(obj as IObject3D) // insert at front — primary/active object
            }
            // Don't pass intersects for multi-select — the click is for selection management,
            // not for identifying a handle/widget target for transform controls.
            this.setSelected(current.length ? current.length === 1 ? current[0] : current as any : null, true)
        } else {
            this.setSelected(obj, true, intersects || undefined)
        }
    }

    private _hitObject(intersects: HitIntersects | null = this.checkIntersection()) {
        if (intersects) this.dispatchEvent({type: 'hitObject', time: this.time, intersects})
        else this.dispatchEvent({
            type: 'hitObject',
            time: this.time,
            intersects: {selectedObject: null, intersect: null, intersects: [], mouse: this.mouse.clone()},
        })

        let obj: SelectionObject = intersects?.selectedObject || null

        // Handle selection based on current mode
        if (obj) {
            const mode = this.pickingMode === 'auto' ? this.selectionMode : this.pickingMode
            switch (mode) {
            case 'material':
                if (obj.material) {
                    obj = this._hitMaterial(obj, intersects)
                }
                break
            case 'texture':
                // Find the first texture from the material
                if (obj.material) {
                    const material = this._hitMaterial(obj, intersects)
                    // Look for common texture properties
                    obj = material.map || material.normalMap || material.roughnessMap || material.metalnessMap ||
                            material.aoMap || null
                } else {
                    obj = null
                }
                break
            case 'geometry':
                obj = obj.geometry || null
                break
            case 'object':
            default:
                // obj remains as the intersected object
                break
            }
        }
        return {obj, intersects}
    }

    /**
     * The material under the pointer: of a mesh with several materials, the one of the clicked face (the material index
     * of its group), else the first one
     */
    private _hitMaterial(obj: any, intersects: HitIntersects | null): any {
        if (!Array.isArray(obj.material)) return obj.material
        const hit = intersects?.intersect
        const i = hit && hit.object === obj ? hit.face?.materialIndex : undefined
        return (i !== undefined ? obj.material[i] : undefined) ?? obj.material[0]
    }

    /**
     * The object that a pick on `object` gives: `object` or its nearest parent that is visible and meets
     * {@link selectionCondition}, or null. Each ray hit of {@link checkIntersection} goes through it, and so do other
     * ways to pick, like the DOM icons of `Object3DWidgetsPlugin` (on their widget), so all of them follow the same rules.
     *
     * A hit on a part of a widget that is not picked (hidden, or with `userSelectable` false) does not go up to the
     * widget: a widget is picked through the parts that are picked, or as `object` itself.
     */
    selectableFor(object: IObject3D | null): IObject3D | null {
        let o = object
        while (o != null && (!o.visible || !this.selectionCondition(o))) {
            o = o.parent as IObject3D | null
            if (o?.isWidget || o?.assetType === 'widget') return null
        }
        return o
    }

    /**
     * The hit under the pointer ({@link mouse}): the front selectable object, or with `cycle`, the object behind the
     * selected one (see {@link cycleThroughHits}, {@link cycleWrap})
     * @param cycle - default {@link cycleThroughHits}; a click that adds or removes passes false
     */
    checkIntersection(cycle = this.cycleThroughHits): HitIntersects | null {
        const camera = this._camera

        if (!camera) return null

        this.raycaster.setFromCamera(this.mouse, camera)

        let intersects = this.raycaster.intersectObjects<IObject3D>([this._root, ...this.extraObjects], true)

        const uniqueIds: number[] = []

        const uniqueIntersects = intersects.filter(element => {
            const isDuplicate = uniqueIds.includes(element.object.id)

            if (!isDuplicate) {
                uniqueIds.push(element.object.id)
                return true
            }

            return false
        })

        intersects = uniqueIntersects

        let selectedObject:IObject3D | null = null
        let intersect: Intersection<IObject3D> | undefined

        const intersects2 = []
        for (const intersect1 of intersects) {
            selectedObject = this.selectableFor(intersect1.object)
            intersect = intersect1
            if (selectedObject != null) {
                intersect1.object = selectedObject
                intersects2.push(intersect1)
            }
        }
        intersects = intersects2

        if (intersects.length > 0) {
            selectedObject = intersects[0].object
            intersect = intersects[0]

            if (!cycle || this._firstHit && selectedObject.id !== this._firstHit.id) {
                selectedObject = intersect.object
            } else {
                for (let i = 0; i < intersects.length; i++) {
                    if (this.selectedObject && this.selectedObject.id === intersects[i].object.id) {
                        const n = this.cycleWrap ? (i + 1) % intersects.length : i + 1
                        if (n < intersects.length) {
                            intersect = intersects[n]
                            selectedObject = intersect.object
                        } else {
                            return null
                        }
                    }
                }
            }
            this._firstHit = intersects[0].object
        }

        if (selectedObject && intersect) {

            if (selectedObject) // sorted by distance
                return {selectedObject, intersect, intersects, mouse: this.mouse.clone()}

            return null

        } else {
            return null
        }

    }

    isHovering() {
        return this.hoverObject != null // if something is highlighted.
    }

    isSelected() {
        return this.selectedObject != null // if something is selected.
    }

}
