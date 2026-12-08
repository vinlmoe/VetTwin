//! Texture naturelle de l'auscultation (couche optionnelle au-dessus de la synthèse de
//! référence de `pcg.rs`).
//!
//! La synthèse de référence (port de `signals_pcg_v5.py` / `pcg_beats.py`) donne des bruits
//! cardiaques faits de sinusoïdes amorties de fréquence fixe et un bruit de fond stationnaire
//! (bruit blanc filtré, modulé par une sinusoïde respiratoire régulière). À l'écoute, B1 et B2
//! sonnent « tonals » et le fond ressemble à un souffle de magnétophone. Cette couche ajoute ce
//! qui manque à l'oreille, sans toucher aux niveaux calés sur la bibliothèque TiHo :
//!
//! - **bruits cardiaques** : fréquence instantanée décroissante pendant le bruit (glissando
//!   descendant), part de bruit à bande limitée sous la même enveloppe (vibration de tissus,
//!   pas un diapason), légère variation battement à battement de la fréquence et de
//!   l'amortissement ;
//! - **fond** : la puissance du fond de référence est conservée mais répartie entre un
//!   grondement de contact (même filtre que la référence) dont le niveau dérive lentement
//!   (pression du pavillon, mouvements du chien) et un murmure respiratoire synchronisé sur
//!   la respiration du modèle (inspiration plus forte, expiration faible), variable d'une
//!   respiration à l'autre ;
//! - **frottements** : rares crépitements brefs de contact (poil sous le pavillon) ;
//! - **fondu** aux deux extrémités (pas de clic au début, à la fin ni en lecture en boucle).
//!
//! Tous les tirages de cette couche passent par un générateur distinct (flux
//! `streams::AUSCULTATION_TEXTURE`) : la suite des tirages de la synthèse de référence n'est
//! pas modifiée. Les constantes sont dans le groupe `texture` de `modules/auscultation.json`
//! (niveau de preuve D : réglages d'écoute, aucune mesure).

use crate::dsp::{butter_bandpass, std};
use crate::error::Issue;
use crate::math;
use crate::rng::NoiseSource;
use crate::signals::sosfilt;
use serde_json::Value as Json;
use std::f64::consts::PI;

/// Paramètres de la texture (groupe `texture` de `modules/auscultation.json`).
#[derive(Debug, Clone, PartialEq)]
#[allow(missing_docs)]
pub struct Texture {
    // bruits cardiaques
    pub sound_noise_frac: f64,
    pub sound_noise_band: (f64, f64),
    pub chirp: f64,
    pub f0_jitter_sd: f64,
    pub tau_jitter_sd: f64,
    // fond
    pub breath_frac: f64,
    pub breath_band: (f64, f64),
    pub breath_exp_level: f64,
    pub breath_shape: f64,
    pub breath_gain_sd: f64,
    pub drift_sd: f64,
    pub drift_hz: f64,
    // frottements
    pub friction_rate_hz: f64,
    pub friction_amp: f64,
    pub friction_band: (f64, f64),
    pub friction_dur_s: (f64, f64),
    // extrémités
    pub fade_s: f64,
}

