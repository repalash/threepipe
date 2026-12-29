import {Event, Matrix4, Mesh, Vector3} from 'three'
import {IMaterial} from '../IMaterial'
import {IEvent, objectHasOwn} from 'ts-browser-helpers'
import {IObject3D, IObject3DEventMap, IObjectSetDirtyOptions} from '../IObject'
import {copyObject3DUserData, copyUserData} from '../../utils/serialization'
import {getPropDesc} from '../../utils/browser-helpers'
import {IGeometry, IGeometryEventMap} from '../IGeometry'
import {Box3B, checkTexMapReference} from '../../three'
import {incrementObjectCloneName, makeIObject3DUiConfig} from './IObjectUi'
import {iGeometryCommons} from '../geometry/iGeometryCommons'
import {iMaterialCommons} from '../material/iMaterialCommons'
import {ILight} from '../light/ILight'
import {ITexture} from '../ITexture'
import {createLineDepthMaterial, createLineGBufferMaterial} from '../../utils/line-material'
import {ThreeViewer} from '../../viewer'

/**
 * Meshes that were disposed and not added to a scene since (`Object3DManager.registerObject` takes them out). They can still
 * be in the scene (`dispose(false)`), and so among the meshes of a material, but do not keep it.
 */
export const disposedMeshes = new WeakSet<IObject3D>()

/** Whether a mesh in the scene other than this one, and not disposed itself, uses a material or a geometry */
function isUsedByOther(resource: IMaterial | IGeometry, mesh: IObject3D): boolean {
    const meshes = resource.appliedMeshes
    if (!meshes) return false
    // the disposed ones go to the end: the first of the others is found at once, also when a large model is disposed in place
    if (meshes.delete(mesh)) meshes.add(mesh)
    for (const other of meshes) if (other !== mesh && !disposedMeshes.has(other)) return true
    return false
}

/**
 * The wrappers of {@link iObjectCommons.dispatchEvent} and its siblings use only `this` and the method they wrap, so
 * one wrapper per wrapped method serves every object (most wrap the same prototype method): an upgraded object holds
 * no closures of its own for them.
 */
function sharedWrapper<T extends(...args: any[]) => any>(cache: WeakMap<T, T>, wrapped: T, make: (wrapped: T) => T): T {
    let w = cache.get(wrapped)
    if (!w) {
        w = make(wrapped)
        cache.set(wrapped, w)
    }
    return w
}
const wrapperCaches = {
    dispatchEvent: new WeakMap<any, any>(),
    clone: new WeakMap<any, any>(),
    copy: new WeakMap<any, any>(),
    toJSON: new WeakMap<any, any>(),
    add: new WeakMap<any, any>(),
    dispose: new WeakMap<any, any>(),
}
/** The wrapper of an object without its own dispose */
const noDispose = () => undefined

/** The key of the accessor caches below for the classes with no accessor of their own (most) */
const noAccessor = {}

/**
 * The material accessors of an object, by the prototype that has a `material` accessor (none for most classes). Not by its
 * descriptor: `Object.getOwnPropertyDescriptor` gives a new one for each call.
 */
const materialDescriptorCache = new WeakMap<object, Record<'currentMaterial'|'material'|'materials', PropertyDescriptor>>()
function materialDescriptors({proto, protoDesc}: ReturnType<typeof getPropDesc>) {
    const key = protoDesc ? proto : noAccessor
    let d = materialDescriptorCache.get(key)
    if (d) return d
    d = {
        currentMaterial: {
            configurable: true,
            enumerable: true,
            get(this: IObject3D) {
                return protoDesc?.get ? protoDesc.get.call(this) : iObjectCommons.getMaterial.call(this)
            },
            set(this: IObject3D, val) {
                iObjectCommons.setMaterial.call(this, val) // this has to be first
                protoDesc?.set?.call(this, val)
            },
        },
        material: {
            configurable: true,
            enumerable: true,
            get(this: IObject3D) {
                return this.forcedOverrideMaterial ?? this.currentMaterial
            },
            set(this: IObject3D, val) {
                if (this.forcedOverrideMaterial) console.warn('IObject3D: Material is being set on an object with forcedOverrideMaterial set')
                this.currentMaterial = val
            },
        },
        materials: {
            configurable: true,
            enumerable: true,
            get: iObjectCommons.getMaterials,
            set: iObjectCommons.setMaterials,
        },
    }
    materialDescriptorCache.set(key, d)
    return d
}

/** The geometry accessor of an object, by the prototype that has a `geometry` accessor, as {@link materialDescriptors} */
const geometryDescriptorCache = new WeakMap<object, PropertyDescriptor>()
function geometryDescriptor({proto, protoDesc}: ReturnType<typeof getPropDesc>) {
    const key = protoDesc ? proto : noAccessor
    let d = geometryDescriptorCache.get(key)
    if (d) return d
    d = {
        configurable: true,
        enumerable: true,
        get(this: IObject3D) {
            return this.forcedOverrideGeometry ?? (protoDesc?.get ? protoDesc.get.call(this) : iObjectCommons.getGeometry.call(this))
        },
        set(this: IObject3D, val) {
            if (this.forcedOverrideGeometry) console.warn('IObject3D: Geometry is being set on an object with forcedOverrideGeometry set')
            iObjectCommons.setGeometry.call(this, val) // this has to be first
            protoDesc?.set?.call(this, val)
        },
    }
    geometryDescriptorCache.set(key, d)
    return d
}

