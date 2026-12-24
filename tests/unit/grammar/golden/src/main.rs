//! Golden outputs of symbios-shape 0.5.0 for the TypeScript port (threepipe generators/src/lib/grammar).
//! Usage: symbios-golden <inputs.json> <prefixes.json> grammar|rng|model > fixture.json,
//! symbios-golden <derive-cases.json> - derive > derive-golden.json,
//! symbios-golden <libm-inputs.json> - libm > libm-glibc.json,
//! symbios-golden <obb-cases.json> - obb > obb-golden.json,
//! symbios-golden <mesh-cases.json> - mesh|mikk|spawn > … (bevy_symbios_shape 0.11.0, meshing.rs; see README.md).
use std::collections::HashMap;

mod meshing;

use rand::{Rng, RngCore, SeedableRng};
use rand_pcg::Pcg64;
use serde_json::{Value, json};
use symbios_shape::expr::{EvalCtx, parse_expr_str};
use symbios_shape::grammar::{GrammarRule, Statement, parse_ops, parse_rule, parse_statement};
use symbios_shape::model::{FaceProfile, Material, Terminal, compute_mass_properties, taper_to_profile};
use symbios_shape::{Interpreter, Quat, Scope, ShapeError, Vec3};

// ── Verbatim copies of private interpreter.rs functions (checked against the source below) ──
const SPLITMIX_SRC: &str = r#"fn splitmix64(mut z: u64) -> u64 {
    z = z.wrapping_add(0x9E37_79B9_7F4A_7C15);
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^ (z >> 31)
}"#;
fn splitmix64(mut z: u64) -> u64 {
    z = z.wrapping_add(0x9E37_79B9_7F4A_7C15);
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^ (z >> 31)
}
const FORK_SRC: &str = r#"fn fork_state(parent: u64, ordinal: u64) -> u64 {
    splitmix64(parent ^ ordinal.wrapping_add(1).wrapping_mul(0x9E37_79B9_7F4A_7C15))
}"#;
fn fork_state(parent: u64, ordinal: u64) -> u64 {
    splitmix64(parent ^ ordinal.wrapping_add(1).wrapping_mul(0x9E37_79B9_7F4A_7C15))
}
const FNV_SRC: &str = r#"fn fnv1a(s: &str) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in s.as_bytes() {
        h ^= u64::from(*b);
        h = h.wrapping_mul(0x0000_0100_0000_01B3);
    }
    h
}"#;
fn fnv1a(s: &str) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in s.as_bytes() {
        h ^= u64::from(*b);
        h = h.wrapping_mul(0x0000_0100_0000_01B3);
    }
    h
}
const INTERPRETER_RS: &str = include_str!(concat!(env!("SYMBIOS_SRC"), "/src/interpreter.rs"));

fn err_json(e: &ShapeError) -> Value {
    let dbg = format!("{e:?}");
    let kind = dbg.split(|c| c == '(' || c == ' ').next().unwrap().to_string();
    json!({"kind": kind, "message": e.to_string()})
}

fn rule_json(r: &GrammarRule) -> Value {
    json!({"name": r.name, "params": r.params, "variants": serde_json::to_value(&r.variants).unwrap()})
}

fn stmt_json(s: &Statement) -> Value {
    match s {
        Statement::Rule(r) => json!({"Rule": rule_json(r)}),
        Statement::Attr { name, value } => json!({"Attr": {"name": name, "value": value}}),
        Statement::Const { name, value } => json!({"Const": {"name": name, "value": value}}),
        Statement::Style { name, extends, overrides } => {
            json!({"Style": {"name": name, "extends": extends, "overrides": overrides}})
        }
    }
}

fn res<T>(r: Result<T, ShapeError>, f: impl Fn(&T) -> Value) -> Value {
    match r {
        Ok(v) => json!({"ok": f(&v)}),
        Err(e) => json!({"err": err_json(&e)}),
    }
}

