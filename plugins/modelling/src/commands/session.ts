/**
 * Session commands: `camera`, `capture`, `inspect`, `measure`, `undo`, `redo`, `checkpoint`,
 * `selftest`, `export`, `help`.
 *
 * These are the ones that make a session *steerable*. The SU-152 report's own conclusion was that
 * its limitations "were not computational but methodological" - no reference calibration, no
 * repeatable views, no clearance checks. Those are commands, not algorithms, and they live here.
 */

import {
    Box3, Box3B, Color, getFittingDistance, ICamera, iCameraCommons, IObject3D, OrthographicCamera2, PerspectiveCamera2, ThreeViewer,
    Vector3,
} from 'threepipe'
import {bakeGeometry, measureMesh, MeshData} from '@threepipe/mesh-kernel'
import {summariseMeasure} from './checks'
import {CommandContext, CommandDefinition, S, schema} from './types'
import {meshBounds, readTargets, readVec3, Vec3Tuple} from './params'
import {ModellingEntry} from '../document'

/**
 * Point the camera and bring everything that depends on its orientation up to date.
 *
 * Setting `position` and `target` alone is not enough: the camera's quaternion still points the old
 * way until something calls `lookAt`, and `RootScene.refreshActiveCameraNearFar` derives the near
 * and far planes from `getWorldDirection()`. Skip this and the first frame after a camera move is
 * rendered with clipping planes computed for where the camera used to be looking - which, for a big
 * move, clips the whole model away and returns a blank capture.
 */
export function applyCamera(
    viewer: ThreeViewer, position: Vector3 | null, target: Vector3,
): number | null {
    const camera = viewer.scene.mainCamera
    if (position) camera.position.copy(position)
    camera.target.copy(target)
    camera.lookAt(target)
    camera.updateMatrixWorld(true)
    const raised = ensureFarPlane(viewer)
    camera.setDirty?.()
    viewer.scene.refreshActiveCameraNearFar()
    viewer.setDirty()
    return raised
}

/**
 * Make sure the far plane reaches the far side of the model from where the camera now is.
 *
 * threepipe derives near and far from the scene bounds, but clamps far at the camera's `maxFarPlane`
 * (`iCameraCommons.defaultMaxFar`, 1000 units, when unset) - `RootScene.refreshActiveCameraNearFar`.
 * Put the camera more than that from a model, as a view of anything tall from a realistic distance
 * does, and every fragment is clipped: the capture comes back blank, with no error. When the model's
 * farthest corner is beyond the limit this raises the camera's own `maxFarPlane` - threepipe's knob
 * for exactly this - to reach it, and returns the new value; otherwise it returns null.
 */
function ensureFarPlane(viewer: ThreeViewer): number | null {
    const camera = viewer.scene.mainCamera as ICamera & {maxFarPlane?: number}
    const box = new Box3B().expandByObject(viewer.scene.modelRoot as never, false, true)
    if (box.isEmpty()) return null
    const eye = camera.getWorldPosition(new Vector3())
    let farthest = 0
    for (let i = 0; i < 8; i++) {
        const c = new Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y,
            i & 4 ? box.max.z : box.min.z)
        farthest = Math.max(farthest, c.distanceTo(eye))
    }
    const limit = camera.maxFarPlane ?? iCameraCommons.defaultMaxFar
    if (farthest <= limit) return null
    // Rounded up, so a camera that moves a little further does not raise it again every time.
    const raised = Math.ceil(farthest * 1.25 / 100) * 100
    camera.maxFarPlane = raised
    return raised
}

/** Named orientations, as unit directions from the target towards the camera. */
export const STANDARD_VIEWS: Record<string, Vec3Tuple> = {
    front: [0, 0, 1],
    back: [0, 0, -1],
    right: [1, 0, 0],
    left: [-1, 0, 0],
    top: [0, 1, 0],
    bottom: [0, -1, 0],
    iso: [1, 0.7, 1],
}

/**
 * World-space bounds of a set of objects.
 *
 * `Box3B` rather than `Box3`: its `expandByObject` takes threepipe's precise-bounds flags, which is
 * what `camera.fitObject` uses, so framing computed here matches framing computed there.
 */
export function worldBounds(objects: ModellingEntry[]): Box3B {
    const box = new Box3B()
    for (const e of objects) {
        e.object.updateWorldMatrix(true, true)
        box.expandByObject(e.object as never, false, true)
    }
    return box
}

const ORTHO_CAMERA_NAME = 'modelling:orthographic'

/**
 * The orthographic camera `camera {projection: 'orthographic'}` switches to: created once per scene,
 * kept out of exports, and made the scene's main camera through threepipe's own `mainCamera` setter,
 * which is how threepipe switches cameras everywhere else (`RootScene.mainCamera`).
 */
