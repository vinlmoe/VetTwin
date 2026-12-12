//! Cas de la figure « anesthetic record » de l'article : chienne saine de 20 kg, ovariohystérectomie.
//! Sortie : CSV sur la sortie standard (une ligne par pas de 10 s), journal sur la sortie d'erreur.
//!
//! Exécution (depuis vetsim-kit/) :
//!   cp docs/article/figures/anesthesia_case.rs crates/vetsim-api/examples/
//!   cargo run --release -p vetsim-api --example anesthesia_case > docs/article/figures/anesthesia_case.csv
//!   rm crates/vetsim-api/examples/anesthesia_case.rs

use serde_json::{json, Value as Json};
use std::path::PathBuf;
use vetsim_api::Engine;

fn root() -> PathBuf {
    // VETSIM_ROOT : autre dossier contenant modules/ (analyse de sensibilité sur une copie)
    match std::env::var("VETSIM_ROOT") {
        Ok(r) => PathBuf::from(r),
        Err(_) => PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../.."),
    }
}
fn load(rel: &str) -> Json {
    serde_json::from_str(&std::fs::read_to_string(root().join(rel)).unwrap()).unwrap()
}
fn all(rel: &str) -> Vec<Json> {
    let mut v: Vec<_> = std::fs::read_dir(root().join(rel)).unwrap().map(|e| e.unwrap().path()).collect();
    v.sort();
    v.iter().map(|p| serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap()).collect()
}
fn msg(e: &mut Engine, m: Json) -> Json {
    serde_json::from_str(&e.message(&m.to_string())).unwrap()
}

struct Run {
    e: Engine,
    sid: String,
    t: f64,
    last: Json,
}
impl Run {
    fn ev(&mut self, label: &str, ev: Json) -> bool {
        let r = msg(&mut self.e, json!({"op": "anesthesia_event", "options": {"session": self.sid, "event": ev}}));
        let ok = r["ok"] == true;
        if ok {
            eprintln!("EVENT,{:.1},{}", self.t / 60.0, label);
        }
        ok
    }
    fn step(&mut self, seconds: f64) {
        let n = (seconds / 10.0).round() as u64;
        for _ in 0..n {
            let r = msg(&mut self.e, json!({"op": "anesthesia_step", "options": {"session": self.sid, "dt_s": 10, "n": 1}}));
            assert_eq!(r["ok"], true, "{r}");
            let s = r["snapshots"][0].clone();
            self.t = s["t_s"].as_f64().unwrap();
            let f = |v: &Json| v.as_f64().map(|x| format!("{x:.4}")).unwrap_or_default();
            let iso = &s["inhalants"].as_array().unwrap().iter().find(|i| i["id"] == "isoflurane").cloned().unwrap_or(Json::Null);
            let ce = |id: &str| s["agents"].as_array().unwrap().iter().find(|a| a["id"] == id).map(|a| f(&a["ce"])).unwrap_or_default();
            println!(
                "{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{}",
                f(&s["t_s"]), f(&s["vitals"]["hr"]), f(&s["vitals"]["map"]), f(&s["vitals"]["sap"]), f(&s["vitals"]["dap"]),
                f(&s["vitals"]["co"]), f(&s["vitals"]["spo2"]), f(&s["etco2"]), f(&s["rr"]), f(&s["va"]), f(&s["temp_c"]),
                f(&iso["fi"]), f(&iso["fe"]), f(&iso["brain_mac"]), f(&s["depth"]["delta"]), f(&s["depth"]["loc_index"]),
                f(&s["nociception"]["nu"]), ce("propofol"), ce("methadone"), ce("dexmedetomidine"),
                s["depth"]["plane"].as_str().unwrap_or(""),
            );
            self.last = s;
        }
    }
}

fn arg(name: &str, default: f64) -> f64 {
    std::env::var(name).ok().and_then(|v| v.parse().ok()).unwrap_or(default)
}

