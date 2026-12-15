import samplingGLSL from './sampling.glsl'
import classifyGLSL from './classify.glsl'
import {valueScaleGLSL} from '../scaling'

/**
 * The voxel model, the GLSL the ray march and the lighting kernels share, so both see the same volume: the
 * reconstruction of the field (sampling.glsl), the value scales and the classification (classify.glsl).
 */
export const voxelModelGLSL = samplingGLSL + '\n' + classifyGLSL.replace('#include <vol_value_scale>', valueScaleGLSL)
