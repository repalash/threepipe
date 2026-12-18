/**
 * hay-bale: 1 tile. Three bevelled straw bales stacked two and one (the top one turned), each tied with two rope bands,
 * and a pitchfork leaning on the stack.
 */
import {paint, must} from '../lib.mjs'
import {tube, box, place, variants} from './kit.mjs'

export default async s => {
    await variants(s, 'hay-bale', [['', {}]], async(s, _, name) => {
        const L = 1.1, W = 0.55, Hh = 0.5
        const bales = [[[-0.05, Hh / 2, -0.32], 0.05], [[0.0, Hh / 2, 0.3], -0.06], [[0.0, Hh * 1.5, 0.0], 1.45]]
        for (let i = 0; i < bales.length; i++) {
            const [at, yaw] = bales[i], nm = `${name}-bale${i}`
            await box(s, nm, [L, Hh, W], [0, 0, 0], {bevel: 0.07, segs: 2})
            for (const bx of [-0.28, 0.28]) {
                const hw = W / 2 + 0.012, hh = Hh / 2 + 0.012
                await tube(s, `${nm}-band${bx}`, [[bx, -hh, -hw], [bx, -hh, hw], [bx, hh, hw], [bx, hh, -hw]], 0.022, null, 4, {closed: true})
            }
            await place(s, [nm, `${nm}-band*`], {rot: [0, yaw, 0], move: at})
        }
        // pitchfork: handle leaning on the bales, three iron tines at the top
        const foot = [0.95, 0, 0.75], top = [0.45, 1.45, 0.2]
        await tube(s, `${name}-fork-handle`, [foot, top], 0.03, null, 6)
        const d = [top[0] - foot[0], top[1] - foot[1], top[2] - foot[2]], l = Math.hypot(...d), u = d.map(c => c / l)
        const side = [0.7, 0, -0.7]
        await tube(s, `${name}-fork-bar`, [[top[0] - side[0] * 0.13, top[1], top[2] - side[2] * 0.13], [top[0] + side[0] * 0.13, top[1], top[2] + side[2] * 0.13]], 0.025, null, 4)
        for (const k of [-1, 0, 1]) {
            const b = [top[0] + side[0] * 0.12 * k, top[1], top[2] + side[2] * 0.12 * k]
            await tube(s, `${name}-fork-tine${k}`, [b, [b[0] + u[0] * 0.32, b[1] + u[1] * 0.32, b[2] + u[2] * 0.32]], 0.02, [1, 0.5], 4)
        }
        await paint(s, `${name}-bale0`, 'thatch')
        await paint(s, `${name}-bale1`, 'thatch')
        await paint(s, `${name}-bale2`, 'thatch')
        for (let i = 0; i < 3; i++) await paint(s, `${name}-bale${i}-band*`, 'rope')
        await paint(s, `${name}-fork-handle`, 'timber-light')
        await paint(s, `${name}-fork-bar`, 'iron')
        await paint(s, `${name}-fork-tine*`, 'iron')
    })
}
