import {rotationX, smoothDeform, type V3} from '../lib/grammar/pieces-mesh.js'
import {type Finish, Parts, zinc} from './parts.js'
import {grilles, speaker, taper, ventX} from './grilles.js'
import type {Recipe} from './recipe.js'

const graphite: Finish = ['paint', '#312823']
const recess: Finish = ['paint', '#170f0c']
const brass: Finish = ['metal', '#a38663']
const cable: Finish = ['cord', '#342d28']
const front = (y: number) => 0.124 - 0.09 * (y - 0.22)
const face = smoothDeform(([x, y, z]) => [x * taper(y), y, z + front(y)])
const glassZ = (x: number, y: number) => -0.012 - 0.91 * x * x - 1.06 * y * y

// Successive rounded rectangles trace the mould from the outside edge to the tube.
// Centre, half extents, corner radius, depth relative to the face and normal angle.
type Rim = [number, number, number, number, number, number, number]
function surround(p: Parts, finish: Finish, rings: Rim[]) {
    const mesh = p.batch(finish), steps = p.lod === 3 ? 8 : p.lod === 2 ? 3 : 1
    const count = 4 * (steps + 1)
    let previous = -1
    for (const [cx, cy, w, h, r, z, angle] of rings) {
        const start = mesh.positions.length
        for (let corner = 0; corner < 4; corner++) {
            for (let i = 0; i <= steps; i++) {
                const a = (corner + i / steps) * Math.PI / 2
                const dx = Math.cos(a), dy = Math.sin(a)
                const x = cx + (corner === 0 || corner === 3 ? 1 : -1) * (w - r) + r * dx
                const y = cy + (corner < 2 ? 1 : -1) * (h - r) + r * dy
                const t = angle * Math.PI / 180
                const point: V3 = [x, y, z]
                const n = face.normal(point, [dx * Math.cos(t), dy * Math.cos(t), Math.sin(t)])
                // Unroll the return around the rim so the grain continues down its depth.
                mesh.vertex(face.point(point), n, [x - z * dx, -y + z * dy], [1, 0, 0], [0, -1, 0])
            }
        }
        if (previous >= 0) for (let i = 0; i < count; i++) {
            // On the close model the flat right strip is a separate perforated panel.
            if (p.lod === 3 && angle === 90 && cx < 0 && i === count - 1) continue
            const j = (i + 1) % count
            mesh.triangle(previous + i, previous + j, start + i)
            mesh.triangle(previous + j, start + j, start + i)
        }
        previous = start
    }
}

