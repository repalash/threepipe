import {
    AdaptiveResolutionPlugin,
    AmbientLight2,
    DataTexture,
    DataUtils,
    HalfFloatType,
    isIOSBrowser,
    LinearFilter,
    LinearSRGBColorSpace,
    ProgressivePlugin,
    RectAreaLight2,
    RGBAFormat,
    SSAAPlugin,
    ThreeViewer,
    Vector3,
} from 'threepipe'
import {CharacterPlugin} from '@threepipe/plugin-character'
import {SkinPlugin} from '@threepipe/plugin-human'
import {AreaLightShadowPlugin, PortraitCameraPlugin, SoftboxPlugin, TemporalAAPlugin} from '@threepipe/webgi-plugins'

/** A phone has no room for the large maps. `?quality=phone` and `?quality=full` choose by hand */
export const small = (() => {
    const asked = new URLSearchParams(location.search).get('quality')
    return asked ? asked === 'phone' : isIOSBrowser() || /Android/.test(navigator.userAgent) || ((navigator as any).deviceMemory ?? 8) <= 4
})()

/** A lamp: power, angle to the side, height (degrees), distance, width, height of its surface (m), and its colour */
type Lamp = [number, number, number, number, number, number, [number, number, number]?]
interface Look {key: Lamp, fill: Lamp, rim: Lamp, room: number, /** Colours of the wall: beside the head, and far from it */ wall: [number[], number[]]}
const WARM: [number, number, number] = [1, 0.96, 0.9], WHITE: [number, number, number] = [1, 1, 1]
export const LOOKS = {
    Beauty: {key: [1.55, 6, 34, 1.3, 1.1, 1.3], fill: [1.1, -75, 10, 1.7, 3.6, 2.4], rim: [0.8, 136, 25, 1.4, 0.3, 1.4], room: 1.35, wall: [[0.166, 0.137, 0.12], [0.12, 0.099, 0.087]]},
    Night: {key: [1.35, -42, 30, 1.3, 0.9, 1.3, WARM], fill: [0.45, 70, 5, 1.8, 3, 2.4, [0.35, 0.75, 1]], rim: [3.6, 142, 18, 1.3, 0.5, 1.6, [0.3, 0.78, 1]], room: 0.5, wall: [[0.0045, 0.028, 0.036], [0.0012, 0.0075, 0.0105]]},
    Golden: {key: [2.6, 34, 16, 1.4, 0.5, 0.7, [1, 0.72, 0.45]], fill: [0.8, -60, 20, 1.7, 3.6, 2.4, [0.62, 0.78, 1]], rim: [2.4, -140, 22, 1.4, 0.4, 1.4, [1, 0.6, 0.3]], room: 1.3, wall: [[0.16, 0.07, 0.026], [0.045, 0.022, 0.014]]},
    Window: {key: [1.5, -78, 18, 1.2, 1.2, 1.9, [0.94, 0.98, 1]], fill: [0.25, 80, 5, 1.8, 3, 2.4], rim: [0.5, 150, 25, 1.4, 0.3, 1.4], room: 0.55, wall: [[0.052, 0.057, 0.062], [0.016, 0.018, 0.021]]},
} satisfies Record<string, Look>
export type LookName = keyof typeof LOOKS

/** Where the camera is: a place, what it looks at (m, the head is around 0), and how far the person is to the right in the picture, as a share of its width */
export interface Shot {from: [number, number, number], at: [number, number, number], fov?: number}
export const SHOTS = {
    Face: {from: [0.1, 0.02, 1.12], at: [0, 0.005, 0.03]},
    Bust: {from: [0.53, 0.01, 1.46], at: [0, -0.018, 0.02]},
    Front: {from: [0, 0.005, 1.5], at: [0, -0.014, 0.03]},
    Eye: {from: [0.075, 0.035, 0.42], at: [0.036, 0.018, 0.085]},
    Hair: {from: [0.35, 0.09, 1.25], at: [0, 0.02, 0]},
    Mouth: {from: [0.03, -0.045, 0.5], at: [0, -0.045, 0.09]},
    Ear: {from: [0.62, 0.02, 0.32], at: [0.06, -0.005, 0.0]},
    Profile: {from: [1.5, 0.0, 0.12], at: [0, -0.012, 0.02]},
} satisfies Record<string, Shot>
export type ShotName = keyof typeof SHOTS

