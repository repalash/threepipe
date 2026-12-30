// Ported from symbios-shape 0.5.0 src/interpreter.rs (MIT, TheJanusStream), lines 363–380 (roof cases), 478–533
// (slope rotations, fascia wall rotation) and 535–1698 (`apply_roof`: the panels of all 15 roof types, fascia bands,
// queueing the panels).
import { ShapeError } from './error.js';
import { libm, mat3FromCols, QUAT_IDENTITY, quatFromAxisAngle, quatFromMat3, quatMul, quatMulVec3, quatNormalize, VEC3_X, VEC3_Y, VEC3_Z, vec3Add, vec3Cross, vec3LengthSquared, vec3Normalize, } from './math.js';
import { roofConfigSecondaryPitchOrDefault, roofConfigTierHeightOr } from './ops.js';
import { forkState } from './rng.js';
import { scopeNew, scopeValidate } from './scope.js';
import { clampF64, MAX_QUEUE, maxF64, minF64, toRadians } from './work.js';
const FRAC_PI_2 = Math.PI / 2;
const PI = Math.PI;
/** The case of a roof face: its own selector, then `All`. */
function findRoofRule(selector, cases) {
    return cases.find(c => c.selector === selector) ?? cases.find(c => c.selector === 'All');
}
/**
 * The rotations of the four slope directions of `Roof`, as deltas in the parent scope's frame (`scope.rotation *
 * delta`). Local Z is the outward normal, local Y up the slope, as `Comp(Faces)` extended to tilted faces:
 * front (0, cos α, −sin α), back (0, cos α, +sin α), left (−sin α, cos α, 0), right (+sin α, cos α, 0).
 */
export function roofSlopeRotations(alpha) {
    // Front: the Comp-Front face (X flipped by Y-π), then tilted
    const frontRot = quatMul(quatFromAxisAngle(VEC3_X, FRAC_PI_2 - alpha), quatFromAxisAngle(VEC3_Y, PI));
    // Back: identity, tilted by α − π/2
    const backRot = quatFromAxisAngle(VEC3_X, alpha - FRAC_PI_2);
    // Left: the Comp-Left face (Y, −π/2), then tilted
    const leftRot = quatMul(quatFromAxisAngle(VEC3_Z, alpha - FRAC_PI_2), quatFromAxisAngle(VEC3_Y, -FRAC_PI_2));
    // Right: the Comp-Right face (Y, +π/2), then tilted
    const rightRot = quatMul(quatFromAxisAngle(VEC3_Z, FRAC_PI_2 - alpha), quatFromAxisAngle(VEC3_Y, FRAC_PI_2));
    return [frontRot, backRot, leftRot, rightRot];
}
/**
 * The vertical rotation of a fascia band under a slope's eave: its outward normal is the horizontal part of the
 * slope's, its local X the slope's eave direction. `undefined` when the slope has no horizontal normal (a flat roof).
 */
