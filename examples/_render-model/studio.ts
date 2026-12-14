// The studio of a material on Jesus Sandoval's shader ball (CC0): used by the catalog's render page (script.ts, the
// stills of every material) and by the material studio playground (examples/_material-studio), so both show the same.
//
// Everything but the sphere stays the same from one material to the next, so the material is judged against it:
// - the stand: three finishes that show its form against each other (the file's single near-black car paint hid every
//   shadow and reflection): the body in graphite lacquer (a mid-dark grey under a glossy clear coat, so it catches
//   highlights), the rings around the pipes in brushed aluminium, the bottom plate in matte rubber. Its parts are named
//   in the studio's ball file (Stand_Body, Stand_Ring, Stand_Cap, Stand_Plate; a file without them gets the body finish);
// - the pipes keep their chrome and the colour chart its texture: fixed references next to the material;
// - the backdrop: the file's own curved studio sweep (TenselDensity_Plane), neutral grey: seamless, no horizon line;
// - one key light with soft shadows (contact shadows act only towards a light), on top of the studio HDRI;
// - the material also lies flat on a round mat under the stand (a ring of it shows evenly around the stand), so its
//   tiling and seams show; the sphere and the mat are tiled at the material's real size when known;
// - SSR, SSAO and contact shadows. Not SSGI: here it darkens the whole studio (issues/open/ssgi-darkens-material-studio-2026-12-04.md).
import {Box3, CircleGeometry, Color, DirectionalLight2, GBufferPlugin, Mesh, NeutralToneMapping, PCFSoftShadowMap, PhysicalMaterial, PlaneGeometry, ProgressivePlugin, RepeatWrapping, SSAOPlugin, ThreeViewer, TonemapPlugin, TransmissionPlugin, Vector3} from 'threepipe'
import {AdvancedGroundPlugin, BloomPlugin, SSContactShadowsPlugin, SSGIPlugin, SSReflectionPlugin, TemporalAAPlugin, VelocityBufferPlugin} from '@threepipe/webgi-plugins'

/**
 * The effects of the catalog's previews, with their settings: the render page (the stills and videos) and the catalog
 * page's live view (cloud /samples) both call this, so a live view looks like its still. Adds the plugins the viewer
 * doesn't have yet. Contact shadows are off here (the material studio turns them on: they act towards its key light).
 */
export function setupCatalogEffects(viewer: ThreeViewer) {
    for (const p of [ProgressivePlugin, GBufferPlugin, SSAOPlugin, VelocityBufferPlugin, TemporalAAPlugin, SSReflectionPlugin, SSContactShadowsPlugin, BloomPlugin])
        if (!viewer.getPlugin(p as any)) viewer.addPluginSync(p as any)
    // glass with thickness bends what is behind it (KHR_materials_volume), glass through glass, rough glass
    if (!viewer.getPlugin(TransmissionPlugin)) viewer.addPluginSync(new TransmissionPlugin(true, {load: async() => import('three-mesh-bvh')}))
    const contact = viewer.getPlugin(SSContactShadowsPlugin)
    if (contact) contact.enabled = false
    const ssr = viewer.getPlugin(SSReflectionPlugin)?.pass as any
    if (ssr) Object.assign(ssr, {stepCount: 32, intensity: 1, tolerance: 1, power: 1.1})
    const bloom = viewer.getPlugin(BloomPlugin)?.pass as any
    if (bloom) Object.assign(bloom, {intensity: 0.05, threshold: 2})
    const tonemap = viewer.getPlugin(TonemapPlugin)
    if (tonemap) tonemap.contrast = 1.05
}

export interface MaterialStudio {
    /** the stand's finishes: the body (graphite lacquer), the rings (brushed aluminium), the bottom plate (rubber) */
    stand: {body: PhysicalMaterial, metal: PhysicalMaterial, rubber: PhysicalMaterial}
    backdrop?: PhysicalMaterial
    key: DirectionalLight2
}

