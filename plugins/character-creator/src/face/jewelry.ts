import {BufferAttribute, BufferGeometry2, MathUtils, Mesh2, PhysicalMaterial} from 'threepipe'

export interface JewelrySettings {
    /** An ear cuff: rings that hold on to the rim of an ear, without a hole */
    cuff?: 'none' | 'left' | 'right' | 'both'
    /** `silver`, `gold` or a colour of a metal */
    metal?: string
}
export const METALS: Record<string, string> = {silver: '#e6e4e0', gold: '#e8b45c', rose: '#dfa58c', black: '#2a2a2c'}

const mm = 1e-3, BANDS = 4, STEPS = 40, SIDES = 12

/**
 * An ear cuff for one ear. `skin`: the points of the head, `ear`: a place in the middle of the ear. The rim of the ear is found at the
 * height of the cuff, and each ring goes around it, open to the head
 */
export function earCuff(skin: ArrayLike<number>, ear: number[], side: 1 | -1): BufferGeometry2 {
    const points: number[] = [], normals: number[] = [], faces: number[] = []
    for (let band = 0; band < BANDS; band++) {
        const y = ear[1] - 1.5 * mm + (band - (BANDS - 1) / 2) * 1.55 * mm
        // the ear at this height: its middle, and the point that is out the most
        let mx = 0, mz = 0, many = 0, far = -Infinity, rx = ear[0], rz = ear[2]
        for (let i = 0; i < skin.length; i += 3) {
            const x = skin[i], z = skin[i + 2]
            if (Math.abs(skin[i + 1] - y) > 1.6 * mm || Math.abs(z - ear[2]) > 0.03 || x * side < ear[0] * side - 0.012) continue
            mx += x
            mz += z
            many++
            // out and a bit to the back: there the rim is free
            const out = x * side - 0.35 * z
            if (out > far) {
                far = out
                rx = x
                rz = z
            }
        }
        if (!many) continue
        let dx = rx - mx / many, dz = rz - mz / many
        const l = Math.hypot(dx, dz) || 1
        dx /= l
        dz /= l
        const cx = rx - 2.3 * mm * dx, cz = rz - 2.3 * mm * dz, radius = 4 * mm, thick = 0.72 * mm, first = points.length / 3, open = 0.95
        for (let i = 0; i <= STEPS; i++) {
            const a = MathUtils.lerp(-Math.PI + open, Math.PI - open, i / STEPS), ca = Math.cos(a), sa = Math.sin(a), ux = dx * ca - dz * sa, uz = dz * ca + dx * sa
            // the ends are round
            const end = Math.min(1, Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, Math.min(i, STEPS - i) / 2)) ** 2)) + 0.02)
            for (let k = 0; k <= SIDES; k++) {
                const b = 2 * Math.PI * k / SIDES, cb = Math.cos(b), sb = Math.sin(b), r = radius + thick * end * cb
                points.push(cx + r * ux, y + thick * end * sb, cz + r * uz)
                normals.push(cb * ux, sb, cb * uz)
                if (i < STEPS && k < SIDES) {
                    const p = first + i * (SIDES + 1) + k, q = p + SIDES + 1
                    faces.push(p, p + 1, q, p + 1, q + 1, q)
                }
            }
        }
    }
    const g = new BufferGeometry2()
    g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3))
    g.setIndex(faces)
    return g
}

/** The jewelry of a person, for the head at rest */
export function makeJewelry({cuff = 'none', metal = 'silver'}: JewelrySettings, skin: ArrayLike<number>, ears: {left: number[], right: number[]}): Mesh2[] {
    if (cuff === 'none') return []
    const material = new PhysicalMaterial({name: 'metal', color: METALS[metal] ?? metal, metalness: 0.85, roughness: 0.25})
    return ([['left', 1], ['right', -1]] as const).filter(([name]) => cuff === 'both' || cuff === name).map(([name, side]) => {
        const mesh = new Mesh2(earCuff(skin, ears[name], side) as any, material as any) as any as Mesh2
        mesh.name = 'earCuff'
        mesh.castShadow = mesh.receiveShadow = true
        return mesh
    })
}
