//! Blocs du modèle et rattachement de chaque paramètre aux blocs où il intervient.
//!
//! Sert à expliquer le modèle (schéma de la démo) : un module maladie ou médicament agit sur
//! des paramètres ; ce tableau indique dans quelles équations (blocs) chacun est utilisé.
//! Établi d'après le code : `hemo.rs`, `engine.rs`, `gas.rs`, `pkpd.rs`, `autonomic.rs`,
//! `signals.rs`. Un paramètre peut intervenir dans plusieurs blocs (ex. K⁺ : Stewart, FC, ECG).

/// Bloc du modèle.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum Block {
    /// Patient (poids, allométrie).
    Patient,
    /// Système nerveux autonome, baroréflexe et conduction cardiaque (nœud sinusal, nœud AV,
    /// His-Purkinje, échappements, foyers ectopiques, FA) : FC, tonus, RSA, rythme.
    Autonomic,
    /// Ventricule gauche (élastance, relation télédiastolique).
    LeftHeart,
    /// Ventricule droit.
    RightHeart,
    /// Valves (diodes avec fuite).
    Valves,
    /// Circulation systémique (aorte, veines, résistance).
    SystemicCirculation,
    /// Circulation pulmonaire et oreillette gauche.
    PulmonaryCirculation,
    /// Volémie (volume sanguin, déficit).
    Volume,
    /// Ventilation et échanges gazeux (PaCO₂, PaO₂, gradient A-a).
    Ventilation,
    /// Transport de l'O₂ par l'hémoglobine (Hill, Bohr).
    OxygenTransport,
    /// Acide-base de Stewart (SID, albumine, phosphate).
    AcidBase,
    /// Métabolisme (VO₂, lactate, glucose).
    Metabolism,
    /// Rein (perfusion, DFG, créatinine, urée).
    Kidney,
    /// Foie (clairance hépatique des médicaments, ALAT).
    Liver,
    /// ECG (intervalles, amplitudes).
    Ecg,
    /// Thermorégulation (bilan thermique noyau/enveloppe, frisson, halètement).
    Thermoregulation,
    /// Pupille (sphincter parasympathique, dilatateur sympathique, réflexe photomoteur).
    Pupil,
    /// Tube digestif et sécrétions (motilité, sphincter œsophagien, salive).
    Digestive,
    /// Système nerveux central (sédation, excitation, profondeur d'anesthésie).
    Neuro,
}

impl Block {
    /// Tous les blocs, dans l'ordre d'affichage.
    pub const ALL: [Block; 19] = [
        Block::Patient,
        Block::Autonomic,
        Block::LeftHeart,
        Block::RightHeart,
        Block::Valves,
        Block::SystemicCirculation,
        Block::PulmonaryCirculation,
        Block::Volume,
        Block::Ventilation,
        Block::OxygenTransport,
        Block::AcidBase,
        Block::Metabolism,
        Block::Kidney,
        Block::Liver,
        Block::Ecg,
        Block::Thermoregulation,
        Block::Pupil,
        Block::Digestive,
        Block::Neuro,
    ];