/** A finish of the stand's three parts: its body, the rings around the pipes, the plate on the floor */
export interface StandFinish {
    label: string
    body: {color: string, roughness: number, metalness?: number, clearcoat?: number, clearcoatRoughness?: number}
    rings: {color: string, roughness: number, metalness?: number}
    plate: {color: string, roughness: number}
}
/** The stand's finishes to choose from; all keep the pipes chrome and the floor plate a dark rubber or felt */
export const STAND_FINISHES: Record<string, StandFinish> = {
    'studio-white': {label: 'Studio white', body: {color: '#e6e6e4', roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.06}, rings: {color: '#d2d2d2', roughness: 0.25, metalness: 1}, plate: {color: '#232323', roughness: 0.9}},
    'warm-white-brass': {label: 'Warm white, brass', body: {color: '#e8e0d2', roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.1}, rings: {color: '#d9b36c', roughness: 0.28, metalness: 1}, plate: {color: '#2a2521', roughness: 0.9}},
    'graphite': {label: 'Graphite lacquer', body: {color: '#4a4a4a', roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.08}, rings: {color: '#d2d2d2', roughness: 0.3, metalness: 1}, plate: {color: '#1d1d1d', roughness: 0.9}},
    'black-brass': {label: 'Black, brass', body: {color: '#151515', roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.05}, rings: {color: '#d9b36c', roughness: 0.25, metalness: 1}, plate: {color: '#101010', roughness: 0.9}},
    'slate': {label: 'Slate blue', body: {color: '#5d6873', roughness: 0.45, clearcoat: 0.8, clearcoatRoughness: 0.08}, rings: {color: '#d2d2d2', roughness: 0.3, metalness: 1}, plate: {color: '#1d2024', roughness: 0.9}},
}
export const DEFAULT_STAND = 'studio-white'

/** Puts a finish on the stand's materials (in place: anything showing them updates) */
export function applyStandFinish(stand: MaterialStudio['stand'], name: string) {
    const f = STAND_FINISHES[name] ?? STAND_FINISHES[DEFAULT_STAND]
    const set = (m: PhysicalMaterial, v: any) => {
        m.color.set(v.color); m.roughness = v.roughness; m.metalness = v.metalness ?? 0
        m.clearcoat = v.clearcoat ?? 0; m.clearcoatRoughness = v.clearcoatRoughness ?? 0
        m.setDirty()
    }
    set(stand.body, f.body); set(stand.metal, f.rings); set(stand.rubber, f.plate)
}

export interface MaterialStudioOptions {
    /** the stand's finish, a key of STAND_FINISHES */
    stand?: string
    /** the backdrop's colour, also the background behind it */
    stageColor?: string
    backdropRoughness?: number
    /** the key light's intensity, on top of the HDRI */
    keyIntensity?: number
    /** a live view (the catalog page): the effects at their live settings, not the stills' top quality */
    live?: boolean
}

/** Sets up the studio around a loaded shader ball (its sphere already wears the material). */
export function setupMaterialStudio(viewer: ThreeViewer, model: any, o: MaterialStudioOptions = {}): MaterialStudio {
    const stageColor = o.stageColor ?? '#8f8f8f'
    const stand = {
        body: new PhysicalMaterial({name: 'Stand body'}),
        metal: new PhysicalMaterial({name: 'Stand rings'}),
        rubber: new PhysicalMaterial({name: 'Stand plate'}),
    }
    applyStandFinish(stand, o.stand ?? DEFAULT_STAND)
    const finishOf: Record<string, PhysicalMaterial> = {Stand_Body: stand.body, Carpaint: stand.body, Stand_Ring: stand.metal, Stand_Cap: stand.metal, Stand_Plate: stand.rubber}
    model.traverse((m: any) => {
        if (!m.isMesh) return
        // the cloth is Carpaint too in the file: it is a surface (it wears the material in cloth mode), not the stand
        const finish = /cloth/i.test(m.name) ? undefined : finishOf[m.material?.name]
        if (finish) m.material = finish
        m.castShadow = true
        m.receiveShadow = true
    })
    const sweep = findSweep(model)
    let backdrop: PhysicalMaterial | undefined
    if (sweep) {
        backdrop = new PhysicalMaterial({name: 'Backdrop', color: new Color(stageColor), roughness: o.backdropRoughness ?? 0.45, metalness: 0})
        sweep.material = backdrop
        sweep.castShadow = false
    }
    const ground = viewer.getPlugin(AdvancedGroundPlugin)
    if (ground) ground.visible = false
    viewer.scene.backgroundColor = new Color(stageColor)

    // the key light from the upper left of the ball, its shadow camera around the ball and the floor under it
    viewer.scene.updateMatrixWorld(true)
    const box = boundsOf(ballParts(model)), center = box.getCenter(new Vector3()), extent = box.getSize(new Vector3()).length()
    const key = new DirectionalLight2(0xffffff, o.keyIntensity ?? 2)
    key.name = 'Key light'
    key.position.copy(center).add(new Vector3(-1.4, 2.4, 1.6).multiplyScalar(extent))
    key.target.position.copy(center)
    key.castShadow = true
    const shadowSize = o.live ? 2048 : 4096 // offline stills: shadow detail is affordable
    key.shadow.mapSize.set(shadowSize, shadowSize)
    key.shadow.radius = 6
    key.shadow.bias = -0.0002
    key.shadow.normalBias = 0.01
    const cam = key.shadow.camera as any
    cam.left = cam.bottom = -extent * 2; cam.right = cam.top = extent * 2; cam.near = 0.01; cam.far = extent * 10
    viewer.scene.addObject(key)
    viewer.scene.add(key.target)
    viewer.renderManager.renderer.shadowMap.enabled = true
    viewer.renderManager.renderer.shadowMap.type = PCFSoftShadowMap

    const ssgi = viewer.getPlugin(SSGIPlugin); if (ssgi) ssgi.enabled = false
    const ssao = viewer.getPlugin(SSAOPlugin); if (ssao) ssao.enabled = true
    const contact = viewer.getPlugin(SSContactShadowsPlugin); if (contact) contact.enabled = true
    if (!o.live) studioQuality(viewer)
    // Khronos PBR Neutral: base colours as they are (filmic curves shift hue and saturation)
    const tonemap = viewer.getPlugin(TonemapPlugin)
    if (tonemap) { tonemap.toneMapping = NeutralToneMapping as any; tonemap.setDirty() }
    return {stand, backdrop, key}
}

