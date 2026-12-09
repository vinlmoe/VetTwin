//! Rejoue une session d'API étendue (états, signaux, sons, cœur, échographie, traitements,
//! Monte-Carlo, rein, anesthésie) et imprime chaque réponse sur stdout, une par ligne ; les
//! temps de calcul vont sur stderr. Sert à vérifier qu'une optimisation du moteur ne change
//! aucun bit : la sortie de deux versions doit être identique (`cmp`), et à mesurer le gain.
//!
//! `cargo run --release -p vetsim-api --example api_dump [-- app tc mc renal anesth] > sortie.txt`
use serde_json::{json, Value as Json};
use std::path::PathBuf;
use std::time::Instant;
use vetsim_api::Engine;

fn root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}
fn load(rel: &str) -> Json {
    serde_json::from_str(&std::fs::read_to_string(root().join(rel)).unwrap()).unwrap()
}
fn all(rel: &str) -> Vec<Json> {
    let mut v: Vec<_> = std::fs::read_dir(root().join(rel))
        .unwrap()
        .map(|e| e.unwrap().path())
        .collect();
    v.sort();
    v.iter()
        .map(|p| serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap())
        .collect()
}
fn msg(e: &mut Engine, label: &str, m: Json) -> Json {
    let t = Instant::now();
    let out = e.message(&m.to_string());
    eprintln!("{:8.1} ms  {label}", t.elapsed().as_secs_f64() * 1e3);
    println!("{out}");
    serde_json::from_str(&out).unwrap()
}
fn main() {
    let which: Vec<String> = std::env::args().skip(1).collect();
    let on = |k: &str| which.is_empty() || which.iter().any(|w| w == k);
    let mut e = Engine::new();
    let bundle = json!({
        "patient": load("modules/healthy_dog.json"),
        "auscultation": load("modules/auscultation.json"),
        "variation": load("modules/variation.json"),
        "echo": load("modules/echo.json"),
        "renal": load("modules/renal/renal_model.json"),
        "diseases": all("modules/diseases"), "drugs": all("modules/drugs"),
        "anesthesia": {
            "model": load("modules/anesthesia/anesthesia_model.json"),
            "agents": all("modules/anesthesia/agents"),
            "inhalants": all("modules/anesthesia/inhalants"),
            "procedures": all("modules/anesthesia/procedures"),
        }
    });
    println!("{}", e.load_modules(&bundle.to_string()));
    msg(&mut e, "list_modules", json!({"op": "list_modules"}));
    let cases: Vec<(f64, Vec<(&str, f64)>)> = vec![
        (20.0, vec![]),
        (20.0, vec![("mmvd", 0.8)]),
        (8.0, vec![("mmvd", 0.5), ("ckd", 0.6)]),
        (30.0, vec![("addison", 0.9)]),
        (20.0, vec![("atrial_fibrillation", 0.7)]),
        (12.0, vec![("av_block", 0.8)]),
        (25.0, vec![("pulmonary_hypertension", 0.7)]),
        (20.0, vec![("pneumonia", 0.8)]),
        (20.0, vec![("ventricular_premature", 0.6)]),
        (20.0, vec![("sick_sinus", 0.7)]),
        (20.0, vec![("mmvd", 1.0), ("ckd", 1.0), ("addison", 1.0)]),
    ];
    if on("app") {
        for (ci, (bw, ds)) in cases.iter().enumerate() {
            for variability in [false, true] {
                // comme l'application web : un patient par opération, mêmes paramètres
                let mk = |e: &mut Engine| {
                    let p = msg(
                        e,
                        "new_patient",
                        json!({"op": "new_patient", "options": {"bw": bw, "seed": 7 + ci, "variability": variability}}),
                    );
                    let id = p["patient_id"].as_str().unwrap().to_string();
                    for (d, s) in ds {
                        msg(
                            e,
                            "add_disease",
                            json!({"op": "add_disease", "patient": id, "options": {"id": d, "severity": s}}),
                        );
                    }
                    id
                };
                let l = format!("cas {ci} var={variability}");
                let id = mk(&mut e);
                msg(
                    &mut e,
                    &format!("state        {l}"),
                    json!({"op": "state", "patient": id, "options": {"signals": true, "duration_s": 8, "seed": 3}}),
                );
                msg(
                    &mut e,
                    &format!("state bis    {l}"),
                    json!({"op": "state", "patient": id, "options": {}}),
                );
                msg(
                    &mut e,
                    &format!("signals      {l}"),
                    json!({"op": "signals", "patient": id, "options": {"seed": 3, "duration_s": 6}}),
                );
                let id = mk(&mut e);
                msg(
                    &mut e,
                    &format!("pcg          {l}"),
                    json!({"op": "pcg", "patient": id, "options": {"site": "apex", "duration_s": 4, "seed": 5}}),
                );
                msg(
                    &mut e,
                    &format!("pcg nat      {l}"),
                    json!({"op": "pcg", "patient": id, "options": {"natural": false, "duration_s": 3}}),
                );
                let id = mk(&mut e);
                msg(
                    &mut e,
                    &format!("heart        {l}"),
                    json!({"op": "heart", "patient": id, "options": {"duration_s": 6, "fs": 200, "seed": 3}}),
                );
                msg(
                    &mut e,
                    &format!("echo         {l}"),
                    json!({"op": "echo", "patient": id, "options": {"duration_s": 6, "fs": 200, "seed": 3}}),
                );
                msg(
                    &mut e,
                    &format!("state conc   {l}"),
                    json!({"op": "state", "patient": id, "options": {"conc": {"pimobendan": 0.02, "furosemide": 1.5}, "D": 100, "U": 5}}),
                );
                msg(&mut e, "drop", json!({"op": "drop_patient", "patient": id}));
            }
        }
    }
    let doses = json!([{"t_h": 0, "drug": "furosemide", "mg_per_kg": 2.0, "route": "iv"},
                       {"t_h": 2, "drug": "pimobendan", "mg_per_kg": 0.25, "route": "po"},
                       {"t_h": 12, "drug": "furosemide", "mg_per_kg": 2.0, "route": "po"}]);
    let times = json!([0.0, 0.5, 1.0, 2.0, 4.0, 6.0, 12.0, 13.0, 24.0]);
    for (ci, (bw, ds)) in cases
        .iter()
        .enumerate()
        .filter(|(i, _)| [0, 1, 2, 3, 5, 10].contains(i))
    {
        let p = msg(
            &mut e,
            "new_patient",
            json!({"op": "new_patient", "options": {"bw": bw, "seed": 1, "variability": false}}),
        );
        let id = p["patient_id"].as_str().unwrap().to_string();
        for (d, s) in ds {
            msg(
                &mut e,
                "add_disease",
                json!({"op": "add_disease", "patient": id, "options": {"id": d, "severity": s}}),
            );
        }
        if on("tc") {
            let t_eval: Vec<f64> = (0..=96).map(|i| i as f64 * 0.25).collect();
            for rep in 0..2 {
                msg(
                    &mut e,
                    &format!("timecourse   cas {ci} #{rep}"),
                    json!({"op": "timecourse", "patient": id, "options":
                    {"doses": doses, "t_end_h": 24, "t_eval_h": t_eval, "state_times_h": times}}),
                );
            }
            msg(
                &mut e,
                &format!("timecourse0  cas {ci}"),
                json!({"op": "timecourse", "patient": id, "options":
                {"doses": [], "t_end_h": 24, "t_eval_h": [0, 12, 24], "state_times_h": [0, 12, 24]}}),
            );
        }
        if on("mc") && ci < 3 {
            msg(
                &mut e,
                &format!("montecarlo   cas {ci}"),
                json!({"op": "montecarlo", "patient": id, "options":
                {"state_times_h": [0.0, 2.0, 6.0, 24.0], "doses": doses, "n": 12, "seed": 3, "keys": ["hr", "map", "creat", "k"],
                 "trajectories": 3, "scale": {"natural": 1, "disease": 1, "drug": 1, "measurement": 1}}}),
            );
            msg(
                &mut e,
                &format!("montecarlo1  cas {ci}"),
                json!({"op": "montecarlo", "patient": id, "options":
                {"state_times_h": [0.0, 24.0], "n": 5, "seed": 1, "keys": ["map"]}}),
            );
        }
        if on("renal") && ci < 4 {
            msg(
                &mut e,
                &format!("renal_course cas {ci}"),
                json!({"op": "renal_course", "patient": id, "options":
                {"doses": [{"t_h": 0, "drug": "furosemide", "mg_per_kg": 2, "route": "iv"}], "t_end_h": 12, "every_h": 2}}),
            );
        }
    }
    if on("anesth") {
        let p = msg(
            &mut e,
            "new_patient",
            json!({"op": "new_patient", "options": {"bw": 20, "variability": false}}),
        );
        let pid = p["patient_id"].as_str().unwrap().to_string();
        msg(&mut e, "anesthesia_list", json!({"op": "anesthesia_list"}));
        let s = msg(
            &mut e,
            "anesthesia_start",
            json!({"op": "anesthesia_start", "patient": pid, "options": {"seed": 2, "procedure": "castration"}}),
        );
        let sid = s["session"].as_str().unwrap_or("s0").to_string();
        let ev = |e: &mut Engine, ev: Json| {
            msg(
                e,
                "anesthesia_event",
                json!({"op": "anesthesia_event", "options": {"session": sid, "event": ev}}),
            );
        };
        let step = |e: &mut Engine, n: u32| {
            msg(
                e,
                &format!("anesthesia_step x{n}"),
                json!({"op": "anesthesia_step", "options": {"session": sid, "dt_s": 5, "n": n}}),
            );
        };
        ev(
            &mut e,
            json!({"type": "bolus", "agent": "dexmedetomidine", "mg_per_kg": 0.005, "route": "im"}),
        );
        step(&mut e, 24);
        ev(
            &mut e,
            json!({"type": "bolus", "agent": "propofol", "mg_per_kg": 4.0, "route": "iv"}),
        );
        ev(&mut e, json!({"type": "intubate"}));
        step(&mut e, 24);
        msg(
            &mut e,
            "anesthesia_record",
            json!({"op": "anesthesia_record", "options": {"session": sid}}),
        );
        msg(
            &mut e,
            "anesthesia_end",
            json!({"op": "anesthesia_end", "options": {"session": sid}}),
        );
    }
}
