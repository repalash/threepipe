import type {IPhysicsPlugin} from '../types'

/** The settings every physics plugin has (besides `gravity`), see {@link copyPhysicsSettings}. */
export const physicsSettingKeys = ['running', 'stepRate', 'maxStepsPerFrame', 'budget', 'lengthUnitsPerMeter', 'timeSource'] as const

/**
 * Copies the settings every physics plugin has (gravity, the step rate, the step cap, the budget, the length unit, the
 * time source, running) from one plugin to another: an engine switch keeps them (remove the old plugin after, add the new
 * one before or after). Each engine's own settings (solver iterations, the debug view...) stay its own.
 */
export function copyPhysicsSettings(from: IPhysicsPlugin, to: IPhysicsPlugin) {
    to.gravity.copy(from.gravity)
    const t = to as unknown as Record<string, unknown>, f = from as unknown as Record<string, unknown>
    for (const key of physicsSettingKeys) t[key] = f[key]
}
