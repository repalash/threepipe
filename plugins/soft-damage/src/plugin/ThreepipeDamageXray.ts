import {LineMaterial2, LineSegmentsGeometry2, Material, MeshLineSegments, UnlitMaterial} from 'threepipe'
import {DamageXrayBase, XRAY_STYLE} from '../three/DamageXrayBase'

/**
 * The damage x-ray ({@link DamageXrayBase}) with threepipe's fat lines (`LineSegmentsGeometry2`, `LineMaterial2`,
 * `MeshLineSegments`) and `UnlitMaterial` points, kept out of the G-buffer and the depth (they would write depth into
 * SSAO, SSR and the like).
 */
export class ThreepipeDamageXray extends DamageXrayBase {
    constructor(style: typeof XRAY_STYLE = XRAY_STYLE) {
        super({geometry: LineSegmentsGeometry2, material: LineMaterial2, lines: MeshLineSegments, pointMaterial: UnlitMaterial}, style)
    }

    protected _configureMaterial(material: Material) {
        material.userData.renderToGBuffer = false
        material.userData.renderToDepth = false
    }
}