impl Texture {
    /// Lecture du groupe `texture` ; les anomalies sont ajoutées à `issues`.
    pub(crate) fn from_json(g: &Json, issues: &mut Vec<Issue>) -> Self {
        for k in ["source", "evidence", "calibre_sur"] {
            if g.get(k).and_then(Json::as_str).is_none() {
                issues.push(Issue::new(
                    format!("/texture/{k}"),
                    "provenance requise (source, evidence, calibre_sur)",
                ));
            }
        }
        let mut num = |k: &str, lo: f64, hi: f64| -> f64 {
            match g.get(k).and_then(Json::as_f64) {
                Some(x) if x.is_finite() && (lo..=hi).contains(&x) => x,
                Some(x) => {
                    issues.push(Issue::new(
                        format!("/texture/{k}"),
                        format!("{x} : valeur dans [{lo}, {hi}] attendue"),
                    ));
                    f64::NAN
                }
                None => {
                    issues.push(Issue::new(format!("/texture/{k}"), "nombre requis"));
                    f64::NAN
                }
            }
        };
        let sound_noise_frac = num("sound_noise_frac", 0.0, 1.0);
        let chirp = num("chirp", 0.0, 1.0);
        let f0_jitter_sd = num("f0_jitter_sd", 0.0, 0.5);
        let tau_jitter_sd = num("tau_jitter_sd", 0.0, 0.5);
        let breath_frac = num("breath_frac", 0.0, 0.95);
        let breath_exp_level = num("breath_exp_level", 0.0, 1.0);
        let breath_shape = num("breath_shape", 0.25, 4.0);
        let breath_gain_sd = num("breath_gain_sd", 0.0, 1.0);
        let drift_sd = num("drift_sd", 0.0, 1.0);
        let drift_hz = num("drift_hz", 0.01, 10.0);
        let friction_rate_hz = num("friction_rate_hz", 0.0, 5.0);
        let friction_amp = num("friction_amp", 0.0, 20.0);
        let fade_s = num("fade_s", 0.0, 0.5);
        let mut pair = |k: &str| -> (f64, f64) {
            match g
                .get(k)
                .and_then(Json::as_array)
                .map(|a| a.iter().filter_map(Json::as_f64).collect::<Vec<_>>())
            {
                Some(v) if v.len() == 2 && v[0] > 0.0 && v[0] < v[1] => (v[0], v[1]),
                _ => {
                    issues.push(Issue::new(
                        format!("/texture/{k}"),
                        "bornes [lo, hi] avec 0 < lo < hi attendues",
                    ));
                    (f64::NAN, f64::NAN)
                }
            }
        };
        Self {
            sound_noise_frac,
            sound_noise_band: pair("sound_noise_band_hz"),
            chirp,
            f0_jitter_sd,
            tau_jitter_sd,
            breath_frac,
            breath_band: pair("breath_band_hz"),
            breath_exp_level,
            breath_shape,
            breath_gain_sd,
            drift_sd,
            drift_hz,
            friction_rate_hz,
            friction_amp,
            friction_band: pair("friction_band_hz"),
            friction_dur_s: pair("friction_duration_s"),
            fade_s,
        }
    }
}

/// Bruit gaussien filtré passe-bande (Butterworth d'ordre 2), écart-type 1. La borne haute
/// est ramenée sous 0,45 fs ; si la bande devient vide, renvoie `None`.
fn band_noise(
    n: usize,
    (lo, hi): (f64, f64),
    fs: f64,
    rng: &mut dyn NoiseSource,
) -> Option<Vec<f64>> {
    let hi = hi.min(0.45 * fs);
    if lo >= hi || lo.is_nan() || hi.is_nan() || n == 0 {
        return None;
    }
    let sos = butter_bandpass(2, lo, hi, fs).ok()?;
    let white: Vec<f64> = (0..n).map(|_| rng.standard_normal()).collect();
    let mut y = sosfilt(&sos, &white);
    let sd = std(&y);
    if sd.is_nan() || sd <= 0.0 {
        return None;
    }
    y.iter_mut().for_each(|v| *v /= sd);
    Some(y)
}

/// Gain lognormal de moyenne quadratique 1 : `exp(sd·z − sd²)`.
fn unit_power_gain(sd: f64, z: f64) -> f64 {
    math::exp(sd * z - sd * sd)
}

/// État de la texture pendant une synthèse.
pub(crate) struct TextureState<'a> {
    tex: &'a Texture,
    rng: &'a mut dyn NoiseSource,
    fs: f64,
    /// Réserve de bruit à bande limitée pour les bruits cardiaques (σ = 1).
    sound_noise: Option<Vec<f64>>,
}

