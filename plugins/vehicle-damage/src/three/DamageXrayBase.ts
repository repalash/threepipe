import {BufferGeometry, Color, InstancedMesh, Material, Matrix4, Object3D, OctahedronGeometry} from 'three'
import type {InterleavedBufferAttribute} from 'three'
import {DamageLattice, EDGE_BEAM, EDGE_INNER, EDGE_OUTER, ShellLattice} from '../lattice'

export type XrayMode = 'off' | 'over' | 'xray'
export const XRAY_MODES: XrayMode[] = ['off', 'over', 'xray']

/**
 * The fat line classes the x-ray draws with: three.js' `LineSegmentsGeometry`, `LineMaterial` and `LineSegments2`
 * (three/examples, {@link DamageXray}), or threepipe's `LineSegmentsGeometry2`, `LineMaterial2` and
 * `MeshLineSegments` (the plugin's x-ray). The points' material is unlit: `MeshBasicMaterial` or threepipe's
 * `UnlitMaterial`.
 */
export interface XrayClasses {
    geometry: new () => BufferGeometry & {setPositions(array: Float32Array): unknown, setColors(array: Float32Array): unknown}
    material: new (parameters: {vertexColors: boolean, linewidth: number, transparent: boolean, opacity: number, depthTest: boolean, depthWrite: boolean}) => Material & {linewidth: number}
    lines: new (geometry: any, material: any) => Object3D
    pointMaterial: new (parameters: {transparent: boolean, opacity: number, depthTest: boolean, depthWrite: boolean}) => Material
}

/** Colours and sizes of the x-ray, see {@link DamageXrayBase}. */
export const XRAY_STYLE = {
    /** Spring width (px) in the frame-only view, and thinner over the body (there the body shows the shape). */
    lineWidth: 2.5,
    lineWidthOver: 1.1,
    /** Frame point size (m), and its scale over the body. */
    pointSize: 0.022,
    pointScaleOver: 0.5,
    /** Elastic strain (fraction) at full amber / red, plastic strain at full crimson, displacement (m) at full red. */
    strainFull: 0.015,
    plasticFull: 0.06,
    moveFull: 0.12,
    /** Saturated and dark enough to read against a white world: the skin blue, the inner skin darker, the cage navy. */
    outer: '#1e88ff',
    inner: '#1a4f8f',
    beam: '#0a2a5e',
    squeeze: '#ffb21f',
    stretch: '#ff3b30',
    bent: '#c0002a',
    pointRest: '#0b3d91',
    pointMoved: '#ff2d55',
}

/**
 * X-ray of a body's damage: the lattice the damage solver bends, drawn over the body or instead of it, coloured by what
 * the metal is doing:
 * - springs (lattice edges): the outer skin grid and the cage beams, the inner skin faint (struts and diagonals are left
 *   out: they fill the volume); calm blue at rest, amber where squeezed and red where stretched now (elastic strain
 *   against the current rest length), deep crimson where permanently bent (plastic strain);
 * - frame points (the outer nodes): small dots, from pale to red with how far they moved from their rest place.
 *
 * Modes: off, over (the frame drawn over the body), x-ray (for the body hidden: {@link onBodyVisible}). Drawn after
 * everything without the depth test, so it shows through the body; nothing allocates per frame. The springs are fat
 * lines (WebGL draws plain lines 1 px wide whatever the width, too thin to read), from the classes given
 * ({@link XrayClasses}): use {@link DamageXray} for three.js, the plugin's for threepipe.
 *
 * {@link attach} it to the object that carries the body's frame, {@link update} it each frame before rendering.
 */
