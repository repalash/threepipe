// The three.js side of bevy_symbios_shape 0.11.0's spawner (src/spawner.rs `spawn_shape`): a derived model as an
// Object3D. The maths is in the pure modules (spawn.ts decides what each terminal becomes, mesh.ts makes the meshes,
// transform.ts the placements); this only makes the three.js objects, from the namespace the caller gives (a
// generator's `ctx.provided.threepipe`): the engine imports only three's types.
//
// Bevy spawns an entity per terminal and batches, when it draws, entities with the same mesh and material handles.
// Here those groups are one InstancedMesh each (the same mesh: the same cache key, its profile, its f32 size, the UV
// stretch and the round tessellation; the same material); a group of one is a Mesh. A registered asset (an Object3D
// in the registry) is cloned per terminal under a Group placed as Bevy places a scene's root entity (upstream's way,
// the default); with `instanceAssets`, each mesh of an asset is one InstancedMesh over all its placements instead.
// `assetPlacements` puts the asset in the holder's unit space (pieces.ts: a kit piece's file fitted to the scope).
// `pieceMesh` draws a terminal with a mesh made for its size (pieces-gen.ts: a generated piece) instead of the unit
// mesh of its profile, grouped by that mesh's key.

import type {BufferGeometry, Material, Object3D} from 'threepipe'
import {meshCacheKeyString, ShapeMeshCache} from './cache.js'
import type {MeshData} from './mesh.js'
import type {Scope} from './scope.js'
import type {Mat4} from './pieces.js'
import type {ShapeModel, Terminal} from './model.js'
import type {ShapeRegistry} from './registry.js'
import {spawnModel, type SpawnedTerminal, type SpawnRegistry, type TerminalMass} from './spawn.js'
import type {Transform} from './transform.js'

/** The parts of the three.js (or threepipe) namespace the builder uses */
export type ThreeNamespace = Pick<typeof import('threepipe'),
    'Group' | 'Mesh' | 'InstancedMesh' | 'BufferGeometry' | 'BufferAttribute' | 'Matrix4' | 'Vector3' | 'Quaternion' |
    'PhysicalMaterial' | 'SRGBColorSpace'>

export interface BuildObjectOptions {
    /**
     * The material of a material id the registry does not have (asked once per id); undefined goes on to the
     * registry's default material, then to Bevy's fallback (a colour from the mesh id).
     */
    material?: (id: string) => Material | undefined
    /** The procedural mesh cache, to share meshes across builds (as Bevy's `ShapeMeshCache` resource); default a new one */
    cache?: ShapeMeshCache<MeshData>
    /** One InstancedMesh per group of terminals with the same mesh and material (default true); false: a Mesh each */
    instancing?: boolean
    /**
     * Flip V (default true). Bevy's UVs have (0, 0) at the texture's top-left (wgpu); three.js's textures (flipY) at
     * the bottom-left, so `v → 1 − v` shows a texture as Bevy does, and the tangents' `w` (the bitangent's sign)
     * flips with it. false keeps Bevy's values (for textures with `flipY = false`, as glTF's).
     */
    flipV?: boolean
    /**
     * Where a registered asset goes in its holder's unit space ([−0.5, 0.5]³ is the scope): matrices (column-major
     * 4×4), one per copy. Default: once as it is (upstream: the scene is unit-scale, spawner.rs lines 117–121).
     * `holderScale` is the holder's (the transform's) scale.
     */
    assetPlacements?: (meshId: string, asset: Object3D, scope: Scope, holderScale: readonly number[]) => Mat4[]
    /**
     * Each mesh of each registered asset as one InstancedMesh over all its placements (default false: a clone of the
     * asset per terminal, as Bevy spawns a scene per entity). The instances share the asset's geometries and
     * materials; their objects' userData lists a terminal once per copy, and `part` is the asset's mesh.
     */
    instanceAssets?: boolean
    /**
     * A mesh of a terminal's own instead of its profile's unit mesh (threepipe's generated pieces, pieces-gen.ts): its
     * key (terminals with one key and material are one InstancedMesh), the mesh, and the scale it is placed with (in
     * place of the scope's size: the mesh has its size already). Undefined: the procedural mesh, as Bevy.
     */
    pieceMesh?: (terminal: Terminal) => {key: string, mesh: MeshData, scale: [number, number, number]} | undefined
}

/** The geometries made from each MeshData, per three namespace and V flip (MeshData is shared through the mesh cache) */
const geometries = new WeakMap<object, Map<boolean, WeakMap<MeshData, BufferGeometry>>>()

