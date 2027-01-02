// The Jewellery Atelier: from the set kit of Light Studio (README.md, Walk-in studios)
import * as T from 'threepipe'
import {surfaces} from './atelier-light.js'
import {outfit, shell} from './atelier-room.js'
import {contactBelow, mergePieces, mirrorAt} from './hall-parts.js'
import {pieces} from './forms.js'

export const atelier = {
    curve: 'c=pow(clamp((c*(2.43*c+.06))/(c*(2.37*c+.67)+.15),0.,1.),vec3(.465));',
    exposure: 1.11,
    async build({scene, U, u, files}) {
        for (const [k, value] of Object.entries({key: 1.5, fill: 0.85, rear: 1, desk: 1, windowLight: 1, ceiling: 0.32, reverse: 0})) U(k, value)
        U('mirror', null)
        U('reflectPV', new T.Matrix4())
        U('stool', new T.Vector2(1.785, 1.42))
        const tools = pieces(scene, await surfaces(u, files))
        shell(tools)
        outfit(tools)
        mergePieces(scene)
        const named = name => scene.children.filter(o => o.name === name),
            [tent] = named('Box'),
            walls = tent.children.filter(o => ['left', 'right', 'back'].includes(o.name)),
            contact = contactBelow(scene, {at: [1.8, 0.535], x: 0.9, z: 0.485, y: 0.87021, tall: 0.51, above: 0.87, fade: [174, 55, 17], size: [1024, 512]}),
            mirror = mirrorAt(0.882, 1152)
        let stood = null
        return {
            gear: [...walls, ...named('Edge binding'), ...named('Strip'), ...named('Shade'), ...named('Lamp'), ...named('Stool')],
            // A product too large for the light box stands on the bench
            plinth: [tent, ...named('Edge binding'), ...named('Strip')],
            lamp: [...walls.filter(o => o.name === 'right'), ...named('Strip')[0].children],
            open: o => ['left', 'right', 'back', 'glass', 'strip', 'bulb', 'mini'].includes(o.name),
            refresh(gl) {
                if (stood === tent.visible) return
                stood = tent.visible
                u.occlusion.value = contact(gl)
            },
            reflect(camera, shoot, around) {
                u.mirror.value = null
                // the glossy floor of the light box mirrors the product alone: nothing of the room is on layer 1
                if (!around && tent.visible) u.mirror.value = mirror(camera, shoot, u.reflectPV.value, 1)
            },
        }
    },
}