fn eval_fixture(src: &str) -> Value {
    // The ctx of expr.rs's tests: scope (10, 4, 8), split 2 of 5, depth 3, FloorH = 3.2, w = 1.5, seed 7.
    let e = match parse_expr_str(src) {
        Ok(e) => e,
        Err(e) => return json!({"err": err_json(&e)}),
    };
    let globals = HashMap::from([("FloorH".to_string(), 3.2)]);
    let params = [("w".to_string(), 1.5)];
    let mut rng = Pcg64::seed_from_u64(7);
    let mut ctx = EvalCtx {
        scope_size: Vec3::new(10.0, 4.0, 8.0),
        split_i: 2.0,
        split_n: 5.0,
        depth: 3.0,
        params: &params,
        globals: &globals,
        rng: &mut rng,
    };
    let r = e.eval(&mut ctx);
    let next = rng.random::<f64>();
    match r {
        Ok(v) => json!({"ok": v, "neg_zero": v == 0.0 && v.is_sign_negative(), "next": next}),
        Err(e) => json!({"err": err_json(&e), "next": next}),
    }
}

fn case(input: &str, full: bool) -> Value {
    let statement = res(parse_statement(input), stmt_json);
    if !full {
        return json!({"input": input, "statement": statement});
    }
    let ops = res(parse_ops(input), |o| serde_json::to_value(o).unwrap());
    let rule = res(parse_rule(input), rule_json);
    let expr = match parse_expr_str(input) {
        Ok(e) => json!({"ok": serde_json::to_value(&e).unwrap(), "display": e.to_string(),
            "node_count": e.node_count(), "eval": eval_fixture(input)}),
        Err(e) => json!({"err": err_json(&e)}),
    };
    json!({"input": input, "ops": ops, "rule": rule, "statement": statement, "expr": expr})
}

fn u(v: u64) -> Value {
    json!(v.to_string())
}

fn rng_golden() -> Value {
    for (name, src) in [("splitmix64", SPLITMIX_SRC), ("fork_state", FORK_SRC), ("fnv1a", FNV_SRC)] {
        assert!(INTERPRETER_RS.contains(src), "{name} copy differs from interpreter.rs");
    }
    let seeds: [u64; 10] = [0, 1, 2, 7, 9, 42, 43, 12345, u64::MAX, 1 << 63];
    let mut streams = Vec::new();
    for &seed in &seeds {
        let mut r = Pcg64::seed_from_u64(seed);
        let u64s: Vec<Value> = (0..24).map(|_| u(r.next_u64())).collect();
        let mut r = Pcg64::seed_from_u64(seed);
        let f64s: Vec<f64> = (0..16).map(|_| r.random::<f64>()).collect();
        let mut r = Pcg64::seed_from_u64(seed);
        let f32s: Vec<f32> = (0..16).map(|_| r.random::<f32>()).collect();
        let mut r = Pcg64::seed_from_u64(seed);
        let u32s: Vec<u32> = (0..8).map(|_| r.next_u32()).collect();
        let mut r = Pcg64::seed_from_u64(seed);
        let mut ranges = Vec::new();
        for (lo, hi) in [(0.0, 1.0), (2.0, 6.0), (-1e35, 1e35), (-5.5, -5.0), (1e-300, 2e-300), (0.0, 100.0), (3.0, 3.0000000000000004)] {
            let a: f64 = r.random_range(lo..hi);
            let b: f64 = r.random_range(lo..=hi);
            ranges.push(json!({"lo": lo, "hi": hi, "exclusive": a, "inclusive": b}));
        }
        let b: f64 = r.random_range(4.0..=4.0);
        ranges.push(json!({"lo": 4.0, "hi": 4.0, "inclusive": b}));
        streams.push(json!({"seed": u(seed), "u64": u64s, "f64": f64s, "f32": f32s, "u32": u32s, "ranges": ranges}));
    }
    // Pcg64::new (used by grammar.rs's const_eval) and from_seed.
    let mut news = Vec::new();
    for (state, stream) in [(0u128, 0u128), (0xcafef00dd15ea5e5, 0xa02bdbf7bb3c0a7ac28fa16a64abf96), (u128::MAX, u128::MAX), (1, 1 << 127)] {
        let mut r = Pcg64::new(state, stream);
        let v: Vec<Value> = (0..8).map(|_| u(r.next_u64())).collect();
        news.push(json!({"state": state.to_string(), "stream": stream.to_string(), "u64": v}));
    }
    let seed_bytes: [u8; 32] = core::array::from_fn(|i| (i as u8).wrapping_mul(37).wrapping_add(11));
    let mut r = Pcg64::from_seed(seed_bytes);
    let from_seed: Vec<Value> = (0..8).map(|_| u(r.next_u64())).collect();
    let mix_in: [u64; 8] = [0, 1, 7, 42, 0x9E37_79B9_7F4A_7C15, u64::MAX, 1 << 63, 123456789];
    let splitmix: Vec<Value> = mix_in.iter().map(|&z| json!([u(z), u(splitmix64(z))])).collect();
    let mut fork = Vec::new();
    for &p in &mix_in {
        for o in [0u64, 1, 2, 5, u64::MAX] {
            fork.push(json!([u(p), u(o), u(fork_state(p, o))]));
        }
    }
    let fnv: Vec<Value> = ["", "a", "win", "winStyle", "héllo", "🙂"].iter().map(|s| json!([s, u(fnv1a(s))])).collect();
    // A root shape's stream: Pcg64::seed_from_u64(splitmix64(seed)) then fork_state children.
    json!({"streams": streams, "new": news, "from_seed": {"bytes": seed_bytes.to_vec(), "u64": from_seed},
        "splitmix64": splitmix, "fork_state": fork, "fnv1a": fnv})
}

