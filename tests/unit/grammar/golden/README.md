# Golden outputs of symbios-shape and bevy_symbios_shape

The fixtures of `tests/unit/grammar/fixtures`, and the binary ones on threepipe cloud that `files.mjs` fetches and checks, come from the Rust crates themselves: this crate runs
[symbios-shape](https://crates.io/crates/symbios-shape) 0.5.0 and
[bevy_symbios_shape](https://crates.io/crates/bevy_symbios_shape) 0.11.0 (the versions the port in
`generators/src/lib/grammar` follows; the crates.io 0.11.0 is the source of github.com/TheJanusStream/bevy_symbios_shape
at `f4d8910`) on a corpus of inputs and writes what they give, as JSON. bevy_symbios_shape comes with the Bevy parts it
asks for (no window or renderer: an `App` with the asset registries runs `spawn_shape`).

- `grammar-golden.json`: for each input, `parse_ops`, `parse_rule`, `parse_statement` and `parse_expr_str` (the AST as
  serde's JSON, or the error's variant and message), and for an expression its Display, node count, and its value in
  the context of expr.rs's tests with the next random draw after it. Then `parse_statement` on every prefix of 22
  long rules.
- `rng-golden.json`: Pcg64 streams (`seed_from_u64`, `new`, `from_seed`), `random::<f64>()`, `random::<f32>()`,
  `next_u32`, `random_range` for f64, and the interpreter's `splitmix64`, `fork_state` and `fnv1a` (private in
  interpreter.rs: copied here, and the build checks the copies are verbatim).
- `model-golden.json`: `compute_mass_properties` (4 scopes × 12 profiles × 5 densities), `taper_to_profile`, the serde
  JSON of terminals, `Scope::validate` and `Scope::world_point`.
- `derive-golden.json.gz` (gzipped: 7 MB of JSON): `Interpreter::derive` of every grammar of `derive-cases.json` on
  its scopes and seeds: the `ShapeModel` as serde's JSON, the error, or a panic's message. The cases
  (`make-derive-cases.mjs`): the grammars of the README, the example, the bench and the text-based tests of
  symbios-shape, of bevy_symbios_shape's three examples (detailed_villa, medieval_castle, parametric_hall, read from a
  checkout of https://github.com/TheJanusStream/bevy_symbios_shape at `f4d8910`), and hand-written ones: every op,
  all 15 roof types with their parameters on wide, deep, square, rotated and narrow scopes, snap splits, occlusion
  probes at rotations and offsets, the limits and the errors, and the `edge …` cases: inputs on each threshold of the
  engine and just past it (found with `mutate.mjs`, below), some of them exact by search (a snap plane at exactly
  `lower + 1e-9`, a normal at exactly 0.9 to the split axis, a DutchGable whose upper slopes start exactly 1e-6 above
  the eave with glibc's `tan`). A case sets the interpreter up from rule text, statements, `def`s, weighted bodies,
  or ASTs the text grammar cannot write (`ast`, `weighted_ast`); a `null` seed leaves the seed unset. Each case also
  records the rule table (`Interpreter::rules`) after its setup.
- `libm-glibc.json.gz`: glibc's sin, cos, tan, atan and acos and the f32 sinf and cosf (Rust's std calls the platform
  libm) for every input the port passes them in those derivations, meshes and tangents (`record-libm.mjs` records
  them). V8's results differ in the last bit for a few percent of inputs; the golden tests plug these in and then
  compare bit for bit.
- `obb-golden.json`: `obb_overlap` of 6000 random box pairs, 42 at gaps around its epsilons and 4 that touch exactly
  on one separating axis (`make-obb-cases.mjs`, which the test also calls).
- bevy_symbios_shape (src/meshing.rs; the cases from `make-mesh-cases.mjs`), every f32 as its bits:
  - `mesh-golden.json.gz`: `build_profiled_mesh_with` of `mesh-cases.json` (every face profile, its parameters inside,
    at and past their clamps, sizes zero, negative, tiny, huge and not exact in f32, stretched UVs, round sections at,
    below and past the segment clamps): the whole mesh for two sizes, an FNV-1a hash and counts for the rest;
  - `mikk-golden.json`: `bevy_mikktspace::generate_tangents` on `mikk-cases.json` (triangles and quads with both
    diagonals and ties, degenerate faces, quads with one degenerate triangle, faces of other sizes, mirrored and
    zero-area UVs, NaN, −0, welded duplicates, a seeded random soup, thresholds): the tangent space of every face
    vertex; `mikk-obj-golden.json`: a hash of the tangent spaces of bevy_mikktspace's own sample meshes
    (`mikk-obj` of files.mjs, CC0, from https://github.com/bevyengine/bevy_mikktspace `data/`; its two largest,
    crangeract and tangeract, were compared once and are not kept);
  - `spawn-golden.json.gz`: `SpawnShapeExt::spawn_shape` on `spawn-cases.json` (the three examples with the registries
    they set up, the spawner tests' and tests/language_0_3.rs's grammars, the registry's edges): per derivation the
    root's children in order (Transform, registered scene, mesh by first use, material, TerminalLabel,
    TerminalMass), the SnapPlanes and the mesh cache's counters, and the meshes (whole for the examples);
    `spawn-derive-golden.json.gz` the same for every grammar of `derive-cases.json`, without a registry.

