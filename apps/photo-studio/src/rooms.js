import {fromInventory} from './inventory.js'
import {finish} from './materials.js'
import * as T from 'threepipe'
// Room-local dimensions use the same unit as the equipment rig. All rigid
// pieces of each material family are drawn in a single batch per room.
const v = (...a) => new T.Vector3(...a),
    Y = v(0, 1, 0),
    pi = Math.PI
const oak = 0xb0845b
const ink = 0x19191c,
    metal = 0x55555b,
    silver = 0xb9b6ae,
    brass = 0xd39b51
export function kit(root) {
    const groups = new Map()
    function put(type, p, q, scale, c) {
        if (!groups.has(type)) groups.set(type, [])
        groups.get(type).push([new T.Matrix4().compose(p, q, scale), new T.Color(c)])
    }
    function b(x, y, z, w, h, d, c = ink, ang = 0, type = 'panel') {
        if ([0x915c35, 0x83583b, 0xb0845b, 0x8b492a, 0x965638].includes(c)) type = 'walnut'
        if ([0xb39d85, 0xd6c6ac, 0xb9aca2, 0xd6c9bf, 0xcbc1b6].includes(c)) type = 'lime'
        if (c === 0x101012 || c === 0x111113) type = 'nylon'
        put(type, v(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(...(Array.isArray(ang) ? ang : [0, ang, 0]))), v(w, h, d), c)
    }
    function t(from, to, r, c = silver, type = 'tube') {
        const a = v(...from),
            end = v(...to),
            axis = end.clone().sub(a)
        const len = axis.length()
        if (len < 1e-6) return
        put(type, a.lerp(end, 0.5), new T.Quaternion().setFromUnitVectors(Y, axis.normalize()), v(r, len, r), c)
    }
    function wire(points, r, c = ink) {
        const path = new T.CatmullRomCurve3(points.map(p => v(...p))).getPoints(points.length * 6)
        for (let i = 1; i < path.length; i++) t(path[i - 1].toArray(), path[i].toArray(), r, c, 'cable')
    }
    function flush() {
        for (const [type, list] of groups) {
            const tube = ['tube', 'cable', 'lathe', 'matte', 'neon'].includes(type)
            const shape = tube ? new T.CylinderGeometry(1, 1, 1, type === 'lathe' ? 96 : type === 'cable' ? 7 : 20) : new T.BoxGeometry()
            const m = ['glow', 'neon'].includes(type)
                ? new T.MeshBasicMaterial({toneMapped: false})
                : new T.MeshStandardMaterial({
                      roughness: type === 'lathe' ? 0.26 : type === 'tube' ? 0.32 : type === 'trim' ? 0.36 : 0.66,
                      metalness: ['tube', 'lathe', 'trim'].includes(type) ? 0.78 : 0.14,
                  })
            if (['walnut', 'lime', 'nylon'].includes(type)) finish(m, type, type === 'walnut' ? 0.84 : 1.33)
            if (type === 'curtain') {
                finish(m, 'curtain', 1.15)
                m.roughness = 0.95
                m.metalness = 0
            }
            if (type === 'panel') finish(m, 'enamel', 3, 'local', 0.44)
            if (type === 'cable') finish(m, 'rubber', 4, 'local', 0.55)
            if (type === 'lathe' || type === 'trim' || type === 'tube') finish(m, 'aluminium', 1.7)
            const batch = new T.InstancedMesh(shape, m, list.length)
            list.forEach(([mat, c], i) => {
                batch.setMatrixAt(i, mat)
                batch.setColorAt(i, c)
            })
            batch.receiveShadow = true
            root.add(batch)
        }
    }
    return {b, t, wire, flush}
}
/**
 * The objects of the rooms, one function each: `kit` takes the pieces. scripts/objects.mjs exports them for the shared inventory of
 * assets, so what belongs to one object stays in one function.
 */
