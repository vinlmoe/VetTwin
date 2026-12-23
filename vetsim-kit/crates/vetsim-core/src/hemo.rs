//! Boucle cardiovasculaire à 6 compartiments et élastances variables
//! (miroir de `physio.simulate_hemo`, MODEL_SPEC §2).
//!
//! États : volumes `[VG, VD, aorte, veines systémiques, artère pulmonaire, veines pulmonaires/OG]`
//! (mL), débits antérogrades aortique et pulmonaire (mL/s), freinés par l'inertance des colonnes
//! éjectées (windkessels à quatre éléments, systémique et pulmonaire). Les ventricules suivent une élastance activée par un demi-cosinus (systole `ts`,
//! relaxation `tr`), avec une relation télédiastolique exponentielle ; les vaisseaux sont des
//! compliances linéaires ; les valves sont des diodes lisses avec une conductance de fuite
//! (régurgitation).

use crate::error::Error;
use crate::math;
use crate::ode::{solve, Options};
use crate::params::Params;

/// Activation ventriculaire `e(t)` ∈ [0, 1] : demi-cosinus montant sur `[0, ts)`,
/// descendant sur `[ts, ts + tr)`, nulle en diastole.
pub fn activation(t: f64, period: f64, ts: f64, tr: f64) -> f64 {
    activation_g(t, period, ts, tr, 1.0)
}

/// Activation périodique, montée de forme `γ` : `½(1 − cos(π·(t/ts)^γ))` ; `γ < 1` raidit le
/// début de la contraction (phase isovolumique plus brève), `γ = 1` : demi-cosinus.
pub fn activation_g(t: f64, period: f64, ts: f64, tr: f64, gamma: f64) -> f64 {
    // reste euclidien : t peut être négatif (fenêtre de dépolarisation retardée)
    let tc = t.rem_euclid(period);
    if tc < ts {
        0.5 * (1.0 - math::cos(std::f64::consts::PI * math::pow(tc / ts, gamma)))
    } else if tc < ts + tr {
        0.5 * (1.0 + math::cos(std::f64::consts::PI * (tc - ts) / tr))
    } else {
        0.0
    }
}

/// Nombre de points de la quadrature de la fenêtre de dépolarisation.
const SPREAD_NODES: usize = 8;

/// Activation d'un ventricule dont le myocarde se dépolarise progressivement : les instants
/// d'activation locaux sont répartis uniformément sur `[d, d + w]` (s) et l'activation du
/// ventricule est la moyenne des activations locales `f(t − τ)` (règle du point milieu à
/// [`SPREAD_NODES`] points). `w = 0` : activation synchrone `f(t − d)`.
pub fn spread_activation<F: Fn(f64) -> f64>(f: F, t: f64, d: f64, w: f64) -> f64 {
    if w <= 0.0 {
        return f(t - d);
    }
    let h = w / SPREAD_NODES as f64;
    (0..SPREAD_NODES)
        .map(|k| f(t - d - (k as f64 + 0.5) * h))
        .sum::<f64>()
        / SPREAD_NODES as f64
}

/// Fenêtres de dépolarisation (retard, durée ; s) du VG et du VD pour un QRS de durée `qrs` :
/// VG sur `[0, act_spread·qrs]`, VD décalé de `rv_delay`.
pub fn spread_windows(p: &Params, qrs: f64) -> [(f64, f64); 2] {
    let w = p.act_spread * qrs;
    [(0.0, w), (p.rv_delay, w)]
}

/// Pression ventriculaire : `e·Ees·(V − V0) + (1 − e)·a·(exp(clip(b(V − V0), −20, 8)) − 1)`.
pub fn ventricular_pressure(v: f64, e: f64, ees: f64, v0: f64, a: f64, b: f64) -> f64 {
    ventricular_pressure_beat(v, e, e, ees, v0, a, b)
}

/// Pression ventriculaire battement par battement : élastance active `e_act·Ees` (amplitude
/// propre du battement) + raideur passive pondérée par `1 − e` (miroir de `physio._vent_p`).
pub fn ventricular_pressure_beat(
    v: f64,
    e: f64,
    e_act: f64,
    ees: f64,
    v0: f64,
    a: f64,
    b: f64,
) -> f64 {
    let x = (b * (v - v0)).clamp(-20.0, 8.0);
    e_act * ees * (v - v0) + (1.0 - e) * a * (math::exp(x) - 1.0)
}

/// Constante de la loi d'orifice : `v (cm/s) = 50·√Δp (mmHg)` (Bernoulli, `Δp = 4v²` en m/s),
/// donc `Q (mL/s) = 50·A (cm²)·√Δp`.
pub const ORIFICE_K: f64 = 50.0;
/// Lissage de la loi d'orifice autour de Δp = 0 (mmHg).
const ORIFICE_DELTA: f64 = 0.5;

/// Fuite rétrograde par un orifice d'aire `area` (cm²) : `(1 − σ)·K·A·Δp/(Δp² + δ²)^¼`,
/// soit `−K·A·√|Δp|` dès que |Δp| ≫ δ (loi d'orifice de Bernoulli).
pub fn orifice_leak(dp: f64, area: f64) -> f64 {
    orifice_leak_s(dp, area, diode(dp))
}

/// Ouverture de la diode lisse, `σ = ½(1 + tanh(Δp/0,3))`.
#[inline]
fn diode(dp: f64) -> f64 {
    0.5 * (1.0 + math::tanh(dp / 0.3))
}

/// [`orifice_leak`] pour une ouverture `s = diode(dp)` déjà calculée (la `tanh` domine le coût
/// du second membre : chaque valve ne la calcule qu'une fois).
#[inline]
fn orifice_leak_s(dp: f64, area: f64, s: f64) -> f64 {
    (1.0 - s) * ORIFICE_K * area * dp
        / f64::sqrt(f64::sqrt(dp * dp + ORIFICE_DELTA * ORIFICE_DELTA))
}

/// Débit valvulaire (diode lisse) : `σ = ½(1 + tanh(Δp/0,3))`, débit antérograde `σ·Δp/r`
/// et fuite rétrograde par la loi d'orifice ([`orifice_leak`], aire `area` en cm²).
pub fn valve_flow(dp: f64, r_forward: f64, area: f64) -> f64 {
    let s = diode(dp);
    s * dp / r_forward + orifice_leak_s(dp, area, s)
}

/// Constante de temps de fermeture de la valve aortique quand le débit inertiel s'annule (s).
const AO_CLOSE_TAU: f64 = 0.002;
/// Débit d'échelle de la fermeture (mL/s).
const AO_CLOSE_Q: f64 = 0.5;

/// Éjection semi-lunaire (aortique ou pulmonaire) avec inertie : `L·dQ/dt = Δp − r·Q` tant que
/// la valve est ouverte (débit antérograde ou gradient positif), puis fermeture rapide (`τ` =
/// 2 ms) ; ouverture et fermeture lissées comme la diode valvulaire. `L = 0` : débit algébrique
/// `σ·Δp/r` (modèle sans inertie). Renvoie (débit antérograde, dérivée de l'état).
pub fn aortic_forward(dp: f64, qa: f64, r_forward: f64, l_ao: f64) -> (f64, f64) {
    aortic_forward_s(dp, qa, r_forward, l_ao, diode(dp))
}