fn model_golden() -> Value {
    let rots = [
        Quat::IDENTITY,
        Quat::from_xyzw(0.0, 0.7071067811865476, 0.0, 0.7071067811865476),
        Quat::from_xyzw(0.1825741858350554, 0.3651483716701107, 0.5477225575051661, 0.7302967433402214),
    ];
    let scopes: Vec<Scope> = vec![
        Scope::new(Vec3::ZERO, rots[0], Vec3::new(2.0, 3.0, 4.0)),
        Scope::new(Vec3::new(1.0, -2.0, 0.5), rots[1], Vec3::new(10.0, 0.3, 4.0)),
        Scope::new(Vec3::new(-3.0, 5.0, 7.0), rots[2], Vec3::new(1.5, 2.5, 0.75)),
        Scope::new(Vec3::ZERO, rots[0], Vec3::new(2.0, 0.0, 4.0)),
    ];
    let profiles = vec![
        FaceProfile::Rectangle,
        FaceProfile::Taper(0.0),
        FaceProfile::Taper(0.5),
        FaceProfile::Taper(1.0),
        FaceProfile::Triangle { peak_offset: 0.5 },
        FaceProfile::Triangle { peak_offset: 1.7 },
        FaceProfile::Trapezoid { top_width: 0.4, offset_x: 0.3 },
        FaceProfile::Trapezoid { top_width: 1.5, offset_x: -0.2 },
        FaceProfile::Polygon(vec![glam::DVec2::new(0.0, 0.0), glam::DVec2::new(4.0, 0.0), glam::DVec2::new(4.0, 2.0), glam::DVec2::new(2.0, 2.0), glam::DVec2::new(2.0, 4.0), glam::DVec2::new(0.0, 4.0)]),
        FaceProfile::Polygon(vec![glam::DVec2::new(0.0, 0.0), glam::DVec2::new(0.0, 1.0), glam::DVec2::new(1.0, 0.0)]),
        FaceProfile::Polygon(vec![glam::DVec2::new(0.0, 0.0), glam::DVec2::new(1.0, 1.0), glam::DVec2::new(2.0, 2.0)]),
        FaceProfile::Polygon(vec![glam::DVec2::new(0.0, 0.0), glam::DVec2::new(1.0, 0.0)]),
    ];
    let mut mass = Vec::new();
    for s in &scopes {
        for p in &profiles {
            for d in [1800.0, 1.0, 0.0, -1.0, f64::NAN] {
                let m = compute_mass_properties(s, p, d);
                mass.push(json!({"scope": s, "profile": p, "density": if d.is_nan() { json!("NaN") } else { json!(d) }, "mass": m}));
            }
        }
    }
    let taper: Vec<Value> = [-1.0, 0.0, 0.25, 0.5, 1.0, 1.0 + 1e-10, 0.9999999999, 1.5].iter()
        .map(|&t| json!([t, taper_to_profile(t)])).collect();
    let terminals = vec![
        Terminal::new(scopes[0], "M"),
        Terminal::new_with_taper(scopes[1], "T", 0.5),
        Terminal::new_profiled(scopes[2], "P", profiles[8].clone(), Some(Material::with_density("Brick", 1800.0))),
        Terminal::new_profiled(scopes[0], "Q", FaceProfile::Rectangle, Some(Material::new("Glass"))),
    ];
    let mut labelled = Terminal::new(scopes[0], "L");
    labelled.label = Some("cls".into());
    let mut validate = Vec::new();
    for s in [
        Scope::unit(),
        Scope::new(Vec3::ZERO, Quat::from_xyzw(0.0, 0.0, 0.0, 1.0001), Vec3::ONE),
        Scope::new(Vec3::ZERO, Quat::from_xyzw(0.0, 0.0, 0.0, 1.0002), Vec3::ONE),
        Scope::new(Vec3::ZERO, Quat::from_xyzw(0.0, 0.0, 0.0, 0.9999), Vec3::ONE),
        Scope::new(Vec3::ZERO, Quat::IDENTITY, Vec3::new(1.0, -0.0, 1.0)),
        Scope::new(Vec3::ZERO, Quat::IDENTITY, Vec3::new(1.0, -1e-300, 1.0)),
        Scope::new(Vec3::new(f64::INFINITY, 0.0, 0.0), Quat::IDENTITY, Vec3::ONE),
        Scope::new(Vec3::ZERO, Quat::from_xyzw(0.0, 0.0, 0.0, 0.0), Vec3::ONE),
        Scope::new(Vec3::ZERO, Quat::IDENTITY, Vec3::new(f64::NAN, 1.0, 1.0)),
    ] {
        let p = s.world_point(0.25, 0.5, 1.0);
        let f = |v: Vec3| -> Vec<Value> { [v.x, v.y, v.z].iter().map(|v| if v.is_finite() { json!(v) } else { json!(v.to_string()) }).collect() };
        let valid = s.validate().map_err(|e| err_json(&e)).err();
        validate.push(json!({"position": f(s.position), "rotation": s.rotation, "size": f(s.size),
            "valid": valid, "world_point": f(p)}));
    }
    let world_points: Vec<Value> = scopes.iter().map(|s| json!([s, s.world_point(0.3, 0.6, 0.9)])).collect();
    json!({"mass": mass, "taper_to_profile": taper, "terminals": terminals, "labelled": labelled,
        "validate": validate, "world_points": world_points})
}

