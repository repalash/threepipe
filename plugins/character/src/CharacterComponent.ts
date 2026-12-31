import {type ComponentDefn, type ComponentJSON, type IObject3D, literalStrings, MathUtils, Object3DComponent, type UiObjectConfig, Vector3, type ViewerEventMap} from 'threepipe'
import {type CharacterInfo, CharacterRig} from './CharacterRig'

const place = new Vector3()

/**
 * A character in a scene: its expressions, where it looks, and that it blinks. On an object with `userData.character`
 * ({@link CharacterInfo}), where CharacterPlugin adds it. It is saved with the object, and works while the scene is edited too.
 */
export class CharacterComponent extends Object3DComponent {
    static ComponentType = 'CharacterComponent'
    static StateProperties: ComponentDefn['StateProperties'] = [
        {key: 'gaze', label: 'Look', type: literalStrings(['ahead', 'camera'])},
        {key: 'headShare', label: 'Head turns too', uiConfig: {type: 'slider', bounds: [0, 1]}},
        {key: 'blinking', label: 'Blinks'},
    ]

    /** What it looks at, when nothing else is set with {@link lookAt} */
    gaze: 'ahead' | 'camera' = 'ahead'
    /** How much of the way to what it looks at the head turns: 0 only the eyes */
    headShare = 0
    /** Blinks now and then, with the expression `blink`. A picture that refines while nothing moves starts again with each one */
    blinking = false

    rig?: CharacterRig
    private _target: Vector3 | {getWorldPosition(v: Vector3): Vector3} | null | undefined
    private _wanted: Record<string, number> = {}
    private _wait = 2
    private _drives = false
    private _blink = -1

    init(object: IObject3D, state: ComponentJSON['state']) {
        super.init(object, state)
        this.refresh()
        const saved = state?.expression as Record<string, number> | undefined
        if (saved) this.setExpression(saved)
        this.uiConfig?.children?.unshift(() => this._sliders())
    }

    /** Reads the character again, after its parts or its description changed. When its shape changed, it has to be at rest */
    refresh() {
        const info = this.object.userData.character as CharacterInfo | undefined
        const last = this.rig
        this.rig = info ? CharacterRig.Of(this.object as any, info) : undefined
        // the same description, but maybe other nodes or other values in it
        if (this.rig && this.rig === last) this.rig.refresh()
        if (this.rig?.setExpression(this._wanted)) this._dirty()
    }

    /** The names of its expressions */
    get expressions(): string[] { return this.rig?.expressions ?? [] }
    /** The strength of each expression */
    get expression(): Record<string, number> { return {...this.rig?.expression, ...this._wanted} }

    /** Sets expressions, 0 to 1, like `{smile: 0.6}`. What is left out stays */
    setExpression(values: Record<string, number>) {
        for (const name in values) if (!this.expressions.includes(name)) console.warn(`CharacterComponent: no expression ${name}. There are: ${this.expressions.join(', ')}`)
        Object.assign(this._wanted, values)
        this.stateRef.expression = {...this._wanted}
        if (this.rig?.setExpression(values)) this._dirty()
    }

    /** Looks at a place in the world or at an object, and goes on doing so. `null`: straight ahead, `undefined`: what {@link gaze} says */
    lookAt(target: Vector3 | {getWorldPosition(v: Vector3): Vector3} | null | undefined) {
        this._target = target
    }

    /** Turns the head, in degrees: to its left, down and to its shoulder */
    turn(yaw: number, pitch = 0, roll = 0) {
        this.rig?.turn(yaw, pitch, roll)
        this._dirty()
    }

    preFrame({deltaTime}: ViewerEventMap['preFrame']) {
        const {rig} = this
        if (!rig) return false
        const seconds = Math.min(0.1, (deltaTime ?? 16) / 1000), target = this._target === undefined && this.gaze === 'camera' ? this.ctx.viewer.scene.mainCamera : this._target
        // until someone says where to look, whoever has the rig can
        if (target !== undefined || this._drives) rig.headShare = this.headShare
        if (target !== undefined || this._drives) rig.lookAt(target ? (target as Vector3).isVector3 ? target as Vector3 : (target as IObject3D).getWorldPosition(place) : null)
        this._drives = target !== undefined
        let moved = rig.update(seconds)
        const open = this._wanted.blink ?? 0
        if (this.blinking && this._blink < 0 && (this._wait -= seconds) < 0) this._blink = 0
        if (this._blink >= 0) {
            // down in 0.08 s, up in 0.17 s
            const t = this._blink += seconds, shut = t < 0.08 ? t / 0.08 : 1 - MathUtils.smoothstep(t, 0.1, 0.27)
            if (t > 0.27) {
                this._blink = -1
                this._wait = 1.5 + 5 * Math.random()
            }
            moved = rig.setExpression({blink: this._blink < 0 ? open : Math.max(open, shut)}) || moved
        }
        return moved
    }

    private _dirty() { this.object.setDirty?.({change: 'character', source: 'CharacterComponent', refreshScene: false}) }

    private _sliders(): UiObjectConfig[] {
        return this.expressions.map(name => ({
            type: 'slider', label: name, bounds: [0, 1], stepSize: 0.01,
            getValue: () => this._wanted[name] ?? 0, setValue: (v: number) => this.setExpression({[name]: v}),
        }))
    }

    destroy() {
        this.rig?.reset()
        this.rig = undefined
        return super.destroy()
    }
}
