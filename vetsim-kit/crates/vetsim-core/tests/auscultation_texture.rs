//! Texture naturelle de l'auscultation (`pcg_texture.rs`, groupe `texture` de
//! `modules/auscultation.json`). La texture est un réglage d'écoute (niveau de preuve D) : ces
//! tests vérifient qu'elle ne déplace pas ce qui est calé sur la bibliothèque TiHo.
//! - mêmes battements, mêmes instants, mêmes caractéristiques (grade, souffle, B3) ;
//! - niveau du fond diastolique par bande (50–100, 100–200, 200–400 Hz, rapporté à B1) à
//!   ±3 dB de la synthèse de référence (médiane sur les graines) ;
//! - centroïde spectral à ±15 % de la référence ;
//! - fondu aux extrémités, reproductibilité, configuration invalide refusée.

use std::path::PathBuf;
use vetsim_core::dsp::butter_bandpass;
use vetsim_core::math;
use vetsim_core::pcg::{patient_pcg, AuscultationConfig, PcgOptions, PcgResult};
use vetsim_core::signals::sosfilt;
use vetsim_core::{evaluate, DiseaseModule, Evaluation, NoNoise, Patient, PatientModule};

fn read(rel: &str) -> String {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .join(rel);
    std::fs::read_to_string(&p).unwrap_or_else(|e| panic!("{rel}: {e}"))
}

fn cfg() -> AuscultationConfig {
    AuscultationConfig::from_json(&read("modules/auscultation.json"), "a").unwrap()
}

fn dog(mmvd: Option<f64>) -> Evaluation {
    let pm = PatientModule::from_json(&read("modules/healthy_dog.json"), "p").unwrap();
    let mut pt = Patient::healthy(&pm, 20.0).unwrap();
    if let Some(s) = mmvd {
        let m = DiseaseModule::from_json(&read("modules/diseases/mmvd.json"), "m").unwrap();
        pt.add_disease(&m, s, &mut NoNoise).unwrap();
    }
    evaluate(&pt.params).unwrap()
}

fn pcg(ev: &Evaluation, c: &AuscultationConfig, natural: bool, seed: u64) -> PcgResult {
    let o = PcgOptions {
        natural,
        ..PcgOptions::default()
    };
    patient_pcg(ev, c, &o, seed).unwrap()
}

fn median(mut v: Vec<f64>) -> f64 {
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let n = v.len();
    if n % 2 == 1 {
        v[n / 2]
    } else {
        0.5 * (v[n / 2 - 1] + v[n / 2])
    }
}

/// Niveaux diastoliques par bande (dB rapportés à l'énergie de B1, 60 ms après la fermeture
/// mitrale), même découpage que la mesure des enregistrements TiHo : de A2 + 120 ms au
/// battement suivant − 30 ms.
fn diastolic_levels(r: &PcgResult) -> [f64; 3] {
    let fs = r.fs;
    let x = &r.samples;
    let mut e1 = (0.0, 0usize);
    let mut idx = Vec::new();
    for i in 0..r.beats.len().saturating_sub(1) {
        let c = ((r.beats[i] + r.beat_t_mc[i]) * fs) as usize;
        for v in &x[c..(c + (0.06 * fs) as usize).min(x.len())] {
            e1.0 += v * v;
            e1.1 += 1;
        }
        let d0 = ((r.beats[i] + r.beat_t_ac[i] + 0.12) * fs) as usize;
        let d1 = ((r.beats[i + 1] - 0.03) * fs) as usize;
        if d1 > d0 + (0.1 * fs) as usize {
            idx.extend(d0..d1);
        }
    }
    let e1 = e1.0 / e1.1 as f64;
    let mut out = [0.0; 3];
    for (k, (lo, hi)) in [(50.0, 100.0), (100.0, 200.0), (200.0, 400.0)]
        .into_iter()
        .enumerate()
    {
        let y = sosfilt(&butter_bandpass(4, lo, hi, fs).unwrap(), x);
        let p = idx.iter().map(|&i| y[i] * y[i]).sum::<f64>() / idx.len() as f64;
        out[k] = 10.0 * math::ln(p / e1) / std::f64::consts::LN_10;
    }
    out
}