// ── derive: models of grammars ───────────────────────────────────────────────

/// One step building an interpreter, as upstream's tests and the bevy examples do.
#[derive(serde::Deserialize)]
#[serde(rename_all = "snake_case")]
enum Setup {
    /// `parse_statement` + `add_statement`
    Stmt(String),
    /// `parse_rule` + `add_grammar_rule` (the `interp_from` helper of upstream's tests)
    Rule(String),
    /// `add_rule(name, parse_ops(ops))`
    Ops(String, String),
    /// `add_weighted_rules(name, [(weight, parse_ops(ops))])`
    Weighted(String, Vec<(f64, String)>),
    /// `add_rule_def(name, params, [(weight, parse_ops(ops))])`
    Def(String, Vec<String>, Vec<(f64, String)>),
    /// `add_rule(name, ops)` with ops as serde JSON (hand-built ASTs the text grammar cannot write)
    Ast(String, Vec<symbios_shape::ops::ShapeOp>),
    /// `add_weighted_rules(name, [(weight, ops)])` with ops as serde JSON
    WeightedAst(String, Vec<(f64, Vec<symbios_shape::ops::ShapeOp>)>),
}

#[derive(serde::Deserialize)]
struct DeriveCase {
    name: String,
    setup: Vec<Setup>,
    root: String,
    scopes: Vec<Scope>,
    /// `null`: leave the interpreter's seed as it is (the default 0 when first)
    seeds: Vec<Option<u64>>,
    #[serde(default)]
    attrs: Vec<(String, f64)>,
    #[serde(default)]
    style: Option<String>,
    #[serde(default)]
    max_depth: Option<usize>,
    #[serde(default)]
    max_terminals: Option<usize>,
}

fn build(case: &DeriveCase) -> Result<Interpreter, ShapeError> {
    let mut interp = Interpreter::new();
    for step in &case.setup {
        match step {
            Setup::Stmt(s) => interp.add_statement(symbios_shape::grammar::parse_statement(s)?)?,
            Setup::Rule(s) => interp.add_grammar_rule(parse_rule(s)?)?,
            Setup::Ops(name, ops) => interp.add_rule(name.as_str(), parse_ops(ops)?),
            Setup::Weighted(name, vs) => {
                let mut v = Vec::new();
                for (w, ops) in vs {
                    v.push((*w, parse_ops(ops)?));
                }
                interp.add_weighted_rules(name.as_str(), v)?
            }
            Setup::Def(name, params, vs) => {
                let mut v = Vec::new();
                for (w, ops) in vs {
                    v.push((*w, parse_ops(ops)?));
                }
                interp.add_rule_def(name.as_str(), params.clone(), v)?
            }
            Setup::Ast(name, ops) => interp.add_rule(name.as_str(), ops.clone()),
            Setup::WeightedAst(name, vs) => interp.add_weighted_rules(name.as_str(), vs.clone())?,
        }
    }
    for (k, v) in &case.attrs {
        interp.set_attr(k.as_str(), *v);
    }
    if let Some(style) = &case.style {
        interp.set_style(style.as_str())?;
    }
    if let Some(d) = case.max_depth {
        interp.max_depth = d;
    }
    if let Some(t) = case.max_terminals {
        interp.max_terminals = t;
    }
    Ok(interp)
}

