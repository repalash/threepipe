import type {ICamera, IObject3D, PickingPlugin, ThreeViewer, UiObjectConfig} from 'threepipe'
import {Vector3} from 'threepipe'
import type {AgentHelperDoc, AgentHelperFn} from 'uiconfig.js/agent'

/** An image as a helper returns it: uiconfig.js's agent renderer gives it to the agent as an image */
export interface AgentImage {
    type: 'image'
    data: string
    mimeType: string
}

/** A helper this plugin adds to the agent renderer: its doc and its function */
export interface ThreepipeAgentHelper {
    doc: AgentHelperDoc
    fn: AgentHelperFn
}

const num = (n: number) => typeof n === 'number' && Number.isFinite(n) ? Number(n.toPrecision(5)) : n
const vec = (v: Vector3) => [v.x, v.y, v.z].map(num)
const toVec = (v: unknown, name: string): Vector3 => {
    if (Array.isArray(v) && v.length === 3 && v.every(n => typeof n === 'number' && Number.isFinite(n))) return new Vector3(v[0], v[1], v[2])
    throw new Error(`${name}: give [x, y, z]`)
}

/** The scene's objects under `root`, one line each, indented by depth: name (type) · id · material(s) */
export function sceneOutline(root: IObject3D, depth = 3, limit = 200): string {
    const lines: string[] = []
    let count = 0
    const go = (o: IObject3D, d: number) => {
        for (const c of o.children as IObject3D[]) {
            if (count++ >= limit) return
            const mats = ([] as any[]).concat(c.material ?? []).filter(Boolean)
            const mat = mats.length ? ' · ' + mats.map((m: any) => `${m.type}${m.name ? ' "' + m.name + '"' : ''}`).join(', ') : ''
            const hidden = c.visible === false ? ' (hidden)' : ''
            lines.push(`${'  '.repeat(d)}${c.name ? JSON.stringify(c.name) : '(no name)'} (${c.type}) · ${c.uuid.slice(0, 8)}${mat}${hidden}` +
                (d + 1 >= depth && c.children.length ? ` · ${c.children.length} children` : ''))
            if (d + 1 < depth) go(c, d + 1)
        }
    }
    go(root, 0)
    if (count > limit) lines.push(`… ${count - limit}+ more (give a smaller depth)`)
    return lines.length ? lines.join('\n') : '(empty)'
}

/** The object whose name or id (its uuid, or the first 8 characters of it, as {@link sceneOutline} shows it) is `key` */
export function findObject(root: IObject3D, key: string): IObject3D | undefined {
    let found: IObject3D | undefined
    root.traverse((o: any) => {
        if (found) return
        if (o !== root && (o.uuid === key || o.uuid.startsWith(key) && key.length >= 8 || o.name === key)) found = o
    })
    return found
}

/** The camera's state as plain values */
export function cameraState(camera: ICamera): Record<string, unknown> {
    const c = camera as any
    return {
        type: camera.type,
        position: vec(camera.position),
        target: vec(camera.target),
        ...camera.isPerspectiveCamera ? {fov: num(c.fov)} : {},
        zoom: num(camera.zoom),
        near: num(c.near),
        far: num(c.far),
    }
}

/** Records an undo step as the agent's (the agent renderer's `recordStep`) */
export type RecordAgentStep = (step: {label: string, undo: () => unknown, redo: () => unknown}) => void

/** How long render() waits without a frame before it gives up (a slow progressive render still draws frames) */
const RENDER_STALL_S = 10
const HIDDEN = 'the page draws no frames: it is hidden (a background tab or a closed card) or busy. Ask the person to show the app, then render again.'

/**
 * The threepipe helpers: render, scene, select, load and camera. `viewer` is read on each call, so the helpers can be
 * added before the plugin is added to a viewer. `recordStep` records their undo steps (the camera's) as the agent's, so
 * they are the agent's in its history and in the undo step of the script that called them; without it they go to the
 * viewer's undo manager as they are.
 */