    /// Identifiant stable (API JSON).
    pub fn id(self) -> &'static str {
        match self {
            Block::Patient => "patient",
            Block::Autonomic => "autonomic",
            Block::LeftHeart => "left_heart",
            Block::RightHeart => "right_heart",
            Block::Valves => "valves",
            Block::SystemicCirculation => "systemic_circulation",
            Block::PulmonaryCirculation => "pulmonary_circulation",
            Block::Volume => "volume",
            Block::Ventilation => "ventilation",
            Block::OxygenTransport => "oxygen_transport",
            Block::AcidBase => "acid_base",
            Block::Metabolism => "metabolism",
            Block::Kidney => "kidney",
            Block::Liver => "liver",
            Block::Ecg => "ecg",
            Block::Thermoregulation => "thermoregulation",
            Block::Pupil => "pupil",
            Block::Digestive => "digestive",
            Block::Neuro => "neuro",
        }
    }

    /// Libellé français.
    pub fn label_fr(self) -> &'static str {
        match self {
            Block::Patient => "Patient (poids, allométrie)",
            Block::Autonomic => "Système autonome, baroréflexe et conduction",
            Block::LeftHeart => "Ventricule gauche",
            Block::RightHeart => "Ventricule droit",
            Block::Valves => "Valves",
            Block::SystemicCirculation => "Circulation systémique",
            Block::PulmonaryCirculation => "Circulation pulmonaire et OG",
            Block::Volume => "Volémie",
            Block::Ventilation => "Ventilation et échanges gazeux",
            Block::OxygenTransport => "Transport de l'O₂ (Hb)",
            Block::AcidBase => "Acide-base (Stewart)",
            Block::Metabolism => "Métabolisme et lactate",
            Block::Kidney => "Rein (DFG, clairance)",
            Block::Liver => "Foie (clairance)",
            Block::Ecg => "ECG",
            Block::Thermoregulation => "Thermorégulation",
            Block::Pupil => "Pupille",
            Block::Digestive => "Digestif et sécrétions",
            Block::Neuro => "Système nerveux central",
        }
    }
}