/** A MeshData as a BufferGeometry (position, normal, uv, tangent, `weather` (weather.ts), index) */
export function meshGeometry(THREE: ThreeNamespace, mesh: MeshData, flipV = true): BufferGeometry {
    let byFlip = geometries.get(THREE)
    if (!byFlip) geometries.set(THREE, byFlip = new Map())
    let cache = byFlip.get(flipV)
    if (!cache) byFlip.set(flipV, cache = new WeakMap())
    const cached = cache.get(mesh)
    if (cached) return cached
    const geometry = new THREE.BufferGeometry()
    let uvs = mesh.uvs, tangents = mesh.tangents
    if (flipV) {
        uvs = mesh.uvs.slice()
        for (let i = 1; i < uvs.length; i += 2) uvs[i] = 1 - uvs[i]
        tangents = mesh.tangents.slice()
        for (let i = 3; i < tangents.length; i += 4) tangents[i] = -tangents[i]
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3))
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    geometry.setAttribute('tangent', new THREE.BufferAttribute(tangents, 4))
    // the weathering's data (weather.ts): a generated piece's, else zeros, so every mesh a weathered material draws has it
    const weather = (mesh as {weather?: Float32Array}).weather ?? new Float32Array(mesh.positions.length / 3 * 2)
    geometry.setAttribute('weather', new THREE.BufferAttribute(weather, 2))
    geometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1))
    cache.set(mesh, geometry)
    return geometry
}

function place(obj: Object3D, t: Transform): void {
    obj.position.set(t.translation[0], t.translation[1], t.translation[2])
    obj.quaternion.set(t.rotation[0], t.rotation[1], t.rotation[2], t.rotation[3])
    obj.scale.set(t.scale[0], t.scale[1], t.scale[2])
}

/** The per-terminal data of a three.js object: the model's terminal indices, and their mesh ids, labels and masses */
export interface ShapeObjectData {
    terminals: number[]
    meshIds: string[]
    /** `TerminalLabel`, null for unlabelled terminals; left out when none has one */
    labels?: (string | null)[]
    /** `TerminalMass`, null for terminals without mass properties; left out when none has them */
    masses?: (TerminalMass | null)[]
    /** for an instanced asset (`instanceAssets`): which of its meshes this is (0 its first, in traversal order) */
    part?: number
}

const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

/**
 * The InstancedMeshes of an asset: one per mesh of it (its matrix in the asset, the asset's root transform kept),
 * an instance per placement of each terminal: holder (the terminal's transform) · placement · the mesh in the asset
 */
function instancedAsset(THREE: ThreeNamespace, asset: Object3D, terminals: SpawnedTerminal<Object3D, Material>[], placements: Mat4[][]): Object3D[] {
    asset.updateMatrixWorld(true)
    const parts: import('threepipe').Mesh[] = []
    asset.traverse(o => {
        if ((o as import('threepipe').Mesh).isMesh) parts.push(o as import('threepipe').Mesh)
    })
    const holder = new THREE.Matrix4(), local = new THREE.Matrix4(), m = new THREE.Matrix4()
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3()
    // the terminal of each instance (a terminal once per copy)
    const copies = terminals.flatMap((t, i) => placements[i].map(() => t))
    return parts.map((part, j) => {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, copies.length)
        let k = 0
        terminals.forEach((t, i) => {
            const {translation: tr, rotation: r, scale: sc} = t.transform
            holder.compose(p.set(tr[0], tr[1], tr[2]), q.set(r[0], r[1], r[2], r[3]), s.set(sc[0], sc[1], sc[2]))
            for (const l of placements[i]) inst.setMatrixAt(k++, m.multiplyMatrices(holder, local.fromArray(l)).multiply(part.matrixWorld))
        })
        inst.instanceMatrix.needsUpdate = true
        inst.name = terminals[0].terminal.mesh_id + (parts.length > 1 ? ` ${part.name || j}` : '')
        Object.assign(inst.userData, objectData(copies), {part: j})
        return inst
    })
}

function objectData(group: SpawnedTerminal<Object3D, Material>[]): ShapeObjectData {
    const data: ShapeObjectData = {terminals: group.map(t => t.index), meshIds: group.map(t => t.terminal.mesh_id)}
    if (group.some(t => t.label !== undefined)) data.labels = group.map(t => t.label ?? null)
    if (group.some(t => t.mass !== undefined)) data.masses = group.map(t => t.mass ?? null)
    return data
}

/**
 * A derived model as three.js objects (`spawn_shape` after its derivation): a Group at the origin with the terminals
 * in world space. Procedural meshes are grouped by mesh and material into InstancedMeshes (or a Mesh for one);
 * registered assets are cloned per terminal, each under a Group with the placement (or, with `instanceAssets`,
 * instanced per mesh of the asset). Each object's `userData` has its `ShapeObjectData`; the group's
 * `userData.snapPlanes` the model's snap planes in f32 (`SnapPlanes`).
 */