function slopeToWallRot(slopeRot) {
    const eaveX = quatMulVec3(slopeRot, VEC3_X);
    const slopeZ = quatMulVec3(slopeRot, VEC3_Z);
    let wallZ = [slopeZ[0], 0, slopeZ[2]];
    if (vec3LengthSquared(wallZ) < 1e-12)
        return undefined;
    wallZ = vec3Normalize(wallZ);
    let wallX = [eaveX[0], 0, eaveX[2]];
    if (vec3LengthSquared(wallX) < 1e-12)
        return undefined;
    wallX = vec3Normalize(wallX);
    const wallY = vec3Cross(wallZ, wallX);
    return quatNormalize(quatFromMat3(mat3FromCols(wallX, wallY, wallZ)));
}
const TRI_HALF = { Triangle: { peak_offset: 0.5 } };
/** The rotations of the panels of the gable ends. */
function rotY(angle) {
    return quatFromAxisAngle(VEC3_Y, angle);
}
/** The panels of a roof on `scope` (before fascia bands). */
function roofPanels(config, scope, ridgeAxis) {
    if (!Number.isFinite(config.pitch) || config.pitch <= 0 || config.pitch >= 90) {
        throw new ShapeError('InvalidRoofAngle', config.pitch);
    }
    if (!Number.isFinite(config.overhang) || config.overhang < 0)
        throw new ShapeError('InvalidNumericValue');
    const sx = scope.size[0];
    const sz = scope.size[2];
    // The ridge: honoured by the gable family, Gambrel, Saltbox, Jerkinhead and DutchGable; the hip family derives
    // its ridge from the footprint
    const ridgeX = ridgeAxis === 'X' ? true : ridgeAxis !== undefined ? false : sx >= sz;
    const o = config.overhang;
    const alpha = toRadians(config.pitch);
    const cosA = libm.cos(alpha);
    const tanA = libm.tan(alpha);
    const [frontRot, backRot, leftRot, rightRot] = roofSlopeRotations(alpha);
    // The eave overhang's drop below scope.position
    const yAnchor = -o * tanA;
    // Slope lengths from eave to ridge centre (with overhang)
    const fbLen = (sz / 2 + o) / cosA;
    const lrLen = (sx / 2 + o) / cosA;
    // The ridge height above the eave (from the depth, no overhang)
    const h = sz / 2 * tanA;
    if (!Number.isFinite(fbLen) || !Number.isFinite(lrLen) || !Number.isFinite(h))
        throw new ShapeError('InvalidNumericValue');
    let panels;
    switch (config.roof_type) {
        // One horizontal panel over the scope top (the geometry of Comp's Top)
        case 'Flat':
            panels = [[[0, 0, sz], [sx, sz, 0], quatFromAxisAngle(VEC3_X, -FRAC_PI_2), 'Slope', 'Rectangle']];
            break;
        // One slope from the front eave to the back eave
        case 'Shed': {
            const shedH = sz * tanA;
            panels = [
                [[sx + o, yAnchor, -o], [sx + 2 * o, (sz + 2 * o) / cosA, 0], frontRot, 'Slope', 'Rectangle'],
                // The high back wall under the raised eave: a sawtooth roof's glazed northlight
                [[0, 0, sz], [sx, shedH, 0], QUAT_IDENTITY, 'Back', 'Rectangle'],
                [[0, 0, 0], [sz, shedH, 0], rotY(-FRAC_PI_2), 'GableEnd', { Triangle: { peak_offset: 1 } }],
                [[sx, 0, sz], [sz, shedH, 0], rotY(FRAC_PI_2), 'GableEnd', { Triangle: { peak_offset: 0 } }],
            ];
            break;
        }
        case 'Gable':
        case 'OpenGable':
        case 'BoxGable': {
            const [slopeLen, eaveLen, ridgeH] = ridgeX
                ? [(sz / 2 + o) / cosA, sx + 2 * o, sz / 2 * tanA]
                : [(sx / 2 + o) / cosA, sz + 2 * o, sx / 2 * tanA];
            panels = ridgeX
                ? [
                    [[sx + o, yAnchor, -o], [eaveLen, slopeLen, 0], frontRot, 'Slope', 'Rectangle'],
                    [[-o, yAnchor, sz + o], [eaveLen, slopeLen, 0], backRot, 'Slope', 'Rectangle'],
                ]
                : [
                    [[-o, yAnchor, -o], [eaveLen, slopeLen, 0], leftRot, 'Slope', 'Rectangle'],
                    [[sx + o, yAnchor, sz + o], [eaveLen, slopeLen, 0], rightRot, 'Slope', 'Rectangle'],
                ];
            if (config.roof_type !== 'OpenGable') {
                const profile = () => config.roof_type === 'BoxGable' ? 'Rectangle' : { Triangle: { peak_offset: 0.5 } };
                if (ridgeX) {
                    panels.push([[0, 0, 0], [sz, ridgeH, 0], rotY(-FRAC_PI_2), 'GableEnd', profile()], [[sx, 0, sz], [sz, ridgeH, 0], rotY(FRAC_PI_2), 'GableEnd', profile()]);
                }
                else {
                    panels.push([[sx, 0, 0], [sx, ridgeH, 0], rotY(PI), 'GableEnd', profile()], [[0, 0, sz], [sx, ridgeH, 0], QUAT_IDENTITY, 'GableEnd', profile()]);
                }
            }
            break;
        }
        // For a non-square base an equal-pitch pyramid is impossible: it becomes a hip roof with a ridge
        case 'Pyramid':
        case 'PyramidHip':
        case 'Hip': {
            const eaveW = sx + 2 * o;
            const eaveD = sz + 2 * o;
            const maxRun = minF64(sx, sz) / 2 + o;
            const slopeLen = maxRun / cosA;
            let fbProfile, lrProfile;
            if (sx > sz + 1e-5) {
                fbProfile = { Trapezoid: { top_width: (sx - sz) / eaveW, offset_x: (sz / 2 + o) / eaveW } };
                lrProfile = TRI_HALF;
            }
            else if (sz > sx + 1e-5) {
                fbProfile = TRI_HALF;
                lrProfile = { Trapezoid: { top_width: (sz - sx) / eaveD, offset_x: (sx / 2 + o) / eaveD } };
            }
            else {
                fbProfile = TRI_HALF;
                lrProfile = TRI_HALF;
            }
            panels = [
                [[sx + o, yAnchor, -o], [eaveW, slopeLen, 0], frontRot, 'Slope', fbProfile],
                [[-o, yAnchor, sz + o], [eaveW, slopeLen, 0], backRot, 'Slope', fbProfile],
                [[-o, yAnchor, -o], [eaveD, slopeLen, 0], leftRot, 'Slope', lrProfile],
                [[sx + o, yAnchor, sz + o], [eaveD, slopeLen, 0], rightRot, 'Slope', lrProfile],
            ];
            break;
        }
        // Two inward slopes with a valley at z = sz/2; panels run from the valley to each eave
        case 'Butterfly': {
            // The valley is (sz/2 + o)·tan α below the eaves
            const yValley = yAnchor - (sz / 2 + o) * tanA;
            if (!Number.isFinite(yValley))
                throw new ShapeError('InvalidNumericValue');
            panels = [
                // Valley → front eave (back_rot faces −Z, the front)
                [[-o, yValley, sz / 2], [sx + 2 * o, fbLen, 0], backRot, 'ValleySlope', 'Rectangle'],
                // Valley → back eave
                [[sx + o, yValley, sz / 2], [sx + 2 * o, fbLen, 0], frontRot, 'ValleySlope', 'Rectangle'],
            ];
            break;
        }
        // Two ridges (z = sz/4 and 3sz/4) and a valley at z = sz/2: outer front, inner front, inner back, outer back
        case 'MShaped': {
            const quarter = sz / 4;
            const hM = quarter * tanA;
            if (!Number.isFinite(hM))
                throw new ShapeError('InvalidNumericValue');
            const slopeM = quarter / cosA;
            const yValley = yAnchor - hM; // the valley is h_m below the outer ridges
            panels = [
                [[sx + o, yAnchor, -o], [sx + 2 * o, slopeM, 0], frontRot, 'OuterSlope', 'Rectangle'],
                [[-o, yValley, sz / 2], [sx + 2 * o, slopeM, 0], backRot, 'InnerSlope', 'Rectangle'],
                [[sx + o, yValley, sz / 2], [sx + 2 * o, slopeM, 0], frontRot, 'InnerSlope', 'Rectangle'],
                [[-o, yAnchor, sz + o], [sx + 2 * o, slopeM, 0], backRot, 'OuterSlope', 'Rectangle'],
            ];
            break;
        }
        // A two-pitch front/back barn roof: a steep lower zone and a shallow upper zone
        case 'Gambrel': {
            const alpha2 = toRadians(roofConfigSecondaryPitchOrDefault(config));
            if (!Number.isFinite(alpha2) || alpha2 <= 0 || alpha2 >= FRAC_PI_2)
                throw new ShapeError('InvalidNumericValue');
            const cosA2 = libm.cos(alpha2);
            const tanA2 = libm.tan(alpha2);
            const tier = clampF64(roofConfigTierHeightOr(config, 0.5), 0.01, 0.99);
            const [ufr, ubr, ulr, urr] = roofSlopeRotations(alpha2);
            if (ridgeX) {
                const runZ = sz / 2 + o;
                const breakRun = clampF64(tier * runZ, o, runZ - 1e-3);
                const hBreak = breakRun * tanA;
                if (!Number.isFinite(hBreak))
                    throw new ShapeError('InvalidNumericValue');
                const lowerSlope = breakRun / cosA;
                const upperRun = runZ - breakRun;
                const upperSlope = upperRun / cosA2;
                const upperH = upperRun * tanA2;
                const yBreak = yAnchor + hBreak;
                const eaveW = sx + 2 * o;
                const wallYBreak = hBreak - o * tanA;
                const wallBreakRun = breakRun - o;
                const midW = maxF64(sz - 2 * wallBreakRun, 0);
                const lowerGable = midW > 1e-9
                    ? { Trapezoid: { top_width: midW / sz, offset_x: wallBreakRun / sz } } : TRI_HALF;
                panels = [
                    [[sx + o, yAnchor, -o], [eaveW, lowerSlope, 0], frontRot, 'LowerSlope', 'Rectangle'],
                    [[-o, yAnchor, sz + o], [eaveW, lowerSlope, 0], backRot, 'LowerSlope', 'Rectangle'],
                    [[sx + o, yBreak, -o + breakRun], [eaveW, upperSlope, 0], ufr, 'UpperSlope', 'Rectangle'],
                    [[-o, yBreak, sz + o - breakRun], [eaveW, upperSlope, 0], ubr, 'UpperSlope', 'Rectangle'],
                    [[0, 0, 0], [sz, wallYBreak, 0], rotY(-FRAC_PI_2), 'GableEnd', lowerGable],
                    [[sx, 0, sz], [sz, wallYBreak, 0], rotY(FRAC_PI_2), 'GableEnd', lowerGable],
                    [[0, wallYBreak, wallBreakRun], [midW, upperH, 0], rotY(-FRAC_PI_2), 'GableEnd', TRI_HALF],
                    [[sx, wallYBreak, sz - wallBreakRun], [midW, upperH, 0], rotY(FRAC_PI_2), 'GableEnd', TRI_HALF],
                ];
            }
            else {
                const runX = sx / 2 + o;
                const breakRun = clampF64(tier * runX, o, runX - 1e-3);
                const hBreak = breakRun * tanA;
                if (!Number.isFinite(hBreak))
                    throw new ShapeError('InvalidNumericValue');
                const lowerSlope = breakRun / cosA;
                const upperRun = runX - breakRun;
                const upperSlope = upperRun / cosA2;
                const upperH = upperRun * tanA2;
                const yBreak = yAnchor + hBreak;
                const eaveD = sz + 2 * o;
                const wallYBreak = hBreak - o * tanA;
                const wallBreakRun = breakRun - o;
                const midD = maxF64(sx - 2 * wallBreakRun, 0);
                const lowerGable = midD > 1e-9
                    ? { Trapezoid: { top_width: midD / sx, offset_x: wallBreakRun / sx } } : TRI_HALF;
                panels = [
                    [[-o, yAnchor, -o], [eaveD, lowerSlope, 0], leftRot, 'LowerSlope', 'Rectangle'],
                    [[sx + o, yAnchor, sz + o], [eaveD, lowerSlope, 0], rightRot, 'LowerSlope', 'Rectangle'],
                    [[-o + breakRun, yBreak, -o], [eaveD, upperSlope, 0], ulr, 'UpperSlope', 'Rectangle'],
                    [[sx + o - breakRun, yBreak, sz + o], [eaveD, upperSlope, 0], urr, 'UpperSlope', 'Rectangle'],
                    [[sx, 0, 0], [sx, wallYBreak, 0], rotY(PI), 'GableEnd', lowerGable],
                    [[0, 0, sz], [sx, wallYBreak, 0], QUAT_IDENTITY, 'GableEnd', lowerGable],
                    [[sx - wallBreakRun, wallYBreak, 0], [midD, upperH, 0], rotY(PI), 'GableEnd', TRI_HALF],
                    [[wallBreakRun, wallYBreak, sz], [midD, upperH, 0], QUAT_IDENTITY, 'GableEnd', TRI_HALF],
                ];
            }
            break;
        }
        // A gambrel on all four sides: 4 steep lower and 4 shallow upper panels
        case 'Mansard': {
            const alpha2 = toRadians(roofConfigSecondaryPitchOrDefault(config));
            if (!Number.isFinite(alpha2) || alpha2 <= 0 || alpha2 >= FRAC_PI_2)
                throw new ShapeError('InvalidNumericValue');
            const cosA2 = libm.cos(alpha2);
            const tier = clampF64(roofConfigTierHeightOr(config, 0.5), 0.01, 0.99);
            const maxRun = minF64(sx, sz) / 2 + o;
            const breakRun = clampF64(tier * maxRun, o, maxRun - 1e-3);
            const hBreak = breakRun * tanA;
            if (!Number.isFinite(hBreak))
                throw new ShapeError('InvalidNumericValue');
            const lowerSlope = breakRun / cosA;
            const yBreak = yAnchor + hBreak;
            const eaveW = sx + 2 * o;
            const eaveD = sz + 2 * o;
            const midW = maxF64(eaveW - 2 * breakRun, 0);
            const midD = maxF64(eaveD - 2 * breakRun, 0);
            const lowerFb = midW > 1e-9 ? { Trapezoid: { top_width: midW / eaveW, offset_x: breakRun / eaveW } } : TRI_HALF;
            const lowerLr = midD > 1e-9 ? { Trapezoid: { top_width: midD / eaveD, offset_x: breakRun / eaveD } } : TRI_HALF;
            const [ufr, ubr, ulr, urr] = roofSlopeRotations(alpha2);
            const upperRun = minF64(midW, midD) / 2;
            const upperSlope = upperRun / cosA2;
            const topW = maxF64(midW - 2 * upperRun, 0);
            const topD = maxF64(midD - 2 * upperRun, 0);
            const upperFb = topW > 1e-9 ? { Trapezoid: { top_width: topW / midW, offset_x: upperRun / midW } } : TRI_HALF;
            const upperLr = topD > 1e-9 ? { Trapezoid: { top_width: topD / midD, offset_x: upperRun / midD } } : TRI_HALF;
            panels = [
                // The lower steep slopes
                [[sx + o, yAnchor, -o], [eaveW, lowerSlope, 0], frontRot, 'LowerSlope', lowerFb],
                [[-o, yAnchor, sz + o], [eaveW, lowerSlope, 0], backRot, 'LowerSlope', lowerFb],
                [[-o, yAnchor, -o], [eaveD, lowerSlope, 0], leftRot, 'LowerSlope', lowerLr],
                [[sx + o, yAnchor, sz + o], [eaveD, lowerSlope, 0], rightRot, 'LowerSlope', lowerLr],
                // The upper shallow slopes
                [[sx + o - breakRun, yBreak, -o + breakRun], [midW, upperSlope, 0], ufr, 'UpperSlope', upperFb],
                [[-o + breakRun, yBreak, sz + o - breakRun], [midW, upperSlope, 0], ubr, 'UpperSlope', upperFb],
                [[-o + breakRun, yBreak, -o + breakRun], [midD, upperSlope, 0], ulr, 'UpperSlope', upperLr],
                [[sx + o - breakRun, yBreak, sz + o - breakRun], [midD, upperSlope, 0], urr, 'UpperSlope', upperLr],
            ];
            break;
        }
        // An asymmetric gable: the ridge `ridge_offset` of the depth from the front; the front slope has the pitch, the
        // back slope's angle comes from the ridge height and the depth behind it
        case 'Saltbox': {
            const orientZ = ridgeX;
            const depth = ridgeX ? sz : sx;
            const ridgeD = depth * config.ridge_offset;
            if (!Number.isFinite(ridgeD) || ridgeD <= 0 || ridgeD >= depth)
                throw new ShapeError('InvalidNumericValue');
            const hS = ridgeD * tanA;
            const backDepth = depth - ridgeD;
            const alphaBack = libm.atan(hS / (backDepth + o));
            const cosAb = libm.cos(alphaBack);
            if (!Number.isFinite(hS) || !Number.isFinite(alphaBack) || cosAb < 1e-9)
                throw new ShapeError('InvalidNumericValue');
            const frontLen = (ridgeD + o) / cosA;
            const backLen = (backDepth + o) / cosAb;
            if (!Number.isFinite(frontLen) || !Number.isFinite(backLen))
                throw new ShapeError('InvalidNumericValue');
            const [, backRotS, , rightRotS] = roofSlopeRotations(alphaBack);
            const peakFwd = ridgeD / depth;
            panels = orientZ
                ? [
                    [[sx + o, yAnchor, -o], [sx + 2 * o, frontLen, 0], frontRot, 'Slope', 'Rectangle'],
                    [[-o, yAnchor, sz + o], [sx + 2 * o, backLen, 0], backRotS, 'Slope', 'Rectangle'],
                    [[0, 0, 0], [sz, hS, 0], rotY(-FRAC_PI_2), 'GableEnd', { Triangle: { peak_offset: peakFwd } }],
                    [[sx, 0, sz], [sz, hS, 0], rotY(FRAC_PI_2), 'GableEnd', { Triangle: { peak_offset: 1 - peakFwd } }],
                ]
                : [
                    [[-o, yAnchor, -o], [sz + 2 * o, frontLen, 0], leftRot, 'Slope', 'Rectangle'],
                    [[sx + o, yAnchor, sz + o], [sz + 2 * o, backLen, 0], rightRotS, 'Slope', 'Rectangle'],
                    [[sx, 0, 0], [sx, hS, 0], rotY(PI), 'GableEnd', { Triangle: { peak_offset: 1 - peakFwd } }],
                    [[0, 0, sz], [sx, hS, 0], QUAT_IDENTITY, 'GableEnd', { Triangle: { peak_offset: peakFwd } }],
                ];
            break;
        }
        // A gable with clipped hip corners: hexagonal main slopes, small HipEnd triangles in the clipped corners
        case 'Jerkinhead': {
            const tier = clampF64(roofConfigTierHeightOr(config, 0.25), 0.01, 0.99);
            const orientZ = ridgeX;
            const [width, depth] = orientZ ? [sx, sz] : [sz, sx];
            const maxClip = minF64(width / 2 + o, depth / 2);
            const clipRun = clampF64(tier * depth / 2, 0, maxClip - 1e-3);
            const eaveW = width + 2 * o;
            const slopeLen = (depth / 2 + o) / cosA;
            // The clipped slope is a hexagon (#39): the eave edge, a short verge edge up each side to the hip-let's
            // corner, a clip diagonal up to each ridge end, and the ridge-span top edge; panel-local, normalized
            const ridgeSpan = width - 2 * clipRun;
            let slopeProfile;
            if (ridgeSpan > 1e-9) {
                const vergeY = (depth / 2 - clipRun) / (depth / 2 + o);
                const topInset = (clipRun + o) / eaveW;
                slopeProfile = { Polygon: [[0, 0], [1, 0], [1, vergeY], [1 - topInset, 1], [topInset, 1], [0, vergeY]] };
            }
            else
                slopeProfile = TRI_HALF;
            const trueH = depth / 2 * tanA;
            const wallH = maxF64(trueH - clipRun * tanA, 0);
            const wallProfile = clipRun > 1e-9
                ? { Trapezoid: { top_width: 2 * clipRun / depth, offset_x: (depth / 2 - clipRun) / depth } } : TRI_HALF;
            const hipBaseW = 2 * clipRun + 2 * o;
            const hipSlopeLen = (clipRun + o) / cosA;
            if (orientZ) {
                const leftHip = [-o, wallH - o * tanA, sz / 2 - clipRun - o];
                const rightHip = [sx + o, wallH - o * tanA, sz / 2 + clipRun + o];
                panels = [
                    [[sx + o, yAnchor, -o], [eaveW, slopeLen, 0], frontRot, 'Slope', slopeProfile],
                    [[-o, yAnchor, sz + o], [eaveW, slopeLen, 0], backRot, 'Slope', slopeProfile],
                    [[0, 0, 0], [sz, wallH, 0], rotY(-FRAC_PI_2), 'GableEnd', wallProfile],
                    [[sx, 0, sz], [sz, wallH, 0], rotY(FRAC_PI_2), 'GableEnd', wallProfile],
                    [leftHip, [hipBaseW, hipSlopeLen, 0], leftRot, 'HipEnd', TRI_HALF],
                    [rightHip, [hipBaseW, hipSlopeLen, 0], rightRot, 'HipEnd', TRI_HALF],
                ];
            }
            else {
                const frontHip = [sx / 2 + clipRun + o, wallH - o * tanA, -o];
                const backHip = [sx / 2 - clipRun - o, wallH - o * tanA, sz + o];
                panels = [
                    [[-o, yAnchor, -o], [eaveW, slopeLen, 0], leftRot, 'Slope', slopeProfile],
                    [[sx + o, yAnchor, sz + o], [eaveW, slopeLen, 0], rightRot, 'Slope', slopeProfile],
                    [[sx, 0, 0], [sx, wallH, 0], rotY(PI), 'GableEnd', wallProfile],
                    [[0, 0, sz], [sx, wallH, 0], QUAT_IDENTITY, 'GableEnd', wallProfile],
                    [frontHip, [hipBaseW, hipSlopeLen, 0], frontRot, 'HipEnd', TRI_HALF],
                    [backHip, [hipBaseW, hipSlopeLen, 0], backRot, 'HipEnd', TRI_HALF],
                ];
            }
            break;
        }
        // A hip roof with a small gable rising from the ridge centre; `tier_height` is the fraction of the run the lower
        // hip takes
        case 'DutchGable': {
            const tier = clampF64(roofConfigTierHeightOr(config, 0.7), 0.01, 0.99);
            const orientZ = ridgeX;
            const [width, depth] = orientZ ? [sx, sz] : [sz, sx];
            const maxRun = minF64(width, depth) / 2 + o;
            const breakRun = clampF64(tier * maxRun, o, maxRun - 1e-3);
            if (!Number.isFinite(breakRun))
                throw new ShapeError('InvalidNumericValue');
            const yBreak = yAnchor + breakRun * tanA;
            const eaveW = width + 2 * o;
            const eaveD = depth + 2 * o;
            const topW = maxF64(eaveW - 2 * breakRun, 0);
            const topD = maxF64(eaveD - 2 * breakRun, 0);
            const lowerSlopeLen = breakRun / cosA;
            const fbProfile = topW > 1e-9 ? { Trapezoid: { top_width: topW / eaveW, offset_x: breakRun / eaveW } } : TRI_HALF;
            const lrProfile = topD > 1e-9 ? { Trapezoid: { top_width: topD / eaveD, offset_x: breakRun / eaveD } } : TRI_HALF;
            const upperRun = depth / 2 + o - breakRun;
            const upperSlopeLen = upperRun / cosA;
            const upperH = upperRun * tanA;
            panels = orientZ
                ? [
                    // The lower hip, front/back and left/right
                    [[sx + o, yAnchor, -o], [eaveW, lowerSlopeLen, 0], frontRot, 'Slope', fbProfile],
                    [[-o, yAnchor, sz + o], [eaveW, lowerSlopeLen, 0], backRot, 'Slope', fbProfile],
                    [[-o, yAnchor, -o], [eaveD, lowerSlopeLen, 0], leftRot, 'Slope', lrProfile],
                    [[sx + o, yAnchor, sz + o], [eaveD, lowerSlopeLen, 0], rightRot, 'Slope', lrProfile],
                    // The upper gable, front/back
                    [[sx + o - breakRun, yBreak, -o + breakRun], [topW, upperSlopeLen, 0], frontRot, 'Slope', 'Rectangle'],
                    [[-o + breakRun, yBreak, sz + o - breakRun], [topW, upperSlopeLen, 0], backRot, 'Slope', 'Rectangle'],
                    // The small gable ends, left/right
                    [[-o + breakRun, yBreak, -o + breakRun], [topD, upperH, 0], rotY(-FRAC_PI_2), 'GableEnd', TRI_HALF],
                    [[sx + o - breakRun, yBreak, sz + o - breakRun], [topD, upperH, 0], rotY(FRAC_PI_2), 'GableEnd', TRI_HALF],
                ]
                : [
                    // The lower hip, left/right (the main slopes) and front/back (the gable ends)
                    [[-o, yAnchor, -o], [eaveW, lowerSlopeLen, 0], leftRot, 'Slope', fbProfile],
                    [[sx + o, yAnchor, sz + o], [eaveW, lowerSlopeLen, 0], rightRot, 'Slope', fbProfile],
                    [[sx + o, yAnchor, -o], [eaveD, lowerSlopeLen, 0], frontRot, 'Slope', lrProfile],
                    [[-o, yAnchor, sz + o], [eaveD, lowerSlopeLen, 0], backRot, 'Slope', lrProfile],
                    // The upper gable, left/right
                    [[-o + breakRun, yBreak, -o + breakRun], [topW, upperSlopeLen, 0], leftRot, 'Slope', 'Rectangle'],
                    [[sx + o - breakRun, yBreak, sz + o - breakRun], [topW, upperSlopeLen, 0], rightRot, 'Slope', 'Rectangle'],
                    // The small gable ends, front/back
                    [[sx + o - breakRun, yBreak, -o + breakRun], [topD, upperH, 0], rotY(PI), 'GableEnd', TRI_HALF],
                    [[-o + breakRun, yBreak, sz + o - breakRun], [topD, upperH, 0], QUAT_IDENTITY, 'GableEnd', TRI_HALF],
                ];
            break;
        }
    }
    return { panels, yAnchor };
}
/**
 * Builds a roof on `scope` and queues its panels: each a flat scope (size.z = 0) with local Z along the outward
 * normal and local Y up the slope, its exact outline in the child's `face_profile_override`. Fascia bands hang
 * below the perimeter eaves when the fascia depth is above 0.
 */
