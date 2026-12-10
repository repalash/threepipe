/**
 * @threepipe/vehicle-damage core: the damage lattice on the stand-in body (ported from the wreck-arena game's damage tests,
 * checks 0-9; its step-cost check is timing and stays in the game). Impacts are given as "equivalent speeds":
 * J = 1200 kg x v (a car stopped dead), passed to applyImpact, which keeps the solver's impactTransfer share of it (minus
 * the deadband, `minSpeedChange` of the lattice's mass).
 */
import {describe, expect, test} from 'vitest'
import {bodyCage, bodyLattice, buildShellLattice, DamageLattice, DEFAULT_SOLVER, fitBody, LatticeBinding, seededRandom, ShellLattice, SpatialHash, STAND_IN_BODY, standInBody, XYZ} from '../../plugins/vehicle-damage/src'
import {principalAxis} from '../../plugins/vehicle-damage/src/lattice'

/** A check with its detail as the failure message. */
const check = (name: string, ok: boolean, detail: string) => expect(ok, `${name}: ${detail}`).toBe(true)
/** The game's test prints these read-outs; here they are computed but not printed. */
const info = (_name: string, _detail: string) => { /* not printed */ }

const CAR_MASS = 1200
const DT = 1 / 120
const f = (x: number, d = 3) => x.toFixed(d)
const cm = (x: number) => `${(x * 100).toFixed(1)} cm`

const body = standInBody()
const lattice = buildShellLattice(body.lattice)

/** Steps until asleep (or maxSteps); returns the number of steps and the peak of the max node displacement. */
function settle(L: DamageLattice, maxSteps = 2400) {
    let steps = 0, peak = 0
    while (!L.asleep && steps < maxSteps) {
        L.step(DT); steps++
        peak = Math.max(peak, maxDisplacement(L))
    }
    return {steps, peak}
}
function maxDisplacement(L: DamageLattice, filter?: (i: number) => boolean) {
    let m = 0
    for (let i = 0; i < L.numNodes; i++) if (!filter || filter(i)) m = Math.max(m, L.displacement(i))
    return m
}
const isNose = (lat: ShellLattice) => (i: number) => lat.restPos[3 * i + 2] > body.description.firewallZ
const cabinKeys = (L: DamageLattice) => Math.max(...['cabinFL', 'cabinFR', 'cabinRL', 'cabinRR'].map(k => L.keyDisplacement(k)))

const front = (J: number, r = 0.5) => (L: DamageLattice) => L.applyImpact({x: 0, y: 0.6, z: 2.1}, {x: 0, y: 0, z: -J}, r)
const wall = (J: number) => (L: DamageLattice) => { for (const x of [-0.78, 0.78]) for (const y of [0.35, 0.82]) L.applyImpact({x, y, z: 2.08}, {x: 0, y: 0, z: -J / 4}, 0.4) }
const pole = (J: number) => (L: DamageLattice) => L.applyImpact({x: 0.2, y: 0.6, z: 2.1}, {x: 0, y: 0, z: -J}, 0.25)
const side = (J: number) => (L: DamageLattice) => L.applyImpact({x: -0.85, y: 0.6, z: 0.1}, {x: J, y: 0, z: 0}, 0.4)
const corner = (J: number) => (L: DamageLattice) => L.applyImpact({x: -0.75, y: 0.6, z: 2.0}, {x: 0.5 * J, y: 0, z: -0.87 * J}, 0.35)

function hashPositions(p: Float64Array) {
    let h = 2166136261 >>> 0
    const u = new Uint32Array(p.buffer, p.byteOffset, p.length * 2)
    for (const x of u) { h ^= x; h = Math.imul(h, 16777619) >>> 0 }
    return h.toString(16)
}

