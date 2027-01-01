// Finds symbios-shape's source (for main.rs's check that its copies of private functions are verbatim).
use std::process::Command;

fn main() {
    let cargo = std::env::var("CARGO").unwrap();
    let out = Command::new(cargo).args(["metadata", "--format-version", "1"]).output().unwrap();
    let meta: serde_json::Value = serde_json::from_slice(&out.stdout).unwrap();
    let pkg = meta["packages"].as_array().unwrap().iter()
        .find(|p| p["name"] == "symbios-shape" && p["version"] == "0.5.0").expect("symbios-shape 0.5.0");
    let manifest = std::path::Path::new(pkg["manifest_path"].as_str().unwrap());
    println!("cargo:rustc-env=SYMBIOS_SRC={}", manifest.parent().unwrap().display());
    println!("cargo:rerun-if-changed=Cargo.lock");
}
