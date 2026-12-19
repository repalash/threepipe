import {BufferGeometry, Float32BufferAttribute, LineBasicMaterial, LineSegments, Material} from 'three'
import type {RapierPhysics} from './RapierPhysics'

/**
 * Lines along every collider of a {@link RapierPhysics} world (Rapier's debug render), in world space: add
 * {@link lines} to the scene root. The physics updates it after frames that moved something while it is visible.
 *
 * The default material is a plain three.js `LineBasicMaterial` in one strong colour without depth test (the lines lie
 * on the surfaces they outline and would lose it). Pass another material for renderers that need their own (the
 * threepipe plugin passes threepipe's line material).
 */
export class RapierDebugView {
    readonly lines: LineSegments
    /** The next physics frame updates the lines even if nothing moved (set when shown). */
    needsUpdate = true

    constructor(readonly physics: RapierPhysics, material?: Material) {
        const geometry = new BufferGeometry()
        this.lines = new LineSegments(geometry, material ?? new LineBasicMaterial({color: '#1f5cff', transparent: true, opacity: 0.9, depthTest: false, depthWrite: false}))
        this.lines.name = 'Physics debug'
        this.lines.frustumCulled = false
        this.lines.renderOrder = 10
        this.lines.visible = false
        physics.debugView = this
    }

    get visible() { return this.lines.visible }
    set visible(v: boolean) {
        if (v && !this.lines.visible) this.needsUpdate = true
        this.lines.visible = v
        if (v) this.update()
    }

    /** Reads the colliders' lines from the world. */
    update() {
        this.needsUpdate = false
        const {vertices} = this.physics.debugLines()
        const g = this.lines.geometry
        const old = g.getAttribute('position') as Float32BufferAttribute | undefined
        // reuse the GPU buffer while the size stays (a new attribute every frame piled up buffers)
        if (old && old.array.length === vertices.length) {
            (old.array as Float32Array).set(vertices)
            old.needsUpdate = true
        } else {
            // a new size: dispose the geometry first, while the old attribute is on it, so the renderer frees its GPU buffer
            // (deleteAttribute alone leaves the buffer allocated); the geometry is uploaded again on the next render
            if (old) { g.dispose(); g.deleteAttribute('position') }
            g.setAttribute('position', new Float32BufferAttribute(vertices, 3))
        }
        g.computeBoundingSphere()
    }

    dispose() {
        if (this.physics.debugView === this) this.physics.debugView = null
        this.lines.removeFromParent()
        this.lines.geometry.dispose()
        const m = this.lines.material
        if (Array.isArray(m)) m.forEach(x => x.dispose())
        else m.dispose()
    }
}
