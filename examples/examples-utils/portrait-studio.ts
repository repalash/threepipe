import {
    AdaptiveResolutionPlugin,
    AmbientLight2,
    DataTexture,
    DataUtils,
    HalfFloatType,
    isIOSBrowser,
    LinearFilter,
    LinearSRGBColorSpace,
    RectAreaLight2,
    RGBAFormat,
    type ThreeViewer,
    Vector3,
} from 'threepipe'
import {SkinPlugin} from '@threepipe/plugin-human'
import {AreaLightShadowPlugin, type PortraitCameraPlugin, TemporalAAPlugin} from '@threepipe/webgi-plugins'

/**
 * Safari on an iPhone reloads a page that uses more than about 1 GB, and other phones are not far from that. At the size of their
 * screens half the size of all maps shows the same. `?quality=phone` and `?quality=full` in the address choose by hand
 */
export const onPhone = (() => {
    const asked = new URLSearchParams(location.search).get('quality')
    return asked ? asked === 'phone' : isIOSBrowser() || /Android/.test(navigator.userAgent) || ((navigator as any).deviceMemory ?? 8) <= 4
})()

/** Smaller shadows and light in the skin */
export function saveMemory(viewer: ThreeViewer) {
    const shadows = viewer.getPlugin(AreaLightShadowPlugin), skin = viewer.getPlugin(SkinPlugin)
    if (shadows) shadows.size = 2048
    if (skin) skin.mapSize = 512
}

export function portraitStudio(viewer: ThreeViewer, lens: PortraitCameraPlugin, onView?: () => void) {
    // thin hair flickers while the camera moves: the frames before smooth it, with a sharp filter that keeps the skin sharp
    viewer.addPluginSync(new TemporalAAPlugin()).pass!.sharpHistory = true
    if (onPhone) saveMemory(viewer)
    // a slow GPU draws fewer pixels while something moves
    const speed = viewer.addPluginSync(new AdaptiveResolutionPlugin())
    const state = {lightAngle: -30, lightHeight: 38, lightSize: 1, key: 1, fill: 1, rim: 1, room: 1}
    const key = new RectAreaLight2(0xffffff, 1, 1, 1), fill = new RectAreaLight2(0xffffff, 1, 3.6, 2.4), rim = new RectAreaLight2(0xffffff, 1, 0.3, 1.4)
    const room = new AmbientLight2(0xffffff, 1), center = new Vector3(0, -0.01, 0.05)
    const setLights = () => {
        const place = (light: RectAreaLight2, color: number[], power: number, angle: number, height: number, distance: number) => {
            const a = angle * Math.PI / 180, h = height * Math.PI / 180
            light.color.setRGB(color[0], color[1], color[2]).multiplyScalar(0.756)
            light.intensity = power
            light.visible = power > 0
            light.position.set(Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h)).multiplyScalar(distance).add(center)
            light.lookAt(center)
        }
        // the same light from a lamp of any size
        key.width = 1.25 * state.lightSize
        key.height = 2.1 * state.lightSize
        place(key, [3.855, 4.007, 4.263], state.key / state.lightSize ** 2, state.lightAngle, state.lightHeight, 1.3)
        place(fill, [0.328, 0.341, 0.363], state.fill, 101, 15, 1.7)
        place(rim, [3.064, 3.125, 3.226], state.rim, 136, 25, 1.4)
        room.color.setRGB(0.111, 0.11, 0.109)
        room.intensity = state.room
        for (const l of [key, fill, rim, room]) l.setDirty()
    }
    for (const l of [key, fill, rim, room]) viewer.scene.addObject(l)
    setLights()

    // the wall: a soft spot beside the head
    const w = 96, h = 64, data = new Uint16Array(w * h * 4)
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const u = (x / (w - 1) * 1.05 - 0.525 - 0.44) / 0.74, s = (y / (h - 1) * 0.74 - 0.37 + 0.144) / 0.5, l = 0.52 * (0.0164 + 0.0309 * Math.exp(-u * u - s * s))
            data.set([0.974 * l, l, 1.091 * l, 1].map(c => DataUtils.toHalfFloat(c)), 4 * (y * w + x))
        }
    }
    const wall = new DataTexture(data, w, h, RGBAFormat, HalfFloatType)
    wall.minFilter = wall.magFilter = LinearFilter
    wall.colorSpace = LinearSRGBColorSpace
    wall.needsUpdate = true
    viewer.scene.backgroundColor = null
    viewer.scene.background = wall as any

    const camera = viewer.scene.mainCamera
    ;(camera as any).fov = 14.4
    camera.autoNearFar = false
    camera.near = 0.05
    camera.far = 10
    lens.aperture = 0.0085
    const views: Record<string, [number[], number[]]> = {
        'Three quarter': [[0.409, 0.083, 1.47], [-0.004, 0.004, 0.03]],
        Front: [[0, 0.03, 1.5], [0, 0.004, 0.03]],
        Side: [[1.45, 0.03, 0.15], [0, 0.004, 0.02]],
        Back: [[-0.5, 0.1, -1.4], [0, 0, 0]],
        'Close up': [[0.12, 0.03, 0.5], [0.012, 0.014, 0.08]],
    }
    const view = (name: string) => {
        const [from, to] = views[name]
        camera.position.fromArray(from)
        camera.target.fromArray(to)
        camera.setDirty()
        onView?.()
    }
    view('Three quarter')

    const slider = (label: string, name: keyof typeof state, min: number, max: number) => ({type: 'slider', label, bounds: [min, max], property: [state, name], onChange: setLights})
    const lensSlider = (label: string, name: 'aperture' | 'exposure' | 'contrast' | 'grain', min: number, max: number) => ({type: 'slider', label, bounds: [min, max], property: [lens, name]})
    return {
        view, state, setLights, speed,
        /** Sharp at the nearer one of these */
        focusOn(eyes: () => {getWorldPosition(v: Vector3): Vector3}[] | undefined) {
            const v = new Vector3(), way = new Vector3()
            viewer.addEventListener('preRender', () => {
                const list = eyes()
                if (!list) return
                camera.getWorldDirection(way)
                const d = Math.min(...list.map(e => e.getWorldPosition(v).sub(camera.position).dot(way))) - 0.012
                if (Math.abs(d - lens.focus) > 1e-3 && d > 0.05) lens.focus = d
            })
        },
        lightUi: {type: 'folder', label: 'Light', children: [
            slider('Angle', 'lightAngle', -180, 180), slider('Height', 'lightHeight', -20, 80), slider('Size', 'lightSize', 0.1, 1.5),
            slider('Key', 'key', 0, 3), slider('Fill', 'fill', 0, 4), slider('Rim', 'rim', 0, 4), slider('Room', 'room', 0, 6),
        ]},
        cameraUi: {type: 'folder', label: 'Camera', children: [
            ...Object.keys(views).map(name => ({type: 'button', label: name, value: () => view(name)})),
            lensSlider('Aperture', 'aperture', 0, 0.03), lensSlider('Exposure', 'exposure', 0.3, 5), lensSlider('Contrast', 'contrast', 0.8, 2), lensSlider('Grain', 'grain', 0, 0.05),
        ]},
    }
}
