/**
 * The view Blender opens a `.blend` with: the 3D viewport as it was when the file was saved (its view rotation,
 * centre, distance and lens), or the scene's camera when that viewport looked through it.
 */
import {chosenScene} from './scene'

/** The parts of a parsed `.blend` read here (the `blend` given to `onBlendLoad`, or BlendLoader's `blend`). */
interface ParsedBlend {
    objects: Record<string, any[] | undefined>
}

// SpaceLink.spacetype: SPACE_VIEW3D (DNA_space_enums.h). ARegion.regiontype: RGN_TYPE_WINDOW (DNA_screen_types.h).
const SPACE_VIEW3D = 1, RGN_TYPE_WINDOW = 0
// RegionView3D.persp (DNA_view3d_types.h, eRegionView3D_Persp)
const RV3D_ORTHO = 0, RV3D_CAMOB = 2
// The sensor Blender gives a viewport (BKE_camera_params_init: DEFAULT_SENSOR_WIDTH, fit Auto) and its extra zoom
// (BKE_camera_params_from_view3d: CAMERA_PARAM_ZOOM_INIT_PERSP)
const VIEWPORT_SENSOR = 36, VIEWPORT_ZOOM = 2

/** The view Blender opens a file with, from {@link blendViewport}. Positions are in the importer's Y-up space. */
export interface BlendViewport {
    /**
     * `'perspective'` or `'orthographic'`: the viewport's own view. `'camera'`: the viewport looked through the
     * scene's camera, named by {@link camera} (an object of the imported model).
     */
    type: 'perspective' | 'orthographic' | 'camera'
    /**
     * Where the view is, in the importer's space (Blender's world, Z-up turned to Y-up): the view centre moved back
     * along the view by the view distance. Blender places an orthographic view at its centre
     * (`view3d_viewmatrix_set`), where only the direction matters; this position, with {@link fov}, shows the same
     * width through a perspective camera.
     */
    position: [number, number, number]
    /** The view's rotation (x, y, z, w), in the same space: a three.js camera with it looks along the view */
    quaternion: [number, number, number, number]
    /** The point the view orbits around (Blender's view centre) */
    target: [number, number, number]
    /**
     * The angle the view spans, in degrees, across the larger side of the window: Blender fits a viewport's
     * sensor to its larger side (sensor fit Auto). For three.js' vertical `fov` on a window of aspect `a`:
     * `a >= 1 ? 2 * atan(tan(fov / 2) / a) : fov`. Orthographic views: the angle a perspective view at the same
     * distance would need to show the same width.
     */
    fov: number
    /** Orthographic views: the width the view shows across the larger side of the window, in world units */
    orthoSize?: number
    /** `'camera'`: the name of the camera object the viewport looked through */
    camera?: string
}

function listOf(lb: any): any[] {
    const out: any[] = []
    for (let x = lb?.first; x && out.length < 10000; x = x.next) out.push(x)
    return out
}

const rectArea = (r: any) => Math.max(0, (r?.xmax ?? 0) - (r?.xmin ?? 0)) * Math.max(0, (r?.ymax ?? 0) - (r?.ymin ?? 0))

// The screen shown in a window: its workspace's layout since 2.80, the window's screen before.
const windowScreen = (window: any) => window?.workspace_hook?.act_layout?.screen ?? window?.screen

// Blender Z-up → Y-up, as the importer turns objects (a rotation of -90° about X): (x, y, z) → (x, z, -y)
const toYup = (v: ArrayLike<number>): [number, number, number] => [v[0], v[2], -v[1]]

// Hamilton product a·b of (x, y, z, w) quaternions
function qmul(a: number[], b: number[]): [number, number, number, number] {
    const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b
    return [
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    ]
}

// Rotate v by the (x, y, z, w) quaternion q
function qrotate(q: number[], v: number[]): [number, number, number] {
    const [x, y, z] = qmul(qmul(q, [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]])
    return [x, y, z]
}

const Q_ZUP_TO_YUP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2] // -90° about X

/**
 * The 3D viewport a file opens with: in the window showing the scene called `sceneName` (default: the one open when
 * the file was saved), the largest 3D viewport of its screen. Undefined when the file has no saved 3D viewport
 * (a file saved without its interface, or from before Blender 2.50).
 */