/// [`aortic_forward`] pour une ouverture `s2 = diode(dp)` déjà calculée.
#[inline]
fn aortic_forward_s(dp: f64, qa: f64, r_forward: f64, l_ao: f64, s2: f64) -> (f64, f64) {
    if l_ao <= 0.0 {
        return (s2 * dp / r_forward, -qa / AO_CLOSE_TAU);
    }
    let s1 = 0.5 * (1.0 + math::tanh(qa / AO_CLOSE_Q));
    let w = 1.0 - (1.0 - s1) * (1.0 - s2);
    let d = w * (dp - r_forward * qa) / l_ao - (1.0 - w) * qa / AO_CLOSE_TAU;
    (qa, d)
}

/// Pressions (mmHg) des 6 compartiments.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Pressures {
    /// VG.
    pub lv: f64,
    /// VD.
    pub rv: f64,
    /// Aorte.
    pub ao: f64,
    /// Veines systémiques.
    pub sv: f64,
    /// Artère pulmonaire.
    pub pa: f64,
    /// Veines pulmonaires / OG.
    pub pv: f64,
}

/// Débits (mL/s).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Flows {
    /// Mitral (OG → VG ; négatif = régurgitation).
    pub mi: f64,
    /// Aortique (VG → aorte).
    pub ao: f64,
    /// Tricuspide.
    pub tr: f64,
    /// Pulmonaire (valve).
    pub pu: f64,
    /// Circulation systémique.
    pub sys: f64,
    /// Circulation pulmonaire.
    pub pul: f64,
    /// Dérivée du débit antérograde aortique (mL/s²), état inertiel.
    pub dqa: f64,
    /// Dérivée du débit antérograde pulmonaire (mL/s²), état inertiel.
    pub dqp: f64,
    /// Dérivée du débit antérograde mitral (mL/s²), état inertiel.
    pub dqm: f64,
    /// Dérivée du débit antérograde tricuspide (mL/s²), état inertiel.
    pub dqt: f64,
}

/// Rythme : période et durées de systole et de relaxation.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Timing {
    /// Période `T = 60/FC` (s).
    pub period: f64,
    /// Durée de systole `ts = 0,37·√T` (s).
    pub ts: f64,
    /// Durée de relaxation `tr = 0,4·ts` (s).
    pub tr: f64,
    /// Délai oreillette → ventricule (s) ; `None` : paramètre `pr`.
    pub pr: Option<f64>,
    /// Forme de la montée de l'activation ventriculaire (`act_gamma`).
    pub gamma: f64,
}

impl Timing {
    /// Rythme pour une FC (/min), coefficient de systole historique 0,37.
    pub fn from_hr(hr: f64) -> Self {
        Self::from_hr_coef(hr, 0.37)
    }

    /// Rythme pour une FC (/min) et une systole `ts = ts_coef·√T`.
    pub fn from_hr_coef(hr: f64, ts_coef: f64) -> Self {
        let period = 60.0 / hr;
        let ts = ts_coef * period.sqrt();
        Self {
            period,
            ts,
            tr: 0.4 * ts,
            pr: None,
            gamma: 1.0,
        }
    }

    /// Rythme du patient : systole `ts_coef·√T`, relaxation `tr_frac·ts`, montée `act_gamma`.
    pub fn for_params(p: &Params) -> Self {
        let mut tm = Self::from_hr_coef(p.hr, p.ts_coef);
        tm.tr = p.tr_frac * tm.ts;
        tm.gamma = p.act_gamma;
        tm
    }
}

/// Début mécanique d'un battement ventriculaire par rapport à son pic R (s) : début du QRS tracé
/// par l'ECG (mêmes bornes que [`crate::signals::ecg_windows`]) + délai électromécanique `emd_v`.
pub fn mech_offset(p: &Params, wide: bool) -> f64 {
    use crate::signals::{Q_POS, Q_SIGMA, WAVE_HALF_SIGMAS, WIDE_QRS, WIDE_R_SIGMA};
    let lead = if wide {
        WAVE_HALF_SIGMAS * WIDE_R_SIGMA * p.qrs * WIDE_QRS
    } else {
        (Q_POS + WAVE_HALF_SIGMAS * Q_SIGMA) * p.qrs
    };
    p.emd_v - lead
}

/// Activation atriale (rythme régulier). L'origine des temps est le début mécanique
/// ventriculaire, `emd_v − QRS/2` après le pic R ; l'onde P débute `pr` avant le pic R et la
/// contraction atriale `emd_a` après le début de l'onde P.
pub fn atrial_activation(t: f64, p: &Params, tm: &Timing) -> f64 {
    let lead = tm.pr.unwrap_or(p.pr) + mech_offset(p, false) - p.emd_a;
    activation(t + lead, tm.period, p.ta_atr, p.tra_atr)
}

/// Échelle allométrique des orifices régurgitants : aires `a_*` normalisées au chien de
/// référence de 20 kg, à l'échelle des débits `(bw/20)^0,75` (comme `1/r_valve_ao`) : à pressions
/// égales, même fraction régurgitée et mêmes vitesses de jet à tout poids (la vitesse aortique
/// ne dépend pas du poids, Brown 1991).
pub fn leak_scale(p: &Params) -> f64 {
    math::pow(p.bw / 20.0, 0.75)
}

/// Pressions et débits pour les volumes `v` à l'instant `t`.
///
/// Oreillettes contractiles : élastance active proportionnelle à la pression passive des
/// compartiments `pv` (OG + veines pulmonaires) et `sv` (OD + veines systémiques),
/// `P = (1 + k·e_a(t))·P_passive` ; `k = 0` : oreillettes passives (modèle d'origine).
pub fn flows(v: &[f64; 10], t: f64, p: &Params, tm: &Timing) -> (Pressures, Flows, f64) {
    flows_gs(v, t, p, tm, leak_scale(p))
}

/// [`flows`] avec l'échelle des orifices `gs = leak_scale(p)` déjà calculée : elle ne dépend que
/// des paramètres, l'intégrateur la calcule une fois par simulation et non à chaque évaluation
/// du second membre.
fn flows_gs(v: &[f64; 10], t: f64, p: &Params, tm: &Timing, gs: f64) -> (Pressures, Flows, f64) {
    let [lv, rv, ao, sv, pa, pv, qa, qp, qm, qt] = *v;
    let act = |x: f64| activation_g(x, tm.period, tm.ts, tm.tr, tm.gamma);
    let [(dl, wl), (dr, wr)] = spread_windows(p, p.qrs);
    let e = spread_activation(act, t, dl, wl);
    // même fenêtre de dépolarisation (pas de retard du VD) : même activation, calculée une fois
    let e_rv = if dr == dl && wr == wl {
        e
    } else {
        spread_activation(act, t, dr, wr)
    };
    let ea = atrial_activation(t, p, tm);
    let pr = Pressures {
        lv: ventricular_pressure(lv, e, p.ees_lv, p.v0_lv, p.a_lv, p.b_lv),
        rv: ventricular_pressure(rv, e_rv, p.ees_rv, p.v0_rv, p.a_rv, p.b_rv),
        ao: (ao - p.v0_ao) / p.c_ao + p.z_ao * qa,
        sv: (1.0 + p.k_ra * ea) * (sv - p.v0_sv) / (p.c_sv * p.ven_cap),
        pa: (pa - p.v0_pa) / p.c_pa + p.z_pa * qp,
        pv: (1.0 + p.k_la * ea) * (pv - p.v0_pv) / p.c_pv,
    };
    let q = valve_flows(&pr, qa, qp, qm, qt, p, gs);
    (pr, q, e)
}