fn main() {
    // Réglages du cas (variables d'environnement pour explorer ; valeurs par défaut = figure).
    let dex = arg("DEX", 0.0); // mg/kg IM
    let prop = arg("PROP", 4.0); // mg/kg IV
    let vap1 = arg("VAP1", 2.0); // % pendant les 5 premières minutes
    let vap2 = arg("VAP2", 1.5); // % ensuite
    let mut e = Engine::new();
    let bundle = json!({
        "patient": load("modules/healthy_dog.json"), "diseases": [], "drugs": [],
        "anesthesia": {
            "model": load("modules/anesthesia/anesthesia_model.json"),
            "agents": all("modules/anesthesia/agents"),
            "inhalants": all("modules/anesthesia/inhalants"),
            "procedures": all("modules/anesthesia/procedures"),
        }
    });
    let r: Json = serde_json::from_str(&e.load_modules(&bundle.to_string())).unwrap();
    assert_eq!(r["ok"], true, "{r}");
    let p: Json = serde_json::from_str(&e.new_patient(r#"{"bw": 20, "variability": false}"#)).unwrap();
    let pid = p["patient_id"].as_str().unwrap().to_string();
    let st = msg(&mut e, json!({"op": "anesthesia_start", "patient": pid, "options": {"seed": 1, "procedure": "ovariohysterectomy"}}));
    assert_eq!(st["ok"], true, "{st}");
    let sid = st["session"].as_str().unwrap().to_string();
    let mut r = Run { e, sid, t: 0.0, last: Json::Null };
    println!("t_s,hr,map,sap,dap,co,spo2,etco2,rr,va,temp_c,fi_iso,fe_iso,brain_mac,delta,loc_index,nu,ce_propofol,ce_methadone,ce_dexmedetomidine,plane");

    r.step(120.0);
    if dex > 0.0 {
        assert!(r.ev("premedication_dex", json!({"type": "bolus", "agent": "dexmedetomidine", "mg_per_kg": dex, "route": "im"})));
    }
    assert!(r.ev("premedication", json!({"type": "bolus", "agent": "methadone", "mg_per_kg": 0.3, "route": "im"})));
    r.step(20.0 * 60.0);
    assert!(r.ev("oxygen", json!({"type": "oxygen", "on": true})));
    r.step(180.0);
    assert!(r.ev("induction", json!({"type": "bolus", "agent": "propofol", "mg_per_kg": prop, "route": "iv"})));
    let mut tries = 0;
    let mut intubated = false;
    while !intubated && tries < 30 {
        r.step(10.0);
        tries += 1;
        intubated = r.ev("intubation", json!({"type": "intubate"}));
    }
    assert!(intubated, "intubation impossible");
    assert!(r.ev("fresh_gas_2", json!({"type": "fresh_gas", "l_min": 2})));
    assert!(r.ev("vaporizer_high", json!({"type": "vaporizer", "agent": "isoflurane", "pct": vap1})));
    assert!(r.ev("fluids", json!({"type": "fluids", "ml_kg_h": 5})));
    r.step(5.0 * 60.0);
    assert!(r.ev("vaporizer_maintenance", json!({"type": "vaporizer", "agent": "isoflurane", "pct": vap2})));
    r.step(10.0 * 60.0);
    let steps = load("modules/anesthesia/procedures/ovariohysterectomy.json")["steps"].as_array().unwrap().clone();
    for (i, s) in steps.iter().enumerate() {
        assert!(r.ev(&format!("step_{}", s["id"].as_str().unwrap()), json!({"type": "procedure_step", "index": i})));
        r.step(s["duration_s"].as_f64().unwrap());
    }
    assert!(r.ev("end_surgery", json!({"type": "end_surgery"})));
    assert!(r.ev("vaporizer_0", json!({"type": "vaporizer", "agent": "isoflurane", "pct": 0})));
    assert!(r.ev("fresh_gas_4", json!({"type": "fresh_gas", "l_min": 4})));
    let mut tries = 0;
    loop {
        r.step(10.0);
        tries += 1;
        if r.last["reflexes"]["swallowing"] == true || tries > 360 {
            break;
        }
    }
    assert!(r.ev("extubation", json!({"type": "extubate"})));
    r.step(15.0 * 60.0);
    let rec = msg(&mut r.e, json!({"op": "anesthesia_record", "options": {"session": r.sid}}));
    eprintln!("MILESTONES,{}", rec["milestones"]);
}
