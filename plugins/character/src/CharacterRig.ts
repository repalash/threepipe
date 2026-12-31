import {Bone, MathUtils, type Object3D, PropertyBinding, Quaternion, type SkinnedMesh, Vector3} from 'threepipe'

/** One value over the strength of an expression: how a weight of a morph target or a joint goes from 0 to 1 */
export interface CharacterTrack {
    /** As in an `AnimationClip`: `head.morphTargetInfluences[smile]`, `head.morphTargetInfluences` for all, `jaw.quaternion`, `jaw.position`, `jaw.scale` */
    name: string
    times: number[]
    values: number[]
    /** Jumps from one value to the next */
    step?: boolean
}
export interface CharacterExpression {
    name: string
    /** The change from the first value of each track is added to what the others do */
    tracks: CharacterTrack[]
}
/** What a character is made of, by the names of its nodes. Plain data, in `userData.character` of its root object */
export interface CharacterInfo {
    /** The eyeballs. A character looks along its +z, with +y up */
    eyes?: string[]
    /** The node that turns the head: a bone of the neck, or the head */
    head?: string
    expressions?: CharacterExpression[]
    /** The terms of the character, for whoever gets the file */
    license?: string
}

interface Part {expression: number, times: number[], values: number[], step?: boolean, at: number, stride: number}
interface Target {node: Object3D, path: 'morph' | 'position' | 'quaternion' | 'scale', index: number, base: number[], parts: Part[]}
/** `pose`: its rest with the expression of now */
interface Turned {node: Object3D, rest: Quaternion, pose: Quaternion}

const v = new Vector3(), q = new Quaternion(), q1 = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion()
const EYE_YAW = 0.5, EYE_PITCH = 0.3, HEAD_YAW = 0.9, HEAD_PITCH = 0.5

/** The place in the times of a track, and how far to the next one */
function segment({times, step}: Pick<Part, 'times' | 'step'>, t: number): [number, number] {
    const last = times.length - 1
    if (last <= 0 || t <= times[0]) return [0, 0]
    if (t >= times[last]) return [last, 0]
    let i = 0
    while (t >= times[i + 1]) i++
    return [i, step ? 0 : (t - times[i]) / (times[i + 1] - times[i])]
}

/**
 * Moves the face and the eyes of a character. It needs no viewer: {@link CharacterComponent} calls it in one.
 *
 * Expressions add up as in the glTF extension KHR_character_expression: each one adds what differs from its first value.
 */
export class CharacterRig {
    private _targets: Target[] = []
    private _strength: number[] = []
    /** The expressions that {@link _strength} is of */
    private _names: string[] = []
    private _eyes: Turned[] = []
    private _head?: Turned
    /** Where the eyes and the head are turned to now, in radians: yaw, pitch */
    private _look: [number, number][] = []
    private _headLook: [number, number] = [0, 0]
    private _turn = new Quaternion()
    private _target: Vector3 | null = null
    /** How much of the way to what it looks at the head turns: 0 only the eyes, 1 the head all of it */
    headShare = 0

    private static _all = new WeakMap<Object3D, CharacterRig>()
    /** The one of an object: made at the first call, and again when it has another {@link CharacterInfo} */
    static Of(root: Object3D, info: CharacterInfo = root.userData.character): CharacterRig {
        let rig = CharacterRig._all.get(root)
        if (rig?.info !== info) {
            // the new one takes the character as it is for the one at rest
            rig?._relax()
            CharacterRig._all.set(root, rig = new CharacterRig(root, info))
        }
        return rig!
    }

    constructor(readonly root: Object3D, readonly info: CharacterInfo) { this.bind() }

    /** The eyeballs */
    get eyes(): Object3D[] { return this._eyes.map(e => e.node) }

    /** The names of the expressions */
    get expressions() { return (this.info.expressions ?? []).map(e => e.name) }

