import {BufferGeometry, Camera, Group, Material, NoBlending, Object3D, Points, Scene, Vector2, WebGLRenderer} from 'three'
import type {IObject3D} from '../core'
import {
    PointsMaterial2,
    pointsShapeFragmentGLSL,
    PointsSizeUniforms,
    pointsSizeVertexGLSL,
    pointsSizeVertexParsGLSL,
} from '../core/material/PointsMaterial2'
import {GBufferMaterial} from '../plugins/pipeline/GBufferMaterial'
import {shaderReplaceString} from './shader-helpers'

/**
 * The size and shape defines of the material of a Points object: a {@link PointsMaterial2}'s own, or for a plain
 * three.js `PointsMaterial` the ones of three.js' points shader (attenuated or pixels, square, and no object scale).
 */
export function pointsDefinesOf(material: Material | undefined): Record<string, number> {
    const m = material as any
    if (m?.isPointsMaterial2) return {POINTS_SIZE_MODE: m.defines.POINTS_SIZE_MODE, POINTS_SHAPE: m.defines.POINTS_SHAPE}
    return {POINTS_SIZE_MODE: m?.sizeAttenuation === false ? 0 : 2, POINTS_SHAPE: 0, POINTS_NO_OBJECT_SCALE: 1}
}

const tempSize = new Vector2()

/**
 * A GBuffer material that draws a Points object as its material does: the same point size (mode, object scale, pixel
 * limits) and shape, so the depth, normal and flags have the points as they are drawn. Like the GBuffer material of fat
 * lines, one for each object, as the size mode and shape are defines. A point without a `normal` attribute faces the
 * camera. Set as the object's `customGBufferMaterial` (iObjectCommons does it for Points).
 */
export function createPointsGBufferMaterial(object: Points & IObject3D, material: GBufferMaterial = new GBufferMaterial(true, {
    blending: NoBlending, transparent: false,
})) {
    const uniforms: PointsSizeUniforms & {size: {value: number}, scale: {value: number}} = {
        size: {value: 1},
        scale: {value: 1},
        pointsMinPixelSize: {value: 2},
        pointsMaxPixelSize: {value: 50},
        pointsPixelRatio: {value: 1},
    }
    // the own material of the points, also when another one is set as forcedOverrideMaterial (ViewOverridesPlugin)
    const pointsMaterial = () => {
        const m = (Array.isArray(object.material) ? object.material[0] : object.material) as Material & {isPointsMaterial?: boolean}
        if (m?.isPointsMaterial) return m as PointsMaterial2
        const c = object.currentMaterial as any
        return (Array.isArray(c) ? c[0] : c)?.isPointsMaterial ? (Array.isArray(c) ? c[0] : c) as PointsMaterial2 : undefined
    }
    const defines = () => ({
        ...pointsDefinesOf(pointsMaterial()),
        POINTS_FACING_NORMAL: object.geometry?.hasAttribute('normal') ? 0 : 1,
    })

    // the material's own onBeforeCompile runs after (it processes the #glMarker lines this code is placed by)
    const onBeforeCompile = material.onBeforeCompile.bind(material)
    material.onBeforeCompile = (shader, renderer) => {
        if ((shader as any).__modified) return onBeforeCompile(shader, renderer)
        ;(shader as any).__modified = true
        Object.assign(shader.defines ??= {}, defines())
        Object.assign(shader.uniforms, uniforms)
        shader.vertexShader = shaderReplaceString(shader.vertexShader, 'void main()', 'uniform float size;\nuniform float scale;\n' + pointsSizeVertexParsGLSL, {prepend: true})
        shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <project_vertex>', pointsSizeVertexGLSL, {append: true})
        shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#glMarker mainStart', pointsShapeFragmentGLSL, {append: true})
        shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#glMarker beforeOutput',
            '\n#if POINTS_FACING_NORMAL == 1\n    normal = vec3( 0.0, 0.0, 1.0 );\n#endif\n', {prepend: true})
        onBeforeCompile(shader, renderer)
    }
    // a new program when the size mode, the shape or the normal of the points change
    const cacheKey = material.customProgramCacheKey.bind(material)
    material.customProgramCacheKey = () => cacheKey() + JSON.stringify(defines())

    const onBeforeRender = material.onBeforeRender.bind(material)
    material.onBeforeRender = (renderer: WebGLRenderer, scene: Scene, camera: Camera, geometry: BufferGeometry, obj: Object3D, group: Group) => {
        onBeforeRender(renderer, scene, camera, geometry, obj, group)
        const m = pointsMaterial()
        if (!m) return
        // as three.js sets them for its points shader (refreshUniformsPoints)
        const pixelRatio = renderer.getPixelRatio()
        uniforms.size.value = m.size * pixelRatio
        uniforms.scale.value = renderer.getSize(tempSize).y * 0.5
        uniforms.pointsPixelRatio.value = pixelRatio
        uniforms.pointsMinPixelSize.value = m.pointsUniforms?.pointsMinPixelSize.value ?? 0
        uniforms.pointsMaxPixelSize.value = m.pointsUniforms?.pointsMaxPixelSize.value ?? 1e6
    }
    return material
}
