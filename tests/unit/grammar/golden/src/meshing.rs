//! The meshing of bevy_symbios_shape 0.11.0 for the TypeScript port (generators/src/lib/grammar/mesh.ts, transform.ts,
//! spawn.ts, mikktspace.ts). f32 values are written as their bits (u32), so NaN, −0 and every last bit compare.
//!
//! - `mesh`: `build_profiled_mesh_with` of hand-written cases (every profile, its parameters at and past their
//!   clamps, sizes, stretched UVs, round sections): a hash and counts, or the whole mesh for the cases that ask.
//! - `mikk`: `bevy_mikktspace::generate_tangents` on hand-written meshes (triangles, quads, degenerate faces), the
//!   tangent space of every face vertex (bevy_mesh only ever gives it triangles).
//! - `spawn`: `SpawnShapeExt::spawn_shape` in a Bevy `App` on the derive corpus' grammars with a registry: per
//!   derivation the root's children in order (their `Transform`, registered scene, mesh, material, `TerminalLabel`,
//!   `TerminalMass`), the `SnapPlanes` and the mesh cache's counters; the meshes once per case (a hash and counts, or
//!   the whole mesh for the cases that ask).

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use bevy::ecs::system::RunSystemOnce;
use bevy::mesh::{Indices, VertexAttributeValues};
use bevy::prelude::*;
use bevy_symbios_shape::mesh::build_profiled_mesh_with;
use bevy_symbios_shape::{ShapeMeshCache, ShapeRegistry, SnapPlanes, SpawnShapeExt, TerminalLabel, TerminalMass};
use serde_json::{Value, json};
use symbios_shape::model::FaceProfile;

use crate::{DeriveCase, build, err_json, panic_message};

fn b(x: f32) -> Value {
    json!(x.to_bits())
}

fn from_bits(x: u32) -> f32 {
    f32::from_bits(x)
}

/// A mesh's attributes and indices as bits
fn mesh_json(mesh: &Mesh) -> Value {
    let attr = |id| match mesh.attribute(id) {
        Some(VertexAttributeValues::Float32x3(v)) => json!(v.iter().flatten().map(|x| x.to_bits()).collect::<Vec<_>>()),
        Some(VertexAttributeValues::Float32x2(v)) => json!(v.iter().flatten().map(|x| x.to_bits()).collect::<Vec<_>>()),
        Some(VertexAttributeValues::Float32x4(v)) => json!(v.iter().flatten().map(|x| x.to_bits()).collect::<Vec<_>>()),
        None => Value::Null,
        _ => panic!("unexpected attribute format"),
    };
    let indices = match mesh.indices() {
        Some(Indices::U32(i)) => json!(i),
        Some(Indices::U16(_)) => panic!("u16 indices"),
        None => Value::Null,
    };
    json!({"positions": attr(Mesh::ATTRIBUTE_POSITION), "normals": attr(Mesh::ATTRIBUTE_NORMAL),
        "uvs": attr(Mesh::ATTRIBUTE_UV_0), "tangents": attr(Mesh::ATTRIBUTE_TANGENT), "indices": indices})
}

/// FNV-1a (64-bit) of a mesh: the vertex count, then positions, normals, uvs and tangents as f32 bits (little-endian
/// u32), then the index count and the indices
fn mesh_hash(mesh: &Mesh) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    let mut word = |w: u32| {
        for byte in w.to_le_bytes() {
            h ^= byte as u64;
            h = h.wrapping_mul(0x100000001b3);
        }
    };
    let count = mesh.count_vertices() as u32;
    word(count);
    for id in [Mesh::ATTRIBUTE_POSITION, Mesh::ATTRIBUTE_NORMAL, Mesh::ATTRIBUTE_UV_0, Mesh::ATTRIBUTE_TANGENT] {
        match mesh.attribute(id) {
            Some(VertexAttributeValues::Float32x3(v)) => v.iter().flatten().for_each(|x| word(x.to_bits())),
            Some(VertexAttributeValues::Float32x2(v)) => v.iter().flatten().for_each(|x| word(x.to_bits())),
            Some(VertexAttributeValues::Float32x4(v)) => v.iter().flatten().for_each(|x| word(x.to_bits())),
            _ => panic!("missing attribute"),
        }
    }
    let Some(Indices::U32(idx)) = mesh.indices() else { panic!("u32 indices") };
    word(idx.len() as u32);
    idx.iter().for_each(|&i| word(i));
    format!("{h:016x}")
}