export const objects = {
    // Extrusion joints, hex sockets
    lightBoxFrame({b, t}) {
        b(0, -0.405, 0, 4.63, 0.09, 3.79, 0xa58b68)
        for (const s of [-1, 1]) {
            for (const z of [-1.84, 1.84])
                for (const y of [-0.38, 2.36]) {
                    b(s * 2.27, y, z, 0.14, 0.14, 0.14, ink)
                    t([s * 2.27, y, z + 0.069], [s * 2.27, y, z + 0.085], 0.044, silver)
                    t([s * 2.27, y, z + 0.085], [s * 2.27, y, z + 0.088], 0.023, ink)
                    b(s * 2.27, 0.99, z, 0.089, 2.75, 0.089)
                    b(s * 2.27, 0.99, z + 0.045, 0.018, 2.72, 0.005, metal)
                }
            for (const y of [-0.38, 2.36]) {
                b(0, y, 1.84, 4.48, 0.113, 0.092)
                b(0, y, 1.891, 4.49, 0.009, 0.006, metal)
                b(s * 2.27, y, 0, 0.11, 0.11, 3.67)
            }
            t([s * 2.19, -0.31, 1.783], [s * 2.19, 2.29, 1.783], 0.023, 0xffe6ba, 'neon')
        }
    },
    turntable({b, t}) {
        for (const [y, h, r, c] of [
            [-0.36, 0.048, 1.11, ink],
            [-0.312, 0.238, 1.14, 0x6e5741],
            [-0.074, 0.018, 1.146, brass],
            [-0.056, 0.036, 1.138, ink],
            [-0.02, 0.007, 1.125, silver],
        ])
            t([0, y, 0], [0, y + h, 0], r, c, 'lathe')
        for (let j = 0; j < 8; j++) t([0, -0.29 + 0.022 * j, 0], [0, -0.288 + 0.022 * j, 0], 1.142, 0x4b3b31, 'lathe')
        for (let j = 0; j < 120; j++) {
            const a = (j * pi) / 60
            b(1.142 * Math.sin(a), -0.102, 1.142 * Math.cos(a), 0.006, j % 5 ? 0.027 : 0.052, 0.005, j % 5 ? metal : silver, a)
        }
        b(0, -0.066, 1.145, 0.052, 0.134, 0.043, brass, 0, 'trim')
    },
    // An articulated arm with a card of black velvet, at the side `s`
    armFlag({b, t}, s = 1) {
        b(s * 1.82, -0.31, 1.39, 0.41, 0.1, 0.32)
        const nodes = [
            [s * 1.82, -0.29, 1.39],
            [s * 1.82, 0.01, 1.39],
            [s * 1.57, 0.31, 1.21],
            [s * 1.55, 0.6, 1.05],
        ]
        nodes.forEach(([x, y, z], j) => {
            if (j) t(nodes[j - 1], [x, y, z], 0.053, ink)
            t([x - 0.092, y, z], [x + 0.092, y, z], 0.096, ink)
            t([x + s * 0.09, y, z], [x + s * 0.115, y, z], 0.043, silver)
            t([x + s * 0.11, y, z], [x + s * 0.19, y + 0.055, z], 0.024, brass)
        })
        b(s * 1.46, 0.72, 1.025, 0.55, 1.18, 0.036, 0x111113, [0, -s * 0.94, -s * 0.13])
    },
    uprightRolls({t}, s = 1) {
        for (let i = 0; i < 5; i++) {
            const x = s * (2.97 + i * 0.39),
                z = -2.1 - (i % 2) * 0.4,
                h = 0.51 + 0.18 * ((i * 7) % 5)
            t([x, -0.45, z], [x, h, z], 0.183, i % 2 ? metal : ink, 'lathe')
            for (let k = 0; k < 5; k++) t([x, h - k * 0.058, z], [x, h - k * 0.058 + 0.02, z], 0.19, k === 4 ? brass : ink)
        }
    },
    tableFrame({b, t}) {
        b(0, -2.23, -0.32, 2.79, 0.09, 4.24, metal)
        for (const x of [-1.32, 1.32])
            for (const z of [-2.33, 1.8]) {
                t([x - 0.048, -2.47, z], [x + 0.048, -2.47, z], 0.13, ink)
                t([x - 0.052, -2.47, z], [x + 0.052, -2.47, z], 0.064, silver)
                b(x, -2.36, z, 0.14, 0.15, 0.08, metal)
                b(x, -0.23, z, 0.092, 0.38, 0.092, ink)
            }
    },
    backdropBar({t}) {
        for (const x of [-1.59, 1.59]) {
            t([x, -0.045, -2.59], [x, 2.81, -2.59], 0.029, silver)
            for (const y of [0.15, 1.27, 2.55]) {
                t([x, y, -2.59], [x, y + 0.12, -2.59], 0.052, metal)
                t([x, y + 0.06, -2.59], [x, y + 0.06, -2.47], 0.027, silver)
            }
        }
        t([-1.79, 2.69, -2.59], [1.79, 2.69, -2.59], 0.038, silver)
        t([-1.545, 2.536, -2.59], [1.545, 2.536, -2.59], 0.108, 0x976244, 'lathe')
    },
    plinth({b}) {
        b(0, -0.63, 0, 0.792, 1.26, 0.792, 0xb39d85)
        b(0, -0.014, 0, 0.81, 0.028, 0.81, 0xd6c6ac)
        b(0, -1.227, 0, 0.825, 0.044, 0.825, 0x705b4a)
    },
    // Three rolls of paper on two stands, with their chains
    backdropRolls({b, t}) {
        for (const x of [-1.92, 1.92]) {
            t([x, -1.26, -2.49], [x, 2.694, -2.49], 0.028, ink)
            for (const y of [1.99, 2.22, 2.45]) {
                b(x, y, -2.49, 0.115, 0.1, 0.24, ink)
            }
            for (let i = 0; i < 3; i++)
                t([x, -1.07, -2.49], [x + 0.32 * Math.sin(i * 2.094), -1.256, -2.49 + 0.32 * Math.cos(i * 2.094)], 0.018)
        }
        for (const [i, c] of [0x908072, 0xa15942, 0xe1cba9].entries()) {
            const y = 1.99 + i * 0.23
            t([-1.92, y, -2.49], [1.92, y, -2.49], 0.049, ink)
            t([-1.79, y, -2.49], [1.79, y, -2.49], 0.094, c, 'matte')
            for (const x of [2.01, 2.044]) {
                t([x, y, -2.49], [x, 0.68, -2.49], 0.005, ink)
                for (let j = 0; j < 36; j++) t([x, 0.66 + j * 0.037, -2.49], [x, 0.682 + j * 0.037, -2.49], 0.009, metal)
            }
        }
    },
    canvasChair({b, t}) {
        for (const s of [-1, 1]) {
            const x = 2.68 + s * 0.353
            t([x, -1.25, -2.51], [x, -0.542, -1.92], 0.031, oak)
            t([x, -1.25, -1.92], [x, -0.542, -2.51], 0.031, oak)
            t([x, -0.61, -2.51], [x, -0.104, -2.59], 0.027, oak)
            b(x, -0.365, -2.22, 0.069, 0.052, 0.637, oak)
            b(x, -0.458, -1.99, 0.039, 0.224, 0.042, oak)
        }
        b(2.68, -0.555, -2.21, 0.75, 0.047, 0.648, 0x8b492a)
        b(2.68, -0.244, -2.58, 0.738, 0.193, 0.037, 0x965638)
    },
    wardrobeRail({b, t}) {
        for (const s of [-1, 1]) {
            const foot = -1.86 + s * 0.81
            t([3.12, -1.16, foot], [3.8, -1.16, foot], 0.023, metal)
            for (const x of [3.16, 3.76]) t([x, -1.202, foot - 0.024], [x, -1.202, foot + 0.024], 0.062, ink)
            t([3.46, -1.18, -1.86 + s * 0.81], [3.46, 0.868, -1.86 + s * 0.81], 0.017)
        }
        t([3.46, 0.86, -2.73], [3.46, 0.86, -0.99], 0.023)
        for (let j = 0; j < 7; j++) {
            const z = -1.15 - j * 0.196
            t([3.46, 0.89, z], [3.46, 0.657, z], 0.009, silver)
            for (const s of [-1, 1]) t([3.46, 0.67, z], [3.46 + s * 0.296, 0.54, z], 0.018, oak)
            const c = [0x594a43, 0x8a7f70, 0x383537, 0xc6b7a0][j % 4]
            b(3.46, -0.043, z, 0.486, 1.2 - 0.07 * (j % 3), 0.12, c, 0.056 * j)
            for (const side of [-1, 1]) {
                t([3.46 + side * 0.245, 0.492, z], [3.46 + side * 0.361, -0.276, z], 0.088, c, 'matte')
                t([3.46 + side * 0.218, 0.54, z], [3.46 + side * 0.047, 0.601, z], 0.078, c, 'matte')
            }
        }
    },
    stripLight({b, t}, sign = 1) {
        const x = -1.07 + 0.86 * sign,
            z = -1.09 - 0.86 * sign
        b(x, 0.441, z, 0.13, 0.724, 0.037, ink, 0.79)
        b(x + 0.017, 0.441, z + 0.017, 0.099, 0.68, 0.012, 0xffe3bb, 0.79, 'glow')
        for (let i = 0; i < 26; i++) b(x + 0.022, 0.104 + 0.026 * i, z + 0.022, 0.102, 0.003, 0.008, 0xd2a47d, 0.79, 'glow')
        t([x, 0, z], [x, 0.44, z], 0.012, silver)
        for (let j = 0; j < 3; j++) t([x, 0.055, z], [x + Math.sin(j * 2.094) * 0.113, 0.005, z + Math.cos(j * 2.094) * 0.113], 0.007, ink)
    },
    rollingFlag({b, t}, i = 1) {
        const x = i * 1.14 - 0.35,
            z = -0.34 - i * 1.39
        b(x, 0.371, z, 0.306, 0.602, 0.024, 0x101012, -i * 0.49)
        for (const j of [-1, 1]) {
            const px = x + 0.135 * j,
                pz = z + i * 0.072 * j
            t([px, 0.042, pz], [px, 0.687, pz], 0.006, metal)
            t([px, 0.04, pz - 0.112], [px, 0.04, pz + 0.112], 0.007, silver)
            for (const sign of [-1, 1]) t([px - 0.009, 0.022, pz + sign * 0.099], [px + 0.009, 0.022, pz + sign * 0.099], 0.018, ink)
        }
    },
    roadCase: (k, ...place) => roadCase(k, ...place),
}
/**
 * Puts an object in a room, in a group of its own, where the inventory's newer version takes its place (inventory.js). `fit`: its
 * size, and -1 for a mirrored one.
 */