/// Débits valvulaires et vasculaires pour des pressions données et les débits inertiels `qa`
/// (aorte) et `qp` (tronc pulmonaire). `pr.ao` et `pr.pa` sont des pressions proximales
/// (compliance + `z·q`) ; les débits périphériques partent des compliances, à travers `r − z`
/// (résistances totales conservées).
fn valve_flows(pr: &Pressures, qa: f64, qp: f64, qm: f64, qt: f64, p: &Params, gs: f64) -> Flows {
    let p_c = pr.ao - p.z_ao * qa;
    let p_cp = pr.pa - p.z_pa * qp;
    let rf_av = p.r_valve_av;
    let dp_ao = pr.lv - pr.ao;
    let dp_pu = pr.rv - pr.pa;
    let (dp_mi, dp_tr) = (pr.pv - pr.lv, pr.sv - pr.rv);
    // ouverture de chaque valve : sert au débit antérograde et à la fuite
    let (s_ao, s_pu, s_mi, s_tr) = (diode(dp_ao), diode(dp_pu), diode(dp_mi), diode(dp_tr));
    let (qf, dqa) = aortic_forward_s(dp_ao, qa, p.r_valve_ao, p.l_ao, s_ao);
    let (qpf, dqp) = aortic_forward_s(dp_pu, qp, p.r_valve_pu, p.l_pa, s_pu);
    // Remplissage inertiel (colonne de sang traversant l'anneau) : même loi que l'éjection ;
    // `l_mi = 0` ou `l_tr = 0` restitue le débit algébrique de la diode.
    let (qmf, dqm) = aortic_forward_s(dp_mi, qm, rf_av, p.l_mi, s_mi);
    let (qtf, dqt) = aortic_forward_s(dp_tr, qt, rf_av, p.l_tr, s_tr);
    Flows {
        mi: qmf + orifice_leak_s(dp_mi, p.a_mr * gs, s_mi),
        ao: qf + orifice_leak_s(dp_ao, p.a_ar * gs, s_ao),
        tr: qtf + orifice_leak_s(dp_tr, p.a_tr * gs, s_tr),
        pu: qpf + orifice_leak_s(dp_pu, p.a_pr * gs, s_pu),
        sys: (p_c - pr.sv) / (p.r_sys - p.z_ao),
        pul: (p_cp - pr.pv) / (p.r_pul - p.z_pa),
        dqa,
        dqp,
        dqm,
        dqt,
    }
}

/// Volumes initiaux (mL) : ventricules sur leur relation télédiastolique (8 et 4 mmHg),
/// vaisseaux à des pressions de départ usuelles ; la volémie (`bvf`, sur 85 mL/kg) et
/// `vol_shift` agissent sur le réservoir veineux systémique.
pub fn initial_volumes(p: &Params) -> [f64; 10] {
    let vtot = 85.0 * p.bw;
    [
        p.v0_lv + math::ln(1.0 + 8.0 / p.a_lv) / p.b_lv,
        p.v0_rv + math::ln(1.0 + 4.0 / p.a_rv) / p.b_rv,
        p.v0_ao + p.c_ao * 100.0,
        // compliance de base (sans ven_cap) : une veinodilatation redistribue le volume sans en ajouter
        p.v0_sv + p.c_sv * 4.0 + (p.bvf - 1.0) * vtot + p.vol_shift,
        p.v0_pa + p.c_pa * 14.0,
        p.v0_pv + p.c_pv * 6.0,
        0.0,
        0.0,
        0.0,
        0.0,
    ]
}

/// Indicateurs hémodynamiques du dernier battement.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct HemoSummary {
    /// PAM (mmHg).
    pub map: f64,
    /// PAS (mmHg).
    pub sap: f64,
    /// PAD (mmHg).
    pub dap: f64,
    /// Débit cardiaque (L/min).
    pub co: f64,
    /// Volume télédiastolique du VG (mL).
    pub edv: f64,
    /// Volume télésystolique du VG (mL).
    pub esv: f64,
    /// Fraction d'éjection.
    pub ef: f64,
    /// Volume d'éjection total (mL).
    pub sv: f64,
    /// Fraction de régurgitation (mitrale + aortique).
    pub reg_fraction: f64,
    /// POG moyenne (mmHg).
    pub la_mean: f64,
    /// POG maximale (mmHg).
    pub la_max: f64,
    /// PAP moyenne (mmHg).
    pub pap_mean: f64,
    /// PVC (mmHg).
    pub cvp: f64,
    /// Pression télédiastolique du VG (mmHg).
    pub lv_edp: f64,
    /// Régime périodique atteint (volume d'éjection stable à 3 % entre les 2 derniers battements).
    pub converged: bool,
    /// Dérive relative de la PAM entre les deux derniers battements (périodicité du régime).
    pub map_drift: f64,
    /// Pic du débit mitral protodiastolique (onde E, hors activation atriale ; mL/s).
    pub mitral_e: f64,
    /// Pic du débit mitral pendant l'activation atriale (onde A ; mL/s).
    pub mitral_a: f64,
}

/// Séries du dernier battement (échantillonnage `dt`), temps relatif au début du battement.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Waveforms {
    /// Temps (s).
    pub t: Vec<f64>,
    /// Pressions VG, VD, aorte, veines systémiques, AP, OG (mmHg).
    pub p_lv: Vec<f64>,
    /// Pression VD.
    pub p_rv: Vec<f64>,
    /// Pression aortique.
    pub p_ao: Vec<f64>,
    /// Pression veineuse systémique.
    pub p_sv: Vec<f64>,
    /// Pression artérielle pulmonaire.
    pub p_pa: Vec<f64>,
    /// Pression OG.
    pub p_pv: Vec<f64>,
    /// Débit mitral (mL/s).
    pub q_mi: Vec<f64>,
    /// Débit aortique.
    pub q_ao: Vec<f64>,
    /// Débit tricuspide.
    pub q_tr: Vec<f64>,
    /// Débit pulmonaire valvulaire.
    pub q_pu: Vec<f64>,
    /// Débit systémique.
    pub q_sys: Vec<f64>,
    /// Débit pulmonaire.
    pub q_pul: Vec<f64>,
    /// Volume VG (mL).
    pub v_lv: Vec<f64>,
    /// Volume VD (mL).
    pub v_rv: Vec<f64>,
    /// Volume veines systémiques + OD (mL).
    pub v_sv: Vec<f64>,
    /// Volume veines pulmonaires + OG (mL).
    pub v_pv: Vec<f64>,
    /// Activation ventriculaire active (élastance active normalisée × amplitude du battement ;
    /// simulation battement par battement seulement).
    pub act_v: Vec<f64>,
    /// Activation atriale (0–1 ; simulation battement par battement seulement).
    pub act_a: Vec<f64>,
}

/// Résultat d'une simulation hémodynamique.
#[derive(Debug, Clone, PartialEq)]
pub struct HemoResult {
    /// Rythme utilisé.
    pub timing: Timing,
    /// Indicateurs.
    pub summary: HemoSummary,
    /// Séries du dernier battement.
    pub waveforms: Waveforms,
}