/// Centroïde spectral de 20 à 800 Hz (DFT directe par pas de 5 Hz).
fn centroid(r: &PcgResult) -> f64 {
    let fs = r.fs;
    let (mut num, mut den) = (0.0, 0.0);
    let mut f = 20.0;
    while f <= 800.0 {
        let w = 2.0 * std::f64::consts::PI * f / fs;
        let (mut re, mut im) = (0.0, 0.0);
        for (i, v) in r.samples.iter().enumerate() {
            re += v * math::cos(w * i as f64);
            im += v * math::sin(w * i as f64);
        }
        let p = re * re + im * im;
        num += f * p;
        den += p;
        f += 5.0;
    }
    num / den
}

#[test]
fn texture_keeps_beats_timing_and_features() {
    let c = cfg();
    assert!(c.texture.is_some(), "groupe texture attendu dans le module");
    for mmvd in [None, Some(0.5)] {
        let ev = dog(mmvd);
        let a = pcg(&ev, &c, false, 7);
        let b = pcg(&ev, &c, true, 7);
        assert_eq!(a.samples.len(), b.samples.len());
        assert_eq!(a.beats, b.beats);
        assert_eq!(a.beat_t_mc, b.beat_t_mc);
        assert_eq!(a.beat_t_ac, b.beat_t_ac);
        assert_eq!(a.features, b.features);
        assert_ne!(a.samples, b.samples, "la texture doit changer le son");
        assert!(b.samples.iter().all(|x| x.is_finite() && x.abs() <= 1.0));
        let peak = b.samples.iter().map(|x| x.abs()).fold(0.0, f64::max);
        assert!((peak - 1.0).abs() < 1e-12, "crête normalisée à 1");
    }
}

#[test]
fn texture_is_reproducible_and_seed_dependent() {
    let c = cfg();
    let ev = dog(None);
    assert_eq!(pcg(&ev, &c, true, 3).samples, pcg(&ev, &c, true, 3).samples);
    assert_ne!(pcg(&ev, &c, true, 3).samples, pcg(&ev, &c, true, 4).samples);
}

#[test]
fn texture_fades_both_ends() {
    let c = cfg();
    let r = pcg(&dog(None), &c, true, 1);
    let (first, last) = (r.samples[0], *r.samples.last().unwrap());
    assert!(first.abs() < 1e-12 && last.abs() < 1e-3, "{first} {last}");
}

#[test]
fn texture_keeps_calibrated_background_levels_and_timbre() {
    let c = cfg();
    for mmvd in [None, Some(0.5)] {
        let ev = dog(mmvd);
        let (mut lr, mut ln) = (vec![Vec::new(); 3], vec![Vec::new(); 3]);
        let (mut cr, mut cn) = (Vec::new(), Vec::new());
        for seed in 0..8 {
            let a = pcg(&ev, &c, false, seed);
            let b = pcg(&ev, &c, true, seed);
            for (k, (x, y)) in diastolic_levels(&a)
                .into_iter()
                .zip(diastolic_levels(&b))
                .enumerate()
            {
                lr[k].push(x);
                ln[k].push(y);
            }
            cr.push(centroid(&a));
            cn.push(centroid(&b));
        }
        for k in 0..3 {
            let (x, y) = (median(lr[k].clone()), median(ln[k].clone()));
            assert!(
                (x - y).abs() <= 3.0,
                "MMVD {mmvd:?}, bande {k} : référence {x:.1} dB, texture {y:.1} dB"
            );
        }
        let (x, y) = (median(cr), median(cn));
        assert!(
            (y / x - 1.0).abs() <= 0.15,
            "MMVD {mmvd:?} : centroïde référence {x:.1} Hz, texture {y:.1} Hz"
        );
    }
}

#[test]
fn natural_without_texture_group_is_refused_and_invalid_texture_rejected() {
    let mut j: serde_json::Value =
        serde_json::from_str(&read("modules/auscultation.json")).unwrap();
    let mut no_tex = j.clone();
    no_tex.as_object_mut().unwrap().remove("texture");
    let c = AuscultationConfig::from_json(&no_tex.to_string(), "a").unwrap();
    assert!(c.texture.is_none());
    let o = PcgOptions {
        natural: true,
        ..PcgOptions::default()
    };
    assert!(patient_pcg(&dog(None), &c, &o, 0).is_err());
    j["texture"]["breath_frac"] = serde_json::json!(1.5);
    j["texture"]["friction_band_hz"] = serde_json::json!([900.0, 250.0]);
    let e = AuscultationConfig::from_json(&j.to_string(), "a")
        .unwrap_err()
        .to_string();
    assert!(e.contains("/texture/breath_frac"), "{e}");
    assert!(e.contains("/texture/friction_band_hz"), "{e}");
}