function orthographicCamera(viewer: ThreeViewer): OrthographicCamera2 {
    const existing = viewer.scene.getObjectByName(ORTHO_CAMERA_NAME) as OrthographicCamera2 | undefined
    if (existing) return existing
    const camera = new OrthographicCamera2('orbit', viewer.canvas, true, 4)
    camera.name = ORTHO_CAMERA_NAME
    camera.userData.excludeFromExport = true
    viewer.scene.add(camera)
    return camera
}

/** Make `next` the main camera, carrying the current eye position and target across. */
function switchCamera(viewer: ThreeViewer, next: ICamera): void {
    const current = viewer.scene.mainCamera
    if (current === next) return
    next.position.copy(current.position)
    next.target.copy(current.target)
    viewer.scene.mainCamera = next
    applyCamera(viewer, null, next.target.clone())
}

/**
 * The frustum height (an orthographic camera's `frustumSize`) that shows all of `box` from where the
 * camera now looks, with `margin` to spare: the box's corners projected onto the camera's right and up
 * axes, with the width folded in through the aspect ratio.
 */
export function orthographicFrustumFor(camera: ICamera, box: Box3, margin: number): number {
    camera.updateMatrixWorld(true)
    const e = camera.matrixWorld.elements
    const right = new Vector3(e[0], e[1], e[2]).normalize()
    const up = new Vector3(e[4], e[5], e[6]).normalize()
    let minR = Infinity, maxR = -Infinity, minU = Infinity, maxU = -Infinity
    for (let i = 0; i < 8; i++) {
        const c = new Vector3(
            i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
        const r = c.dot(right)
        const u = c.dot(up)
        minR = Math.min(minR, r)
        maxR = Math.max(maxR, r)
        minU = Math.min(minU, u)
        maxU = Math.max(maxU, u)
    }
    const aspect = isFinite(camera.aspect) && camera.aspect > 0 ? camera.aspect : 1
    // Frame the projected box about the target, so it stays centred where the camera looks.
    const t = camera.target
    const halfR = Math.max(maxR - t.dot(right), t.dot(right) - minR)
    const halfU = Math.max(maxU - t.dot(up), t.dot(up) - minU)
    return Math.max(2 * halfU, 2 * halfR / aspect) * margin
}

export const cameraCommand: CommandDefinition = {
    op: 'camera',
    summary: 'Move the camera: a named view, a fit to some objects, or an explicit position.',
    description:
        'Named views (`front`, `back`, `left`, `right`, `top`, `bottom`, `iso`) are computed from '
        + 'the bounds of whatever they frame, so the same command gives the same framing as a model '
        + 'grows - which is what makes two screenshots comparable. `save` stores the current camera '
        + 'under a name via threepipe\'s CameraViews plugin, and `view` will replay a saved name '
        + 'before it falls back to a standard one.\n\n'
        + '`projection: "orthographic"` switches to a parallel projection - what an elevation drawing '
        + 'is, and the only way a capture lines up with one. It stays on until '
        + '`projection: "perspective"`. Framing in orthographic sets `frustumSize`, the height of the '
        + 'world the frame shows; give it yourself to fix a scale across captures. `fov` sets the '
        + 'perspective lens in degrees - a long lens (small fov) flattens perspective for a '
        + 'photo-like comparison.\n\n'
        + 'A `ref:<name>` view is recomputed for the current projection and lens, so a reference '
        + 'plane fills the frame top to bottom however the camera is set up.',
    mutates: false,
    schema: schema({
        view: S.string('A saved view name, or one of front/back/left/right/top/bottom/iso.'),
        fit: {
            description: 'What to frame: an object name, a list, `*` for everything, or `selected`.',
            oneOf: [{type: 'string'}, {type: 'array', items: {type: 'string'}}],
        },
        padding: S.number('Framing margin as a multiple of the bounds radius. Default 1.4.'),
        position: S.vec3('Explicit camera position.'),
        target: S.vec3('Explicit look-at point.'),
        duration: S.number('Animate over this many milliseconds. 0, the default, jumps.'),
        save: S.string('Save the resulting camera under this name for later replay.'),
        projection: S.enum('Switch the projection. Stays until switched back.',
            ['perspective', 'orthographic']),
        fov: S.number('Perspective vertical field of view in degrees.', {minimum: 0.1, maximum: 179}),
        frustumSize: S.number('Orthographic: the world height the frame shows. Overrides framing.',
            {minimum: 0}),
    }),

    async run(p: Record<string, unknown>, ctx) {
        const out = await runCamera(p, ctx)
        // Remember where the session put the camera, so `look {view: 'camera'}` can come back to it
        // after a person has orbited the viewport in between.
        const camera = ctx.viewer.scene.mainCamera
        ctx.plugin.sessionCamera = {
            position: camera.position.toArray() as Vec3Tuple, target: camera.target.toArray() as Vec3Tuple,
        }
        return out
    },
}

async function runCamera(p: Record<string, unknown>, ctx: CommandContext) {
    {
        const viewer = ctx.viewer
        const views = viewer.getPlugin<any>('CameraViews')
        const duration = (p.duration as number) ?? 0

        if (p.projection === 'orthographic') switchCamera(viewer, orthographicCamera(viewer))
        else if (p.projection === 'perspective') switchCamera(viewer, viewer.scene.defaultCamera)
        const camera = viewer.scene.mainCamera
        const ortho = !!(camera as {isOrthographicCamera?: boolean}).isOrthographicCamera

        if (p.fov !== undefined) {
            if (ortho) throw new Error('`fov` is a perspective setting - switch with `projection: "perspective"`')
            ;(camera as PerspectiveCamera2).fov = p.fov as number
            camera.updateProjectionMatrix()
            camera.setDirty?.()
        }
        if (p.frustumSize !== undefined && !ortho) {
            throw new Error('`frustumSize` is an orthographic setting - switch with `projection: "orthographic"`')
        }
        const describeLens = () => ortho
            ? {projection: 'orthographic', frustumSize: (camera as OrthographicCamera2).frustumSize}
            : {projection: 'perspective', fov: (camera as PerspectiveCamera2).fov}

        // A reference view is registered to its plane, not to a lens: recompute it for this one, so
        // the photograph fills the frame top to bottom in either projection and at any fov.
        const refName = typeof p.view === 'string' && p.view.startsWith('ref:') ? p.view.slice(4) : null
        const refState = refName !== null ? ctx.plugin.references.get(refName) : undefined
        if (refState) {
            const centre = refState.object.getWorldPosition(new Vector3())
            const normal = refState.object.getWorldDirection(new Vector3())
            let distance: number
            if (ortho) {
                (camera as OrthographicCamera2).frustumSize = (p.frustumSize as number) ?? refState.height
                distance = Math.max(refState.width, refState.height) * 2
            } else {
                const fov = (camera as PerspectiveCamera2).fov
                distance = refState.height / 2 / Math.tan(fov * Math.PI / 360)
            }
            applyCamera(viewer, centre.clone().addScaledVector(normal, distance), centre)
            return {
                data: {
                    position: camera.position.toArray(), target: camera.target.toArray(),
                    view: p.view, source: 'reference', saved: null, ...describeLens(),
                },
            }
        }

        // A saved view wins over a standard name, so a session can define its own "detail" view.
        if (p.view !== undefined && views) {
            const saved = views.camViews?.find((v: any) => v.name === p.view)
            if (saved) {
                if (duration > 0) await views.animateToView(saved, duration)
                else views.setView(saved)
                applyCamera(viewer, null, camera.target.clone())
                return {
                    data: {
                        position: camera.position.toArray(),
                        target: camera.target.toArray(),
                        view: p.view,
                        // How the framing was arrived at. `saved` names where it was stored, if the
                        // command was also asked to store one - never overloaded with this.
                        source: 'saved',
                        saved: null,
                        ...describeLens(),
                    },
                }
            }
        }

        let target = new Vector3()
        let position: Vector3 | null = null
        let framingBox: Box3B | null = null

        const fitRef = p.fit
        const framing = fitRef !== undefined || p.view !== undefined
        if (framing) {
            const entries = fitRef === 'selected'
                ? selectedEntries(ctx)
                : fitRef === undefined || fitRef === '*' || fitRef === 'all'
                    ? ctx.doc.entries
                    : ctx.doc.resolve(fitRef as string | string[])
            const box = worldBounds(entries)
            framingBox = box
            if (box.isEmpty()) {
                ctx.warn('nothing to frame - the document is empty')
                target.set(0, 0, 0)
            } else {
                box.getCenter(target)
            }
            const padding = (p.padding as number) ?? 1.4
            // threepipe's own fitting distance, so `camera {fit}` and `viewer.fitToView` agree. It
            // accounts for aspect ratio, which matters when the subject is much wider than it is tall.
            // An orthographic camera's distance does not change what it shows; it only has to sit
            // outside the subject so near and far can bracket it.
            const distance = ortho
                ? Math.max(0.05, box.getSize(new Vector3()).length() * 1.5)
                : Math.max(0.05, getFittingDistance(camera, box) * padding)

            const dirName = (p.view as string) ?? 'iso'
            const dir = STANDARD_VIEWS[dirName]
            if (!dir) {
                throw new Error(`unknown view "${dirName}" - use one of `
                    + `${Object.keys(STANDARD_VIEWS).join(', ')}, or save a view first`)
            }
            const d = new Vector3(...dir).normalize()
            position = target.clone().addScaledVector(d, distance)
        }

        if (p.position !== undefined) position = new Vector3(...readVec3(p.position, [0, 0, 0], 'position'))
        if (p.target !== undefined) target = new Vector3(...readVec3(p.target, [0, 0, 0], 'target'))

        if (position || p.target !== undefined || framing) {
            const raised = applyCamera(viewer, position, target)
            if (raised !== null) {
                ctx.warn(`raised the camera's far plane (maxFarPlane) to ${raised} so the model is not clipped`)
            }
        }
        if (ortho) {
            const ocam = camera as OrthographicCamera2
            if (p.frustumSize !== undefined) ocam.frustumSize = p.frustumSize as number
            else if (framingBox && !framingBox.isEmpty()) {
                // In orthographic `padding` is a margin on the projected extent; 1.4 radii of margin
                // would be far looser than the same number gives in perspective, so it is rescaled
                // to keep the default framing comparable: 1.4 -> a 10% margin.
                const margin = 1 + ((p.padding as number) ?? 1.4) * 0.1 / 1.4
                ocam.frustumSize = orthographicFrustumFor(ocam, framingBox, margin)
            }
            viewer.scene.refreshActiveCameraNearFar()
        }

        let savedView: string | null = null
        if (p.save !== undefined) {
            if (!views) ctx.warn('CameraViewPlugin is not loaded, so the view was not saved')
            else {
                const view = views.getView()
                view.name = p.save as string
                const existing = views.camViews?.find((v: any) => v.name === view.name)
                if (existing) views.deleteView(existing, true)
                views.addView(view, true)
                savedView = view.name
            }
        }

        return {
            data: {
                position: camera.position.toArray(),
                target: camera.target.toArray(),
                view: p.view ?? null,
                source: 'computed',
                saved: savedView,
                ...describeLens(),
            },
        }
    }
}

function selectedEntries(ctx: {viewer: any, doc: any}): ModellingEntry[] {
    const picking = ctx.viewer.getPlugin('Picking')
    const obj = picking?.getSelectedObject?.()
    if (!obj) return ctx.doc.entries
    const found = ctx.doc.find(obj.uuid)
    return found ? [found] : ctx.doc.entries
}

export const captureCommand: CommandDefinition = {
    op: 'capture',
    summary: 'Render a frame and return it as an image, so the caller can see what it built.',
    description:
        'The render is driven explicitly rather than by waiting for the browser to schedule an '
        + 'animation frame. That matters: in a background tab `requestAnimationFrame` can stall for '
        + 'minutes, and a capture that waits on one blocks every edit queued behind it. This '
        + 'command cannot stall that way.',
    mutates: false,
    schema: schema({
        mimeType: S.enum('Image format.', ['image/png', 'image/jpeg', 'image/webp']),
        quality: S.number('JPEG/WebP quality, 0 to 1.', {minimum: 0, maximum: 1}),
        path: S.string('Write the image to this file. Node only, or when a capture sink is set.'),
        label: S.string('A note stored with the capture, to caption it in a log.'),
    }),

    async run(p: Record<string, unknown>, ctx) {
        const dataUrl = ctx.plugin.renderFrame({
            mimeType: (p.mimeType as string) ?? 'image/png',
            quality: (p.quality as number) ?? 0.92,
        })
        const result = {
            dataUrl,
            width: ctx.viewer.canvas.width,
            height: ctx.viewer.canvas.height,
            label: (p.label as string) ?? null,
            path: (p.path as string) ?? null,
        }
        if (p.path) await ctx.plugin.writeCapture(result)
        return {data: result}
    },
}

export const inspectCommand: CommandDefinition = {
    op: 'inspect',
    summary: 'Report an object\'s counts, bounds, transform and - with `detail` - its vertices, edges and faces.',
    description:
        'The reply is what a later `vertices` or `transform` command needs in order to address '
        + 'anything: indices are the ones those commands take. With no object, it summarises the '
        + 'whole document.\n\n'
        + '`detail` lists `vertices` (positions), `faceVerts` (each face\'s vertex indices, in face '
        + 'index order), `edgeVerts` (each edge\'s two vertex indices, in edge index order) - the '
        + 'indices `bevel`, `subdivide` and `deleteElements` take for `edges` - and `faceEdges` (each '
        + 'face\'s edge indices, in corner order).\n\n'
        + '`bounds` is the master mesh in object space - what the indices address; with a modifier stack '
        + '`evaluatedBounds` is the drawn shape, and `worldBounds` is always the drawn shape in world space.',
    mutates: false,
    schema: schema({
        object: S.objectRef('Objects to inspect. Omit to summarise the document.'),
        objects: S.objectRef('Alias for `object`.'),
        detail: S.boolean('Include per-vertex positions, per-face vertex and edge lists and per-edge vertex pairs.'),
        limit: S.integer('Cap on detailed vertices, faces and edges per object. Default 400.', {minimum: 1}),
    }),

    run(p: Record<string, unknown>, ctx) {
        const targets = readTargets(p, ctx.doc, false)
        if (!targets.length) {
            const entries = ctx.doc.entries
            const box = worldBounds(entries)
            return {
                data: {
                    documentId: ctx.doc.documentId,
                    objects: entries.length,
                    totals: entries.reduce((a, e) => ({
                        verts: a.verts + e.mesh.vertsNum,
                        edges: a.edges + e.mesh.edgesNum,
                        faces: a.faces + e.mesh.facesNum,
                    }), {verts: 0, edges: 0, faces: 0}),
                    bounds: box.isEmpty() ? null : {
                        min: box.min.toArray(), max: box.max.toArray(),
                        size: box.getSize(new Vector3()).toArray(),
                    },
                    names: entries.map(e => e.name),
                    // the library: each material, the objects using it, and its look in short
                    materials: Object.entries(ctx.doc.materials).map(([name, m]) => ({
                        name,
                        users: entries.filter(e => e.mesh.materials.includes(name)).map(e => e.name),
                        color: '#' + new Color().fromArray(m.color).getHexString(),
                        metalness: m.metalness, roughness: m.roughness,
                        ...m.transmission ? {transmission: m.transmission} : {},
                        ...m.clearcoat ? {clearcoat: m.clearcoat} : {},
                        ...m.opacity < 1 ? {opacity: m.opacity} : {},
                        ...m.map ? {textured: true} : {},
                    })),
                },
            }
        }

        const limit = (p.limit as number) ?? 400
        const data = targets.map(entry => {
            const o = entry.object
            const base: Record<string, unknown> = {
                name: entry.name,
                id: entry.id,
                uuid: o.uuid,
                revision: entry.revision,
                verts: entry.mesh.vertsNum,
                edges: entry.mesh.edgesNum,
                faces: entry.mesh.facesNum,
                position: o.position.toArray(),
                rotation: [o.rotation.x, o.rotation.y, o.rotation.z],
                scale: o.scale.toArray(),
                bounds: meshBounds(entry.mesh),
                // its material slots: library names (`inspect` with no object lists the library)
                materials: [...entry.mesh.materials],
            }
            // `bounds` is the master - what vertex indices address. When a modifier stack is present the
            // drawn shape differs, so report that too, and in world space, which is what a dimension
            // check against a drawing wants.
            if (entry.modifiers.length) {
                base.evaluatedBounds = meshBounds(entry.evaluated)
                base.evaluated = {verts: entry.evaluated.vertsNum, edges: entry.evaluated.edgesNum, faces: entry.evaluated.facesNum}
            }
            o.updateWorldMatrix(true, false)
            const world = new Box3().expandByObject(o as never)
            base.worldBounds = world.isEmpty() ? null : {
                min: world.min.toArray().map(round), max: world.max.toArray().map(round),
                size: world.getSize(new Vector3()).toArray().map(round),
            }
            if (p.detail) {
                const detail = meshDetail(entry.mesh, limit)
                Object.assign(base, detail)
                if (detail.verticesTruncated) {
                    ctx.warn(`"${entry.name}" has ${entry.mesh.vertsNum} vertices; listed the first ${limit}`)
                }
                // Per face, its edges in corner order, so "the edges of face 3" needs no geometry.
                const mesh = entry.mesh
                base.faceEdges = Array.from({length: detail.faceVerts.length}, (_, i) =>
                    Array.from(mesh.cornerEdges.subarray(mesh.faceOffsets[i], mesh.faceOffsets[i + 1])))
            }
            return base
        })
        return {objects: targets.map(t => t.name), data: data.length === 1 ? data[0] : data}
    },
}

const round = (n: number) => Math.round(n * 1e5) / 1e5

/**
 * The per-element listing `inspect {detail}` returns: positions, face vertex lists and edge vertex
 * pairs, each in index order and each capped at `limit`.
 *
 * Edges are listed because `bevel`, `subdivide` and `deleteElements` take edge indices, and those
 * are `MeshData`'s edge order (the order `bmFromMesh` creates them in), which nothing else exposes.
 */
export function meshDetail(mesh: MeshData, limit = 400) {
    const pos = mesh.positions
    const n = Math.min(mesh.vertsNum, limit)
    const out: {
        vertices: number[][], faceVerts: number[][], edgeVerts: [number, number][],
        verticesTruncated?: number, facesTruncated?: number, edgesTruncated?: number,
    } = {
        vertices: Array.from({length: n},
            (_, i) => [round(pos[i * 3]), round(pos[i * 3 + 1]), round(pos[i * 3 + 2])]),
        faceVerts: [],
        edgeVerts: [],
    }
    if (n < mesh.vertsNum) out.verticesTruncated = mesh.vertsNum - n
    const fn = Math.min(mesh.facesNum, limit)
    out.faceVerts = Array.from({length: fn}, (_, i) => mesh.faceVerts(i))
    if (fn < mesh.facesNum) out.facesTruncated = mesh.facesNum - fn
    const en = Math.min(mesh.edgesNum, limit)
    const ev = mesh.edgeVerts
    out.edgeVerts = Array.from({length: en}, (_, i) => [ev[i * 2], ev[i * 2 + 1]] as [number, number])
    if (en < mesh.edgesNum) out.edgesTruncated = mesh.edgesNum - en
    return out
}

/** Base64 without blowing the call stack on a multi-megabyte GLB. */
function bytesToBase64(bytes: Uint8Array): string {
    let binary = ''
    const chunk = 0x8000
    for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
    }
    return typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64')
}

