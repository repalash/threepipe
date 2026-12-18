import {MeshBasicMaterial} from 'three'
import {LineSegmentsGeometry} from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import {LineSegments2} from 'three/examples/jsm/lines/LineSegments2.js'
import {LineMaterial} from 'three/examples/jsm/lines/LineMaterial.js'
import {DamageXrayBase, XRAY_STYLE} from './DamageXrayBase'

/**
 * The damage x-ray ({@link DamageXrayBase}) drawn with three.js' fat lines (three/examples `LineSegments2`,
 * `LineSegmentsGeometry`, `LineMaterial`) and unlit points (`MeshBasicMaterial`).
 *
 * `LineMaterial` needs the viewport size for its pixel widths: `LineSegments2.onBeforeRender` sets it from the
 * renderer's viewport (three.js r168).
 */
export class DamageXray extends DamageXrayBase {
    constructor(style: typeof XRAY_STYLE = XRAY_STYLE) {
        super({geometry: LineSegmentsGeometry, material: LineMaterial, lines: LineSegments2, pointMaterial: MeshBasicMaterial}, style)
    }
}
