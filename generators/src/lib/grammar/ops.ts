// Ported from symbios-shape 0.5.0 src/ops.rs (MIT, TheJanusStream)
//
// The operations of the grammar: the AST of a rule body. Everything here is plain JSON data in the serde form of the
// Rust types (externally tagged enums: a unit variant is its name, `"Mirror"`; a variant with data is
// `{"Extrude": expr}` or `{"Split": {"axis": "X", …}}`; field names as in Rust; `Option`s are `null`, or left out
// where the Rust field skips `None`), so a stored grammar is the same JSON as upstream's. Write it with
// `stringifyJson` (json.ts): `JSON.stringify` loses the sign of a `-0` literal.

import {type Expr, exprEquals, lit} from './expr.js'
import type {DVec2, Vec3} from './math.js'
import type {Material} from './model.js'

/**
 * A reference to a production rule, with call arguments or not. Every successor position (bare rule ops, split
 * slots, the cases of `Comp`, `Offset`, `Roof`, `Attach`, the occlusion conditionals) is a `RuleCall`. The
 * arguments are evaluated in the calling shape's context when the child is queued; the callee binds them to its
 * parameter names.
 *
 *     Spire(4)                       // a call with one argument
 *     Split(Y) { 3: Base | ~1: Tier(depth + 1) }
 */
export interface RuleCall {
    name: string
    /** The call arguments; left out when there are none (serde skips an empty list) */
    args?: Expr[]
}

/** A plain reference, with no arguments. */
export function ruleCallNew(name: string): RuleCall {
    return {name}
}

/** A reference with call arguments (no `args` field when the list is empty, as serde writes it). */
export function ruleCallWithArgs(name: string, args: Expr[]): RuleCall {
    return args.length === 0 ? {name} : {name, args}
}

/** The call arguments (an empty list for a plain reference). */
export function ruleCallArgs(call: RuleCall): Expr[] {
    return call.args ?? []
}

/** Whether a call is the bare name `name`: one with arguments never is (Rust's `PartialEq<&str>`). */
export function ruleCallIs(call: RuleCall, name: string): boolean {
    return ruleCallArgs(call).length === 0 && call.name === name
}

/** Rust's `PartialEq` of two rule calls. */
export function ruleCallEquals(a: RuleCall, b: RuleCall): boolean {
    const aa = ruleCallArgs(a), ba = ruleCallArgs(b)
    return a.name === b.name && aa.length === ba.length && aa.every((x, i) => exprEquals(x, ba[i]))
}

/**
 * The optional snap binding of a `Split`: once the slot sizes are resolved, each interior boundary snaps to the
 * nearest registered snap-plane along the split axis with this `label`, when one is within `tolerance` world units.
 * The slots on either side stretch or shrink to absorb the shift; the total length stays.
 */
export interface SnapBinding {
    /** The group label of the snap-planes to align to (as in `RegSnap("label")`) */
    label: string
    /** The furthest a boundary may move to snap; `null` is 5% of the split axis's scope length */
    tolerance: number | null
}

/** The axis a `Split` or `Repeat` acts along. */
export type Axis = 'X' | 'Y' | 'Z'

/**
 * How a `Split` slot is sized, as in CityEngine's CGA: `Absolute` world units, `Relative` (prefix `'`) a fraction of
 * the scope's dimension, `Floating` (prefix `~`) a weight in the space left after the absolute slots. The sizes are
 * expressions, checked (finite, positive) on their values in the interpreter.
 */
export type SplitSize = {Absolute: Expr} | {Relative: Expr} | {Floating: Expr}

/** An absolute size, from a number. */
export function splitSizeAbs(v: number): SplitSize {
    return {Absolute: lit(v)}
}

/** A relative size, from a number. */
export function splitSizeRel(v: number): SplitSize {
    return {Relative: lit(v)}
}

/** A floating size, from a number. */
export function splitSizeFloat(v: number): SplitSize {
    return {Floating: lit(v)}
}

/** The size expression, whatever the mode. */
export function splitSizeExpr(s: SplitSize): Expr {
    return 'Absolute' in s ? s.Absolute : 'Relative' in s ? s.Relative : s.Floating
}

