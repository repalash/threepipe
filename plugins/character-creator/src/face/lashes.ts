import {MathUtils} from 'threepipe'
import {gaussian} from '@threepipe/plugin-human'

export interface LashSettings {
    /** 1 is normal, up to 3 */
    amount?: number
    /** 1 is normal: 9 mm in the middle of the upper lid */
    length?: number
    /** 0: nearly straight, 1: curved up */
    curl?: number
}

const mm = 1e-3, POINTS = 8, CLUMP = 1.1 * mm

/**
 * Lashes on their roots: they leave the lid to the front, and bend up, those of the lower lid down. To the outer corner they are longer
 * and turn outwards. Some neighbours meet at their tips.
 * @param roots for each: the place, the center of its eyeball, and whether it is on the upper lid
 * @returns the points of each lash, 8 of them, how thick it is at each, and the root that it is on
 */
export function growLashes(roots: {at: number[], eye: number[], upper: boolean}[], {amount = 1, length = 1, curl = 0.5}: LashSettings, random: () => number) {
    const points: number[] = [], taper: number[] = [], of: number[] = [], clumps = new Map<string, number>()
    const own = (key: string) => {
        let v = clumps.get(key)
        if (v === undefined) clumps.set(key, v = random())
        return v
    }
    roots.forEach(({at, eye, upper}, i) => {
        const side = Math.sign(eye[0]), times = Math.floor(amount + random())
        for (let k = 0; k < times; k++) {
            const aside = k ? 0.35 * mm * gaussian(random) : 0, x = at[0] + aside, t = MathUtils.clamp((x - eye[0]) * side / (12.5 * mm), -1, 1.1)
            const size = mm * length * (upper ? MathUtils.lerp(4.5, 9, MathUtils.smoothstep(t, -1, 0.1)) + 1.6 * MathUtils.smoothstep(t, 0.1, 0.9) : 5 + t) * (k ? 0.6 + 0.4 * random() : 0.88 + 0.2 * random())
            // the way out of the lid: from the middle of the eyeball
            const fx = x - eye[0], fz = Math.max(at[2] - eye[2], 0.3 * Math.abs(fx)), l = Math.hypot(fx, fz) || 1
            // neighbours lean to the middle of their clump
            const cell = Math.floor((x - eye[0]) / CLUMP), key = side + '|' + cell + (upper ? 'u' : 'l'), middle = (cell + 0.25 + 0.5 * own(key)) * CLUMP + eye[0], meet = 0.75 * own(key + 'm')
            const out = side * (0.28 * t + 0.16 * MathUtils.smoothstep(t, 0.3, 1)) + 0.05 * gaussian(random), front = fz / l, over = 0.55 * fx / l, bend = upper ? 0.55 + 0.75 * curl : 0.25
            for (let j = 0; j < POINTS; j++) {
                const s = j / (POINTS - 1), up = upper ? -0.16 * s + bend * s * s : -0.5 * s + bend * 0.5 * s * s
                points.push(x + size * (over + out) * s + meet * s * (middle - x), at[1] + size * up, at[2] + size * front * (s - 0.3 * bend * s * s))
                taper.push(1 - 0.85 * s ** 1.6)
            }
            of.push(i)
        }
    })
    return {points, taper, of, count: POINTS}
}