function stand(room, name, draw, args, fit) {
    const holder = new T.Group(),
        k = kit(holder)
    holder.name = 'Object / ' + name
    draw(k, ...(args ?? []))
    k.flush()
    room.add(holder)
    fromInventory(holder, name, fit)
    return holder
}
const CASE = [0.97, 0.78, 1.16] // the road case in the inventory
const standCase = (room, x, y, z, ...size) =>
    stand(
        room,
        'road-case',
        roadCase,
        [x, y, z, ...size],
        size.map((s, i) => s / CASE[i])
    )
export function bench(box) {
    const base = new T.Group()
    box.add(base)
    const k = kit(base),
        {b, t} = k
    stand(base, 'light-box', objects.lightBoxFrame)
    stand(base, 'turntable', objects.turntable)
    for (const s of [-1, 1]) {
        stand(base, 'arm-flag', objects.armFlag, [s], [s, 1, 1])
        stand(base, 'paper-rolls', objects.uprightRolls, [s], [s, 1, 1])
    }
    for (let i = 0; i < 2; i++) b(-3 + i * 0.092, -0.423, 1.39, 0.038, 0.03, 1.36, silver, 0.47 + i * 0.12, 'trim')
    for (let i = 0; i < 2; i++) t([-3.45, -0.45 + i * 0.17, 0.28], [-3.45, -0.29 + i * 0.17, 0.28], 0.428, brass, 'lathe')
    k.flush()
    return base
}
export function macroRail() {
    const group = new T.Group(),
        {b, t, flush} = kit(group)
    b(0, 0.087, 0, 0.47, 0.126, 1.96)
    for (const s of [-1, 1]) {
        t([s * 0.195, 0.166, -1], [s * 0.195, 0.166, 1], 0.045, silver)
        for (const z of [-0.87, 0.87]) t([s * 0.15, 0, z], [s * 0.15, 0.047, z], 0.076, ink)
    }
    for (let i = -40; i <= 40; i++) b(0.24, 0.104, i * 0.023, 0.011, i % 5 ? 0.034 : 0.08, 0.009, silver)
    b(0, 0.211, 0, 0.61, 0.108, 0.54, metal)
    t([0, 0.25, 0], [0, 0.36, 0], 0.219, ink, 'lathe')
    t([0, 0.325, 0], [0, 0.34, 0], 0.222, brass, 'lathe')
    for (const z of [0, 0.82]) {
        t([-0.43, 0.164, z], [0.33, 0.164, z], 0.054, silver)
        t([-0.48, 0.164, z], [-0.34, 0.164, z], 0.115, brass, 'lathe')
        for (let k = 0; k < 28; k++) {
            const a = (k * pi) / 14
            t(
                [-0.477, 0.164 + 0.115 * Math.sin(a), z + 0.115 * Math.cos(a)],
                [-0.347, 0.164 + 0.115 * Math.sin(a), z + 0.115 * Math.cos(a)],
                0.005,
                0x816033
            )
        }
    }
    flush()
    const neck = new T.Mesh(
        new T.CylinderGeometry(0.052, 0.086, 1, 40),
        new T.MeshStandardMaterial({color: metal, roughness: 0.29, metalness: 0.7})
    )
    group.add(neck)
    const collar = new T.Mesh(
        new T.CylinderGeometry(0.128, 0.116, 0.138, 48),
        new T.MeshStandardMaterial({color: ink, metalness: 0.64, roughness: 0.32})
    )
    const upper = new T.Mesh(
        new T.CylinderGeometry(0.047, 0.064, 1, 36),
        new T.MeshStandardMaterial({color: silver, metalness: 0.82, roughness: 0.21})
    )
    group.add(collar, upper)
    return {group, neck, collar, upper}
}