/** One slot of a `Split`: a size and the rule run on its child scope. */
export interface SplitSlot {
    size: SplitSize
    rule: RuleCall
}

/**
 * One entry of a `Split` body: a slot, or a rhythm group `{ a | b }*` whose pattern repeats to fill the space the
 * entries outside it leave. At most one group per split, none nested. The fixed entries outside the group are placed
 * first; the group tiles whole copies of its nominal width into the rest; what is left goes to floating slots
 * outside the group, or, without any, the copies stretch to close the gap exactly. Inside a copy, sizes resolve as
 * a small split of the copy's width.
 *
 *     Split(X) { 1.2: Corner | { 0.5: Pier | ~1: Win }* | 1.2: Corner }
 */
export type SplitEntry = {Slot: SplitSlot} | {Group: SplitSlot[]}

/** The slot of an entry that is not a group. */
export function splitEntryAsSlot(e: SplitEntry): SplitSlot | undefined {
    return 'Slot' in e ? e.Slot : undefined
}

/**
 * The faces `Comp(Faces)` selects: `Side` is the four sides, `All` every face not otherwise mapped. On a polygon
 * footprint (Scope.footprint) a side per edge, `Front`, `Back`, `Left` or `Right` by the box side its outward normal is
 * nearest (45°: Front or Back), and `Side` all of them.
 */
export type FaceSelector = 'Top' | 'Bottom' | 'Front' | 'Back' | 'Left' | 'Right' | 'Side' | 'All'

/** A face selector from its grammar name (`top` or `Top`, …; `_` is `All`). */
export function parseFaceSelector(s: string): FaceSelector | undefined {
    switch (s) {
    case 'top': case 'Top': return 'Top'
    case 'bottom': case 'Bottom': return 'Bottom'
    case 'front': case 'Front': return 'Front'
    case 'back': case 'Back': return 'Back'
    case 'left': case 'Left': return 'Left'
    case 'right': case 'Right': return 'Right'
    case 'side': case 'Side': return 'Side'
    case 'all': case 'All': case '_': return 'All'
    default: return undefined
    }
}

/** One case of a `Comp(Faces)` block: a face selector and its rule. */
export interface CompFaceCase {
    selector: FaceSelector
    rule: RuleCall
}

/**
 * The edges `Comp(Edges)` selects: `Vertical` (a volume's four corner posts, a face's left and right rim),
 * `Horizontal` (both rings of a volume, top and bottom of a face), `Top` and `Bottom` (one ring), `All` (every edge
 * not otherwise mapped).
 */
export type EdgeSelector = 'Vertical' | 'Horizontal' | 'Top' | 'Bottom' | 'All'

/** An edge selector from its grammar name. */
export function parseEdgeSelector(s: string): EdgeSelector | undefined {
    switch (s) {
    case 'vertical': case 'Vertical': return 'Vertical'
    case 'horizontal': case 'Horizontal': return 'Horizontal'
    case 'top': case 'Top': return 'Top'
    case 'bottom': case 'Bottom': return 'Bottom'
    case 'all': case 'All': case '_': return 'All'
    default: return undefined
    }
}

/** One case of a `Comp(Edges)` block: an edge selector and its rule. */
export interface CompEdgeCase {
    selector: EdgeSelector
    rule: RuleCall
}

/**
 * What `Comp` decomposes into: `Faces`, the six face scopes of a volume; `Edges`, zero-section edge scopes (12 for a
 * volume, 4 for a face) whose local X runs along the edge (give them thickness with `Size(scope.x, t, t)`).
 */
export type CompTarget = {Faces: CompFaceCase[]} | {Edges: CompEdgeCase[]}

/** The selectors of `Offset`: `Inside` (the inset region), `Border` (the strips around it), `All`. */
export type OffsetSelector = 'Inside' | 'Border' | 'All'

/** An offset selector from its grammar name. */
export function parseOffsetSelector(s: string): OffsetSelector | undefined {
    switch (s) {
    case 'inside': case 'Inside': return 'Inside'
    case 'border': case 'Border': return 'Border'
    case 'all': case 'All': case '_': return 'All'
    default: return undefined
    }
}

/** One case of an `Offset` block. */
export interface OffsetCase {
    selector: OffsetSelector
    rule: RuleCall
}

