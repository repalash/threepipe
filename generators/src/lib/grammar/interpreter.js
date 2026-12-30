// Ported from symbios-shape 0.5.0 src/interpreter.rs (MIT, TheJanusStream), lines 1768–3430: the `Interpreter`
// (rule registration, attributes and styles, `derive`'s breadth-first queue) and `apply_ops`, the execution of every
// op. The helpers are in work.ts (the queue item, `select_variant`), comp.ts (splits, faces, edges, case look-ups),
// roof.ts (`apply_roof`) and query.ts (occlusion, snap planes).
//
// The interpreter owns named rules, each with one or more variants (one for a deterministic rule). A derivation
// starts from a root scope and rule and expands rules breadth-first until every branch ends: in an explicit
// `I(mesh)`, or in a reference to an unknown rule, which is an implicit `I(name)` terminal (leaf shorthand).
import { ShapeError } from './error.js';
import { MAX_RULE_ARGS } from './grammar.js';
import { libm, quatFromAxisAngle, quatFromRotationArc, quatInverse, quatMul, quatMulVec3, quatNormalize, VEC3_X, VEC3_Y, VEC3_Z, VEC3_ZERO, vec3Add, vec3Cross, vec3Dot, vec3IsFinite, vec3LengthSquared, vec3Mul, vec3Normalize, vec3Sub, } from './math.js';
import { shapeModelNew, taperToProfile, terminalNewProfiled } from './model.js';
import { axisVec, edgeDescs, faceDescs, findAttachRule, findCarveRule, findEdgeRule, findFaceRule, findOffsetRule, mirrorProfile, resolveSplitSizes, sliceScope, } from './comp.js';
import { cleanPolygon, footprintEdges, footprintFaces, offsetFootprint, pointInPolygon, slicePieces, subBoxPieces, } from './footprint.js';
import { registerScopeSnapPlanes, scopeInsideTerminal, scopeObbOverlapsTerminal, scopeTouchesTerminal, snapSplitBoundaries } from './query.js';
import { fnv1a, forkState, Pcg64, splitmix64, u64 } from './rng.js';
import { applyRoof } from './roof.js';
import { applyFootprintRoof, footprintRoofRun } from './roof-footprint.js';
import { footprintIsRectangle, footprintScope, scopeFootprintLocal, scopeNew, scopeValidate } from './scope.js';
import { clampF64, evalIn, MAX_DEPTH, MAX_QUEUE, MAX_SCATTER_POINTS, MAX_SPLIT_CHILDREN, MAX_TERMINALS, maxF64, minF64, selectVariant, WorkQueue, } from './work.js';
function ruleVariantWeighted(weight, ops) {
    return { selector: { Weight: weight }, ops };
}
function checkParams(params) {
    if (params.length > MAX_RULE_ARGS) {
        throw new ShapeError('ParseError', `rule declares ${params.length} parameters (max ${MAX_RULE_ARGS})`);
    }
    for (let i = 0; i < params.length; i++) {
        if (params.slice(0, i).includes(params[i]))
            throw new ShapeError('ParseError', `duplicate rule parameter name: ${params[i]}`);
    }
}
/**
 * The CGA shape grammar derivation engine. Register rules by name, then `derive` from a root scope and rule name:
 * rules expand breadth-first until every branch ends in a terminal. Stochastic choices draw from per-shape streams
 * seeded from `seed`, so the same seed always gives the same model.
 */