/// Nombre de battements simulés (régime périodique).
/// 22 depuis le 20/11/2026 (11 avant) : à 11 battements, le dernier cycle n'était pas périodique
/// (dérive de PAM 2,7e-3 chez le chien sain, 1,1e-1 en hypovolémie de 30 %) et un seuil de
/// dérive appliqué à 11 battements rendait le résultat discontinu (bascule à la décimale près entre
/// Rust et Python). À 22 battements : 1,2e-5 (sain), 3,2e-3 (hypovolémie de 30 %).
pub const N_BEATS: usize = 22;
/// Pas d'échantillonnage des indicateurs (s).
pub const DT: f64 = 0.002;

/// Simule `n_beats` battements et calcule les indicateurs sur le dernier.
pub fn simulate_hemo(p: &Params, n_beats: usize) -> Result<HemoResult, Error> {
    simulate_hemo_pr(p, n_beats, None)
}

/// Dérive relative maximale de la PAM entre les deux derniers battements pour accepter le régime
/// comme périodique. Au-delà, la simulation est refaite avec deux fois plus de battements (filet
/// pour les cas extrêmes ; à [`N_BEATS`] = 22, aucun cas du golden n'en a besoin). Avant le
/// 20/11/2026, en hypovolémie de 30 % : PAM 70 au lieu de 50 mmHg (docs/VALIDATION_HORS_CALIBRAGE.tex).
pub const MAP_DRIFT_TOL: f64 = 5e-3;
/// Nombre maximal de battements après extension.
pub const MAX_BEATS: usize = 176;

/// Comme [`simulate_hemo`], avec le délai oreillette → ventricule de la conduction. Si le dernier
/// battement n'est pas périodique (dérive de PAM > [`MAP_DRIFT_TOL`]), le nombre de battements est
/// doublé (jusqu'à [`MAX_BEATS`]).
pub fn simulate_hemo_pr(p: &Params, n_beats: usize, pr: Option<f64>) -> Result<HemoResult, Error> {
    let mut nb = n_beats;
    loop {
        let h = simulate_hemo_once(p, nb, pr)?;
        if h.summary.map_drift <= MAP_DRIFT_TOL || 2 * nb > MAX_BEATS {
            return Ok(h);
        }
        nb *= 2;
    }
}

