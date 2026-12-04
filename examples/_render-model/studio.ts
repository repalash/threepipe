// The studio of a material on Jesus Sandoval's shader ball (CC0): used by the catalog's render page (script.ts, the
// stills of every material) and by the material studio playground (examples/_material-studio), so both show the same.
//
// Everything but the sphere stays the same from one material to the next, so the material is judged against it:
// - the stand: photographic middle grey (18% reflectance), a satin non-metal; the file's own stand is near-black car
//   paint, which hid every shadow and reflection;
// - the pipes keep their chrome and the colour chart its texture: fixed references next to the material;
// - the backdrop: the file's own curved studio sweep (TenselDensity_Plane), neutral grey: seamless, no horizon line;
// - one key light with soft shadows (contact shadows act only towards a light), on top of the studio HDRI;
// - SSR, SSAO and contact shadows. Not SSGI: here it darkens the whole studio (issues/open/ssgi-darkens-material-studio-2026-12-04.md).
import {Box3, Color, DirectionalLight2, PCFSoftShadowMap, PhysicalMaterial, SSAOPlugin, ThreeViewer, Vector3} from 'threepipe'
import {AdvancedGroundPlugin, SSContactShadowsPlugin, SSGIPlugin} from '@threepipe/webgi-plugins'

export interface MaterialStudio {
    stand: PhysicalMaterial
    backdrop?: PhysicalMaterial
    key: DirectionalLight2
}

export interface MaterialStudioOptions {
    /** the backdrop's colour, also the background behind it */
    stageColor?: string
    standColor?: string
    standRoughness?: number
    backdropRoughness?: number
    /** the key light's intensity, on top of the HDRI */
    keyIntensity?: number
}

/** Sets up the studio around a loaded shader ball (its sphere already wears the material). */
export function setupMaterialStudio(viewer: ThreeViewer, model: any, o: MaterialStudioOptions = {}): MaterialStudio {
    const stageColor = o.stageColor ?? '#8f8f8f'
    const stand = new PhysicalMaterial({name: 'Stand', color: new Color(o.standColor ?? '#767676'), roughness: o.standRoughness ?? 0.5, metalness: 0})
    model.traverse((m: any) => {
        if (!m.isMesh) return
        if (m.material?.name === 'Carpaint') m.material = stand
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
    key.shadow.mapSize.set(2048, 2048)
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
    return {stand, backdrop, key}
}

/**
 * The ball, its stand and its pipes (the meshes under the Shader Ball node; with `cloth`, the cloth instead of the ball):
 * what is framed and lit. Not the colour chart beside the stand, which would pull the frame off centre, nor the sweep.
 */
export function ballParts(model: any, cloth = false) {
    const parts: any[] = []
    model.traverse((m: any) => {
        if (!m.isMesh || !m.visible) return
        // three.js's glTF loader writes spaces in names as underscores (Shader_Ball, Shader_Ball_Cloth)
        if (!/^shader[ _]ball/i.test(m.name) && !/^shader[ _]ball/i.test(m.parent?.name ?? '')) return
        if (/cloth/i.test(m.name) !== cloth) return
        parts.push(m)
    })
    return parts
}

export function boundsOf(objects: any[]) {
    const box = new Box3()
    for (const m of objects) box.expandByObject(m, true)
    return box
}

/** The studio sweep: the mesh whose material is TenselDensity_Plane (or the Backdrop that replaced it) */
export function findSweep(model: any) {
    let sweep: any
    model.traverse((m: any) => { if (!sweep && m.isMesh && ['TenselDensity_Plane', 'Backdrop'].includes(m.material?.name)) sweep = m })
    return sweep
}

/** The camera on the ball: from the direction of the file's own camera (its author's view), around the ball's centre. */
export async function frameBall(viewer: ThreeViewer, model: any, fit = 1.2, cloth = false) {
    const parts = ballParts(model, cloth)
    viewer.scene.updateMatrixWorld(true)
    const center = boundsOf(parts).getCenter(new Vector3())
    let own: any
    model.traverse((m: any) => { if (!own && m.isPerspectiveCamera) own = m })
    const direction = own ? new Vector3().setFromMatrixPosition(own.matrixWorld).sub(center).normalize() : new Vector3(0, 0.35, 1).normalize()
    const camera = viewer.scene.mainCamera
    camera.position.copy(direction).add(center)
    camera.target.copy(center)
    camera.setDirty()
    await viewer.fitToView(parts, fit, 0)
}
