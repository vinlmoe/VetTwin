//! Calage de la résistance propre des valve aortique (`r_valve_ao`, coefficient à 20 kg, allométrie s^(−0,75)).
//!
//! `cargo run --release -p vetsim-core --example fit_valves -- r [param=valeur ...]` : pour les deux valves
//! sigmoïdes, gradient maximal ventricule − artère, vitesse maximale du Doppler (débit maximal
//! rapporté à l'aire de l'anneau) et gradient de Bernoulli 4·v² qui lui correspond, puis débit,
//! PAM et FE, à 5, 20 et 40 kg. Sans argument, lit les résistances du module.
//!
//! Critère : le modèle doit être cohérent avec lui-même, le gradient de pression simulé valant
//! le 4·v² de sa propre vitesse Doppler ; le chien sain publié a une vitesse pulmonaire de 0,9 à
//! 1,2 m/s (Brown 2003), donc un gradient VD − AP de 3 à 6 mmHg, et une vitesse aortique de 1,0
//! à 1,7 m/s, donc un gradient VG − Ao de 4 à 11 mmHg.
use serde_json::{json, Value as Json};
use std::path::PathBuf;
use vetsim_core::{evaluate, Patient, PatientModule};

fn read(rel: &str) -> String {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .join(rel);
    std::fs::read_to_string(&p).unwrap_or_else(|e| panic!("{rel}: {e}"))
}

/// Gradient maximal, vitesse maximale (anneau de rayon `r_ann`, cm), temps d'accélération et
/// d'éjection (ms) d'une valve sigmoïde. Éjection : passages au-dessus puis au-dessous de 2 % du
/// débit maximal (même convention que `fit_pulmonary`).
fn valve(p_up: &[f64], p_dn: &[f64], q: &[f64], r_ann: f64, dt: f64) -> (f64, f64, f64, f64) {
    let grad = p_up
        .iter()
        .zip(p_dn)
        .map(|(a, b)| a - b)
        .fold(f64::MIN, f64::max);
    let qmax = q.iter().copied().fold(0.0, f64::max);
    let v = qmax / (std::f64::consts::PI * r_ann * r_ann) / 100.0;
    let thr = 0.02 * qmax;
    let n = q.len();
    let i0 = (1..n).find(|&i| q[i - 1] <= thr && q[i] > thr).unwrap_or(0);
    let (mut ip, mut i1) = (i0, i0);
    while i1 < n && q[i1] > thr {
        if q[i1] > q[ip] {
            ip = i1;
        }
        i1 += 1;
    }
    (
        grad,
        v,
        (ip - i0) as f64 * dt * 1000.0,
        (i1 - i0) as f64 * dt * 1000.0,
    )
}

fn main() {
    let mut pm: Json = serde_json::from_str(&read("modules/healthy_dog.json")).unwrap();
    let mut arg = None;
    for a in std::env::args().skip(1) {
        // `r_valve_ao` garde son allométrie ; les autres surcharges valent à 20 kg (s = 1)
        match a.split_once('=') {
            Some((k, v)) => pm["params"][k] = json!(v.parse::<f64>().unwrap()),
            None => {
                let r: f64 = a.parse().unwrap();
                arg = Some(r);
                pm["params"]["r_valve_ao"] = json!({"div": [r, {"pow": ["s", 0.75]}]});
            }
        }
    }
    let patient = PatientModule::from_json(&pm.to_string(), "p").unwrap();
    let mut out = Vec::new();
    for bw in [5.0, 20.0, 40.0] {
        let pt = Patient::healthy(&patient, bw).unwrap();
        match evaluate(&pt.params) {
            Ok(ev) => {
                let w = &ev.hemo.waveforms;
                // anneau aortique de diamètre 0,795·BW^⅓ (Brown 2003) ; anneau pulmonaire identique
                let r_ann = 0.795 * vetsim_core::math::pow(bw, 1.0 / 3.0) / 2.0;
                let dt = w.t[1] - w.t[0];
                let (g_ao, v_ao, at_ao, et_ao) = valve(&w.p_lv, &w.p_ao, &w.q_ao, r_ann, dt);
                let (g_pu, v_pu, at_pu, et_pu) = valve(&w.p_rv, &w.p_pa, &w.q_pu, r_ann, dt);
                let s = &ev.hemo.summary;
                let mx = |v: &[f64]| v.iter().copied().fold(f64::MIN, f64::max);
                // écart des maxima : c'est lui que l'estimation de la PAPs par le jet d'IT porte
                let (prv, ppa) = (mx(&w.p_rv), mx(&w.p_pa));
                let (plv, pao) = (mx(&w.p_lv), mx(&w.p_ao));
                out.push(json!({"bw": bw,
                    "grad_lv_ao": g_ao, "v_ao": v_ao, "bernoulli_ao": 4.0 * v_ao * v_ao,
                    "grad_rv_pa": g_pu, "v_pu": v_pu, "bernoulli_pu": 4.0 * v_pu * v_pu,
                    "at_ao": at_ao, "lvet": et_ao, "at_pu": at_pu, "rvet": et_pu,
                    "at_et_pu": at_pu / et_pu.max(1.0),
                    "papd": w.p_pa.iter().copied().fold(f64::MAX, f64::min),
                    "papm": w.p_pa.iter().sum::<f64>() / w.p_pa.len() as f64,
                    "p_rv_max": prv, "paps": ppa, "dpic_droit": prv - ppa,
                    "p_lv_max": plv, "sap": pao, "dpic_gauche": plv - pao,
                    "co": s.co, "map": s.map, "ef": s.ef, "edv": s.edv}));
            }
            Err(e) => out.push(json!({"bw": bw, "err": e.to_string()})),
        }
    }
    println!(
        "{}",
        json!({"r_valve_ao": arg.unwrap_or(f64::NAN), "res": out})
    );
}
