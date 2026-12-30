import {iObjectCommons} from './iObjectCommons'
import {Camera, IUniform, Matrix4, Object3D, Quaternion, Vector3} from 'three'
import type {ICamera, ICameraEventMap, ICameraSetDirtyOptions} from '../ICamera'
import {CameraView, ICameraView} from '../camera/CameraView'
import {Box3B} from '../../three/math/Box3B'
import {getFittingDistance} from '../../three/utils/camera'
import {worldToLocalQuaternion} from '../../three/utils/misc'
import {cameraControlsActive, cameraLooksAtTargetOnDirty} from '../camera/cameraLooksAtTarget'

/** The distance of a camera's target while controls without a target move it, and the target last put there */
interface TargetAhead {distance: number, target: Vector3}
const targetAhead = new WeakMap<ICamera, TargetAhead>()
const cameraPosition = new Vector3()

/** The target of a camera at its last {@link iCameraCommons.setDirty}, to know when it was set since */
const lastTarget = new WeakMap<ICamera, Vector3>()

/** Whether the camera's target was set since the last call, from outside its controls */
function targetWasSet(camera: ICamera, fromControls: boolean) {
    const last = lastTarget.get(camera)
    if (last?.equals(camera.target)) return false
    if (last) last.copy(camera.target)
    else lastTarget.set(camera, camera.target.clone())
    return !fromControls
}

/** The rotation of a camera after its last {@link iCameraCommons.setDirty}, to know when the app turned it itself since */
const lastRotation = new WeakMap<ICamera, Quaternion>()

