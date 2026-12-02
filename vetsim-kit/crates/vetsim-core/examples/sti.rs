//! Intervalles systoliques du VG et du VD (chien sain) à 5, 20 et 40 kg.
//!
//! `cargo run --release -p vetsim-core --example sti -- [param=valeur ...]` : surcharges de
//! paramètres du module (valeur numérique, à 20 kg sans allométrie). Sortie (ms) : PEP aortique et
//! pulmonaire (début du QRS → ouverture), décalage pulmonaire − aortique, temps d'éjection (LVET,
//! RVET), contraction (fermeture AV → ouverture sigmoïde) et relaxation (fermeture sigmoïde →
//! ouverture AV) isovolumiques, indice de Tei du VG, dP/dt max du VG, décalages des fermetures
//! tricuspide − mitrale (dédoublement de B1) et pulmonaire − aortique (dédoublement de B2).
//!
//! Le début du QRS précède le début mécanique (t = 0 de la fenêtre) de `emd_v`.
use serde_json::{json, Value as Json};
use std::path::PathBuf;
use vetsim_core::{evaluate, Patient, PatientModule};

fn read(rel: &str) -> String {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .join(rel);
    std::fs::read_to_string(&p).unwrap_or_else(|e| panic!("{rel}: {e}"))
}

/// Ouverture (premier passage au-dessus de 2 % du pic) et fermeture (retour dessous) d'une valve
/// sur une fenêtre périodique, en indices ; la fermeture peut être après le bord (repliée).
fn open_close(q: &[f64]) -> (usize, usize) {
    let n = q.len();
    let thr = 0.02 * q.iter().copied().fold(0.0, f64::max);
    let i0 = (0..n)
        .find(|&i| q[(i + n - 1) % n] <= thr && q[i] > thr)
        .unwrap_or(0);
    let mut i1 = i0;
    while i1 < i0 + n && q[i1 % n] > thr {
        i1 += 1;
    }
    (i0, i1)
}

fn main() {
    let mut pm: Json = serde_json::from_str(&read("modules/healthy_dog.json")).unwrap();
    for a in std::env::args().skip(1) {
        let (k, v) = a.split_once('=').unwrap();
        pm["params"][k] = json!(v.parse::<f64>().unwrap());
    }
    let patient = PatientModule::from_json(&pm.to_string(), "p").unwrap();
    let mut out = Vec::new();
    for bw in [5.0, 20.0, 40.0] {
        let pt = Patient::healthy(&patient, bw).unwrap();
        let p = &pt.params;
        let ev = match evaluate(p) {
            Ok(ev) => ev,
            Err(e) => {
                out.push(json!({"bw": bw, "err": e.to_string()}));
                continue;
            }
        };
        let w = &ev.hemo.waveforms;
        let n = w.t.len();
        let dt = w.t[1] - w.t[0];
        let ms = |i: f64| i * dt * 1000.0;
        let (ao0, ao1) = open_close(&w.q_ao);
        let (pu0, pu1) = open_close(&w.q_pu);
        let (mi0, mi1) = open_close(&w.q_mi);
        let (tr0, tr1) = open_close(&w.q_tr);
        // fermeture AV de ce battement : ramenée dans [−n, ao0]
        let wrap = |close: usize, open: usize| {
            close as f64 - n as f64 * ((close as f64 - open as f64) / n as f64).ceil()
        };
        let mi_c = wrap(mi1, ao0);
        let tr_c = wrap(tr1, pu0);
        let emd = p.emd_v * 1000.0;
        let pep_ao = ms(ao0 as f64) + emd;
        let pep_pu = ms(pu0 as f64) + emd;
        let ivct = ms(ao0 as f64 - mi_c);
        let ivrt = ms((mi0 + n) as f64 - ao1 as f64) % ms(n as f64);
        let lvet = ms((ao1 - ao0) as f64);
        let rvet = ms((pu1 - pu0) as f64);
        let dpdt = w
            .p_lv
            .windows(2)
            .map(|x| (x[1] - x[0]) / dt)
            .fold(f64::MIN, f64::max);
        out.push(
            json!({"bw": bw, "hr": p.hr, "pep_ao": pep_ao, "pep_pu": pep_pu,
            "d_pu_ao": pep_pu - pep_ao, "lvet": lvet, "rvet": rvet, "ivct_lv": ivct,
            "ivct_rv": ms(pu0 as f64 - tr_c), "ivrt_lv": ivrt,
            "tei_lv": (ivct + ivrt) / lvet, "dpdt": dpdt, "map": ev.hemo.summary.map,
            "co": ev.hemo.summary.co, "ef": ev.hemo.summary.ef, "pap": ev.hemo.summary.pap_mean,
            "s1_split": ms(tr_c - mi_c), "s2_split": ms(pu1 as f64 - ao1 as f64),
            "tr_open_ms": ms(tr0 as f64)}),
        );
    }
    println!("{}", serde_json::to_string_pretty(&out).unwrap());
}
