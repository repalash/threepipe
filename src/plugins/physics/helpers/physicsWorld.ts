import {Object3D, Vector3} from 'three'
import type {UiObjectConfig} from 'uiconfig.js'
import type {IObject3D} from '../../../core'
import type {ThreeViewer} from '../../../viewer'
import {EntityComponentPlugin} from '../../extras/EntityComponentPlugin'
import {PhysicsWorldComponent} from '../components/PhysicsWorldComponent'
import type {V3Like} from '../types'

const warned = new WeakSet<object>()

/**
 * The scene's physics world settings: the first {@link PhysicsWorldComponent} of the viewer's EntityComponentPlugin
 * (a second one is warned about once and ignored), or null.
 */
export function getPhysicsWorld(viewer: ThreeViewer | undefined | null): PhysicsWorldComponent | null {
    const worlds = viewer?.getPlugin(EntityComponentPlugin)?.getComponentsOfType(PhysicsWorldComponent)
    if (!worlds?.length) return null
    if (worlds.length > 1 && !warned.has(worlds[1])) {
        warned.add(worlds[1])
        console.warn('PhysicsWorldComponent: the scene has more than one: the first is used', worlds.map(w => w.object))
    }
    return worlds[0]
}

/** The scene's {@link PhysicsWorldComponent}, made on a new "Physics World" object under the model root when it has none. */
export function ensurePhysicsWorld(viewer: ThreeViewer | undefined | null): PhysicsWorldComponent | null {
    const world = getPhysicsWorld(viewer)
    if (world || !viewer) return world
    const ecp = viewer.getPlugin(EntityComponentPlugin)
    if (!ecp) return null
    const object = new Object3D() as IObject3D
    object.name = 'Physics World'
    viewer.scene.addObject(object)
    return ecp.addComponent(object, PhysicsWorldComponent).component as PhysicsWorldComponent
}

type NumberKey = 'stepRate' | 'maxStepsPerFrame' | 'lengthUnitsPerMeter'
type Values = Omit<typeof PhysicsWorldComponent.Defaults, 'gravity'> & {gravity: readonly number[]}

/**
 * A physics plugin's world settings (`gravity`, `stepRate`, `maxStepsPerFrame`, `budget`, `lengthUnitsPerMeter`) as
 * accessors on the scene's {@link PhysicsWorldComponent}: read from it (its defaults without one), written to it (made
 * when the scene has none, see {@link ensurePhysicsWorld}). Values set before the plugin has a viewer are kept and
 * written at {@link flush}. `gravity` is a frozen vector: assign a new one to change it.
 */
export class PhysicsWorldSettings {
    private _pending: Partial<Values> | null = null
    private _gravityOf: readonly number[] | null = null
    private _gravity = new Vector3()

    /**
     * @param _viewer - the plugin's viewer, when it has one
     * @param _changed - called after a value was set (the plugin applies the settings)
     */
    constructor(private readonly _viewer: () => ThreeViewer | undefined, private readonly _changed: () => void) {}

    /** The scene's world component, if it has one. */
    get component() {
        return getPhysicsWorld(this._viewer())
    }

    private _get<K extends keyof Values>(key: K): Values[K] {
        const w = this.component
        return (w ? w[key] : this._pending?.[key] ?? PhysicsWorldComponent.Defaults[key]) as Values[K]
    }

    private _set<K extends keyof Values>(key: K, value: Values[K]) {
        const viewer = this._viewer()
        const w = viewer ? ensurePhysicsWorld(viewer) : null
        if (w) (w as unknown as Record<string, unknown>)[key] = key === 'gravity' ? [...value as readonly number[]] : value
        else (this._pending ??= {})[key] = value
        this._changed()
    }

    get gravity(): Vector3 {
        const g = this._get('gravity')
        if (g !== this._gravityOf) {
            this._gravityOf = g
            this._gravity = Object.freeze(new Vector3(g[0] ?? 0, g[1] ?? 0, g[2] ?? 0)) as Vector3
        }
        return this._gravity
    }
    set gravity(v: V3Like) { this._set('gravity', [v.x, v.y, v.z]) }

    get stepRate() { return this._get('stepRate') }
    set stepRate(v: number) { this._set('stepRate', v) }
    get maxStepsPerFrame() { return this._get('maxStepsPerFrame') }
    set maxStepsPerFrame(v: number) { this._set('maxStepsPerFrame', v) }
    get budget() { return this._get('budget') }
    set budget(v: boolean) { this._set('budget', v) }
    get lengthUnitsPerMeter() { return this._get('lengthUnitsPerMeter') }
    set lengthUnitsPerMeter(v: number) { this._set('lengthUnitsPerMeter', v) }

    /** Writes the values set before the plugin had a viewer into the scene's world (for the plugin's onAdded). */
    flush() {
        const p = this._pending
        if (!p || !this._viewer()) return
        this._pending = null
        for (const key of Object.keys(p) as (keyof Values)[]) this._set(key, p[key] as never)
    }

    /** The settings' inputs for the plugin's panel (they edit the scene's world component). */
    readonly uiConfig: UiObjectConfig = {
        type: 'folder',
        label: 'World (saved with the scene)',
        children: [
            ...(['x', 'y', 'z'] as const).map(axis => ({
                type: 'number', label: 'Gravity ' + axis,
                getValue: () => this.gravity[axis],
                setValue: (v: number) => { const g = this.gravity; this.gravity = {x: g.x, y: g.y, z: g.z, [axis]: v} },
            })),
            ...([['stepRate', 'Step rate (Hz)'], ['maxStepsPerFrame', 'Max steps per frame'], ['lengthUnitsPerMeter', 'Length units per metre']] as [NumberKey, string][]).map(([key, label]) => ({
                type: 'number', label,
                getValue: () => this[key],
                setValue: (v: number) => { this[key] = v },
            })),
            {type: 'checkbox', label: 'Frame budget', getValue: () => this.budget, setValue: (v: boolean) => { this.budget = v }},
        ],
    }
}