export function applyRoof(config, cases, scope, depth, material, target, splitI, splitN, rngState, ridgeAxis, label) {
    const { panels, yAnchor } = roofPanels(config, scope, ridgeAxis);
    // Fascia bands under each perimeter eave: for eave-bearing slope panels whose lower edge is at the perimeter
    // (local Y ≈ y_anchor) and whose outward normal has a horizontal part
    if (Number.isFinite(config.fascia_depth) && config.fascia_depth > 0) {
        const fasciaDepth = config.fascia_depth;
        const fascia = [];
        for (const [localOff, faceSize, rotDelta, selector] of panels) {
            if (selector !== 'Slope' && selector !== 'LowerSlope' && selector !== 'OuterSlope')
                continue;
            if (Math.abs(localOff[1] - yAnchor) > 1e-6)
                continue;
            const wallRot = slopeToWallRot(rotDelta);
            if (!wallRot)
                continue;
            fascia.push([[localOff[0], localOff[1] - fasciaDepth, localOff[2]], [faceSize[0], fasciaDepth, 0], wallRot, 'Fascia', 'Rectangle']);
        }
        panels.push(...fascia);
    }
    const { queue, model, maxTerminals } = target;
    if (queue.length + panels.length > MAX_QUEUE)
        throw new ShapeError('CapacityOverflow');
    let childOrdinal = 0n;
    for (const [localOff, faceSize, rotDelta, selector, profile] of panels) {
        const rule = findRoofRule(selector, cases);
        if (!rule)
            continue;
        // Degenerate (zero-area) panels are skipped
        if (faceSize[0] < 1e-9 || faceSize[1] < 1e-9)
            continue;
        const facePos = vec3Add(scope.position, quatMulVec3(scope.rotation, localOff));
        const faceRot = quatNormalize(quatMul(scope.rotation, rotDelta));
        const faceScope = scopeNew(facePos, faceRot, faceSize);
        scopeValidate(faceScope);
        if (model.terminals.length + queue.length >= maxTerminals)
            throw new ShapeError('CapacityOverflow');
        queue.pushBack({
            scope: faceScope, rule: rule.name, args: rule.args.slice(), depth: depth + 1, taper: 0,
            face_profile_override: profile, material, split_i: splitI, split_n: splitN,
            rng_state: forkState(rngState, childOrdinal), label,
        });
        childOrdinal++;
    }
}
