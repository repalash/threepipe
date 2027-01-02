// The Luxury Apartment: from the set kit of Light Studio (README.md, Walk-in studios)
import * as T from 'threepipe'
import {furnish, room} from './apartment-room.js'
import {surfaces} from './apartment-light.js'
import {contactBelow, mergePieces, mirrorAt} from './hall-parts.js'
import {pieces, V} from './forms.js'

export const apartment = {
    files: 'https://files.threepipe.org/a/79ed2964e48c8745/',
    film: [0.72, 0.46],
    async build({scene, U, u, files}) {
        for (const k of ['key', 'fill', 'readLamp', 'shelf']) U(k, 1)
        for (const k of ['reflected', 'macro', 'probePass']) U(k, 0)
        for (const k of ['arc', 'desk', 'chair']) U(k, V())
        for (const k of ['contact', 'mirror']) U(k, null)
        U('reflectPV', new T.Matrix4())
        const mat = await surfaces(u, files),
            tools = pieces(scene, mat)
        room(tools)
        const {sofa, chair, table, arc, side} = furnish(tools),
            light = arc.children.find(o => o.name === 'opal').position.clone()
        mergePieces(scene)
        const bulb = arc.children.find(o => o.name === 'opal')
        u.arc.value.copy(arc.position).add(light)
        u.desk.value.copy(side.position).add(V(0, 1.164, 0))
        u.chair.value.copy(chair.position)
        const contact = contactBelow(scene, {x: 4.3, z: 3.8, y: 0.0241, tall: 0.91, above: 0.024, fade: [54, 12, 2]}),
            mirror = mirrorAt(0.372, 1152),
            bottle = V(-0.181, 0.372, 0.101)
        let stood = null
        return {
            gear: [sofa, chair, arc, side],
            plinth: [table],
            lamp: [bulb],
            open: o => ['city', 'linen', 'opal', 'pleat', 'dome', 'glass'].includes(o.name),
            refresh(gl) {
                if (stood === table.visible) return
                stood = table.visible
                u.contact.value = contact(gl)
            },
            reflect(camera, shoot, around) {
                u.macro.value = around ? 0 : T.MathUtils.smoothstep(1.22 - camera.position.distanceTo(bottle), 0.04, 0.62)
                u.probePass.value = +around
                u.mirror.value = null
                if (around || !table.visible) return
                u.reflected.value = 1
                u.mirror.value = mirror(camera, shoot, u.reflectPV.value)
                u.reflected.value = 0
            },
        }
    },
}