    /** Takes the character as it is now for the one at rest. {@link change} does it for a character that may have an expression */
    bind() {
        const targets = new Map<string, Target>(), find = (name: string) => PropertyBinding.findNode(this.root, name) as Object3D | undefined
        ;(this.info.expressions ?? []).forEach(({name, tracks}, expression) => {
            for (const {name: path, times, values, step} of tracks) {
                const p = PropertyBinding.parseTrackName(path), node = find(p.nodeName) as SkinnedMesh | undefined
                const stride = values.length / times.length
                const add = (kind: Target['path'], index: number, at: number, base: number[]) => {
                    const key = node!.uuid + kind + index
                    let target = targets.get(key)
                    if (!target) targets.set(key, target = {node: node!, path: kind, index, base, parts: []})
                    target.parts.push({expression, times, values, step, at, stride})
                }
                if (node && p.propertyName === 'morphTargetInfluences' && node.morphTargetInfluences) {
                    const weights = node.morphTargetInfluences
                    if (p.propertyIndex === undefined) weights.forEach((w, i) => i < stride && add('morph', i, i, [w]))
                    else {
                        const i = node.morphTargetDictionary?.[p.propertyIndex] ?? Number(p.propertyIndex)
                        if (weights[i] !== undefined) add('morph', i, 0, [weights[i]])
                    }
                } else if (node && (p.propertyName === 'position' || p.propertyName === 'scale' || p.propertyName === 'quaternion')) {
                    add(p.propertyName, 0, 0, (node[p.propertyName] as Vector3).toArray())
                } else console.warn(`CharacterRig: nothing to move for ${path} of the expression ${name}`)
            }
        })
        // a value that no expression changes is left to others
        this._targets = [...targets.values()].filter(t => t.parts.some(({values, at, stride}) => {
            for (let i = at; i < values.length; i += stride) for (let k = 0; k < (t.path === 'morph' ? 1 : t.base.length); k++) if (values[i + k] !== values[at + k]) return true
            return false
        }))
        // by their names: the list can have another order now
        const before = this._names
        this._names = this.expressions
        this._strength = this._names.map(n => this._strength[before.indexOf(n)] ?? 0)
        const turned = (name?: string) => {
            const node = name === undefined ? undefined : find(name)
            return node && {node, rest: node.quaternion.clone(), pose: node.quaternion.clone()}
        }
        this._eyes = (this.info.eyes ?? []).map(turned).filter(e => !!e)
        this._look = this._eyes.map((_, i) => this._look[i] ?? [0, 0])
        this._head = turned(this.info.head)
    }

    /** Changes the character itself, like its shape or the values in {@link info}: at rest, and with its expression and its look afterwards */
    change(run: () => void) {
        this.rest()
        run()
        this.bind()
        this._express()
        this._pose()
    }

    /** Takes back what it shows. At rest there is nothing to take back, and the shape of now is the one at rest */
    private _relax() {
        if (this._strength.some(s => s) || [this._headLook, ...this._look].flat().some(a => a) || Math.abs(this._turn.w) < 1) this.rest()
    }

    /** Finds the nodes of the character again, after its parts or {@link info} changed. What it shows now stays */
    refresh() {
        this._relax()
        this.bind()
        this._express()
        this._pose()
    }

    /** The strength of each expression now */
    get expression(): Record<string, number> { return Object.fromEntries(this.expressions.map((n, i) => [n, this._strength[i]])) }

    /**
     * Sets expressions by their names, 0 to 1. What is left out stays.
     * @returns whether something changed
     */
    setExpression(values: Record<string, number>): boolean {
        let changed = false
        this.expressions.forEach((name, i) => {
            const to = values[name] === undefined ? this._strength[i] : MathUtils.clamp(values[name], 0, 1)
            changed ||= to !== this._strength[i]
            this._strength[i] = to
        })
        if (changed) this._express()
        return changed
    }

    private _express() {
        let turned = false
        for (const {node, path, index, base, parts} of this._targets) {
            if (path === 'quaternion') {
                q.fromArray(base as any)
                for (const p of parts) {
                    const s = this._strength[p.expression]
                    if (!s) continue
                    const [i, f] = segment(p, s * p.times[p.times.length - 1])
                    q1.fromArray(p.values as any, 4 * i)
                    if (f) q1.slerp(q2.fromArray(p.values as any, 4 * i + 4), f)
                    q.multiply(q2.fromArray(p.values as any).invert()).multiply(q1)
                }
                node.quaternion.copy(q)
                for (const t of [this._head, ...this._eyes]) {
                    if (t?.node !== node) continue
                    t.pose.copy(q)
                    turned = true
                }
                continue
            }
            const now = [...base]
            for (const p of parts) {
                const s = this._strength[p.expression]
                if (!s) continue
                const [i, f] = segment(p, s * p.times[p.times.length - 1])
                for (let k = 0; k < now.length; k++) {
                    const a = p.values[i * p.stride + p.at + k], b = f ? p.values[(i + 1) * p.stride + p.at + k] : a, from = p.values[p.at + k]
                    // sizes multiply
                    if (path === 'scale') now[k] *= from ? (a + f * (b - a)) / from : 1
                    else now[k] += a + f * (b - a) - from
                }
            }
            if (path === 'morph') (node as SkinnedMesh).morphTargetInfluences![index] = now[0]
            else node[path].fromArray(now)
        }
        // where it looks comes on top of an expression that turns the same node
        if (turned) this._pose()
    }