function legacySetMaterial(this: IObject3D, m: IMaterial | IMaterial[] | undefined) {
    const mats = this.material
    console.error('IObject3D: setMaterial is deprecated, use material property directly')
    this.material = m
    return mats
}

function legacySetGeometry(this: IObject3D, geometry: IGeometry) {
    const geom = this.geometry
    console.error('IObject3D: setGeometry is deprecated, use geometry property directly')
    this.geometry = geometry
    return geom
}

export const iObjectCommons = {
    setDirty: function(this: IObject3D, options?: IObjectSetDirtyOptions, ...args: any[]): void {
        if (typeof options === 'string') { // just incase called by decorators
            options = {change: options}
        }
        this.dispatchEvent({bubbleToParent: this.userData?.autoUpdateParent ?? true, object: this, ...options, type: 'objectUpdate', args}) // this sets sceneUpdate in root scene
        if (options?.refreshUi !== false && options?.last !== false && this.refreshUi) this.refreshUi()
        // console.log('object update')
    },

    upgradeObject3D: upgradeObject3D,
    makeUiConfig: makeIObject3DUiConfig,

    autoCenter: function<T extends IObject3D>(this: T, setDirty = true, undo = false): T {
        // todo use bounding sphere?
        if (undo) {
            if (!this.userData.autoCentered || !this.userData._lastCenter) return this
            if (!isFinite(this.userData._lastCenter.lengthSq())) return this
            this.position.add(this.userData._lastCenter)
            delete this.userData.autoCentered
            delete this.userData.isCentered
            delete this.userData._lastCenter
        } else {
            const bb = new Box3B().expandByObject(this, true, true)
            const center = bb.getCenter(new Vector3())
            if (!isFinite(center.lengthSq())) return this
            this.userData._lastCenter = center/* .clone()*/
            this.position.sub(center)
            this.userData.autoCentered = true
            this.userData.isCentered = true
        }
        this.updateMatrix()
        if (setDirty) this.setDirty && this.setDirty({change: 'autoCenter', undo})
        return this
    },

    autoScale: function<T extends IObject3D>(this: T, autoScaleRadius?: number, isCentered?: boolean, setDirty = true, undo = false): T {
        let scale = 1
        if (undo) { // Note - undo only works for quick undo, not for multiple times
            if (!this.userData.autoScaled || !this.userData._lastScaleRadius) return this
            const rad = this.userData.autoScaleRadius || autoScaleRadius || 1
            scale = this.userData._lastScaleRadius / rad
            if (!isFinite(scale)) return this // NaN when radius is 0
            this.userData.autoScaled = true
            this.userData.autoScaleRadius = autoScaleRadius
            delete this.userData._lastScaleRadius
        } else {
            const bbox = new Box3B().expandByObject(this, true, true)
            const radius = bbox.getSize(new Vector3()).length() * 0.5
            if (autoScaleRadius === undefined) {
                autoScaleRadius = this.userData.autoScaleRadius || 1
            }
            scale = autoScaleRadius / radius
            if (!isFinite(scale)) return this // NaN when radius is 0
            this.userData.autoScaled = true
            this.userData.autoScaleRadius = autoScaleRadius
            this.userData._lastScaleRadius = radius
        }

        if (this.userData.pseudoCentered) {
            this.children.forEach(child => {
                child.scale.multiplyScalar(scale)
            })
        } else
            this.scale.multiplyScalar(scale)
        if (isCentered || this.userData.isCentered) this.position.multiplyScalar(scale)

        this.traverse((obj) => {
            const l = obj as any
            if (l.isLight) {
                // Lights that fade with distance work in world units: a point or spot light falls off with
                // distance^decay, so after scaling the object by `scale` it would be 1/scale^decay as bright on its
                // (now nearer) surfaces. Scale the intensity, the cutoff distance and the area light's size with it,
                // so the scene looks the same, only smaller. Directional, ambient and hemisphere lights don't fade.
                if ((l.isPointLight || l.isSpotLight) && l.decay > 0) l.intensity *= Math.pow(scale, l.decay)
                if ((l.isPointLight || l.isSpotLight) && l.distance > 0) l.distance *= scale
                if (l.isRectAreaLight) {
                    l.width *= scale
                    l.height *= scale
                }
                const sc = l.shadow?.camera
                if (sc?.isPerspectiveCamera) {
                    sc.near *= scale
                    sc.far *= scale
                    sc.updateProjectionMatrix()
                }
                if (l.isPointLight || l.isSpotLight || l.isRectAreaLight || sc?.isPerspectiveCamera) obj.setDirty && obj.setDirty()
            }
            if (l.isLight && l.shadow?.camera?.right) {
                l.shadow.camera.right *= scale
                l.shadow.camera.left *= scale
                l.shadow.camera.top *= scale
                l.shadow.camera.bottom *= scale
                obj.setDirty && obj.setDirty()
            }
            if (l.isCamera && l.right) {
                l.right *= scale
                l.left *= scale
                l.top *= scale
                l.bottom *= scale
                obj.setDirty && obj.setDirty()
            }
        })

        if (setDirty) this.setDirty && this.setDirty({change: 'autoScale', undo})

        return this
    },

    pivotToBoundsCenter: function<T extends IObject3D>(this: T, setDirty = true): ()=>void {
        const bb = new Box3B().expandByObject(this, true, true)
        const center = bb.getCenter(new Vector3())
        return iObjectCommons.pivotToPoint.call(this, center, setDirty)
    },

    pivotToPoint: function<T extends IObject3D>(this: T, point: Vector3, setDirty = true, compensateSharedGeometry = true): ()=>void {
        const worldCenter = new Vector3().copy(point)
        const localCenter = new Vector3().copy(worldCenter)

        const worldMatrixInv = new Matrix4().copy(this.matrixWorld).invert()
        const m = this.parent?.matrixWorld
        const parentWorldMatrixInv = new Matrix4()
        if (m !== undefined)
            parentWorldMatrixInv.copy(m).invert()

        // Get the center with respect to the parent
        worldCenter.applyMatrix4(parentWorldMatrixInv)
        const lastPosition = this.position.clone()

        // Apply the new position
        this.position.copy(worldCenter)

        // local center
        localCenter.applyMatrix4(worldMatrixInv).negate()

        // Shift the geometry and compensate other meshes sharing it
        const otherMeshPositions = new Map<IObject3D, Vector3>()
        if (this.geometry) {
            // Adjust positions of other meshes using the same geometry so they stay in place
            const appliedMeshes = compensateSharedGeometry ? this.geometry.appliedMeshes as Set<IObject3D> | undefined : undefined
            if (appliedMeshes) {
                for (const mesh of appliedMeshes) {
                    if (mesh === this) continue
                    otherMeshPositions.set(mesh, mesh.position.clone())
                    mesh.updateMatrix()
                    const offset = new Vector3(-localCenter.x, -localCenter.y, -localCenter.z).applyMatrix4(mesh.matrix)
                    mesh.position.copy(offset)
                    if (setDirty) mesh.setDirty && mesh.setDirty({change: 'pivotToPoint'})
                }
            }
            this.geometry.translate(localCenter.x, localCenter.y, localCenter.z)
        }
        // Add offsets to children
        this.children.forEach((object)=> {
            object.position.add(localCenter)
        })
        if (setDirty) this.setDirty && this.setDirty({change: 'pivotToPoint', undo: false})

        return ()=>{
            // undo
            this.position.copy(lastPosition)
            if (this.geometry) {
                this.geometry.translate(-localCenter.x, -localCenter.y, -localCenter.z)
                // Restore other meshes' positions
                for (const [mesh, pos] of otherMeshPositions) {
                    mesh.position.copy(pos)
                    if (setDirty) mesh.setDirty && mesh.setDirty({change: 'pivotToPoint'})
                }
            }
            this.children.forEach((object)=> {
                object.position.sub(localCenter)
            })
            if (setDirty) this.setDirty && this.setDirty({change: 'pivotToPoint', undo: true})
        }
    },

    traverseModels: function<T extends IObject3D>(this: T, callback: (object: IObject3D) => boolean|void, {
        visible = false,
        widgets = false,
        ...ops
    }): void {
        if (!this.assetType) return
        if (!widgets && this.assetType === 'widget') return
        if (visible && !this.visible) return

        const res = callback(this)
        if (res === false) return

        const children = this.children

        for (let i = 0, l = children.length; i < l; i++) {
            const child = children[ i ]
            if (!child.assetType || !child.traverseModels) continue
            child.traverseModels(callback, {visible, widgets, ...ops})
        }
    },

    eventCallbacks: {
        onAddedToParent: function(this: IObject3D, e: Event): void {
            // added to some parent
            // console.warn('added to parent', this, this.parent, this.objectProcessor, this.parent?.parentRoot ?? this.parent, (this.parent?.parentRoot ?? this.parent)?.objectProcessor)
            const root = this.parent?.parentRoot ?? this.parent
            if (root !== this.parentRoot) {
                this.traverse(o=>{
                    const old = o.parentRoot
                    if (old === root) return
                    o.parentRoot = root
                    o.dispatchEvent({...e, type: 'parentRootChanged', object: o, oldParentRoot: old || undefined, bubbleToParent: false})
                })
            }
            if (!this.objectProcessor && root?.objectProcessor) { // this is added so that when an upgraded(not processed) object is added to the scene, it will be processed by the scene processor
                this.traverse(o=>{
                    o.objectProcessor = root.objectProcessor
                    o.objectProcessor?.processObject(o)
                })
            }
            this.setDirty?.({...e, change: 'addedToParent'})
        },
        onRemovedFromParent: function(this: IObject3D, e: Event): void {
            // removed from some parent
            this.setDirty?.({...e, change: 'removedFromParent'})
            if (this.parentRoot) {
                this.traverse(o=>{
                    const old = o.parentRoot
                    if (!old) return
                    o.parentRoot = undefined
                    o.dispatchEvent({...e, type: 'parentRootChanged', object: o, oldParentRoot: old || undefined, bubbleToParent: false})
                })
            }
        },
        /** The mesh's materials and geometry are disposed with it (if no other mesh uses them) */
        onMeshDispose: function(this: IObject3D): void {
            disposedMeshes.add(this)
            for (const m of this.materials || [<IMaterial> this.material]) if (m && !isUsedByOther(m, this)) m.dispose(false)
            if (this.geometry && !isUsedByOther(this.geometry, this)) this.geometry.dispose(false)
        },
        onGeometryUpdate: function(this: IObject3D, e: IGeometryEventMap['geometryUpdate']&Event<'geometryUpdate'>): void {
            if (!e.bubbleToObject) return
            this.dispatchEvent({bubbleToParent: true, ...e, object: this, geometry: e.geometry})
        },
    },

    initMaterial: function(this: IObject3D): void {
        if (objectHasOwn(this, '_currentMaterial')) return
        this._currentMaterial = null

        const propDesc = getPropDesc(this, 'material')
        const currentMaterial = this.material
        delete this.material
        // the accessors are shared by every object whose class has the same accessor (most have none)
        const descs = materialDescriptors(propDesc)
        Object.defineProperty(this, 'currentMaterial', descs.currentMaterial)
        Object.defineProperty(this, 'material', descs.material)
        Object.defineProperty(this, 'materials', descs.materials)
        // this is called initially in Material manager from process model below, not required here...
        // todo: shouldnt be called from there. maybe check if material is upgraded before
        // if (currentMaterial && !Array.isArray(currentMaterial) && !currentMaterial.assetType) {
        //     console.error('todo: initMaterial: material not upgraded')
        // }
        this.material = currentMaterial


        if (this.isLineSegments2 || this.isLine2 || this.isWireframe) {
            // setup depth, normal, gbuffer
            Object.defineProperty(this, 'customDepthMaterial', {
                configurable: true,
                enumerable: true,
                get: () => {
                    if (this._customDepthMaterial) return this._customDepthMaterial
                    this._customDepthMaterial = createLineDepthMaterial(this as any)
                    return this._customDepthMaterial
                },
                set: (val) => {
                    this._customDepthMaterial = val
                    if (val) val.needsUpdate = true
                    this.setDirty && this.setDirty({change: 'customDepthMaterial'})
                },
            })
            Object.defineProperty(this, 'customGBufferMaterial', {
                configurable: true,
                enumerable: true,
                get: () => {
                    if (this._customGBufferMaterial) return this._customGBufferMaterial
                    this._customGBufferMaterial = createLineGBufferMaterial(this as any)
                    return this._customGBufferMaterial
                },
                set: (val) => {
                    this._customGBufferMaterial = val
                    if (val) val.needsUpdate = true
                    this.setDirty && this.setDirty({change: 'customDepthMaterial'})
                },
            })
            // todo createNormalMaterial
        }


        // Legacy
        if (!(this as any).setMaterial) (this as any).setMaterial = legacySetMaterial
        // Legacy
        // if (this.userData.setMaterial) console.error('userData.setMaterial already defined')
        // this.userData.setMaterial = (m: any)=>{
        //     console.error('userData.setMaterial is deprecated, use setMaterial directly')
        //     this.material = m
        // }

    },

    getMaterial: function(this: IObject3D): IMaterial | IMaterial[] | undefined {
        return this._currentMaterial || undefined
    },
    getMaterials: function(this: IObject3D): IMaterial[] {
        const current = this.currentMaterial
        return !current ? [] : Array.isArray(current) ? [...current] : [current]
    },

    setMaterial: function(this: IObject3D, material: IMaterial | IMaterial[] | undefined) {
        const imats = (Array.isArray(material) ? material : [material]).filter(v=>v)
        if (this.material == imats || imats.length === 1 && this.material === imats[0]) return []
        // todo: check by uuid?

        // Remove old material listeners
        const oldMats = this.material
        const mats = Array.isArray(oldMats) ? [...oldMats] : [oldMats!]

        let removed = []
        const added = []

        for (const mat of mats) {
            if (!mat) continue
            removed.push(mat)
            // if (mat.appliedMeshes) {
            //     mat.appliedMeshes.delete(this)
            //     // if (mat.userData && mat.appliedMeshes?.size === 0 && mat.userData.disposeOnIdle !== false)
            //     mat.dispose(false) // this will dispose textures(if they are idle) if the material is registered in the material manager
            // }
        }

        const materials = []
        for (const mat of imats) {
            // const mat = material?.materialObject
            if (!mat) continue
            if (!mat.assetType) {
                // console.warn('Upgrading Material', mat)
                iMaterialCommons.upgradeMaterial.call(mat)
            }
            if (removed.includes(mat)) removed = removed.filter(m=>m !== mat)
            else added.push(mat)
            materials.push(mat)
            // if (mat && mat.appliedMeshes) {
            //     mat.appliedMeshes.add(this)
            // }
        }

        // todo should these be before or after `materialChanged` event? right now its before, also .material will return the old one since _currentMaterial is old
        for (const mat of removed) {
            mat.dispatchEvent({type: 'removeFromMesh', object: this})
        }
        for (const mat of added) {
            mat.dispatchEvent({type: 'addToMesh', object: this})
            // note - material bubbleToObject is handled in dispatchEvent override in iMaterialCommons
        }

        this._currentMaterial = !materials.length ? null : materials.length !== 1 ? materials : materials[0] || null

        this.dispatchEvent({type: 'materialChanged', material: this._currentMaterial ?? null, oldMaterial: oldMats ?? null, object: this, bubbleToParent: true})
        this.refreshUi && this.refreshUi()
    },
    setMaterials: function(this: IObject3D, materials: IMaterial[]) {
        this.currentMaterial = materials || undefined
    },

    initGeometry: function(this: IObject3D): void {
        this._currentGeometry = null
        const propDesc = getPropDesc(this, 'geometry')
        const currentGeometry = this.geometry
        delete this.geometry
        // shared by every object whose class has the same accessor (most have none)
        Object.defineProperty(this, 'geometry', geometryDescriptor(propDesc))
        this.geometry = currentGeometry

        // Legacy
        if (!(this as any).setGeometry) (this as any).setGeometry = legacySetGeometry
        // Legacy
        // if (this.userData.setGeometry) console.error('userData.setGeometry already defined')
        // this.userData.setGeometry = (g: any)=>{
        //     console.error('userData.setGeometry is deprecated, use setGeometry directly')
        //     this.geometry = g
        // }

    },
    getGeometry: function(this: IObject3D&Mesh): IGeometry | undefined {
        return this._currentGeometry || undefined
    },
    setGeometry: function(this: IObject3D&Mesh, geometry: IGeometry | undefined): void {
        const geom = this.geometry || undefined
        // todo: check by uuid?
        if (geom === geometry) return
        if (geom) {
            this._onGeometryUpdate && geom.removeEventListener('geometryUpdate', this._onGeometryUpdate)
        }
        if (geometry) {
            if (!geometry.assetType) {
                // console.error('Geometry not upgraded')
                iGeometryCommons.upgradeGeometry.call(geometry)
            }
        }
        this._currentGeometry = geometry || null
        if (geometry) {
            this._onGeometryUpdate && geometry.addEventListener('geometryUpdate', this._onGeometryUpdate)
        }
        this.dispatchEvent({type: 'geometryChanged', geometry: geometry ?? null, oldGeometry: geom, bubbleToParent: true, object: this})
        this.refreshUi && this.refreshUi()

    },

    refreshUi: function(this: IObject3D): void {
        if (isUiConfigLazy(this)) return // no UI shows it yet: nothing to refresh
        this.uiConfig?.uiRefresh?.(true, 'postFrame', 1)
    },

    /** @ignore */
    dispatchEvent: (wrapped: IObject3D['dispatchEvent']): IObject3D['dispatchEvent'] => sharedWrapper(wrapperCaches.dispatchEvent, wrapped, superDispatch =>
        function(this: IObject3D, event): void {
            if ((event as IEvent<any>).target && (event as IEvent<any>).target !== this && this.acceptChildEvents === false) return
            if ((event as IObject3DEventMap['objectUpdate']).bubbleToParent || this.userData?.__autoBubbleToParentEvents?.includes(event.type)) {
                // console.log('parent dispatch', e, this.parentRoot, this.parent)
                const pRoot = this.parentRoot || this.parent
                if (this.parentRoot !== this) pRoot?.dispatchEvent(event)
            }
            superDispatch.call(this, event)
        }),
    /** @ignore */
    clone: (wrapped: IObject3D['clone']): IObject3D['clone'] => sharedWrapper(wrapperCaches.clone, wrapped, superClone =>
        function(this: IObject3D, recursive: boolean, ...rest): IObject3D {
            const userData = this.userData
            this.userData = {} // super calls JSON.stringify
            const clone: IObject3D = superClone.call(this, recursive, ...rest)
            this.userData = userData
            copyObject3DUserData(clone.userData, userData) // this will deep copy/clone. For toJSON see iObjectCommons.toJSON
            iObjectCommons.upgradeObject3D.call(clone)
            clone.userData.cloneParent = this.uuid // todo should this be serialized? add to userdata types?
            if (this._sChildren) {
                if (recursive) {
                    clone._sChildren = []
                    for (const c of this._sChildren) {
                        if (!c) continue
                        let cClone
                        if (this.children.includes(c as any)) {
                            const ind = this.children.indexOf(c as any)
                            cClone = clone.children[ind] as IObject3D
                        } else
                            cClone = c.clone(true) as IObject3D
                        clone._sChildren.push(cClone)
                    }
                } else {
                    clone._sChildren = [...this._sChildren]
                }
            }
            return clone
        }),
    /** @ignore */
    copy: (wrapped: IObject3D['copy']): IObject3D['copy'] => sharedWrapper(wrapperCaches.copy, wrapped, superCopy =>
        function(this: IObject3D, source: IObject3D, ...args): IObject3D {
            const lightTarget = this.isLight ? (this as ILight).target : null

            const userData = source.userData
            source.userData = {}

            const selfUserData = this.userData
            superCopy.call(this, source, ...args)
            this.userData = selfUserData

            source.userData = userData
            copyObject3DUserData(this.userData, source.userData) // for toJSON see iObjectCommons.toJSON

            if (lightTarget && (this as ILight).target) { // For eg DirectionalLight2
                lightTarget.position.copy((this as ILight).target!.position)
                lightTarget.updateMatrixWorld()
                ;(this as ILight).target = lightTarget // because t is a child and because of UI.
            }

            return this
        }),
    /**
     * Wraps `toJSON` so that the userData keys that start with `__` (runtime state, like `__isMainCamera`) are not
     * saved, at every depth, like on clone. The keys that start with `_` are saved in JSON (they are left out only in
     * glTF, see `GLTFWriter2`). See {@link IObject3D.userData}.
     *
     * During the original `toJSON`, `userData` is replaced with the copy from {@link copyUserData}, so every part of
     * the output that comes from `userData` has no `__` keys: `object.userData` from three.js `Object3D.toJSON`, and
     * `userData` from `@serialize` (like in `PerspectiveCamera2`). Children are saved through their own `toJSON`.
     * The object keeps its `userData` object.
     */
    toJSON: (wrapped: IObject3D['toJSON']): IObject3D['toJSON'] => sharedWrapper(wrapperCaches.toJSON, wrapped, superToJSON =>
        function(this: IObject3D, ...args): any {
            const userData = this.userData
            this.userData = copyUserData({}, userData)
            try {
                return superToJSON.call(this, ...args)
            } finally {
                this.userData = userData
            }
        }),
    /** @ignore */
    add: (wrapped: IObject3D['add']): IObject3D['add'] => sharedWrapper(wrapperCaches.add, wrapped, superAdd =>
        function(this: IObject3D, ...args): IObject3D {
            if (this.autoUpgradeChildren !== false) {
                for (const a of args) {
                    iObjectCommons.upgradeObject3D.call(a)
                }
            }
            return superAdd.call(this, ...args)
        }),
    /** @ignore */
    dispose: (wrapped?: IObject3D['dispose']) => sharedWrapper<any>(wrapperCaches.dispose, wrapped ?? noDispose, (inner: any) => {
        const superDispose = inner === noDispose ? undefined : inner
        return function(this: IObject3D, removeFromParent = true): any {
            if (removeFromParent && this.parent) {
                this.removeFromParent()
                delete this.parentRoot
            }

            this.dispatchEvent({type: 'dispose', bubbleToParent: false})

            // if (this.__disposed) {
            //     console.warn('Object already disposed', this)
            //     return
            // }
            // this.__disposed = true

            for (const c of [...this.children]) c?.dispose && c.dispose(false) // not removing the children from parent to preserve hierarchy
            // this.children = []

            // this.uiConfig?.dispose?.() // todo: make uiConfig.dispose

            superDispose && superDispose.call(this)
            return this
        }
    }),

    getMapsForObject3D: function(this: IObject3D): Map<string, ITexture> {
        const maps = new Map<string, ITexture>()
        // @ts-expect-error todo add type
        for (const prop of this.constructor?.MapProperties || object3DTextureProperties) {
            checkTexMapReference(prop, this, maps)
        }
        if (this.isScene) {
            for (const prop of sceneTextureProperties) {
                checkTexMapReference(prop, this, maps)
            }
        }
        // todo userdata properties
        return maps
    },

    deleteObject: async(object: IObject3D, e?: any)=>{ // e is supposed to be mouse or keyboard event from ui interaction
        const res =
            e?.shiftKey ? true :
                await ThreeViewer.Dialog.confirm('Delete Object: Are you sure you want to delete this object?')
        if (!res) return
        const parent = object.parent
        object.dispose && object.dispose(true)
        return ()=>{ // undo
            if (parent) parent.add(object)
        }
    },
    duplicateObject: async(object: IObject3D, e?: any)=>{ // e is supposed to be mouse or keyboard event from ui interaction
        const parent = object.parent
        const clone = object.clone(true) as IObject3D
        incrementObjectCloneName(object, clone)
        const select = e ? !e.shiftKey : false
        return {
            action: ()=>{
                if (parent && !clone.parent)
                    parent.add(clone) // todo same index?
                select && clone.dispatchEvent({type: 'select', value: clone, object: clone, ui: !!e, bubbleToParent: true, trackUndo: false})
            },
            undo: ()=>{
                if (clone.parent === parent)
                    clone.removeFromParent()
            },
        }
    },
}