/**
 * The roof types of `Roof`: `Pyramid` (four triangles to one apex), `Shed` (one slope), `Gable` (two slopes to a
 * ridge, two triangular ends), `Hip` (four trapezoids to a ridge), `Flat`, `OpenGable` (a gable's slopes only),
 * `BoxGable` (slopes and rectangular ends), `PyramidHip` (four panels to one apex from a rectangle), `Butterfly`
 * (two slopes into a central valley), `MShaped` (two ridges and a valley), `Gambrel` (two pitches per slope, a barn;
 * uses the secondary pitch), `Mansard` (a gambrel on all four sides), `Saltbox` (a gable with the ridge moved by the
 * ridge offset), `Jerkinhead` (a gable with clipped hip ends, by the tier), `DutchGable` (a hip with a small gable on
 * the ridge, by the tier).
 */
export type RoofType = 'Pyramid' | 'Shed' | 'Gable' | 'Hip' | 'Flat' | 'OpenGable' | 'BoxGable' | 'PyramidHip'
    | 'Butterfly' | 'MShaped' | 'Gambrel' | 'Mansard' | 'Saltbox' | 'Jerkinhead' | 'DutchGable'

/** A roof type from its grammar name (`gable` or `Gable`, `openGable` or `OpenGable`, …). */
export function parseRoofType(s: string): RoofType | undefined {
    switch (s) {
    case 'pyramid': case 'Pyramid': return 'Pyramid'
    case 'shed': case 'Shed': return 'Shed'
    case 'gable': case 'Gable': return 'Gable'
    case 'hip': case 'Hip': return 'Hip'
    case 'flat': case 'Flat': return 'Flat'
    case 'openGable': case 'OpenGable': return 'OpenGable'
    case 'boxGable': case 'BoxGable': return 'BoxGable'
    case 'pyramidHip': case 'PyramidHip': return 'PyramidHip'
    case 'butterfly': case 'Butterfly': return 'Butterfly'
    case 'mShaped': case 'MShaped': return 'MShaped'
    case 'gambrel': case 'Gambrel': return 'Gambrel'
    case 'mansard': case 'Mansard': return 'Mansard'
    case 'saltbox': case 'Saltbox': return 'Saltbox'
    case 'jerkinhead': case 'Jerkinhead': return 'Jerkinhead'
    case 'dutchGable': case 'DutchGable': return 'DutchGable'
    default: return undefined
    }
}

/**
 * The faces `Roof` selects: `Slope` (the main slopes), `GableEnd` (the vertical ends of a gable or saltbox),
 * `LowerSlope` and `UpperSlope` (the zones of a gambrel or mansard), `HipEnd` (the clipped ends of a jerkinhead),
 * `ValleySlope` (the inward slopes of a butterfly or M), `OuterSlope` and `InnerSlope` (of an M), `Back` (the
 * vertical back wall of a shed, a sawtooth's northlight), `Fascia` (the bands under the eaves, when the fascia depth
 * is above 0; none for `Flat` and `Butterfly`), `All`.
 */
export type RoofFaceSelector = 'Slope' | 'GableEnd' | 'LowerSlope' | 'UpperSlope' | 'HipEnd' | 'ValleySlope'
    | 'OuterSlope' | 'InnerSlope' | 'Back' | 'Fascia' | 'All'

/** A roof face selector from its grammar name (`gable`, `gableEnd` and `GableEnd` are `GableEnd`). */
export function parseRoofFaceSelector(s: string): RoofFaceSelector | undefined {
    switch (s) {
    case 'slope': case 'Slope': return 'Slope'
    case 'gable': case 'GableEnd': case 'gableEnd': return 'GableEnd'
    case 'lowerSlope': case 'LowerSlope': return 'LowerSlope'
    case 'upperSlope': case 'UpperSlope': return 'UpperSlope'
    case 'hipEnd': case 'HipEnd': return 'HipEnd'
    case 'valleySlope': case 'ValleySlope': return 'ValleySlope'
    case 'outerSlope': case 'OuterSlope': return 'OuterSlope'
    case 'innerSlope': case 'InnerSlope': return 'InnerSlope'
    case 'back': case 'Back': return 'Back'
    case 'fascia': case 'Fascia': return 'Fascia'
    case 'all': case 'All': case '_': return 'All'
    default: return undefined
    }
}