export const measureCommand: CommandDefinition = {
    op: 'measure',
    summary: 'Distances, gaps and overlaps between objects.',
    description:
        'Their weakness #6: a handle intersecting a periscope housing is not something topology '
        + 'validation can find, and only turned up by eye. `mode: "overlaps"` lists every pair of '
        + 'objects whose world bounds intersect, with the overlap size, so it can be found without '
        + 'looking.',
    mutates: false,
    schema: schema({
        object: S.objectRef('Objects to measure. Default everything.'),
        objects: S.objectRef('Alias for `object`.'),
        mode: S.enum('`bounds` reports each object\'s world box; `overlaps` reports intersecting pairs; '
            + '`topology` reports counts, area, volume, closed/winding, Euler characteristic, holes and layers.',
            ['bounds', 'overlaps', 'topology']),
        tolerance: S.number('Ignore overlaps smaller than this on every axis. Default 0.'),
    }),

    run(p: Record<string, unknown>, ctx) {
        const targets = readTargets(p, ctx.doc, false)
        const entries = targets.length ? targets : ctx.doc.entries
        const mode = (p.mode as string) ?? 'overlaps'
        const boxes = entries.map(e => {
            e.object.updateWorldMatrix(true, true)
            return {entry: e, box: new Box3().expandByObject(e.object as never)}
        })

        if (mode === 'topology') {
            return {
                objects: entries.map(e => e.name),
                data: entries.map(e => {
                    e.object.updateWorldMatrix(true, false)
                    return {name: e.name, ...summariseMeasure(measureMesh(e.evaluated, {matrix: e.object.matrixWorld.elements}))}
                }),
            }
        }

        if (mode === 'bounds') {
            return {
                objects: entries.map(e => e.name),
                data: boxes.map(b => ({
                    name: b.entry.name,
                    min: b.box.min.toArray().map(round),
                    max: b.box.max.toArray().map(round),
                    size: b.box.getSize(new Vector3()).toArray().map(round),
                })),
            }
        }

        const tolerance = (p.tolerance as number) ?? 0
        const overlaps: unknown[] = []
        for (let i = 0; i < boxes.length; i++) {
            for (let j = i + 1; j < boxes.length; j++) {
                const a = boxes[i].box
                const b = boxes[j].box
                if (!a.intersectsBox(b)) continue
                const size = new Vector3(
                    Math.min(a.max.x, b.max.x) - Math.max(a.min.x, b.min.x),
                    Math.min(a.max.y, b.max.y) - Math.max(a.min.y, b.min.y),
                    Math.min(a.max.z, b.max.z) - Math.max(a.min.z, b.min.z))
                if (size.x <= tolerance || size.y <= tolerance || size.z <= tolerance) continue
                overlaps.push({
                    a: boxes[i].entry.name,
                    b: boxes[j].entry.name,
                    overlap: size.toArray().map(round),
                    volume: round(size.x * size.y * size.z),
                })
            }
        }
        return {data: {mode, pairs: overlaps.length, overlaps}}
    },
}