function cabinet(p: Parts, shell: Finish, band: Finish, vents: number) {
    const detailed = p.lod >= 2
    const start = p.batch(shell).indices.length
    p.batch(shell).addBox([-0.233, 0.03, -0.26], [0.233, 0.4, 0.057], {
        radius: detailed ? 0.025 : 0.012, segments: p.lod === 3 ? 6 : 1,
        deform: smoothDeform(([x, y, z]) => [x * taper(y), y, z]),
    })
    if (p.lod === 3) {
        grilles(p, shell, vents, start)
        speaker(p, shell, (x, y, d) => face.point([x, y, -d]))
    }
    surround(p, shell, [
        [0, 0.215, 0.232, 0.184, 0.025, -0.11, 0],
        [0, 0.215, 0.235, 0.186, 0.026, -0.101, 0],
        [0, 0.215, 0.235, 0.186, 0.026, -0.012, 0],
        [0, 0.215, 0.232, 0.183, 0.023, -0.003, 45],
        [0, 0.215, 0.224, 0.175, 0.015, 0, 90],
        [-0.04, 0.237, 0.172, 0.141, 0.026, 0, 90],
        [-0.04, 0.237, 0.168, 0.137, 0.022, -0.002, 135],
        [-0.04, 0.237, 0.166, 0.135, 0.02, -0.008, 180],
    ])
    surround(p, graphite, [
        [-0.04, 0.237, 0.166, 0.135, 0.02, -0.008, 130],
        [-0.04, 0.237, 0.146, 0.117, 0.025, -0.016, 115],
        [-0.04, 0.237, 0.14, 0.111, 0.025, -0.022, 165],
        [-0.04, 0.237, 0.14, 0.111, 0.025, -0.069, 180],
    ])
    const tube = smoothDeform(([x, y, z]) => face.point([x - 0.04, y + 0.237, z + glassZ(x, y)]))
    p.batch(['glass', '#1c261b']).addBox([-0.16, -0.13, -0.065], [0.16, 0.13, 0], {
        deform: tube, radius: 0.03, segments: detailed ? 4 : 1,
        divisions: p.lod === 3 ? [16, 14, 1] : [4, 4, 1], skip: ['-z'],
    })
    p.batch(band).addBox([-0.223, 0.065, 0], [0.223, 0.07, 0.0006], {deform: face})
    p.box(graphite, [0, 0.021, -0.053], [0.428, 0.024, 0.358], 0.009)
    for (const x of [-0.182, 0.182]) for (const z of [-0.194, 0.106]) {
        p.box(graphite, [x, 0.005, z], [0.038, 0.01, 0.038], 0.005)
    }
    if (p.lod < 1) return
    p.batch(['lamp', '#64ffc1']).addBox([-0.105, 0.055, 0.0003], [-0.092, 0.072, 0.001], {deform: tube})
    if (p.lod < 3) for (let i = 0; i < 4; i++) {
        const y = 0.128 + i * 0.012
        p.batch(recess).addBox([0.153, y, -0.002], [0.198, y + 0.005, 0.0007], {deform: face, radius: 0.001})
    }
    if (!detailed) return
    const seam: Finish = ['paint', '#80583d']
    p.box(seam, [0, 0.132, -0.26], [0.407, 0.0013, 0.0006])
    for (const s of [-1, 1]) {
        p.box(seam, [s * 0.233 * taper(0.132), 0.132, -0.1015], [0.0008, 0.0013, 0.267])
        if (p.lod === 3) {
            // Follow the six bevel segments from the side to the back.
            const edge = (a: number, y: number): V3 =>
                [s * (0.208 + 0.0254 * Math.cos(a)) * taper(y), y, -0.235 - 0.0254 * Math.sin(a)]
            const mesh = p.batch(seam)
            for (let i = 0; i < 6; i++) {
                const a = (s > 0 ? i : 6 - i) * Math.PI / 12, b = a + s * Math.PI / 12
                mesh.flatTriangle(edge(a, 0.1313), edge(b, 0.1313), edge(b, 0.1327), 0, 2)
                mesh.flatTriangle(edge(a, 0.1313), edge(b, 0.1327), edge(a, 0.1327), 0, 2)
            }
        } else for (let i = 0; i < 10; i++) {
            p.box(recess, [s * 0.092, 0.178 + i * 0.018, -0.26], [0.161, 0.008, 0.0016])
        }
    }
    p.box(recess, [0, 0.089, -0.261], [0.257, 0.08, 0.004], 0.002)
    p.box(['metal', '#aa9174'], [0, 0.089, -0.262], [0.254, 0.077, 0.006], 0.003)
    if (p.lod === 3) {
        servicePlate(p)
        return
    }
    for (const x of [-0.115, 0.115]) for (const y of [0.062, 0.115]) {
        p.box(zinc, [x, y, -0.266], [0.009, 0.009, 0.004], 0.002)
        p.box(recess, [x, y, -0.268], [0.006, 0.001, 0.001])
    }
    p.box(graphite, [-0.061, 0.088, -0.27], [0.06, 0.043, 0.012], 0.005)
    p.box(recess, [-0.061, 0.088, -0.276], [0.045, 0.027, 0.003])
    for (let i = -1; i <= 1; i++) p.box(zinc, [-0.061 + i * 0.012, 0.088, -0.28], [0.004, 0.008, 0.009])
}

// Section revolved about -Z. Each pair is radius and distance from the service plate.
function socket(p: Parts, finish: Finish, x: number, y: number, profile: [number, number][], sides = 24) {
    const point = (i: number, section: number): V3 => {
        const a = -2 * Math.PI * i / sides
        const [r, d] = profile[section]
        return [x + r * Math.cos(a), y + r * Math.sin(a), -0.265 - d]
    }
    const mesh = p.batch(finish)
    for (let i = 0; i < sides; i++) for (let j = 1; j < profile.length; j++) {
        const a = point(i, j - 1), b = point(i + 1, j - 1), c = point(i + 1, j), d = point(i, j)
        mesh.flatTriangle(a, b, c, 2, 0)
        mesh.flatTriangle(a, c, d, 2, 0)
    }
}