/** One case of a `Roof` block. */
export interface RoofCase {
    selector: RoofFaceSelector
    rule: RuleCall
}

/** The resolved parameters of a roof (angles in degrees, lengths in world units). */
export interface RoofConfig {
    roof_type: RoofType
    /** The primary pitch from horizontal, in (0°, 90°) */
    pitch: number
    /** The secondary pitch of `Gambrel` (upper zone) and `Mansard`; `null` is `pitch / 2` */
    secondary_pitch: number | null
    /** The overhang beyond the footprint on each side; default 0 */
    overhang: number
    /** For `Saltbox`, where the ridge is, a fraction [0, 1] of the depth from the front; default 0.5 */
    ridge_offset: number
    /** The depth of the fascia bands; default 0 */
    fascia_depth: number
    /**
     * The tier of `Gambrel`, `Mansard`, `Jerkinhead` and `DutchGable`. For the pitch-break types it is the height of
     * the break (0.5: half the eave-to-ridge distance); for `Jerkinhead` the fraction of the half-depth that is
     * clipped. `null` is a default per type.
     */
    tier_height: number | null
}

/** A config with the defaults, for the simple types. */
export function roofConfigNew(roofType: RoofType, pitch: number): RoofConfig {
    return {roof_type: roofType, pitch, secondary_pitch: null, overhang: 0, ridge_offset: 0.5, fascia_depth: 0, tier_height: null}
}

/** The secondary pitch, `pitch / 2` when unset. */
export function roofConfigSecondaryPitchOrDefault(c: RoofConfig): number {
    return c.secondary_pitch ?? c.pitch / 2
}

/** The tier height, `def` when unset. */
export function roofConfigTierHeightOr(c: RoofConfig, def: number): number {
    return c.tier_height ?? def
}

/**
 * The roof parameters as the grammar writes them: expressions the interpreter evaluates into a `RoofConfig`. `pitch`
 * and `height` both set the steepness: with `height`, the pitch comes from it and the scope's half-span (CGA's
 * `byHeight`), so wings of different widths share one ridge line.
 */
export interface RoofSpec {
    roof_type: RoofType
    /** The primary pitch in degrees, in (0°, 90°); ignored when `height` is set */
    pitch: Expr
    /** The roof's rise in world units (`height=`), instead of `pitch` */
    height?: Expr
    /** The secondary pitch of `Gambrel` and `Mansard`, degrees */
    secondary_pitch?: Expr
    /** The eave overhang; default 0 */
    overhang: Expr
    /** The ridge offset fraction of `Saltbox`; default 0.5 */
    ridge_offset: Expr
    /** The fascia band depth; default 0 */
    fascia_depth: Expr
    /** The pitch-break height fraction of the tiered types */
    tier_height?: Expr
    /** Makes the ridge run along this axis (`ridge=X` / `ridge=Z`) instead of the longest one */
    ridge_axis?: Axis
}

/** A spec of literals from a resolved config (Rust's `From<RoofConfig>`). */
export function roofSpecFromConfig(c: RoofConfig): RoofSpec {
    const spec: RoofSpec = {
        roof_type: c.roof_type,
        pitch: lit(c.pitch),
        overhang: lit(c.overhang),
        ridge_offset: lit(c.ridge_offset),
        fascia_depth: lit(c.fascia_depth),
    }
    if (c.secondary_pitch !== null) spec.secondary_pitch = lit(c.secondary_pitch)
    if (c.tier_height !== null) spec.tier_height = lit(c.tier_height)
    return spec
}

/** A spec of literals with `roofConfigNew`'s defaults. */
export function roofSpecNew(roofType: RoofType, pitch: number): RoofSpec {
    return {roof_type: roofType, pitch: lit(pitch), overhang: lit(0), ridge_offset: lit(0.5), fascia_depth: lit(0)}
}

/** The selectors of `Attach`: `Surface` (the projected scope on or out of the surface), `All`. */
export type AttachSelector = 'Surface' | 'All'