function roadCase(k, x, y, z, w, h, d) {
    const {b, t} = k
    b(x, y + h / 2, z, w, h, d, 0x1f1e21)
    for (const i of [-1, 1]) {
        for (const j of [-1, 1]) {
            b(x + (i * w) / 2, y + h / 2, z + (j * d) / 2, 0.03, h, 0.03, silver, 0, 'trim')
            for (const a of [0, h]) b(x + (i * w) / 2, y + a, z + (j * d) / 2, 0.065, 0.07, 0.065, silver, 0, 'trim')
        }
        for (const a of [0, h * 0.72, h]) {
            b(x, y + a, z + (i * d) / 2, w, 0.029, 0.019, silver, 0, 'trim')
            b(x + (i * w) / 2, y + a, z, 0.019, 0.029, d, silver, 0, 'trim')
        }
        b(x + i * w * 0.32, y + h * 0.72, z + d * 0.51, 0.069, 0.106, 0.034, silver, 0, 'trim')
    }
    b(x, y + h * 0.4, z + d * 0.51, 0.29, 0.114, 0.028, metal, 0, 'trim')
    t([x - 0.107, y + h * 0.4, z + d * 0.54], [x + 0.107, y + h * 0.4, z + d * 0.54], 0.016, ink)
}
export function atelier(legs, prep) {
    const k = kit(legs),
        {b} = k
    stand(legs, 'shooting-table', objects.tableFrame)
    standCase(legs, -0.65, -2.18, 1.14, ...CASE)
    for (let i = 0; i < 2; i++) {
        b(0.673, -1.986 + i * 0.393, 1.25, 0.96, 0.38, 1, 0x915c35)
        b(0.673, -1.934 + i * 0.393, 1.752, 0.34, 0.075, 0.012, 0x261b16)
    }
    stand(legs, 'backdrop-bar', objects.backdropBar)
    k.flush()
    const p = kit(prep)
    for (const i of [-1, 1]) {
        const x = i * 4.36
        p.b(x, 3.16, -5.75, 3.42, 0.085, 0.68, 0x83583b)
        p.b(x, 3.096, -5.49, 3.34, 0.045, 0.052, 0xffbe73, 0, 'glow')
        for (let j = 0; j < 10; j++) {
            const px = x - 1.46 + j * 0.31,
                h = 0.19 + ((j * 7) % 5) * 0.068
            p.t([px, 3.21, -5.66], [px, 3.21 + h, -5.66], 0.094, [brass, metal, ink][j % 3])
            p.t([px, 3.21 + h, -5.66], [px, 3.31 + h, -5.66], 0.059, silver)
        }
        for (let j = 0; j < 3; j++) {
            const px = i * (2.25 + j * 0.8)
            p.t([px, 4.96, -6.39], [px, 4.96, -6.02], 0.025, brass)
            for (let m = 0; m < 4; m++) {
                const path = []
                for (let n = 0; n <= 12; n++)
                    path.push([px + (0.25 + m * 0.019) * Math.cos((n * pi) / 6), 4.53 + 0.427 * Math.sin((n * pi) / 6), -6.135 + m * 0.02])
                p.wire(path, 0.019)
            }
        }
    }
    for (let j = 0; j < 5; j++) {
        const x = 3.25 + j * 0.42,
            h = 4.65 - 0.31 * (j % 3)
        p.t([x, 0, -3.18], [x, h, -3.18], 0.199, [0xe5c7a5, 0x975337, 0x823c35, 0x596554, 0x827669][j], 'matte')
        p.t([x, h, -3.18], [x, h + 0.089, -3.18], 0.154, 0xa97c53)
    }
    p.b(4.09, 1.62, -2.96, 2.28, 0.074, 0.044)
    standCase(prep, -3.38, 0.035, -3.2, 1.064, 1.26, 1.16)
    p.flush()
}