// ── mesh ─────────────────────────────────────────────────────────────────────

#[derive(serde::Deserialize)]
struct MeshCase {
    profile: FaceProfile,
    /// f64, cast to f32 as the spawner does
    size: [f64; 3],
    #[serde(default)]
    stretch: bool,
    #[serde(default)]
    round: u32,
    /// write the whole mesh (else its hash and counts)
    #[serde(default)]
    full: bool,
}

fn mesh_summary(mesh: &Mesh) -> Value {
    json!({"hash": mesh_hash(mesh), "vertices": mesh.count_vertices(), "indices": mesh.indices().map(|i| i.len())})
}

pub fn mesh_golden(path: &str) -> Value {
    let cases: Vec<MeshCase> = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    json!(cases.iter().map(|c| {
        let size = Vec3::new(c.size[0] as f32, c.size[1] as f32, c.size[2] as f32);
        let mesh = build_profiled_mesh_with(&c.profile, size, c.stretch, c.round);
        if c.full { mesh_json(&mesh) } else { mesh_summary(&mesh) }
    }).collect::<Vec<_>>())
}

// ── mikk ─────────────────────────────────────────────────────────────────────

#[derive(serde::Deserialize)]
struct MikkCase {
    /// f32 bits
    positions: Vec<[u32; 3]>,
    normals: Vec<[u32; 3]>,
    uvs: Vec<[u32; 2]>,
    /// vertex indices per face (any count: mikktspace skips faces that are not 3 or 4)
    faces: Vec<Vec<usize>>,
    #[serde(default)]
    threshold: Option<f32>,
    /// write a hash of the tangent spaces (`tangents_hash`) instead of them
    #[serde(default)]
    hash: bool,
}

/// FNV-1a (64-bit) of the tangent spaces, face by face and vertex by vertex: per vertex a tag (0 unset, 1 none, 2
/// some) and for some the tangent, bitangent, magnitudes (f32 bits) and orientation (0, 1), as u32 little-endian
fn tangents_hash(out: &[Vec<Option<Option<bevy_mikktspace::TangentSpace>>>]) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    let mut word = |w: u32| {
        for byte in w.to_le_bytes() {
            h ^= byte as u64;
            h = h.wrapping_mul(0x100000001b3);
        }
    };
    for face in out {
        for v in face {
            match v {
                None => word(0),
                Some(None) => word(1),
                Some(Some(t)) => {
                    word(2);
                    t.tangent().iter().chain(t.bi_tangent().iter()).for_each(|x| word(x.to_bits()));
                    word(t.tangent_magnitude().to_bits());
                    word(t.bi_tangent_magnitude().to_bits());
                    word(t.is_orientation_preserving() as u32);
                }
            }
        }
    }
    format!("{h:016x}")
}

struct MikkMesh<'a> {
    case: &'a MikkCase,
    out: Vec<Vec<Option<Option<bevy_mikktspace::TangentSpace>>>>,
}

fn tangent_json(ts: &Option<Option<bevy_mikktspace::TangentSpace>>) -> Value {
    match ts {
        None => json!("unset"),
        Some(None) => Value::Null,
        Some(Some(t)) => json!({"tangent": t.tangent().map(f32::to_bits), "bi_tangent": t.bi_tangent().map(f32::to_bits),
            "mag_s": t.tangent_magnitude().to_bits(), "mag_t": t.bi_tangent_magnitude().to_bits(),
            "orientation_preserving": t.is_orientation_preserving()}),
    }
}

impl bevy_mikktspace::Geometry for MikkMesh<'_> {
    fn num_faces(&self) -> usize {
        self.case.faces.len()
    }
    fn num_vertices_of_face(&self, face: usize) -> usize {
        self.case.faces[face].len()
    }
    fn position(&self, face: usize, vert: usize) -> [f32; 3] {
        self.case.positions[self.case.faces[face][vert]].map(from_bits)
    }
    fn normal(&self, face: usize, vert: usize) -> [f32; 3] {
        self.case.normals[self.case.faces[face][vert]].map(from_bits)
    }
    fn tex_coord(&self, face: usize, vert: usize) -> [f32; 2] {
        self.case.uvs[self.case.faces[face][vert]].map(from_bits)
    }
    fn set_tangent(&mut self, ts: Option<bevy_mikktspace::TangentSpace>, face: usize, vert: usize) {
        self.out[face][vert] = Some(ts);
    }
}

