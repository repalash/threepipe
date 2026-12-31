// Ported from bevy_symbios_shape 0.11.0 (MIT, TheJanusStream; LICENSE-bevy_symbios_shape): src/spawner.rs lines
// 87–206 (`spawn_shape` and `string_to_hue`, without the ECS: what each terminal becomes, as data), src/mass.rs lines
// 30–62 (`TerminalMass`), src/label.rs lines 30–55 (`TerminalLabel`), src/snap.rs lines 25–70 (`SnapPlane`,
// `by_label`), and from bevy_color 0.20.1 (MIT OR Apache-2.0; LICENSE-bevy) the conversion of the fallback colour,
// `Color::hsl(…)` to sRGB: src/hsla.rs `From<Hsla> for Hsva`, src/hsva.rs `From<Hsva> for Hwba`, src/hwba.rs
// `From<Hwba> for Srgba`.
//
// `spawnShape` derives a shape and decides, per terminal, what Bevy would spawn: a registered asset, or a procedural
// mesh (shared through the mesh cache), its placement, material, mass and label. three.ts makes three.js objects of
// it. Bevy spawns one entity per terminal and batches equal mesh and material handles when it draws.

import type {Interpreter} from './interpreter.js'
import type {MassProperties, ShapeModel, SnapPlane as ModelSnapPlane, Terminal} from './model.js'
import {buildFootprintMesh, buildProfiledMeshWith, type MeshData} from './mesh.js'
import {f32Bits, type MeshCacheKey, profileKeyFromProfile, type ShapeMeshCache} from './cache.js'
import type {ShapeRegistry} from './registry.js'
import type {Scope} from './scope.js'
import {scopeToTransform, type Transform} from './transform.js'

const f = Math.fround

/** A terminal's mass properties in f32 (`TerminalMass`): kg, the centroid in metres, the inertia about it (kg·m²) */
export interface TerminalMass {
    mass: number
    centroid: [number, number, number]
    /** column-major 3×3; undefined for profiles without a closed form upstream (`Taper`) */
    inertia: number[] | undefined
}

/** `TerminalMass::from(&MassProperties)` */
export function terminalMassFrom(p: MassProperties): TerminalMass {
    return {
        mass: f(p.mass),
        centroid: [f(p.centroid[0]), f(p.centroid[1]), f(p.centroid[2])],
        inertia: p.inertia ? p.inertia.map(x => f(x)) : undefined,
    }
}

/** A snap plane in f32 (bevy_symbios_shape's `SnapPlane`; the model's is f64) */
export interface SpawnedSnapPlane {
    point: [number, number, number]
    normal: [number, number, number]
    label: string
}

/** `SnapPlane::from(&symbios_shape::SnapPlane)` */
export function snapPlaneFrom(p: ModelSnapPlane): SpawnedSnapPlane {
    return {point: [f(p.point[0]), f(p.point[1]), f(p.point[2])], normal: [f(p.normal[0]), f(p.normal[1]), f(p.normal[2])], label: p.label}
}

/** The snap planes of a label (`SnapPlanes::by_label`) */
export function snapPlanesByLabel(planes: SpawnedSnapPlane[], label: string): SpawnedSnapPlane[] {
    return planes.filter(p => p.label === label)
}

/** A terminal's occlusion class (`TerminalLabel`): `is(class)` */
export function terminalLabelIs(label: string, cls: string): boolean {
    return label === cls
}

/** A hue in [0, 360) from a string (`string_to_hue`): the djb-like hash `h · 31 + byte` of its UTF-8 bytes, mod 360 */
export function stringToHue(s: string): number {
    let hash = 5381
    for (const b of new TextEncoder().encode(s)) hash = (Math.imul(hash, 31) + b) >>> 0
    return f(hash % 360)
}

/** An sRGB colour, f32 components (bevy_color's `Srgba`) */
export interface Srgba {
    red: number
    green: number
    blue: number
    alpha: number
}

/** `Srgba::from(Color::hsl(hue, saturation, lightness))`: HSL → HSV → HWB → sRGB, in f32, as bevy_color */
export function hslToSrgba(hueIn: number, saturationIn: number, lightnessIn: number): Srgba {
    const hue = f(hueIn), saturationL = f(saturationIn), lightness = f(lightnessIn)
    // Hsla → Hsva
    const value = f(lightness + f(saturationL * minF32(lightness, f(1 - lightness))))
    const saturation = value === 0 ? 0 : f(2 * f(1 - f(lightness / value)))
    // Hsva → Hwba
    const whiteness = f(f(1 - saturation) * value)
    const blackness = f(1 - value)
    // Hwba → Srgba
    const w = whiteness
    const v = f(1 - blackness)
    const h = f(f(hue % 360) / 60)
    const iF = Math.floor(h)
    let fr = f(h - iF)
    // `i as u8`: saturating, NaN → 0
    const i = Number.isNaN(iF) ? 0 : Math.min(Math.max(Math.trunc(iF), 0), 255)
    fr = i % 2 === 0 ? fr : f(1 - fr)
    const n = f(w + f(fr * f(v - w)))
    let rgb: [number, number, number]
    switch (i) {
    case 0: rgb = [v, n, w]; break
    case 1: rgb = [n, v, w]; break
    case 2: rgb = [w, v, n]; break
    case 3: rgb = [w, n, v]; break
    case 4: rgb = [n, w, v]; break
    case 5: rgb = [v, w, n]; break
    default: throw new Error('internal error: entered unreachable code: i is bounded in [0, 6)')
    }
    return {red: rgb[0], green: rgb[1], blue: rgb[2], alpha: 1}
}