describe('vehicle-damage lattice (stand-in body)', () => {
    // 0. the lattice itself
    test('the lattice itself is valid at rest', () => {
        const p = lattice.restPos
        let minEdge = Infinity
        for (let e = 0; e < lattice.numEdges; e++) {
            const a = 3 * lattice.edges[2 * e], b = 3 * lattice.edges[2 * e + 1]
            minEdge = Math.min(minEdge, Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]))
        }
        const L = new DamageLattice(lattice)
        const ratios = new Float32Array(lattice.numTets)
        L.volumeRatios(ratios)
        let mass = 0
        for (let i = 0; i < lattice.numNodes; i++) mass += lattice.nodeMass[i]
        const [nx, ny, nz] = body.counts
        info('stand-in lattice', `${lattice.numNodes} nodes (${lattice.numOuter} outer, grid ${nx}x${ny}x${nz} cells, ~0.25 m), ${lattice.numEdges} edges, ` +
            `${lattice.numTets} tets, ${L.numHardpoints} hardpoint nodes, ${f(mass, 0)} kg, ${DEFAULT_SOLVER.substeps} substeps, shortest edge ${f(minEdge)} m`)
        check('rest lattice valid', ratios.every(r => Math.abs(r - 1) < 1e-6) && minEdge > 0.05, `all ${lattice.numTets} tets positive at rest, shortest edge ${f(minEdge)} m`)
    }, 120_000)

    // 1. at rest with no impacts: no drift, stays asleep, finite
    test('at rest with no impacts: no drift, stays asleep, finite', () => {
        const L = new DamageLattice(lattice)
        let worked = 0
        for (let i = 0; i < 600; i++) if (L.step(DT)) worked++
        const same = L.positions.every((x, i) => x === lattice.restPos[i])
        check('asleep at rest', L.asleep && worked === 0 && same, `600 steps: asleep ${L.asleep}, steps that did work ${worked}, positions bitwise at rest ${same}`)
        L.wake() // forced awake with nothing to do: must settle back to sleep without drifting
        const s = settle(L)
        const drift = maxDisplacement(L)
        const finite = L.positions.every(Number.isFinite)
        check('woken at rest: no drift', L.asleep && drift === 0 && finite && L.yieldEvents === 0,
            `back asleep after ${s.steps} steps, max drift ${drift.toExponential(1)} m, yield events ${L.yieldEvents}, finite ${finite}`)
    }, 120_000)

    // 2. a moderate nose impact dents permanently, the cabin stays
    test('a moderate nose impact dents permanently, the cabin stays', () => {
        const L = new DamageLattice(lattice)
        front(CAR_MASS * 8)(L)
        const s = settle(L)
        const nose = maxDisplacement(L, isNose(lattice)), cab = cabinKeys(L)
        const snapshot = Float64Array.from(L.positions)
        const events = L.yieldEvents
        // wake the impacted region again with no new impact: the dent must hold (no new yield, no spring-back, no creep)
        const moveFrom = (snap: Float64Array) => {
            let m = 0
            for (let i = 0; i < snap.length; i += 3) m = Math.max(m, Math.hypot(L.positions[i] - snap[i], L.positions[i + 1] - snap[i + 1], L.positions[i + 2] - snap[i + 2]))
            return m
        }
        L.activate({x: 0, y: 0.6, z: 2.1}, DEFAULT_SOLVER.activationRadius)
        const s2 = settle(L)
        const moved = moveFrom(snapshot), nose2 = maxDisplacement(L, isNose(lattice))
        check('moderate nose hit dents permanently', s.steps < 600 && nose > 0.05 && nose >= 0.6 * s.peak && moved < 0.002 && L.yieldEvents === events && nose2 > 0.99 * nose,
            `8 m/s front: nose dent ${cm(nose)} (peak ${cm(s.peak)}, ${f(nose / s.peak * 100, 0)} % kept), asleep after ${s.steps} steps; ` +
            `region re-woken: dent ${cm(nose2)}, max node movement ${(moved * 1000).toFixed(2)} mm, new yields ${L.yieldEvents - events}, asleep again after ${s2.steps} steps`)
        // waking the whole lattice also frees the nodes that were the region solve's kinematic boundary: they release the
        // elastic strain they held (a region-solve trade-off; 0.55 mm when the hit is solved on the whole lattice)
        const snap2 = Float64Array.from(L.positions)
        L.wake()
        settle(L)
        info('whole lattice re-woken after the hit', `max node movement ${(moveFrom(snap2) * 1000).toFixed(2)} mm (${f(moveFrom(snap2) / nose * 100, 1)} % of the dent), new yields ${L.yieldEvents - events}`)
        check('cabin stays (high yield)', cab < 0.01, `cabin corner key points moved at most ${(cab * 1000).toFixed(1)} mm; engine ${cm(L.keyDisplacement('engine'))}`)
    }, 120_000)

    // 3. dent depth increases with impact speed and is bounded (deform limits + backstop)
    test('dent depth grows with impact speed and is bounded', () => {
        const speeds = [3, 6, 12, 20, 30]
        const dents: number[] = [], engine: number[] = []
        let floorOk = true, maxAll = 0, backstop = 0
        for (const v of speeds) {
            const L = new DamageLattice(lattice)
            backstop = L.maxDisplacement
            front(CAR_MASS * v)(L)
            settle(L)
            dents.push(maxDisplacement(L, isNose(lattice)))
            engine.push(L.keyDisplacement('engine'))
            maxAll = Math.max(maxAll, maxDisplacement(L))
            for (let e = 0; e < lattice.numEdges; e++) {
                const z = lattice.zones[lattice.edgeZone[e]]
                const a = 3 * lattice.edges[2 * e], b = 3 * lattice.edges[2 * e + 1], p = lattice.restPos
                const L0 = Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2])
                if (L.restLength[e] < z.compressionLimit * L0 * (1 - 1e-6) || L.restLength[e] > z.expansionLimit * L0 * (1 + 1e-6)) floorOk = false
            }
        }
        const mono = dents.every((d, i) => i === 0 || d > dents[i - 1])
        check('dent grows with speed', mono, speeds.map((v, i) => `${v} m/s ${cm(dents[i])}`).join(', '))
        check('dent bounded', maxAll <= backstop + 1e-9 && floorOk,
            `max node displacement ${cm(maxAll)} <= backstop ${cm(backstop)}; all rest lengths within [compressionLimit, expansionLimit] x original: ${floorOk}`)
        info('engine key-point displacement (gameplay health)', speeds.map((v, i) => `${v} m/s ${cm(engine[i])}`).join(', '))
    }, 120_000)

    // 4. no inverted tets after hard impacts
    test('no inverted tets after hard impacts', () => {
        const cases: [string, (L: DamageLattice) => void][] = [
            ['20 m/s pole', pole(CAR_MASS * 20)], ['30 m/s pole', pole(CAR_MASS * 30)], ['20 m/s wall', wall(CAR_MASS * 20)],
            ['30 m/s front', front(CAR_MASS * 30)], ['20 m/s corner', corner(CAR_MASS * 20)], ['20 m/s side', side(CAR_MASS * 20)],
        ]
        const parts: string[] = []
        let ok = true
        for (const [name, hit] of cases) {
            const L = new DamageLattice(lattice)
            hit(L)
            const s = settle(L)
            const r = new Float32Array(lattice.numTets)
            const inv = L.volumeRatios(r)
            let mn = Infinity
            for (const x of r) mn = Math.min(mn, x)
            ok &&= inv === 0 && mn > 0 && L.asleep && L.positions.every(Number.isFinite)
            parts.push(`${name}: ${inv} inverted, min V/V0 ${f(mn, 2)}, dent ${cm(maxDisplacement(L))}, asleep after ${s.steps}`)
        }
        check('no inverted tets after hard impacts', ok, parts.join('; '))
    }, 120_000)

    // 5. determinism: the same impact sequence gives bitwise identical positions
    test('determinism: the same impacts give bitwise identical positions', () => {
        const run = () => {
            const L = new DamageLattice(lattice)
            front(CAR_MASS * 14)(L)
            for (let i = 0; i < 30; i++) L.step(DT)
            side(CAR_MASS * 10)(L)
            for (let i = 0; i < 20; i++) L.step(DT)
            corner(CAR_MASS * 18)(L)
            settle(L)
            return L
        }
        const a = run(), b = run()
        const same = a.positions.every((x, i) => x === b.positions[i]) && a.yieldEvents === b.yieldEvents
        // and a rebuilt lattice (same seed) gives the same result
        const c = new DamageLattice(buildShellLattice(standInBody().lattice))
        front(CAR_MASS * 14)(c)
        for (let i = 0; i < 30; i++) c.step(DT)
        side(CAR_MASS * 10)(c)
        for (let i = 0; i < 20; i++) c.step(DT)
        corner(CAR_MASS * 18)(c)
        settle(c)
        const sameRebuilt = c.positions.every((x, i) => x === a.positions[i])
        check('determinism', same && sameRebuilt, `hash ${hashPositions(a.positions)} vs ${hashPositions(b.positions)} (rebuilt lattice ${hashPositions(c.positions)}), yield events ${a.yieldEvents} vs ${b.yieldEvents}`)
    }, 120_000)

    // 6. binding: embedded points reproduce the rest pose, then follow the lattice
    test('binding: embedded points reproduce the rest pose, then follow the lattice', () => {
        const L = new DamageLattice(lattice)
        const fine = body.surface.tessellate(0.06) // render-mesh stand-in: the body surface at 6 cm
        const nFine = fine.positions.length / 3
        // points: the fine surface, the outer nodes, and random points inside random tets
        const rnd = (() => { let s = 12345; return () => (s = Math.imul(s, 1103515245) + 12345 >>> 0) / 4294967296 })()
        const nIn = 2000, pts = new Float32Array(3 * (nFine + lattice.numOuter + nIn))
        pts.set(fine.positions, 0)
        for (let i = 0; i < 3 * lattice.numOuter; i++) pts[3 * nFine + i] = lattice.restPos[i]
        for (let k = 0; k < nIn; k++) {
            const t = Math.floor(rnd() * lattice.numTets)
            let b = [rnd(), rnd(), rnd(), rnd()]
            const sb = b.reduce((x, y) => x + y)
            b = b.map(x => x / sb)
            for (let r = 0; r < 3; r++) {
                let x = 0
                for (let j = 0; j < 4; j++) x += b[j] * lattice.restPos[3 * lattice.tets[4 * t + j] + r]
                pts[3 * (nFine + lattice.numOuter + k) + r] = x
            }
        }
        const t0 = performance.now()
        const bind: LatticeBinding = L.bindPoints(pts)
        const bindMs = performance.now() - t0
        const out = bind.deformPoints()
        let restErr = 0
        for (let i = 0; i < pts.length; i++) restErr = Math.max(restErr, Math.abs(out[i] - pts[i]))
        let outsideCount = 0, outsideMax = 0
        for (let i = 0; i < nFine; i++) { if (bind.outside[i] > 1e-3) outsideCount++; outsideMax = Math.max(outsideMax, bind.outside[i]) }
        // rest normals of the fine surface (from its quads) must come back unchanged at rest
        const nrm = new Float32Array(3 * bind.numPoints)
        for (let q = 0; q < fine.quads.length / 4; q++) {
            const [a, b, c, d] = [0, 1, 2, 3].map(k => fine.quads[4 * q + k])
            const P = fine.positions
            const ux = P[3 * c] - P[3 * a], uy = P[3 * c + 1] - P[3 * a + 1], uz = P[3 * c + 2] - P[3 * a + 2]
            const vx = P[3 * d] - P[3 * b], vy = P[3 * d + 1] - P[3 * b + 1], vz = P[3 * d + 2] - P[3 * b + 2]
            const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
            for (const v of [a, b, c, d]) for (let r = 0; r < 3; r++) nrm[3 * v + r] += n[r]
        }
        for (let i = 0; i < bind.numPoints; i++) {
            const l = Math.hypot(nrm[3 * i], nrm[3 * i + 1], nrm[3 * i + 2])
            if (l > 0) for (let r = 0; r < 3; r++) nrm[3 * i + r] /= l
            else nrm[3 * i] = 1
        }
        let nErrTet = 0, nErrSmooth = 0
        const nt = bind.transformNormals(nrm, undefined, 'tet'), ns = bind.transformNormals(nrm, undefined, 'smooth')
        for (let i = 0; i < nrm.length; i++) { nErrTet = Math.max(nErrTet, Math.abs(nt[i] - nrm[i])); nErrSmooth = Math.max(nErrSmooth, Math.abs(ns[i] - nrm[i])) }
        check('binding reproduces the rest pose', restErr < 1e-5 && nErrTet < 1e-5 && nErrSmooth < 1e-4,
            `${bind.numPoints} points (${nFine} surface at 6 cm, ${lattice.numOuter} nodes, ${nIn} inside tets) bound in ${f(bindMs, 0)} ms: ` +
            `max position error ${restErr.toExponential(1)} m, normal error tet ${nErrTet.toExponential(1)} / smooth ${nErrSmooth.toExponential(1)}; ` +
            `${outsideCount} surface points slightly outside their tet (max ${f(outsideMax, 3)} in barycentric units)`)

        wall(CAR_MASS * 20)(L)
        settle(L)
        bind.deformPoints(out)
        // the outer nodes, bound as points, must sit exactly on the lattice nodes
        let nodeErr = 0
        for (let i = 0; i < lattice.numOuter; i++) for (let r = 0; r < 3; r++) nodeErr = Math.max(nodeErr, Math.abs(out[3 * (nFine + i) + r] - L.positions[3 * i + r]))
        // points inside a tet move within the range of their tet's node displacements (linear embedding)
        let hullViolations = 0, insideCount = 0, noseMoved = 0, noseCount = 0
        for (let i = 0; i < bind.numPoints; i++) {
            const dx = out[3 * i] - pts[3 * i], dy = out[3 * i + 1] - pts[3 * i + 1], dz = out[3 * i + 2] - pts[3 * i + 2]
            if (i < nFine && pts[3 * i + 2] > 1.9) { noseMoved += Math.hypot(dx, dy, dz); noseCount++ }
            if (bind.outside[i] > 1e-6) continue
            insideCount++
            for (const [r, d] of [[0, dx], [1, dy], [2, dz]]) {
                let lo = Infinity, hi = -Infinity
                for (let k = 0; k < 4; k++) { const n = bind.nodeIds[4 * i + k]; const u = L.positions[3 * n + r] - lattice.restPos[3 * n + r]; lo = Math.min(lo, u); hi = Math.max(hi, u) }
                if (d < lo - 1e-6 || d > hi + 1e-6) hullViolations++
            }
        }
        const F = bind.gradients(undefined, 'smooth')
        let minDet = Infinity
        for (let i = 0; i < bind.numPoints; i++) {
            const c = 9 * i
            const det = F[c] * (F[c + 4] * F[c + 8] - F[c + 7] * F[c + 5]) - F[c + 3] * (F[c + 1] * F[c + 8] - F[c + 7] * F[c + 2]) + F[c + 6] * (F[c + 1] * F[c + 5] - F[c + 4] * F[c + 2])
            minDet = Math.min(minDet, det)
        }
        const nAfter = bind.transformNormals(nrm, undefined, 'smooth', F)
        let unit = true
        for (let i = 0; i < bind.numPoints; i++) if (Math.abs(Math.hypot(nAfter[3 * i], nAfter[3 * i + 1], nAfter[3 * i + 2]) - 1) > 1e-4) unit = false
        check('binding follows the lattice', nodeErr < 1e-5 && hullViolations === 0 && noseMoved / noseCount > 0.03 && minDet > 0 && unit,
            `after a 20 m/s wall hit: bound nodes off their node by ${nodeErr.toExponential(1)} m, ${hullViolations} of ${insideCount} inside points outside their tet's displacement range, ` +
            `front-face surface points moved ${cm(noseMoved / noseCount)} on average, min det(F smooth) ${f(minDet, 2)}, cofactor normals unit length ${unit}`)
    }, 120_000)

    // 7. sleep after an impact, and yield stops
    test('sleeps after an impact, yield stops, taps are ignored', () => {
        const L = new DamageLattice(lattice)
        wall(CAR_MASS * 16)(L)
        const s = settle(L)
        const ev = L.yieldEvents
        let worked = 0
        for (let i = 0; i < 240; i++) if (L.step(DT)) worked++
        check('sleeps after impact, yield stops', L.asleep && s.steps < 600 && worked === 0 && L.yieldEvents === ev,
            `16 m/s wall: asleep after ${s.steps} steps (${f(s.steps * DT, 2)} s), ${ev} edge yield events, ${L.volumeYieldEvents} volume yield events; 240 more steps did ${worked} steps of work`)
        const woke = L.applyImpact({x: 0, y: 0.6, z: 2.1}, {x: 0, y: 0, z: -CAR_MASS * 8}, 0.4)
        const tap = L.applyImpact({x: 0, y: 0.6, z: -2.1}, {x: 0, y: 0, z: 100}, 0.4)
        check('applyImpact wakes, deadband ignores taps', woke && !L.asleep && !tap, `8 m/s hit woke it: ${woke && !L.asleep}; 100 N s tap rejected: ${!tap}`)
    }, 120_000)

    test('a pressed obstacle resting on a hardpoint lets the lattice sleep; pressed deeper, it wakes it', () => {
        const L = new DamageLattice(lattice)
        // the outermost hardpoint on the +x side (a sill): a block against that side, 1.5 cm into it (a side hit's block
        // resting against the dented door, the sill's pin holding it inside)
        let h = -1
        for (let i = 0; i < lattice.numNodes; i++) if (lattice.hardpoint[i] && (h < 0 || lattice.restPos[3 * i] > lattice.restPos[3 * h])) h = i
        expect(h).toBeGreaterThanOrEqual(0)
        const hp = {x: lattice.restPos[3 * h], y: lattice.restPos[3 * h + 1], z: lattice.restPos[3 * h + 2]}
        const block = (depth: number) => ({kind: 'box' as const, center: {x: hp.x + 0.5 - depth, y: hp.y + 0.3, z: hp.z}, axes: [{x: 1, y: 0, z: 0}, {x: 0, y: 1, z: 0}, {x: 0, y: 0, z: 1}] as [XYZ, XYZ, XYZ], half: {x: 0.5, y: 0.5, z: 0.6}})
        L.wake()
        L.pressObstacle(1, block(0.015), {crushing: false})
        let wakes = 0, wasAsleep = false
        for (let i = 0; i < 1200; i++) {
            L.pressObstacle(1, block(0.015), {crushing: false})
            L.step(DT)
            if (wasAsleep && !L.asleep) wakes++
            wasAsleep = L.asleep
        }
        // the pin pulls the hardpoint back into the block every substep: it fell asleep and the block woke it again, 93
        // times in these 10 s, though nothing moved
        check('asleep, the block resting', L.asleep && wakes === 0, `asleep ${L.asleep}, woken ${wakes} times by the block at rest`)
        L.pressObstacle(1, block(0.025), {crushing: false})
        L.step(DT)
        check('pressed 1 cm deeper, it wakes', !L.asleep, `asleep ${L.asleep}`)
    }, 120_000)

    test('compressionDirections: the principal axis of any load, also one whose tensor has (1, 1, 1) in its nullspace', () => {
        const axisOf = (dirs: XYZ[]) => {
            // the compression tensor of loads along dirs (sum of outer products)
            let xx = 0, yy = 0, zz = 0, xy = 0, xz = 0, yz = 0
            for (const d of dirs) { const l = Math.hypot(d.x, d.y, d.z), x = d.x / l, y = d.y / l, z = d.z / l; xx += x * x; yy += y * y; zz += z * z; xy += x * y; xz += x * z; yz += y * z }
            const out = [0, 0, 0]
            principalAxis(xx, yy, zz, xy, xz, yz, out)
            return out
        }
        const along = (a: number[], d: XYZ) => Math.abs(a[0] * d.x + a[1] * d.y + a[2] * d.z) / Math.hypot(d.x, d.y, d.z)
        // the reported case: (1, -1, 0) (a power iteration from (1, 1, 1) gave zero)
        expect(along(axisOf([{x: 1, y: -1, z: 0}]), {x: 1, y: -1, z: 0})).toBeCloseTo(1, 6)
        for (const d of [{x: 0, y: 0, z: 1}, {x: 1, y: 2, z: -3}, {x: 0.3, y: -0.2, z: 0.9}, {x: -1, y: 1, z: 1}]) expect(along(axisOf([d]), d)).toBeCloseTo(1, 6)
        // a stronger load wins over a weaker one across it
        expect(along(axisOf([{x: 1, y: -1, z: 0}, {x: 1, y: -1, z: 0}, {x: 0, y: 0, z: 1}]), {x: 1, y: -1, z: 0})).toBeCloseTo(1, 6)
        // equal loads on two axes: a unit vector in their plane
        const a = axisOf([{x: 1, y: 0, z: 0}, {x: 0, y: 1, z: 0}])
        expect(Math.hypot(a[0], a[1], a[2])).toBeCloseTo(1, 6)
        expect(a[2]).toBeCloseTo(0, 6)
        // through the lattice's read-out
        const L = new DamageLattice(lattice)
        L.compressionTensor.set([0.5, 0.5, 0, -0.5, 0, 0], 0)
        const dir = L.compressionDirections()
        expect(along([dir[0], dir[1], dir[2]], {x: 1, y: -1, z: 0})).toBeCloseTo(1, 5)
    })

    // 8. read-outs for crease shading: crush is concentrated, compression runs along the load
    test('read-outs for crease shading: crush is concentrated, compression runs along the load', () => {
        const L = new DamageLattice(lattice)
        wall(CAR_MASS * 20)(L)
        const s = settle(L)
        const dir = L.compressionDirections()
        let total = 0, alongZ = 0, crushed = 0
        const crush = Array.from(L.crush.subarray(0, lattice.numOuter))
        for (let i = 0; i < lattice.numOuter; i++) {
            total += crush[i]
            if (crush[i] > 0.05 && lattice.restPos[3 * i + 2] < 2.0) { crushed++; if (Math.abs(dir[3 * i + 2]) > 0.7) alongZ++ }
        }
        const sorted = [...crush].sort((a, b) => b - a)
        const top = sorted.slice(0, Math.ceil(0.1 * sorted.length)).reduce((a, b) => a + b, 0)
        // crumple metrics (outer nodes): nose shortening, out-of-plane buckle of hood/fenders/floor, front-face scoop
        const r = lattice.restPos, p = L.positions, n = lattice.normal
        let fz = 0, fz2 = 0, fn = 0, b2 = 0, bn = 0
        for (let i = 0; i < lattice.numOuter; i++) {
            const dz = r[3 * i + 2] - p[3 * i + 2]
            if (n[3 * i + 2] > 0.9) { fz += dz; fz2 += dz * dz; fn++ } else if (r[3 * i + 2] > 1.0 && r[3 * i + 2] < 1.95 && n[3 * i + 2] < 0.5) {
                const dn = (p[3 * i] - r[3 * i]) * n[3 * i] + (p[3 * i + 1] - r[3 * i + 1]) * n[3 * i + 1] + (p[3 * i + 2] - r[3 * i + 2]) * n[3 * i + 2]
                b2 += dn * dn; bn++
            }
        }
        const shorten = fz / fn, scoop = Math.sqrt(Math.max(0, fz2 / fn - shorten * shorten)) / shorten, buckle = Math.sqrt(b2 / bn) / shorten
        check('crush read-outs', top / total > 0.3 && alongZ > 0.5 * crushed,
            `20 m/s wall: top 10 % of outer nodes hold ${f(top / total * 100, 0)} % of the crush; ${alongZ}/${crushed} crushed nose nodes compress along the car (|dir.z| > 0.7)`)
        check('crumples, not a radial dent', buckle > 0.25 && scoop < 0.35 && maxDisplacement(L) >= 0.6 * s.peak,
            `20 m/s wall: nose shortened ${cm(shorten)}, out-of-plane panel buckle RMS / shortening ${f(buckle, 2)}, front-face scoop (std/mean) ${f(scoop, 2)}, ` +
            `${f(maxDisplacement(L) / s.peak * 100, 0)} % of the peak kept`)
        info('dents by contact type (m/s: final dent)', ([['pole', pole], ['wall', wall], ['corner', corner], ['side', side]] as [string, (J: number) => (L: DamageLattice) => void][]).map(([name, hit]) => {
            const row = [6, 12, 20].map(v => { const M = new DamageLattice(lattice); hit(CAR_MASS * v)(M); settle(M); return `${v}: ${cm(maxDisplacement(M))}` })
            return `${name} ${row.join(' ')}`
        }).join('; '))
    }, 120_000)

    // 9. breakable edges (off by default for the body). The stand-in's breakStrain 0.3 is above the 27.7 % peak stretch of
    // a 30 m/s pole hit, so the mechanism is tested with a brittle nose (15 %).
    test('breakable edges', () => {
        const opts = standInBody().lattice
        opts.zones[0].breakStrain = 0.15
        const brittle = buildShellLattice(opts)
        const L = new DamageLattice(brittle, {breakable: true})
        pole(CAR_MASS * 30)(L)
        const s = settle(L)
        const off = new DamageLattice(brittle)
        pole(CAR_MASS * 30)(off)
        settle(off)
        const dflt = new DamageLattice(lattice, {breakable: true})
        pole(CAR_MASS * 30)(dflt)
        settle(dflt)
        check('breakable flag', L.brokenEdges > 0 && off.brokenEdges === 0 && L.asleep && L.positions.every(Number.isFinite),
            `30 m/s pole, nose breakStrain 0.15: ${L.brokenEdges} edges torn with breakable on (asleep after ${s.steps}), ${off.brokenEdges} with it off (default); ` +
            `stand-in breakStrain 0.3 with breakable on: ${dflt.brokenEdges} torn`)
    }, 120_000)


})