export function threepipeHelpers(getViewer: () => ThreeViewer | undefined, recordStep?: RecordAgentStep): ThreepipeAgentHelper[] {
    const need = () => {
        const v = getViewer()
        if (!v) throw new Error('the viewer is not ready yet')
        return v
    }
    return [{
        doc: {
            name: 'render',
            signature: 'render(maxSize = 1024, format = "jpeg", selection = false): image',
            description: `What the viewer shows now, as an image at most maxSize pixels on its long side (format: jpeg, png or webp), without the selection's box (selection: true keeps it). It waits until the frame has settled (progressive rendering). A page that is hidden (a background tab, a closed card) draws no frames: render() then fails at once, or after ${RENDER_STALL_S} s without a frame, and says so.`,
        },
        fn: async(maxSize = 1024, format = 'jpeg', selection = false) => {
            const viewer = need()
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') throw new Error(HIDDEN)
            const mimeType = 'image/' + (format === 'png' || format === 'webp' ? format : 'jpeg')
            // the selection's box is the editor's, not the scene's
            const picking = selection ? undefined : viewer.getPlugin<PickingPlugin>('PickingPlugin')
            const widget = picking?.widgetEnabled
            if (picking && widget) picking.widgetEnabled = false
            // the snapshot waits for the frame to settle, which takes many frames; it fails only when the frames stop
            let last = Date.now(), timer: ReturnType<typeof setInterval> | undefined
            const onFrame = () => { last = Date.now() }
            viewer.addEventListener('postFrame', onFrame)
            try {
                const stalled = new Promise<never>((_, reject) => {
                    timer = setInterval(() => {
                        if (Date.now() - last > RENDER_STALL_S * 1000) reject(new Error(`no frame in ${RENDER_STALL_S} s: ${HIDDEN}`))
                    }, 500)
                })
                const blob = await Promise.race([viewer.getScreenshotBlob({mimeType, quality: 90}), stalled])
                if (!blob) throw new Error('the canvas gave no image')
                return await imageOf(blob, mimeType, maxSize)
            } finally {
                clearInterval(timer)
                viewer.removeEventListener('postFrame', onFrame)
                if (picking && widget) picking.widgetEnabled = true
            }
        },
    }, {
        doc: {
            name: 'scene',
            signature: 'scene(depth = 3): string',
            description: 'The objects in the scene, one per line: name (type) · id · materials. An id or a name goes to select() and camera().',
        },
        fn: (depth = 3) => sceneOutline(need().scene.modelRoot, Math.max(1, Number(depth) || 3)),
    }, {
        doc: {
            name: 'select',
            signature: 'select(nameOrId?: string): string',
            description: 'Selects an object (by its name or id from scene()), so its settings, and its material\'s, show in the settings (it says in which folder); none to clear the selection.',
        },
        fn: (key?: string) => {
            const viewer = need()
            const picking = viewer.getPlugin<PickingPlugin>('PickingPlugin')
            if (!picking) throw new Error('this app has no PickingPlugin, so nothing can be selected')
            if (!key) {
                picking.setSelectedObject(undefined)
                return 'Nothing is selected.'
            }
            const obj = findObject(viewer.scene.modelRoot, String(key))
            if (!obj) throw new Error(`no object named or with the id "${key}": see scene()`)
            picking.setSelectedObject(obj)
            const label = !picking.selectionUi ? SELECTION : typeof picking.uiConfig?.label === 'string' ? picking.uiConfig.label : 'Picker'
            return `Selected ${obj.name ? JSON.stringify(obj.name) : obj.uuid.slice(0, 8)} (${obj.type}). Its settings, and its material's, are in the "${label}" folder: outline("${label.toLowerCase()}", 3).`
        },
    }, {
        doc: {
            name: 'add',
            signature: 'add(object: Object3D, parent?: string): string',
            description: 'Adds an object a script made with THREE (a mesh: new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.PhysicalMaterial({color: "#ff0000"})), a light, a group) to the scene, or into a parent named in scene(), as one undo step. Answers with the scene.',
        },
        fn: (object: any, parentKey?: string) => {
            const viewer = need()
            if (!object?.isObject3D) throw new Error('add(object): give an object made with THREE (a Mesh, a light, a Group)')
            const parent = parentKey ? findObject(viewer.scene.modelRoot, String(parentKey)) : undefined
            if (parentKey && !parent) throw new Error(`no object named or with the id "${parentKey}": see scene()`)
            const put = () => {
                if (parent) parent.add(object)
                else viewer.scene.addObject(object)
                viewer.scene.setDirty({refreshScene: true})
            }
            const take = () => {
                object.removeFromParent()
                viewer.scene.setDirty({refreshScene: true})
            }
            put()
            const name = object.name ? JSON.stringify(object.name) : object.type
            ;(recordStep ?? recordOn(viewer))({label: `add ${name}`, undo: take, redo: put})
            return sceneOutline(viewer.scene.modelRoot, 3)
        },
    }, {
        doc: {
            name: 'remove',
            signature: 'remove(nameOrId: string): string',
            description: 'Removes an object (by its name or id from scene()) from the scene, as one undo step: undo() puts it back where it was. Answers with the scene.',
        },
        fn: (key: string) => {
            const viewer = need()
            const object = findObject(viewer.scene.modelRoot, String(key ?? ''))
            if (!object) throw new Error(`no object named or with the id "${key}": see scene()`)
            const parent = object.parent
            if (!parent) throw new Error(`"${key}" is not in the scene`)
            const index = parent.children.indexOf(object)
            const take = () => {
                object.removeFromParent()
                viewer.scene.setDirty({refreshScene: true})
            }
            const put = () => {
                parent.add(object)
                // back at its place among its siblings
                const i = parent.children.indexOf(object)
                if (i !== index && index >= 0 && index < parent.children.length) {
                    parent.children.splice(i, 1)
                    parent.children.splice(index, 0, object)
                }
                viewer.scene.setDirty({refreshScene: true})
            }
            take()
            const name = object.name ? JSON.stringify(object.name) : object.type
            ;(recordStep ?? recordOn(viewer))({label: `remove ${name}`, undo: put, redo: take})
            return sceneOutline(viewer.scene.modelRoot, 3)
        },
    }, {
        doc: {
            name: 'load',
            signature: 'load(url: string, options?: {clear?: boolean, autoScale?: boolean, autoCenter?: boolean}): string',
            description: 'Loads a model, a material, an environment map or a scene file from a URL into the scene (clear: remove the models first). Answers with the scene.',
        },
        fn: async(url: string, options: {clear?: boolean, autoScale?: boolean, autoCenter?: boolean} = {}) => {
            const viewer = need()
            if (typeof url !== 'string' || !url) throw new Error('load(url): give a URL')
            const res = await viewer.load(url, {
                clearSceneObjects: !!options.clear,
                autoScale: options.autoScale ?? true,
                autoCenter: options.autoCenter ?? true,
            })
            if (!res) throw new Error(`nothing loaded from ${url}`)
            return `Loaded ${(res as any).name || (res as any).type || url}.\n` + sceneOutline(viewer.scene.modelRoot, 2)
        },
    }, {
        doc: {
            name: 'camera',
            signature: 'camera(set?: {position?: [x, y, z], target?: [x, y, z], fov?: number, zoom?: number, fit?: boolean}): object',
            description: 'The main camera: without arguments, its type, position, target, fov (perspective), zoom, near and far. With values, sets them (fit: frame the whole scene) as one undo step, and answers with the new state.',
        },
        // reading answers at once (no await needed in a script); setting answers a promise
        fn: (set?: {position?: unknown, target?: unknown, fov?: unknown, zoom?: unknown, fit?: boolean}) => {
            const viewer = need()
            if (!set || typeof set !== 'object') return cameraState(viewer.scene.mainCamera)
            return setCamera(viewer, set, recordStep)
        },
    }]
}