fn simulate_hemo_once(p: &Params, n_beats: usize, pr: Option<f64>) -> Result<HemoResult, Error> {
    if !(p.hr.is_finite() && p.hr > 0.0) {
        return Err(Error::InvalidInput(format!("FC {} /min", p.hr)));
    }
    let mut tm = Timing::for_params(p);
    tm.pr = pr;
    let t_end = n_beats as f64 * tm.period;
    // Échantillons comme np.arange(t_end − 2T, t_end, dt) (y compris le calcul de numpy :
    // longueur ceil((stop − start)/dt), valeurs start + i·((start + dt) − start)).
    let start = t_end - 2.0 * tm.period;
    let n = ((t_end - start) / DT).ceil() as usize;
    let delta = (start + DT) - start;
    let t_eval: Vec<f64> = (0..n).map(|i| start + i as f64 * delta).collect();
    let mut samples: Vec<[f64; 10]> = Vec::with_capacity(n);
    let opts = Options {
        rtol: 1e-6,
        atol: 1e-6,
        max_step: 0.004,
        ..Options::default()
    };
    let gs = leak_scale(p);
    let flows = |v: &[f64; 10], t: f64, p: &Params, tm: &Timing| flows_gs(v, t, p, tm, gs);
    let rhs = |t: f64, v: &[f64; 10]| {
        let (_, q, _) = flows(v, t, p, &tm);
        [
            q.mi - q.ao,
            q.tr - q.pu,
            q.ao - q.sys,
            q.sys - q.tr,
            q.pu - q.pul,
            q.pul - q.mi,
            q.dqa,
            q.dqp,
            q.dqm,
            q.dqt,
        ]
    };
    let mut next = 0;
    solve(rhs, 0.0, initial_volumes(p), t_end, &opts, |step| {
        // Échantillons de ]t_old, t] (comme scipy : searchsorted côté droit).
        while next < n && t_eval[next] <= step.t {
            samples.push(step.interpolate(t_eval[next]));
            next += 1;
        }
    })
    .map_err(Error::Ode)?;
    if samples.len() != n {
        return Err(Error::InvalidInput(format!(
            "échantillonnage incomplet ({}/{n})",
            samples.len()
        )));
    }
    let nb = (tm.period / DT).round_ties_even() as usize;
    if nb == 0 || 2 * nb > n {
        return Err(Error::InvalidInput(format!(
            "FC {} hors du domaine simulable",
            p.hr
        )));
    }
    let last = n - nb..n;
    let prev = n - 2 * nb..n - nb;
    let mut w = Waveforms::default();
    let t0 = t_eval[last.start];
    for i in last.clone() {
        let (pr, q, _) = flows(&samples[i], t_eval[i], p, &tm);
        w.t.push(t_eval[i] - t0);
        w.p_lv.push(pr.lv);
        w.p_rv.push(pr.rv);
        w.p_ao.push(pr.ao);
        w.p_sv.push(pr.sv);
        w.p_pa.push(pr.pa);
        w.p_pv.push(pr.pv);
        w.q_mi.push(q.mi);
        w.q_ao.push(q.ao);
        w.q_tr.push(q.tr);
        w.q_pu.push(q.pu);
        w.q_sys.push(q.sys);
        w.q_pul.push(q.pul);
        w.v_lv.push(samples[i][0]);
        w.v_rv.push(samples[i][1]);
        w.v_sv.push(samples[i][3]);
        w.v_pv.push(samples[i][5]);
    }
    // PTDVG au début mécanique exact du dernier cycle (t_end − T), interpolée entre les deux
    // échantillons qui l'encadrent : le premier échantillon de la fenêtre peut en être décalé
    // d'un pas (2 ms), en pleine montée de pression si la systole atriale chevauche.
    let tb = t_end - tm.period;
    let k = t_eval
        .partition_point(|&x| x <= tb)
        .saturating_sub(1)
        .min(n - 2);
    let p_at = |i: usize| flows(&samples[i], t_eval[i], p, &tm).0.lv;
    let lv_edp = {
        let (a, b) = (p_at(k), p_at(k + 1));
        a + (b - a) * (tb - t_eval[k]) / (t_eval[k + 1] - t_eval[k])
    };
    let mean = |v: &[f64]| v.iter().sum::<f64>() / v.len() as f64;
    let max = |v: &[f64]| v.iter().copied().fold(f64::NEG_INFINITY, f64::max);
    let min = |v: &[f64]| v.iter().copied().fold(f64::INFINITY, f64::min);
    let edv = max(&w.v_lv);
    let esv = min(&w.v_lv);
    let sv_tot = edv - esv;
    let v_prev: Vec<f64> = samples[prev.clone()].iter().map(|s| s[0]).collect();
    let sv_prev = max(&v_prev) - min(&v_prev);
    let v_reg = (-w.q_mi.iter().map(|x| x.min(0.0)).sum::<f64>()
        - w.q_ao.iter().map(|x| x.min(0.0)).sum::<f64>())
        * DT;
    let summary = HemoSummary {
        map: mean(&w.p_ao),
        sap: max(&w.p_ao),
        dap: min(&w.p_ao),
        co: mean(&w.q_sys) * 60.0 / 1000.0,
        edv,
        esv,
        ef: sv_tot / edv,
        sv: sv_tot,
        reg_fraction: if sv_tot > 0.0 { v_reg / sv_tot } else { 0.0 },
        la_mean: mean(&w.p_pv),
        la_max: max(&w.p_pv),
        pap_mean: mean(&w.p_pa),
        cvp: mean(&w.p_sv),
        lv_edp,
        converged: (sv_tot - sv_prev).abs() / sv_tot.max(1e-6) < 0.03,
        map_drift: {
            let p_prev: Vec<f64> = samples[prev.clone()]
                .iter()
                .zip(&t_eval[prev.clone()])
                .map(|(v, &t)| flows(v, t, p, &tm).0.ao)
                .collect();
            let m_last = mean(&w.p_ao);
            (m_last - mean(&p_prev)).abs() / m_last.max(1e-6)
        },
        mitral_e: 0.0,
        mitral_a: 0.0,
    };
    // flux mitral : pic E (hors activation atriale) et pic A (pendant), comme la référence
    let (mut pe, mut pa) = (None::<f64>, None::<f64>);
    for (k, &q) in w.q_mi.iter().enumerate() {
        let ea = atrial_activation(t_eval[last.start + k], p, &tm);
        let qf = q.max(0.0);
        let slot = if ea <= 0.0 { &mut pe } else { &mut pa };
        *slot = Some(slot.map_or(qf, |m| m.max(qf)));
    }
    let mut summary = summary;
    summary.mitral_e = pe.unwrap_or(0.0);
    summary.mitral_a = pa.unwrap_or(0.0);
    Ok(HemoResult {
        timing: tm,
        summary,
        waveforms: w,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cursor_returns_the_partition_point() {
        // générateur congruentiel : pas de dépendance à l'aléa du moteur
        let mut state = 0x9E37_79B9_7F4A_7C15_u64;
        let mut next = || {
            state = state
                .wrapping_mul(6364136223846793005)
                .wrapping_add(1442695040888963407);
            (state >> 11) as f64 / (1u64 << 53) as f64
        };
        for case in 0..60 {
            let n = case % 7 * 9;
            let mut xs: Vec<f64> = (0..n).map(|_| (20.0 * next()).floor() * 0.5).collect();
            // triées (avec ex æquo) deux fois sur trois, sinon dans le désordre
            if case % 3 != 0 {
                xs.sort_by(|a, b| a.partial_cmp(b).expect("fini"));
            }
            let cur = Cursor::new(&xs, |&x| x);
            // temps croissants à petits pas avec retours en arrière, comme l'intégrateur
            let mut t = -1.0;
            for _ in 0..400 {
                t += 0.3 * next() - 0.05;
                for probe in [t, t - 2.0, f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
                    assert_eq!(
                        cur.find(&xs, |&x| x, probe),
                        xs.partition_point(|&x| x <= probe),
                        "cas {case}, t = {probe}"
                    );
                }
            }
        }
    }

    #[test]
    fn activation_profile() {
        let tm = Timing::from_hr(60.0);
        assert_eq!(activation(0.0, tm.period, tm.ts, tm.tr), 0.0);
        assert!((activation(tm.ts, tm.period, tm.ts, tm.tr) - 1.0).abs() < 1e-15);
        assert_eq!(activation(0.9, tm.period, tm.ts, tm.tr), 0.0);
        // périodique
        let a = activation(0.1, tm.period, tm.ts, tm.tr);
        assert!((activation(3.1, tm.period, tm.ts, tm.tr) - a).abs() < 1e-12);
    }

    #[test]
    fn valve_is_a_smooth_diode() {
        assert!((valve_flow(10.0, 0.03, 0.0) - 10.0 / 0.03).abs() < 1e-6);
        assert!(valve_flow(-10.0, 0.03, 0.0).abs() < 1e-20);
        // loi d'orifice : −50·A·√|Δp| dès que |Δp| ≫ 0,5 mmHg (Bernoulli, Δp = 4v²)
        let q = valve_flow(-100.0, 0.03, 0.5);
        assert!((q + 50.0 * 0.5 * 10.0).abs() < 0.01 * 250.0, "{q}");
        // la vitesse du jet q/A suit Bernoulli : 4 m/s ⇔ 64 mmHg
        let v = -valve_flow(-64.0, 0.03, 0.2) / 0.2;
        assert!((v - 400.0).abs() < 1.0, "{v}");
    }

    /// Éjection inertielle : `l_ao = 0` restitue le débit algébrique ; avec inertie, le débit
    /// s'accélère selon (Δp − r·Q)/L et la valve se ferme quand le débit et le gradient s'annulent.
    #[test]
    fn aortic_ejection_is_inertial() {
        let (q, d) = aortic_forward(10.0, 0.0, 0.03, 0.0);
        assert!((q - 10.0 / 0.03).abs() < 1e-6 && d == 0.0);
        let (q, d) = aortic_forward(10.0, 100.0, 0.03, 0.0014);
        assert!(q == 100.0 && (d - (10.0 - 3.0) / 0.0014).abs() < 1.0);
        let (_, d) = aortic_forward(-20.0, -5.0, 0.03, 0.0014);
        assert!(d > 0.0, "valve fermée : le reflux s'annule");
    }

    /// Fenêtre de dépolarisation : sans étendue, simple retard ; avec étendue, moyenne des
    /// activations locales (montée plus lente, même plateau, début retardé de `d`).
    #[test]
    fn spread_activation_is_a_window_average() {
        let tm = Timing::from_hr(60.0);
        let f = |x: f64| activation_g(x, tm.period, tm.ts, tm.tr, 0.55);
        for t in [0.01, 0.05, 0.2, 0.5] {
            assert_eq!(spread_activation(f, t, 0.016, 0.0), f(t - 0.016));
        }
        // fenêtre étroite : proche de l'activation au milieu de la fenêtre
        let (t, w) = (0.1, 1e-4);
        assert!((spread_activation(f, t, 0.0, w) - f(t - w / 2.0)).abs() < 1e-6);
        // rien avant le début de la fenêtre (le reste euclidien évite les valeurs négatives)
        assert_eq!(spread_activation(f, 0.01, 0.016, 0.0), 0.0);
        assert_eq!(spread_activation(f, 0.01, 0.016, 0.04), 0.0);
        // une fenêtre étendue ralentit la montée sans dépasser 1
        let (a0, a1) = (f(0.03), spread_activation(f, 0.03, 0.0, 0.045));
        assert!(a1 < a0 && a1 > 0.0, "{a1} / {a0}");
        assert!((0..400).all(|k| (0.0..=1.0).contains(&spread_activation(
            f,
            k as f64 * 0.0025,
            0.0,
            0.045
        ))));
    }
}

// ------------------------------------------------------------------ battement par battement
// Miroir de `physio.simulate_hemo_beats` : la séquence de battements vient de la couche de
// conduction (`rhythm`), chaque battement a son activation propre.

/// Battement ventriculaire : début, durée de systole, durée de relaxation (s), amplitude.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Beat {
    /// Début mécanique (s) : pic R + [`mech_offset`].
    pub t: f64,
    /// Systole `ts_coef·√T·(RR/T)^ts_restitution` (T = période moyenne, RR = intervalle qui précède).
    pub ts: f64,
    /// Relaxation `tr_frac·ts`.
    pub tr: f64,
    /// Amplitude d'élastance active (relation force-intervalle × dyssynchronie ; 1 en régime établi).
    pub c: f64,
    /// Durée du QRS du battement (s) : étendue de la dépolarisation ventriculaire.
    pub qrs: f64,
}

/// Activation d'un battement isolé, `tau` secondes après son début.
pub fn activation_single(tau: f64, ts: f64, tr: f64) -> f64 {
    activation_single_g(tau, ts, tr, 1.0)
}

/// Activation d'un battement isolé, montée de forme `γ` (voir [`activation_g`]).
pub fn activation_single_g(tau: f64, ts: f64, tr: f64, gamma: f64) -> f64 {
    if (0.0..ts).contains(&tau) {
        0.5 * (1.0 - math::cos(std::f64::consts::PI * math::pow(tau / ts, gamma)))
    } else if tau >= ts && tau < ts + tr {
        0.5 * (1.0 + math::cos(std::f64::consts::PI * (tau - ts) / tr))
    } else {
        0.0
    }
}

/// Battements ventriculaires et activations atriales organisées d'une séquence de conduction
/// (miroir de `physio.beat_schedule`).
///
/// Amplitude `c` : modèle de recirculation du Ca²⁺ à deux compartiments du réticulum. Depuis la
/// fin de la systole précédente, le compartiment de captation (contenu `u`) se vide vers celui de
/// libération avec la constante `ca_tau` ; le battement libère `u·(1 − exp(−d/ca_tau))` ; une
/// fraction `ca_recirc` du Ca²⁺ libéré est recaptée, l'entrée transsarcolemmale apporte
/// `1 − ca_recirc`. Régime établi : libération 1 à toute fréquence. Battement prématuré : moins
/// de Ca²⁺ (restitution) ; battement suivant : Ca²⁺ resté en attente (potentialisation).
/// QRS large (activation hors Purkinje) : amplitude × `ees_wide`.
pub fn beat_schedule(
    cond: &crate::rhythm::Conduction,
    period0: f64,
    p: &Params,
) -> (Vec<Beat>, Vec<f64>) {
    let ts0 = p.ts_coef * period0.sqrt();
    let (tau, rho) = (p.ca_tau, p.ca_recirc);
    let mut u = 1.0 / (1.0 - math::exp(-(period0 - ts0) / tau));
    let mut ts_prev = ts0;
    let mut beats = Vec::with_capacity(cond.ventricular.len());
    for (i, vb) in cond.ventricular.iter().enumerate() {
        let t = vb.t;
        let rr = if i > 0 {
            t - cond.ventricular[i - 1].t
        } else {
            period0
        };
        // systole adaptée à la fréquence moyenne, restitution modeste au RR précédent
        let ts = p.ts_coef * period0.sqrt() * math::pow(rr / period0, p.ts_restitution);
        let x = math::exp(-f64::max(0.0, rr - ts_prev) / tau);
        let rel = u * (1.0 - x);
        u = u * x + rho * rel + (1.0 - rho);
        let c = rel * if vb.wide { p.ees_wide } else { 1.0 };
        beats.push(Beat {
            t: t + mech_offset(p, vb.wide),
            ts,
            tr: p.tr_frac * ts,
            c,
            qrs: if vb.wide {
                p.qrs * crate::signals::WIDE_QRS
            } else {
                p.qrs
            },
        });
        ts_prev = ts;
    }
    let atr = cond
        .atrial
        .iter()
        .filter(|a| a.organized)
        .map(|a| a.t + p.emd_a)
        .collect();
    (beats, atr)
}

/// Recherche dichotomique `xs.partition_point(|x| key(x) <= t)` qui repart du résultat
/// précédent : l'intégrateur avance par petits pas, le rang cherché est presque toujours le
/// même qu'à l'appel d'avant, ou le suivant.
///
/// Le rang rendu est celui de `partition_point` : sur des clés croissantes il est unique, et le
/// candidat n'est retenu que s'il vérifie sa définition (`clé[n − 1] ≤ t < clé[n]`). Si les clés
/// ne sont pas croissantes (`sorted` faux), la recherche d'origine est faite à chaque appel.
#[derive(Debug)]
struct Cursor {
    sorted: bool,
    last: std::cell::Cell<usize>,
}

impl Cursor {
    fn new<T>(xs: &[T], key: impl Fn(&T) -> f64) -> Self {
        Self {
            sorted: xs.windows(2).all(|w| key(&w[0]) <= key(&w[1])),
            last: std::cell::Cell::new(0),
        }
    }

    fn find<T>(&self, xs: &[T], key: impl Fn(&T) -> f64, t: f64) -> usize {
        // le prédicat de la recherche dichotomique, tel quel (faux si `t` n'est pas un nombre)
        let before = |x: &T| key(x) <= t;
        if self.sorted {
            let n = self.last.get();
            for c in [n, n + 1] {
                if c <= xs.len()
                    && (c == 0 || before(&xs[c - 1]))
                    && (c == xs.len() || !before(&xs[c]))
                {
                    self.last.set(c);
                    return c;
                }
            }
        }
        let n = xs.partition_point(before);
        self.last.set(n);
        n
    }
}

/// Curseurs des trois recherches de [`activations_lr_at`] pour une séquence de battements.
#[derive(Debug)]
struct BeatCursors {
    /// Dernier battement commencé à `t`.
    now: Cursor,
    /// Dernier battement commencé à `t − lag`.
    lagged: Cursor,
    /// Dernière activation atriale commencée à `t`.
    atrial: Cursor,
}

impl BeatCursors {
    fn new(beats: &[Beat], atr: &[f64]) -> Self {
        Self {
            now: Cursor::new(beats, |b| b.t),
            lagged: Cursor::new(beats, |b| b.t),
            atrial: Cursor::new(atr, |&a| a),
        }
    }
}

/// Activation ventriculaire (max des deux derniers battements), activation active (max des
/// activations pondérées par l'amplitude de chaque battement) et atriale à l'instant `t`.
fn activations_at(
    t: f64,
    beats: &[Beat],
    atr: &[f64],
    p: &Params,
    cur: &BeatCursors,
) -> (f64, f64, f64) {
    let (e, e_act, _, _, ea) = activations_lr_at(t, beats, atr, p, cur);
    (e, e_act, ea)
}

/// Comme [`activations_at`], par ventricule : `(e, e_act)` du VG, `(e, e_act)` du VD (fenêtres
/// de dépolarisation de [`spread_windows`]), activation atriale.
fn activations_lr_at(
    t: f64,
    beats: &[Beat],
    atr: &[f64],
    p: &Params,
    cur: &BeatCursors,
) -> (f64, f64, f64, f64, f64) {
    // un battement contribue tant que sa fenêtre de dépolarisation la plus tardive n'est pas finie
    let lag = p.rv_delay.max(0.0) + p.act_spread.max(0.0) * p.qrs * crate::signals::WIDE_QRS;
    let i = cur.now.find(beats, |b| b.t, t) as isize - 1;
    let (mut e, mut e_act, mut er, mut er_act) = (0.0f64, 0.0f64, 0.0f64, 0.0f64);
    let lo = cur.lagged.find(beats, |b| b.t, t - lag) as isize - 2;
    for j in lo.min(i - 1)..=i {
        if j >= 0 && (j as usize) < beats.len() {
            let b = beats[j as usize];
            let f = |x: f64| activation_single_g(x - b.t, b.ts, b.tr, p.act_gamma);
            let [(dl, wl), (dr, wr)] = spread_windows(p, b.qrs);
            let a = spread_activation(f, t, dl, wl);
            // même fenêtre pour les deux ventricules : même activation, calculée une fois
            let ar = if dr == dl && wr == wl {
                a
            } else {
                spread_activation(f, t, dr, wr)
            };
            e = e.max(a);
            e_act = e_act.max(b.c * a);
            er = er.max(ar);
            er_act = er_act.max(b.c * ar);
        }
    }
    let k = cur.atrial.find(atr, |&a| a, t) as isize - 1;
    let mut ea: f64 = 0.0;
    for j in [k - 1, k] {
        if j >= 0 && (j as usize) < atr.len() {
            ea = ea.max(activation_single(t - atr[j as usize], p.ta_atr, p.tra_atr));
        }
    }
    (e, e_act, er, er_act, ea)
}

fn flows_beats(
    v: &[f64; 10],
    t: f64,
    p: &Params,
    beats: &[Beat],
    atr: &[f64],
    gs: f64,
    cur: &BeatCursors,
) -> (Pressures, Flows, f64, f64) {
    let [lv, rv, ao, sv, pa, pv, qa, qp, qm, qt] = *v;
    let (e, e_act, er, er_act, ea) = activations_lr_at(t, beats, atr, p, cur);
    let pr = Pressures {
        lv: ventricular_pressure_beat(lv, e, e_act, p.ees_lv, p.v0_lv, p.a_lv, p.b_lv),
        rv: ventricular_pressure_beat(rv, er, er_act, p.ees_rv, p.v0_rv, p.a_rv, p.b_rv),
        ao: (ao - p.v0_ao) / p.c_ao + p.z_ao * qa,
        sv: (1.0 + p.k_ra * ea) * (sv - p.v0_sv) / (p.c_sv * p.ven_cap),
        pa: (pa - p.v0_pa) / p.c_pa + p.z_pa * qp,
        pv: (1.0 + p.k_la * ea) * (pv - p.v0_pv) / p.c_pv,
    };
    let q = valve_flows(&pr, qa, qp, qm, qt, p, gs);
    (pr, q, e, ea)
}

/// Indicateurs d'un battement.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct BeatMetrics {
    /// Début (s).
    pub t: f64,
    /// Intervalle jusqu'au battement suivant (s).
    pub rr: f64,
    /// Contraction précédente terminée au début du battement.
    pub relaxed: bool,
    /// Durée de systole de ce battement (s).
    pub ts: f64,
    /// Amplitude d'élastance active du battement (1 en régime établi).
    pub c: f64,
    /// VTD, VTS, VES (mL).
    pub edv: f64,
    /// VTS (mL).
    pub esv: f64,
    /// VES (mL).
    pub sv: f64,
    /// PAS du battement (mmHg).
    pub sap: f64,
    /// PAD du battement (mmHg).
    pub dap: f64,
    /// Pression VG au début du battement (mmHg).
    pub lv_edp: f64,
    /// Volume régurgité (mL).
    pub v_reg: f64,
    /// Pic E (mL/s).
    pub mitral_e: f64,
    /// Pic A (mL/s).
    pub mitral_a: f64,
}