export const undoCommand: CommandDefinition = {
    op: 'undo',
    summary: 'Undo commands, or rewind to a named checkpoint.',
    description:
        'With the viewer\'s `UndoManagerPlugin` loaded this walks the one shared undo stack - the same '
        + 'one the user\'s Ctrl+Z walks - so a step may be an edit-mode operation or an object delete as '
        + 'well as a command. Without it, only commands are undone.',
    mutates: false, // it manages history itself; wrapping it in history would be circular
    schema: schema({
        steps: S.integer('How many steps to undo. Default 1.', {minimum: 1}),
        to: S.string('Rewind until this checkpoint is the most recent applied command.'),
    }),

    run(p: Record<string, unknown>, ctx) {
        const history = ctx.plugin.history
        const um = ctx.plugin.undoManager
        let done = 0
        if (um) {
            if (p.to !== undefined) {
                const target = history.entries.find(e => e.checkpoint === p.to)
                if (!target) {
                    const names = history.entries.filter(e => e.checkpoint).map(e => e.checkpoint).join(', ')
                    throw new Error(`no checkpoint "${p.to}"` + (names ? ` - have: ${names}` : ' - none have been made'))
                }
                // Undo until the checkpoint's step is the most recent one still applied.
                const index = um.stack.indexOf(target.command as never)
                while (um.canUndo() && um.sp > index) {
                    um.undo()
                    done++
                }
            } else {
                const steps = (p.steps as number) ?? 1
                while (done < steps && um.canUndo()) {
                    um.undo()
                    done++
                }
            }
        } else {
            done = p.to !== undefined ? history.undoTo(p.to as string) : history.undo((p.steps as number) ?? 1)
        }
        if (!done) ctx.warn('nothing left to undo')
        ctx.viewer.setDirty()
        return {data: {undone: done, canUndo: um ? um.canUndo() : history.canUndo}}
    },
}

