/**
 * economy set: a small building kit on top of the modelling command API (lib.mjs paint / deliver / finish).
 *
 *     const k = kit(s)
 *     await k.box('stone', [6, 0.4, 6], [0, 0, 0])          // size, position of the bottom centre
 *     await k.beam('timber', [0, 0, 0], [0, 3, 0], 0.24)     // a square beam between two points
 *     await k.prism('thatch', 'x', [[-3, 3], [0, 5], [3, 3]], -3, 3)   // a profile (z, y) run along x
 *     await k.done('house')                                  // paint every group, join, shade, export
 *
 * Every helper names its object `<material>-<n>` and remembers the material, so `done` paints each material once (one
 * library material per palette name) before the join. Bevels are chamfers (1 segment) so edges catch the light in the
 * chunky, stylised look of ART.md; `finish` shades by angle.
 */
import {paint, deliver, finish, must} from '../lib.mjs'

const area = pts => pts.reduce((a, [x, y], i) => { const [u, v] = pts[(i + 1) % pts.length]; return a + x * v - u * y }, 0) / 2

export function kit(s) {
    const groups = {}
    const count = {}
    const name = mat => { count[mat] = (count[mat] || 0) + 1; return `${mat}-${count[mat]}` }
    const run = cmd => must(s, cmd)
    const tag = (mat, n) => { (groups[mat] ??= []).push(n); return n }
    const bevel = async(n, b) => { if (b > 0) await run({op: 'bevel', object: n, offset: b, segments: 1}) }

    const k = {
        run, groups,
        /** A box: size [w, h, d], `at` its bottom centre; `rot` Euler radians about its centre. */
        async box(mat, [w, h, d], [x, y, z], {bevel: b = 0.03, rot, name: nm} = {}) {
            const n = nm ?? name(mat)
            await run({op: 'primitive', type: 'cube', name: n, width: w, height: h, depth: d, position: [x, y + h / 2, z], ...(rot ? {rotation: rot} : {})})
            await bevel(n, Math.min(b, w / 3, h / 3, d / 3))
            return tag(mat, n)
        },
        /** A beam of section w x h (h along the frame's second axis) from a to b. */
        async beam(mat, a, b, w = 0.24, {h = w, bevel: bv = 0.025, name: nm} = {}) {
            const n = nm ?? name(mat)
            await run({op: 'sweep', name: n, path: [a, b], profile: [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], capEnds: true})
            await bevel(n, Math.min(bv, w / 3, h / 3))
            return tag(mat, n)
        },
        /** A prism: a closed outline in the plane across `axis` ([z, y] for x, [x, y] for z), from `a` to `b` along it. */
        async prism(mat, axis, pts, a, b, {bevel: bv = 0.03, at = [0, 0, 0], name: nm} = {}) {
            const n = nm ?? name(mat)
            let prof = axis === 'x' ? pts.map(([u, y]) => [u, -y]) : pts.map(([u, y]) => [-u, -y])
            if (area(prof) < 0) prof = prof.reverse()
            const path = axis === 'x' ? [[a, 0, 0], [b, 0, 0]] : [[0, 0, a], [0, 0, b]]
            await run({op: 'sweep', name: n, path, profile: prof, capEnds: true, position: at})
            await bevel(n, bv)
            return tag(mat, n)
        },
        /** A gable roof slab (a chevron of thickness t) over a w (along the ridge) x d footprint, ridge along `axis`. */
        async gableRoof(mat, {axis = 'x', w, d, eave, ridge, t = 0.3, over = 0.5, at = [0, 0, 0], bevel: bv = 0.04, name: nm}) {
            const hd = d / 2 + over
            const drop = (ridge - eave) / (d / 2) * over // the eave line runs on past the wall
            const ye = eave - drop
            const pts = [[-hd, ye], [0, ridge], [hd, ye], [hd, ye - t], [0, ridge - t * 1.25], [-hd, ye - t]]
            return k.prism(mat, axis, pts, -w / 2 - over * 0.8, w / 2 + over * 0.8, {at, bevel: bv, name: nm})
        },
        /**
         * Courses on a gable roof made by gableRoof (same w, d, eave, ridge, over): n wedge-shaped bands per slope, each
         * thick (tb) at its lower edge and thin at its upper, overlapping like shingles, so the roof reads in tiers.
         */
        async roofCourses(mat, {axis = 'x', w, d, eave, ridge, over = 0.5, n = 3, tb = 0.14, at = [0, 0, 0], bevel: bv = 0.03, sides = [1, -1], from = 0}) {
            const hd = d / 2 + over
            const ye = eave - (ridge - eave) / (d / 2) * over
            const L = Math.hypot(hd, ridge - ye)
            const out = []
            for (const sd of sides) {
                // outward normal of the slope on side sd (z or x sign)
                const nrm = [sd * (ridge - ye) / L, hd / L]
                const P = f => [sd * hd * (1 - f), ye + (ridge - ye) * f]
                for (let i = from; i < n; i++) {
                    const f0 = i / n - (i === 0 ? 0.015 : 0), f1 = Math.min(1, (i + 1) / n + 0.06)
                    const a = P(f0), b = P(f1)
                    const lift = 0.015
                    const pts = [[a[0] + nrm[0] * lift, a[1] + nrm[1] * lift], [b[0] + nrm[0] * lift, b[1] + nrm[1] * lift],
                        [b[0] + nrm[0] * (lift + 0.03), b[1] + nrm[1] * (lift + 0.03)], [a[0] + nrm[0] * (lift + tb), a[1] + nrm[1] * (lift + tb)]]
                    out.push(await k.prism(mat, axis, pts, -w / 2 - over * 0.8 - 0.02, w / 2 + over * 0.8 + 0.02, {at, bevel: bv}))
                }
            }
            return out
        },
        /** A gabled wall block: a w x d box up to `eave`, with a gable triangle up to `ridge` (ridge along axis). */
        async gableWall(mat, {axis = 'x', w, d, y0 = 0, eave, ridge, at = [0, 0, 0], bevel: bv = 0.03}) {
            const pts = [[-d / 2, y0], [d / 2, y0], [d / 2, eave], [0, ridge], [-d / 2, eave]]
            return k.prism(mat, axis, pts, -w / 2, w / 2, {at, bevel: bv})
        },
        /** A cylinder standing on `at` (its bottom centre), or along x / z from `at` (its centre then). */
        async cyl(mat, r, h, at, {seg = 10, axis = 'y', rTop, bevel: bv = 0, rot, name: nm} = {}) {
            const n = nm ?? name(mat)
            const pos = axis === 'y' ? [at[0], at[1] + h / 2, at[2]] : at
            await run({op: 'primitive', type: 'cylinder', name: n, radius: r, ...(rTop !== undefined ? {radiusTop: rTop, radiusBottom: r} : {}),
                depth: h, height: h, segments: seg, axis, position: pos, ...(rot ? {rotation: rot} : {})})
            await bevel(n, bv)
            return tag(mat, n)
        },
        /** A solid of revolution: profile [[r, y], ...] about y, placed at `at`. */
        async lathe(mat, profile, at, {seg = 12, axis = 'y', rot, name: nm, closed = false} = {}) {
            const n = nm ?? name(mat)
            await run({op: 'lathe', name: n, profile, segments: seg, axis, position: at, ...(rot ? {rotation: rot} : {}), ...(closed ? {closed: true} : {capEnds: true})})
            return tag(mat, n)
        },
        /** A low-poly lump (rock, ore, bush, sack): an icosphere scaled to [x, y, z] radii. */
        async lump(mat, [rx, ry, rz], at, {sub = 1, rot, name: nm, clip = null} = {}) {
            const n = nm ?? name(mat)
            await run({op: 'primitive', type: 'icosphere', name: n, radius: 1, subdivisions: sub, position: at, scale: [rx, ry, rz], ...(rot ? {rotation: rot} : {})})
            await run({op: 'applyTransform', object: n, scale: true, rotation: true, location: false})
            // cut off what would sink below `clip` (the ground) and close the cut
            if (clip !== null && at[1] - Math.max(rx, ry, rz) < clip)
                await run({op: 'bisect', object: n, planeCo: [0, clip, 0], planeNo: [0, 1, 0], clearInner: true, fill: true})
            return tag(mat, n)
        },
        /** A pyramid (4-sided cone) roof: base half-width hw (square), standing on `at`, up `h`. */
        async pyramid(mat, hw, h, at, {name: nm, rTop = 0, seg = 4} = {}) {
            const n = nm ?? name(mat)
            const r = seg === 4 ? hw * Math.SQRT2 : hw
            await run({op: 'primitive', type: 'cylinder', name: n, radius: r, radiusTop: rTop, radiusBottom: r, height: h, depth: h, segments: seg,
                position: [at[0], at[1] + h / 2, at[2]], rotation: [0, seg === 4 ? Math.PI / 4 : 0, 0]})
            await run({op: 'applyTransform', object: n, rotation: true, scale: false, location: false})
            return tag(mat, n)
        },
        /** A log lying along x or z: bark round, light end grain discs. */
        async log(r, len, at, {axis = 'x', seg = 8, bark = 'bark', end = 'timber-light', ends = [1, -1]} = {}) {
            const a = await k.cyl(bark, r, len, at, {seg, axis})
            const e = 0.04
            const off = len / 2 + e / 2 - 0.015
            const d = axis === 'x' ? [off, 0, 0] : [0, 0, off]
            for (const sg of ends)
                await k.cyl(end, r * 0.8, e, [at[0] + sg * d[0], at[1], at[2] + sg * d[2]], {seg, axis})
            return a
        },
        /** A sack: a lathe with a tied neck. */
        async sack(mat, at, {r = 0.28, h = 0.62, rotY = 0, tilt = 0} = {}) {
            return k.lathe(mat, [[0, 0], [r * 0.85, 0], [r, h * 0.18], [r, h * 0.5], [r * 0.7, h * 0.78], [r * 0.25, h * 0.86], [r * 0.32, h], [0, h]], at,
                {seg: 8, rot: [tilt, rotY, 0]})
        },
        /** A crate of boards: a box with a frame of slats on its faces. */
        async crate(at, {s: sz = 0.7, mat = 'timber-light', frame = 'timber', rotY = 0} = {}) {
            const n = await k.box(mat, [sz, sz, sz], at, {bevel: 0.03, rot: [0, rotY, 0]})
            const t = 0.07
            // slats along the top edges and a cross on the front: thick enough to read
            const c = Math.cos(rotY), sn = Math.sin(rotY)
            const R = ([x, z]) => [at[0] + x * c + z * sn, at[2] - x * sn + z * c]
            for (const [x, z, w, d] of [[0, sz / 2, sz + 0.04, t], [0, -sz / 2, sz + 0.04, t], [sz / 2, 0, t, sz + 0.04], [-sz / 2, 0, t, sz + 0.04]]) {
                const [px, pz] = R([x, z])
                await k.box(frame, [w, t, d], [px, at[1] + sz - t + 0.02, pz], {bevel: 0, rot: [0, rotY, 0]})
                await k.box(frame, [w, t, d], [px, at[1] - 0.02 + 0.02, pz], {bevel: 0, rot: [0, rotY, 0]})
            }
            return n
        },
        /** A barrel: a lathe with bulge, and two iron hoops. */
        async barrel(at, {r = 0.3, h = 0.8, wood = 'timber-light', hoop = 'iron', seg = 10} = {}) {
            const n = await k.lathe(wood, [[0, 0], [r * 0.84, 0], [r, h * 0.3], [r * 1.02, h * 0.5], [r, h * 0.7], [r * 0.84, h], [0, h]], at, {seg})
            for (const y of [0.16, 0.84]) {
                const rr = r * (y < 0.5 ? 0.93 : 0.93) + 0.025
                await k.lathe(hoop, [[rr - 0.04, y * h - 0.04], [rr, y * h - 0.04], [rr, y * h + 0.04], [rr - 0.04, y * h + 0.04]], at, {seg})
            }
            return n
        },
        /** A banner: a cloth slab hanging from a bar, with a notched (swallowtail) foot. Faces +z by default. */
        async banner(mat, {at, w = 0.9, h = 2.2, rotY = 0, bar = 'timber', t = 0.05, trim} = {}) {
            const pts = [[-w / 2, 0], [w / 2, 0], [w / 2, -h], [0, -h + w * 0.35], [-w / 2, -h]]
            // the slab is built facing +z, then turned about y
            const n = name(mat)
            let prof = pts.map(([u, y]) => [-u, -y]) // along z: profile x -> -x
            if (area(prof) < 0) prof = prof.reverse()
            await run({op: 'sweep', name: n, path: [[0, 0, -t / 2], [0, 0, t / 2]], profile: prof, capEnds: true, position: at, rotation: [0, rotY, 0]})
            tag(mat, n)
            if (trim) {
                // a band of the second colour across the top
                const m = name(trim)
                let p2 = [[-w / 2 - 0.01, -0.12], [w / 2 + 0.01, -0.12], [w / 2 + 0.01, -0.32], [-w / 2 - 0.01, -0.32]].map(([u, y]) => [-u, -y])
                if (area(p2) < 0) p2 = p2.reverse()
                await run({op: 'sweep', name: m, path: [[0, 0, -t / 2 - 0.012], [0, 0, t / 2 + 0.012]], profile: p2, capEnds: true, position: at, rotation: [0, rotY, 0]})
                tag(trim, m)
            }
            if (bar) {
                const c = Math.cos(rotY), sn = Math.sin(rotY)
                const dx = (w / 2 + 0.12) * c, dz = -(w / 2 + 0.12) * sn
                await k.beam(bar, [at[0] - dx, at[1] + 0.04, at[2] - dz], [at[0] + dx, at[1] + 0.04, at[2] + dz], 0.08, {bevel: 0.015})
            }
            return n
        },
        /** A plank door with iron straps, set into a wall face at z (facing +z), bottom at y0. */
        async door({x = 0, y0 = 0, z, w = 1.2, h = 2.4, leaf = 'timber', strap = 'iron', frame = 'timber', arch = true, dir = 1} = {}) {
            // frame (proud), leaf (recessed inside it), two straps and a ring
            const fz = z + dir * 0.06
            const ft = 0.2
            await k.box(frame, [ft, h + ft, 0.18], [x - w / 2 - ft / 2, y0, fz])
            await k.box(frame, [ft, h + ft, 0.18], [x + w / 2 + ft / 2, y0, fz])
            await k.box(frame, [w + 2 * ft + 0.1, ft + 0.05, 0.22], [x, y0 + h, fz])
            await k.box(leaf, [w, h, 0.12], [x, y0, z], {bevel: 0.02})
            // vertical boards: grooves read better as two slightly proud boards
            await k.box(leaf, [w * 0.3, h - 0.1, 0.05], [x - w * 0.17, y0 + 0.05, z + dir * 0.07], {bevel: 0})
            for (const y of [0.45, h - 0.55]) await k.box(strap, [w * 0.92, 0.09, 0.05], [x, y0 + y, z + dir * 0.09], {bevel: 0})
            await k.box(strap, [0.1, 0.1, 0.06], [x + w * 0.3, y0 + h * 0.48, z + dir * 0.1], {bevel: 0})
        },
        /**
         * A window on a wall face: a dark pane (`pane`), a frame round it with a cross bar, a sill and a lintel, and
         * optional open shutters. `at` is the bottom centre of the opening on the wall face; `face` 'z' or 'x' and `dir`
         * ±1 say which way it looks.
         */
        async window({at: [x, y, z], w = 0.8, h = 1.0, face = 'z', dir = 1, pane = 'iron', frame = 'timber', shutters, sill = frame, cross = true, ft = 0.14}) {
            const rot = face === 'z' ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2)
            // local (u across, v out) to world
            const P = (u, v) => face === 'z' ? [x + u * dir, z + v * dir] : [x + v * dir, z - u * dir]
            const box = async(mat, size, u, yy, v, b = 0) => { const [px, pz] = P(u, v); return k.box(mat, size, [px, yy, pz], {bevel: b, rot: [0, rot, 0]}) }
            await box(pane, [w, h, 0.06], 0, y, 0.02)
            for (const sg of [-1, 1]) await box(frame, [ft, h + 0.04, 0.14], sg * (w / 2 + ft / 2 - 0.02), y - 0.02, 0.06)
            await box(sill, [w + 2 * ft + 0.16, 0.14, 0.24], 0, y - 0.14, 0.1, 0.03)
            await box(frame, [w + 2 * ft + 0.08, 0.16, 0.16], 0, y + h, 0.07, 0)
            if (cross) {
                await box(frame, [0.09, h, 0.08], 0, y, 0.06)
                await box(frame, [w, 0.09, 0.08], 0, y + h * 0.55, 0.06)
            }
            if (shutters) for (const sg of [-1, 1]) await box(shutters, [w / 2 + 0.04, h - 0.04, 0.06], sg * (w * 0.75 + ft + 0.04), y + 0.02, 0.07)
        },
        /** Paint each material group once, join everything but `keep`, shade by angle and export. */
        async done(asset, {keep = [], paintOnly = false} = {}) {
            for (const [mat, list] of Object.entries(groups)) if (list.length) await paint(s, list, mat)
            if (paintOnly) return
            // bake every static part's transform, so the joined object's origin is the footprint centre on the ground
            const keepIt = n => keep.some(q => q.endsWith('*') ? n.startsWith(q.slice(0, -1)) : n === q)
            const all = (await run({op: 'inspect'})).data.names.filter(n => !keepIt(n))
            await run({op: 'applyTransform', object: all, location: true, rotation: true, scale: true})
            await deliver(s, asset, {keep})
            return finish(s)
        },
        /** Paint what exists so far (before joining a moving part). */
        async paintNow() {
            for (const [mat, list] of Object.entries(groups)) if (list.length) await paint(s, list, mat)
            for (const k2 of Object.keys(groups)) groups[k2] = []
        },
    }
    return k
}