/// Résultat battement par battement.
#[derive(Debug, Clone, PartialEq)]
pub struct BeatsResult {
    /// Indicateurs moyens (mêmes champs que la simulation périodique).
    pub summary: HemoSummary,
    /// FC ventriculaire moyenne (/min).
    pub hr_v: f64,
    /// Battements complets de la fenêtre.
    pub beats: Vec<BeatMetrics>,
    /// Séries sur la fenêtre `[warm, t_end)` (temps absolu).
    pub waveforms: Waveforms,
}

/// Simule la circulation sur une séquence de battements quelconque ; indicateurs moyennés sur
/// les battements complets après `warm` secondes (miroir de `physio.simulate_hemo_beats`).
pub fn simulate_hemo_beats(
    p: &Params,
    cond: &crate::rhythm::Conduction,
    t_end: f64,
    warm: f64,
    period0: f64,
) -> Result<BeatsResult, Error> {
    let (beats, atr) = beat_schedule(cond, period0, p);
    let n = ((t_end - warm) / DT).ceil() as usize;
    let delta = (warm + DT) - warm;
    let t_eval: Vec<f64> = (0..n).map(|i| warm + i as f64 * delta).collect();
    let mut samples: Vec<[f64; 10]> = Vec::with_capacity(n);
    let opts = Options {
        rtol: 1e-6,
        atol: 1e-6,
        max_step: 0.004,
        ..Options::default()
    };
    let gs = leak_scale(p);
    let cur = BeatCursors::new(&beats, &atr);
    let rhs = |t: f64, v: &[f64; 10]| {
        let (_, q, _, _) = flows_beats(v, t, p, &beats, &atr, gs, &cur);
        [
            q.mi - q.ao,
            q.tr - q.pu,
            q.ao - q.sys,
            q.sys - q.tr,
            q.pu - q.pul,
            q.pul - q.mi,
            q.dqa,
            q.dqp,
            q.dqm,
            q.dqt,
        ]
    };
    let mut next = 0;
    solve(rhs, 0.0, initial_volumes(p), t_end, &opts, |step| {
        while next < n && t_eval[next] <= step.t {
            samples.push(step.interpolate(t_eval[next]));
            next += 1;
        }
    })
    .map_err(Error::Ode)?;
    if samples.len() != n {
        return Err(Error::InvalidInput(format!(
            "échantillonnage incomplet ({}/{n})",
            samples.len()
        )));
    }
    let mut w = Waveforms::default();
    let mut ea_s = Vec::with_capacity(n);
    for (i, s) in samples.iter().enumerate() {
        let (pr, q, _, ea) = flows_beats(s, t_eval[i], p, &beats, &atr, gs, &cur);
        w.t.push(t_eval[i]);
        w.p_lv.push(pr.lv);
        w.p_rv.push(pr.rv);
        w.p_ao.push(pr.ao);
        w.p_sv.push(pr.sv);
        w.p_pa.push(pr.pa);
        w.p_pv.push(pr.pv);
        w.q_mi.push(q.mi);
        w.q_ao.push(q.ao);
        w.q_tr.push(q.tr);
        w.q_pu.push(q.pu);
        w.q_sys.push(q.sys);
        w.q_pul.push(q.pul);
        w.v_lv.push(s[0]);
        w.v_rv.push(s[1]);
        w.v_sv.push(s[3]);
        w.v_pv.push(s[5]);
        w.act_v
            .push(activations_at(t_eval[i], &beats, &atr, p, &cur).1);
        w.act_a.push(ea);
        ea_s.push(ea);
    }
    let starts: Vec<f64> = beats.iter().map(|b| b.t).filter(|&t| t >= warm).collect();
    let relaxed_at = |a: f64| -> bool {
        match beats.iter().position(|b| b.t == a) {
            Some(i) if i > 0 => a - beats[i - 1].t >= beats[i - 1].ts + beats[i - 1].tr,
            _ => true,
        }
    };
    let mut per = Vec::new();
    for win in starts.windows(2) {
        let (a, b) = (win[0], win[1]);
        let idx: Vec<usize> = (0..n).filter(|&i| w.t[i] >= a && w.t[i] < b).collect();
        if idx.len() < 3 {
            continue;
        }
        let fold = |f: &dyn Fn(usize) -> f64, init: f64, op: fn(f64, f64) -> f64| {
            idx.iter().map(|&i| f(i)).fold(init, op)
        };
        let bt = beats.iter().find(|bt| bt.t == a).copied();
        let ts_a = bt.map_or(p.ts_coef * (b - a).sqrt(), |bt| bt.ts);
        let tr_a = bt.map_or(p.tr_frac * ts_a, |bt| bt.tr);
        // volumes mesurés sur SA contraction : VTS = minimum, VTD = maximum avant ce minimum
        // (le remplissage de la diastole qui suit appartient au battement suivant)
        let mut vs: Vec<f64> = idx
            .iter()
            .filter(|&&i| w.t[i] < a + ts_a + tr_a)
            .map(|&i| w.v_lv[i])
            .collect();
        if vs.len() < 3 {
            vs = idx.iter().map(|&i| w.v_lv[i]).collect();
        }
        let mut j_es = 0;
        for (j, &v) in vs.iter().enumerate() {
            if v < vs[j_es] {
                j_es = j;
            }
        }
        let esv = vs[j_es];
        let edv = vs[..=j_es]
            .iter()
            .copied()
            .fold(f64::NEG_INFINITY, f64::max);
        let v_reg = (-idx.iter().map(|&i| w.q_mi[i].min(0.0)).sum::<f64>()
            - idx.iter().map(|&i| w.q_ao[i].min(0.0)).sum::<f64>())
            * DT;
        let peak = |pred: &dyn Fn(f64) -> bool| -> f64 {
            let v: Vec<f64> = idx
                .iter()
                .filter(|&&i| pred(ea_s[i]))
                .map(|&i| w.q_mi[i].max(0.0))
                .collect();
            if v.is_empty() {
                0.0
            } else {
                v.into_iter().fold(f64::NEG_INFINITY, f64::max)
            }
        };
        per.push(BeatMetrics {
            t: a,
            rr: b - a,
            relaxed: relaxed_at(a),
            ts: ts_a,
            c: bt.map_or(1.0, |bt| bt.c),
            edv,
            esv,
            sv: edv - esv,
            sap: fold(&|i| w.p_ao[i], f64::NEG_INFINITY, f64::max),
            dap: fold(&|i| w.p_ao[i], f64::INFINITY, f64::min),
            // au début mécanique exact du battement (interpolation entre les échantillons)
            lv_edp: if idx[0] > 0 {
                let (i, j) = (idx[0] - 1, idx[0]);
                w.p_lv[i] + (w.p_lv[j] - w.p_lv[i]) * (a - w.t[i]) / (w.t[j] - w.t[i])
            } else {
                w.p_lv[idx[0]]
            },
            v_reg,
            mitral_e: peak(&|e| e <= 0.0),
            mitral_a: peak(&|e| e > 0.0),
        });
    }
    if per.is_empty() {
        return Err(Error::InvalidInput(
            "aucun battement complet dans la fenêtre".into(),
        ));
    }
    let (s0, s1) = (starts[0], *starts.last().expect("battements"));
    let win: Vec<usize> = (0..n).filter(|&i| w.t[i] >= s0 && w.t[i] < s1).collect();
    let wmean = |v: &[f64]| win.iter().map(|&i| v[i]).sum::<f64>() / win.len() as f64;
    let wmax = |v: &[f64]| win.iter().map(|&i| v[i]).fold(f64::NEG_INFINITY, f64::max);
    let bmean = |f: fn(&BeatMetrics) -> f64| per.iter().map(f).sum::<f64>() / per.len() as f64;
    let sv_tot: f64 = per.iter().map(|b| b.sv).sum();
    let rr_mean = bmean(|b| b.rr);
    let relaxed: Vec<f64> = per.iter().filter(|b| b.relaxed).map(|b| b.lv_edp).collect();
    let summary = HemoSummary {
        map: wmean(&w.p_ao),
        sap: bmean(|b| b.sap),
        dap: bmean(|b| b.dap),
        co: wmean(&w.q_sys) * 60.0 / 1000.0,
        edv: bmean(|b| b.edv),
        esv: bmean(|b| b.esv),
        ef: bmean(|b| b.sv) / bmean(|b| b.edv),
        sv: bmean(|b| b.sv),
        reg_fraction: if sv_tot > 0.0 {
            per.iter().map(|b| b.v_reg).sum::<f64>() / sv_tot
        } else {
            0.0
        },
        la_mean: wmean(&w.p_pv),
        la_max: wmax(&w.p_pv),
        pap_mean: wmean(&w.p_pa),
        cvp: wmean(&w.p_sv),
        lv_edp: if relaxed.is_empty() {
            f64::NAN
        } else {
            relaxed.iter().sum::<f64>() / relaxed.len() as f64
        },
        converged: true,
        map_drift: 0.0,
        mitral_e: bmean(|b| b.mitral_e),
        mitral_a: bmean(|b| b.mitral_a),
    };
    Ok(BeatsResult {
        summary,
        hr_v: 60.0 / rr_mean,
        beats: per,
        waveforms: w,
    })
}

