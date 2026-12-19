import type RAPIER from '@dimforge/rapier3d-compat'

/**
 * The Rapier module the user passes in: `@dimforge/rapier3d-compat` (the standard build) or
 * `@dimforge/rapier3d-deterministic-compat` (cross-platform deterministic). Both have the same API; the types are taken
 * from the standard build, so the deterministic module may need a cast (`RAPIER as any as RapierModule`).
 *
 * The package never imports Rapier at runtime: there is one copy of its WebAssembly, the one the user loaded.
 */
export type RapierModule = typeof RAPIER
export type {RAPIER}

export interface V3 {x: number, y: number, z: number}
export interface Q4 {x: number, y: number, z: number, w: number}

/** All 16 collision group bits. */
export const ALL_GROUPS = 0xffff

/**
 * Rapier interaction groups: memberships in the high 16 bits, filter in the low 16 bits. Two colliders collide when
 * each one's filter shares a bit with the other's memberships (both ways).
 */
export const collisionGroups = (membership: number, filter: number = ALL_GROUPS) => ((membership & 0xffff) << 16) | (filter & 0xffff)

/** One impact between two colliders in a fixed step, from Rapier's contact force events. */
export interface Impact {
    collider1: RAPIER.Collider
    collider2: RAPIER.Collider
    /** The colliders' bodies (null for a collider attached to no body). */
    body1: RAPIER.RigidBody | null
    body2: RAPIER.RigidBody | null
    /** The mean of the pair's solver contact points (world space); zero with `impactContacts` off. */
    point: V3
    /** The contact normal (world, unit), from collider1 towards collider2; zero with `impactContacts` off. */
    normal: V3
    /** The impulse of the pair in this step (N s): totalForce * the step's dt. */
    impulse: number
    /** Largest force at a single contact point (N). */
    maxForce: number
    /** Direction of the largest force (world, unit). */
    maxForceDirection: V3
    /** Sum of the contact force magnitudes of the pair (N). */
    totalForce: number
    /** The sum of the pair's contact forces as a vector (N): the force on collider2 (on collider1: minus it). */
    totalForceVector: V3
}

/** Two colliders started or stopped touching (or overlapping, for a sensor), from Rapier's collision events. */
export interface CollisionEvent {
    collider1: RAPIER.Collider
    collider2: RAPIER.Collider
    started: boolean
    /** One of the two is a sensor: an overlap, not a contact. */
    sensor: boolean
}

export type BodyType = 'dynamic' | 'fixed' | 'kinematic'

export interface BodyOptions {
    /** 'dynamic' (default), 'fixed' (never moves) or 'kinematic' (moved by code, pushes dynamic bodies). */
    type?: BodyType
    position?: V3
    rotation?: Q4
    linearVelocity?: V3
    angularVelocity?: V3
    /** Default 0.05. */
    linearDamping?: number
    /** Default 0.2. Round bodies need more: Rapier has no rolling resistance (see {@link ROLLING_DAMPING}). */
    angularDamping?: number
    /**
     * Continuous collision detection: the body sweeps its motion each step, so a fast body does not pass through thin
     * dynamic bodies. Fixed colliders never tunnel (Rapier's contacts with them are already swept), so CCD is for fast
     * bodies against other dynamic bodies. Rapier treats CCD bodies as bullets: a bullet sweeps against every body except
     * other bullets.
     */
    ccd?: boolean
    /** Soft CCD prediction distance (m): a cheaper, approximate CCD (0: off). */
    softCcd?: number
    /** Default true. */
    canSleep?: boolean
    /**
     * Start asleep (placed props that rest until something hits them). Adding a collider and a new contact wake a body
     * in Rapier, so the helpers put it back to sleep, and again after the next step ({@link RapierPhysics.placeAsleep}).
     */
    sleeping?: boolean
    /**
     * Rapier dominance group (-127..127, default 0): a body of a higher group acts as if infinitely heavy against this
     * one, so this one can't push it. Light debris in a lower group never shoves a vehicle.
     */
    dominance?: number
    /** Default 1. */
    gravityScale?: number
}

export interface ColliderOptions {
    /** Default 0.7. */
    friction?: number
    /**
     * Use the smaller friction of a contact pair instead of the average (Rapier's default): a body that slides freely on
     * any surface.
     */
    frictionMin?: boolean
    /** Default 0.05. */
    restitution?: number
    /** kg/m^3. Rapier's default 1 when neither density nor mass is set. */
    density?: number
    /** Exact mass in kg, instead of a mass from density and volume. */
    mass?: number
    /** A sensor detects overlaps (collision events) and pushes nothing. */
    sensor?: boolean
    /** Collision group memberships (16 bits, default all). */
    membership?: number
    /** Collision group filter (16 bits, default all). */
    filter?: number
    /**
     * Report impacts above this force (N) through {@link RapierPhysics.onImpact}. Contact force thresholds are forces
     * (impulse / dt): at 120 Hz a light tap is ~2 kN, a car hitting a wall ~1 MN. A resting body pushes on its support
     * every step (m g), so a threshold of 0 reports every resting contact every step.
     */
    impactThreshold?: number
    /**
     * Report contact start and stop through {@link RapierPhysics.onCollision} (always on for sensors), touches of
     * kinematic and fixed bodies included.
     */
    collisionEvents?: boolean
    /**
     * Rapier's active hooks (`RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS`...): the collider's pairs go through the world's
     * physics hooks each step, so {@link RapierPhysics.contactFilters} decide whether they are solved (one-way platforms,
     * a body passing through its own parts).
     */
    activeHooks?: RAPIER.ActiveHooks
    /**
     * Rapier's solver groups, packed as {@link collisionGroups} packs them (`collisionGroups(membership, filter)`): a pair
     * whose solver groups don't match still collides (contacts, events, queries) but pushes nothing. Default all.
     */
    solverGroups?: number
    /**
     * How the friction of a contact pair is combined (Rapier's default: the average); wins over {@link frictionMin}.
     * Rapier uses the rule of higher priority of the two colliders (Average < Min < Multiply < Max).
     */
    frictionCombineRule?: RAPIER.CoefficientCombineRule
    /** How the restitution of a contact pair is combined (Rapier's default: the average). */
    restitutionCombineRule?: RAPIER.CoefficientCombineRule
    /**
     * Rapier's contact skin (m, default 0): contacts start this far apart, which steadies thin and fast shapes
     * (at the cost of a visible gap).
     */
    contactSkin?: number
}

/**
 * Rapier has no rolling resistance: a ball on flat ground rolls forever and keeps its whole island awake (a pile with
 * balls never sleeps). Angular damping stands in for rolling resistance on round bodies.
 */
export const ROLLING_DAMPING = 1.5