/**
 * The effects at the top of their quality ranges (the plugins' defaults are made for a live viewer at 60 fps; the stills
 * accumulate frames, and the playground is for judging the look). Ranges from the plugins' own sliders: SSR rays 1-8 and
 * steps 1-32, SSAO samples 1-11, contact shadow steps 1-8. Intensities and radii stay as they are: they are the look.
 */
export function studioQuality(viewer: ThreeViewer) {
    const ssr = viewer.getPlugin(SSReflectionPlugin)?.pass as any
    if (ssr) Object.assign(ssr, {rayCount: 4, stepCount: 32})
    const ssao = viewer.getPlugin(SSAOPlugin)?.pass as any
    if (ssao) ssao.numSamples = 11
    const contact = viewer.getPlugin(SSContactShadowsPlugin)
    if (contact) contact.stepCount = 8
    const progressive = viewer.getPlugin(ProgressivePlugin)
    if (progressive && progressive.maxFrameCount < 64) progressive.maxFrameCount = 64
    for (const p of [ssr, ssao]) p?.setDirty?.()
    viewer.setDirty()
}

/**
 * The ball, its stand and its pipes (the meshes under the Shader Ball node; with `cloth`, the cloth instead of the ball):
 * what is framed and lit. Not the colour chart beside the stand, which would pull the frame off centre, nor the sweep.
 */
export function ballParts(model: any, cloth = false, hidden = false) {
    const parts: any[] = []
    model.traverse((m: any) => {
        if (!m.isMesh || !m.visible && !hidden) return
        // three.js's glTF loader writes spaces in names as underscores (Shader_Ball, Shader_Ball_Cloth)
        if (!/^shader[ _]ball/i.test(m.name) && !/^shader[ _]ball/i.test(m.parent?.name ?? '')) return
        if (/cloth/i.test(m.name) !== cloth) return
        parts.push(m)
    })
    return parts
}

export function boundsOf(objects: any[]) {
    const box = new Box3()
    // expandByObject skips nothing by visibility; a hidden part counts too (ballParts decides what is in the list)
    for (const m of objects) box.expandByObject(m, true)
    return box
}

/** The studio sweep: the mesh whose material is TenselDensity_Plane (or the Backdrop that replaced it) */
export function findSweep(model: any) {
    let sweep: any
    model.traverse((m: any) => { if (!sweep && m.isMesh && ['TenselDensity_Plane', 'Backdrop'].includes(m.material?.name)) sweep = m })
    return sweep
}

/**
 * A material's real size in metres, [width, height], from its catalog row's metadata: Poly Haven gives `dimensions` in
 * mm; ambientCG's sizes are mostly 0, so it gives none. null when unknown.
 */
export function realSizeOf(metadata: any): [number, number] | null {
    const d = metadata?.dimensions
    return Array.isArray(d) && d[0] > 0 && d[1] > 0 ? [d[0] / 1000, d[1] / 1000] : null
}

/**
 * The largest tile a preview shows at real size, in metres: a terrain or aerial scan covers 15 to 30 m, so on the 44 cm
 * ball its true scale is a blur of 1.5% of the texture. Larger materials show at this size (aspect kept); ordinary ones
 * (fabric, bricks, metal sheets) at their own.
 */
export const MAX_PREVIEW_TILE = 2.5