export function tether() {
    const root = new T.Group()
    const points = Array.from({length: 8}, (_, i) => v(i, 0, 0))
    const curve = new T.CatmullRomCurve3(points)
    const material = new T.MeshStandardMaterial({color: 0x19191a, roughness: 0.49})
    const cord = new T.Mesh(new T.TubeGeometry(curve, 50, 0.008, 8), material)
    root.add(cord)
    const plug = new T.Mesh(new T.BoxGeometry(0.043, 0.052, 0.124), material)
    root.add(plug)
    let signature = ''
    function update(camera, d, y) {
        const body = camera.children[0]
        const start = v(-0.064, 0, 0.167)
            .multiplyScalar(body.scale.x)
            .applyQuaternion(body.quaternion)
            .add(camera.position)
            .multiplyScalar(1 / d)
        const key = start.toArray().join(',') + ':' + y
        if (key === signature) return
        signature = key
        const {x, z} = start
        plug.position.copy(start)
        points[0].copy(start)
        points[1].copy(start).add(v(-0.31, -0.17, 0.08))
        points[2].set(x - 0.58, y + 0.56, z + 0.29)
        points[3].set(x - 1.11, y + 0.022, z + 0.27)
        points[4].set(x - 2.1, y + 0.018, z + 0.08)
        points[5].set(-2.77, y + 0.018, 2.24)
        points[6].set(-3.02, y + 0.018, 0.34)
        points[7].set(-4.6, y + 0.018, -4.7)
        curve.updateArcLengths()
        const old = cord.geometry
        cord.geometry = new T.TubeGeometry(curve, 50, 0.015, 8)
        old.dispose()
    }
    return {root, update}
}

