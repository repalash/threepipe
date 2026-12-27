import type {ExtendedShaderMaterial, MaterialExtension, ThreeViewer} from 'threepipe'

// The look lab's two steps on the finished picture, as extensions of the plugins' own materials.

/** Replaces a line of a plugin's shader, whatever its spacing (the built packages carry them minified); says so if it is gone */
function swap(shader: string, line: RegExp, by: string) {
    if (!line.test(shader)) console.error('look lab: the plugin shader has no line', line.source)
    return shader.replace(line, by)
}

/**
 * The tone curve from the filmic one (0) to Khronos PBR Neutral (1), any share between: three.js has one curve at a
 * time, so a strength could only switch. TonemapPlugin set to ACES filmic; both curves are in three's own shader chunk
 */
export function curve(viewer: ThreeViewer): {value: number} {
    const labNeutral = {value: 0}
    viewer.renderManager.screenPass.material.registerMaterialExtensions([{
        extraUniforms: {labNeutral},
        shaderExtender: (shader: {fragmentShader: string}) => {
            shader.fragmentShader = 'uniform float labNeutral;\n' + swap(shader.fragmentShader, /outColor\.rgb\s*=\s*toneMapping\(outColor\.rgb\);/,
                'outColor.rgb = mix(ACESFilmicToneMapping(outColor.rgb), NeutralToneMapping(outColor.rgb), labNeutral);')
        },
        // after TonemapPlugin's own patch, which brings the line
        priority: -1000,
        computeCacheKey: 'look-lab-curve',
        isCompatible: () => true,
    } as MaterialExtension])
    return labNeutral
}

/** A depth either side of the focus that stays fully sharp (metres): the plugin's blur starts at the focus itself */
export function sharpBand(dof: {pass: {computeCocMaterial: ExtendedShaderMaterial, material: ExtendedShaderMaterial}}): {value: number} {
    const labBand = {value: 0}
    // (the plugin works the blur out twice: for the blurred picture, and again where it lays that over the sharp one)
    for (const m of [dof.pass.computeCocMaterial, dof.pass.material]) m.registerMaterialExtensions([{
        extraUniforms: {labBand},
        shaderExtender: (shader: {fragmentShader: string}) => {
            shader.fragmentShader = 'uniform float labBand;\n' + swap(shader.fragmentShader, /float coc\s*=\s*\(depth\s*-\s*focalDepthRange\.x\)\s*\/\s*focalDepthRange\.y;/,
                'float coc = depth - focalDepthRange.x;\n    coc = sign(coc) * max(0.0, abs(coc) - labBand) / focalDepthRange.y;')
        },
        computeCacheKey: 'look-lab-band',
        isCompatible: () => true,
    } as MaterialExtension])
    return labBand
}