function servicePlate(p: Parts) {
    for (const x of [-0.115, 0.115]) for (const y of [0.062, 0.115]) {
        socket(p, zinc, x, y, [[0.006, 0], [0.006, 0.001], [0.004, 0.003], [0, 0.003]], 12)
        p.box(recess, [x, y, -0.268], [0.007, 0.001, 0.0006])
        p.box(recess, [x, y, -0.268], [0.001, 0.007, 0.0005])
    }
    socket(p, graphite, 0.057, 0.088, [[0.024, 0], [0.024, 0.003], [0, 0.003]])
    socket(p, brass, 0.057, 0.088, [[0.022, 0.003], [0.021, 0.012], [0.019, 0.013], [0.017, 0.012], [0.017, 0.003]])
    for (let i = 0; i < 5; i++) {
        const a = Math.PI * (0.5 + i * 0.4), x = 0.057 + 0.01 * Math.cos(a), y = 0.088 + 0.01 * Math.sin(a)
        socket(p, brass, x, y, [[0.0035, 0.003], [0.003, 0.005], [0.002, 0.005], [0.002, 0.003]], 10)
        socket(p, recess, x, y, [[0.002, 0.0032], [0, 0.0032]], 10)
    }
    p.box(graphite, [0.057, 0.103, -0.273], [0.005, 0.005, 0.008])
    socket(p, brass, 0, 0.088, [[0.007, 0], [0.006, 0.004], [0.003, 0.005], [0.003, 0]])
    // Inlet with an open collar, blades seated inside the lip.
    p.box(recess, [-0.061, 0.088, -0.266], [0.063, 0.044, 0.004], 0.002)
    for (const s of [-1, 1]) {
        p.box(graphite, [-0.061, 0.088 + s * 0.0175, -0.274], [0.059, 0.006, 0.016], 0.002)
        p.box(graphite, [-0.061 + s * 0.0265, 0.088, -0.274], [0.006, 0.031, 0.016], 0.002)
    }
    for (let i = -1; i <= 1; i++) p.box(zinc, [-0.061 + i * 0.012, i ? 0.084 : 0.094, -0.273], [0.004, 0.008, 0.012], 0.001)
}

// Turned parts share the same finish buffers as the rest of the cabinet.
function dial(p: Parts, finish: Finish, centre: V3, radius: number, depth: number, ribs = false) {
    const mesh = p.batch(finish), sides = p.lod === 3 ? ribs ? 56 : 28 : 12
    const [x, y, z] = centre
    const start = mesh.positions.length
    for (let j = 0; j < 3; j++) for (let i = 0; i < sides; i++) {
        const a = i * Math.PI * 2 / sides, dx = Math.cos(a), dy = Math.sin(a)
        const r = radius * (j === 2 ? 0.91 : ribs && i % 2 ? 0.944 : 1)
        const offset = j === 0 ? 0 : j === 1 ? depth * 0.9 : depth
        const ridge = ribs ? (i % 2 ? 0.45 : -0.45) : 0
        const n: V3 = j === 2 ? [0, 0, 1] : [dx - ridge * dy, dy + ridge * dx, j * 0.26]
        mesh.vertex([x + r * dx, y + r * dy, z + offset], n, [dx * r, dy * r], [1, 0, 0], [0, 1, 0])
    }
    for (let i = 0; i < sides; i++) {
        const next = (i + 1) % sides
        for (const base of [start, start + sides]) {
            mesh.triangle(base + i, base + next, base + i + sides)
            mesh.triangle(base + next, base + next + sides, base + i + sides)
        }
        const cap = start + 2 * sides
        if (i && next) mesh.triangle(cap, cap + i, cap + next)
    }
}

function controls(p: Parts, light: Finish) {
    for (const y of [0.237, 0.312]) {
        const x = 0.177 * taper(y), z = front(y)
        dial(p, recess, [x, y, z - 0.003], 0.025, 0.007)
        dial(p, graphite, [x, y, z + 0.003], 0.021, 0.024, true)
        p.box(['paint', '#ead7b8'], [x, y + 0.01, z + 0.027], [0.002, 0.017, 0.001])
    }
    const x = 0.177 * taper(0.19)
    dial(p, brass, [x, 0.19, front(0.19) - 0.002], 0.011, 0.006)
    dial(p, light, [x, 0.19, front(0.19) + 0.004], 0.007, 0.004)
    if (p.lod === 3) {
        dial(p, ['lamp', '#ffedaf'], [x - 0.001, 0.191, front(0.19) + 0.008], 0.003, 0.001)
    }
    if (p.lod !== 2) return
    // Rear DIN connector faces the opposite direction.
    p.box(brass, [0.057, 0.088, -0.267], [0.046, 0.046, 0.01], 0.005)
    p.box(recess, [0.057, 0.088, -0.272], [0.034, 0.034, 0.004], 0.002)
    for (let i = 0; i < 5; i++) {
        const a = Math.PI * 2 * i / 5
        p.box(zinc, [0.057 + 0.01 * Math.cos(a), 0.088 + 0.01 * Math.sin(a), -0.275], [0.003, 0.003, 0.003])
    }
}

