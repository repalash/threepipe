import {
    BoxGeometry,
    BufferGeometry,
    CylinderGeometry,
    EdgesGeometry,
    Float32BufferAttribute,
    Group,
    LineSegments,
    Material,
    SphereGeometry,
    WireframeGeometry,
} from 'threepipe'
import type {CANNON, CannonModule} from './types'

// Ported from cannon-es-debugger (https://github.com/pmndrs/cannon-es-debugger, MIT, Cody Persinger, Marco
// Fugaro): a line object per shape, made once per shape and placed at its body's pose x the shape's offset. Modernised:
// threepipe's line material, shared unit geometries, lines that follow only the bodies that moved, and disposal.

interface DebugEntry {
    shape: CANNON.Shape
    body: CANNON.Body
    index: number
    lines: LineSegments
    /** The line object owns its geometry (not one of the shared unit ones). */
    own: boolean
}

/**
 * Lines along every collision shape of a cannon-es world, in world space: add {@link group} to the scene root. Call
 * {@link update} after the bodies moved (the plugin does, when something moved while it is visible).
 */
export class CannonDebugView {
    readonly group = new Group()
    private readonly _entries = new Map<CANNON.Shape, DebugEntry>()
    private readonly _sphere = new WireframeGeometry(new SphereGeometry(1, 12, 8))
    private readonly _box = new EdgesGeometry(new BoxGeometry(2, 2, 2))
    /** The next update rebuilds the shapes list (bodies or shapes were added or removed). */
    needsRebuild = true

    constructor(readonly C: CannonModule, readonly world: CANNON.World, readonly material: Material) {
        this._p = new C.Vec3()
        this._q = new C.Quaternion()
        this.group.name = 'Physics debug'
        this.group.visible = false
        this.group.renderOrder = 10
    }

    get visible() { return this.group.visible }
    set visible(v: boolean) {
        this.group.visible = v
        if (v) this.update()
    }

    private _geometry(shape: CANNON.Shape): {geometry: BufferGeometry, own: boolean} {
        const T = this.C.Shape.types
        switch (shape.type) {
        case T.SPHERE: return {geometry: this._sphere, own: false}
        case T.BOX: return {geometry: this._box, own: false}
        case T.CYLINDER: {
            const c = shape as CANNON.Cylinder
            return {geometry: new EdgesGeometry(new CylinderGeometry(c.radiusTop, c.radiusBottom, c.height, c.numSegments)), own: true}
        }
        case T.CONVEXPOLYHEDRON: {
            const s = shape as CANNON.ConvexPolyhedron
            const positions: number[] = []
            // the edges of its faces
            for (const face of s.faces) {
                for (let i = 0; i < face.length; i++) {
                    const a = s.vertices[face[i]], b = s.vertices[face[(i + 1) % face.length]]
                    positions.push(a.x, a.y, a.z, b.x, b.y, b.z)
                }
            }
            const g = new BufferGeometry()
            g.setAttribute('position', new Float32BufferAttribute(positions, 3))
            return {geometry: g, own: true}
        }
        case T.HEIGHTFIELD: {
            const h = shape as CANNON.Heightfield
            const s = h.elementSize, data = h.data, positions: number[] = []
            for (let xi = 0; xi < data.length; xi++) {
                for (let yi = 0; yi < data[xi].length; yi++) {
                    if (xi + 1 < data.length) positions.push(xi * s, yi * s, data[xi][yi], (xi + 1) * s, yi * s, data[xi + 1][yi])
                    if (yi + 1 < data[xi].length) positions.push(xi * s, yi * s, data[xi][yi], xi * s, (yi + 1) * s, data[xi][yi + 1])
                }
            }
            const g = new BufferGeometry()
            g.setAttribute('position', new Float32BufferAttribute(positions, 3))
            return {geometry: g, own: true}
        }
        case T.TRIMESH: {
            const t = shape as CANNON.Trimesh
            const g = new BufferGeometry()
            g.setAttribute('position', new Float32BufferAttribute(Array.from(t.vertices), 3))
            g.setIndex(Array.from(t.indices))
            return {geometry: new WireframeGeometry(g), own: true}
        }
        default: return {geometry: this._sphere, own: false}
        }
    }

    private _rebuild() {
        this.needsRebuild = false
        const seen = new Set<CANNON.Shape>()
        for (const body of this.world.bodies) {
            body.shapes.forEach((shape, index) => {
                seen.add(shape)
                const e = this._entries.get(shape)
                if (e) { e.body = body; e.index = index; return }
                const {geometry, own} = this._geometry(shape)
                const lines = new LineSegments(geometry, this.material)
                lines.matrixAutoUpdate = false
                lines.frustumCulled = false
                lines.userData.excludeFromExport = true
                lines.userData.userSelectable = false
                this.group.add(lines)
                this._entries.set(shape, {shape, body, index, lines, own})
            })
        }
        for (const [shape, e] of this._entries) {
            if (seen.has(shape)) continue
            e.lines.removeFromParent()
            if (e.own) e.lines.geometry.dispose()
            this._entries.delete(shape)
        }
    }

    private readonly _p: CANNON.Vec3
    private readonly _q: CANNON.Quaternion

    /** Places every shape's lines at its body's pose (and rebuilds the list when bodies or shapes changed). */
    update() {
        if (!this.group.visible) return
        if (this.needsRebuild) this._rebuild()
        const T = this.C.Shape.types
        for (const e of this._entries.values()) {
            const {body, index, shape, lines} = e
            body.quaternion.vmult(body.shapeOffsets[index], this._p)
            this._p.vadd(body.position, this._p)
            body.quaternion.mult(body.shapeOrientations[index], this._q)
            lines.position.set(this._p.x, this._p.y, this._p.z)
            lines.quaternion.set(this._q.x, this._q.y, this._q.z, this._q.w)
            if (shape.type === T.SPHERE) lines.scale.setScalar((shape as CANNON.Sphere).radius)
            else if (shape.type === T.BOX) {
                const h = (shape as CANNON.Box).halfExtents
                lines.scale.set(h.x, h.y, h.z)
            } else lines.scale.setScalar(1)
            lines.updateMatrix()
        }
        this.group.updateMatrixWorld(true)
    }

    dispose() {
        for (const e of this._entries.values()) if (e.own) e.lines.geometry.dispose()
        this._entries.clear()
        this.group.removeFromParent()
        this.group.clear()
        this._sphere.dispose()
        this._box.dispose()
        this.material.dispose()
    }
}