/**
 * Filters a selection array to only the topmost ancestors.
 * If both a parent and its child are selected, only the parent is kept.
 * This prevents double-processing in batch operations (duplicate, delete, copy, cut, hide).
 */
export function filterTopmostAncestors(objects: IObject3D[]): IObject3D[] {
    const set = new Set(objects)
    return objects.filter(obj => {
        let parent = obj.parent as IObject3D | null
        while (parent) {
            if (set.has(parent)) return false
            parent = parent.parent as IObject3D | null
        }
        return true
    })
}

/**
 * Batch delete multiple objects. Always shows a confirmation dialog.
 * Returns {undo, redo} for undo manager integration, or undefined if cancelled.
 */
export async function deleteObjects(objects: IObject3D[]): Promise<{undo: () => void, redo: () => void} | undefined> {
    const filtered = filterTopmostAncestors(objects)
    if (!filtered.length) return undefined

    const names = filtered.map(o => o.name || o.uuid.slice(0, 8)).join(', ')
    const res = await ThreeViewer.Dialog.confirm(`Delete ${filtered.length} object${filtered.length > 1 ? 's' : ''}: ${names}?`)
    if (!res) return undefined

    const parentMap = new Map<IObject3D, IObject3D | null>()
    for (const obj of filtered) parentMap.set(obj, obj.parent as IObject3D | null)

    // execute
    for (const obj of filtered) obj.dispose && obj.dispose(true)

    return {
        undo: () => {
            for (const obj of filtered) {
                const parent = parentMap.get(obj)
                if (parent) parent.add(obj)
            }
        },
        redo: () => {
            for (const obj of filtered) obj.dispose && obj.dispose(true)
        },
    }
}

