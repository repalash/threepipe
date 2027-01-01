import {type Finish, iron, oak, Parts, zinc} from './parts.js'
import type {Recipe} from './recipe.js'

export function computer(c: Recipe['computer'], lod: number) {
    const p = new Parts(lod)
    const shell: Finish = ['paint', c.casing], band: Finish = ['paint', c.band]
    const key: Finish = ['paint', '#4a4541'], light: Finish = ['paint', c.phosphor]
    // Casing, plinth and a separate terminal keyboard. The front faces +Z.
    p.box(iron, [0, 0.009, -0.124], [0.422, 0.018, 0.37], 0.006)
    p.box(shell, [0, 0.196, -0.124], [0.472, 0.36, 0.422], 0.022)
    p.box(shell, [0, 0.196, 0.086], [0.48, 0.366, 0.067], 0.021)
    p.box(iron, [-0.023, 0.209, 0.12], [0.377, 0.283, 0.028], 0.013)
    p.box(['glass', '#112f2b'], [-0.023, 0.209, 0.132], [0.339, 0.246, 0.032], 0.016)
    p.box(band, [0, 0.046, 0.12], [0.442, 0.015, 0.004])
    p.box(shell, [0, 0.018, 0.247], [0.478, 0.036, 0.176], 0.008)
    if (lod === 0) return p
    p.box(iron, [0, 0.036, 0.247], [0.445, 0.005, 0.138])
    p.box(light, [-0.161, 0.297, 0.149], [0.017, 0.004, 0.001])
    for (const y of [0.22, 0.269]) p.box(iron, [0.194, y, 0.13], [0.034, 0.034, 0.028], 0.014)
    p.box(light, [0.194, 0.316, 0.121], [0.014, 0.009, 0.006], 0.003)
    for (let i = 0; i < c.vents; i++) {
        const x = (i - (c.vents - 1) / 2) * 0.016
        p.box(iron, [x, 0.376, -0.18], [0.007, 0.001, 0.116])
        if (lod >= 2) for (const s of [-1, 1]) p.box(iron, [s * 0.236, 0.27, x - 0.14], [0.001, 0.086, 0.007])
    }
    if (lod >= 2) {
        p.box(iron, [0, 0.12, -0.335], [0.32, 0.085, 0.005], 0.002)
        for (const x of [-0.095, 0, 0.095]) {
            p.box(zinc, [x, 0.126, -0.34], [0.063, 0.026, 0.008], 0.003)
            p.box(iron, [x, 0.126, -0.345], [0.046, 0.014, 0.005])
        }
        for (let row = 0; row < 4; row++) for (let col = 0; col < 15; col++) {
            const x = (col - 7) * 0.029, z = 0.194 + row * 0.027
            p.box(col === 14 || !col && !row ? band : key, [x, 0.044, z], [0.026, 0.015, 0.024], 0.003)
            if (lod === 3) p.box(shell, [x - 0.004, 0.0516, z - 0.003], [0.005, 0.0004, 0.0015])
        }
        p.box(key, [0, 0.044, 0.301], [0.185, 0.015, 0.023], 0.003)
    }
    if (lod === 3) {
        for (const x of [-0.196, 0.196]) for (const y of [0.062, 0.33]) {
            p.box(zinc, [x, y, -0.336], [0.009, 0.009, 0.004], 0.002)
            p.box(iron, [x, y, -0.338], [0.005, 0.001, 0.001])
        }
        for (let i = 0; i < 7; i++) p.box(iron, [0.194, 0.1 + i * 0.011, 0.12], [0.035, 0.004, 0.002])
    }
    return p
}

export function bench(lod: number) {
    const p = new Parts(lod)
    p.box(oak, [0, 0.79, 0], [1.84, 0.08, 0.96], 0.009)
    for (const x of [-0.81, 0.81]) {
        for (const z of [-0.38, 0.38]) p.box(iron, [x, 0.375, z], [0.07, 0.75, 0.07], 0.007)
        p.box(iron, [x, 0.16, 0], [0.06, 0.06, 0.8])
    }
    p.box(oak, [0, 0.19, -0.18], [1.68, 0.04, 0.42])
    return p
}
