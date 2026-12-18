/**
 * tent: a soldier's A-frame tent, 1.5x1 tiles, door to +z. A canvas prism with a recessed dark doorway and its flaps
 * rolled and tied back, front and back poles standing above the ridge with a ridge pole between, a team band along both
 * eaves, a team pennant on the front pole, guy ropes to stakes, and a bedroll at the door.
 */
import {paint, must} from '../lib.mjs'
import {tube, prism, blob, variants} from './kit.mjs'

export default async s => {
    await variants(s, 'tent', [['', {}]], async(s, _, name) => {
        const W = 1.2, H = 2.0, Z = 1.4 // half width, ridge height, half length
        // the canvas sags a little between ridge and eaves
        await prism(s, `${name}-canvas`, [[-W, 0], [W, 0], [W * 0.5 - 0.06, H * 0.5 - 0.05], [0, H], [-W * 0.5 + 0.06, H * 0.5 - 0.05]], -Z, Z)
        // doorway: a triangular recess 0.3 deep, with a dark back
        const dw = 0.55, dh = 1.35
        await prism(s, `${name}-door-cut`, [[-dw, -0.1], [dw, -0.1], [0, dh]], Z - 0.3, Z + 0.2)
        await must(s, {op: 'boolean', object: `${name}-canvas`, with: `${name}-door-cut`})
        await prism(s, `${name}-door-dark`, [[-dw * 0.97, 0], [dw * 0.97, 0], [0, dh * 0.97]], Z - 0.3, Z - 0.24)
        // flaps rolled and tied back either side of the door, along the canvas slope
        for (const sx of [-1, 1]) {
            const a = [sx * (dw + 0.12), 0.05, Z + 0.07], b = [sx * 0.08, dh + 0.18, Z + 0.07]
            await tube(s, `${name}-flap${sx}`, [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Z + 0.09], b], 0.075, [0.8, 1.1, 0.7], 6)
            await tube(s, `${name}-tie${sx}`, [[a[0] * 0.75 + b[0] * 0.25 - 0.02 * sx, a[1] * 0.75 + b[1] * 0.25, Z + 0.0], [a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25 + 0.02, Z + 0.2]], 0.03, null, 4)
        }
        // team bands along both eaves: thin slabs lying on the slopes
        const ang = Math.atan2(H, W), slope = Math.hypot(W, H)
        for (const sx of [-1, 1]) {
            const t = 0.12 // centre of the band, fraction up the slope
            const cx = sx * W * (1 - t), cy = H * t
            const nx = sx * Math.sin(ang), ny = Math.cos(ang) // outward normal of the slope
            await must(s, {op: 'primitive', type: 'cube', name: `${name}-band${sx}`, width: slope * 0.2, height: 0.05, depth: 2 * Z + 0.04,
                position: [cx + nx * 0.02, cy + ny * 0.02, 0], rotation: [0, 0, sx * -ang + 0]})
            await must(s, {op: 'applyTransform', object: `${name}-band${sx}`})
        }
        // poles and the ridge
        for (const z of [-Z - 0.05, Z + 0.05]) await tube(s, `${name}-pole${z > 0 ? 'f' : 'b'}`, [[0, 0, z], [0, H + 0.35, z]], 0.055, null, 6)
        await tube(s, `${name}-ridge`, [[0, H + 0.03, -Z - 0.2], [0, H + 0.03, Z + 0.2]], 0.05, null, 6)
        // pennant on the front pole
        await prism(s, `${name}-pennant`, [[0, H + 0.08], [0, H + 0.34], [0.62, H + 0.2]], Z + 0.03, Z + 0.07)
        // guy ropes from the pole tops to stakes, front and back
        for (const sz of [-1, 1]) {
            const top = [0, H + 0.2, sz * (Z + 0.05)], st = [0, 0.18, sz * (Z + 1.05)]
            await tube(s, `${name}-rope${sz}`, [top, st], 0.022, null, 4)
            await tube(s, `${name}-stake${sz}`, [[0, -0.05, sz * (Z + 1.05)], [0, 0.25, sz * (Z + 1.1)]], 0.04, [1, 0.6], 4)
        }
        // a bedroll at the door
        await must(s, {op: 'primitive', type: 'cylinder', name: `${name}-bedroll`, radius: 0.16, height: 0.8, segments: 8, axis: 'x', position: [0.95, 0.16, Z + 0.45], rotation: [0, 0.35, 0]})
        await must(s, {op: 'primitive', type: 'cylinder', name: `${name}-bedroll-strap`, radius: 0.175, height: 0.06, segments: 8, axis: 'x', position: [0.95, 0.16, Z + 0.45], rotation: [0, 0.35, 0]})
        await must(s, {op: 'applyTransform', object: [`${name}-bedroll`, `${name}-bedroll-strap`]})
        await paint(s, `${name}-canvas`, 'cloth')
        await paint(s, `${name}-flap*`, 'cloth')
        await paint(s, `${name}-door-dark`, 'leather')
        await paint(s, `${name}-bedroll`, 'leather')
        await paint(s, `${name}-band*`, 'team')
        await paint(s, `${name}-pennant`, 'team')
        await paint(s, `${name}-pole*`, 'timber')
        await paint(s, `${name}-ridge`, 'timber')
        await paint(s, `${name}-stake*`, 'timber')
        await paint(s, `${name}-rope*`, 'rope')
        await paint(s, `${name}-tie*`, 'rope')
        await paint(s, `${name}-bedroll-strap`, 'rope')
    })
}