export class DamageXrayBase {
    private _mode: XrayMode = 'off'
    private _lattice: ShellLattice | null = null
    private _parent: Object3D | null = null
    private _lines: Object3D | null = null
    private _points: InstancedMesh | null = null
    /** The drawn edges (indices into the lattice's edges) and their base colours. */
    private _edges = new Uint32Array(0)
    private _base = new Float32Array(0)
    private readonly _c = new Color()
    private readonly _m = new Matrix4()
    private readonly _colors: Record<string, Color>
    /** Told when the body should be shown or hidden (hidden in the 'xray' mode). */
    onBodyVisible: ((visible: boolean) => void) | null = null
    /** Told after any change that needs a redraw. */
    onChange: (() => void) | null = null

    constructor(readonly classes: XrayClasses, readonly style: typeof XRAY_STYLE = XRAY_STYLE) {
        const s = style
        this._colors = Object.fromEntries((['outer', 'inner', 'beam', 'squeeze', 'stretch', 'bent', 'pointRest', 'pointMoved'] as const).map(k => [k, new Color(s[k])]))
    }

    get mode() { return this._mode }
    set mode(m: XrayMode) {
        if (m === this._mode) return
        this._mode = m
        this._apply()
    }

    /** off -> over -> x-ray -> off */
    cycle() { this.mode = XRAY_MODES[(XRAY_MODES.indexOf(this._mode) + 1) % XRAY_MODES.length] }

    /** `m` on, or off if it is on already. */
    toggle(m: XrayMode) { this.mode = this._mode === m ? 'off' : m }

    /** The object the drawing is attached to (null: none). */
    get parent() { return this._parent }
    get lattice() { return this._lattice }

    /** The springs (a fat line segments object) and the frame points, once attached. */
    get lines() { return this._lines }
    get points(): InstancedMesh | null { return this._points }

    private _apply() {
        this.onBodyVisible?.(this._mode !== 'xray')
        if (this._lines) {
            this._lines.visible = this._mode !== 'off'
            ;((this._lines as any).material as {linewidth: number}).linewidth = this._mode === 'over' ? this.style.lineWidthOver : this.style.lineWidth
        }
        if (this._points) this._points.visible = this._mode !== 'off'
        this.onChange?.()
    }

    /** Called on the line material after it is made (renderer flags of a framework). */
    protected _configureMaterial(_material: Material) { /* the subclass's */ }

    /** Builds the drawing of a lattice under `parent` (an object in the lattice's frame: the body's), replacing any. */
    attach(parent: Object3D, lattice: ShellLattice) {
        this.detach()
        const L = lattice, kinds = L.edgeKind, C = this._colors
        const base: Record<number, Color> = {[EDGE_OUTER]: C.outer, [EDGE_INNER]: C.inner, [EDGE_BEAM]: C.beam}
        const drawn: number[] = []
        for (let e = 0; e < L.numEdges; e++) if (kinds[e] === EDGE_OUTER || kinds[e] === EDGE_INNER || kinds[e] === EDGE_BEAM) drawn.push(e)
        this._edges = Uint32Array.from(drawn)
        this._base = new Float32Array(drawn.length * 3)
        drawn.forEach((e, i) => base[kinds[e]].toArray(this._base, 3 * i))
        const g = new this.classes.geometry()
        // the instance buffers are made once here and written in place each frame (setPositions makes new ones)
        g.setPositions(new Float32Array(drawn.length * 6))
        g.setColors(new Float32Array(drawn.length * 6))
        // no depth test: the frame shows through the body; drawn last
        const mat = new this.classes.material({vertexColors: true, linewidth: this.style.lineWidth, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false})
        this._configureMaterial(mat)
        this._lines = new this.classes.lines(g, mat)
        this._lines.name = 'Damage x-ray: springs'
        this._lines.frustumCulled = false
        this._lines.renderOrder = 20
        const n = L.numOuter
        this._points = new InstancedMesh(new OctahedronGeometry(this.style.pointSize), new this.classes.pointMaterial({transparent: true, opacity: 0.95, depthTest: false, depthWrite: false}), n)
        this._points.name = 'Damage x-ray: frame points'
        this._points.frustumCulled = false
        this._points.renderOrder = 21
        for (let i = 0; i < n; i++) this._points.setColorAt(i, C.pointRest)
        parent.add(this._lines, this._points)
        this._lattice = lattice
        this._parent = parent
        this._apply()
    }