const SELECTION = 'Selection'

/**
 * The settings of the selected object, its geometry and its materials, for the agent: in an app that shows them in a place of its own
 * (`PickingPlugin.selectionUi` off, as the tweakpane-editor's inspector does), they are in no plugin's settings.
 */
export function selectionConfig(viewer: () => ThreeViewer | undefined): UiObjectConfig {
    const picking = () => viewer()?.getPlugin<PickingPlugin>('PickingPlugin')
    return {
        type: 'folder', label: SELECTION,
        hidden: () => !picking() || picking()!.selectionUi,
        children: [() => {
            const o = picking()?.getSelectedObject() as Partial<IObject3D> | undefined
            return o ? [o, o.geometry, ...[o.material].flat()].map(x => x?.uiConfig).filter((c): c is UiObjectConfig => !!c) : []
        }],
    }
}

/** Records an undo step on the viewer's undo manager, for helpers used without the plugin's agent */
function recordOn(viewer: ThreeViewer): RecordAgentStep {
    return step => viewer.getPlugin<any>('UndoManagerPlugin')?.undoManager?.record(step)
}

/** Sets the main camera's values as one undo step (`recordStep`, else the viewer's undo manager), and answers with its state */
export async function setCamera(viewer: ThreeViewer, set: {position?: unknown, target?: unknown, fov?: unknown, zoom?: unknown, fit?: boolean}, recordStep?: RecordAgentStep) {
    const camera = viewer.scene.mainCamera
    // every value is checked before anything changes
    const position = set.position !== undefined ? toVec(set.position, 'position') : undefined
    const target = set.target !== undefined ? toVec(set.target, 'target') : undefined
    const fov = set.fov !== undefined ? Number(set.fov) : undefined
    if (fov !== undefined) {
        if (!camera.isPerspectiveCamera) throw new Error(`fov: the camera is a ${camera.type}; set zoom`)
        if (!(fov > 0 && fov < 180)) throw new Error('fov: a number of degrees between 0 and 180')
    }
    const zoom = set.zoom !== undefined ? Number(set.zoom) : undefined
    if (zoom !== undefined && !(zoom > 0)) throw new Error('zoom: a number above 0')
    // The camera's view (position, target, rotation and zoom, as camera views keep them) and the fov: the rotation too,
    // since with controls that don't face the target (first person, pointer lock) setDirty doesn't turn the camera
    const snapshot = () => ({view: camera.getView(true), fov: (camera as any).fov as number | undefined})
    const before = snapshot()
    // before the fit: how far off the camera has to be comes from its fov
    if (fov !== undefined) {
        (camera as any).fov = fov
        camera.setDirty()
    }
    if (set.fit) await viewer.fitToView(undefined, 1, 0)
    if (position) camera.position.copy(position)
    if (target) camera.target.copy(target)
    if (zoom !== undefined) camera.zoom = zoom
    camera.setDirty()
    const after = snapshot()
    const apply = (s: typeof before) => {
        if (camera.isPerspectiveCamera && s.fov !== undefined) (camera as any).fov = s.fov
        camera.setView(s.view) // sets position, target, rotation and zoom, then setDirty
    }
    ;(recordStep ?? recordOn(viewer))({label: 'camera', undo: () => apply(before), redo: () => apply(after)})
    return cameraState(camera)
}

/** An image block from a blob, scaled down to at most `maxSize` pixels on its long side */
export async function imageOf(blob: Blob, mimeType: string, maxSize = 1024): Promise<AgentImage> {
    let out = blob
    const size = Math.max(16, Math.round(Number(maxSize) || 1024))
    if (typeof createImageBitmap === 'function' && typeof document !== 'undefined') {
        const bitmap = await createImageBitmap(blob)
        const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height))
        if (scale < 1) {
            const canvas = document.createElement('canvas')
            canvas.width = Math.max(1, Math.round(bitmap.width * scale))
            canvas.height = Math.max(1, Math.round(bitmap.height * scale))
            canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
            out = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('could not scale the image')), mimeType, 0.9))
        }
        bitmap.close()
    }
    const bytes = new Uint8Array(await out.arrayBuffer())
    let bin = ''
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return {type: 'image', data: btoa(bin), mimeType: out.type || mimeType}
}