// Radial corrugation advances one pitch per turn around the bent jacket.
function lead(p: Parts) {
    const mesh = p.batch(cable), steps = p.lod === 3 ? 144 : 18, sides = p.lod === 3 ? 12 : 6
    for (let i = 0; i <= steps; i++) {
        const t = i / steps, a = Math.PI * t, sin = Math.sin(a), cos = Math.cos(a)
        for (let j = 0; j < sides; j++) {
            const b = j * Math.PI * 2 / sides, phase = b - t * 64 * Math.PI
            const r = p.lod === 3 ? 0.0115 + 0.0018 * Math.cos(phase) : 0.0115
            const radial = Math.cos(b), along = p.lod === 3 ? -0.85 * Math.sin(phase) : 0
            const n: V3 = [sin * radial + along * cos, Math.sin(b), -cos * radial + along * sin]
            const point: V3 = [0.204 + (0.1 + r * radial) * sin, 0.0185 + 0.003 * cos + r * Math.sin(b), 0.1675 - (0.1295 + r * radial) * cos]
            const k = mesh.vertex(point, n, [t, j / sides], [cos, 0, sin], [0, 1, 0])
            if (i) {
                const next = j === sides - 1 ? k - j : k + 1
                mesh.triangle(k - sides, next - sides, k)
                mesh.triangle(next - sides, next, k)
            }
        }
    }
}

function keyboard(p: Parts, shell: Finish, band: Finish) {
    const slope = 0.155, z0 = 0.258, offset = 0.095
    const height = (z: number) => 0.045 - slope * (z - z0)
    p.batch(shell).addBox([-0.228, 0.004, 0.168], [0.228, 0.045, 0.348], {
        radius: 0.009, segments: p.lod === 3 ? 4 : 1,
        deform: smoothDeform(([x, y, z]) => [x, 0.004 + (y - 0.004) * (height(z) - 0.004) / 0.041, z + offset]),
    })
    for (const x of [-0.203, 0.203]) for (const z of [0.192, 0.323]) {
        p.box(graphite, [x, 0.0025, z + offset], [0.028, 0.005, 0.022], 0.002)
    }
    p.box(recess, [0, height(0.244), 0.244 + offset], [0.406, 0.003, 0.111], 0.001, Math.atan(slope))
    if (p.lod < 2) return
    const key: Finish = ['paint', '#463127']
    const cap = (x: number, z: number, width: number, depth: number, finish: Finish) => {
        const w = width / 2, d = depth / 2
        p.batch(finish).addBox([-w, -0.009, -d], [w, 0.009, d], {
            matrix: rotationX(Math.atan(slope), [x, height(z) + 0.01, z + offset]),
            radius: p.lod === 3 ? 0.0021 : 0, segments: 2, skip: ['-y'],
            deform: smoothDeform(([u, v, q]) => [u * (1 - (v + 0.009) * 0.175 / w), v, q * (0.91 - 10 * v)]),
        })
    }
    for (let row = 0; row < 4; row++) {
        const z = 0.203 + row * 0.027
        const span = [15, 14, 13, 15][row]
        const shift = [0, 0.006, 0.011, 0][row]
        for (let col = 0; col < span; col++) {
            const x = (col - 7) * 0.027
            cap(x + (col === 0 ? shift / 2 : shift), z, 0.025 + (col === 0 ? shift : 0), 0.025, key)
        }
    }
    cap(0.192, 0.2435, 0.022, 0.052, band)
    cap(0.168, 0.257, 0.027, 0.025, band)
    cap(-0.008, 0.311, 0.2, 0.023, key)
}

export function computer(c: Recipe['computer'], lod: number) {
    const p = new Parts(lod)
    const shell: Finish = ['abs', c.casing], band: Finish = ['paint', c.band]
    cabinet(p, shell, band, c.vents)
    keyboard(p, shell, band)
    if (lod >= 1) {
        controls(p, ['lamp', c.phosphor === '#ffbe61' ? '#f18a16' : c.phosphor])
        lead(p)
        if (lod < 3) for (let i = 0; i < c.vents; i++) {
            const x = ventX(i, c.vents)
            p.box(recess, [x, 0.4, -0.129], [0.008, 0.001, 0.106])
        }
    }
    return p
}