    /** Writes the springs and points from the lattice's state (does nothing while off or detached). */
    update(damage: DamageLattice) {
        if (this._mode === 'off' || !this._lines || !this._points || damage.lattice !== this._lattice) return
        const D = damage, L = damage.lattice, p = D.positions, rest = L.restPos, edges = L.edges, s = this.style, C = this._colors
        const g = (this._lines as any).geometry as BufferGeometry
        const startAttr = g.attributes.instanceStart as InterleavedBufferAttribute | undefined
        const colorAttr = g.attributes.instanceColorStart as InterleavedBufferAttribute | undefined
        if (!startAttr || !colorAttr) return
        const P = startAttr.data.array as Float32Array, Cl = colorAttr.data.array as Float32Array, base = this._base, c = this._c
        for (let i = 0; i < this._edges.length; i++) {
            const e = this._edges[i], a = edges[2 * e], b = edges[2 * e + 1]
            const ax = p[3 * a], ay = p[3 * a + 1], az = p[3 * a + 2], bx = p[3 * b], by = p[3 * b + 1], bz = p[3 * b + 2]
            P[6 * i] = ax; P[6 * i + 1] = ay; P[6 * i + 2] = az; P[6 * i + 3] = bx; P[6 * i + 4] = by; P[6 * i + 5] = bz
            // the colour: the base, then toward crimson by the permanent bend, then toward amber or red by the strain now
            c.setRGB(base[3 * i], base[3 * i + 1], base[3 * i + 2])
            const bent = Math.min(1, Math.abs(D.plasticStrain[e]) / s.plasticFull)
            if (bent > 0) c.lerp(C.bent, bent)
            const len = Math.hypot(bx - ax, by - ay, bz - az), r = D.restLength[e]
            const strain = r > 0 ? (len - r) / r : 0, k = Math.min(1, Math.abs(strain) / s.strainFull)
            if (k > 0.05) c.lerp(strain < 0 ? C.squeeze : C.stretch, k)
            Cl[6 * i] = Cl[6 * i + 3] = c.r; Cl[6 * i + 1] = Cl[6 * i + 4] = c.g; Cl[6 * i + 2] = Cl[6 * i + 5] = c.b
        }
        startAttr.data.needsUpdate = true
        colorAttr.data.needsUpdate = true
        const pts = this._points, m = this._m, k = this._mode === 'over' ? s.pointScaleOver : 1
        for (let i = 0; i < L.numOuter; i++) {
            m.makeScale(k, k, k).setPosition(p[3 * i], p[3 * i + 1], p[3 * i + 2])
            pts.setMatrixAt(i, m)
            const moved = Math.min(1, Math.hypot(p[3 * i] - rest[3 * i], p[3 * i + 1] - rest[3 * i + 1], p[3 * i + 2] - rest[3 * i + 2]) / s.moveFull)
            pts.setColorAt(i, c.copy(C.pointRest).lerp(C.pointMoved, moved))
        }
        pts.instanceMatrix.needsUpdate = true
        if (pts.instanceColor) pts.instanceColor.needsUpdate = true
    }

    /** Removes the drawing (and disposes its geometries, materials and the points' instance buffers). */
    detach() {
        for (const o of [this._lines, this._points]) {
            if (!o) continue
            o.removeFromParent()
            ;(o as any).geometry.dispose()
            ;((o as any).material as {dispose(): void}).dispose()
        }
        // the instanced mesh's own dispose event releases its instanceMatrix and instanceColor buffers
        this._points?.dispose()
        this._lines = this._points = null
        this._lattice = null
        this._parent = null
    }

    dispose() {
        this.detach()
        // the body hidden for the x-ray is shown again: the drawing is gone (standalone callers have no other cleanup)
        if (this._mode === 'xray') this.onBodyVisible?.(true)
        this.onBodyVisible = this.onChange = null
    }
}
