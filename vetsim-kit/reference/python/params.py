"""Paramètres du patient sain (chien) et mise à l'échelle allométrique.

ATTENTION : valeurs de départ plausibles, issues de plages physiologiques usuelles,
partiellement calées sur données canines publiées (voir calibrate.py, table TARGETS).
Les blocs non calés (PK atropine/bêtabloquant/opioïde, murmures, maladies) restent des placeholders.
"""
import numpy as np

REF_BW = 20.0  # kg


def healthy_params(bw=20.0):
    s = bw / REF_BW
    fq = s ** 0.75           # débits ~ BW^0.75
    p = dict(
        bw=bw,
        # --- cardiovasculaire (unités : mmHg, mL, s) ---
        hr=87.0 * s ** -0.25,          # Haskins 2005 : 87/min (97 chiens éveillés)
        ees_lv=5.2993 / s, v0_lv=4.0 * s, a_lv=1.0, b_lv=0.035639 / s,   # VTD 2,9 mL/kg, FE 0,58 (Wess 2021, Eskofier 2015 ; recalé le 08/12/2026, puis le 22/12/2026 après la séparation des résistances valvulaires, docs/PROVENANCE.md)
        ees_rv=1.6 / s, v0_rv=30.0 * s, a_rv=0.4, b_rv=0.05 / s,
        c_ao=1.4 * s, c_sv=55.0 * s, ven_cap=1.0, c_pa=2.5 * s, c_pv=5.0 * s,   # ven_cap : capacitance veineuse relative (pression seulement)
        v0_ao=150.0 * s, v0_sv=900.0 * s, v0_pa=60.0 * s, v0_pv=120.0 * s,
        r_sys=2.0948 / fq, r_pul=0.17949 / fq,
        # résistance propre des valves (séparées le 22/12/2026) : aortique calée sur le gradient pic à pic VG−Ao publié du chien sain ;
        # pulmonaire laissée à 0,03, elle tient lieu d'impédance pulmonaire distribuée (fixe TA et TA/TE publiés) ; AV laissée au calage global
        r_valve_ao=0.008 / fq, r_valve_pu=0.03 / fq, r_valve_av=0.03 / fq,
        l_ao=0.00035 * s ** (-1 / 3),   # inertance de la colonne éjectée ρ·ℓ/A (ℓ ≈ 0,75 diamètre aortique, calée ; mmHg·s²/mL)
        z_ao=0.08 * s ** (-2 / 3),       # impédance caractéristique ρ·c/A (c ≈ 3,7 m/s, calée), comprise dans r_sys
        l_pa=0.0013 * s ** (-1 / 3),    # inertance de la colonne éjectée par le VD (chambre de chasse + tronc, ℓ ≈ 6 cm ; calée sur TA/TE, 24/11/2026)
        l_mi=0.0015 * s ** (-1 / 3), l_tr=0.0015 * s ** (-1 / 3),   # inertance du remplissage (colonne traversant l'anneau), calée sur le délai du pic de l'onde E (01/12/2026 ; activée le 22/12/2026)
        z_pa=0.02 * s ** (-2 / 3),      # impédance caractéristique du tronc pulmonaire (c ≈ 0,9 m/s), comprise dans r_pul
        a_mr=1e-4, a_ar=4e-5, a_tr=4e-5, a_pr=4e-5,   # orifices régurgitants effectifs à 20 kg (cm²), loi d'orifice Q = 50·A·√Δp
        mr_k=4.0, mr_vref=58.0 * s, mr_amax=1.0,   # orifice mitral dynamique a_mr·(VTD/mr_vref)^mr_k, fixé par battement (Yoran 1979 ; calé sur Suzuki 2013) ; mr_vref = VTD du chien sain
        bvf=1.0, vol_shift=-75.289 * s,         # facteur de volémie, déficit/excès de volume (mL)
        map_set=103.0, baro_gain=1.0,
        # --- respiration / gaz ---
        vo2=5.5 * s ** -0.25, vco2=4.6 * s ** -0.25, va0=0.0748, vent_drive=1.0,   # mL/min/kg, mL/min/kg, L/min/kg
        aagrad=3.0, edema_k=4.0, fio2=0.21, pb=760.0,
        hb=15.0, p50=30.0, hill_n=2.7, rq=0.84,
        # --- milieu intérieur ---
        na=150.0, k=4.1, cl=113.6, xa=-2.48, alb=3.77, phos=1.42,   # Constable 2005 (10 chiens sains)
        lact0=1.2, glucose=5.2, alt=45.0,
        # --- rein / foie ---
        nephron_mass=1.0, gfr0=3.5, creat0=75.0, urea0=5.0,
        creat_vd=0.539, urea_vd=0.66,   # volumes de distribution (L/kg) : Collignon 2012 (créatinine, n = 50) ; Bowsher 1985 (urée) ; cinétique en évolution temporelle (moteur Rust)
        hepatic_fn=1.0,
        # --- ECG de base (s, mV) ---
        pr=0.12, qrs=0.045, qt=0.20, r_amp=1.7, t_amp=0.30, p_amp=0.20,   # ECG Labrador/Berger allemand
        # --- états modulés par maladie / médicaments ---
        sympathetic=0.0,
        # --- système nerveux autonome ---
        s0=0.20, v0=0.60,            # tonus sympathique / vagal à la PAM de consigne (chien au repos : vagal dominant)
        a_s=0.40, a_v=0.75,          # gains chronotropes sympathique / vagal sur le nœud sinusal
        vagal_add=0.0, vagal_block=0.0, beta_block=0.0,   # modifiés par médicaments / maladies
        rsa_depth=0.64, vag_noise=0.025, sym_noise=0.14,              # profondeur de modulation respiratoire du tonus vagal central
        baro_sens=1.0,               # sensibilité du baroréflexe (réduite en insuffisance cardiaque)
        # --- décompensation : couplages mécanistiques (PLACEHOLDERS evidence D, docs/PROVENANCE.md) ---
        acid_ph0=7.20,               # pH artériel sous lequel l'acidémie déprime myocarde et tonus vasculaire
        acid_ees=1.5,                # perte relative d'élastance (VG, VD) par unité de pH sous acid_ph0
        acid_rsys=1.0,               # perte relative de résistance systémique par unité de pH sous acid_ph0
        hypox_pvo2=20.0,             # PvO2 (mmHg) sous laquelle l'hypoxie tissulaire déprime le myocarde
        hypox_ees=0.03,              # perte relative d'élastance par mmHg de PvO2 sous hypox_pvo2
        hypox_pao2=50.0,             # réponse à l'hypoxémie (h) : PaO2 seuil (mmHg) ; calée le 20/11/2026
        hypox_pao2_sat=15.0,         # PaO2 où h sature (h = 1)
        hypox_n=3.0,                 # exposant de h
        hypox_symp=6.0,                # hausse du tonus sympathique de base par unité de h
        hypox_inotropy=3.0,            # hausse relative d'élastance par unité de h
        hypox_vaso=0.9,                # baisse relative de résistance systémique par unité de h
        renal_cvp_ref=15.0,          # axe cardio-rénal : PVC de référence (mmHg) ; congestion sans effet mesurable jusqu'à 30 mmHg (Fiksen-Olsen 1991)
        renal_k_cong=0.0,            # perte relative de DFG par mmHg de PVC au-delà
        renal_s_ref=0.2,             # tonus sympathique de référence
        renal_co_auto=0.8,           # autorégulation du DFG vis-à-vis du débit (21/11/2026 ; calé sur Adin 2021 via le rein dynamique Rust)
        renal_k_symp=1.4,            # perte relative de DFG par unité de tonus sympathique au-delà (Martinelli 2016, Adin 2020, Kaplan 2022, Nicolle 2007)
        hb_ref=15.0,                 # Hb de référence de la viscosité (g/dL)
        anemia_visc=1.0,             # exposant de viscosité : r_sys × (hb/hb_ref)^anemia_visc (Rooney 1993, Champion 2011)
        rr_mult=1.0,                 # multiplicateur de FR (respiration rapide et superficielle)
        k_weak=2.5,                  # K+ (mmol/L) sous lequel les muscles respiratoires faiblissent
        k_weak_vent=0.4,             # perte relative de commande ventilatoire par mmol/L sous k_weak
        cpp_min=40.0,                # pression de perfusion coronaire PAD − PTDVG (mmHg) sous laquelle le myocarde s'ischémie
        cpp_ees=0.02,                # perte relative d'élastance par mmHg sous cpp_min
        hr_arrest=20.0,              # FC (/min) sous laquelle la pompe cardiaque est considérée arrêtée
        co_arrest_frac=0.15,         # débit / débit de référence sous lequel la circulation s'effondre
        map_arrest=40.0,             # PAM (mmHg) : maintenue vers 40 mmHg, le choc devient irréversible en 1–3 h (Morales 1999, Granot 1985)
        # --- oreillettes contractiles : élastance active sur pv (OG + veines pulmonaires) et sv (OD + veines)
        #     P = (1 + k·e_a(t))·P_passive, activation PR avant le ventricule ; k = 0 : oreillettes passives
        k_la=1.2, k_ra=0.24,         # gains d'activation atriale : k_la recalé sur la même cible E/A ≈ 1,39 (E 0,82, A 0,59 m/s, n = 53) après l'activation du remplissage inertiel (22/12/2026 ; 1,45 avec le remplissage algébrique) ; k_ra = 0,2·k_la (placeholder D)
        ta_atr=0.09, tra_atr=0.06,   # durées de contraction et de relaxation atriales (s ; placeholders D)
        ts_restitution=0.1,          # restitution de la systole au RR précédent (battement par battement ; placeholder D)
        # relation force-intervalle (battement par battement, physio.beat_schedule ; placeholders D)
        ca_tau=0.12,                  # constante de transfert du Ca²⁺ du compartiment de captation vers celui de libération (s)
        ca_recirc=0.6,               # fraction du Ca²⁺ libéré recaptée par le réticulum (le reste est extrudé)
        ees_wide=0.8,                # amplitude d'élastance d'un battement à QRS large (activation hors Purkinje, dyssynchronie)
        act_gamma=0.55, tr_frac=0.35, emd_v=0.022, emd_a=0.0, pa_ia=0.041,   # chronologie : montée de l'activation, relaxation, délais électromécaniques, conduction intra-atriale
        act_spread=0.0, rv_delay=0.012,   # propagation de l'activation ventriculaire : fenêtre de dépolarisation (fraction du QRS ; inactive), retard du VD (s ; calé sur l'écart des PEP de Trikhun 2020, activé le 22/12/2026)
        ts_coef=0.25,               # durée de systole ts = ts_coef·√T, calée le 18/11/2026 sur PEP, LVET, IVRT et Tei du chien vigile (docs/PROVENANCE.md) ; 0,325 auparavant, calé sur le B1→B2 du beagle
        # --- conduction (rhythm.py) ; placeholders D sauf mention (docs/PROVENANCE.md)
        sa_block=0.0,                # probabilité de bloc de sortie sino-atrial (maladie du sinus)
        af=0.0, af_cycle=0.12, af_cv=0.3,   # fibrillation atriale : drapeau, cycle atrial moyen (s), CV
        hv=0.035,                    # temps His-ventricule (s)
        av_erp=0.15, av_beta=0.10, av_tau=0.15, av_conceal=0.75,   # nœud AV (s) ; ERP et conduction cachée calés sur la FA (FC 129,7, CVRR 0,309 ; n = 50) avec 1:1 sinusal jusqu'à 225/min
        av_vagal=0.5, av_symp=0.5, av_k_gain=0.10,   # av_symp : dénervation sympathique en FA −16 % de FC ventriculaire (PMC7872775) ; allongement nodal par le tonus vagal et par mmol/L de K au-delà de 5,5
        hp_conduction=1.0,           # probabilité de conduction His-Purkinje (bloc infranodal)
        k_hp_block=10.0, hp_k_slope=0.5,   # K au-delà duquel la conduction infranodale échoue (QRS large > 10,1) ; pente /mmol/L
        junct_rate=47.0,             # automatisme jonctionnel au tonus de repos (/min, D) : entre 37 ± 9 sous cholinergique local (Rosenshtraukh 1986) et l'échappement ventriculaire (42)
        vent_escape_rate=27.0,       # intrinsèque : 42,2 /min observés en BAV complet (42 ± 11, n = 97), recalé le 20/11/2026
        esc_k_gain=0.10,             # dépression de l'automatisme d'échappement par mmol/L de K au-delà de 5,5
        esc_sup_gain=1.8,            # suppression par entraînement : 1er intervalle × (1 + g·max(0, cycle·f_moy − 1)) ; pause 4,7 s après entraînement à 2,5× (Tanahashi 1979)
        esc_sup_tau=60.0,            # moyenne glissante de la fréquence d'entraînement (s) ; suppression maximale après ~3 min (Krellenstein 1978), placeholder D
        esc_a_s=2.0,                 # accélération des foyers d'échappement par le sympathique effectif (practolol : pause ×1,9, Tanahashi 1979 ; part attribuée à la fréquence)
        esc_a_v=0.72,                 # ralentissement du foyer jonctionnel par le vague effectif (atropine : pause ×0,76, Tanahashi 1979)
        vpc_rate=0.0, vpc_k_gain=1.0, k_vpc=3.0,   # foyer ectopique (/min), gain hypokaliémique (/min par mmol/L sous k_vpc)
        k_atrial_standstill=8.5,     # K d'arrêt atrial, conduction sino-ventriculaire conservée (8,5-10 ; Hariman 1983)
        # périphérie (periph.py) : température centrale 38,6 °C (Dorn 2024, n = 9117) ; ambiante 26 °C
        # = limite basse de neutralité thermique (Sugano 1981) ; entrées pilotées par médicaments/scénario
        temp_c=38.6, t_set=38.6, t_amb=26.0, warming=0.0, anesth_mac=0.0,
        musc_block=0.0, pupil_block=0.0, pupil_ew=0.0, light=1.0, gi_inhib=0.0, sedation=0.0, excitation=0.0,
    )
    return p


def copy_params(p):
    return {k: (v.copy() if isinstance(v, np.ndarray) else v) for k, v in p.items()}