export const redoCommand: CommandDefinition = {
    op: 'redo',
    summary: 'Redo commands that were undone.',
    mutates: false,
    schema: schema({steps: S.integer('How many to redo. Default 1.', {minimum: 1})}),

    run(p: Record<string, unknown>, ctx) {
        const um = ctx.plugin.undoManager
        const steps = (p.steps as number) ?? 1
        let done = 0
        if (um) {
            while (done < steps && um.canRedo()) {
                um.redo()
                done++
            }
        } else {
            done = ctx.plugin.history.redo(steps)
        }
        if (!done) ctx.warn('nothing to redo')
        ctx.viewer.setDirty()
        return {data: {redone: done, canRedo: um ? um.canRedo() : ctx.plugin.history.canRedo}}
    },
}

export const checkpointCommand: CommandDefinition = {
    op: 'checkpoint',
    summary: 'Name the current point in history, so `undo {to}` can come back to it.',
    mutates: false,
    schema: schema({name: S.string('The checkpoint name.')}, ['name']),

    run(p: Record<string, unknown>, ctx) {
        const entry = ctx.plugin.history.checkpoint(p.name as string)
        if (!entry) ctx.warn('nothing has happened yet, so the checkpoint marks an empty history')
        return {data: {name: p.name, at: entry?.index ?? 0}}
    },
}