impl<'a> TextureState<'a> {
    /// Prépare la texture pour une synthèse à `fs`.
    pub(crate) fn new(tex: &'a Texture, rng: &'a mut dyn NoiseSource, fs: f64) -> Self {
        let n = (2.0 * fs) as usize;
        let sound_noise = band_noise(n, tex.sound_noise_band, fs, rng);
        Self {
            tex,
            rng,
            fs,
            sound_noise,
        }
    }

    /// Bruit cardiaque texturé : même structure que `pcg::s_sound` (composantes, poids,
    /// constantes de temps, attaque) et mêmes tirages de phase dans `noise`, avec
    /// - une fréquence instantanée f(t) = f·(1 + c·e^(−t/τ)) / (1 + 2c/3) : décroissante, de
    ///   moyenne pondérée par l'énergie (∝ e^(−2t/τ)) égale à f, donc centroïde conservé ;
    /// - une part `sound_noise_frac` (en puissance) de bruit à bande limitée sous l'enveloppe
    ///   e^(−t/τ) ; le mélange √(1−α)·tonal + √α·bruit conserve l'énergie du bruit cardiaque ;
    /// - f et τ tirés autour de leur valeur (lognormales de moyenne ≈ 1).
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn sound(
        &mut self,
        n: usize,
        f0: f64,
        tau: f64,
        amp: f64,
        components: &[crate::pcg::SoundComponent],
        attack_tau_s: f64,
        noise: &mut dyn NoiseSource,
    ) -> Vec<f64> {
        let t = self.tex;
        let fs = self.fs;
        let f0 = f0 * math::exp(t.f0_jitter_sd * self.rng.standard_normal());
        let tau = tau * math::exp(t.tau_jitter_sd * self.rng.standard_normal());
        let c = t.chirp;
        let mut tonal = vec![0.0; n];
        for comp in components {
            let ph = noise.uniform(0.0, 2.0 * PI);
            let f = f0 * comp.ratio / (1.0 + 2.0 * c / 3.0);
            let tc = tau * comp.tau_factor;
            for (i, xi) in tonal.iter_mut().enumerate() {
                let tt = i as f64 / fs;
                // phase = 2π ∫ f(s) ds, constante de temps du glissando = celle de la composante
                let phase = 2.0 * PI * f * (tt + c * tc * (1.0 - math::exp(-tt / tc)));
                *xi += comp.weight * math::exp(-tt / tc) * math::sin(phase + ph);
            }
        }
        let alpha = t.sound_noise_frac;
        let rms_tonal = (components.iter().map(|c| c.weight * c.weight).sum::<f64>() / 2.0).sqrt();
        let (buf, off) = match &self.sound_noise {
            Some(b) if alpha > 0.0 && b.len() > n => {
                let off = (self.rng.uniform01() * (b.len() - n) as f64) as usize;
                (Some(b), off)
            }
            _ => (None, 0),
        };
        (0..n)
            .map(|i| {
                let tt = i as f64 / fs;
                let rise = 1.0 - math::exp(-tt / attack_tau_s);
                let nz = match buf {
                    Some(b) => rms_tonal * math::exp(-tt / tau) * b[off + i],
                    None => 0.0,
                };
                // mélange à puissance constante (parties non corrélées)
                let a = if buf.is_some() { alpha } else { 0.0 };
                amp * rise * ((1.0 - a).sqrt() * tonal[i] + a.sqrt() * nz)
            })
            .collect()
    }