/// Blocs où intervient le paramètre `name` (vide si inconnu).
pub fn blocks_of(name: &str) -> &'static [Block] {
    use Block::*;
    match name {
        "bw" => &[Patient],
        "hr" | "map_set" | "baro_gain" | "s0" | "v0" | "a_s" | "a_v" | "vagal_add"
        | "vagal_block" | "beta_block" | "rsa_depth" | "vag_noise" | "sym_noise" | "baro_sens"
        | "sympathetic" => &[Autonomic],
        "ees_lv" | "v0_lv" | "a_lv" | "b_lv" => &[LeftHeart],
        "ees_rv" | "v0_rv" | "a_rv" | "b_rv" => &[RightHeart],
        "l_mi" => &[LeftHeart],
        "l_tr" => &[RightHeart],
        "r_valve_ao" | "r_valve_pu" | "r_valve_av" | "a_mr" | "a_ar" | "a_tr" | "a_pr" | "mr_k"
        | "mr_vref" | "mr_amax" => &[Valves],
        "c_ao" | "c_sv" | "ven_cap" | "v0_ao" | "v0_sv" | "r_sys" | "l_ao" | "z_ao" => {
            &[SystemicCirculation]
        }
        "c_pa" | "c_pv" | "v0_pa" | "v0_pv" | "r_pul" | "l_pa" | "z_pa" => &[PulmonaryCirculation],
        "bvf" | "vol_shift" => &[Volume],
        "vco2" | "va0" | "vent_drive" | "aagrad" | "fio2" | "pb" | "rq" => &[Ventilation],
        // œdème : la POG élève le gradient alvéolo-artériel
        "edema_k" => &[Ventilation, PulmonaryCirculation],
        "hb" => &[OxygenTransport, Metabolism],
        "p50" | "hill_n" => &[OxygenTransport],
        "na" | "cl" | "xa" | "alb" | "phos" => &[AcidBase],
        // K⁺ : SID de Stewart, dépression de la FC au-delà de 6 mmol/L, ECG
        "k" => &[AcidBase, Autonomic, Ecg],
        "vo2" => &[Metabolism],
        "lact0" | "glucose" => &[Metabolism],
        // masse néphronique : DFG, créatinine, urée, et clairance rénale des médicaments
        "nephron_mass" | "gfr0" | "creat0" | "urea0" | "creat_vd" | "urea_vd" => &[Kidney],
        "hepatic_fn" | "alt" => &[Liver],
        // PR : intervalle de l'ECG et délai mécanique oreillette → ventricule
        "pr" => &[Ecg, PulmonaryCirculation, SystemicCirculation],
        "qrs" | "qt" | "r_amp" | "t_amp" | "p_amp" => &[Ecg],
        // décompensation (engine::evaluate) : retours de l'aval sur la pompe et les vaisseaux
        "acid_ph0" | "acid_ees" => &[AcidBase, LeftHeart, RightHeart],
        "acid_rsys" => &[AcidBase, SystemicCirculation],
        "hypox_pvo2" | "hypox_ees" => &[Metabolism, LeftHeart, RightHeart],
        "renal_cvp_ref" | "renal_k_cong" | "renal_s_ref" | "renal_k_symp" | "renal_co_auto" => {
            &[Kidney, SystemicCirculation, Autonomic]
        }
        "hb_ref" | "anemia_visc" => &[OxygenTransport, SystemicCirculation],
        "rr_mult" => &[Ventilation],
        "hypox_pao2" | "hypox_pao2_sat" | "hypox_n" | "hypox_symp" | "hypox_inotropy"
        | "hypox_vaso" => &[
            OxygenTransport,
            Autonomic,
            LeftHeart,
            RightHeart,
            SystemicCirculation,
        ],
        "cpp_min" | "cpp_ees" => &[SystemicCirculation, LeftHeart, RightHeart],
        "k_weak" | "k_weak_vent" => &[Ventilation],
        "hr_arrest" => &[Autonomic],
        "co_arrest_frac" | "map_arrest" => &[SystemicCirculation],
        // oreillettes contractiles : OG dans pv, OD dans sv ; activation PR avant le ventricule
        "k_la" => &[PulmonaryCirculation, LeftHeart],
        "k_ra" => &[SystemicCirculation, RightHeart],
        "ta_atr" | "tra_atr" => &[PulmonaryCirculation, SystemicCirculation],
        "ts_restitution" | "ts_coef" | "act_gamma" | "tr_frac" | "emd_v" | "act_spread"
        | "rv_delay" => &[LeftHeart, RightHeart],
        "emd_a" => &[PulmonaryCirculation, SystemicCirculation],
        // relation force-intervalle et dyssynchronie : amplitude d'élastance battement par battement
        "ca_tau" | "ca_recirc" | "ees_wide" => &[LeftHeart, RightHeart],
        // conduction (rhythm) : génération et propagation de l'influx → FC, ECG, oreillettes
        "sa_block" | "af" | "af_cycle" | "af_cv" | "hv" | "pa_ia" | "av_erp" | "av_beta"
        | "av_tau" | "av_conceal" | "av_vagal" | "av_symp" | "hp_conduction" | "junct_rate"
        | "vent_escape_rate" | "esc_sup_gain" | "esc_sup_tau" | "esc_a_s" | "esc_a_v"
        | "vpc_rate" => &[Autonomic, Ecg],
        "av_k_gain"
        | "k_hp_block"
        | "hp_k_slope"
        | "esc_k_gain"
        | "vpc_k_gain"
        | "k_vpc"
        | "k_atrial_standstill" => &[AcidBase, Autonomic, Ecg],
        // température : FC intrinsèque, VO2 (Q10, frisson), P50, CAM
        "temp_c" => &[
            Thermoregulation,
            Autonomic,
            Metabolism,
            OxygenTransport,
            Neuro,
        ],
        "t_set" | "t_amb" | "warming" => &[Thermoregulation],
        "anesth_mac" => &[Thermoregulation, Digestive, Neuro],
        // muscarinique périphérique : glandes, motilité, glande nasale latérale (halètement)
        "musc_block" => &[Digestive, Thermoregulation],
        "pupil_block" | "pupil_ew" | "light" => &[Pupil],
        "gi_inhib" => &[Digestive],
        "sedation" | "excitation" => &[Neuro],
        _ => &[],
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::params::Params;

    #[test]
    fn every_parameter_belongs_to_a_block() {
        for n in Params::NAMES {
            assert!(!blocks_of(n).is_empty(), "paramètre {n} sans bloc");
        }
        // Chaque bloc porte au moins un paramètre.
        for b in Block::ALL {
            assert!(
                Params::NAMES.iter().any(|n| blocks_of(n).contains(&b)),
                "{b:?} vide"
            );
        }
        assert!(blocks_of("inconnu").is_empty());
    }
}
