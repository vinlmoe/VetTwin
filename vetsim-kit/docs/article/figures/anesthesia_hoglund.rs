//! Rejeu du groupe témoin de Höglund et al. 2016 (Acta Vet Scand 58:80, PMC5112883) :
//! 8 chiennes saines, 17,5 kg, acépromazine 0,03 mg/kg IM + méthadone 0,2 mg/kg SC, propofol 4,1 mg/kg,
//! isoflurane (fraction expirée 2,2 / 2,0 / 2,1 / 1,9 % selon la phase), ventilation spontanée, circuit filtre,
//! gaz frais 20-40 mL/kg/min, ovariohystérectomie.
//! Hypothèses non données par l'article : 30 min entre prémédication et induction, bolus en 30 s,
//! incision 25 min après l'induction, oxygène pur (l'article : mélange O2/air à 50 %), gaz frais 2 L/min
//! (à 30 mL/kg/min, FGF=0.525, le modèle n'atteint pas la fraction expirée publiée, évaporateur au maximum).
//! L'évaporateur est asservi à la fraction expirée publiée (variable ET_SCALE pour la réduire).
//! Sortie : CSV sur la sortie standard (une ligne par pas de 10 s, colonne phase), journal sur la sortie d'erreur.
//!
//! Exécution (depuis vetsim-kit/) :
//!   cp docs/article/figures/anesthesia_hoglund.rs crates/vetsim-api/examples/
//!   cargo run --release -p vetsim-api --example anesthesia_hoglund > docs/article/figures/anesthesia_hoglund.csv
//!   rm crates/vetsim-api/examples/anesthesia_hoglund.rs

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
            if s["dead"].is_string() || s["dead"].is_object() {
                eprintln!("DEAD,{:.1},{}", self.t / 60.0, s["dead"]);
                std::process::exit(0);
            }
            self.last = s;
        }
    }
}

fn arg(name: &str, default: f64) -> f64 {
    std::env::var(name).ok().and_then(|v| v.parse().ok()).unwrap_or(default)
}

impl Run {
    /// Avance de `seconds` en asservissant l'évaporateur à la fraction expirée `target` (%).
    fn hold(&mut self, seconds: f64, target: f64, vap: &mut f64) {
        let n = (seconds / 30.0).round() as u64;
        for _ in 0..n {
            let fe = self.last["inhalants"].as_array().and_then(|a| a.iter().find(|i| i["id"] == "isoflurane")).and_then(|i| i["fe"].as_f64()).unwrap_or(0.0);
            *vap = (*vap + 0.6 * (target - fe)).clamp(0.0, 5.0);
            let r = msg(&mut self.e, json!({"op": "anesthesia_event", "options": {"session": self.sid, "event": {"type": "vaporizer", "agent": "isoflurane", "pct": *vap}}}));
            assert_eq!(r["ok"], true, "{r}");
            self.step(30.0);
        }
        eprintln!("VAP,{:.1},{:.2}", self.t / 60.0, *vap);
    }
}

fn main() {
    let scale = arg("ET_SCALE", 1.0);
    let bw = 17.5;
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
    let p: Json = serde_json::from_str(&e.new_patient(&json!({"bw": bw, "variability": false}).to_string())).unwrap();
    let pid = p["patient_id"].as_str().unwrap().to_string();
    let st = msg(&mut e, json!({"op": "anesthesia_start", "patient": pid, "options": {"seed": 1, "procedure": "ovariohysterectomy"}}));
    assert_eq!(st["ok"], true, "{st}");
    let sid = st["session"].as_str().unwrap().to_string();
    let mut r = Run { e, sid, t: 0.0, last: Json::Null };
    println!("t_s,hr,map,sap,dap,co,spo2,etco2,rr,va,temp_c,fi_iso,fe_iso,brain_mac,delta,loc_index,nu,ce_propofol,ce_methadone,ce_dexmedetomidine,plane");

    r.step(60.0);
    eprintln!("PHASE,{:.1},baseline_end", r.t / 60.0);
    assert!(r.ev("acepromazine", json!({"type": "bolus", "agent": "acepromazine", "mg_per_kg": 0.03, "route": "im"})));
    assert!(r.ev("methadone", json!({"type": "bolus", "agent": "methadone", "mg_per_kg": 0.2, "route": "sc"})));
    r.step(30.0 * 60.0);
    eprintln!("PHASE,{:.1},premed_end", r.t / 60.0);
    assert!(r.ev("oxygen", json!({"type": "oxygen", "on": true})));
    assert!(r.ev("induction", json!({"type": "bolus", "agent": "propofol", "mg_per_kg": 4.1, "route": "iv"})));
    let mut tries = 0;
    let mut intubated = false;
    while !intubated && tries < 30 {
        r.step(10.0);
        tries += 1;
        intubated = r.ev("intubation", json!({"type": "intubate"}));
    }
    assert!(intubated, "intubation impossible");
    assert!(r.ev("fresh_gas", json!({"type": "fresh_gas", "l_min": arg("FGF", 2.0)})));
    let mut vap = 3.0;
    r.hold(15.0 * 60.0, 2.2 * scale, &mut vap);
    eprintln!("PHASE,{:.1},phase0_start", r.t / 60.0);
    r.hold(10.0 * 60.0, 2.2 * scale, &mut vap);
    let steps = load("modules/anesthesia/procedures/ovariohysterectomy.json")["steps"].as_array().unwrap().clone();
    // phase 1 : incision ; phase 2 : cornes et pédicules ; phase 3 : col et fermeture
    let phase_of = [1, 2, 2, 2, 3, 3];
    let target = [0.0, 2.0, 2.1, 1.9];
    let mut cur = 0;
    for (i, s) in steps.iter().enumerate() {
        if phase_of[i] != cur {
            cur = phase_of[i];
            eprintln!("PHASE,{:.1},phase{}_start", r.t / 60.0, cur);
        }
        assert!(r.ev(&format!("step_{}", s["id"].as_str().unwrap()), json!({"type": "procedure_step", "index": i})));
        r.hold(s["duration_s"].as_f64().unwrap(), target[cur] * scale, &mut vap);
    }
    eprintln!("PHASE,{:.1},end", r.t / 60.0);
}
