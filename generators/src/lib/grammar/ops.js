// Ported from symbios-shape 0.5.0 src/ops.rs (MIT, TheJanusStream)
//
// The operations of the grammar: the AST of a rule body. Everything here is plain JSON data in the serde form of the
// Rust types (externally tagged enums: a unit variant is its name, `"Mirror"`; a variant with data is
// `{"Extrude": expr}` or `{"Split": {"axis": "X", …}}`; field names as in Rust; `Option`s are `null`, or left out
// where the Rust field skips `None`), so a stored grammar is the same JSON as upstream's. Write it with
// `stringifyJson` (json.ts): `JSON.stringify` loses the sign of a `-0` literal.
import { exprEquals, lit } from './expr.js';
/** A plain reference, with no arguments. */
export function ruleCallNew(name) {
    return { name };
}
/** A reference with call arguments (no `args` field when the list is empty, as serde writes it). */
export function ruleCallWithArgs(name, args) {
    return args.length === 0 ? { name } : { name, args };
}
/** The call arguments (an empty list for a plain reference). */
export function ruleCallArgs(call) {
    return call.args ?? [];
}
/** Whether a call is the bare name `name`: one with arguments never is (Rust's `PartialEq<&str>`). */
export function ruleCallIs(call, name) {
    return ruleCallArgs(call).length === 0 && call.name === name;
}
/** Rust's `PartialEq` of two rule calls. */
export function ruleCallEquals(a, b) {
    const aa = ruleCallArgs(a), ba = ruleCallArgs(b);
    return a.name === b.name && aa.length === ba.length && aa.every((x, i) => exprEquals(x, ba[i]));
}
/** An absolute size, from a number. */
export function splitSizeAbs(v) {
    return { Absolute: lit(v) };
}
/** A relative size, from a number. */
export function splitSizeRel(v) {
    return { Relative: lit(v) };
}
/** A floating size, from a number. */
export function splitSizeFloat(v) {
    return { Floating: lit(v) };
}
/** The size expression, whatever the mode. */
export function splitSizeExpr(s) {
    return 'Absolute' in s ? s.Absolute : 'Relative' in s ? s.Relative : s.Floating;
}
/** The slot of an entry that is not a group. */
export function splitEntryAsSlot(e) {
    return 'Slot' in e ? e.Slot : undefined;
}
/** A face selector from its grammar name (`top` or `Top`, …; `_` is `All`). */
export function parseFaceSelector(s) {
    switch (s) {
        case 'top':
        case 'Top': return 'Top';
        case 'bottom':
        case 'Bottom': return 'Bottom';
        case 'front':
        case 'Front': return 'Front';
        case 'back':
        case 'Back': return 'Back';
        case 'left':
        case 'Left': return 'Left';
        case 'right':
        case 'Right': return 'Right';
        case 'side':
        case 'Side': return 'Side';
        case 'all':
        case 'All':
        case '_': return 'All';
        default: return undefined;
    }
}
/** An edge selector from its grammar name. */
export function parseEdgeSelector(s) {
    switch (s) {
        case 'vertical':
        case 'Vertical': return 'Vertical';
        case 'horizontal':
        case 'Horizontal': return 'Horizontal';
        case 'top':
        case 'Top': return 'Top';
        case 'bottom':
        case 'Bottom': return 'Bottom';
        case 'all':
        case 'All':
        case '_': return 'All';
        default: return undefined;
    }
}
/** An offset selector from its grammar name. */
export function parseOffsetSelector(s) {
    switch (s) {
        case 'inside':
        case 'Inside': return 'Inside';
        case 'border':
        case 'Border': return 'Border';
        case 'all':
        case 'All':
        case '_': return 'All';
        default: return undefined;
    }
}
/** A roof type from its grammar name (`gable` or `Gable`, `openGable` or `OpenGable`, …). */
export function parseRoofType(s) {
    switch (s) {
        case 'pyramid':
        case 'Pyramid': return 'Pyramid';
        case 'shed':
        case 'Shed': return 'Shed';
        case 'gable':
        case 'Gable': return 'Gable';
        case 'hip':
        case 'Hip': return 'Hip';
        case 'flat':
        case 'Flat': return 'Flat';
        case 'openGable':
        case 'OpenGable': return 'OpenGable';
        case 'boxGable':
        case 'BoxGable': return 'BoxGable';
        case 'pyramidHip':
        case 'PyramidHip': return 'PyramidHip';
        case 'butterfly':
        case 'Butterfly': return 'Butterfly';
        case 'mShaped':
        case 'MShaped': return 'MShaped';
        case 'gambrel':
        case 'Gambrel': return 'Gambrel';
        case 'mansard':
        case 'Mansard': return 'Mansard';
        case 'saltbox':
        case 'Saltbox': return 'Saltbox';
        case 'jerkinhead':
        case 'Jerkinhead': return 'Jerkinhead';
        case 'dutchGable':
        case 'DutchGable': return 'DutchGable';
        default: return undefined;
    }
}
/** A roof face selector from its grammar name (`gable`, `gableEnd` and `GableEnd` are `GableEnd`). */
export function parseRoofFaceSelector(s) {
    switch (s) {
        case 'slope':
        case 'Slope': return 'Slope';
        case 'gable':
        case 'GableEnd':
        case 'gableEnd': return 'GableEnd';
        case 'lowerSlope':
        case 'LowerSlope': return 'LowerSlope';
        case 'upperSlope':
        case 'UpperSlope': return 'UpperSlope';
        case 'hipEnd':
        case 'HipEnd': return 'HipEnd';
        case 'valleySlope':
        case 'ValleySlope': return 'ValleySlope';
        case 'outerSlope':
        case 'OuterSlope': return 'OuterSlope';
        case 'innerSlope':
        case 'InnerSlope': return 'InnerSlope';
        case 'back':
        case 'Back': return 'Back';
        case 'fascia':
        case 'Fascia': return 'Fascia';
        case 'all':
        case 'All':
        case '_': return 'All';
        default: return undefined;
    }
}
/** A config with the defaults, for the simple types. */
export function roofConfigNew(roofType, pitch) {
    return { roof_type: roofType, pitch, secondary_pitch: null, overhang: 0, ridge_offset: 0.5, fascia_depth: 0, tier_height: null };
}
/** The secondary pitch, `pitch / 2` when unset. */
export function roofConfigSecondaryPitchOrDefault(c) {
    return c.secondary_pitch ?? c.pitch / 2;
}
/** The tier height, `def` when unset. */
export function roofConfigTierHeightOr(c, def) {
    return c.tier_height ?? def;
}
/** A spec of literals from a resolved config (Rust's `From<RoofConfig>`). */
export function roofSpecFromConfig(c) {
    const spec = {
        roof_type: c.roof_type,
        pitch: lit(c.pitch),
        overhang: lit(c.overhang),
        ridge_offset: lit(c.ridge_offset),
        fascia_depth: lit(c.fascia_depth),
    };
    if (c.secondary_pitch !== null)
        spec.secondary_pitch = lit(c.secondary_pitch);
    if (c.tier_height !== null)
        spec.tier_height = lit(c.tier_height);
    return spec;
}
/** A spec of literals with `roofConfigNew`'s defaults. */
export function roofSpecNew(roofType, pitch) {
    return { roof_type: roofType, pitch: lit(pitch), overhang: lit(0), ridge_offset: lit(0.5), fascia_depth: lit(0) };
}
/** An attach selector from its grammar name. */
export function parseAttachSelector(s) {
    switch (s) {
        case 'surface':
        case 'Surface': return 'Surface';
        case 'all':
        case 'All':
        case '_': return 'All';
        default: return undefined;
    }
}
/** A weighted variant. */
export function ruleVariantWeighted(weight, ops) {
    return { selector: { Weight: weight }, ops };
}
/** The weight of a weighted variant, else `undefined`. */
export function ruleVariantWeight(v) {
    return typeof v.selector !== 'string' && 'Weight' in v.selector ? v.selector.Weight : undefined;
}
/** A carve selector from its grammar name (`rest` and `Rest` are `Remainder`). */
export function parseCarveSelector(s) {
    switch (s) {
        case 'shape':
        case 'Shape': return 'Shape';
        case 'remainder':
        case 'Remainder':
        case 'rest':
        case 'Rest': return 'Remainder';
        case 'all':
        case 'All':
        case '_': return 'All';
        default: return undefined;
    }
}
/** The variant name of an op (`"Extrude"`, `"Mirror"`, …). */
export function shapeOpKind(op) {
    return typeof op === 'string' ? op : Object.keys(op)[0];
}
