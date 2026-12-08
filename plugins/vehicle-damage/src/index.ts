/**
 * `@threepipe/vehicle-damage`: soft-body vehicle damage. This entry is the core, pure TypeScript with no imports: the
 * two-layer plastic shell lattice (dents, limits, tears, regions, sleeping), the read-outs, the binding of mesh points
 * to the lattice, shape matching for rigid parts, the body descriptions and the stand-in body, the auto-fit of a
 * description to a car mesh (`fitBodyToMesh`), and the contract the physics adapters follow. The adapters are `@threepipe/vehicle-damage/rapier` (physics), `@threepipe/vehicle-damage/three`
 * (meshes and the x-ray) and `@threepipe/vehicle-damage/plugin` (the threepipe plugin).
 * @module
 */
export {
    buildShellLattice, DamageLattice, LatticeBinding, SpatialHash, seededRandom, DEFAULT_SOLVER,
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
export {sampleBodyProfile, bodyFromProfile, fitBodyToMesh, profileZ, FIT_RULES} from './fit'
export type {FitMesh, FitWheel, ProfileOptions, BodyProfile, BodyFit, FitOptions} from './fit'
export {matchShape, extractRotation} from './shapematch'
export type {Quat} from './shapematch'
export {applyContact, CONTACT, lightObstacleCap, damageReadouts, regionDisplacement, END_FACE} from './contract'
export type {DamageContact, ContactResult, DamageReadouts} from './contract'