    /// Fond texturé ajouté à `sig`. `rumble` : bruit de contact de la référence (σ = 1, même
    /// filtre) ; `bg_rms` : niveau efficace du fond de référence (bg_amp × RMS du « swell »),
    /// conservé en puissance moyenne. Ajoute aussi les frottements puis le fondu.
    pub(crate) fn background(
        &mut self,
        sig: &mut [f64],
        rumble: &[f64],
        bg_rms: f64,
        resp_hz: f64,
    ) {
        let t = self.tex;
        let fs = self.fs;
        let n = sig.len();
        let beta = if resp_hz > 0.0 { t.breath_frac } else { 0.0 };
        // dérive lente du contact : passe-bas du 1er ordre stationnaire, σ = 1
        let a = math::exp(-2.0 * PI * t.drift_hz / fs);
        let sd_stat = ((1.0 - a) / (1.0 + a)).sqrt();
        let mut y = self.rng.standard_normal() * sd_stat;
        let k_rumble = bg_rms * (1.0 - beta * beta).sqrt();
        for (s, r) in sig.iter_mut().zip(rumble) {
            y = a * y + (1.0 - a) * self.rng.standard_normal();
            *s += k_rumble * unit_power_gain(t.drift_sd, y / sd_stat) * r;
        }
        // murmure respiratoire : bruit filtré sous une enveloppe synchronisée sur la
        // respiration (inspiration quand sin(2π f t) > 0, comme le dédoublement de B2)
        if beta > 0.0 {
            if let Some(br) = band_noise(n, t.breath_band, fs, self.rng) {
                let env = |s: f64| {
                    if s > 0.0 {
                        math::pow(s, t.breath_shape)
                    } else {
                        t.breath_exp_level * math::pow(-s, t.breath_shape)
                    }
                };
                // RMS de l'enveloppe sur un cycle (pour conserver la puissance visée)
                let m = 1000;
                let env_rms = ((0..m)
                    .map(|k| {
                        let e = env(math::sin(2.0 * PI * k as f64 / m as f64));
                        e * e
                    })
                    .sum::<f64>()
                    / m as f64)
                    .sqrt();
                if env_rms > 0.0 {
                    let k_breath = bg_rms * beta / env_rms;
                    let n_breaths = (n as f64 / fs * resp_hz).ceil() as usize + 1;
                    let gains: Vec<f64> = (0..n_breaths)
                        .map(|_| unit_power_gain(t.breath_gain_sd, self.rng.standard_normal()))
                        .collect();
                    for (k, s) in sig.iter_mut().enumerate() {
                        let tt = k as f64 / fs;
                        // changement de gain aux passages par zéro de l'enveloppe (début de cycle)
                        let g = gains[((tt * resp_hz) as usize).min(n_breaths - 1)];
                        *s += k_breath * g * env(math::sin(2.0 * PI * resp_hz * tt)) * br[k];
                    }
                }
            }
        }
        // frottements de contact : processus de Poisson, salves brèves à fenêtre de Hann
        if t.friction_rate_hz > 0.0 && t.friction_amp > 0.0 {
            if let Some(fr) = band_noise(n, t.friction_band, fs, self.rng) {
                let dur = n as f64 / fs;
                let mut tt = -math::ln(1.0 - self.rng.uniform01()) / t.friction_rate_hz;
                while tt < dur {
                    let d = self.rng.uniform(t.friction_dur_s.0, t.friction_dur_s.1);
                    let amp = t.friction_amp * bg_rms * math::exp(0.5 * self.rng.standard_normal());
                    let i0 = (tt * fs) as usize;
                    let m = (d * fs) as usize;
                    for j in 0..m {
                        let Some(s) = sig.get_mut(i0 + j) else { break };
                        let w = 0.5 - 0.5 * math::cos(2.0 * PI * j as f64 / m as f64);
                        *s += amp * w * fr[i0 + j];
                    }
                    tt += -math::ln(1.0 - self.rng.uniform01()) / t.friction_rate_hz;
                }
            }
        }
        // fondu en cosinus surélevé aux deux extrémités
        let m = ((t.fade_s * fs) as usize).min(n / 2);
        for j in 0..m {
            let w = 0.5 - 0.5 * math::cos(PI * j as f64 / m as f64);
            sig[j] *= w;
            sig[n - 1 - j] *= w;
        }
    }
}
