/**
 * `@threepipe/vehicle-damage`: soft-body vehicle damage. This entry is the core, pure TypeScript with no imports: the
 * two-layer plastic shell lattice (dents, limits, tears, regions, sleeping), the read-outs, the binding of mesh points
 * to the lattice, shape matching for rigid parts, the body descriptions and the stand-in body, the auto-fit of a
 * description to a car mesh (`fitBodyToMesh`), the contract the physics adapters follow, and the crush
 * (`DamageCrush`) on any engine that implements `DamageEngine`. The adapters are `@threepipe/vehicle-damage/rapier`
 * and `@threepipe/vehicle-damage/cannon` (physics), `@threepipe/vehicle-damage/three` (meshes and the x-ray) and
 * `@threepipe/vehicle-damage/plugin` (the threepipe plugin).
 * @module
 */
export {
    buildShellLattice, movedLattice, DamageLattice, LatticeBinding, SpatialHash, seededRandom, DEFAULT_SOLVER,
    EDGE_OUTER, EDGE_INNER, EDGE_STRUT, EDGE_DIAGONAL, EDGE_BEAM,
} from './lattice'
export type {
    Vec3, XYZ, ZoneMaterial, ShellSurface, BeamSpec, KeyPointSpec, ShellLatticeOptions, ShellLattice, RigidBlock,
    DamageSolverOptions, IntruderShape, ObstacleReaction, DamageState,
} from './lattice'
export {
    standInZones, STAND_IN_BODY, ZONE_NOSE, ZONE_CABIN, ZONE_TAIL, ZONE_DOOR, profileTop, roundBoxParam, bodyPoint,
    tessellateBody, bodyLattice, standInBody, bodyCage, fitBody, scaleBody, buildBodyLattice, HINGE_TEAR, MOUNT_TEAR,
} from './body'
export type {BodySection, BodyDescription, BodyLattice, BodyLatticeOptions, BuiltBodyLattice, PartSpec} from './body'
export {sampleBodyProfile, bodyFromProfile, fitBodyToMesh, profileZ, FIT_RULES, PROFILE_STEP, PROFILE_CELL} from './fit'
export type {FitMesh, FitWheel, ProfileOptions, BodyProfile, BodyFit, FitOptions} from './fit'
export {matchShape, extractRotation} from './shapematch'
export type {Quat} from './shapematch'
export {applyContact, CONTACT, lightObstacleCap, damageReadouts, regionDisplacement, END_FACE} from './contract'
export type {DamageContact, ContactResult, DamageReadouts} from './contract'
export {DamageCrush} from './crush'
export type {
    DamageEngine, DamageCrushOwner, DamageCrushOptions, DamageCrushEvent, DamageContacts, DamagePairFilter, DamageCastHit,
    DamageClosestPoints, SymMat3, ObstacleClass,
} from './crush'
export {RigidImpacts, pointVelocity, localShape, shapeInFrame} from './impacts'
export type {
    DamageBodyEngine, DamagePrimitive, Motion, FedImpact, ColliderShape, ImpactPoint, RigidImpactEvent, RigidImpactsOwner,
    RigidImpactsOptions,
} from './impacts'
export type {V3, Q4} from './math'
export {hullCells, hullPolyhedron} from './hull'