/** An attach selector from its grammar name. */
export function parseAttachSelector(s: string): AttachSelector | undefined {
    switch (s) {
    case 'surface': case 'Surface': return 'Surface'
    case 'all': case 'All': case '_': return 'All'
    default: return undefined
    }
}

/** One case of an `Attach` block. */
export interface AttachCase {
    selector: AttachSelector
    rule: RuleCall
}

/**
 * How one variant of a rule is picked: `{Weight: w}` (stochastic, a relative weight among the weighted variants:
 * `70% ops | 30% ops`), `{When: cond}` (guarded: taken when the expression is non-zero, the first true guard from
 * the top wins), or `"Else"` (the fallback of a guarded rule, last). In weighted rules `else:` is parse-time sugar
 * for a weight of the remaining probability, so it never reaches the interpreter.
 */
export type VariantSelector = {Weight: number} | {When: Expr} | 'Else'

/** One alternative of a rule: how it is picked and what it does. */
export interface RuleVariant {
    selector: VariantSelector
    ops: ShapeOp[]
}

/** A weighted variant. */
export function ruleVariantWeighted(weight: number, ops: ShapeOp[]): RuleVariant {
    return {selector: {Weight: weight}, ops}
}

/** The weight of a weighted variant, else `undefined`. */
export function ruleVariantWeight(v: RuleVariant): number | undefined {
    return typeof v.selector !== 'string' && 'Weight' in v.selector ? v.selector.Weight : undefined
}

/**
 * The regions of `ShapeL` and `ShapeU`: `Shape` (the carved letter, two boxes for an L and three for a U: a letter
 * footprint is a set of boxes, never one polygon), `Remainder` (the rectangle cut away), `All`.
 */
export type CarveSelector = 'Shape' | 'Remainder' | 'All'

/** A carve selector from its grammar name (`rest` and `Rest` are `Remainder`). */
export function parseCarveSelector(s: string): CarveSelector | undefined {
    switch (s) {
    case 'shape': case 'Shape': return 'Shape'
    case 'remainder': case 'Remainder': case 'rest': case 'Rest': return 'Remainder'
    case 'all': case 'All': case '_': return 'All'
    default: return undefined
    }
}

/** One case of a `ShapeL` / `ShapeU` block. */
export interface CarveCase {
    selector: CarveSelector
    rule: RuleCall
}

/** One candidate of `Fit`: the least extent it needs, and the rule run on the whole scope when it is the first to fit. */
export interface FitCandidate {
    min_size: Expr
    rule: RuleCall
}

