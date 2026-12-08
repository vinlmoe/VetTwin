//! Sortie de l'API `echo` pour un patient, en JSON sur stdout (banc de vérification du rendu
//! d'échocardiographie, `web/echo.js`, hors navigateur).
//!
//! ```text
//! cargo run --release -p vetsim-api --example echo_dump -- --bw 30 [--disease mmvd:0.7] > echo.json
//! ```
//!
//! Usage pédagogique uniquement.

use serde_json::{json, Value as Json};
use std::fs;
use std::path::Path;

fn read(p: &Path) -> Json {
    let s = fs::read_to_string(p).unwrap_or_else(|e| panic!("{}: {e}", p.display()));
    serde_json::from_str(&s).unwrap_or_else(|e| panic!("{}: {e}", p.display()))
}

fn dir_modules(d: &Path) -> Vec<Json> {
    let mut paths: Vec<_> = fs::read_dir(d)
        .unwrap_or_else(|e| panic!("{}: {e}", d.display()))
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.extension().is_some_and(|x| x == "json"))
        .collect();
    paths.sort();
    paths.iter().map(|p| read(p)).collect()
}

fn ok(s: &str) -> Json {
    let j: Json = serde_json::from_str(s).expect("réponse JSON");
    assert_eq!(j["ok"], true, "{j}");
    j
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let arg = |k: &str| {
        args.iter()
            .position(|a| a == k)
            .and_then(|i| args.get(i + 1))
    };
    let dir = arg("--modules").map_or("modules", String::as_str);
    let bw: f64 = arg("--bw").map_or(20.0, |s| s.parse().expect("--bw"));
    let m = Path::new(dir);
    let mods = json!({
        "patient": read(&m.join("healthy_dog.json")),
        "diseases": dir_modules(&m.join("diseases")),
        "drugs": dir_modules(&m.join("drugs")),
        "echo": read(&m.join("echo.json")),
    });
    let mut e = vetsim_api::Engine::new();
    ok(&e.load_modules(&mods.to_string()));
    let p = ok(&e.new_patient(&json!({"bw": bw, "variability": false}).to_string()));
    let pid = p["patient_id"].as_str().expect("patient_id").to_string();
    if let Some(d) = arg("--disease") {
        let (id, sev) = d.split_once(':').expect("--disease id:sévérité");
        let sev: f64 = sev.parse().expect("sévérité");
        ok(&e.add_disease(&pid, &json!({"id": id, "severity": sev}).to_string()));
    }
    let r = ok(&e.echo(&pid, r#"{"duration_s": 4, "fs": 200, "seed": 3}"#));
    println!("{r}");
}