/** The tile size a preview uses for a material's real size: its own, at most {@link MAX_PREVIEW_TILE} on the longer side */
export function previewTileSize(realSize: [number, number] | null): [number, number] | null {
    if (!realSize) return null
    const k = Math.min(1, MAX_PREVIEW_TILE / Math.max(realSize[0], realSize[1]))
    return [realSize[0] * k, realSize[1] * k]
}

const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'displacementMap', 'bumpMap', 'alphaMap', 'emissiveMap', 'clearcoatNormalMap', 'sheenColorMap', 'sheenRoughnessMap']

/** Metres per UV unit of meshes, from their own triangles (the ball's file is in metres: the sphere is 44 cm across) */
export function metresPerUv(meshes: any[]) {
    let edge = 0, uvEdge = 0
    const a = new Vector3(), b = new Vector3()
    for (const m of meshes) {
        const g = m.geometry, p = g.attributes.position, uv = g.attributes.uv, index = g.index
        if (!uv) continue
        const count = index ? index.count : p.count
        for (let t = 0; t + 2 < count; t += 3) for (let e = 0; e < 3; e++) {
            const i = index ? index.getX(t + e) : t + e, j = index ? index.getX(t + (e + 1) % 3) : t + (e + 1) % 3
            edge += a.fromBufferAttribute(p, i).distanceTo(b.fromBufferAttribute(p, j))
            uvEdge += Math.hypot(uv.getX(i) - uv.getX(j), uv.getY(i) - uv.getY(j))
        }
    }
    return uvEdge ? edge / uvEdge : 1
}

/**
 * Tiles a material's maps at its real size (at most {@link MAX_PREVIEW_TILE}) on the meshes wearing it (or back to the
 * file's own tiling with no size).
 * Returns the tiling used, or 0 when it kept the file's.
 */
export function applyRealScale(material: any, meshes: any[], size: [number, number] | null) {
    const realSize = previewTileSize(size)
    const k = realSize ? metresPerUv(meshes) : 0
    for (const key of MAPS) {
        const tex = material?.[key]; if (!tex) continue
        tex.userData.studioRepeat ??= tex.repeat.clone()
        tex.wrapS = tex.wrapT = RepeatWrapping
        if (k && realSize) tex.repeat.set(k / realSize[0], k / realSize[1])
        else tex.repeat.copy(tex.userData.studioRepeat)
        tex.needsUpdate = true
    }
    material?.setDirty?.()
    return k && realSize ? k / realSize[0] : 0
}

export type TilingView = 'mat' | 'panel' | 'side' | 'none'
/** The name of the tiling view's mesh in the scene (frameBall frames it with the ball, so it is never cut) */
export const TILING_VIEW_NAME = 'Tiling view'

/**
 * The material flat, to show its tiling and seams: a round mat on the floor under the stand (the default), a square
 * panel behind the ball facing the view, or a tile at the side. Centred on the view of the file's own camera; tiled at
 * the material's real size (the sphere's scale, at most {@link MAX_PREVIEW_TILE}) when known, else 3 x 3. Pass the
 * previous mesh to replace it.
 */
export function placeTilingView(viewer: ThreeViewer, model: any, material: any, materialSize: [number, number] | null, view: TilingView = 'mat', previous?: any) {
    const realSize = previewTileSize(materialSize)
    if (previous) {
        // its own geometry, material and texture copies (the images are shared with the material, so they stay)
        previous.removeFromParent()
        previous.geometry?.dispose()
        for (const key of MAPS) previous.material?.[key]?.dispose()
        previous.material?.dispose()
    }
    if (view === 'none' || !material) { viewer.setDirty(); return undefined }
    viewer.scene.updateMatrixWorld(true)
    // the stand's place, also while a shape is shown instead of the ball (its parts hidden)
    const box = boundsOf(ballParts(model, false, true)), size = box.getSize(new Vector3()), center = box.getCenter(new Vector3())
    const width = Math.max(size.x, size.z)
    let own: any
    model.traverse((o: any) => { if (!own && o.isPerspectiveCamera) own = o })
    const toCamera = own ? new Vector3().setFromMatrixPosition(own.matrixWorld).sub(center).setY(0).normalize() : new Vector3(0, 0, 1)
    const mesh = new Mesh()
    mesh.name = TILING_VIEW_NAME
    mesh.receiveShadow = true
    if (view === 'mat') {
        mesh.geometry = new CircleGeometry(0.5, 128).rotateX(-Math.PI / 2)
        mesh.scale.setScalar(width * 1.45)
        mesh.position.set(center.x, box.min.y + 0.002, center.z)
    } else if (view === 'panel') {
        mesh.geometry = new PlaneGeometry(1, 1)
        mesh.scale.setScalar(size.y * 1.5)
        mesh.position.copy(center).addScaledVector(toCamera, -width * 1.2).setY(center.y + size.y * 0.1)
        mesh.lookAt(mesh.position.clone().add(toCamera))
    } else {
        mesh.geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
        mesh.scale.setScalar(width * 0.7)
        mesh.position.set(box.max.x + width * 0.5, box.min.y + 0.002, center.z + size.z * 0.25)
    }
    // its size in the file's metres: the model is scaled by its world scale
    const metres = mesh.scale.x / model.getWorldScale(new Vector3()).x
    const reps = realSize ? [metres / realSize[0], metres / realSize[1]] : [3, 3]
    const m = material.clone()
    for (const key of MAPS) if (material[key]) {
        m[key] = material[key].clone()
        m[key].repeat.set(reps[0], reps[1]); m[key].wrapS = m[key].wrapT = RepeatWrapping; m[key].needsUpdate = true
    }
    mesh.material = m
    viewer.scene.addObject(mesh)
    viewer.setDirty()
    return mesh
}

