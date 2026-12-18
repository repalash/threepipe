/**
 * A tone curve added to {@link TonemapPlugin} with {@link TonemapPlugin.RegisterToneMapping}.
 */
export interface TonemapCurve {
    /**
     * Label in the Mode dropdown.
     */
    name: string
    /**
     * GLSL that defines {@link functionName}, `vec3 <functionName>(vec3 color)`: linear colour in, linear display colour
     * out (the screen pass encodes it to the output colour space after). The uniform `toneMappingExposure` (the plugin's
     * exposure) is declared; the curve applies it.
     */
    glsl: string
    functionName: string
}

const curves = new Map<number, TonemapCurve>()

/**
 * The tone curves added with {@link registerToneMapping}, by id (the value of `TonemapPlugin.toneMapping`).
 */
export const registeredToneMappings: ReadonlyMap<number, TonemapCurve> = curves

/**
 * Adds a tone curve, see {@link TonemapPlugin.RegisterToneMapping}.
 */
export function registerToneMapping(id: number, curve: TonemapCurve) {
    if (!(id >= 1000)) throw new Error('TonemapPlugin: a registered tone mapping needs an id of 1000 or more, ' + id)
    const old = curves.get(id)
    if (old && old !== curve && old.glsl !== curve.glsl) console.warn('TonemapPlugin: tone mapping', id, 'is registered again, replacing', old.name, 'with', curve.name)
    curves.set(id, curve)
}