pub fn mikk_golden(path: &str) -> Value {
    let cases: Vec<MikkCase> = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    json!(cases.iter().map(|c| {
        let mut m = MikkMesh { case: c, out: c.faces.iter().map(|f| vec![None; f.len()]).collect() };
        let r = match c.threshold {
            None => bevy_mikktspace::generate_tangents(&mut m),
            Some(t) => bevy_mikktspace::generate_tangents_with_threshold(&mut m, t),
        };
        r.unwrap();
        if c.hash {
            json!({"faces": c.faces.len(), "hash": tangents_hash(&m.out)})
        } else {
            json!(m.out.iter().map(|f| f.iter().map(tangent_json).collect::<Vec<_>>()).collect::<Vec<_>>())
        }
    }).collect::<Vec<_>>())
}

// ── spawn ────────────────────────────────────────────────────────────────────

#[derive(serde::Deserialize, Default)]
#[serde(default)]
struct RegistryConfig {
    /// mesh ids with a registered (empty) scene
    meshes: Vec<String>,
    /// material ids with a registered material
    materials: Vec<String>,
    default_material: bool,
    stretch_meshes: Vec<String>,
    stretch_materials: Vec<String>,
    round_meshes: Vec<String>,
    round_materials: Vec<String>,
    round_segments: Option<u32>,
    /// the mesh cache's ceiling: unset the default, null unbounded
    cache_capacity: Option<Option<usize>>,
}

#[derive(serde::Deserialize)]
struct SpawnCase {
    #[serde(flatten)]
    derive: DeriveCase,
    #[serde(default)]
    registry: RegistryConfig,
    /// write the whole meshes (else a hash and counts)
    #[serde(default)]
    full_meshes: bool,
}

struct Named {
    scenes: HashMap<AssetId<WorldAsset>, String>,
    materials: HashMap<AssetId<StandardMaterial>, String>,
    default: Option<AssetId<StandardMaterial>>,
}

fn make_app(cfg: &RegistryConfig) -> (App, Named) {
    let mut app = App::new();
    app.add_plugins(bevy::asset::AssetPlugin::default())
        .init_resource::<Assets<Mesh>>()
        .init_resource::<Assets<StandardMaterial>>()
        .init_resource::<Assets<WorldAsset>>()
        .init_resource::<ShapeMeshCache>();
    let mut registry = ShapeRegistry::new();
    let mut named = Named { scenes: HashMap::new(), materials: HashMap::new(), default: None };
    let world = app.world_mut();
    for id in &cfg.meshes {
        let h = world.resource_mut::<Assets<WorldAsset>>().add(WorldAsset::new(World::new()));
        named.scenes.insert(h.id(), id.clone());
        registry.register_mesh(id.clone(), h);
    }
    for id in &cfg.materials {
        let h = world.resource_mut::<Assets<StandardMaterial>>().add(StandardMaterial::default());
        named.materials.insert(h.id(), id.clone());
        registry.register_material(id.clone(), h);
    }
    if cfg.default_material {
        let h = world.resource_mut::<Assets<StandardMaterial>>().add(StandardMaterial::default());
        named.default = Some(h.id());
        registry.default_material = Some(h);
    }
    cfg.stretch_meshes.iter().for_each(|id| registry.register_stretch_mesh(id.clone()));
    cfg.stretch_materials.iter().for_each(|id| registry.register_stretch_material(id.clone()));
    cfg.round_meshes.iter().for_each(|id| registry.register_round_mesh(id.clone()));
    cfg.round_materials.iter().for_each(|id| registry.register_round_material(id.clone()));
    if let Some(s) = cfg.round_segments {
        registry.set_round_segments(s);
    }
    if let Some(c) = cfg.cache_capacity {
        world.resource_mut::<ShapeMeshCache>().set_capacity(c);
    }
    world.insert_resource(registry);
    (app, named)
}