/**
 * The camera on the ball: from the direction of the file's own camera (its author's view), around the middle of what is
 * framed. `targets` frames other objects from the same view (a shape shown instead of the ball). The tiling view in the
 * scene (the round mat) is framed too. The distance is found by projection: the nearest at which every part's corners
 * and the mat's rim are inside `margin` of the frame (a bounding sphere would leave a flat mat seen from low far too
 * small, and the old `fit` cut it). `elevation` (degrees) raises the view, keeping its direction around (a flat plane
 * fills the frame only from above).
 */
export async function frameBall(viewer: ThreeViewer, model: any, margin = 0.9, cloth = false, targets?: any[], elevation?: number) {
    const parts = [...targets ?? ballParts(model, cloth)]
    const tiling = viewer.scene.getObjectByName(TILING_VIEW_NAME)
    if (tiling?.visible && tiling.parent) parts.push(tiling)
    viewer.scene.updateMatrixWorld(true)
    const points = framePoints(parts)
    const center = boundsOf(parts).getCenter(new Vector3())
    let own: any
    model.traverse((m: any) => { if (!own && m.isPerspectiveCamera) own = m })
    const direction = own ? new Vector3().setFromMatrixPosition(own.matrixWorld).sub(center).normalize() : new Vector3(0, 0.35, 1).normalize()
    if (elevation !== undefined) {
        const around = Math.atan2(direction.x, direction.z), up = elevation * Math.PI / 180
        direction.set(Math.sin(around) * Math.cos(up), Math.sin(up), Math.cos(around) * Math.cos(up))
    }
    const camera = viewer.scene.mainCamera as any
    camera.updateProjectionMatrix?.()
    // the nearest distance with every point inside the margin (bisection: the largest NDC coordinate falls with distance)
    const size = boundsOf(parts).getSize(new Vector3()).length() || 1
    // in front of the camera in its own space, and inside the margin on screen; not the NDC depth: the camera sets its near
    // and far planes from the last view (autoNearFar), so the depth says nothing during the search
    const p = new Vector3()
    const fits = (d: number) => {
        camera.position.copy(center).addScaledVector(direction, d)
        camera.lookAt(center)
        camera.updateMatrixWorld(true)
        return points.every(q => {
            if (p.copy(q).applyMatrix4(camera.matrixWorldInverse).z >= 0) return false
            p.applyMatrix4(camera.projectionMatrix)
            return Math.abs(p.x) <= margin && Math.abs(p.y) <= margin
        })
    }
    let near = size * 0.05, far = size * 50
    for (let i = 0; i < 40; i++) { const d = (near + far) / 2; if (fits(d)) far = d; else near = d }
    camera.position.copy(center).addScaledVector(direction, far)
    camera.target.copy(center)
    camera.setDirty()
}

/** Points that outline what is framed: the corners of each mesh's own bounds, and the rim of a round tiling mat */
function framePoints(parts: any[]) {
    const points: Vector3[] = []
    for (const part of parts) part.traverse((m: any) => {
        if (!m.isMesh || !m.geometry) return
        if (m.name === TILING_VIEW_NAME && m.geometry.type === 'CircleGeometry') {
            const r = m.geometry.parameters?.radius ?? 0.5
            for (let i = 0; i < 64; i++) { const a = i / 64 * Math.PI * 2; points.push(new Vector3(Math.cos(a) * r, 0, Math.sin(a) * r).applyMatrix4(m.matrixWorld)) }
            return
        }
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox()
        const b = m.geometry.boundingBox
        for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z])
            points.push(new Vector3(x, y, z).applyMatrix4(m.matrixWorld))
    })
    return points
}