export const selftestCommand: CommandDefinition = {
    op: 'selftest',
    summary: 'Check every object in the document for topology and render-bake problems.',
    description:
        'Runs the kernel validator over each mesh, re-bakes it, and checks that the document and '
        + 'the scene graph still agree. Cheap enough to run after a risky command and far better '
        + 'than finding out at export time.',
    mutates: false,
    schema: schema({verbose: S.boolean('List every object, not only the failures.')}),

    run(p: Record<string, unknown>, ctx) {
        const results: {name: string, ok: boolean, problems: string[]}[] = []
        for (const entry of ctx.doc.entries) {
            const problems = [...entry.mesh.validate()]
            try {
                bakeGeometry(entry.mesh, {includeNormals: true})
            } catch (e) {
                problems.push(`bake failed: ${(e as Error).message}`)
            }
            if (!entry.object.parent) problems.push('object is not in the scene graph')
            if (entry.object.name !== entry.name) {
                problems.push(`scene name "${entry.object.name}" does not match document name`)
            }
            results.push({name: entry.name, ok: !problems.length, problems})
        }
        const names = new Set<string>()
        const duplicates: string[] = []
        for (const e of ctx.doc.entries) {
            if (names.has(e.name)) duplicates.push(e.name)
            names.add(e.name)
        }
        const failures = results.filter(r => !r.ok)
        return {
            data: {
                objects: results.length,
                failed: failures.length,
                duplicateNames: duplicates,
                results: p.verbose ? results : failures,
            },
        }
    },
}