describe('DamageLattice snapshot, restore and regional repair', () => {
    const dented = () => {
        const L = new DamageLattice(lattice)
        wall(CAR_MASS * 16)(L)
        settle(L)
        return L
    }
    const arrays = (L: DamageLattice) => {
        const s = L.snapshot()
        return [s.positions, s.restLength, s.plasticStrain, s.edgeActive, s.restVolume6, s.hardeningCompression, s.hardeningTension,
            s.crush, s.compressionTensor, s.tetCompacted].map(a => Array.from(a))
    }

    test('a snapshot restored into a fresh lattice is the same state, bit for bit', () => {
        const L = dented()
        expect(L.asleep).toBe(true)
        expect(maxDisplacement(L)).toBeGreaterThan(0.05)
        const s = L.snapshot()
        const F = new DamageLattice(lattice)
        F.restore(s)
        expect(F.asleep).toBe(true)
        expect(arrays(F)).toEqual(arrays(L))
        expect(F.brokenEdges).toBe(L.brokenEdges)
        // a structured clone (a save) restores the same
        const G = new DamageLattice(lattice)
        G.restore(structuredClone(s))
        expect(arrays(G)).toEqual(arrays(L))
    })

    test('crash, snapshot, restore, crash again: the same as without the restore', () => {
        const a = dented(), b = dented()
        const c = new DamageLattice(lattice)
        c.restore(b.snapshot())
        side(CAR_MASS * 10)(a); settle(a)
        side(CAR_MASS * 10)(c); settle(c)
        expect(hashPositions(c.positions)).toBe(hashPositions(a.positions))
    })

    test('restore refuses the state of another lattice (the same counts, another shape)', () => {
        const s = dented().snapshot()
        // one rest coordinate 1 cm off
        const moved = {...lattice, restPos: Float32Array.from(lattice.restPos, (v, i) => i === 0 ? v + 0.01 : v)}
        expect(() => new DamageLattice(moved).restore(s)).toThrow(/another lattice/)
    })

    test('repairRegion: the nose undented, the rest untouched, and it stays as repaired when woken', () => {
        const L = dented()
        side(CAR_MASS * 10)(L); settle(L)
        const before = L.snapshot()
        const nose = isNose(lattice)
        const sideDent = maxDisplacement(L, i => lattice.restPos[3 * i] < -0.6 && Math.abs(lattice.restPos[3 * i + 2] - 0.1) < 0.3)
        expect(maxDisplacement(L, nose)).toBeGreaterThan(0.05)
        expect(sideDent).toBeGreaterThan(0.02)
        // a sphere around the nose, clear of the side hit
        const n = L.repairRegion({x: 0, y: 0.6, z: 2.1}, 0.9)
        expect(n).toBeGreaterThan(0)
        const inside = (i: number) => Math.hypot(lattice.restPos[3 * i], lattice.restPos[3 * i + 1] - 0.6, lattice.restPos[3 * i + 2] - 2.1) <= 0.9
        expect(maxDisplacement(L, inside)).toBeLessThan(1e-9)
        // outside the sphere: as before
        for (let i = 0; i < L.numNodes; i++) if (!inside(i)) expect(L.positions[3 * i + 1]).toBe(before.positions[3 * i + 1])
        expect(maxDisplacement(L, i => lattice.restPos[3 * i] < -0.6 && Math.abs(lattice.restPos[3 * i + 2] - 0.1) < 0.3)).toBe(sideDent)
        // woken, it doesn't spring back (the seam carries no strain): it moves no more than the same lattice woken
        // without the repair (the solver's residual strain), and the repaired nodes stay at rest
        const moves = (M: DamageLattice) => {
            const at = Float64Array.from(M.positions)
            M.wake()
            settle(M)
            let m = 0
            for (let i = 0; i < at.length; i++) m = Math.max(m, Math.abs(M.positions[i] - at[i]))
            return m
        }
        const control = new DamageLattice(lattice)
        control.restore(before)
        const residual = moves(control), moved = moves(L)
        info('repair', `woken after: ${cm(moved)}, without the repair: ${cm(residual)} (the side dent's residual strain)`)
        expect(moved).toBeLessThan(residual + 1e-3)
        // the repaired nose holds its shape: no spring back toward the dent (it was over 5 cm), elastic strain only
        // (the settling side pulls the seam a few mm)
        expect(maxDisplacement(L, inside)).toBeLessThan(0.01)
        let strain = 0
        const ed = lattice.edges
        for (let e = 0; e < L.numEdges; e++) {
            const a = ed[2 * e], b = ed[2 * e + 1]
            if (!inside(a) || !inside(b)) continue
            const P = L.positions, len = Math.hypot(P[3 * a] - P[3 * b], P[3 * a + 1] - P[3 * b + 1], P[3 * a + 2] - P[3 * b + 2])
            strain = Math.max(strain, Math.abs(len / L.restLength[e] - 1))
        }
        expect(strain).toBeLessThan(0.01)
    })

    test('encodeState / decodeState: a compact string, the same state back bit for bit; \'\' undamaged', () => {
        const L = dented()
        const text = L.encodeState()
        const full = L.snapshot()
        let bytes = 0
        for (const a of [full.positions, full.restLength, full.plasticStrain, full.edgeActive, full.restVolume6, full.hardeningCompression,
            full.hardeningTension, full.crush, full.compressionTensor, full.tetCompacted]) bytes += a.byteLength
        info('encoded', `${text.length} characters, the full state ${bytes} bytes`)
        // only what the dent changed: well under the full arrays
        expect(text.length).toBeLessThan(bytes / 2)
        const F = new DamageLattice(lattice)
        F.restore(F.decodeState(text))
        expect(arrays(F)).toEqual(arrays(L))
        expect(F.brokenEdges).toBe(L.brokenEdges)
        expect(new DamageLattice(lattice).encodeState()).toBe('')
        // '' decodes to the undamaged state
        const U = new DamageLattice(lattice)
        U.restore(U.decodeState(''))
        expect(maxDisplacement(U)).toBe(0)
        const moved = {...lattice, restPos: Float32Array.from(lattice.restPos, (v, i) => i === 0 ? v + 0.01 : v)}
        expect(() => new DamageLattice(moved).decodeState(text)).toThrow(/another lattice/)
        expect(() => F.decodeState('not a state')).toThrow(/not an encoded/)
    })

    test('repairRegion with an amount: halfway back', () => {
        const L = dented()
        const nose = isNose(lattice)
        const d0 = maxDisplacement(L, nose)
        L.repairRegion({x: 0, y: 0.6, z: 2.1}, 3, 0.5)
        expect(maxDisplacement(L, nose)).toBeCloseTo(d0 / 2, 6)
    })
})

