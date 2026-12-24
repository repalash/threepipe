/** Helpers shared by the ports of symbios-shape's tests. */
import {
    type Expr, isShapeError, lit, type Quat, quatMulVec3, ruleCallNew, type RuleCall, type Scope, scopeNew, scopeUnit,
    type ShapeModel, type SplitSize, type SplitSlot, type Terminal, type Vec3, vec3Length, vec3Sub,
} from '../../../generators/src/lib/grammar/index.js'

export {scopeUnit}

/** The ShapeError variant `f` throws (a test failure when it throws nothing or something else) */
export function errorKind(f: () => unknown): string {
    try {
        f()
    } catch (e) {
        if (isShapeError(e)) return e.kind
        throw e
    }
    throw new Error('expected a ShapeError')
}

/** A plain rule reference (Rust's `"Name".into()`) */
export function rc(name: string): RuleCall {
    return ruleCallNew(name)
}

/** A split slot */
export function slot(size: SplitSize, rule: string): SplitSlot {
    return {size, rule: rc(rule)}
}

/** A quaternion as literal `Rotate` arguments, (w, x, y, z) */
export function qexpr(q: Quat): [Expr, Expr, Expr, Expr] {
    return [lit(q[3]), lit(q[0]), lit(q[1]), lit(q[2])]
}

/** A scope at `position` with no rotation */
export function box(size: Vec3, position: Vec3 = [0, 0, 0], rotation: Quat = [0, 0, 0, 1]): Scope {
    return scopeNew(position, rotation, size)
}

/** A footprint (Y = 0) */
export function footprint(x: number, z: number): Scope {
    return box([x, 0, z])
}

/** `|a − b|` */
export function dist(a: Vec3, b: Vec3): number {
    return vec3Length(vec3Sub(a, b))
}

/** A terminal's rotation applied to a vector */
export function rot(t: Terminal, v: Vec3): Vec3 {
    return quatMulVec3(t.scope.rotation, v)
}

/** The terminals with a mesh id */
export function withId(model: ShapeModel, id: string): Terminal[] {
    return model.terminals.filter(t => t.mesh_id === id)
}

/** The number of terminals with a mesh id */
export function count(model: ShapeModel, id: string): number {
    return withId(model, id).length
}

/** Rust's `f64::total_cmp` order (numbers here are not NaN) */
export function byNumber(a: number, b: number): number {
    return a - b
}