export const exportCommand: CommandDefinition = {
    op: 'export',
    summary: 'Export the scene as a GLB or glTF.',
    mutates: false,
    schema: schema({
        format: S.enum('Output format. Default `glb`.', ['glb', 'gltf']),
        path: S.string('Write to this file. Node only, or when a capture sink is set.'),
        objects: S.objectRef('Export only these objects (and the groups they sit in). Default the whole scene.'),
        includeData: S.boolean('Return the file as base64 in the result, for a caller that will '
            + 'write it itself. Off by default - it is large.'),
        viewerConfig: S.boolean('Bundle the viewer and scene settings (camera, environment, plugins). '
            + 'Default true; false writes a model-only file.'),
        uuids: S.boolean('Write object UUIDs into the file (threepipe\'s `preserveUUIDs`). Default true. A '
            + 'replay of the same transcript under the same `documentId` writes the same document UUIDs, but '
            + 'the viewer\'s own scene root is random per page - so for a byte-comparable model file use '
            + '`viewerConfig: false, uuids: false`.'),
    }),

    async run(p: Record<string, unknown>, ctx) {
        const binary = ((p.format as string) ?? 'glb') === 'glb'
        if (p.objects !== undefined) {
            ctx.warn('`objects` marks the other objects `excludeFromExport`, which threepipe\'s exporter does not honour '
                + 'yet - they are written as hidden nodes (issues/open/threepipe-exclude-from-export-ignored.md)')
        }
        const restore = p.objects !== undefined ? excludeAllBut(ctx.doc.resolve(p.objects as string | string[]).map(e => e.object), ctx) : null
        let blob
        try {
            blob = await ctx.viewer.exportScene({
                exportExt: binary ? 'glb' : 'gltf',
                ...p.viewerConfig === false ? {viewerConfig: false} : {},
                ...p.uuids === false ? {preserveUUIDs: false} : {},
            })
        } finally {
            restore?.()
        }
        if (!blob) throw new Error('the exporter returned nothing')
        const buffer = new Uint8Array(await blob.arrayBuffer())
        if (p.path) await ctx.plugin.writeFile(p.path as string, buffer)
        return {
            data: {
                bytes: buffer.byteLength,
                format: binary ? 'glb' : 'gltf',
                path: (p.path as string) ?? null,
                base64: p.includeData ? bytesToBase64(buffer) : undefined,
            },
        }
    },
}