The parser inputs (`make-inputs.mjs`): every string literal of symbios-shape's sources, tests, benches and examples, the
hand-written edge cases of `edge-cases.json` (every op and its errors, statements, rules, expressions, Unicode in error
messages), the DoS caps at and past each limit, and the prefixes.

<details>
<summary>Making them again</summary>

Needs Rust (`curl https://sh.rustup.rs -sSf | sh -s -- -y --profile minimal`) and a symbios-shape 0.5.0 source for
the literals (the crate from crates.io, or a checkout of https://github.com/TheJanusStream/symbios-shape at
`1f69003`, which is the same source):

```sh
cd tests/unit/grammar/golden
node make-inputs.mjs ../../../../.repos/symbios-shape   # writes inputs.json and prefixes.json
cargo build --release
for w in grammar rng model; do target/release/symbios-golden inputs.json prefixes.json $w > ../fixtures/$w-golden.json; done
node make-derive-cases.mjs <bevy_symbios_shape checkout>   # writes ../fixtures/derive-cases.json
target/release/symbios-golden ../fixtures/derive-cases.json - derive | gzip -9 -n > files/derive-golden.json.gz
node make-obb-cases.mjs && target/release/symbios-golden obb-cases.json - obb > ../fixtures/obb-golden.json
# glibc's values lead to other inputs: record and look up in turn until the counts stop changing (needs
# `npm run build:generators`, the recorder runs the built port)
node make-mesh-cases.mjs   # writes ../fixtures/mesh-cases.json, mikk-cases.json, spawn-cases.json and mikk-obj-cases.json
target/release/symbios-golden ../fixtures/mesh-cases.json - mesh | gzip -9 -n > files/mesh-golden.json.gz
target/release/symbios-golden ../fixtures/mikk-cases.json - mikk > ../fixtures/mikk-golden.json
target/release/symbios-golden mikk-obj-cases.json - mikk > ../fixtures/mikk-obj-golden.json
target/release/symbios-golden ../fixtures/spawn-cases.json - spawn | gzip -9 -n > files/spawn-golden.json.gz
target/release/symbios-golden ../fixtures/derive-cases.json - spawn | gzip -9 -n > files/spawn-derive-golden.json.gz
for i in 1 2 3; do node record-libm.mjs; target/release/symbios-golden libm-inputs.json - libm | gzip -9 -n > files/libm-glibc.json.gz; done
```

The f32 quaternions of bevy_symbios_shape's placements are normalized by glam's NEON code on aarch64 (where these
fixtures are made, and what transform.ts ports); glam's SSE2 code on x86_64 sums and divides in another order, so a
golden made there can differ in the last bit of a rotation.

`mutate.mjs` checks that the corpus pins the engine down: it changes one thing at a time in interpreter.ts, roof.ts,
comp.ts, work.ts, query.ts and the math.ts they use (each numeric literal, `<` ↔ `<=`, `>` ↔ `>=`, min ↔ max, a
clamp bound to ±∞), runs the two golden tests, and puts the file back byte for byte (from a copy in /tmp, checked by
sha-256). A mutant that survives is an input the corpus lacks, or a change no input can see.

```sh
node tests/unit/grammar/golden/mutate.mjs --list                     # the mutants, from the repository root
node tests/unit/grammar/golden/mutate.mjs --out /tmp/mutants.json    # all 783 (each runs the two tests, about 3 s)
node tests/unit/grammar/golden/mutate.mjs --retry /tmp/mutants.json  # only those that survived that run
```

serde_json parses floats with its `float_roundtrip` feature (Cargo.toml): without it, a decimal in the cases can read
as a neighbouring double.

The compressed files go to `files/` (a copy of the cached folder, `node_modules/.cache/threepipe-tests/<id>`, with the new ones in
it): upload that folder (`npm run cloud:upload -- files a/ --folder`), then set its id and the hashes in `files.mjs`.

The fixtures were made with rustc 1.100.0 (aarch64 Linux). Rust's `str` Debug escapes in error messages depend on the
Unicode tables of the Rust version.

</details>