// Loft floor and walls are in subject units, with the top of the plinth at zero.
export function portraitLoft() {
    const root = new T.Group(),
        k = kit(root),
        {b, t} = k
    stand(root, 'plinth', objects.plinth)
    stand(root, 'backdrop-rolls', objects.backdropRolls)
    // Staggered limewashed stretcher bond, a fluted curtain and exposed joists.
    b(0, 1.22, -4.41, 13, 5.3, 0.095, 0x8a7669)
    for (let i = 0; i < 34; i++)
        for (let j = -15; j < 16; j++) {
            const noise = Math.sin(i * 34 + j * 73)
            b(
                j * 0.41 + 0.205 * (i % 2),
                -1.193 + i * 0.153,
                -4.33 + 0.005 * noise,
                0.4,
                0.144,
                0.082,
                noise > 0.74 ? 0xb9aca2 : noise < -0.5 ? 0xd6c9bf : 0xcbc1b6
            )
        }
    for (let i = 0; i < 30; i++)
        b(
            2.78 + i * 0.117,
            1.26,
            -3.92 + 0.035 * Math.sin(i * 2.43),
            0.174,
            5.05,
            0.069,
            i % 2 ? 0x282326 : ink,
            i % 2 ? 0.65 : -0.65,
            'curtain'
        )
    for (let i = -5; i <= 5; i++) {
        b(i * 1.07, 3.462, 0, 0.106, 0.238, 9.4, oak)
        t([-5.41, 3.2, i * 1.19], [5.5, 3.2, i * 1.19], 0.062, metal)
        b(-4.36, 1.53, i * 1.12, 0.098, 4.49, 0.056, ink)
    }
    b(-9.82, 1.53, 0, 0.09, 8.51, 26, 0xe1f1ff, 0, 'glow')
    b(-4.414, -0.88, 0, 0.232, 0.8, 12, 0xcfba9f)
    for (let j = 0; j < 6; j++) b(-4.36, -0.47 + j * 0.744, 0, 0.093, 0.044, 12, ink)
    b(-4.36, -0.458, 0, 0.324, 0.071, 12, 0xbfb2a1)
    for (let j = -6; j < 5; j++) {
        const z = j * 1.6,
            h = 0.89 + 0.46 * Math.cos(j * 346)
        b(-7.1, h - 1.08, z, 0.36, 2.16, 1.59, 0xb5a397, 0, 'glow')
        b(-6.862, h, z, 0.19, 0.053, 1.65, 0xd1c3b8, 0, 'glow')
        for (let l = 0; l < 5; l++)
            for (let n = 0; n < 4; n++)
                b(-6.9, h - 0.27 - 0.36 * n, z - 0.604 + l * 0.3, 0.05, 0.235, 0.145, (j * n + l) % 3 ? 0x80818a : 0x9397a1, 0, 'glow')
    }
    for (const i of [-1, 1]) t([-7.12, 0.18, -1.44 + 0.32 * i], [-7.12, 1.2, -1.44 + 0.22 * i], 0.029, metal)
    t([-7.12, 1.12, -1.44], [-7.12, 1.87, -1.44], 0.36, 0x654738, 'matte')
    for (const y of [1.18, 1.74, 1.88]) t([-7.12, y, -1.44], [-7.12, y + 0.039, -1.44], 0.375, metal)
    // Folding canvas chair and wardrobe rail.
    stand(root, 'canvas-chair', objects.canvasChair)
    stand(root, 'wardrobe-rail', objects.wardrobeRail)
    k.flush()
    return root
}

