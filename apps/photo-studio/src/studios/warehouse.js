// The Creative Warehouse: from the set kit of Light Studio (README.md, Walk-in studios)
import * as T from 'threepipe'
import {contactBelow, mergePieces, mirrorAt, sunMeter, sunShadows} from './hall-parts.js'
import {pieces, V} from './forms.js'
import {furnish, room} from './warehouse-room.js'
import {surfaces} from './warehouse-light.js'

const STAND = V(0, 0.95, 0) // the product on the podium
/** Light of one disc: 8 / (.81 + d²) at the podium, over its solid angle as a share of the half sphere, (radius / distance)² */
const far = V(2.99, 1.957, 0.635).distanceTo(STAND),
    BEAM = 8 / (0.81 + far * far) / (0.15 / (0.8 * far)) ** 2
export const warehouse = {
    files: 'https://files.threepipe.org/a/65194a03721d9d4a/',
    film: [0.59, 0.47],
    async build({scene, U, u, files}) {
        for (const k of ['key', 'fill', 'readLamp', 'shelf']) U(k, 1)
        for (const k of ['reflected', 'spin']) U(k, 0)
        for (const k of ['neon0', 'neon1']) U(k, V())
        for (const k of ['contact', 'mirror', 'shadow']) U(k, null)
        for (const k of ['reflectPV', 'sunPV']) U(k, new T.Matrix4())
        U('pink', V(0.944, 0.007, 0.174))
        U('bolt', V(1, 0.003, 0.296))
        U('rings', V(0.001, 0.894, 1))
        const mat = await surfaces(u, files),
            tools = pieces(scene, mat)
        room(tools)
        const {flats, sweep, tripod} = furnish(tools),
            glass = o => ['window', 'sky'].includes(o.name)
        flats.forEach((o, i) => u['neon' + i].value.copy(o.position))
        tripod.position.set(3.657, 0, 3.873)
        mergePieces(scene)
        const contact = contactBelow(scene, {x: 7, z: 8, y: 0.008, tall: 1.326, above: 0.008, fade: [50, 8, 2.2], size: 1536, leave: [sweep]}),
            mirror = mirrorAt(0, 1152),
            sun = sunShadows(scene, u, {x: 11, y: 8, away: Math.hypot(21, 9.75, 7.17), far: 46, open: glass}),
            podium = scene.getObjectByName('Podium')
        // The two Fresnel lamps light the podium by a formula (`spot` in the materials), and their lenses look past it. What the product sees
        // instead: two discs in their direction, in front of the stands, that give the same light there
        const beams = [-1, 1].map(side => {
            const disc = new T.Mesh(new T.CircleGeometry(0.15, 48), new T.MeshBasicMaterial({side: T.DoubleSide}))
            disc.position.set(side * 2.99, 1.957, 0.635).sub(STAND).multiplyScalar(0.8).add(STAND)
            disc.lookAt(STAND)
            disc.visible = false
            scene.add(disc)
            return disc
        })
        const standing = ['Fresnel', 'Patch cable', 'Tie downs', 'Vent fins', 'Road case', 'Film cart', 'Work bench', 'Prints', 'Fern', 'Stock']
        return {
            sun: true,
            sunSeen: sunMeter(u),
            gear: [...flats, ...scene.children.filter(o => standing.includes(o.name))],
            plinth: [podium],
            camera: tripod,
            open: o => glass(o) || o.name === 'bulb',
            refresh(gl) {
                u.contact.value = contact(gl)
                sun(gl)
            },
            reflect(camera, shoot, around) {
                u.mirror.value = null
                for (const o of beams) {
                    o.visible = around
                    o.material.color.setRGB(1, 0.869, 0.746).multiplyScalar(BEAM * u.readLamp.value)
                }
                if (around) return
                u.reflected.value = 1
                u.mirror.value = mirror(camera, shoot, u.reflectPV.value)
                u.reflected.value = 0
            },
        }
    },
}