export function buildObject(THREE: ThreeNamespace, model: ShapeModel, registry: ShapeRegistry<Object3D, Material>,
    options: BuildObjectOptions = {}): Object3D {
    const instancing = options.instancing ?? true, flipV = options.flipV ?? true
    const cache = options.cache ?? new ShapeMeshCache<MeshData>()
    const asked = new Map<string, Material | undefined>()
    const view: SpawnRegistry<Object3D, Material> = {
        getMesh: id => registry.getMesh(id),
        shouldStretchUvs: (meshId, matId) => registry.shouldStretchUvs(meshId, matId),
        roundSegmentsFor: (meshId, matId) => registry.roundSegmentsFor(meshId, matId),
        // registered, else the host's callback, else the default material
        resolveMaterial: id => {
            if (id === undefined || !options.material || registry.hasMaterial(id)) return registry.resolveMaterial(id)
            if (!asked.has(id)) asked.set(id, options.material(id))
            return asked.get(id) ?? registry.resolveMaterial(id)
        },
    }
    const spawned = spawnModel(model, view, cache)
    const root = new THREE.Group()
    root.name = 'Shape'
    root.userData.snapPlanes = spawned.snapPlanes
    // Bevy's fallback material, one per mesh id (Bevy adds one per terminal; they are alike)
    const fallbacks = new Map<string, Material>()
    // the children in the order of their first terminal: an asset, or a group of terminals with one mesh and material
    const order: (Object3D | SpawnedTerminal<Object3D, Material>[])[] = []
    const groups = new Map<string, SpawnedTerminal<Object3D, Material>[]>()
    const materialIds = new Map<Material, number>()
    const materialOf = (t: SpawnedTerminal<Object3D, Material>): Material => {
        const m = t.material!
        if (m.kind === 'registry') return m.material
        let fb = fallbacks.get(m.meshId)
        if (!fb) {
            // Bevy's `StandardMaterial::default()` but the colour: roughness 0.5, metallic 0, as threepipe's material (the
            // generators' convention: serialisable, editable in the UI). The colour is bevy_color's sRGB (spawn.ts);
            // three.js makes it linear itself (bevy_color does that in f32: a difference ~1e-7)
            const mat = new THREE.PhysicalMaterial({roughness: 0.5, metalness: 0})
            mat.color.setRGB(m.color.red, m.color.green, m.color.blue, THREE.SRGBColorSpace)
            mat.name = m.meshId
            fallbacks.set(m.meshId, fb = mat)
        }
        return fb
    }
    const placementsOf = (t: SpawnedTerminal<Object3D, Material>) =>
        options.assetPlacements ? options.assetPlacements(t.terminal.mesh_id, t.asset!, t.terminal.scope, t.transform.scale) : undefined
    // instanced assets: per asset, its terminals' placements
    const assetGroups = new Map<Object3D, {terminals: SpawnedTerminal<Object3D, Material>[], placements: Mat4[][]}>()
    for (const t of spawned.terminals) {
        if (t.asset !== undefined) {
            const placements = placementsOf(t)
            if (options.instanceAssets) {
                let g = assetGroups.get(t.asset)
                if (!g) {
                    assetGroups.set(t.asset, g = {terminals: [], placements: []})
                    order.push(t.asset)
                }
                g.terminals.push(t)
                g.placements.push(placements ?? [IDENTITY])
                continue
            }
            // as Bevy's `WorldAssetRoot`: the placement on a holder, the scene (its own transform kept) under it
            const holder = new THREE.Group()
            holder.name = t.terminal.mesh_id
            place(holder, t.transform)
            if (!placements) holder.add(t.asset.clone())
            else {
                for (const l of placements) {
                    const fitted = new THREE.Group()
                    fitted.matrixAutoUpdate = false
                    fitted.matrix.fromArray(l)
                    fitted.add(t.asset.clone())
                    holder.add(fitted)
                }
            }
            Object.assign(holder.userData, objectData([t]))
            order.push(holder)
            continue
        }
        const material = materialOf(t)
        let mid = materialIds.get(material)
        if (mid === undefined) materialIds.set(material, mid = materialIds.size)
        const piece = options.pieceMesh?.(t.terminal)
        const meshKey = piece ? 'piece ' + piece.key : meshCacheKeyString(t.meshKey!)
        const key = instancing ? meshKey + '|' + mid : String(t.index)
        let group = groups.get(key)
        if (!group) {
            groups.set(key, group = [])
            order.push(group)
        }
        group.push(piece ? {...t, mesh: piece.mesh, transform: {...t.transform, scale: piece.scale}} : t)
    }
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3()
    for (const entry of order) {
        const g = !Array.isArray(entry) && assetGroups.get(entry)
        if (g) {
            for (const obj of instancedAsset(THREE, entry as Object3D, g.terminals, g.placements)) root.add(obj)
            continue
        }
        if (!Array.isArray(entry)) {
            root.add(entry)
            continue
        }
        const geometry = meshGeometry(THREE, entry[0].mesh!, flipV)
        const material = materialOf(entry[0])
        const name = [...new Set(entry.map(t => t.terminal.mesh_id))].join(', ')
        let obj: Object3D
        if (entry.length === 1) {
            obj = new THREE.Mesh(geometry, material)
            place(obj, entry[0].transform)
        } else {
            const inst = new THREE.InstancedMesh(geometry, material, entry.length)
            entry.forEach((t, i) => {
                const {translation: tr, rotation: r, scale: sc} = t.transform
                inst.setMatrixAt(i, m.compose(p.set(tr[0], tr[1], tr[2]), q.set(r[0], r[1], r[2], r[3]), s.set(sc[0], sc[1], sc[2])))
            })
            inst.instanceMatrix.needsUpdate = true
            obj = inst
        }
        obj.name = name
        Object.assign(obj.userData, objectData(entry))
        root.add(obj)
    }
    return root
}
