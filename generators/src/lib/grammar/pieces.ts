// Kit pieces (threepipe's, not part of the port): a model file (a catalog kit's GLB) as the registered asset of a
// mesh id, normalised to the space bevy_symbios_shape places a scene in.
//
// Upstream places a registered scene with the terminal's transform and nothing else: src/spawner.rs lines 117–121
// (`self.spawn((WorldAssetRoot(scene_handle.clone()), transform))`, "The scene is assumed to be unit-scale;
// scope_to_transform provides scale"), the transform being the scope's centroid, rotation and size as the scale
// (src/transform.rs lines 37–63), as for its procedural meshes, made in unit-mesh space [−0.5, 0.5] on each axis
// (src/mesh.rs lines 13–16). So a scene that fills the unit box centred on the origin fills the scope: a kit piece is
// mapped into that box here, and three.ts puts it under the holder that upstream's placement makes.
//
// The fits: `stretch` (the default) maps the piece's box onto the unit box, each axis on its own (a scene that is
// unit-scale: upstream's assumption exactly); `fit` scales it uniformly to the largest size inside the scope,
// centred; `tile` repeats it along the scope's X, as many copies at its own proportions as fit the width (at least
// one), each stretched into its share. A scope axis of size 0 (a face's depth) does not limit `fit` and `tile`.

/** A kit piece of a registry: its file and how it fills a scope */
export interface PieceSpec {
    /** the model file: an https URL on the catalog's files host */
    url: string
    fit?: 'stretch' | 'fit' | 'tile'
    /**
     * Degrees about Y that turn the piece to face +Z (a face scope's outward normal, its local Z) with its up +Y;
     * applied first
     */
    rotate?: number
    /** the piece's own size (or proportions) for `fit` and `tile`, after `rotate`; default its bounding box */
    size?: [number, number, number]
    /** a move within the scope, in fractions of the scope's size (0.5 is half the scope), after the fit */
    offset?: [number, number, number]
    /** the catalog asset the file is of (`<source>/<name>`), for credits and relations */
    key?: string
}

/** A column-major 4×4 matrix (three.js's Matrix4.fromArray) */
export type Mat4 = number[]

type V3 = [number, number, number]

function rotationY(deg: number): Mat4 {
    const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a)
    return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]
}

function mul(a: Mat4, b: Mat4): Mat4 {
    const out = new Array(16).fill(0)
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]
    return out
}

function transformPoint(m: Mat4, p: V3): V3 {
    return [0, 1, 2].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]) as V3
}

/** `translate · scale` */
function translateScale(t: V3, s: V3): Mat4 {
    return [s[0], 0, 0, 0, 0, s[1], 0, 0, 0, 0, s[2], 0, t[0], t[1], t[2], 1]
}

/** The bounding box of `min`–`max` turned by `rotate` degrees about Y */
export function rotatedBounds(min: V3, max: V3, rotate: number): {min: V3, max: V3} {
    const r = rotationY(rotate)
    const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity]
    for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) {
        const p = transformPoint(r, [x, y, z])
        for (let k = 0; k < 3; k++) {
            lo[k] = Math.min(lo[k], p[k])
            hi[k] = Math.max(hi[k], p[k])
        }
    }
    return {min: lo, max: hi}
}

/**
 * The placements of a piece in its holder's unit space ([−0.5, 0.5]³ is the scope), for a scope of `scopeSize` whose
 * holder has the scale `holderScale` (transform.ts: the size, an axis of 0 at 1e-3): one matrix (`stretch`, `fit`), or
 * one per copy (`tile`). `min`, `max`: the piece's bounding box in its own frame.
 */
export function piecePlacements(spec: PieceSpec, min: V3, max: V3, scopeSize: readonly number[], holderScale: readonly number[]): Mat4[] {
    const rot = rotationY(spec.rotate ?? 0)
    const b = rotatedBounds(min, max, spec.rotate ?? 0)
    const extent = [0, 1, 2].map(k => b.max[k] - b.min[k]) as V3
    const centre = [0, 1, 2].map(k => (b.max[k] + b.min[k]) / 2) as V3
    // a flat piece keeps its thickness on that axis (nothing to map)
    const e = extent.map(v => v > 0 ? v : 1) as V3
    const natural = spec.size ?? extent
    const off = spec.offset ?? [0, 0, 0]
    // the piece centred on the origin, its box `e`
    const centred = mul(translateScale([-centre[0], -centre[1], -centre[2]], [1, 1, 1]), rot)
    const at = (t: V3, s: V3) => mul(translateScale([t[0] + off[0], t[1] + off[1], t[2] + off[2]], s), centred)
    const fit = spec.fit ?? 'stretch'
    if (fit === 'stretch') return [at([0, 0, 0], [1 / e[0], 1 / e[1], 1 / e[2]])]
    // the uniform scale (world units per piece unit) that fits the scope, over the scope's axes that have a size
    const axes = [0, 1, 2].filter(k => scopeSize[k] > 0 && natural[k] > 0)
    const s = axes.length ? Math.min(...axes.map(k => scopeSize[k] / natural[k])) : 1
    // in unit space a world size w is w / the holder's scale (on an axis of size 0 too: the piece keeps its depth)
    const unit = (k: number, world: number) => world / holderScale[k]
    if (fit === 'fit') return [at([0, 0, 0], [0, 1, 2].map(k => unit(k, s * natural[k]) / e[k]) as V3)]
    // tile: copies along X at the piece's proportions for the scope's height (or the fit's scale without one)
    const sy = scopeSize[1] > 0 && natural[1] > 0 ? scopeSize[1] / natural[1] : s
    const n = scopeSize[0] > 0 && natural[0] > 0 ? Math.max(1, Math.round(scopeSize[0] / (natural[0] * sy))) : 1
    const out: Mat4[] = []
    for (let i = 0; i < n; i++) {
        const x = -0.5 + (i + 0.5) / n
        out.push(at([x, 0, 0], [1 / (n * e[0]), unit(1, sy * natural[1]) / e[1], unit(2, sy * natural[2]) / e[2]]))
    }
    return out
}