/**
 * An operation. Each turns the current scope into zero or more child scopes, each with a rule to derive:
 * - `{Extrude: h}`: a footprint (XZ) becomes a volume of height h (Y).
 * - `{Taper: t}`: a pyramidal taper of the top face, t in [0, 1] (1: a full pyramid).
 * - `{Rotate: [w, x, y, z]}`: a further rotation, components in grammar order, normalized when evaluated.
 * - `{Translate: [x, y, z]}`: moves the origin in local space. `{Scale: [x, y, z]}`: multiplies the size.
 * - `{Split: {axis, entries, snap}}`: divides along an axis into slots (`snap`: see `SnapBinding`); a polygon
 *   footprint is clipped to each slot (X, Z).
 * - `{SplitArea: {axis, slots}}`: divides by target areas (absolute: square units, `'`: a fraction of the face
 *   area, `~`: a share of what is left), lengths from the cross-axis extent; X and Z only.
 * - `{Fit: {axis, candidates}}`: the first candidate whose minimum fits gets the scope; none: it vanishes.
 * - `{Repeat: {axis, tile_sizes, rule}}`: tiles along an axis, cycling the sizes while the next still fits, then
 *   scales all placed tiles by `total / Σ(placed)` to fill exactly. `[t]` is a uniform repeat.
 * - `{Comp: target}`: decomposes into faces or edges (a polygon footprint's: Top, Bottom and a side per edge).
 * - `{I: meshId}`: a terminal: the scope becomes that mesh.
 * - `{Mat: material}`: sets the material that reaches the terminals (`Mat("Brick", 1800)`: with a density, the
 *   terminals get mass properties).
 * - `{Rule: call}`: runs another rule on the same scope.
 * - `{Size: [x, y, z]}`: an absolute size (CGA `s()`), each finite and not negative; 0 flattens the axis.
 * - `{Center: {x, y, z}}`: recentres the masked axes within the bounds the scope had when the rule began.
 * - `"Mirror"`: mirrors the pending face profile (`Mirror(X)`); the scope is unchanged.
 * - `{ShapeL: {front, side, cases}}`, `{ShapeU: {front, left, right, cases}}`: carve an L or U footprint.
 * - `{Align: {local_axis, target}}`: the shortest rotation that points a local axis at a world direction.
 * - `{Offset: {distance, cases}}`: an inset (distance < 0) or outset of a face: `Inside` and `Border` scopes. On a
 *   polygon footprint, in its plane: the straight skeleton's inset, or the miter outset (footprint.ts).
 * - `{Roof: {spec, cases}}`: a parametric roof on a volume; on a polygon footprint, from its straight skeleton
 *   (roof-footprint.ts).
 * - `{RegSnap: label}`: registers the scope's six face planes as snap-planes; the scope passes unchanged.
 * - `{IfClear: {rule, label?}}`, `{IfOccluded: …}`, `{IfInside: …}`, `{IfTouches: …}`: run the rule only when the
 *   scope is clear of, overlapped by, inside or touching a terminal already emitted (of the label, when given).
 * - `{Pick: {key, choices}}`: a weighted choice made once per derivation: every `Pick` with the key agrees.
 *   `choices` are `[weight, rule]` pairs.
 * - `{Label: label}`: stamps an occlusion label on this branch's terminals.
 * - `{Scatter: {volume, count, rule}}`: `count` (at most 1024) zero-size points over the top face or through the
 *   volume, from the shape's random stream.
 * - `{Polygon: points}`: a polygonal face profile for the next terminal, points in normalized [0, 1]² coordinates.
 * - `{Attach: {world_axis, cases}}`: projects a scope out of a sloped face, its Y along `world_axis`.
 * - `{Place: ops}` (threepipe's, as CityEngine's `[ … ]`; not upstream's): runs the ops on a copy of the scope, and the
 *   body goes on with the scope as it was: several parts from one box.
 */
export type ShapeOp =
    | {Extrude: Expr}
    | {Taper: Expr}
    | {Rotate: [Expr, Expr, Expr, Expr]}
    | {Translate: [Expr, Expr, Expr]}
    | {Scale: [Expr, Expr, Expr]}
    | {Split: {axis: Axis, entries: SplitEntry[], snap: SnapBinding | null}}
    | {SplitArea: {axis: Axis, slots: SplitSlot[]}}
    | {Fit: {axis: Axis, candidates: FitCandidate[]}}
    | {Repeat: {axis: Axis, tile_sizes: Expr[], rule: RuleCall}}
    | {Comp: CompTarget}
    | {I: string}
    | {Mat: Material}
    | {Rule: RuleCall}
    | {Size: [Expr, Expr, Expr]}
    | {Center: {x: boolean, y: boolean, z: boolean}}
    | 'Mirror'
    | {ShapeL: {front: Expr, side: Expr, cases: CarveCase[]}}
    | {ShapeU: {front: Expr, left: Expr, right: Expr, cases: CarveCase[]}}
    | {Align: {local_axis: Axis, target: Vec3}}
    | {Offset: {distance: Expr, cases: OffsetCase[]}}
    | {Roof: {spec: RoofSpec, cases: RoofCase[]}}
    | {RegSnap: string}
    | {IfClear: {rule: RuleCall, label?: string}}
    | {IfOccluded: {rule: RuleCall, label?: string}}
    | {IfInside: {rule: RuleCall, label?: string}}
    | {IfTouches: {rule: RuleCall, label?: string}}
    | {Pick: {key: string, choices: [number, RuleCall][]}}
    | {Label: string}
    | {Scatter: {volume: boolean, count: Expr, rule: RuleCall}}
    | {Polygon: DVec2[]}
    | {Attach: {world_axis: Vec3, cases: AttachCase[]}}
    | {Place: ShapeOp[]}

/** The variant name of an op (`"Extrude"`, `"Mirror"`, …). */
export function shapeOpKind(op: ShapeOp): string {
    return typeof op === 'string' ? op : Object.keys(op)[0]
}
