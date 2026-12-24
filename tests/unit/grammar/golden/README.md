# Golden outputs of symbios-shape

The fixtures of `tests/unit/grammar/fixtures` come from the Rust engine itself: this crate runs
[symbios-shape](https://crates.io/crates/symbios-shape) 0.5.0 (the version the port in
`generators/src/lib/grammar` follows) on a corpus of inputs and writes what it gives, as JSON.

- `grammar-golden.json`: for each input, `parse_ops`, `parse_rule`, `parse_statement` and `parse_expr_str` (the AST as
  serde's JSON, or the error's variant and message), and for an expression its Display, node count, and its value in
  the context of expr.rs's tests with the next random draw after it. Then `parse_statement` on every prefix of 22
  long rules.
- `rng-golden.json`: Pcg64 streams (`seed_from_u64`, `new`, `from_seed`), `random::<f64>()`, `random::<f32>()`,
  `next_u32`, `random_range` for f64, and the interpreter's `splitmix64`, `fork_state` and `fnv1a` (private in
  interpreter.rs: copied here, and the build checks the copies are verbatim).
- `model-golden.json`: `compute_mass_properties` (4 scopes × 12 profiles × 5 densities), `taper_to_profile`, the serde
  JSON of terminals, `Scope::validate` and `Scope::world_point`.

The inputs (`make-inputs.mjs`): every string literal of symbios-shape's sources, tests, benches and examples, the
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
```

The fixtures were made with rustc 1.100.0 (aarch64 Linux). Rust's `str` Debug escapes in error messages depend on the
Unicode tables of the Rust version.

</details>
