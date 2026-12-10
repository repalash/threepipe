import {copyPhysicsSettings, getPhysicsPlugin, IPhysicsPlugin, ThreeViewer, UiObjectConfig} from 'threepipe'
import {RapierPhysicsPlugin} from '@threepipe/rapier/plugin'
import {CannonPhysicsPlugin} from '@threepipe/cannon'
// your own engine modules: the plugins never import them
import RAPIER from '@dimforge/rapier3d-compat'
import * as CANNON from '@threepipe/cannon-es'

export type PhysicsEngineName = 'rapier' | 'cannon'
export type EnginePlugin = (RapierPhysicsPlugin | CannonPhysicsPlugin) & IPhysicsPlugin

/**
 * The physics engine of an example, switched live from the card: the current engine plugin is removed (the bodies go,
 * the objects get their poses from the start back) and the other one added (it builds the same components). `?engine=`
 * in the URL picks the first one.
 */
export interface PhysicsEngines {
    engine: PhysicsEngineName
    readonly plugin: EnginePlugin
    /** Removes the current engine plugin and adds the named one. */
    use(engine: PhysicsEngineName): EnginePlugin
    /** Runs the physics now without rendering (a scene settled before its first frame, the test screenshots). */
    simulate(seconds: number): void
    /** The physics time of a frame (ms, smoothed) and the bodies in the world, for the card. */
    readonly stats: {engine: string, frameMs: string, bodies: number, awake: number}
    /** The engine dropdown and the stats rows, for the example card. */
    actions(): UiObjectConfig[]
    /** Called with the new plugin after each switch (and once at the start). */
    readonly onChange: ((plugin: EnginePlugin) => void)[]
}

/**
 * Loads both engines and adds the first one. `configure` sets up each new plugin (debug view, solver settings).
 */
export async function physicsEngines(viewer: ThreeViewer, configure?: (plugin: EnginePlugin) => void): Promise<PhysicsEngines> {
    // the -compat builds load their WebAssembly in init()
    await RAPIER.init()
    const param = new URLSearchParams(location.search).get('engine')
    let ms = 0
    const stats = {engine: '', frameMs: '0.00', bodies: 0, awake: 0}
    const make = (engine: PhysicsEngineName): EnginePlugin => engine === 'cannon' ? new CannonPhysicsPlugin(CANNON) : new RapierPhysicsPlugin(RAPIER)
    const engines: PhysicsEngines = {
        engine: param === 'cannon' ? 'cannon' : 'rapier',
        plugin: null as unknown as EnginePlugin,
        onChange: [],
        stats,
        use(engine) {
            const old = getPhysicsPlugin(viewer) as EnginePlugin | undefined
            if (old && old === engines.plugin && engines.engine === engine) return old
            const next = make(engine)
            // gravity, the step rate and the other settings every engine has go on with the new one
            if (old) {
                copyPhysicsSettings(old, next)
                viewer.removePluginSync(old)
            }
            const plugin = viewer.addPluginSync(next)
            ;(engines as {plugin: EnginePlugin}).plugin = plugin
            engines.engine = engine
            stats.engine = plugin.capabilities.engine
            configure?.(plugin)
            for (const f of engines.onChange) f(plugin)
            viewer.setDirty()
            return plugin
        },
        simulate(seconds) {
            engines.plugin.simulate(seconds)
        },
        actions() {
            return [{
                type: 'dropdown',
                label: 'Engine',
                property: [engines, 'engine'],
                children: [{label: 'Rapier', value: 'rapier'}, {label: 'cannon-es', value: 'cannon'}],
                onChange: () => {
                    // the dropdown wrote engines.engine: switch to it
                    const name = engines.engine
                    engines.engine = engines.plugin.capabilities.engine === 'rapier' ? 'rapier' : 'cannon'
                    engines.use(name)
                },
            }, {
                type: 'monitor', label: 'Physics (ms / frame)', property: [stats, 'frameMs'],
            }, {
                type: 'monitor', label: 'Bodies', property: [stats, 'bodies'],
            }]
        },
    }
    engines.use(engines.engine)
    viewer.addEventListener('postFrame', () => {
        const p = engines.plugin
        if (!p) return
        ms += (p.frameTimeMs - ms) * 0.1
        stats.frameMs = ms.toFixed(2)
        stats.bodies = p.bodyCount
        stats.awake = p.awake
    })
    return engines
}