/** The set: a viewer with four lamps, a wall and a portrait camera */
export function makeStage(canvas: HTMLCanvasElement) {
    const lens = new PortraitCameraPlugin(1.85)
    const viewer = new ThreeViewer({
        canvas, renderScale: 'auto', msaa: true, rgbm: false, tonemap: false, maxQueuedFrames: 2,
        plugins: [new ProgressivePlugin(64), SSAAPlugin, AreaLightShadowPlugin, SoftboxPlugin, CharacterPlugin, lens],
    })
    viewer.addPluginSync(new TemporalAAPlugin()).pass!.sharpHistory = true
    const speed = viewer.addPluginSync(new AdaptiveResolutionPlugin())
    if (small) {
        viewer.getPlugin(AreaLightShadowPlugin)!.size = 2048
        viewer.getOrAddPluginSync(SkinPlugin).mapSize = 512
    }
    const key = new RectAreaLight2(), fill = new RectAreaLight2(), rim = new RectAreaLight2(), room = new AmbientLight2(0xffffff, 1), center = new Vector3(0, -0.01, 0.05)
    for (const l of [key, fill, rim, room]) viewer.scene.addObject(l)

    const W = 96, H = 64, data = new Uint16Array(4 * W * H), wall = new DataTexture(data, W, H, RGBAFormat, HalfFloatType)
    wall.minFilter = wall.magFilter = LinearFilter
    wall.colorSpace = LinearSRGBColorSpace
    viewer.scene.backgroundColor = null
    viewer.scene.background = wall as any

    let look: LookName = 'Beauty', turned = 0, side = 0
    const light = (name: LookName = look, turn = turned) => {
        look = name
        turned = turn
        const l: Look = LOOKS[name], lamps: [RectAreaLight2, Lamp][] = [[key, l.key], [fill, l.fill], [rim, l.rim]]
        for (const [lamp, [power, angle, height, distance, w, h, color = WHITE]] of lamps) {
            const a = (angle + turn) * Math.PI / 180, b = height * Math.PI / 180
            // the colours of the lamps of portrait studios: a bit cool
            lamp.color.setRGB(2.914 * color[0], 3.029 * color[1], 3.223 * color[2])
            if (lamp === fill) lamp.color.multiplyScalar(0.085)
            if (lamp === rim) lamp.color.multiplyScalar(0.78)
            lamp.intensity = power
            lamp.width = w
            lamp.height = h
            lamp.position.set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)).multiplyScalar(distance).add(center)
            lamp.lookAt(center)
            lamp.setDirty()
        }
        room.color.setRGB(0.111, 0.11, 0.109)
        room.intensity = l.room
        room.setDirty()
        const [near, far] = l.wall
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const u = (x / (W - 1) - 0.5 - side - 0.12) / 0.42, v = (y / (H - 1) - 0.42) / 0.62, s = Math.exp(-u * u - v * v)
            data.set([0, 1, 2].map(k => DataUtils.toHalfFloat(far[k] + (near[k] - far[k]) * s)).concat(DataUtils.toHalfFloat(1)), 4 * (y * W + x))
        }
        wall.needsUpdate = true
        viewer.setDirty()
    }

    const camera = viewer.scene.mainCamera as any
    camera.autoNearFar = false
    camera.near = 0.05
    camera.far = 10
    lens.aperture = 0.006
    const from = new Vector3(), at = new Vector3(), way = new Vector3(), up = new Vector3(0, 1, 0)
    let moving = 0
    /** Goes to a shot. `right`: how far the person is to the right in the picture, as a share of its width */
    const shoot = (shot: Shot, right = 0, seconds = 0.9) => {
        const fov = shot.fov ?? 15.3, aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight)
        from.fromArray(shot.from)
        at.fromArray(shot.at)
        // narrow windows see less to the sides: stand back
        const tall = Math.max(1, 0.84 / aspect)
        from.sub(at).multiplyScalar(tall).add(at)
        // the person goes to the right when the camera and what it looks at go to the left
        const wide = 2 * from.distanceTo(at) * Math.tan(fov * Math.PI / 360) * aspect
        way.subVectors(at, from).cross(up).normalize().multiplyScalar(-right * wide)
        from.add(way)
        at.add(way)
        // on a phone the controls are below: the person goes up
        if (innerWidth <= 760) {
            const rise = 0.12 * wide / aspect
            from.y -= rise
            at.y -= rise
        }
        if (side !== right) {
            side = right
            light()
        }
        cancelAnimationFrame(moving)
        const a = camera.position.clone(), b = camera.target.clone(), f = camera.fov, to = from.clone(), toAt = at.clone(), t0 = performance.now()
        const step = () => {
            const t = seconds ? Math.min(1, (performance.now() - t0) / 1000 / seconds) : 1, e = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2
            camera.position.lerpVectors(a, to, e)
            camera.target.lerpVectors(b, toAt, e)
            camera.fov = f + (fov - f) * e
            camera.updateProjectionMatrix()
            camera.setDirty()
            if (t < 1) moving = requestAnimationFrame(step)
        }
        step()
    }
    canvas.addEventListener('pointerdown', () => cancelAnimationFrame(moving))
    light('Night')
    return {
        viewer, lens, speed, light, shoot,
        /** How far the person is to the right of the middle, as a share of the width */
        sideNow: () => side,
        /** Keeps the nearer one of these sharp */
        focusOn(eyes: () => {getWorldPosition(v: Vector3): Vector3}[] | undefined) {
            const v = new Vector3(), ahead = new Vector3()
            viewer.addEventListener('preRender', () => {
                const list = eyes()
                if (!list?.length) return
                camera.getWorldDirection(ahead)
                const d = Math.min(...list.map(e => e.getWorldPosition(v).sub(camera.position).dot(ahead))) - 0.012
                if (Math.abs(d - lens.focus) > 1e-3 && d > 0.05) lens.focus = d
            })
        },
        /** The picture after it was drawn some times, which makes it clean */
        async still(frames = 14, seconds = 10): Promise<ImageBitmap> {
            await new Promise<void>(done => {
                let n = 0
                const count = () => { if (++n >= frames) stop() }, stop = () => {
                        clearTimeout(late)
                        viewer.removeEventListener('postRender', count)
                        done()
                    }, late = setTimeout(stop, 1000 * seconds)
                // once: ProgressivePlugin goes on by itself, and each further one would begin the picture again
                viewer.addEventListener('postRender', count)
                viewer.setDirty()
            })
            return createImageBitmap((await viewer.getScreenshotBlob({mimeType: 'image/jpeg', quality: 92}))!)
        },
        /** The picture as it is on the screen, once it is still */
        async picture(type: 'image/jpeg' | 'image/png' = 'image/jpeg', quality = 0.92) { return viewer.getScreenshotBlob({mimeType: type, quality: type === 'image/png' ? 1 : quality * 100}) },
    }
}
export type Stage = ReturnType<typeof makeStage>
