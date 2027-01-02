// The Rooftop: from the set kit of Light Studio (README.md, Walk-in studios)
import * as T from 'threepipe'
import {contactBelow, mergePieces, mirrorAt, sunMeter, sunShadows} from './hall-parts.js'
import {pieces, pi, V} from './forms.js'
import {surfaces} from './rooftop-light.js'
import {furnish, room, world} from './rooftop-room.js'

const {smoothstep, lerp, clamp, radToDeg} = T.MathUtils
/** The light of the sun at this height (the sine of its elevation), as in the materials: white at noon, orange and then red at the horizon */
const sunlight = h =>
    [
        [1.83, 7.12],
        [1.693, 1.8],
        [1.49, 0.279],
    ].map(([noon, low]) => lerp(noon, low, 1 - smoothstep(h, 0.246, 0.62)) * smoothstep(h, -0.022, 0.084))
/** About the hour at which the sun stands there: it moves the clouds. It goes from east (-x) to west */
const hourOf = L => {
    const elevation = radToDeg(Math.asin(clamp(L.y, -1, 1))),
        half = Math.asin(clamp(elevation / 60, -1, 1)) * (12 / pi)
    return L.x < 0 ? 6 + half : 18 - half
}
/** Where the set kit has the sun at this hour */
const sunAt = hour => {
    const a = ((hour - 6) * pi) / 12,
        up = Math.sin(a)
    return V(-Math.cos(a) * 0.291, up * (0.806 + 0.494 * up * up), -0.943 + 0.52 * up).normalize()
}
export const rooftop = {
    film: [0.657, 0.485],
    far: 1200,
    async build({scene, U, u, files}) {
        for (const k of ['key', 'fill', 'wet']) U(k, 1)
        for (const k of ['reflected', 'spin']) U(k, 0)
        for (const k of ['contact', 'mirror', 'shadow', 'localMap']) U(k, null)
        for (const k of ['reflectPV', 'sunPV']) U(k, new T.Matrix4())
        U('hour', HOUR)
        u.sunDir = u.L
        const mat = await surfaces(u, files),
            tools = pieces(scene, mat)
        room(tools)
        const {flats, tripod} = furnish(tools),
            city = world(tools)
        tripod.position.set(1.61, 0, 2.23)
        mergePieces(scene)
        const contact = contactBelow(scene, {x: 9, z: 10, y: 0.008, tall: 1.326, above: 0.008, fade: [50, 8, 2.2], size: [1536, 1536], leave: [city]}),
            mirror = mirrorAt(0, 1152),
            sun = sunShadows(scene, u, {x: 14, y: 13, away: 33, far: 71, size: [2048, 2048], open: o => o.parent === city}),
            around = new T.WebGLCubeRenderTarget(128, {generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter}),
            drum = scene.getObjectByName('Drum')
        // The light from the front, which the drum gets by a formula (`fill` in the materials). What the product sees instead: a soft disc
        const front = new T.Mesh(new T.CircleGeometry(0.35, 48), new T.MeshBasicMaterial({side: T.DoubleSide}))
        front.visible = false
        front.position.set(-1, 0.4, 0.652).normalize().add(STAND)
        front.lookAt(STAND)
        scene.add(front)
        return {
            sun: true,
            sunSeen: sunMeter(u),
            gear: flats,
            plinth: [drum],
            camera: tripod,
            open: o => o.parent === city || o.name === 'lamp',
            /** The light of the sun now, as a share of what it has where the first lamp begins */
            cast() {
                const begin = sunlight(sunAt(HOUR).y)
                return sunlight(u.L.value.y).map((x, i) => x / begin[i])
            },
            refresh(gl, shoot, aim, shootAround) {
                u.hour.value = HOUR + hourOf(u.L.value) - hourOf(sunAt(HOUR))
                u.contact.value = contact(gl)
                sun(gl)
                u.localMap.value = null
                u.reflected.value = 2
                shootAround(V(0, 0.788, 0), around)
                u.reflected.value = 0
                u.localMap.value = around.texture
            },
            reflect(camera, shoot, around360) {
                u.mirror.value = null
                front.visible = around360
                front.material.color.setRGB(0.79, 0.812, 1).multiplyScalar((FRONT / 0.35 ** 2) * u.fill.value)
                u.reflected.value = around360 ? 2 : 0
                if (around360) return
                u.reflected.value = 1
                u.mirror.value = mirror(camera, shoot, u.reflectPV.value)
                u.reflected.value = 0
            },
        }
    },
}
/** The hour of the first picture of this studio, its `light` in places.js */
const HOUR = 17.17
const STAND = V(0, 0.6, 0) // the product on the drum
const FRONT = 0.532 // the light of the disc on what faces it