/**
 * Batch duplicate multiple objects. Clones each, adds to same parent.
 * Returns the clones array and {undo, redo} for undo manager integration.
 */
export function duplicateObjects(objects: IObject3D[]): {clones: IObject3D[], undo: () => void, redo: () => void} {
    const filtered = filterTopmostAncestors(objects)
    const clones: IObject3D[] = []
    const parentMap = new Map<IObject3D, IObject3D | null>()

    for (const obj of filtered) {
        const clone = obj.clone(true) as IObject3D
        incrementObjectCloneName(obj, clone)
        parentMap.set(clone, obj.parent as IObject3D | null)
        clones.push(clone)
    }

    // execute — add clones to scene
    for (const clone of clones) {
        const parent = parentMap.get(clone)
        if (parent && !clone.parent) parent.add(clone)
    }

    return {
        clones,
        undo: () => {
            for (const clone of clones) clone.removeFromParent()
        },
        redo: () => {
            for (const clone of clones) {
                const parent = parentMap.get(clone)
                if (parent && !clone.parent) parent.add(clone)
            }
        },
    }
}

export const sceneTextureProperties: Set<string> = new Set<string>([
    'environmentMap',
    'background',
])

export const object3DTextureProperties: Set<string> = new Set<string>([])

/**
 * Converts three.js Object3D to IObject3D, setup object events, adds utility methods, and runs objectProcessor.
 * @param parent
 */