describe('SpatialHash', () => {
    test('a query returns every object in the cells of its box, each once, also when cells share buckets', () => {
        const r = seededRandom(7)
        let collided = 0
        for (let trial = 0; trial < 400; trial++) {
            // few objects: a small table (2 per object), so the 27 cells of a query share buckets often
            const n = 2 + Math.floor(r() * 6), spacing = 1, pos = new Float64Array(3 * n)
            for (let i = 0; i < 3 * n; i++) pos[i] = (r() - 0.5) * 6
            const hash = new SpatialHash(spacing, n)
            hash.create(pos)
            const q = new Float64Array([(r() - 0.5) * 4, (r() - 0.5) * 4, (r() - 0.5) * 4]), d = 1
            hash.query(q, 0, d)
            const got = Array.from(hash.queryIds.subarray(0, hash.querySize))
            expect(new Set(got).size).toBe(got.length)
            const cells = new Set<number>()
            const c = (v: number) => Math.floor(v / spacing)
            for (let x = c(q[0] - d); x <= c(q[0] + d); x++) for (let y = c(q[1] - d); y <= c(q[1] + d); y++) for (let z = c(q[2] - d); z <= c(q[2] + d); z++) {
                const h = hash.hashCoords(x, y, z)
                if (cells.has(h)) collided++
                cells.add(h)
            }
            for (let i = 0; i < n; i++) {
                const inBox = [0, 1, 2].every(k => c(pos[3 * i + k]) >= c(q[k] - d) && c(pos[3 * i + k]) <= c(q[k] + d))
                if (inBox) expect(got).toContain(i)
            }
        }
        // the case this checks happened
        expect(collided).toBeGreaterThan(0)
    })
})