fn panic_message(p: Box<dyn std::any::Any + Send>) -> String {
    if let Some(s) = p.downcast_ref::<String>() {
        s.clone()
    } else if let Some(s) = p.downcast_ref::<&str>() {
        s.to_string()
    } else {
        "panic".to_string()
    }
}

fn derive_golden(path: &str) -> Value {
    std::panic::set_hook(Box::new(|_| {}));
    let cases: Vec<DeriveCase> = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    let mut out = Vec::new();
    for case in &cases {
        let mut interp = match build(case) {
            Ok(i) => i,
            Err(e) => {
                out.push(json!({"name": case.name, "setup_err": err_json(&e)}));
                continue;
            }
        };
        let rules = serde_json::to_value(interp.rules()).unwrap();
        let mut results = Vec::new();
        for scope in &case.scopes {
            for &seed in &case.seeds {
                if let Some(seed) = seed {
                    interp.seed = seed;
                }
                let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| interp.derive(*scope, case.root.as_str())));
                results.push(match r {
                    Ok(Ok(model)) => json!({"model": model}),
                    Ok(Err(e)) => json!({"err": err_json(&e)}),
                    Err(p) => json!({"panic": panic_message(p)}),
                });
            }
        }
        out.push(json!({"name": case.name, "rules": rules, "results": results}));
    }
    json!(out)
}

// ── libm: the platform's sin, cos, tan, atan and pow ─────────────────────────

fn libm_golden(path: &str) -> Value {
    let inputs: HashMap<String, Vec<String>> = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    let f = |h: &str| f64::from_bits(u64::from_str_radix(h, 16).unwrap());
    let hex = |v: f64| format!("{:016x}", v.to_bits());
    let mut out = serde_json::Map::new();
    for (name, xs) in &inputs {
        let mut m = serde_json::Map::new();
        for x in xs {
            let v = match name.as_str() {
                "sin" => f(x).sin(),
                "cos" => f(x).cos(),
                "tan" => f(x).tan(),
                "atan" => f(x).atan(),
                "acos" => f(x).acos(),
                // f32: the input and the result are f32 values, written as f64
                "sinf" => ((f(x) as f32).sin()) as f64,
                "cosf" => ((f(x) as f32).cos()) as f64,
                "pow" => {
                    let (a, b) = x.split_once(' ').unwrap();
                    f(a).powf(f(b))
                }
                _ => panic!("unknown function {name}"),
            };
            m.insert(x.clone(), json!(hex(v)));
        }
        out.insert(name.clone(), Value::Object(m));
    }
    Value::Object(out)
}

// ── obb: the separating-axis overlap test ────────────────────────────────────

fn obb_golden(path: &str) -> Value {
    let pairs: Vec<(Scope, Scope)> = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    json!(pairs.iter().map(|(a, b)| symbios_shape::obb_overlap(a, b)).collect::<Vec<_>>())
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let what = args.get(3).map(String::as_str).unwrap_or("grammar");
    let strings = |i: usize| -> Vec<String> { serde_json::from_str(&std::fs::read_to_string(&args[i]).unwrap()).unwrap() };
    let out = match what {
        "grammar" => json!({"cases": strings(1).iter().map(|s| case(s, true)).collect::<Vec<_>>(),
            "prefixes": strings(2).iter().map(|s| case(s, false)).collect::<Vec<_>>()}),
        "rng" => rng_golden(),
        "model" => model_golden(),
        "derive" => derive_golden(&args[1]),
        "libm" => libm_golden(&args[1]),
        "obb" => obb_golden(&args[1]),
        "mesh" => meshing::mesh_golden(&args[1]),
        "mikk" => meshing::mikk_golden(&args[1]),
        "spawn" => meshing::spawn_golden(&args[1]),
        _ => panic!("unknown section"),
    };
    println!("{}", serde_json::to_string(&out).unwrap());
}
