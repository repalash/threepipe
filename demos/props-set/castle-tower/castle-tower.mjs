/**
 * castle-tower: a round flanking tower of the castle kit (medieval-set.spec.md 1.3). A shaft 7.0 m across over a
 * battered base 8.0 m at the ground, its shell 1.5 m thick with a ledge (scarcement) for each timber floor; three storeys:
 * the ground, a first floor, the walk-level floor (doors to the walls' walks) and the fighting platform at 11.0 m under
 * a parapet of 8 merlons. Stubs of the wall section on the sides named in `walls` take the curtain walls, each with its
 * outside: `[['+x', '+z'], ['-z', '-x']]` is the front-left corner tower of a castle whose front is +z. Arrow loops face
 * the field (the mean of the walls' outsides); the ground door faces the bailey (the other way), with a plank leaf on
 * strap hinges. Variant `roof: 'cone'`: a slate cone inside the parapet (the restored, "fairy-tale" look).
 */
import {MM} from '../lib.mjs'
import {WALK, PARAPET, SILL, MERLON_H, CRENEL, BATTER_H, TOWER_UP, SHAFT, FOOT, DOOR, LOOP, stub, wallSide, walkDoorAt, restsOn} from '../castle/kit.mjs'

const TOP = WALK + TOWER_UP // the fighting platform, 11.0
const RI = [2.0, 2.15, 2.3, 2.45] // the shell's inner radius in each storey; each step is a 0.15 m ledge
const LEDGE = [3.3, WALK - 0.2, TOP - 0.2] // floor bottoms: each floor is 0.2 m of timber on its ledge
const NM = 8 // merlons round the top: pitch 22.0 / 8 = 2.75 m, merlon 1.85, crenel 0.9
const GD = {w: 1.0, h: 2.2} // the ground door (chosen)
const unit = a => ({'+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1]})[a]

/** the batter's extent at the ground door: the polygon's chord from the removed vertex, cut at the jamb */
const doorExtent = seg => { const a = 2 * Math.PI / seg, px = FOOT * Math.sin(a), pz = FOOT * Math.cos(a); return FOOT - (GD.w / 2) / px * (FOOT - pz) }

export const meta = {id: 'castle-tower', label: 'Castle tower (round)', originPart: 'parapet', colors: {'wood-raw': '#6f5d48'},
    variants: {cone: {params: {roof: 'cone'}}, corner: {params: {walls: [['+x', '+z'], ['-z', '-x']]}}, end: {params: {walls: ['-x']}}},
    poses: [{label: 'ground door open', params: {door: 95}}]}

export function build(b) {
    const lod = b.lod, walls = (b.params.walls ?? ['-x', '+x']).map(wallSide), seg = [48, 24, 12][lod]
    // the field: the mean of the walls' outsides; the bailey the other way. The ground door faces the bailey.
    const fx = walls.reduce((s, [, o]) => s + unit(o)[0], 0), fz = walls.reduce((s, [, o]) => s + unit(o)[1], 0)
    const field = Math.atan2(fz, fx), bailey = field + Math.PI // angles in the x-z plane (x = cos, z = sin)
    // the door is built on -z (angle -90°) and turned onto the bailey side: the transform turns (x' = x cos t + z sin t,
    // z' = -x sin t + z cos t) take angle a to a - t
    const doorTurn = -(bailey + Math.PI / 2)
    const turned = Math.abs(Math.sin(doorTurn / 2)) > 1e-9
    // the shaft: outside the batter and the shell, inside the stepped rooms, the top the platform's stone ring.
    // LOD 2: the upper rooms are not seen (lod.md: inner faces go): solid under the platform; the ground room stays (its door opens)
    // the battered base and the shaft are laid as two objects so the batter's break stays crisp while the round surfaces
    // are smooth (one smoothing angle cannot do both at 24 and 12 segments)
    const base = [[RI[0], 0], [FOOT, 0], [SHAFT, BATTER_H], [RI[0], BATTER_H]]
    const prof = lod < 2 ? [[RI[0], BATTER_H], [SHAFT, BATTER_H], [SHAFT, TOP], [RI[3], TOP], [RI[3], LEDGE[2]], [RI[2], LEDGE[2]],
        [RI[2], LEDGE[1]], [RI[1], LEDGE[1]], [RI[1], LEDGE[0]], [RI[0], LEDGE[0]]]
        : [[0, LEDGE[2]], [RI[3], LEDGE[2]], [RI[3], TOP], [SHAFT, TOP], [SHAFT, BATTER_H], [RI[0], BATTER_H], [RI[0], LEDGE[0]], [0, LEDGE[0]]]
    const smooth = 360 / seg + 2
    b.lathe('base', 'stone', base, {segments: seg, smooth, closed: true})
    b.lathe('shaft', 'stone', prof, {segments: seg, smooth, ...(lod < 2 ? {closed: true} : {})})
    b.contact('shaft', 'base')
    const cuts = []
    // walk doors through the shell at each stub, their sills on the walk-level floor
    for (const [dir, out] of walls) {
        const [dx, dz] = unit(dir), [ax, az] = walkDoorAt(dir, out), n = `walkdoor${dir}`
        const r0 = RI[2] - 0.3, r1 = SHAFT + 0.3, h = DOOR.w / 2
        const xs = dx ? [dx * r0, dx * r1].sort((p, q) => p - q) : [ax - h, ax + h], zs = dz ? [dz * r0, dz * r1].sort((p, q) => p - q) : [az - h, az + h]
        b.box(n, null, [xs[0], WALK, zs[0]], [xs[1], WALK + DOOR.h, zs[1]])
        cuts.push(n)
    }
    // the ground door (on -z, then turned onto the bailey side); behind the leaf's plane an embrasure wide enough for
    // the leaf to open flat
    const ZF = -RI[0] - 0.25, LT = 0.08, doorParts = []
    b.box('gdoor', null, [-GD.w / 2, -0.01, -FOOT - 0.1], [GD.w / 2, GD.h, ZF + 0.01])
    b.box('gdoor-in', null, [-GD.w / 2 - 0.15, -0.01, ZF - LT - 0.005], [GD.w / 2 + 0.15, GD.h + 0.1, -RI[0] + 0.3])
    if (turned) b.run({op: 'transform', object: ['gdoor', 'gdoor-in'], angle: doorTurn, axis: 'y', pivot: [0, 0, 0]})
    cuts.push('gdoor', 'gdoor-in')
    // loops: on the field side, at LOD 0 only (a 0.08 m slit is 1.8 px at the LOD 1 distance, 52 m)
    const deg = field * 180 / Math.PI
    const loopAt = [[1.2, [-40, 0, 40]], [4.4, [-25, 25]], [8.4, [-40, 0, 40]]]
    if (lod === 0) for (const [y0, offs] of loopAt) for (const off of offs) {
        const rs = SHAFT - 0.25, r1 = RI[0] - 0.05, s = LOOP.slit / 2, w = 0.3
        const t = (deg + off) * Math.PI / 180, ux = Math.cos(t), uz = Math.sin(t), vx = -uz, vz = ux
        const P = (r, d) => [r * ux + d * vx, r * uz + d * vz]
        const n = `loop-${y0}-${off}`, rOut = y0 < BATTER_H ? FOOT + 0.05 : SHAFT + 0.05
        b.prismY(n, null, [P(rOut, -s), P(rOut, s), P(rs, s), P(r1, w), P(r1, -w), P(rs, -s)], y0, y0 + LOOP.len)
        cuts.push(n)
    }
    // every cut goes through the base too where it reaches it
    for (const c of cuts) b.run({op: 'duplicate', object: c, name: `${c}-base`})
    b.cut('shaft', cuts)
    b.cut('base', cuts.map(c => `${c}-base`))
    // the floors on their ledges, 5 mm clear of the shell (a joint). floor-1 is interior (LOD 0); the walk floor is seen
    // through its doors (LOD 0, 1); the platform at every level, unless a cone hides it at LOD 2
    const hasPlatform = !(lod === 2 && b.params.roof === 'cone')
    const floors = []
    LEDGE.forEach((y, k) => {
        const n = k === 2 ? 'platform' : `floor-${k + 1}`
        if (lod === 0 || (k === 2 && hasPlatform) || (lod === 1 && k === 1)) {
            b.cyl(n, 'wood-raw', [0, y, 0], RI[k + 1] - 5 * MM, 0.2, {segments: seg})
            if (lod === 0) { // the boards' joints on the top face: 6 mm grooves, 4 mm deep, every 0.25 m (boards run along x)
                const j = [], R = RI[k + 1]
                for (let z = -R + 0.25; z < R - 0.1; z += 0.25) { const g = `${n}-joint-${j.length}`; b.box(g, null, [-R, y + 0.2 - 4 * MM, z - 3 * MM], [R, y + 0.21, z + 3 * MM]); j.push(g) }
                b.cut(n, j)
            }
            b.touches(n, 'shaft', 'the floor lies on its ledge inside the shell'); b.allowOverlap(n, 'base', 'boxes only: above the base')
            restsOn(b, n, 'shaft')
            floors.push(n)
        }
    })
    // the stubs
    for (const [dir, out] of walls) {
        const p = `stub${dir}/`
        stub(b, p, dir, out)
        for (const part of ['body', 'slab', 'merlon']) { b.allowOverlap(`${p}${part}`, 'shaft', 'the stub is bonded into the shaft (the curtain is built into the tower)'); b.allowOverlap(`${p}${part}`, 'base', 'bonded into the battered base') }
        for (const f of floors) b.allowOverlap(`${p}*`, f, 'the floor lies inside the shell, the stub outside it: boxes only')
    }
    // the parapet: a ring on the shell's top with 8 crenels and a loop in each merlon (LOD 2: the breast ring and the
    // merlons as blocks on it, the same shape without the booleans' extra triangles)
    if (lod === 2) {
        b.lathe('parapet', 'stone', [[SHAFT - PARAPET, TOP], [SHAFT, TOP], [SHAFT, TOP + SILL], [SHAFT - PARAPET, TOP + SILL]], {segments: seg, smooth: 20, closed: true})
        const half = (2 * Math.PI / NM - CRENEL / SHAFT) / 2, ri = SHAFT - PARAPET
        for (let k = 0; k < NM; k++) {
            const m = k / NM * 2 * Math.PI, P = (r, a) => [r * Math.cos(m + a), r * Math.sin(m + a)]
            b.prismY(`merlon-${k}`, 'stone', [P(SHAFT, -half), P(SHAFT, 0), P(SHAFT, half), P(ri, half), P(ri, 0), P(ri, -half)], TOP + SILL, TOP + MERLON_H)
            b.contact(`merlon-${k}`, 'parapet')
        }
        b.allowOverlap('merlon-*', 'parapet', 'boxes only: on the ring')
        if (hasPlatform) b.allowOverlap('merlon-*', 'platform', 'boxes only')
    } else {
        b.lathe('parapet', 'stone', [[SHAFT - PARAPET, TOP], [SHAFT, TOP], [SHAFT, TOP + MERLON_H], [SHAFT - PARAPET, TOP + MERLON_H]], {segments: seg, smooth: 20, closed: true})
        const pc = []
        for (let k = 0; k < NM; k++) {
            const t = (k + 0.5) / NM * 2 * Math.PI, ux = Math.cos(t), uz = Math.sin(t), vx = -uz, vz = ux, h = CRENEL / 2
            const P = (r, d) => [r * ux + d * vx, r * uz + d * vz]
            b.prismY(`crenel-${k}`, null, [P(SHAFT - PARAPET - 0.1, -h), P(SHAFT + 0.1, -h), P(SHAFT + 0.1, h), P(SHAFT - PARAPET - 0.1, h)], TOP + SILL, TOP + MERLON_H + 0.1)
            pc.push(`crenel-${k}`)
            if (lod === 0) {
                const m = k / NM * 2 * Math.PI, mx = Math.cos(m), mz = Math.sin(m), wx = -mz, wz = mx, s = LOOP.slit / 2, sp = LOOP.splay / 2
                const Q = (r, d) => [r * mx + d * wx, r * mz + d * wz]
                const y0 = TOP + (k % 2 ? LOOP.high : LOOP.low)
                b.prismY(`ploop-${k}`, null, [Q(SHAFT + 0.05, -s), Q(SHAFT + 0.05, s), Q(SHAFT - 0.15, s), Q(SHAFT - PARAPET - 0.05, sp), Q(SHAFT - PARAPET - 0.05, -sp), Q(SHAFT - 0.15, -s)], y0, y0 + LOOP.len)
                pc.push(`ploop-${k}`)
            }
        }
        b.cut('parapet', pc)
    }
    restsOn(b, 'parapet', 'shaft')
    b.touches('parapet', 'shaft', 'the parapet stands on the shell top')
    if (hasPlatform) b.touches('platform', 'parapet', 'inside the parapet ring')
    for (const [dir] of walls) b.allowOverlap(`stub${dir}/merlon`, 'parapet', 'boxes only: the stub merlon is below the tower parapet')
    // the ground door's leaf: oak planks on two strap hinges, hung at the inner face, opening inward
    {
        const zf = ZF, t = LT, x0 = -GD.w / 2 + 0.02, x1 = GD.w / 2 - 0.02
        b.box('door', 'wood-raw', [x0, 0.02, zf - t], [x1, GD.h - 0.02, zf], {round: 3 * MM})
        if (lod === 0) for (let k = 1; k < 5; k++) { const n = `door-joint-${k}`; b.box(n, null, [x0 + k * (x1 - x0) / 5 - 3 * MM, 0, zf - t - 0.01], [x0 + k * (x1 - x0) / 5 + 3 * MM, GD.h, zf - t + 4 * MM]); b.cut('door', [n]) }
        doorParts.push('door')
        if (lod < 2) for (const [k, y] of [[0, 0.35], [1, GD.h - 0.45]]) {
            const n = `door-strap-${k}`
            b.box(n, 'steel-dark', [x0 + 0.02, y, zf], [x1 - 0.05, y + 0.06, zf + 6 * MM])
            b.attach(n, 'door'); b.touches(n, 'door', 'nailed to the leaf'); doorParts.push(n)
        } else b.dropSlot('steel-dark', 'the 60 mm straps are under a pixel at the LOD 2 distance')
        if (turned) b.run({op: 'transform', object: doorParts, angle: doorTurn, axis: 'y', pivot: [0, 0, 0]})
        b.touches('door', 'shaft', 'the leaf hangs in its opening'); b.touches('door', 'base', 'the leaf hangs in its opening')
        for (const n of doorParts.slice(1)) b.touches(n, 'base', 'on the leaf, in the opening')
        for (const n of doorParts.slice(1)) b.touches(n, 'shaft', 'on the leaf, in the opening')
        // the pintle line, turned with the door
        const c = Math.cos(doorTurn), sn = Math.sin(doorTurn), pivot = [x0 * c + zf * sn, 0, -x0 * sn + zf * c]
        const ang = b.params.door ?? 0
        if (!ang) b.moves('door', pivot, 'y', [-30, -60, -95])
        else b.run({op: 'transform', object: doorParts, angle: -ang * Math.PI / 180, axis: 'y', pivot})
        if (!ang && !turned) b.opening('ground door 1.0 x 2.2 m', 'shaft', [-GD.w / 2, 0, -SHAFT + 0.1], [GD.w / 2, GD.h, -RI[0] - 0.4], 'z')
    }
    // the cone roof: slate, on the stone ring inside the parapet
    if (b.params.roof === 'cone') {
        const r = SHAFT - PARAPET, h = 1.5 * r
        b.lathe('roof', 'shingle', [[0, TOP], [r, TOP], [0, TOP + h]], {segments: seg})
        b.contact('roof', 'shaft'); b.allowOverlap('roof', 'parapet', 'inside the ring')
        if (hasPlatform) { b.allowOverlap('roof', 'platform', 'the cone stands on the ring over the platform'); b.touches('roof', 'platform', 'over it') }
        if (lod === 2) b.touches('merlon-*', 'roof', 'the cone eaves meet the merlons inner faces')
    }
    for (const [dir, out] of walls) if (dir === '+x') {
        const [, az] = walkDoorAt(dir, out)
        b.opening(`walk door to the +x wall`, 'shaft', [RI[2] + 0.1, WALK, az - DOOR.w / 2], [SHAFT - 0.4, WALK + DOOR.h, az + DOOR.w / 2], 'x')
    }
    // the envelope: the batter's 8 m square, less what the ground door's cut takes where it faces an axis and no stub
    // fills that side
    const ext = doorExtent(seg), bx = Math.cos(bailey), bz = Math.sin(bailey)
    const cutSide = (a, s) => Math.abs(a === 'x' ? bx : bz) > 0.999 && !walls.some(([d]) => d === `${s > 0 ? '+' : '-'}${a}`)
    const ex = cutSide('x', Math.sign(bx)) ? FOOT + ext : 2 * FOOT, ez = cutSide('z', Math.sign(bz)) ? FOOT + ext : 2 * FOOT
    b.envelope([ex, b.params.roof === 'cone' ? TOP + 1.5 * (SHAFT - PARAPET) : TOP + MERLON_H, ez], 1 * MM)
    b.sectionWidth('shaft 7.0 m across over the batter', 'shaft', BATTER_H, 'x', 2 * SHAFT, 2 * MM)
    b.sectionWidth('battered base 8.0 m across at the ground', 'base', 0, 'x', 2 * FOOT, 2 * MM)
    b.landmark('fighting platform at 11.0 m', hasPlatform ? 'platform' : 'shaft', 'max', 'y', TOP)
    b.landmark('merlon tops at 13.0 m', lod === 2 ? 'merlon-0' : 'parapet', 'max', 'y', TOP + MERLON_H)
    if (lod < 2) b.landmark('walk-level floor at 7.0 m', 'floor-2', 'max', 'y', WALK)
    for (const [dir] of walls) b.landmark(`stub ${dir} reaches the footprint's edge`, `stub${dir}/slab`, dir[0] === '+' ? 'max' : 'min', dir[1], dir[0] === '+' ? FOOT : -FOOT)
    b.budget([6000, 3000, 1200][lod])
    return b
}