// Fits a short track and pedestal to the live camera position. Local +Z
// points away from the subject, with wheels perpendicular to the sleepers.
export function cameraDolly() {
    const root = new T.Group(),
        {b, t, wire, flush} = kit(root)
    const rubber = 0x121215
    for (let i = -5; i <= 5; i++) b(i * 0.089, 0.006, 0, 0.029, 0.012, 0.239, 0x51433a)
    for (const s of [-1, 1]) {
        t([-0.476, 0.017, s * 0.079], [0.476, 0.017, s * 0.079], 0.0072, silver)
        for (const j of [-1, 1]) {
            const x = j * 0.102,
                z = s * 0.079
            t([x, 0.047, z - 0.015], [x, 0.047, z + 0.015], 0.025, rubber)
            t([x, 0.047, z - 0.017], [x, 0.047, z + 0.017], 0.019, silver)
            t([x, 0.047, z - 0.02], [x, 0.047, z + 0.02], 0.01, ink)
            b(x, 0.067, z, 0.043, 0.036, 0.026, metal)
            b(x, 0.088, z, 0.014, 0.006, 0.014, brass)
        }
    }
    b(0, 0.074, 0, 0.316, 0.023, 0.212, 0x232326, 0, 'trim')
    for (let j = 0; j < 13; j++) b(-0.142 + j * 0.024, 0.086, 0, 0.002, 0.001, 0.205, metal)
    t([-0.105, 0.083, 0.023], [-0.105, 0.166, 0.023], 0.009, metal)
    t([-0.105, 0.162, 0.023], [-0.105, 0.182, 0.023], 0.047, ink, 'lathe')
    t([0.142, 0.08, 0], [0.207, 0.257, 0], 0.006, silver)
    t([0.207, 0.257, -0.072], [0.207, 0.257, 0.072], 0.009, ink)
    for (const s of [-1, 1]) t([0.207, 0.257, s * 0.068], [0.207, 0.257, s * 0.074], 0.01, brass)
    t([0, 0.084, 0], [0, 0.099, 0], 0.052, metal)
    wire(
        [
            [0.024, 0.09, 0],
            [0.044, 0.093, 0.06],
            [0.118, 0.086, 0.101],
            [0.173, 0.01, 0.165],
            [0.312, 0.004, 0.27],
            [0.52, 0.004, 0.17],
        ],
        0.003,
        ink
    )
    flush()
    const tube = new T.Mesh(
        new T.CylinderGeometry(0.026, 0.038, 1, 36),
        new T.MeshStandardMaterial({color: 0x25272a, metalness: 0.72, roughness: 0.24})
    )
    const head = new T.Mesh(
        new T.CylinderGeometry(0.037, 0.031, 0.022, 40),
        new T.MeshStandardMaterial({color: 0x585252, roughness: 0.31, metalness: 0.75})
    )
    root.add(tube, head)
    return {
        root,
        align(camera, d) {
            const body = camera.children[0]
            const mount = v(0, -0.051, 0.151)
                .multiplyScalar(body.scale.x)
                .applyQuaternion(body.quaternion)
                .add(camera.position)
                .multiplyScalar(1 / d)
            root.position.set(mount.x, 0.001, mount.z)
            root.rotation.y = Math.atan2(camera.position.x, camera.position.z) - 0.15
            const h = Math.max(0.006, mount.y - 0.104)
            tube.scale.y = h
            tube.position.y = 0.093 + h * 0.5
            head.position.y = h + 0.095
        },
    }
}
export function stageDressing(hardware) {
    const k = kit(hardware),
        {b, t, wire} = k
    // Vertical strips along the two returns of the cove and their spill.
    for (const sign of [-1, 1]) {
        stand(hardware, 'strip-light', objects.stripLight, [sign])
    }
    // Rolling solids and storage clear the central sweep.
    for (const i of [-1, 1]) {
        stand(hardware, 'rolling-flag', objects.rollingFlag, [i], [1, 1, i])
        for (let j = 0; j < 3; j++) standCase(hardware, -1.19 + i * 0.72, 0.013, -i * (1.6 + j * 0.245), 0.22, 0.196, 0.212)
        for (let j = 0; j < 7; j++) {
            const z = -2.25 + j * 0.62
            b(i * 3.37, 1.36, z, 0.033, 0.036, 0.48, 0xffe8c5, 0, 'glow')
            b(i * 3.4, 1.39, z, 0.162, 0.045, 0.536, metal)
        }
        // Practical wall strips, conduit, steel columns.
        for (let j = -4; j <= 4; j++) {
            b(j * 0.943, 0.489, i * 5.015, 0.054, 0.98, 0.129, metal)
            b(j * 0.943, 0.604, i * 4.934, 0.315, 0.09, 0.05, ink)
            b(j * 0.943, 0.597, i * 4.899, 0.237, 0.042, 0.015, 0xffc07f, 0, 'glow')
            for (let n = 0; n < 9; n++) b(j * 0.943 + n * 0.101, 1.46, i * 5.147, 0.019, 2.87, 0.044, 0x403c39)
        }
        for (const z of [-1.46, 1.56]) {
            b(0.116, 0.006, z, 2.74, 0.001, 0.077, ink)
            for (let j = 0; j < 125; j++) b(-1.24 + j * 0.022, 0.007, z, 0.004, 0.002, 0.076, metal)
        }
        b(0.74 * i, 0.006, 0.38, 0.186, 0.001, 0.009, 0xe3ac5c)
        b(0.74 * i, 0.006, 0.38, 0.01, 0.001, 0.124, 0xe3ac5c)
        wire(
            [
                [0.13 * i, 0.013, -1.41],
                [0.92 * i, 0.006, -1.49],
                [1.39 * i, 0.006, -1.16],
                [1.82 * i, 0.011, -1.4],
                [2.38 * i, 0.008, -1.16],
            ],
            0.004
        )
    }
    for (let x = -3; x <= 3; x++) {
        for (const z of [-2.35, 1.6]) {
            t([x, 1.24, z], [x, 2.4, z], 0.003, metal)
            b(x, 1.26, z, 0.063, 0.104, 0.08, ink)
            b(x, 1.231, z + 0.044, 0.04, 0.024, 0.013, brass)
            wire(
                [
                    [x, 1.265, z],
                    [x + 0.044, 1.152, z + 0.056],
                    [x + 0.126, 1.18, z + 0.033],
                    [x + 0.156, 1.19, z],
                ],
                0.004
            )
        }
    }
    k.flush()
}
