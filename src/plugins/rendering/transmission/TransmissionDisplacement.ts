import {Material, Matrix3, Object3D, ShaderMaterial, Texture} from 'three'

// The displacement map (three's displacementmap chunks) in the glass passes: the override materials draw it as the
// material of each object, the bounds of an object are grown by its reach.

/**
 * The uniforms of the displacement of a shared override material ({@link compileDisplacement}, {@link copyDisplacement}).
 */
export function displacementUniforms() {
    return {
        displacementMap: {value: null as Texture | null},
        displacementScale: {value: 1},
        displacementBias: {value: 0},
        displacementMapTransform: {value: new Matrix3()},
    }
}

/**
 * Compiles the displacement map into a shared override `material` when a material drawn (`draws`) in the render of
 * `objects` has one (the objects without one are drawn with a scale of 0, {@link copyDisplacement}), so the program is
 * not switched per object. Its uv is `uv` (texture channel 0), as in the G-buffer's material. `material` needs
 * {@link displacementUniforms}, and displacementmap_pars_vertex, uv_pars_vertex, uv_vertex and displacementmap_vertex
 * (after skinning_vertex) in its vertex shader. Call it before the render.
 */
export function compileDisplacement(material: ShaderMaterial, objects: Iterable<Object3D>, draws: (material: Material | undefined) => boolean): void {
    let displaced = false
    for (const object of objects) {
        const m = (object as any).material as Material | Material[] | undefined
        if ((Array.isArray(m) ? m : [m]).some(mat => draws(mat) && (mat as any).displacementMap)) {
            displaced = true
            break
        }
    }
    if (displaced === (material.defines.USE_DISPLACEMENTMAP !== undefined)) return
    if (displaced) {
        material.defines.USE_DISPLACEMENTMAP = ''
        material.defines.DISPLACEMENTMAP_UV = 'uv'
    } else {
        delete material.defines.USE_DISPLACEMENTMAP
        delete material.defines.DISPLACEMENTMAP_UV
    }
    material.needsUpdate = true
}

/**
 * Gives a shared override `material` the displacement map of `source` (the material of the object for this draw), or
 * a scale of 0 without one ({@link compileDisplacement}). Call it in the override's onBeforeRender.
 */
export function copyDisplacement(material: ShaderMaterial, source: Material | undefined): void {
    const s = source as (Material & {displacementMap?: Texture | null, displacementScale?: number, displacementBias?: number}) | undefined
    const map = s?.displacementMap ?? null
    const u = material.uniforms
    u.displacementMap.value = map
    u.displacementScale.value = map ? s!.displacementScale ?? 1 : 0
    u.displacementBias.value = map ? s!.displacementBias ?? 0 : 0
    if (map) {
        // as three's refreshTransformUniform (WebGLMaterials)
        if (map.matrixAutoUpdate) map.updateMatrix()
        ;(u.displacementMapTransform.value as Matrix3).copy(map.matrix)
    }
}

/**
 * How far the displacement map of the materials of `object` can move a vertex from its geometry (three's
 * displacementmap_vertex: along the normal by the map, 0 to 1, times `displacementScale`, plus `displacementBias`), in
 * the object's space; 0 without one. The bounds of the geometry grown by it hold the displaced surface.
 */
export function displacementReach(object: Object3D): number {
    const material = (object as any).material as Material | Material[] | undefined
    let reach = 0
    for (const m of Array.isArray(material) ? material : [material]) {
        const d = m as (Material & {displacementMap?: Texture | null, displacementScale?: number, displacementBias?: number}) | undefined
        if (!d?.displacementMap) continue
        const scale = d.displacementScale ?? 1
        const bias = d.displacementBias ?? 0
        reach = Math.max(reach, Math.abs(bias), Math.abs(scale + bias))
    }
    return reach
}