function minF32(a: number, b: number): number {
    if (Number.isNaN(a)) return b
    if (Number.isNaN(b)) return a
    return a < b ? a : b
}

/**
 * A terminal's material: the registry's (registered for its material id, or the default), or, with neither, the
 * fallback Bevy makes (a `StandardMaterial` coloured `hsl(string_to_hue(mesh_id), 0.4, 0.6)`; Bevy adds a new one
 * per terminal, all of one mesh id alike).
 */
export type SpawnMaterial<M> =
    | {kind: 'registry', material: M}
    | {kind: 'fallback', meshId: string, hue: number, color: Srgba}

/** What a terminal becomes (one Bevy entity, without the ECS). */
export interface SpawnedTerminal<S, M> {
    /** the terminal's index in the model */
    index: number
    terminal: Terminal
    transform: Transform
    /** the registered asset (a scene, placed by the transform), or undefined for a procedural mesh */
    asset: S | undefined
    /** the procedural mesh's cache key, its mesh (shared by equal keys through the cache) and its material */
    meshKey: MeshCacheKey | undefined
    mesh: MeshData | undefined
    material: SpawnMaterial<M> | undefined
    /** `TerminalMass` when the terminal has mass properties */
    mass: TerminalMass | undefined
    /** `TerminalLabel` when the terminal has a label */
    label: string | undefined
}

/** What `spawn_shape` asks of the registry (a `ShapeRegistry`, or a view of one) */
export type SpawnRegistry<S, M> = Pick<ShapeRegistry<S, M>, 'getMesh' | 'shouldStretchUvs' | 'roundSegmentsFor' | 'resolveMaterial'>

/** A spawned shape: the model (`LastDerivedModel`), its snap planes (`SnapPlanes`) and the terminals. */
export interface SpawnedShape<S, M> {
    model: ShapeModel
    snapPlanes: SpawnedSnapPlane[]
    terminals: SpawnedTerminal<S, M>[]
}

/**
 * Derives the shape (`spawn_shape`) and spawns its model: throws the derivation's `ShapeError` (nothing is spawned
 * then).
 */
export function spawnShape<S, M>(interpreter: Interpreter, rootScope: Scope, rootRule: string, registry: SpawnRegistry<S, M>,
    cache: ShapeMeshCache<MeshData>): SpawnedShape<S, M> {
    const model = interpreter.derive(rootScope, rootRule)
    return spawnModel(model, registry, cache)
}

/** The terminals of a derived model, as `spawn_shape` makes them after the derivation. */
export function spawnModel<S, M>(model: ShapeModel, registry: SpawnRegistry<S, M>, cache: ShapeMeshCache<MeshData>): SpawnedShape<S, M> {
    const snapPlanes = model.snap_planes.map(snapPlaneFrom)
    const terminals = model.terminals.map((terminal, index): SpawnedTerminal<S, M> => {
        const transform = scopeToTransform(terminal.scope)
        const mass = terminal.mass_properties ? terminalMassFrom(terminal.mass_properties) : undefined
        const label = terminal.label ?? undefined
        const asset = registry.getMesh(terminal.mesh_id)
        // a registered asset: the scene, unit-size, scaled by the transform
        if (asset !== undefined) return {index, terminal, transform, asset, meshKey: undefined, mesh: undefined, material: undefined, mass, label}
        // a procedural mesh
        const size: [number, number, number] = [f(terminal.scope.size[0]), f(terminal.scope.size[1]), f(terminal.scope.size[2])]
        const matId = terminal.material?.id
        const stretchUvs = registry.shouldStretchUvs(terminal.mesh_id, matId)
        const roundSegments = registry.roundSegmentsFor(terminal.mesh_id, matId)
        // a footprint (threepipe's) with a box or taper profile: the prism of its polygon (round segments do not apply)
        const fp = terminal.scope.footprint
        const profile = terminal.face_profile
        const footprint = fp && (profile === 'Rectangle' || 'Taper' in profile) ? fp : undefined
        const meshKey: MeshCacheKey = {
            profile: profileKeyFromProfile(profile),
            size_x_bits: f32Bits(size[0]), size_y_bits: f32Bits(size[1]), size_z_bits: f32Bits(size[2]),
            stretch_uvs: stretchUvs, round_segments: footprint ? 0 : roundSegments,
        }
        if (footprint) meshKey.footprint = footprint.map(p => [f32Bits(p[0]), f32Bits(p[1])])
        const mesh = cache.getOrInsertWith(meshKey, () => footprint
            ? buildFootprintMesh(footprint, profile === 'Rectangle' ? 0 : (profile as {Taper: number}).Taper, size, stretchUvs)
            : buildProfiledMeshWith(profile, size, stretchUvs, roundSegments))
        const resolved = registry.resolveMaterial(matId)
        let material: SpawnMaterial<M>
        if (resolved !== undefined) material = {kind: 'registry', material: resolved}
        else {
            // a stable colour from the mesh id, so unknown ids look apart
            const hue = stringToHue(terminal.mesh_id)
            material = {kind: 'fallback', meshId: terminal.mesh_id, hue, color: hslToSrgba(hue, 0.4, 0.6)}
        }
        return {index, terminal, transform, asset: undefined, meshKey, mesh, material, mass, label}
    })
    return {model, snapPlanes, terminals}
}