function savedViewport(file: ParsedBlend, scene: any): {v3d: any, rv3d: any} | undefined {
    const windows: any[] = file.objects.wmWindow ?? []
    const screens: any[] = []
    // the windows showing the scene first
    for (const window of windows.filter(win => !win.scene || win.scene === scene).concat(windows)) {
        const s = windowScreen(window)
        if (s && !screens.includes(s)) screens.push(s)
    }
    const curscreen = file.objects.FileGlobal?.[0]?.curscreen
    if (curscreen && !screens.includes(curscreen)) screens.push(curscreen)
    for (const screen of screens) {
        const areas = listOf(screen.areabase).filter(a => a.spacetype === SPACE_VIEW3D && a.spacedata?.first?.spacetype === SPACE_VIEW3D)
        areas.sort((a, b) => rectArea(b.totrct) - rectArea(a.totrct))
        for (const area of areas) {
            // the open space's regions are the area's; a quad view has four window regions: the largest
            const regions = listOf(area.regionbase).filter(r => r.regiontype === RGN_TYPE_WINDOW && r.regiondata)
            regions.sort((a, b) => rectArea(b.winrct) - rectArea(a.winrct))
            if (regions[0]) return {v3d: area.spacedata.first, rv3d: regions[0].regiondata}
        }
    }
    return undefined
}

/**
 * The view Blender shows when it opens the file (with Load UI, its default): the saved 3D viewport of the scene
 * called `sceneName` (default: the one open when the file was saved). Undefined when the file has no saved 3D
 * viewport. Ported from Blender: `ED_view3d_to_m4` (the view matrix from the view rotation, centre and distance),
 * `BKE_camera_params_from_view3d` and `BKE_camera_params_compute_viewplane` (the viewport's lens on a 36 mm
 * sensor fitted to the larger side, zoomed 2×), and the camera a viewport looks through (`blendfile.cc`: the scene's
 * camera unless the viewport has its own, unlocked one).
 *
 * Not followed: a viewport locked to an object or to the 3D cursor (View Lock) is centred on it, not on its saved
 * centre.
 *
 * To open a model the way Blender does, put the viewer's camera at {@link BlendViewport.position}, looking at
 * {@link BlendViewport.target}, with the {@link BlendViewport.fov} converted to the window (after transforming
 * both points by the imported root's world matrix, if the root was moved or scaled).
 */
export function blendViewport(file: ParsedBlend, sceneName?: string): BlendViewport | undefined {
    const scene = chosenScene(file, sceneName)
    const saved = savedViewport(file, scene)
    if (!saved) return undefined
    const {v3d, rv3d} = saved
    const ofs: ArrayLike<number> = rv3d.ofs ?? [0, 0, 0]
    const vq: ArrayLike<number> = rv3d.viewquat ?? [1, 0, 0, 0] // Blender order: w, x, y, z
    const dist = typeof rv3d.dist === 'number' ? rv3d.dist : 10
    const lens = Math.max(typeof v3d.lens === 'number' ? v3d.lens : 50, 1e-9)

    if (rv3d.persp === RV3D_CAMOB) {
        // blendfile.cc: a viewport locked to the scene (the default), or without a camera of its own, uses the scene's
        const camera = (!v3d.camera || v3d.scenelock) ? scene?.camera ?? v3d.camera : v3d.camera
        // position, rotation and fov here are the viewport's own view, the one Blender returns to on leaving the camera
        if (camera?.aname) return {...viewportView(ofs, vq, dist, lens), type: 'camera', camera: camera.aname}
    }
    const view = viewportView(ofs, vq, dist, lens)
    if (rv3d.persp === RV3D_ORTHO) {
        // BKE_camera_params_from_view3d: ortho_scale = dist * sensor / lens; compute_viewplane: × zoom across the fit side
        const orthoSize = dist * VIEWPORT_SENSOR / lens * VIEWPORT_ZOOM
        return {...view, type: 'orthographic', orthoSize}
    }
    return {...view, type: 'perspective'}
}

// ED_view3d_to_m4: the view's rotation is the inverse of viewquat, its position the centre (-ofs) moved back by
// dist along the view's +Z. compute_viewplane: half the larger side spans sensor · zoom / (2 · lens) at distance 1.
function viewportView(ofs: ArrayLike<number>, vq: ArrayLike<number>, dist: number, lens: number) {
    // iviewquat = {-w, x, y, z}: the same rotation as the conjugate, the view-to-world rotation (Blender Z-up)
    const qBlender = [vq[1], vq[2], vq[3], -vq[0]]
    const back = qrotate(qBlender, [0, 0, dist])
    const posBlender = [back[0] - ofs[0], back[1] - ofs[1], back[2] - ofs[2]]
    const len = Math.hypot(...qBlender) || 1
    const quaternion = qmul(Q_ZUP_TO_YUP, qBlender.map(c => c / len))
    const fov = 2 * Math.atan(VIEWPORT_SENSOR * VIEWPORT_ZOOM / (2 * lens)) * 180 / Math.PI
    return {
        position: toYup(posBlender),
        quaternion,
        target: toYup([-ofs[0], -ofs[1], -ofs[2]]),
        fov,
    }
}