describe('addIntruder', () => {
    test('a small ball that crosses the shell within its reach is an intruder (its swept path, not where it ends)', () => {
        const L = new DamageLattice(lattice)
        const X = lattice.restPos
        // the front-most node (the nose's outer layer)
        let k = 0
        for (let i = 0; i < lattice.numOuter; i++) if (X[3 * i + 2] > X[3 * k + 2]) k = i
        // a 6 cm ball touching it, driven in along -z: its reach (maxDisplacement + 0.1) ends inside the shell's empty
        // cavity, past both its layers
        const r = 0.06
        const ball = {kind: 'ball' as const, center: {x: X[3 * k], y: X[3 * k + 1], z: X[3 * k + 2] + r - 0.005}, radius: r}
        expect(L.addIntruder(ball, {x: 0, y: 0, z: -8000}, 10)).toBe(true)
        for (let i = 0; i < 600 && !L.asleep; i++) L.step(1 / 120)
        let dent = 0
        for (let i = 0; i < L.numNodes; i++) dent = Math.max(dent, L.displacement(i))
        expect(dent).toBeGreaterThan(0.02)
    })
})

describe('obstacle shapes', () => {
    test('a node at a ball\'s centre or on a cylinder\'s axis is inside it and is pushed out', () => {
        const X = lattice.restPos
        // the front-most node (the nose's outer layer)
        let k = 0
        for (let i = 0; i < lattice.numOuter; i++) if (X[3 * i + 2] > X[3 * k + 2]) k = i
        const at = {x: X[3 * k], y: X[3 * k + 1], z: X[3 * k + 2]}, r = 0.03
        const shapes = [
            {kind: 'ball' as const, center: at, radius: r},
            {kind: 'cylinder' as const, center: at, axis: {x: 0, y: 1, z: 0}, halfHeight: 0.1, radius: r},
        ]
        for (const sh of shapes) {
            const L = new DamageLattice(lattice)
            L.wake()
            L.pressObstacle(1, sh, {crushing: true})
            L.step(1 / 120)
            const p = L.positions
            // its distance from the centre (the ball) or the axis (the cylinder, along y)
            const dx = p[3 * k] - at.x, dy = sh.kind === 'ball' ? p[3 * k + 1] - at.y : 0, dz = p[3 * k + 2] - at.z
            expect(Math.hypot(dx, dy, dz), sh.kind).toBeGreaterThan(r - 0.002)
        }
    })
})