export const iCameraCommons = {
    setDirty: function(this: ICamera, options?: ICameraSetDirtyOptions): void {
        if (!this._positionWorld) return // not initialized yet

        // noinspection SuspiciousTypeOfGuard it can be string when called from bindToValue
        const isStr = typeof options === 'string'
        const changeKey = isStr ? options as string : options?.change ?? options?.key // todo use both?
        let projectionUpdated = false
        if (options?.projectionUpdated !== false && (!changeKey ||
            ['zoom', 'fov', 'left', 'right', 'top', 'bottom', 'aspect', 'frustumSize', 'view', 'coordinateSystem', 'projection', 'activateMain', 'deactivateMain', 'near', 'far', 'nearFar', 'deserialize'].includes(changeKey))
        ) {
            this.updateProjectionMatrix()
            projectionUpdated = true
        }
        projectionUpdated = projectionUpdated || options?.projectionUpdated || false

        if (isStr) options = undefined

        cameraPosition.copy(this._positionWorld)
        const moved = !this.getWorldPosition(this._positionWorld).equals(cameraPosition) && changeKey !== 'controls'
        // console.log('target', target, this._controls, this._camera)
        // noinspection PointlessBooleanExpressionJS
        const targetSet = targetWasSet(this, changeKey === 'controls')
        if (this.controls?.target && cameraControlsActive(this) && this.target !== this.controls.target) {
            this.controls.target.copy(this.target)
            // the viewer updates the controls after the frame, which turns the camera to the target. Moved from outside it has to
            // face the target already, or this frame is drawn with the new position and the old direction. Not when the app
            // turned it too (lookAt something else, a pose): that is what it wants to see in this frame.
            if ((moved || targetSet) && this.canUserInteract && lastRotation.get(this)?.equals(this.quaternion)) this.lookAt(this.target)
        }
        // controls without a target (first person, pointer lock, device orientation) turn the camera themselves: while the
        // user can use them, looking at the target would undo each turn
        else if (cameraLooksAtTargetOnDirty(this)) {
            this.lookAt(this.target)
        }
        // controls that are not in use (disabled) take a target set meanwhile too, else they turn the camera back to the
        // old one when they start (enabled, or autoRotate). A target set on the controls themselves stays.
        if (targetSet && this.controls?.target && !cameraControlsActive(this) && this.target !== this.controls.target) this.controls.target.copy(this.target)
        const rotation = lastRotation.get(this)
        if (rotation) rotation.copy(this.quaternion)
        else lastRotation.set(this, this.quaternion.clone())
        // set from outside (setView, fitObject, an animation, the app): the distance to the target that controls without a
        // target keep is the one now, also when the target itself is the same
        if (changeKey !== 'controls' && this.controls && !this.controls.target && targetAhead.has(this)) iCameraCommons.rememberTargetDistance.call(this)
        // todo refresh target on rotation change if autoLookAtTarget is false? (calculate distanceToTarget from the current/prev target and position

        this.dispatchEvent({...options, type: 'update', bubbleToParent: false, camera: this}) // does not bubble
        this.dispatchEvent({...options, type: 'cameraUpdate', projectionUpdated, bubbleToParent: true, camera: this}) // this sets dirty in the viewer
        iObjectCommons.setDirty.call(this, {refreshScene: false, ...options, projectionUpdated})
    },
    activateMain: function(this: ICamera, options: Omit<ICameraEventMap['activateMain'], 'bubbleToParent'> = {}, _internal = false, _refresh = true, canvas?: HTMLCanvasElement): void {
        if (!_internal) {
            if (options.camera === null) return this.deactivateMain(options, _internal, _refresh)
            // if (!canvas)
            // so that viewer can update the canvas ref set on the camera
            return this.dispatchEvent({
                type: 'activateMain', ...options,
                camera: this,
                bubbleToParent: true,
            })
        } // this will be used by RootScene to deactivate other cameras and activate this one
        if (this.userData.__isMainCamera) return
        this.userData.__isMainCamera = true
        this.userData.__lastScale = this.scale.clone()
        this.scale.divide(this.getWorldScale(new Vector3())) // make unit scale, for near far and all
        if (canvas && this.setCanvas) this.setCanvas(canvas, _refresh)
        else if (_refresh) {
            this.refreshCameraControls(false)
            this.refreshAspect(false)
        }
        this.setDirty({change: 'activateMain', ...options})
        // console.log({...this._camera.modelObject.position})
    },
    deactivateMain: function(this: ICamera, options: Omit<ICameraEventMap['activateMain'], 'bubbleToParent'> = {}, _internal = false, _refresh = true, clearCanvas = false): void {
        if (!_internal) return this.dispatchEvent({
            type: 'activateMain', ...options,
            camera: undefined,
            bubbleToParent: true,
        }) // this will be used by RootScene to deactivate other cameras and activate this one
        if (!this.userData.__isMainCamera) return
        this.userData.__isMainCamera = false // or delete?
        if (this.userData.__lastScale) {
            this.scale.copy(this.userData.__lastScale)
            delete this.userData.__lastScale
        }
        if (clearCanvas) this.setCanvas(undefined, _refresh)
        else if (_refresh) this.refreshCameraControls(false)
        if (_refresh) {
            this.refreshCameraControls(false)
        }
        this.setDirty({change: 'deactivateMain', ...options})
    },
    refreshUi: function(this: ICamera) {
        // todo
        this.uiConfig?.uiRefresh?.(true, 'postFrame', 1)
    },
    /**
     * For controls without a target (first person, pointer lock, device orientation), which turn and move the camera
     * themselves: puts the camera's target straight ahead of it, so that looking at the target (when interactions are
     * off, at the start of an animation) keeps the view.
     *
     * The target keeps the same distance from the camera while it turns and walks: the distance it had when these
     * controls first moved the camera, or after it was last set from outside (setView, fitObject, an animation).
     */
    keepTargetAhead: function(this: ICamera) {
        this.getWorldPosition(cameraPosition)

        // the target is not the one put here last time: someone set it, keep how far it is now
        const last = targetAhead.get(this)
        const state = last && last.target.equals(this.target) ? last : iCameraCommons.rememberTargetDistance.call(this)

        // straight ahead of the camera, at that distance
        this.getWorldDirection(this.target).multiplyScalar(state.distance).add(cameraPosition)
        state.target.copy(this.target)
    },

    /**
     * Remembers how far the target is from the camera (4 if it is at the camera), the distance that
     * {@link keepTargetAhead} keeps. The camera calls it when it makes controls without a target, before they move it,
     * and {@link setDirty} when the camera or its target is set from outside.
     */
    rememberTargetDistance: function(this: ICamera): TargetAhead {
        let state = targetAhead.get(this)
        if (!state) targetAhead.set(this, state = {distance: 0, target: new Vector3()})
        state.distance = this.target.distanceTo(this.getWorldPosition(cameraPosition)) || 4
        state.target.copy(this.target)
        return state
    },

    refreshTarget: function(this: ICamera, distanceFromTarget = 4, setDirty = true) {
        if (this.controls?.target && cameraControlsActive(this)) {
            if (this.controls.target !== this.target) this.target.copy(this.controls.target)
        } else {
            // this.cameraObject.updateWorldMatrix(true, false)
            this.getWorldDirection(this.target)
                // .transformDirection(this.cameraObject.matrixWorldInverse)
                // .multiplyScalar(distanceFromTarget).add(this._position)
                .multiplyScalar(distanceFromTarget).add(this.getWorldPosition(new Vector3()))
            // if (this.cameraObject.parent) this.cameraObject.parent.worldToLocal(this._target)
        }
        if (setDirty) this.setDirty({change: 'target'})
    },
    refreshAspect: function(this: ICamera, setDirty = true) {
        if (this.autoAspect) {
            if (!this._canvas) {
                console.warn('ICamera: cannot calculate aspect ratio without canvas/container')
            } else {
                let aspect = this._canvas.clientWidth / this._canvas.clientHeight
                if (!isFinite(aspect)) aspect = 1
                this.aspect = aspect
                this.refreshFrustum && this.refreshFrustum(false)
            }
        }
        if (setDirty) this.setDirty({change: 'aspect'})
    },
    updateShaderProperties: function(this: ICamera, material: {defines: Record<string, string | number | undefined>; uniforms: {[p: string]: IUniform}}) {
        material.uniforms.cameraPositionWorld?.value?.copy(this._positionWorld)
        material.uniforms.cameraNearFar?.value?.set(this.near, this.far)
        if (material.uniforms.projection) material.uniforms.projection.value = this.projectionMatrix // todo: rename to projectionMatrix2?
        material.defines.PERSPECTIVE_CAMERA = this.type === 'PerspectiveCamera' ? '1' : '0'
        material.defines.ORTHOGRAPHIC_CAMERA = this.type === 'OrthographicCamera' ? '1' : '0' // todo
        return this
    },

    upgradeCamera: upgradeCamera,

    copy: (superCopy: ICamera['copy']): ICamera['copy'] =>
        function(this: ICamera, camera: ICamera | Camera, recursive?, distanceFromTarget?, worldSpace?, ...args): ICamera {
            if (!camera.isCamera) {
                console.error('ICamera.copy: camera is not a Camera', camera)
                return this
            }
            superCopy.call(this, camera, recursive, ...args)
            // moved to setView in ThreeViewer
            // const worldPos = camera.getWorldPosition(this.position)
            // camera.getWorldQuaternion(this.quaternion)
            // if (this.parent) {
            //     this.position.copy(this.parent.worldToLocal(worldPos))
            //     this.quaternion.premultiply(this.parent.quaternion.clone().invert())
            // }
            if ((<ICamera>camera).target?.isVector3) this.target.copy((<ICamera>camera).target)
            else {
                const minDistance = (this.controls as any)?.minDistance ?? distanceFromTarget ?? 4
                camera.getWorldDirection(this.target).multiplyScalar(minDistance).add(this.getWorldPosition(new Vector3()))
            }


            if (worldSpace) { // default = false
                const worldPos = camera.getWorldPosition(this.position)
                // this.getWorldQuaternion(this.quaternion) // todo: do if autoLookAtTarget is false
                // todo up vector
                if (this.parent) {
                    this.position.copy(this.parent.worldToLocal(worldPos))
                    //     this.quaternion.premultiply(this.parent.quaternion.clone().invert())
                }
            }

            this.updateMatrixWorld(true)
            this.updateProjectionMatrix()
            this.refreshAspect(false)
            this.setDirty()
            return this
        },

    getView: function<T extends ICameraView = CameraView>(this: ICamera, worldSpace = true, _view?: T): T {
        const up = new Vector3()
        this.updateWorldMatrix(true, false)
        const matrix = this.matrixWorld
        up.x = matrix.elements[4]
        up.y = matrix.elements[5]
        up.z = matrix.elements[6]
        up.normalize()
        const view = _view || new CameraView()
        view.name = this.name
        view.position.copy(this.position)
        view.target.copy(this.target)
        view.quaternion.copy(this.quaternion)
        view.zoom = this.zoom
        // view.up.copy(up)
        const parent = this.parent
        if (parent) {
            if (worldSpace) {
                view.position.applyMatrix4(parent.matrixWorld)
                this.getWorldQuaternion(view.quaternion)
                // target, up is already in world space
            } else {
                up.transformDirection(parent.matrixWorld.clone().invert())
                // pos is already in local space
                // target should always be in world space
            }
        }
        view.isWorldSpace = worldSpace
        return view as T
    },

    setView: function<T extends ICameraView = CameraView>(this: ICamera, view: T): void {
        this.position.copy(view.position)
        this.target.copy(view.target) // always in world space
        // this.up.copy(view.up)
        this.quaternion.copy(view.quaternion)
        // a view in world space (getView(true), the default) for a camera under a parent: its position and rotation in
        // the parent's space, as getView made them from
        const parent = this.parent
        if (parent && view.isWorldSpace !== false) {
            parent.updateWorldMatrix(true, false)
            parent.worldToLocal(this.position)
            worldToLocalQuaternion(parent, this.quaternion)
        }
        this.zoom = view.zoom
        lastRotation.delete(this) // set here, also when it is the same: setDirty leaves it
        this.setDirty()
    },

    /**
     * Instantly frames the camera to fit the given objects in the viewport.
     * Computes the bounding box, fitting distance, and sets the camera position and target.
     * The camera direction is preserved — only distance from target changes.
     */
    fitObject: function(this: ICamera, objects: Object3D|Object3D[], distanceMultiplier = 1.5, distanceBounds?: {min?: number, max?: number}): void {
        const arr = Array.isArray(objects) ? objects : [objects]
        if (!arr.length) return
        const bbox = new Box3B().expandByObject(arr[0], false, true)
        for (let i = 1; i < arr.length; i++) {
            bbox.expandByObject(arr[i], false, true)
        }
        const cameraZ = getFittingDistance(this, bbox)
        const center = bbox.getCenter(new Vector3())
        const scale = bbox.getSize(new Vector3())
        if (scale.lengthSq() <= 0) {
            arr[0].getWorldPosition(center)
        }
        const dMin = distanceBounds?.min ?? 0.5
        const dMax = distanceBounds?.max ?? 50.0
        const distance = Math.min(dMax, Math.max(dMin, cameraZ * distanceMultiplier))

        const view = this.getView(true) // world space
        view.target.copy(center)
        const direction = new Vector3().subVectors(view.target, view.position).normalize()
        view.position.copy(direction.multiplyScalar(-distance).add(view.target))
        // face the target here: setDirty does not turn the camera to it while controls without a target are in use
        view.quaternion.setFromRotationMatrix(new Matrix4().lookAt(view.position, view.target, this.up))
        this.setView(view)
    },

    // todo rename to setFromCamera?
    setViewFromCamera: function(this: ICamera, camera: Camera|ICamera, distanceFromTarget?: number, worldSpace = true): void {
        // todo: getView, setView can also be used, do we need copy? as that will copy all the properties
        this.copy(camera, undefined, distanceFromTarget, worldSpace)
    },

    setViewToMain: function(this: ICamera, eventOptions: Omit<ICameraEventMap['setView'], 'camera'|'bubbleToParent'>): void {
        this.dispatchEvent({type: 'setView', ...eventOptions, camera: this, bubbleToParent: true})
    },

    setNearFar(camera: ICamera, near: number, far: number, setDirty: boolean, source?: string) {
        const changed = Math.abs(camera.near - near) + Math.abs(camera.far - far) > 0.001
        camera.near = near
        camera.far = far
        if (setDirty && changed && camera.setDirty) {
            camera.setDirty({change: 'nearFar', source})
            return true
        } else {
            camera.updateProjectionMatrix()
        }
        return false
    },

    defaultMinNear: 0.1,
    defaultMaxFar: 1000,
}