/**
 * The uiConfig of an upgraded object until something reads it: the read builds it ({@link iObjectCommons.makeUiConfig})
 * and it becomes a plain property; a write sets it. One shared descriptor for every object.
 */
const lazyUiConfig: PropertyDescriptor = {
    configurable: true,
    enumerable: false,
    get(this: IObject3D) {
        // a plain property first: makeUiConfig reads uiConfig (undefined: build) and sets it
        Object.defineProperty(this, 'uiConfig', {value: undefined, writable: true, configurable: true, enumerable: true})
        return iObjectCommons.makeUiConfig.call(this)
    },
    set(this: IObject3D, value) {
        Object.defineProperty(this, 'uiConfig', {value, writable: true, configurable: true, enumerable: true})
    },
}

/** Whether an object's uiConfig was not built yet (see lazyUiConfig) */
function isUiConfigLazy(o: IObject3D) {
    const d = Object.getOwnPropertyDescriptor(o, 'uiConfig')
    return !!d && d.get === lazyUiConfig.get
}

const legacyModelObject: PropertyDescriptor = {
    get(this: IObject3D) {
        console.error('IObject3D: modelObject is deprecated, use object directly')
        return this
    },
}

function upgradeObject3D(this: IObject3D, parent?: IObject3D|undefined/* , objectProcessor?: IObjectProcessor*/): IObject3D {
    if (!this) return this
    if (!this.userData) this.userData = {}
    // this.userData.uuid = this.uuid

    // not checking assetType but custom var __objectSetup because its required in types sometimes, check PerspectiveCamera2
    // if (this.assetType) return this
    if (this.__objectSetup) {
        // this.objectProcessor?.processObject(this)
        return this
    }
    this.__objectSetup = true

    if (!this.objectExtensions) this.objectExtensions = []

    if (!this.userData.__autoBubbleToParentEvents) this.userData.__autoBubbleToParentEvents = ['select']
    // Event bubbling. todo: set bubbleToParent in these events when dispatched from child and remove from here?

    if (this.isLight) this.assetType = 'light'
    else if (this.isCamera) this.assetType = 'camera'
    else if (this.isWidget) this.assetType = 'widget'
    else this.assetType = 'model'

    if (parent) this.parentRoot = parent.parentRoot || parent

    // const oldFunctions = {
    //     dispatchEvent: this.dispatchEvent,
    //     clone: this.clone,
    //     copy: this.copy,
    //     add: this.add,
    //     dispose: this.dispose,
    // }
    // this.addEventListener('dispose', () => Object.assign(this, oldFunctions)) // todo: is this required?

    // typed because of type-checking
    this.dispatchEvent = iObjectCommons.dispatchEvent(this.dispatchEvent)
    this.dispose = iObjectCommons.dispose(this.dispose)
    this.clone = iObjectCommons.clone(this.clone)
    this.copy = iObjectCommons.copy(this.copy)
    this.toJSON = iObjectCommons.toJSON(this.toJSON)
    this.add = iObjectCommons.add(this.add)

    if (!this.setDirty) this.setDirty = iObjectCommons.setDirty
    if (!this.refreshUi) this.refreshUi = iObjectCommons.refreshUi
    // shared, called on the object (obj.autoScale()): not bound to it, which would make 5 functions per object
    if (!this.autoScale) this.autoScale = iObjectCommons.autoScale
    if (!this.autoCenter) this.autoCenter = iObjectCommons.autoCenter
    if (!this.pivotToBoundsCenter) this.pivotToBoundsCenter = iObjectCommons.pivotToBoundsCenter
    if (!this.pivotToPoint) this.pivotToPoint = iObjectCommons.pivotToPoint
    if (!this.traverseModels) this.traverseModels = iObjectCommons.traverseModels

    // fired from Object3D.js
    this.addEventListener('added', iObjectCommons.eventCallbacks.onAddedToParent)
    this.addEventListener('removed', iObjectCommons.eventCallbacks.onRemovedFromParent)

    // this.addEventListener('dispose', ()=>{
    //     this.removeEventListener('added', iObjectCommons.eventCallbacks.onAddedToParent)
    //     this.removeEventListener('removed', iObjectCommons.eventCallbacks.onRemovedFromParent)
    // })

    if (this.isLineSegments2 || this.isLine2) {
        this.isMesh = true // required for shadows etc
    }
    if ((this.isMesh || this.isLine) && !this.__meshSetup) {
        this.__meshSetup = true

        // todo move this to object3dmanager and remove
        this._onGeometryUpdate = (e) => iObjectCommons.eventCallbacks.onGeometryUpdate.call(this, e)

        // Material, Geometry prop init
        iObjectCommons.initMaterial.call(this)
        iObjectCommons.initGeometry.call(this)

        // from GLTFObject3DExtrasExtension
        if (!this.userData.__keepShadowDef) {
            const mat = Array.isArray(this.material) ? this.material[0] : this.material
            this.castShadow = !mat || !mat.transparent && !mat.transmission
            this.receiveShadow = true
            this.userData.__keepShadowDef = true
        }

        this.addEventListener('dispose', iObjectCommons.eventCallbacks.onMeshDispose)
        /*
        this.addEventListener('dispose', ()=>{

            // if (this.material) {
            //     // const oldMats = Array.isArray(this.material) ? [...(this.material as IMaterial[])] : [this.material!]
            //     this.material = undefined // this will dispose material if not used by other meshes
            //     // delete this.material
            //     // for (const oldMat of oldMats) {
            //     //     if (oldMat && oldMat.userData && oldMat.appliedMeshes?.size === 0 && oldMat.userData.disposeOnIdle !== false) oldMat.dispose()
            //     // }
            // }
            // if (this.geometry) {
            //     // const oldGeom = this.geometry
            //     this.geometry = undefined // this will dispose geometry if not used by other meshes
            //     // delete this.geometry
            //     // if (oldGeom && oldGeom.userData && oldGeom.appliedMeshes?.size === 0 && oldGeom.userData.disposeOnIdle !== false) oldGeom.dispose()
            // }
            //
            // delete this._onGeometryUpdate
        })
        */

    }

    if (!this.uiConfig && (this.assetType === 'model' || this.assetType === 'camera')) {
        // todo: lights/other types?
        // built on first read (a UI showing the object): most objects of a big scene never show one, and a uiConfig
        // is about 2.5 KB. refreshUi skips an object whose uiConfig was not built yet.
        Object.defineProperty(this, 'uiConfig', lazyUiConfig)
    }

    // todo: serialization?

    if (this.autoUpgradeChildren !== false) {
        const children = [...this.children]
        for (const c of children) upgradeObject3D.call(c, this/* , objectProcessor*/)
    }

    // region Legacy

    // eslint-disable-next-line deprecation/deprecation
    !(this as any).modelObject && Object.defineProperty(this, 'modelObject', legacyModelObject)

    // endregion

    // this.objectProcessor?.processObject(this)

    return this
}