describe('rigid blocks', () => {
    test('a block reaching into the shell at rest moves nothing while nothing hits the car (the nodes inside it at rest are left alone)', () => {
        // a box from the middle of the nose up through its top layers: some nodes are inside it at rest
        const block = {name: 'engine', center: {x: 0, y: 0.8, z: 1.6}, half: {x: 0.4, y: 0.25, z: 0.3}}
        const lat = buildShellLattice({...standInBody().lattice, blocks: [block]})
        const X = lat.restPos
        let insideAtRest = 0
        for (let i = 0; i < lat.numNodes; i++) if (Math.abs(X[3 * i] - block.center.x) < block.half.x && Math.abs(X[3 * i + 1] - block.center.y) < block.half.y && Math.abs(X[3 * i + 2] - block.center.z) < block.half.z) insideAtRest++
        expect(insideAtRest).toBeGreaterThan(0)
        const L = new DamageLattice(lat)
        L.wake()
        for (let i = 0; i < 60; i++) L.step(1 / 120)
        let moved = 0
        for (let i = 0; i < 3 * lat.numNodes; i++) moved = Math.max(moved, Math.abs(L.positions[i] - X[i]))
        expect(moved).toBeLessThan(1e-6)
    })
})

describe('body descriptions', () => {
    test('fitBody gives data: no key set to undefined (endLift only when the description has one), the same after a JSON round trip', () => {
        const fitted = fitBody(STAND_IN_BODY, {length: 5, width: 1.8, height: 1.4})
        expect('endLift' in fitted).toBe(false)
        expect(JSON.parse(JSON.stringify(fitted))).toEqual(fitted)
        expect(fitBody({...STAND_IN_BODY, endLift: 0.1}, {length: 4.2, width: 1.7, height: 2 * 1.3}).endLift).toBeCloseTo(0.2, 12)
    })
})

