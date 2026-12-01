//! Calage de l'inertance du remplissage ventriculaire `l_mi` = `l_tr` (coefficient à 20 kg ;
//! allométrie s^(−1/3), comme `l_ao` et `l_pa`).
//!
//! `cargo run --release -p vetsim-core --example fit_filling -- l` : pour 5, 20 et 40 kg, délai du
//! pic de l'onde E depuis le début du débit mitral (ms), débits maximaux des ondes E et A (mL/s) et
//! leur rapport, temps de décélération de l'onde E (ms, extrapolé à zéro depuis la pente entre 80 %
//! et 40 % du pic), pression moyenne de l'OG, débit, PAM, VTD et VTS du VG.
//!
//! Cible (chien) : la valve mitrale atteint sa pleine excursion 46 ± 7 ms après son ouverture
//! (Yellin et al. 1981) et 44 ± 2 ms avant le pic du débit (Laniado et al. 1975) : pic de l'onde E
//! environ 90 ms après le début du débit. Sans inertance (`l` = 0), le pic est atteint en 5 à 10 ms.
use serde_json::{json, Value as Json};
use std::path::PathBuf;
use vetsim_core::{evaluate, Patient, PatientModule};

fn read(rel: &str) -> String {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .join(rel);
    std::fs::read_to_string(&p).unwrap_or_else(|e| panic!("{rel}: {e}"))
}

fn main() {
    let l: f64 = std::env::args().nth(1).unwrap().parse().unwrap();
    let mut pm: Json = serde_json::from_str(&read("modules/healthy_dog.json")).unwrap();
    pm["params"]["l_mi"] = json!({"mul": [l, {"pow": ["s", -1.0 / 3.0]}]});
    pm["params"]["l_tr"] = json!({"mul": [l, {"pow": ["s", -1.0 / 3.0]}]});
    let patient = PatientModule::from_json(&pm.to_string(), "p").unwrap();
    let mut out = Vec::new();
    for bw in [5.0, 20.0, 40.0] {
        let pt = Patient::healthy(&patient, bw).unwrap();
        match evaluate(&pt.params) {
            Ok(ev) => {
                let w = &ev.hemo.waveforms;
                let dt = w.t[1] - w.t[0];
                let q = &w.q_mi;
                let n = q.len();
                let qmax = q.iter().copied().fold(0.0, f64::max);
                let thr = 0.02 * qmax;
                // début du remplissage : passage au-dessus du seuil après une phase sans débit (systole)
                let mut i0 = 0;
                let mut closed = 0;
                for (i, &qi) in q.iter().enumerate().skip(1) {
                    if qi <= thr {
                        closed += 1;
                    } else {
                        if closed as f64 * dt > 0.08 {
                            i0 = i;
                            break;
                        }
                        closed = 0;
                    }
                }
                // onde E : premier maximum local ; onde A : maximum après le creux qui suit
                let mut ie = i0;
                while ie + 1 < n && q[ie + 1] >= q[ie] {
                    ie += 1;
                }
                let mut iv = ie;
                let mut k = ie;
                while k + 1 < n && q[k] > thr {
                    if q[k] < q[iv] {
                        iv = k;
                    }
                    k += 1;
                }
                let qa = q[iv..k].iter().copied().fold(0.0, f64::max);
                let find = |f: f64| (ie..n).find(|&i| q[i] <= f * q[ie]).unwrap_or(ie);
                let (i80, i40) = (find(0.8), find(0.4));
                let dec = if i40 > i80 {
                    q[ie] / ((q[i80] - q[i40]) / ((i40 - i80) as f64 * dt)) * 1000.0
                } else {
                    f64::NAN
                };
                let s = &ev.hemo.summary;
                out.push(json!({"bw": bw, "e_delay_ms": (ie - i0) as f64 * dt * 1000.0, "q_e": q[ie], "q_a": qa,
                    "e_a": q[ie] / qa, "dec_ms": dec, "la_mean": s.la_mean, "co": s.co, "map": s.map,
                    "edv": s.edv, "esv": s.esv, "lv_edp": s.lv_edp}));
            }
            Err(e) => out.push(json!({"bw": bw, "err": e.to_string()})),
        }
    }
    println!("{}", json!({"l": l, "res": out}));
}