/**
 * Leave everything but `keep` out of the next export, the way threepipe's exporter leaves out any object
 * marked `userData.excludeFromExport` (`AssetExporter.exportObject`), and return how to undo it.
 *
 * A kept object takes its whole subtree; its ancestors stay as the transforms it sits in; every other
 * branch is excluded. Objects that were already excluded stay that way.
 */
function excludeAllBut(keep: IObject3D[], ctx: CommandContext): () => void {
    const kept = new Set(keep)
    const onPath = new Set<IObject3D>()
    for (const o of keep) for (let p = o.parent as IObject3D | null; p; p = p.parent as IObject3D | null) onPath.add(p)
    const marked: IObject3D[] = []
    const walk = (node: IObject3D) => {
        for (const child of node.children as IObject3D[]) {
            if (kept.has(child)) continue
            if (onPath.has(child)) walk(child)
            else if (!child.userData.excludeFromExport) {
                child.userData.excludeFromExport = true
                marked.push(child)
            }
        }
    }
    walk(ctx.viewer.scene.modelRoot as IObject3D)
    return () => {
        for (const o of marked) delete o.userData.excludeFromExport
    }
}

export const helpCommand: CommandDefinition = {
    op: 'help',
    summary: 'List the available commands, or describe one in full.',
    description: 'The same table `describeCommands()` returns. Useful from a console, and useful '
        + 'to an agent that wants to check a parameter name before spending a command on it.\n\n'
        + 'The parameter is `command`, not `op`: a command object already has an `op` key, so '
        + '`{op: "help", op: "lathe"}` is not expressible in JSON.',
    mutates: false,
    schema: schema({
        command: S.string('A command name. Omit for the list.'),
        group: S.string('List only this group (`create`, `edit`, `shape`, ...).'),
    }),

    run(p: Record<string, unknown>, ctx) {
        const registry = ctx.plugin.commands
        if (p.command === undefined) {
            const groups = registry.groups()
            if (p.group !== undefined && !groups[p.group as string]) {
                throw new Error(`no group "${p.group}" - have: ${Object.keys(groups).join(', ')}`)
            }
            return {
                data: registry.all()
                    .filter(d => p.group === undefined || registry.groupOf(d.op) === p.group)
                    .sort((a, b) => a.op.localeCompare(b.op))
                    .map(d => ({op: d.op, summary: d.summary, mutates: d.mutates, group: registry.groupOf(d.op)})),
            }
        }
        const def = ctx.plugin.commands.get(p.command as string)
        if (!def) {
            const near = ctx.plugin.commands.suggest(p.command as string)
            throw new Error(`no command "${p.command}"` + (near ? ` - did you mean "${near}"?` : ''))
        }
        return {
            data: {
                op: def.op,
                summary: def.summary,
                description: def.description ?? null,
                mutates: def.mutates,
                group: registry.groupOf(def.op),
                inputSchema: def.schema,
            },
        }
    },
}

export const historyCommand: CommandDefinition = {
    op: 'history',
    summary: 'The command history: what has been done, what has been undone, and the checkpoints.',
    description:
        'One entry per mutating command, oldest first, with `undone` marking everything above the '
        + 'current position. An agent that has lost track of where it is asks this; a UI draws a '
        + 'timeline from it.',
    mutates: false,
    schema: schema({
        limit: S.integer('Return only the most recent N entries.', {minimum: 1}),
        results: S.boolean('Include the full result log as well, not only the undo stack.'),
    }),

    run(p: Record<string, unknown>, ctx) {
        const log = ctx.plugin.history.log
        const limit = p.limit as number | undefined
        return {
            data: {
                entries: limit ? log.slice(-limit) : log,
                canUndo: ctx.plugin.history.canUndo,
                canRedo: ctx.plugin.history.canRedo,
                checkpoints: log.filter(e => e.checkpoint).map(e => e.checkpoint),
                results: p.results
                    ? ctx.plugin.results.map(r => ({
                        index: r.index, op: r.op, ok: r.ok, ms: r.ms,
                        objects: r.objects, error: r.error, warnings: r.warnings,
                    }))
                    : undefined,
            },
        }
    },
}

export const sessionCommands = [
    cameraCommand, captureCommand, inspectCommand, measureCommand,
    undoCommand, redoCommand, checkpointCommand, historyCommand, selftestCommand, exportCommand,
    helpCommand,
]