pub fn spawn_golden(path: &str) -> Value {
    std::panic::set_hook(Box::new(|_| {}));
    let cases: Vec<SpawnCase> = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    let mut out = Vec::new();
    for case in &cases {
        let d = &case.derive;
        if let Err(e) = build(d) {
            out.push(json!({"name": d.name, "setup_err": err_json(&e)}));
            continue;
        }
        let (mut app, mut named) = make_app(&case.registry);
        let mut meshes: Vec<Value> = Vec::new();
        let mut mesh_index: HashMap<AssetId<Mesh>, usize> = HashMap::new();
        let mut results = Vec::new();
        let mut seed: Option<u64> = None;
        for scope in &d.scopes {
            for &s in &d.seeds {
                if s.is_some() {
                    seed = s;
                }
                let mut interp = build(d).unwrap();
                if let Some(s) = seed {
                    interp.seed = s;
                }
                let scope = *scope;
                let root = d.root.clone();
                let result: Arc<Mutex<Option<Result<Entity, Value>>>> = Arc::new(Mutex::new(None));
                let slot = result.clone();
                let run = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    app.world_mut().run_system_once(
                        move |mut commands: Commands,
                              registry: Res<ShapeRegistry>,
                              mut meshes: ResMut<Assets<Mesh>>,
                              mut materials: ResMut<Assets<StandardMaterial>>,
                              mut cache: ResMut<ShapeMeshCache>| {
                            let r = commands.spawn_shape(&interp, scope, &root, &registry, &mut meshes, &mut materials, &mut cache);
                            *slot.lock().unwrap() = Some(r.map_err(|e| err_json(&e)));
                        },
                    ).unwrap();
                }));
                if let Err(p) = run {
                    results.push(json!({"panic": panic_message(p)}));
                    // a fresh app after a panic (its cache is lost; the next counters start again)
                    (app, named) = make_app(&case.registry);
                    continue;
                }
                let r = result.lock().unwrap().take().unwrap();
                let root_entity = match r {
                    Err(e) => {
                        results.push(json!({"err": e}));
                        continue;
                    }
                    Ok(e) => e,
                };
                let world = app.world_mut();
                let children: Vec<Entity> = world.get::<Children>(root_entity).map(|c| c.iter().collect()).unwrap_or_default();
                let mut terminals = Vec::new();
                for child in children {
                    let e = world.entity(child);
                    let t = e.get::<Transform>().unwrap();
                    let mut o = serde_json::Map::new();
                    o.insert("tr".into(), json!([b(t.translation.x), b(t.translation.y), b(t.translation.z),
                        b(t.rotation.x), b(t.rotation.y), b(t.rotation.z), b(t.rotation.w), b(t.scale.x), b(t.scale.y), b(t.scale.z)]));
                    if let Some(scene) = e.get::<WorldAssetRoot>() {
                        o.insert("asset".into(), json!(named.scenes[&scene.0.id()]));
                    }
                    if let Some(m) = e.get::<Mesh3d>() {
                        let id = m.0.id();
                        let next = mesh_index.len();
                        let index = *mesh_index.entry(id).or_insert(next);
                        if index == next {
                            let mesh = world.resource::<Assets<Mesh>>().get(id).unwrap();
                            meshes.push(if case.full_meshes { mesh_json(mesh) } else { mesh_summary(mesh) });
                        }
                        o.insert("mesh".into(), json!(index));
                    }
                    let e = world.entity(child);
                    if let Some(m) = e.get::<MeshMaterial3d<StandardMaterial>>() {
                        let id = m.0.id();
                        o.insert("mat".into(), if let Some(n) = named.materials.get(&id) {
                            json!(n)
                        } else if named.default == Some(id) {
                            json!("default")
                        } else {
                            let mat = world.resource::<Assets<StandardMaterial>>().get(id).unwrap();
                            let c = mat.base_color.to_srgba();
                            json!([b(c.red), b(c.green), b(c.blue), b(c.alpha)])
                        });
                    }
                    let e = world.entity(child);
                    if let Some(l) = e.get::<TerminalLabel>() {
                        o.insert("label".into(), json!(l.as_str()));
                    }
                    if let Some(m) = e.get::<TerminalMass>() {
                        o.insert("mass".into(), json!({"mass": b(m.mass), "centroid": m.centroid.to_array().map(f32::to_bits),
                            "inertia": m.inertia.map(|i| i.to_cols_array().map(f32::to_bits))}));
                    }
                    terminals.push(Value::Object(o));
                }
                let snap: Vec<Value> = world.resource::<SnapPlanes>().iter().map(|p| json!({
                    "point": p.point.to_array().map(f32::to_bits), "normal": p.normal.to_array().map(f32::to_bits), "label": p.label}))
                    .collect();
                let cache = world.resource::<ShapeMeshCache>();
                results.push(json!({"terminals": terminals, "snap": snap,
                    "cache": [cache.hits(), cache.misses(), cache.len(), cache.evictions()]}));
            }
        }
        out.push(json!({"name": d.name, "results": results, "meshes": meshes}));
    }
    json!(out)
}
