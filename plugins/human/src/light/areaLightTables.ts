import {UniformsLib} from 'threepipe'
import {RectAreaLightUniformsLib} from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js'

/**
 * Loads the tables that three.js needs for the highlights of a `RectAreaLight` (Heitz et al. 2016, linearly transformed
 * cosines). Without them the light has no highlight at all, and no warning says so.
 */
export function loadAreaLightTables() {
    if (!(UniformsLib as any).LTC_FLOAT_1) RectAreaLightUniformsLib.init()
}