    /** The eyes go to a place in the world, as far as they turn, and the head as {@link headShare} says. `null`: straight ahead */
    lookAt(target: Vector3 | null) {
        this._target = target && (this._target ?? new Vector3()).copy(target)
    }

    /** Turns the head by hand, in degrees: to its left, down and to its shoulder */
    turn(yaw: number, pitch = 0, roll = 0) {
        this._turn.setFromEuler(EULER.set(pitch * MathUtils.DEG2RAD, yaw * MathUtils.DEG2RAD, roll * MathUtils.DEG2RAD, 'YXZ') as any)
        this._pose()
    }

    /**
     * Goes on for `delta` seconds: eyes and head get to where they look in a moment, not at once.
     * @param delta Infinity: at once
     * @returns whether something moved
     */
    update(delta = Infinity): boolean {
        if (!this._eyes.length && !this._head) return false
        let moved = false
        const go = (now: [number, number], yaw: number, pitch: number, speed: number) => {
            const f = 1 - Math.exp(-speed * delta)
            for (const [k, to] of [[0, yaw], [1, pitch]]) {
                if (now[k] === to) continue
                now[k] = Math.abs(to - now[k]) < 1e-4 ? to : now[k] + (to - now[k]) * f
                moved = true
            }
        }
        this.root.updateWorldMatrix(true, false)
        this.root.getWorldQuaternion(q3).invert()
        // where something is for the root, as angles from its +z
        const angles = (from: Object3D, turn?: Quaternion): [number, number] => {
            from.getWorldPosition(v)
            v.subVectors(this._target!, v).applyQuaternion(q3)
            if (turn) v.applyQuaternion(q.copy(turn).invert())
            return [Math.atan2(v.x, v.z), -Math.atan2(v.y, Math.hypot(v.x, v.z))]
        }
        if (this._head) {
            const [yaw, pitch] = this._target && this.headShare ? angles(this._head.node) : [0, 0]
            // what is behind it is not worth a look
            const share = Math.abs(yaw) > 2.4 ? 0 : this.headShare
            go(this._headLook, MathUtils.clamp(yaw * share, -HEAD_YAW, HEAD_YAW), MathUtils.clamp(pitch * share, -HEAD_PITCH, HEAD_PITCH), 6)
        }
        const turned = this._headTurn(new Quaternion())
        this._eyes.forEach(({node}, i) => {
            node.parent?.updateWorldMatrix(true, false)
            const [yaw, pitch] = this._target ? angles(node, turned) : [0, 0]
            go(this._look[i], MathUtils.clamp(yaw, -EYE_YAW, EYE_YAW), MathUtils.clamp(pitch, -EYE_PITCH, EYE_PITCH), 25)
        })
        if (moved) this._pose()
        return moved
    }

    /** How the head is turned, for the root */
    private _headTurn(to: Quaternion) {
        return to.setFromEuler(EULER.set(this._headLook[1], this._headLook[0], 0, 'YXZ') as any).multiply(this._turn)
    }

    /** Turns a node by a turn in the space of the root, from its rest and its expression */
    private _apply({node, pose}: Turned, turn: Quaternion) {
        // between the root and the node, without where it looks: the head itself does not count twice, as eyes are its children
        q1.identity()
        for (let p = node.parent; p && p !== this.root; p = p.parent) q1.premultiply(p === this._head?.node ? this._head.pose : p.quaternion)
        node.quaternion.copy(q1).invert().multiply(turn).multiply(q1).multiply(pose)
        node.updateMatrixWorld(true)
    }

    private _pose() {
        if (this._head) this._apply(this._head, this._headTurn(q))
        this._eyes.forEach((eye, i) => this._apply(eye, q.setFromEuler(EULER.set(this._look[i][1], this._look[i][0], 0, 'YXZ') as any)))
    }

    /** Puts the character at rest for good: no expression, and it looks and turns nowhere */
    reset() {
        this.rest()
        this._strength = this._strength.map(() => 0)
        this._look = this._look.map(() => [0, 0])
        this._headLook = [0, 0]
        this._turn.identity()
        this._target = null
    }

    /** Puts the character at rest, until the function that it returns is called. To save it: how it looks now is no part of its shape */
    rest(): () => void {
        const strength = this._strength, turned = [this._head, ...this._eyes].filter(t => !!t).map(t => ({...t, now: t.node.quaternion.clone()}))
        this._strength = strength.map(() => 0)
        this._express()
        this._strength = strength
        for (const {node, rest} of turned) node.quaternion.copy(rest)
        return () => {
            this._express()
            for (const {node, now} of turned) node.quaternion.copy(now)
        }
    }
}
const EULER = new Bone().rotation.clone()
