//! Chronologie gauche–droite : retard d'activation du VD (`rv_delay`) et propagation de la
//! dépolarisation (`act_spread`).
//!
//! Chez le chien vigile, la valve pulmonaire s'ouvre environ 6 ms avant l'aortique (PEP
//! pulmonaire 52,8 ± 2,0 ms, aortique 58,8 ± 4,8 ms ; Trikhun 2020) et la fermeture tricuspide
//! suit la mitrale d'environ 22 ms (dédoublement de B1, `modules/auscultation.json`). Avec des
//! ventricules activés ensemble, le VD, face à une pression pulmonaire basse, éjecte 22 ms avant
//! le VG.
use std::path::PathBuf;
use vetsim_core::hemo::{simulate_hemo, simulate_hemo_beats, HemoResult};
use vetsim_core::rhythm::simulate_conduction;
use vetsim_core::{Params, Patient, PatientModule};

fn read(rel: &str) -> String {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .join(rel);
    std::fs::read_to_string(&p).unwrap_or_else(|e| panic!("{rel}: {e}"))
}

fn healthy() -> Params {
    let pm = PatientModule::from_json(&read("modules/healthy_dog.json"), "p").unwrap();
    Patient::healthy(&pm, 20.0).unwrap().params
}

/// Ouverture d'une valve (s) : premier passage du débit au-dessus de 2 % de son maximum.
fn opening(t: &[f64], q: &[f64]) -> f64 {
    let thr = 0.02 * q.iter().copied().fold(0.0, f64::max);
    let n = q.len();
    let i = (0..n)
        .find(|&i| q[(i + n - 1) % n] <= thr && q[i] > thr)
        .unwrap();
    t[i]
}

/// PEP aortique et pulmonaire (ms, depuis le début du QRS).
fn peps(p: &Params, h: &HemoResult) -> (f64, f64) {
    let w = &h.waveforms;
    let ms = |x: f64| 1000.0 * (x + p.emd_v);
    (ms(opening(&w.t, &w.q_ao)), ms(opening(&w.t, &w.q_pu)))
}

#[test]
fn rv_delay_postpones_pulmonary_ejection_only() {
    // avec le retard calé du module (12 ms depuis le 22/12/2026) et sans lui
    let p = healthy();
    assert!(p.rv_delay > 0.0, "le module ne porte plus de retard du VD");
    let mut q = p.clone();
    q.rv_delay = 0.0;
    let (ao0, pu0) = peps(&q, &simulate_hemo(&q, 22).unwrap());
    let (ao1, pu1) = peps(&p, &simulate_hemo(&p, 22).unwrap());
    // sans retard : la pulmonaire s'ouvre bien avant l'aortique (défaut corrigé)
    assert!(ao0 - pu0 > 15.0, "{ao0} {pu0}");
    // avec le retard : PEP pulmonaire 52,8 ± 4 ms, aortique 58,8 ± 5 ms, écart de 2 à 10 ms
    assert!((pu1 - 52.8).abs() <= 4.0, "PEP pulmonaire {pu1}");
    assert!((ao1 - 58.8).abs() <= 5.0, "PEP aortique {ao1}");
    assert!((2.0..=10.0).contains(&(ao1 - pu1)), "{ao1} − {pu1}");
    // le VG n'est presque pas touché
    assert!((ao1 - ao0).abs() <= 2.0 + 1e-9);
}

#[test]
fn spread_postpones_and_lengthens_isovolumic_phases() {
    let p = healthy();
    let (ao0, _) = peps(&p, &simulate_hemo(&p, 22).unwrap());
    let mut q = p.clone();
    q.act_spread = 1.0;
    let (ao1, _) = peps(&q, &simulate_hemo(&q, 22).unwrap());
    // la moitié de la fenêtre (QRS/2 ≈ 22 ms) à quelques ms près
    assert!(ao1 - ao0 > 10.0 && ao1 - ao0 < 35.0, "{ao0} → {ao1}");
}

/// Le chemin battement par battement applique les mêmes fenêtres : en rythme sinusal régulier,
/// il retrouve le débit du régime périodique avec et sans propagation.
#[test]
fn beat_by_beat_matches_periodic_with_delay() {
    let mut p = healthy();
    p.rv_delay = 0.016;
    p.act_spread = 0.5;
    let per = 60.0 / p.hr;
    let cond = simulate_conduction(&p, 0.0, per, 25.0, &mut || 0.0, None);
    let b = simulate_hemo_beats(&p, &cond, 25.0, 10.0, per).unwrap();
    let r = simulate_hemo(&p, 22).unwrap();
    let (cb, cr) = (b.summary.co, r.summary.co);
    assert!((cb - cr).abs() / cr < 0.03, "{cb} / {cr}");
}
