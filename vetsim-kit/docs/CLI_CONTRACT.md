# Contrat du CLI (`vetsim-cli`)

Sortie : une ligne de JSON sur stdout, code de sortie 0. Erreurs : message sur stderr, code ≠ 0. Mode **déterministe** : aucun bruit, aucune variabilité interindividuelle. Les modules sont lus dans `./modules` (option `--modules DIR`).

## `eval`
```
vetsim-cli eval --bw 20 [--disease mmvd:0.5 ...] [--conc drug=mg_per_L ...] [--D mL] [--U mL_per_kg]
```
`--disease id:sévérité` applique le module (tirages en mode déterministe). `--conc` applique les effets PD des médicaments à la concentration plasmatique donnée. `--D` et `--U` sont le déficit de volume (mL) et la diurèse effective (mL/kg) de la PD du furosémide.

Sortie : objet plat de flottants avec les clés
`hr, map, sap, dap, co, sv, edv, esv, ef, reg_fraction, la_mean, pap_mean, cvp, lv_edp, ph, pco2, hco3, be, pao2, sao2, p50, rr, lactate, ph_v, pco2_v, po2_v, hco3_v, na, k, cl, glucose, creat, urea, phos, alb, hct, gfr, anion_gap, do2_kg, er, s_tone, v_tone`, puis la périphérie (19/11/2026) `temp_c, shiver, panting, vasomotor, pupil_mm, plr_pct, gi_motility, les_mmhg, salivation, mac_eff, sedation_score, excitation` et, seulement si `anesth_mac` place la CAM effective dans le domaine mesuré (0,8–2,0), `bis`
(unités : mmHg, mL, L/min, µmol/L pour creat, mmol/L pour urea, Na, K, Cl, glucose, phos, lactate; g/L pour alb; voir `reference/python/cli.py`).

Patient non viable (décès mécanistique : arrêt cardiaque, effondrement circulatoire, choc irréversible (PAM < 40 mmHg), dette d'O2, absence d'état stationnaire, spirale non résolue ; voir MODEL_SPEC §6 bis) : message `patient non viable : <cause>` sur stderr, code ≠ 0. Aucun cas du golden n'est concerné.

## `pk`
```
vetsim-cli pk --bw 20 --drug furosemide --dose 2 --route iv --times 0,0.5,1,2 [--disease ckd:0.6]
```
Dose en mg/kg à t = 0, `route` = `iv` (bolus central), `po` (dépôt digestif, biodisponibilité `f`, absorption `ka`) ou `im`/`sc` (dépôt propre, `f_im`, `ka_im_per_h` ; refusé si le module ne décrit pas la voie). Sortie : `{"t":[...],"conc_mg_L":[...]}` aux temps demandés (heures), concentration plasmatique centrale.

## Conformité
`python tests/conformance.py --cmd "<chemin du binaire>"` compare toutes les valeurs à `tests/golden/cases.json` selon `tolerances`. Critère : **100 % des valeurs conformes**.

## Diagnostic (hors contrat, non versionné)
```
vetsim-cli params --bw 20 [--disease mmvd:0.5 ...]
```
Paramètres du patient (objet plat, toutes les clés de `Params`, 122 au 18/11/2026) après application des maladies en mode déterministe. Sert à `tests/check_params_cli.py` (comparaison avec la référence Python, rel 1e-9). Peut changer sans incrément d'`api_version`; ne pas l'utiliser depuis une application.

```
vetsim-cli calibrate [--targets calibration/targets.json] [--n-healthy 50] [--n-disease 24] [--seed0 100] [--n-hrv 20]
```
Banc de calibration (jalon M5), même structure que `calibration/calibration_run_python.json` : cohorte saine (graines `0..n`), indicateurs PK, cas par stade de MMVD, MRC et Addison (graines `seed0 + i`), lignes de VFC (`n-hrv` chiens, 300 s ; jalon M6). Stochastique mais reproductible : même graine, même sortie. Comparaison avec la référence : `python tests/compare_calibration.py --cmd target/release/vetsim-cli`.

```
vetsim-cli signals --bw 20 [--disease mmvd:0.8 ...] [--conc ...] [--seed 0] [--duration 8]
```
Signaux d'un patient (jalon M6) : ECG à 500 Hz sur `duration` secondes (`ecg.v`, `ecg.r_times`, `ecg.features`), PCG de 4 battements à 4000 Hz (`pcg.v`, `pcg.features` : B1, B2, B3, souffle, grade), indices de VFC sur 120 s. Stochastique mais reproductible (graine, flux ChaCha distincts pour l'autonome, l'ECG et le PCG ; voir `docs/DETERMINISM.md`).

```
vetsim-cli pcg --bw 20 [--disease mmvd:0.3 ...] [--conc ...] [--hr 72] [--site base|apex] [--fs 4000] [--seed 0] [--duration 8] [--natural]
```
Auscultation (module `pcg.rs`, voir `docs/AUSCULTATION.md`) : `{"wav_base64", "fs", "grade", "murmur", "s3", "s1", "s2", "murmur_peak_flow", "beats", "t_mc", "t_ac", "hr", "site"}`. `--hr` impose la FC de repos (réglage d'usage). Lit `auscultation.json` dans le dossier des modules.