export class Interpreter {
    constructor() {
        this._rules = new Map();
        /** Host attribute overrides (`setAttr`): the strongest knob, over declarations and styles */
        this._attrs = new Map();
        /** `const Name = value` declarations (not overridable) */
        this._consts = new Map();
        /** `attr Name = value` declaration defaults (overridden by the style, then the host) */
        this._attrDefaults = new Map();
        /** The `style` override sets, flattened over their `extends` base when declared */
        this._styles = new Map();
        /** The deepest rule recursion; past it, `DepthLimitExceeded`. Default 64 */
        this.max_depth = MAX_DEPTH;
        /** The most terminals of one derivation; past it, `CapacityOverflow`. Default 100 000 */
        this.max_terminals = MAX_TERMINALS;
        /** Set to a list, `derive` puts in it where each terminal came from (the model's terminals, in order): parts.ts */
        this.traces = null;
        /** The seed of the stochastic choices (a u64): each `derive` starts its streams from it. Default 0 */
        this.seed = 0;
    }
    /** Registers one parsed statement: a rule, `attr`, `const` or `style`. */
    addStatement(stmt) {
        if ('Rule' in stmt)
            return this.addGrammarRule(stmt.Rule);
        if ('Attr' in stmt) {
            this._attrDefaults.set(stmt.Attr.name, stmt.Attr.value);
            return;
        }
        if ('Const' in stmt) {
            this._consts.set(stmt.Const.name, stmt.Const.value);
            return;
        }
        const { name, extends: base, overrides } = stmt.Style;
        let flat = [];
        if (base !== null) {
            const b = this._styles.get(base);
            if (!b)
                throw new ShapeError('ParseError', `style \`${name}\` extends unknown style \`${base}\``);
            flat = b.map(([k, v]) => [k, v]);
        }
        for (const [k, v] of overrides)
            flat.push([k, v]);
        this._styles.set(name, flat);
    }
    /** Selects a declared style: its overrides apply at derivation (below `setAttr`, above `attr` defaults). */
    setStyle(name) {
        if (!this._styles.has(name))
            throw new ShapeError('ParseError', `unknown style \`${name}\``);
        this._activeStyle = name;
    }
    /** Clears the active style. */
    clearStyle() {
        this._activeStyle = undefined;
    }
    /** The names expressions see in a derivation: consts, then `attr` defaults, the style's overrides, `setAttr`. */
    _effectiveGlobals() {
        const g = new Map(this._consts);
        for (const [k, v] of this._attrDefaults)
            g.set(k, v);
        if (this._activeStyle !== undefined) {
            const overrides = this._styles.get(this._activeStyle);
            if (overrides)
                for (const [k, v] of overrides)
                    g.set(k, v);
        }
        for (const [k, v] of this._attrs)
            g.set(k, v);
        return g;
    }
    /** The rule table (name → definition). */
    rules() {
        return this._rules;
    }
    /** Sets an attribute grammar expressions read: the host's channel to parameterize a grammar before `derive`. */
    setAttr(name, value) {
        this._attrs.set(name, value);
    }
    /** The host attribute overrides. */
    attrs() {
        return this._attrs;
    }
    /** Sets a rule's variants as they are (no checks), keeping its declared parameters (for genetics snapshots). */
    setVariants(name, variants) {
        const params = this._rules.get(name)?.params.slice() ?? [];
        this._rules.set(name, { params, variants });
    }
    /** Registers a deterministic rule. */
    addRule(name, ops) {
        this._rules.set(name, { params: [], variants: [ruleVariantWeighted(1, ops)] });
    }
    /** Registers a rule parsed from text: parameters, weighted or guarded variants. `NIL` is reserved. */
    addGrammarRule(rule) {
        if (rule.name === 'NIL')
            throw new ShapeError('ParseError', '`NIL` is reserved and cannot be defined as a rule');
        this.addRuleVariants(rule.name, rule.params, rule.variants);
    }
    /** Registers a rule from variants, checked: all weighted, or `when` guards with at most a trailing `else`. */
    addRuleVariants(name, params, variants) {
        checkParams(params);
        const nWeight = variants.filter(v => typeof v.selector !== 'string' && 'Weight' in v.selector).length;
        const nGuard = variants.length - nWeight;
        if (nWeight > 0 && nGuard > 0)
            throw new ShapeError('ParseError', 'rule mixes weighted and guarded variants');
        for (let i = 0; i < variants.length; i++) {
            const s = variants[i].selector;
            if (s === 'Else') {
                if (i + 1 !== variants.length)
                    throw new ShapeError('ParseError', '`else:` must be the last variant');
            }
            else if ('Weight' in s) {
                if (!Number.isFinite(s.Weight) || s.Weight < 0)
                    throw new ShapeError('InvalidNumericValue');
            }
        }
        this._rules.set(name, { params, variants });
    }
    /** Registers a rule with parameter names and weighted variants `[weight, ops]`. */
    addRuleDef(name, params, variants) {
        checkParams(params);
        for (const [w] of variants)
            if (!Number.isFinite(w) || w < 0)
                throw new ShapeError('InvalidNumericValue');
        this._rules.set(name, { params, variants: variants.map(([w, ops]) => ruleVariantWeighted(w, ops)) });
    }
    /** Registers a stochastic rule of weighted alternatives `[weight, ops]` (weights need not sum to 1). */
    addWeightedRules(name, variants) {
        for (const [w] of variants)
            if (!Number.isFinite(w) || w < 0)
                throw new ShapeError('InvalidNumericValue');
        this._rules.set(name, { params: [], variants: variants.map(([w, ops]) => ruleVariantWeighted(w, ops)) });
    }
    /** Whether a rule `name` is registered. */
    hasRule(name) {
        return this._rules.has(name);
    }
    /**
     * Derives the model from `rootScope` and `rootRule`: a breadth-first queue expands rules until every branch ends
     * in `I(mesh)` or an unknown rule (an implicit terminal). Throws a `ShapeError`. A root scope with a `footprint`
     * (`scopeFromFootprint`: a lot drawn as a polygon) derives on that polygon: the ops keep, clip and decompose it
     * (Scope, footprint.ts).
     */
    derive(rootScope, rootRule) {
        scopeValidate(rootScope);
        const seed = u64(this.seed);
        const model = shapeModelNew();
        const queue = new WorkQueue();
        const globals = this._effectiveGlobals();
        queue.pushBack({
            scope: rootScope, rule: rootRule, args: [], depth: 0, taper: 0, face_profile_override: null, material: null,
            split_i: 0, split_n: 1, rng_state: splitmix64(seed), label: null,
            ...this.traces ? { trace: { rule: rootRule, scope: rootScope, up: null } } : {},
        });
        // what a shape made: its terminals and the shapes it queued come from it
        const traced = (item) => {
            if (!this.traces)
                return;
            while (this.traces.length < model.terminals.length)
                this.traces.push(item.trace);
            for (const q of queue.since(mark))
                q.trace = { rule: q.rule, scope: q.scope, up: item.trace };
        };
        let mark = 0;
        for (let item = queue.popFront(); item; item = queue.popFront()) {
            if (queue.length > MAX_QUEUE)
                throw new ShapeError('CapacityOverflow');
            if (item.depth > this.max_depth)
                throw new ShapeError('DepthLimitExceeded', this.max_depth);
            // `NIL`, the reserved vanish rule: the shape is dropped without a terminal
            if (item.rule === 'NIL')
                continue;
            mark = queue.mark;
            // One stream per shape: the variant choice and every rand() of the body, in body order
            const itemRng = Pcg64.seedFromU64(item.rng_state);
            const def = this._rules.get(item.rule);
            if (!def) {
                // An unknown rule is an implicit I(rule_name) terminal
                if (model.terminals.length >= this.max_terminals)
                    throw new ShapeError('CapacityOverflow');
                const profile = item.face_profile_override ?? taperProfile(item.scope, item.taper);
                model.terminals.push(makeTerminal(item.scope, item.rule, profile, item.material, item.label));
                traced(item);
                continue;
            }
            // The call arguments bind to the callee's parameters
            if (def.params.length !== item.args.length) {
                throw new ShapeError('ArityMismatch', `rule \`${item.rule}\` expects ${def.params.length} argument(s), got ${item.args.length}`);
            }
            const params = def.params.map((p, i) => [p, item.args[i]]);
            const ops = selectVariant(def.variants, item.scope, item.split_i, item.split_n, item.depth, params, globals, itemRng);
            if (item.trace)
                item.trace.branch = def.variants.findIndex(v => v.ops === ops);
            this._applyOps(item, ops, params, seed, globals, itemRng, queue, model);
            traced(item);
        }
        return model;
    }
    /**
     * Runs the ops of one rule invocation. Transformations change the scope in place; the first branching op
     * (Split, Comp, Repeat…) or terminal op (I, a rule reference) ends the body by queueing work items. A body
     * that runs out of ops discards its shape (CGA's empty successor).
     */
    _applyOps(item, ops, params, seed, globals, rng, queue, model) {
        let scope = item.scope;
        // The rule-entry scope, for `Center`
        const entryScope = item.scope;
        let taper = item.taper;
        let faceProfile = item.face_profile_override;
        let material = item.material;
        let label = item.label;
        const { depth, split_i: splitI, split_n: splitN, rng_state: rngState } = item;
        const ev = (e) => evalIn(e, scope, splitI, splitN, depth, params, globals, rng);
        // Sequential child seed states: one branching op runs per body, so ordinals are stable push-order indices
        let childOrdinal = 0n;
        const fork = () => forkState(rngState, childOrdinal++);
        const evArgs = (call) => (call.args ?? []).map(ev);
        const takeProfile = () => {
            const p = faceProfile;
            faceProfile = null;
            return p;
        };
        const child = (s, rule, args, over = {}) => ({
            scope: s, rule: rule.name, args, depth: depth + 1, taper: 0, face_profile_override: null, material,
            split_i: splitI, split_n: splitN, rng_state: fork(), label, ...over,
        });
        for (const op of ops) {
            if (op === 'Mirror') {
                if (faceProfile)
                    faceProfile = mirrorProfile(faceProfile);
                continue;
            }
            // ── Transformations
            if ('Extrude' in op) {
                const h = ev(op.Extrude);
                if (h <= 0)
                    throw new ShapeError('InvalidNumericValue');
                // A face scope (size.z == 0, size.y > 0) is pushed outward along its normal (local Z); a footprint
                // (size.y == 0) gets its height
                const [sx, sy, sz] = scope.size;
                scope = { ...scope, size: Math.abs(sz) < 1e-9 && Math.abs(sy) > 1e-9 ? [sx, sy, h] : [sx, h, sz] };
            }
            else if ('Taper' in op) {
                taper = clampF64(ev(op.Taper), 0, 1);
            }
            else if ('Rotate' in op) {
                const [we, xe, ye, ze] = op.Rotate;
                const w = ev(we), x = ev(xe), y = ev(ye), z = ev(ze);
                // A degenerate quaternion is no rotation; non-unit ones are normalized (glam's `q * v` assumes unit)
                const lenSq = w * w + x * x + y * y + z * z;
                if (!Number.isFinite(lenSq) || lenSq < 1e-12)
                    throw new ShapeError('InvalidNumericValue');
                const q = [x, y, z, w];
                scope = { ...scope, rotation: quatNormalize(quatMul(scope.rotation, quatNormalize(q))) };
            }
            else if ('Translate' in op) {
                const v = [ev(op.Translate[0]), ev(op.Translate[1]), ev(op.Translate[2])];
                scope = { ...scope, position: vec3Add(scope.position, quatMulVec3(scope.rotation, v)) };
                // Two finite values can add to infinity
                if (!vec3IsFinite(scope.position))
                    throw new ShapeError('InvalidNumericValue');
            }
            else if ('Scale' in op) {
                const v = [ev(op.Scale[0]), ev(op.Scale[1]), ev(op.Scale[2])];
                if (v[0] <= 0 || v[1] <= 0 || v[2] <= 0)
                    throw new ShapeError('InvalidNumericValue');
                scope = { ...scope, size: vec3Mul(scope.size, v) };
                // Two finite scales can multiply to infinity, and ∞ − ∞ later is NaN
                if (!vec3IsFinite(scope.size))
                    throw new ShapeError('InvalidNumericValue');
            }
            else if ('Mat' in op) {
                material = { id: op.Mat.id, density: op.Mat.density };
            }
            else if ('Label' in op) {
                label = op.Label;
            }
            else if ('Size' in op) {
                const v = [ev(op.Size[0]), ev(op.Size[1]), ev(op.Size[2])];
                if (v[0] < 0 || v[1] < 0 || v[2] < 0)
                    throw new ShapeError('InvalidNumericValue');
                scope = { ...scope, size: v };
            }
            else if ('Center' in op) {
                // The offset from the rule-entry frame, in its local axes
                const l = quatMulVec3(quatInverse(entryScope.rotation), vec3Sub(scope.position, entryScope.position));
                const local = [l[0], l[1], l[2]];
                if (op.Center.x)
                    local[0] = (entryScope.size[0] - scope.size[0]) / 2;
                if (op.Center.y)
                    local[1] = (entryScope.size[1] - scope.size[1]) / 2;
                if (op.Center.z)
                    local[2] = (entryScope.size[2] - scope.size[2]) / 2;
                scope = { ...scope, position: vec3Add(entryScope.position, quatMulVec3(entryScope.rotation, local)) };
                if (!vec3IsFinite(scope.position))
                    throw new ShapeError('InvalidNumericValue');
            }
            else if ('ShapeL' in op || 'ShapeU' in op) {
                // ── Branching: ShapeL / ShapeU footprint carving
                const [sx, sy, sz] = scope.size;
                let parts;
                let cases;
                if ('ShapeL' in op) {
                    const d = ev(op.ShapeL.front);
                    const w = ev(op.ShapeL.side);
                    if (d <= 0 || w <= 0 || d >= sz - 1e-9 || w >= sx - 1e-9)
                        throw new ShapeError('InvalidNumericValue');
                    // The front bar (full width), the side leg (the rest of the depth), the remainder
                    parts = [
                        ['Shape', VEC3_ZERO, [sx, sy, d]],
                        ['Shape', [0, 0, d], [w, sy, sz - d]],
                        ['Remainder', [w, 0, d], [sx - w, sy, sz - d]],
                    ];
                    cases = op.ShapeL.cases;
                }
                else {
                    const d = ev(op.ShapeU.front);
                    const wl = ev(op.ShapeU.left);
                    const wr = ev(op.ShapeU.right);
                    if (d <= 0 || wl <= 0 || wr <= 0 || d >= sz - 1e-9 || wl + wr >= sx - 1e-9)
                        throw new ShapeError('InvalidNumericValue');
                    parts = [
                        ['Shape', VEC3_ZERO, [sx, sy, d]],
                        ['Shape', [0, 0, d], [wl, sy, sz - d]],
                        ['Shape', [sx - wr, 0, d], [wr, sy, sz - d]],
                        ['Remainder', [wl, 0, d], [sx - wl - wr, sy, sz - d]],
                    ];
                    cases = op.ShapeU.cases;
                }
                if (queue.length + parts.length > MAX_QUEUE)
                    throw new ShapeError('CapacityOverflow');
                for (const [selector, localOff, size] of parts) {
                    const c = findCarveRule(selector, cases);
                    if (!c)
                        continue;
                    if (scope.footprint) {
                        // a footprint: each part's piece of the polygon (none where the part misses it)
                        const pieces = subBoxPieces(scope, localOff, size);
                        if (pieces.length === 0)
                            continue;
                        const args = evArgs(c.rule);
                        for (const s of pieces) {
                            scopeValidate(s);
                            queue.pushBack(child(s, c.rule, args));
                        }
                        continue;
                    }
                    const s = scopeNew(vec3Add(scope.position, quatMulVec3(scope.rotation, localOff)), scope.rotation, size);
                    scopeValidate(s);
                    queue.pushBack(child(s, c.rule, evArgs(c.rule)));
                }
                return;
            }
            else if ('Polygon' in op) {
                const verts = op.Polygon;
                if (verts.length < 3)
                    throw new ShapeError('InvalidNumericValue');
                for (const v of verts)
                    if (!Number.isFinite(v[0]) || !Number.isFinite(v[1]))
                        throw new ShapeError('InvalidNumericValue');
                faceProfile = { Polygon: verts.map(v => [v[0], v[1]]) };
            }
            else if ('RegSnap' in op) {
                // ── Snap-plane registration
                registerScopeSnapPlanes(scope, op.RegSnap, model.snap_planes);
            }
            else if ('IfClear' in op || 'IfOccluded' in op || 'IfInside' in op || 'IfTouches' in op) {
                // ── Conditionals: they test the model so far; the body ends either way
                const here = scope;
                let body;
                let test;
                let want;
                if ('IfClear' in op)
                    [body, test, want] = [op.IfClear, t => scopeObbOverlapsTerminal(here, t), false];
                else if ('IfOccluded' in op)
                    [body, test, want] = [op.IfOccluded, t => scopeObbOverlapsTerminal(here, t), true];
                else if ('IfInside' in op)
                    [body, test, want] = [op.IfInside, t => scopeInsideTerminal(here, t), true];
                else
                    [body, test, want] = [op.IfTouches, t => scopeTouchesTerminal(here, t), true];
                const filt = body.label;
                const hit = model.terminals.some(t => (filt === undefined || t.label === filt) && test(t));
                if (hit === want) {
                    if (queue.length >= MAX_QUEUE)
                        throw new ShapeError('CapacityOverflow');
                    const args = evArgs(body.rule);
                    queue.pushBack(child(scope, body.rule, args, { taper, face_profile_override: takeProfile() }));
                }
                return;
            }
            else if ('Pick' in op) {
                // ── Coordination: the index is a function of (seed, key): every Pick of the key agrees
                const choices = op.Pick.choices;
                if (choices.length === 0)
                    return;
                const pickRng = Pcg64.seedFromU64(splitmix64(seed ^ fnv1a(op.Pick.key)));
                let total = -0; // Rust's f64 sum starts at -0.0
                for (const [w] of choices)
                    total += w;
                let chosen;
                if (total <= 0)
                    chosen = choices[0][1];
                else {
                    const r = pickRng.randomF64() * total;
                    let acc = 0;
                    chosen = choices[choices.length - 1][1];
                    for (const [w, call] of choices) {
                        acc += w;
                        if (r < acc) {
                            chosen = call;
                            break;
                        }
                    }
                }
                if (queue.length >= MAX_QUEUE)
                    throw new ShapeError('CapacityOverflow');
                const args = evArgs(chosen);
                queue.pushBack(child(scope, chosen, args, { taper, face_profile_override: takeProfile() }));
                return;
            }
            else if ('Scatter' in op) {
                // ── Branching: Scatter
                const nF = ev(op.Scatter.count);
                if (nF < 0)
                    throw new ShapeError('InvalidNumericValue');
                const n = Math.min(Math.floor(nF), MAX_SCATTER_POINTS);
                if (queue.length + n > MAX_QUEUE)
                    throw new ShapeError('CapacityOverflow');
                if (scope.footprint) {
                    // a footprint: the points drawn as for its box, those outside the polygon dropped (the draws are
                    // the box's, so a point keeps its place as the polygon changes), the rest numbered in order
                    const local = scopeFootprintLocal(scope);
                    const kept = [];
                    for (let i = 0; i < n; i++) {
                        const px = rng.randomF64() * scope.size[0];
                        const py = op.Scatter.volume ? rng.randomF64() * scope.size[1] : scope.size[1];
                        const pz = rng.randomF64() * scope.size[2];
                        if (pointInPolygon(px, pz, local))
                            kept.push([px, py, pz]);
                    }
                    for (let i = 0; i < kept.length; i++) {
                        const s = scopeNew(vec3Add(scope.position, quatMulVec3(scope.rotation, kept[i])), scope.rotation, VEC3_ZERO);
                        scopeValidate(s);
                        const args = evArgs(op.Scatter.rule);
                        queue.pushBack(child(s, op.Scatter.rule, args, { split_i: i, split_n: kept.length }));
                    }
                    return;
                }
                for (let i = 0; i < n; i++) {
                    const px = rng.randomF64() * scope.size[0];
                    const py = op.Scatter.volume ? rng.randomF64() * scope.size[1] : scope.size[1];
                    const pz = rng.randomF64() * scope.size[2];
                    const s = scopeNew(vec3Add(scope.position, quatMulVec3(scope.rotation, [px, py, pz])), scope.rotation, VEC3_ZERO);
                    scopeValidate(s);
                    const args = evArgs(op.Scatter.rule);
                    queue.pushBack(child(s, op.Scatter.rule, args, { split_i: i, split_n: n }));
                }
                return;
            }
            else if ('Align' in op) {
                // ── Transform: Align. length² can overflow to infinity for large finite vectors, and normalize would
                // then give zero and a silent no-op
                const target = op.Align.target;
                const lenSq = vec3LengthSquared(target);
                if (!vec3IsFinite(target) || !Number.isFinite(lenSq) || lenSq < 1e-12)
                    throw new ShapeError('InvalidAlignTarget');
                const targetNorm = vec3Normalize(target);
                const current = quatMulVec3(scope.rotation, axisVec(op.Align.local_axis));
                // The shortest arc, with a 180° fallback for antiparallel vectors about the cardinal axis least
                // parallel to `current`
                const dot = vec3Dot(current, targetNorm);
                let q;
                if (Math.abs(dot + 1) < 1e-9) {
                    const ax = Math.abs(current[0]), ay = Math.abs(current[1]), az = Math.abs(current[2]);
                    const perp = ax <= ay && ax <= az ? vec3Normalize(vec3Cross(current, VEC3_X))
                        : ay <= az ? vec3Normalize(vec3Cross(current, VEC3_Y)) : vec3Normalize(vec3Cross(current, VEC3_Z));
                    q = quatFromAxisAngle(perp, Math.PI);
                }
                else
                    q = quatFromRotationArc(current, targetNorm);
                scope = { ...scope, rotation: quatNormalize(quatMul(q, scope.rotation)) };
            }
            else if ('Offset' in op) {
                // ── Branching: Offset. A negative distance insets; a positive one outsets
                const distance = ev(op.Offset.distance);
                if (distance === 0)
                    throw new ShapeError('InvalidNumericValue');
                // a horizontal rectangle (a lot: size.y 0, its area in XZ) is offset in its plane as the footprint of its
                // rectangle: upstream's box Offset works in a face's XY and failed on it (an inset beyond its zero Y);
                // a face (size.z 0) keeps the box Offset below
                const flatLot = !scope.footprint && Math.abs(scope.size[1]) < 1e-9 && scope.size[0] > 1e-9 && scope.size[2] > 1e-9;
                const fp = flatLot ? footprintScope(scope, cleanPolygon([[0, 0], [scope.size[0], 0], [scope.size[0], scope.size[2]], [0, scope.size[2]]]), 0, 0) : scope;
                if (fp?.footprint) {
                    // a footprint: in its plane, by its polygon (offsetFootprint); the border pieces numbered by edge
                    if (!Number.isFinite(distance))
                        throw new ShapeError('InvalidNumericValue');
                    const { inside: ins, border: bor, edges } = offsetFootprint(fp, distance);
                    if (queue.length + ins.length + bor.length > MAX_QUEUE)
                        throw new ShapeError('CapacityOverflow');
                    const insideRule = findOffsetRule('Inside', op.Offset.cases);
                    if (insideRule) {
                        for (const s of ins) {
                            scopeValidate(s);
                            queue.pushBack(child(s, insideRule, evArgs(insideRule)));
                        }
                    }
                    const borderRule = findOffsetRule('Border', op.Offset.cases);
                    if (borderRule) {
                        for (const b of bor) {
                            scopeValidate(b.scope);
                            queue.pushBack(child(b.scope, borderRule, evArgs(borderRule), { split_i: b.edge, split_n: edges }));
                        }
                    }
                    return;
                }
                const inset = -distance;
                const [sx, sy] = scope.size;
                const insideW = sx - 2 * inset;
                const insideH = sy - 2 * inset;
                // A non-finite size would make NaN, which passes `< 0`
                if (!Number.isFinite(insideW) || !Number.isFinite(insideH) || insideW < 0 || insideH < 0) {
                    throw new ShapeError('OffsetTooLarge');
                }
                const cases = op.Offset.cases;
                const inside = findOffsetRule('Inside', cases);
                if (inside) {
                    if (queue.length >= MAX_QUEUE)
                        throw new ShapeError('CapacityOverflow');
                    const s = scopeNew(vec3Add(scope.position, quatMulVec3(scope.rotation, [inset, inset, 0])), scope.rotation, [insideW, insideH, 0]);
                    scopeValidate(s);
                    queue.pushBack(child(s, inside, evArgs(inside)));
                }
                const border = findOffsetRule('Border', cases);
                if (border) {
                    // 4 strips: bottom, top, left, right
                    const strips = [
                        [[0, 0, 0], [sx, inset, 0]],
                        [[0, sy - inset, 0], [sx, inset, 0]],
                        [[0, inset, 0], [inset, sy - 2 * inset, 0]],
                        [[sx - inset, inset, 0], [inset, sy - 2 * inset, 0]],
                    ];
                    if (queue.length + strips.length > MAX_QUEUE)
                        throw new ShapeError('CapacityOverflow');
                    for (const [localOff, stripSize] of strips) {
                        const s = scopeNew(vec3Add(scope.position, quatMulVec3(scope.rotation, localOff)), scope.rotation, stripSize);
                        scopeValidate(s);
                        queue.pushBack(child(s, border, evArgs(border)));
                    }
                }
                return;
            }
            else if ('Roof' in op) {
                // ── Branching: Roof. `height=` overrides the pitch: the rise over half the narrower span (a shed's
                // full depth), so wings of different widths with one height meet at one ridge line
                const { spec, cases } = op.Roof;
                let pitch;
                if (spec.height !== undefined) {
                    const h = ev(spec.height);
                    if (h <= 0)
                        throw new ShapeError('InvalidNumericValue');
                    // a polygon footprint: its longest run, the straight skeleton's deepest point
                    const run = scope.footprint && !footprintIsRectangle(scope.footprint) ? maxF64(footprintRoofRun(scope, spec.roof_type), 1e-9)
                        : spec.roof_type === 'Shed' ? maxF64(scope.size[2], 1e-9) : maxF64(minF64(scope.size[0], scope.size[2]) / 2, 1e-9);
                    pitch = libm.atan(h / run) * (180 / Math.PI);
                }
                else
                    pitch = ev(spec.pitch);
                const secondaryPitch = spec.secondary_pitch !== undefined ? ev(spec.secondary_pitch) : null;
                const tierHeight = spec.tier_height !== undefined ? ev(spec.tier_height) : null;
                const overhang = ev(spec.overhang);
                const ridgeOffset = ev(spec.ridge_offset);
                const fasciaDepth = ev(spec.fascia_depth);
                const config = {
                    roof_type: spec.roof_type, pitch, secondary_pitch: secondaryPitch, overhang, ridge_offset: ridgeOffset,
                    fascia_depth: fasciaDepth, tier_height: tierHeight,
                };
                const resolved = [];
                for (const c of cases)
                    resolved.push({ selector: c.selector, name: c.rule.name, args: evArgs(c.rule) });
                const target = { queue, model, maxTerminals: this.max_terminals };
                // a footprint: roof-footprint.ts (a rectangle's but Flat as the box's, from its box)
                if (scope.footprint && (config.roof_type === 'Flat' || !footprintIsRectangle(scope.footprint))) {
                    applyFootprintRoof(config, resolved, scope, depth, material, target, splitI, splitN, rngState, label);
                    return;
                }
                const box = scope.footprint ? scopeNew(scope.position, scope.rotation, scope.size) : scope;
                applyRoof(config, resolved, box, depth, material, target, splitI, splitN, rngState, spec.ridge_axis, label);
                return;
            }
            else if ('Attach' in op) {
                // ── Branching: Attach: a flat scope at the same corner, its Y along the world axis
                const worldAxis = op.Attach.world_axis;
                const lenSq = vec3LengthSquared(worldAxis);
                if (!vec3IsFinite(worldAxis) || !Number.isFinite(lenSq) || lenSq < 1e-12)
                    throw new ShapeError('InvalidAlignTarget');
                const axisNorm = vec3Normalize(worldAxis);
                const rot = quatFromRotationArc(VEC3_Y, axisNorm);
                const s = scopeNew(scope.position, quatNormalize(rot), [scope.size[0], scope.size[1], 0]);
                scopeValidate(s);
                const rule = findAttachRule('Surface', op.Attach.cases);
                if (rule) {
                    if (queue.length >= MAX_QUEUE)
                        throw new ShapeError('CapacityOverflow');
                    queue.pushBack(child(s, rule, evArgs(rule)));
                }
                return;
            }
            else if ('Split' in op) {
                this._split(op.Split, scope, ev, evArgs, child, queue, model);
                return;
            }
            else if ('SplitArea' in op) {
                // ── Branching: SplitArea: the sizes are areas, lengths through the cross-axis extent
                const { axis, slots } = op.SplitArea;
                if (axis === 'Y')
                    throw new ShapeError('InvalidNumericValue');
                const [total, cross] = axis === 'X' ? [scope.size[0], scope.size[2]] : [scope.size[2], scope.size[0]];
                if (!Number.isFinite(cross) || cross <= 1e-12)
                    throw new ShapeError('InvalidNumericValue');
                const resolved = slots.map(slot => {
                    const sz = slot.size;
                    // Absolute areas become lengths; relative and floating shares have no scale
                    if ('Absolute' in sz)
                        return { Absolute: ev(sz.Absolute) / cross };
                    if ('Relative' in sz)
                        return { Relative: ev(sz.Relative) };
                    return { Floating: ev(sz.Floating) };
                });
                const sizes = resolveSplitSizes(resolved, total);
                if (queue.length + slots.length > MAX_QUEUE)
                    throw new ShapeError('CapacityOverflow');
                let offset = 0;
                for (let i = 0; i < slots.length; i++) {
                    if (scope.footprint) {
                        // a footprint: the slab's pieces of its polygon (the areas are the box's)
                        const pieces = slicePieces(scope, axis, offset, sizes[i]);
                        const args = pieces.length ? evArgs(slots[i].rule) : [];
                        if (queue.length + pieces.length > MAX_QUEUE)
                            throw new ShapeError('CapacityOverflow');
                        for (const s of pieces) {
                            scopeValidate(s);
                            queue.pushBack(child(s, slots[i].rule, args, { split_i: i, split_n: slots.length }));
                        }
                        offset += sizes[i];
                        continue;
                    }
                    const s = sliceScope(scope, axis, offset, sizes[i]);
                    scopeValidate(s);
                    const args = evArgs(slots[i].rule);
                    queue.pushBack(child(s, slots[i].rule, args, { split_i: i, split_n: slots.length }));
                    offset += sizes[i];
                }
                return;
            }
            else if ('Fit' in op) {
                // ── Branching: Fit: the first candidate whose minimum fits gets the whole scope; none: it vanishes
                const { axis, candidates } = op.Fit;
                const extent = axis === 'X' ? scope.size[0] : axis === 'Y' ? scope.size[1] : scope.size[2];
                for (const cand of candidates) {
                    const min = ev(cand.min_size);
                    if (min <= extent + 1e-9) {
                        if (queue.length >= MAX_QUEUE)
                            throw new ShapeError('CapacityOverflow');
                        const args = evArgs(cand.rule);
                        queue.pushBack(child(scope, cand.rule, args, { taper, face_profile_override: takeProfile() }));
                        return;
                    }
                }
                return;
            }
            else if ('Repeat' in op) {
                // ── Branching: Repeat: whole tiles (floor), stretched to fill the scope with no gap
                const { axis, rule } = op.Repeat;
                if (op.Repeat.tile_sizes.length === 0)
                    throw new ShapeError('InvalidNumericValue');
                const tileSizes = [];
                for (const ts of op.Repeat.tile_sizes) {
                    const t = ev(ts);
                    if (t <= 0)
                        throw new ShapeError('InvalidNumericValue');
                    tileSizes.push(t);
                }
                const total = axis === 'X' ? scope.size[0] : axis === 'Y' ? scope.size[1] : scope.size[2];
                // An infinite size would make 0 · ∞ = NaN
                if (!Number.isFinite(total) || total <= 0)
                    throw new ShapeError('InvalidNumericValue');
                const patternMin = tileSizes.reduce(minF64, Infinity);
                if (patternMin <= 0)
                    throw new ShapeError('InvalidNumericValue');
                // The most tiles if all were the smallest
                const nMaxF = Math.floor(total / patternMin);
                if (!Number.isFinite(nMaxF))
                    throw new ShapeError('CapacityOverflow');
                if (queue.length + nMaxF > MAX_QUEUE)
                    throw new ShapeError('CapacityOverflow');
                // Cycle the pattern while the next tile fits, then scale all by `total / acc`
                const placed = [];
                let acc = 0;
                for (;;) {
                    const next = tileSizes[placed.length % tileSizes.length];
                    if (acc + next > total + 1e-12)
                        break;
                    // Not upstream: a bound on the packing (interpreter.rs's `Repeat` loop, about line 3276, has none).
                    // The check above counts floor(total / min) tiles, but the loop packs up to total + 1e-12: with
                    // tiles below 1e-12 that is far more (`Size(1e-20, 1, 1) Repeat(X, 1e-23)`: 1e11, which Rust
                    // packs until its allocation fails). Past MAX_QUEUE + 1 tiles upstream's queue would end the
                    // derivation with CapacityOverflow at its next pop (or run out of memory first); this ends it
                    // here, with the same error. Every input below the bound is as upstream.
                    if (queue.length + placed.length > MAX_QUEUE + 1)
                        throw new ShapeError('CapacityOverflow');
                    placed.push(next);
                    acc += next;
                }
                if (placed.length > 0) {
                    const scale = total / acc;
                    let offset = 0;
                    for (let i = 0; i < placed.length; i++) {
                        const actual = placed[i] * scale;
                        if (scope.footprint) {
                            // a footprint: the tile's pieces of its polygon; tiles off it are dropped (the others
                            // keep their index in the row)
                            const pieces = slicePieces(scope, axis, offset, actual);
                            const args = pieces.length ? evArgs(rule) : [];
                            if (queue.length + pieces.length > MAX_QUEUE)
                                throw new ShapeError('CapacityOverflow');
                            for (const s of pieces) {
                                scopeValidate(s);
                                queue.pushBack(child(s, rule, args, { split_i: i, split_n: placed.length }));
                            }
                            offset += actual;
                            continue;
                        }
                        const s = sliceScope(scope, axis, offset, actual);
                        scopeValidate(s);
                        // The arguments are evaluated per tile: `Bay(rand(0, 3))` rolls once per tile
                        const args = evArgs(rule);
                        queue.pushBack(child(s, rule, args, { split_i: i, split_n: placed.length }));
                        offset += actual;
                    }
                }
                return;
            }
            else if ('Comp' in op) {
                const target = op.Comp;
                if ('Edges' in target) {
                    const descs = scope.footprint ? footprintEdges(scope) : edgeDescs(scope.size);
                    if (queue.length + descs.length > MAX_QUEUE)
                        throw new ShapeError('CapacityOverflow');
                    for (const [cls, origin, dir, len] of descs) {
                        const rule = findEdgeRule(cls, target.Edges);
                        if (!rule)
                            continue;
                        if (len <= 1e-9)
                            continue;
                        const pos = vec3Add(scope.position, quatMulVec3(scope.rotation, origin));
                        // Local X along the edge
                        const rot = quatNormalize(quatMul(scope.rotation, quatFromRotationArc(VEC3_X, dir)));
                        const s = scopeNew(pos, rot, [len, 0, 0]);
                        scopeValidate(s);
                        queue.pushBack(child(s, rule, evArgs(rule)));
                    }
                    return;
                }
                if (scope.footprint) {
                    // a footprint prism: Bottom and Top footprints, a side per edge numbered by it (footprintFaces)
                    const faces = footprintFaces(scope);
                    if (queue.length + faces.length > MAX_QUEUE)
                        throw new ShapeError('CapacityOverflow');
                    for (const f of faces) {
                        const rule = findFaceRule(f.selector, target.Faces);
                        if (!rule)
                            continue;
                        scopeValidate(f.scope);
                        const over = f.side !== undefined ? { split_i: f.side, split_n: f.sides } : {};
                        queue.pushBack(child(f.scope, rule, evArgs(rule), over));
                    }
                    return;
                }
                // Each face with local Z along its outward normal, so Split(X/Y) and Repeat(X) work on any face
                if (queue.length + 6 > MAX_QUEUE)
                    throw new ShapeError('CapacityOverflow');
                for (const [selector, offsetLocal, faceSize, rotDelta] of faceDescs(scope.size)) {
                    const rule = findFaceRule(selector, target.Faces);
                    if (!rule)
                        continue;
                    const pos = vec3Add(scope.position, quatMulVec3(scope.rotation, offsetLocal));
                    const s = scopeNew(pos, quatMul(scope.rotation, rotDelta), faceSize);
                    scopeValidate(s);
                    queue.pushBack(child(s, rule, evArgs(rule)));
                }
                return;
            }
            else if ('I' in op) {
                // ── Terminal: a mesh instance
                if (model.terminals.length >= this.max_terminals)
                    throw new ShapeError('CapacityOverflow');
                const profile = takeProfile() ?? taperProfile(scope, taper);
                model.terminals.push(makeTerminal(scope, op.I, profile, material, label));
                return;
            }
            else if ('Rule' in op) {
                // ── Delegate: a named sub-rule
                const args = evArgs(op.Rule);
                queue.pushBack(child(scope, op.Rule, args, { taper, face_profile_override: faceProfile }));
                return;
            }
        }
        // Ops exhausted without a terminal: the shape is discarded (CGA's "delete this shape")
    }
    /** `Split`: the rhythm groups flattened, the sizes resolved (and snapped), the children queued. */
    _split(op, scope, ev, evArgs, child, queue, model) {
        const { axis, entries, snap } = op;
        const total = axis === 'X' ? scope.size[0] : axis === 'Y' ? scope.size[1] : scope.size[2];
        const resolveSize = (slot) => {
            const s = slot.size;
            if ('Absolute' in s)
                return { Absolute: ev(s.Absolute) };
            if ('Relative' in s)
                return { Relative: ev(s.Relative) };
            return { Floating: ev(s.Floating) };
        };
        // Pass 1: every size resolved; the fixed sum and float weight outside the group, and the group's nominal
        // copy width (floats inside count at their weight)
        const resolvedEntries = [];
        let outsideFixed = 0;
        let outsideFloatW = 0;
        let groupNominal = 0;
        let groupLen = 0;
        for (const entry of entries) {
            if ('Slot' in entry) {
                const r = resolveSize(entry.Slot);
                if ('Absolute' in r)
                    outsideFixed += r.Absolute;
                else if ('Relative' in r)
                    outsideFixed += r.Relative * total;
                else
                    outsideFloatW += r.Floating;
                resolvedEntries.push([r]);
            }
            else {
                const rs = [];
                for (const slot of entry.Group) {
                    const r = resolveSize(slot);
                    groupNominal += 'Absolute' in r ? r.Absolute : 'Relative' in r ? r.Relative * total : r.Floating;
                    rs.push(r);
                }
                groupLen = entry.Group.length;
                resolvedEntries.push(rs);
            }
        }
        if (!Number.isFinite(outsideFixed) || !Number.isFinite(outsideFloatW) || !Number.isFinite(groupNominal)) {
            throw new ShapeError('InvalidNumericValue');
        }
        if (outsideFixed > total + 1e-9)
            throw new ShapeError('SplitOverflow', total);
        const remaining = maxF64(total - outsideFixed, 0);
        // The copies of the whole pattern that fit what is left
        const k = groupLen > 0 && groupNominal > 1e-12 ? Math.floor((remaining + 1e-9) / groupNominal) : 0;
        const singles = entries.length - (groupLen > 0 ? 1 : 0);
        if (singles + k * groupLen > MAX_SPLIT_CHILDREN)
            throw new ShapeError('CapacityOverflow');
        const leftover = remaining - k * groupNominal;
        // The leftover goes to the floats outside; with none, the copies stretch; what nothing absorbs is an error
        let copyScale = 1;
        if (groupLen > 0 && outsideFloatW <= 0) {
            if (k === 0) {
                if (remaining > 1e-9)
                    throw new ShapeError('SplitOverflow', total);
            }
            else
                copyScale = remaining / (k * groupNominal);
        }
        const flat = [];
        for (let ei = 0; ei < entries.length; ei++) {
            const entry = entries[ei];
            const rs = resolvedEntries[ei];
            if ('Slot' in entry) {
                let r = rs[0];
                if ('Floating' in r) {
                    // An absolute share of the float pool, now that the group has its copies
                    if (outsideFloatW <= 0)
                        throw new ShapeError('NoFloatingSlots');
                    r = { Absolute: leftover * (r.Floating / outsideFloatW) };
                }
                flat.push([entry.Slot, r]);
            }
            else {
                for (let copy = 0; copy < k; copy++) {
                    for (let j = 0; j < entry.Group.length; j++) {
                        const r = rs[j];
                        const v = 'Absolute' in r ? r.Absolute : 'Relative' in r ? r.Relative * total : r.Floating;
                        flat.push([entry.Group[j], { Absolute: v * copyScale }]);
                    }
                }
            }
        }
        const sizes = resolveSplitSizes(flat.map(f => f[1]), total);
        // Snap: interior boundaries move to the nearest snap plane along the axis within the tolerance
        if (snap)
            snapSplitBoundaries(scope, axis, sizes, snap.label, snap.tolerance ?? 0.05 * total, model.snap_planes);
        if (queue.length + flat.length > MAX_QUEUE)
            throw new ShapeError('CapacityOverflow');
        let offset = 0;
        for (let i = 0; i < flat.length; i++) {
            const slot = flat[i][0];
            if (scope.footprint) {
                // a footprint: the slot's pieces of its polygon (along Y, the slot keeps it); none: the slot is dropped
                const pieces = slicePieces(scope, axis, offset, sizes[i]);
                const args = pieces.length ? evArgs(slot.rule) : [];
                if (queue.length + pieces.length > MAX_QUEUE)
                    throw new ShapeError('CapacityOverflow');
                for (const s of pieces) {
                    scopeValidate(s);
                    queue.pushBack(child(s, slot.rule, args, { split_i: i, split_n: flat.length }));
                }
                offset += sizes[i];
                continue;
            }
            const s = sliceScope(scope, axis, offset, sizes[i]);
            scopeValidate(s);
            const args = evArgs(slot.rule);
            queue.pushBack(child(s, slot.rule, args, { split_i: i, split_n: flat.length }));
            offset += sizes[i];
        }
    }
}
/**
 * The profile of a terminal's taper: `taperToProfile`'s, but a footprint keeps a `Taper` up to 1 (a pyramid over its
 * polygon), where a box's full taper is a `Triangle`.
 */
function taperProfile(scope, taper) {
    if (scope.footprint && taper > 0)
        return { Taper: Math.min(taper, 1) };
    return taperToProfile(taper);
}
/** A terminal with its label (left out when there is none, as serde skips it). */
function makeTerminal(scope, meshId, profile, material, label) {
    const t = terminalNewProfiled(scope, meshId, profile, material);
    if (label !== null)
        t.label = label;
    return t;
}