function upgradeCamera(this: ICamera) {
    if (!this.isCamera) {
        console.error('Object is not a camera', this)
        return
    }
    if (this.userData.__cameraSetup) return
    this.userData.__cameraSetup = true
    iObjectCommons.upgradeObject3D.call(this)
    this.copy = iCameraCommons.copy(this.copy)
    if (!this.target) this.target = new Vector3()
    if (!this._positionWorld) this._positionWorld = new Vector3()
    if (!this.refreshTarget) this.refreshTarget = iCameraCommons.refreshTarget
    if (!this.refreshAspect) this.refreshAspect = iCameraCommons.refreshAspect
    if (!this.updateShaderProperties) this.updateShaderProperties = iCameraCommons.updateShaderProperties

    if (!this.activateMain) this.activateMain = iCameraCommons.activateMain
    if (!this.deactivateMain) this.deactivateMain = iCameraCommons.deactivateMain
    if (!this.refreshUi) this.refreshUi = iCameraCommons.refreshUi
    if (!this.setDirty) this.setDirty = iCameraCommons.setDirty
    // if (!this.controlsMode) this.controlsMode = ''

    if (!this.getView) this.getView = iCameraCommons.getView
    if (!this.setView) this.setView = iCameraCommons.setView
    if (!this.fitObject) this.fitObject = iCameraCommons.fitObject
    if (!this.setViewFromCamera) this.setViewFromCamera = iCameraCommons.setViewFromCamera
    if (!this.setViewToMain) this.setViewToMain = iCameraCommons.setViewToMain

    if (!this.setCanvas) this.setCanvas = ()=>notSupported('setCanvas')
    if (!this.setControlsCtor) this.setControlsCtor = ()=>notSupported('setControlsCtor')
    if (!this.removeControlsCtor) this.removeControlsCtor = ()=>notSupported('removeControlsCtor')
    if (!this.refreshCameraControls) this.refreshCameraControls = ()=>notSupported('refreshCameraControls')
    if (!this.setInteractions) this.setInteractions = ()=>notSupported('setInteractions')
    if (!this.dispose) this.dispose = ()=>notSupported('dispose')


    this.assetType = 'camera'
    // todo uiconfig, anything else?
}

function notSupported(n: string) {
    console.warn(`ICamera.${n} is not supported on this object. Please use objects of PerspectiveCamera2 or OrthographicCamera2 classes.`)
}
