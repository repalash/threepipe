import {Quaternion, Vector3} from 'threepipe'
import {extent, type Pose, poseOf} from './motion.js'

// What breaks, falls: worked out by a physics engine (Rapier) before it is shown, and kept as a track of sixty places a
// second, so that it can be played, stopped and shown again just the same.

export interface Fallen {pose: Pose, track: Float32Array, /** when it hits something hard: seconds, and how fast */ hits: [t: number, speed: number][], /** the block it was, or was a part of */ of: number}

type Rapier = typeof import('@dimforge/rapier3d-compat').default
let engine: Promise<Rapier> | undefined
/** the engine, loaded once */
export const physics = async(): Promise<Rapier> => engine ??= import('@dimforge/rapier3d-compat').then(async o => { await o.default.init(); return o.default })

const RATE = 60, STEPS = 2

/**
 * `standing` stays; each of `gone` goes at its moment (`when`, seconds): a pile of blocks tips over its foot as one, and comes
 * apart as it falls. One low on the ground, with nowhere to fall to, cracks where it lies.
 */
export async function fall(standing: readonly Pose[], gone: readonly Pose[], when: readonly number[], seconds: number): Promise<Fallen[]> {
    const R = await physics(), world = new R.World({x: 0, y: -9.81, z: 0})
    world.timestep = 1 / RATE / STEPS
    const box = (o: Pose, slack: number) => R.ColliderDesc.cuboid(Math.max(0.01, o.s.x / 2 - slack), Math.max(0.01, o.s.y / 2 - slack), Math.max(0.01, o.s.z / 2 - slack)).setFriction(0.75).setRestitution(0.06).setDensity(2.4)
    world.createCollider(R.ColliderDesc.cuboid(80, 1, 80).setTranslation(0, -1, 0).setFriction(0.9).setRestitution(0.02))
    for (const o of standing) world.createCollider(box(o, 0.004).setTranslation(o.p.x, o.p.y, o.p.z).setRotation(o.q))
    let seed = 7
    const r = () => (seed = seed * 16807 % 2147483647) / 2147483647
    interface One {o: Pose, of: number, start: number, body: InstanceType<Rapier['RigidBody']>, v: Vector3, w: Vector3, track: Float32Array, hits: [number, number][], down: number}
    const all: One[] = [], frames = Math.round(seconds * RATE) + 1
    const add = (o: Pose, of: number, start: number, v: Vector3, w: Vector3) => {
        const body = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(o.p.x, o.p.y, o.p.z).setRotation(o.q).setAngularDamping(0.35).setLinearDamping(0.03).setCcdEnabled(true))
        world.createCollider(box(o, 0.012), body)
        all.push({o, of, start, body, v, w, track: new Float32Array(frames * 7), hits: [], down: 0})
    }
    // what stands on each other goes together: a pile, from its lowest block up
    const half = gone.map(o => extent(o)), foot = (i: number) => gone[i].p.y - half[i].y, piles: number[][] = []
    for (const i of gone.map((_, k) => k).sort((a, b) => foot(a) - foot(b))) {
        const pile = piles.find(l => l.some(j => Math.abs(foot(i) - gone[j].p.y - half[j].y) < 0.12 && Math.abs(gone[i].p.x - gone[j].p.x) < 0.3 && Math.abs(gone[i].p.z - gone[j].p.z) < 0.3))
        if (pile) pile.push(i); else piles.push([i])
    }
    for (const pile of piles) {
        const low = pile[0], start = Math.min(...pile.map(i => when[i])), at = gone[low].p, way = new Vector3(at.x + (r() - 0.5) * 5, 0, at.z + 1 + (r() - 0.5) * 5).normalize()
        const high = Math.max(...pile.map(i => gone[i].p.y + half[i].y)) - foot(low), wide = 2 * Math.min(half[low].x, half[low].z)
        if (foot(low) < 0.75 && high < 0.8) {
            // low on the ground, with nowhere to fall to: it cracks where it lies, a stone into two by two by its length
            for (const i of pile) {
                const o = gone[i], n = Math.max(2, Math.min(4, Math.round(o.s.x / 0.35))), s = new Vector3(o.s.x / n, Math.max(0.08, o.s.y / 2), o.s.z / 2)
                for (let x = 0; x < n; x++) for (let y = 0; y < 2; y++) for (let z = 0; z < 2; z++) {
                    const p = new Vector3((x + 0.5) * s.x - o.s.x / 2, (y + 0.5) * s.y - o.s.y / 2, (z + 0.5) * s.z - o.s.z / 2).applyQuaternion(o.q).add(o.p)
                    add(poseOf(p, o.q.clone().multiply(new Quaternion().setFromAxisAngle(up, (r() - 0.5) * 0.3)), s.clone().multiplyScalar(0.7 + r() * 0.24)), i, start + r() * 0.12, new Vector3((r() - 0.5) * 1.2 + way.x * 0.5, r() * 0.5, (r() - 0.5) * 1.2 + way.z * 0.5), new Vector3())
                }
            }
            continue
        }
        // it tips over its edge: turning just fast enough to get past the point where it stands on that edge
        const lift = Math.hypot(high / 2, wide / 2) - high / 2, turn = 1.16 * Math.sqrt(2 * 9.81 * lift / ((high * high + wide * wide) / 3)), spin = new Vector3(way.z, 0, -way.x).multiplyScalar(turn), edge = at.clone().addScaledVector(way, wide / 2).setY(foot(low))
        for (const i of pile) add(gone[i], i, start, spin.clone().cross(gone[i].p.clone().sub(edge)), spin)
    }
    for (let f = 0; f < frames; f++) {
        const t = f / RATE
        for (const b of all) {
            const p = b.body.translation(), q = b.body.rotation()
            b.track.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w], f * 7)
            if (b.body.isFixed()) {
                if (t < b.start) continue
                b.body.setBodyType(R.RigidBodyType.Dynamic, true)
                b.body.setLinvel(b.v, true)
                b.body.setAngvel(b.w, true)
                continue
            }
            const v = b.body.linvel(), speed = Math.hypot(v.x, v.y, v.z)
            if (b.down - speed > 1.4) b.hits.push([t, b.down])
            b.down = speed
        }
        for (let k = 0; k < STEPS; k++) world.step()
    }
    world.free()
    return all.map(({o, track, hits, of}) => ({pose: o, track, hits, of}))
}
const up = new Vector3(0, 1, 0)
