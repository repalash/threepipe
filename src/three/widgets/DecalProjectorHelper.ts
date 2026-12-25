import {BoxGeometry, EdgesGeometry, Object3D} from 'three'
import {LineSegments2} from 'three/examples/jsm/lines/LineSegments2.js'
import {LineSegmentsGeometry} from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import {AHelperWidget} from './AHelperWidget'

/**
 * The box of a decal projector of `ProjectedDecalsPlugin` (an object with `userData.projectedDecal`): the outline of
 * its unit box in its world matrix, so it shows where the decal is projected. A click on it selects the projector
 * (to move it with the transform controls). Registered in `Object3DWidgetsPlugin` by `ProjectedDecalsPlugin`.
 */
export class DecalProjectorHelper extends AHelperWidget {
    lineSegments: LineSegments2

    constructor(object: Object3D) {
        super(object)
        const edges = new EdgesGeometry(new BoxGeometry(1, 1, 1))
        const geometry = new LineSegmentsGeometry().setPositions(edges.getAttribute('position').array as Float32Array)
        edges.dispose()
        this.lineSegments = new LineSegments2(geometry, this._createLineMaterial())
        this.lineSegments.frustumCulled = false
        this.add(this.lineSegments)
        this.update()
    }

    update(setDirty = true) {
        (this.lineSegments?.material as any)?.color?.set(this._lineColor)
        super.update(setDirty)
    }

    protected get _lineColor() {
        return this.color ?? 0xffaa00
    }

    dispose() {
        this.lineSegments.geometry.dispose()
        ;(this.lineSegments.material as any).dispose()
        super.dispose()
    }

    static Check(object: Object3D): boolean {
        return !!object.userData?.projectedDecal
    }

    static Create(object: Object3D): DecalProjectorHelper {
        return new DecalProjectorHelper(object)
    }
}