impl BeatsResult {
    /// Forme commune avec la simulation périodique : indicateurs moyens et séries du dernier
    /// battement complet (temps relatif à son début), rythme moyen.
    pub fn into_hemo_result(self, p: &Params) -> HemoResult {
        let last = *self.beats.last().expect("au moins un battement");
        let w = &self.waveforms;
        let idx: Vec<usize> = (0..w.t.len())
            .filter(|&i| w.t[i] >= last.t && w.t[i] < last.t + last.rr)
            .collect();
        let pick = |v: &[f64]| idx.iter().map(|&i| v[i]).collect::<Vec<f64>>();
        let one = Waveforms {
            t: idx.iter().map(|&i| w.t[i] - last.t).collect(),
            p_lv: pick(&w.p_lv),
            p_rv: pick(&w.p_rv),
            p_ao: pick(&w.p_ao),
            p_sv: pick(&w.p_sv),
            p_pa: pick(&w.p_pa),
            p_pv: pick(&w.p_pv),
            q_mi: pick(&w.q_mi),
            q_ao: pick(&w.q_ao),
            q_tr: pick(&w.q_tr),
            q_pu: pick(&w.q_pu),
            q_sys: pick(&w.q_sys),
            q_pul: pick(&w.q_pul),
            v_lv: pick(&w.v_lv),
            v_rv: pick(&w.v_rv),
            v_sv: pick(&w.v_sv),
            v_pv: pick(&w.v_pv),
            act_v: pick(&w.act_v),
            act_a: pick(&w.act_a),
        };
        let mut timing = Timing::from_hr_coef(self.hr_v, p.ts_coef);
        timing.pr = Some(p.pr);
        HemoResult {
            timing,
            summary: self.summary,
            waveforms: one,
        }
    }
}