describe('settings relative to the body\'s mass and size', () => {
    const rest = (L: DamageLattice) => { for (let i = 0; i < 360 && !(i > 10 && L.asleep); i++) L.step(1 / 120) }
    /** A hit on the nose that changes the lattice's speed by `dv` (m/s) once the impactTransfer share is taken. */
    const hit = (L: DamageLattice, dv: number) => {
        const nose = {x: 0, y: 0.6, z: 2.1}
        L.applyImpact(nose, {x: 0, y: 0, z: -dv * L.lattice.totalMass / L.options.impactTransfer}, 0.3)
        rest(L)
        return maxDisplacement(L)
    }

    test('the rigid impact\'s deadband is a speed change: under it nothing dents at a sixth, one or ten times the stand-in\'s mass; over it all dent', () => {
        const dents = [1 / 6, 1, 10].map(k => {
            const lat = buildShellLattice(standInBody({totalMass: 800 * k}).lattice)
            expect(new DamageLattice(lat).minImpulse).toBeCloseTo(600 * k, 9)
            return {k, tap: hit(new DamageLattice(lat), 0.5), crash: hit(new DamageLattice(lat), 2)}
        })
        // a tap that doesn't dent the car (0.5 m/s, under its 0.75) dents neither the light body nor the heavy one (with
        // the old absolute 600 N s, the heavy one's tap was 7x over it)
        for (const d of dents) expect(d.tap, `tap at ${d.k}`).toBe(0)
        // a hit that dents the car dents both (the light one's was under 600 N s: no dent at all). The heavy one dents
        // deeper: the same structure takes ten times the energy (measured 3.5, 6.5 and 30.6 cm)
        for (const d of dents) expect(d.crash, `crash at ${d.k}`).toBeGreaterThan(0.02)
        expect(dents[2].crash / dents[1].crash).toBeLessThan(6)
        expect(dents[0].crash / dents[1].crash).toBeGreaterThan(0.25)
    })

    test('the backstop is a share of the body\'s length: a 2 m body crushed by a wall stops at 0.4 m, the stand-in at 0.85 m', () => {
        const crushed = (len: number) => {
            const s = len / 4.2
            const d = fitBody(STAND_IN_BODY, {length: len, width: 1.7 * s, height: 1.3 * s}), cage = bodyCage(d)
            // (spacing and thickness with the size: at the stand-in's 0.25 m a body this small does not build)
            const L = new DamageLattice(buildShellLattice(bodyLattice(d, cage.beams, cage.keyPoints, {totalMass: 800 * s ** 3, spacing: 0.25 * s, thickness: 0.08 * s}).lattice))
            expect(L.lattice.length).toBeCloseTo(len, 3)
            expect(L.maxDisplacement).toBeCloseTo(0.85 * len / 4.2, 3)
            // a wall pressed 1 m into the nose at 1.2 m/s (its normal towards the car, -z)
            const plane = (z: number) => ({kind: 'plane' as const, point: {x: 0, y: 0, z}, normal: {x: 0, y: 0, z: -1}})
            L.wake()
            for (let i = 0; i < 100; i++) {
                L.pressObstacle(1, plane(len / 2 - 0.01 * (i + 1)), {from: plane(len / 2 - 0.01 * i), crushing: true})
                L.step(1 / 120)
            }
            return maxDisplacement(L)
        }
        // (with the old absolute 0.85 m, the 2 m body's front crushed 0.85 m, 42 % of it)
        for (const len of [2, 4.2]) {
            const dent = crushed(len), backstop = 0.85 * len / 4.2
            expect(dent, `${len} m`).toBeLessThanOrEqual(backstop + 1e-6)
            expect(dent, `${len} m`).toBeGreaterThan(backstop - 0.01)
        }
    })
})
