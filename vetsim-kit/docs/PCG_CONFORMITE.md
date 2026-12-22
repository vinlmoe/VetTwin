# Conformité du module auscultation

Généré par `tests/pcg_acceptance.py` ; mesures par `reference/python/pcg_metrics.py`. Source : moteur Rust (target/release/vetsim-cli).

## Méthode
- Synthèse : `vetsim-cli pcg` (Rust, `pcg::patient_pcg` dans `crates/vetsim-core/src/pcg.rs`). Elle se fait battement par battement : décharges sinusales du modèle autonome, conduction, hémodynamique simulée battement par battement après 5 s de chauffe, puis B1, B2, B3 et souffle de chaque battement. C'est le port de `reference/python/pcg_beats.py`, qui reproduit la référence à 1e-9 près avec les mêmes tirages (`cargo test --test pcg_beats`).
- Référence Python (`--python`) : même chaîne (`pcg_beats.signal_beats`, `make_pcg_beats`). Jusqu'au 17/11/2026, la référence était l'ancienne synthèse périodique (`signals_pcg_v5.make_pcg`, un battement simulé posé à chaque instant). Elle comparait donc deux synthèses différentes : à FC 72, l'arythmie sinusale respiratoire ample fait varier la systole d'un battement à l'autre, et l'équivalence du rapport diastole/systole échouait (Rust 1,716 contre 1,825 ; z = 3,2). L'ancienne synthèse reste disponible avec `--v5`.
- Mesures : `reference/python/pcg_metrics.py` sur le WAV 16 bits produit. Chaque critère est jugé sur la médiane des graines. La diastole est le RR médian moins l'intervalle B1→B2 médian.
- Fréquence cardiaque : le paramètre `hr` est imposé avant l'évaluation (72 et 90/min). C'est un réglage d'usage, pas la valeur calibrée du chien sain (87/min).
- **300 graines** (référence `tests/pcg_reference_python.json` et CI ; 100 auparavant). À 100 graines, le rapport B2/B1 à FC 72 n'était pas équivalent (z = 3,1 sur environ 3 paires par graine). À 300, toutes les métriques le sont.
- **Pourquoi plus de 20 graines.** `pcg_metrics` n'apparie B1 et B2 que si leur intervalle est inférieur à 0,3 s. Jusqu'au recalage du VG du 08/12/2026, la systole du modèle à FC 72 (0,33 s) dépassait ce seuil : environ 1 paire par graine, 35 à 40 % des graines sans aucune paire, et des métriques B2/B1 livrées au hasard à 20 graines (le Rust et la référence divergeaient à 20 graines, 1,01 contre 1,63, et convergeaient à 100, 1,59 contre 1,62). La systole est désormais plus courte que le seuil (B1→B2 de 0,228 s à FC 72 et 0,212 s à FC 90) : 8 à 12 paires par graine, aucune graine sans paire. Le grand nombre de graines reste utile pour l'équivalence statistique avec la référence.
- Statut « écart connu (référence) » : le critère n'est pas atteint par la référence Python non plus. Décision du projet : port « tel quel ».
- Statut « à la limite du seuil » : la référence passe le seuil et le Rust non, alors que les deux valeurs sont statistiquement équivalentes (règle ci-dessous). Le modèle est au seuil ; ce n'est ni un succès net ni un écart de port, et cela ne fait pas échouer. Aucun cas depuis le 22/12/2026.
- Statut « non mesurable » : plus de 30 % des graines n'ont aucune paire B1/B2 ; les critères B2/B1 ne sont alors pas évalués (même règle pour la référence et le Rust).
- Équivalence Rust/référence : écart relatif < 5 % ou |écart| < 3 erreurs-types combinées de médianes (1,2533 σ/√n). Les graines 0 à 99 servent à tous les cas, donc les cas ne sont pas indépendants. Vérification sur les graines 1000 à 1099 du Rust : SD RR 175 / 163 / 167 ms contre 177 / 163 / 166 pour la référence, énergie > 200 Hz à FC 90 de 1,04 % contre 1,06 % (z = 1,5).

## Écarts connus et leur cause
1. **Réglé le 08/12/2026.** B1→B2 était trop long à FC 90 (0,26 s pour une cible de 0,15 à 0,25 s ; 0,18 s mesuré sur 20 enregistrements réels, `docs/VERIFICATION_PCG.md`), d'où un rapport diastole/systole trop faible. C'était l'écart le plus audible du module, et la cause était l'hémodynamique, pas le module audio : la durée de contraction `ts = 0,37 √T` plaçait la fermeture aortique 0,29 s après la fermeture mitrale à 90/min. Le recalage du VG sur les volumes échographiques et IRM a raccourci la systole : 0,204 s à FC 90, et diastole/systole 2,17 à FC 90 et 2,56 à FC 72.
2. **Réglé le 22/12/2026.** Le même recalage avait divisé par deux `dp_close` = 2·P_ao − P_VG à la fermeture aortique, donc l'amplitude de B2 : le rapport B2/B1 du site « base » était tombé de 1,87 à 0,92 et la part des paires B2 > B1 de 86 % à 44 %, avec le centroïde et l'énergie 100–200 Hz au bord de leur tolérance. Ce rapport n'ayant pas été régénéré, et la référence Python enregistrée portant les mêmes valeurs (statut « écart connu (référence) »), la CI ne le signalait pas. Le gain de B2 des deux sites a été refait sur le même rapport B2/B1 publié (`s2_gain` 3,1 → 6,8, module 1.3.0 ; `docs/PROVENANCE.md`). Les gains du site « base » restent calés sur un seul enregistrement.
3. **Dédoublement de B2 non tiré du modèle** : c'est une valeur fixe (`s2.split_base_s` 0,008 s + `s2.split_insp_s` 0,030 s × inspiration). Au-delà de 20 kg le moteur ferme la valve pulmonaire avant l'aortique (B2 split simulé −16 ms à 20 kg, −10 à 40 kg), l'inverse de la physiologie ; la chronologie simulée ne peut donc pas piloter le dédoublement. Écart signalé, non corrigé (`docs/PROVENANCE.md`, 22/12/2026).
4. Souffle (MMVD) : le centroïde reste un peu plus haut que chez le sain (91,7 contre 89,0 Hz à s = 0,5), l'énergie par bande non. Les critères spectraux ne s'appliquent qu'au chien sain ; les lignes MMVD sont indicatives. Depuis la version 1.1.0, le niveau du souffle est calé par grade sur des enregistrements réels (`docs/VERIFICATION_PCG.md`) ; l'ancienne mention d'un souffle réel « plus grave et moins plateau » n'est pas confirmée par les mesures par bande. Les lignes MMVD, hors cible jusqu'au 22/12/2026 (à s = 0,5 : centroïde 106,4 Hz, énergie 50–100 Hz 54,0 %, 100–200 Hz 36,0 %), sont rentrées avec le refit du gain de B2 : le souffle rapporté à B1 n'a pas changé, c'est son poids dans le mélange qui a baissé, B2 étant plus fort.

   Depuis le 22/12/2026, les 33 lignes du tableau sont dans leur cible : aucun écart connu, aucun critère à la limite du seuil.

## Limites de validité
- Calage sur huit enregistrements de la bibliothèque TiHo (trois sans souffle, cinq de régurgitation mitrale, un chien par grade), sous licence CC BY-NC-ND 4.0 ; mesures dans `docs/VERIFICATION_PCG.md`. Aucun enregistrement n'est copié ni embarqué ; seuls les chiffres mesurés sont utilisés.
- Le site « apex » est calé sur le rapport B2/B1 de cinq chiens à régurgitation mitrale (evidence C). L'attribution de l'enregistrement normal au site « base » est à revoir.
- Les seuils de grade du souffle ne sont pas calibrés.
- Le garde-fou `t_ac ≥ t_mc + 0,7 ts` compense une éjection trop courte en régurgitation mitrale sévère. C'est une rustine du module audio, pas une correction de l'hémodynamique.

| Cas | Métrique | Cible | Obtenu (médiane de 300 graines) | Référence Python | Statut |
|---|---|---|---|---|---|
| sain FC 72 | Centroïde spectral (Hz) | 90 ± 15 | 88.841 | 88.850 | OK |
| sain FC 72 | Énergie 20–50 Hz | ≤ 8 % | 4.7 % | 4.7 % | OK |
| sain FC 72 | Énergie 50–100 Hz | 60–75 % | 65.9 % | 66.4 % | OK |
| sain FC 72 | Énergie 100–200 Hz | 20–35 % | 28.7 % | 28.6 % | OK |
| sain FC 72 | Énergie 200–400 Hz | ≤ 5 % (> 200 Hz) | 0.4 % | 0.4 % | OK |
| sain FC 72 | B2 > B1 (part des paires) | ≥ 80 % | 90.0 % | 90.0 % | OK |
| sain FC 72 | Rapport B2/B1 médian | 1,5–2,3 | 1.931 | 1.895 | OK |
| sain FC 72 | Diastole / systole | > 1,8 | 2.498 | 2.492 | OK |
| sain FC 72 | Informations |  | paires B1/B2 par graine : médiane 8, graines sans paire 0 ; FC 76.2/min, SD RR 109 ms, grade [0], souffle ['aucun'], B3 [False], écrêtage 301, finis True, échantillons [32000] |  |  |
| sain FC 90 | Centroïde spectral (Hz) | 90 ± 15 | 89.058 | 88.885 | OK |
| sain FC 90 | Énergie 20–50 Hz | ≤ 8 % | 4.6 % | 4.6 % | OK |
| sain FC 90 | Énergie 50–100 Hz | 60–75 % | 66.2 % | 66.2 % | OK |
| sain FC 90 | Énergie 100–200 Hz | 20–35 % | 28.7 % | 28.4 % | OK |
| sain FC 90 | Énergie 200–400 Hz | ≤ 5 % (> 200 Hz) | 0.4 % | 0.4 % | OK |
| sain FC 90 | B2 > B1 (part des paires) | ≥ 80 % | 90.9 % | 90.0 % | OK |
| sain FC 90 | Rapport B2/B1 médian | 1,5–2,3 | 1.889 | 1.907 | OK |
| sain FC 90 | B1→B2 médian (s), FC 90 | 0,15–0,25 | 0.205 | 0.205 | OK |
| sain FC 90 | Diastole / systole | > 1,8 | 2.161 | 2.142 | OK |
| sain FC 90 | Informations |  | paires B1/B2 par graine : médiane 10, graines sans paire 0 ; FC 89.2/min, SD RR 110 ms, grade [0], souffle ['aucun'], B3 [False], écrêtage 301, finis True, échantillons [32000] |  |  |
| MMVD 0,3 (léger) | Centroïde spectral (Hz) | 90 ± 15 | 89.481 | 89.472 | (dans la cible) |
| MMVD 0,3 (léger) | Énergie 20–50 Hz | ≤ 8 % | 4.9 % | 5.0 % | (dans la cible) |
| MMVD 0,3 (léger) | Énergie 50–100 Hz | 60–75 % | 66.2 % | 65.7 % | (dans la cible) |
| MMVD 0,3 (léger) | Énergie 100–200 Hz | 20–35 % | 28.1 % | 28.3 % | (dans la cible) |
| MMVD 0,3 (léger) | Énergie 200–400 Hz | ≤ 5 % (> 200 Hz) | 0.8 % | 0.8 % | (dans la cible) |
| MMVD 0,3 (léger) | B2 > B1 (part des paires) | ≥ 80 % | 90.0 % | 90.0 % | (dans la cible) |
| MMVD 0,3 (léger) | Rapport B2/B1 médian | 1,5–2,3 | 1.737 | 1.690 | (dans la cible) |
| MMVD 0,3 (léger) | Diastole / systole | > 1,8 | 2.748 | 2.789 | (dans la cible) |
| MMVD 0,3 (léger) | Informations |  | paires B1/B2 par graine : médiane 10, graines sans paire 0 ; FC 85.8/min, SD RR 113 ms, grade [3], souffle ['holosystolique apexien gauche'], B3 [False], écrêtage 300, finis True, échantillons [32000] |  |  |
| MMVD 0,5 (modéré) | Centroïde spectral (Hz) | 90 ± 15 | 91.389 | 91.245 | (dans la cible) |
| MMVD 0,5 (modéré) | Énergie 20–50 Hz | ≤ 8 % | 4.9 % | 4.9 % | (dans la cible) |
| MMVD 0,5 (modéré) | Énergie 50–100 Hz | 60–75 % | 64.7 % | 64.8 % | (dans la cible) |
| MMVD 0,5 (modéré) | Énergie 100–200 Hz | 20–35 % | 28.9 % | 28.7 % | (dans la cible) |
| MMVD 0,5 (modéré) | Énergie 200–400 Hz | ≤ 5 % (> 200 Hz) | 1.4 % | 1.5 % | (dans la cible) |
| MMVD 0,5 (modéré) | B2 > B1 (part des paires) | ≥ 80 % | 90.0 % | 88.9 % | (dans la cible) |
| MMVD 0,5 (modéré) | Rapport B2/B1 médian | 1,5–2,3 | 1.655 | 1.640 | (dans la cible) |
| MMVD 0,5 (modéré) | Diastole / systole | > 1,8 | 2.880 | 2.917 | (dans la cible) |
| MMVD 0,5 (modéré) | Informations |  | paires B1/B2 par graine : médiane 11, graines sans paire 0 ; FC 96.9/min, SD RR 82 ms, grade [4], souffle ['holosystolique apexien gauche'], B3 [False], écrêtage 301, finis True, échantillons [32000] |  |  |

## Équivalence statistique avec la référence Python

```
OK  sain FC 72         Centroïde spectral (Hz)      Rust   88.8413  référence   88.8501  écart   0.0 %  z  0.0
OK  sain FC 72         Énergie 20–50 Hz             Rust    0.0469  référence    0.0468  écart   0.3 %  z  0.1
OK  sain FC 72         Énergie 50–100 Hz            Rust    0.6592  référence    0.6637  écart   0.7 %  z  1.3
OK  sain FC 72         Énergie 100–200 Hz           Rust    0.2873  référence    0.2864  écart   0.3 %  z  0.3
OK  sain FC 72         Énergie 200–400 Hz           Rust    0.0042  référence    0.0041  écart   3.1 %  z  1.2
OK  sain FC 72         B2 > B1 (part des paires)    Rust    0.9000  référence    0.9000  écart   0.0 %  z  0.0
OK  sain FC 72         Rapport B2/B1 médian         Rust    1.9310  référence    1.8949  écart   1.9 %  z  1.1
OK  sain FC 72         Diastole / systole           Rust    2.4979  référence    2.4917  écart   0.2 %  z  0.2
OK  sain FC 90         Centroïde spectral (Hz)      Rust   89.0585  référence   88.8852  écart   0.2 %  z  1.0
OK  sain FC 90         Énergie 20–50 Hz             Rust    0.0460  référence    0.0460  écart   0.0 %  z  0.0
OK  sain FC 90         Énergie 50–100 Hz            Rust    0.6617  référence    0.6621  écart   0.1 %  z  0.1
OK  sain FC 90         Énergie 100–200 Hz           Rust    0.2866  référence    0.2844  écart   0.8 %  z  0.7
OK  sain FC 90         Énergie 200–400 Hz           Rust    0.0042  référence    0.0040  écart   4.1 %  z  1.7
OK  sain FC 90         B2 > B1 (part des paires)    Rust    0.9091  référence    0.9000  écart   1.0 %  z  0.9
OK  sain FC 90         Rapport B2/B1 médian         Rust    1.8889  référence    1.9072  écart   1.0 %  z  0.5
OK  sain FC 90         B1→B2 médian (s), FC 90      Rust    0.2045  référence    0.2053  écart   0.4 %  z  1.3
OK  sain FC 90         Diastole / systole           Rust    2.1610  référence    2.1423  écart   0.9 %  z  0.6
OK  MMVD 0,3 (léger)   Centroïde spectral (Hz)      Rust   89.4815  référence   89.4721  écart   0.0 %  z  0.1
OK  MMVD 0,3 (léger)   Énergie 20–50 Hz             Rust    0.0489  référence    0.0496  écart   1.3 %  z  0.7
OK  MMVD 0,3 (léger)   Énergie 50–100 Hz            Rust    0.6617  référence    0.6566  écart   0.8 %  z  1.6
OK  MMVD 0,3 (léger)   Énergie 100–200 Hz           Rust    0.2815  référence    0.2834  écart   0.7 %  z  0.6
OK  MMVD 0,3 (léger)   Énergie 200–400 Hz           Rust    0.0081  référence    0.0082  écart   1.1 %  z  0.6
OK  MMVD 0,3 (léger)   B2 > B1 (part des paires)    Rust    0.9000  référence    0.9000  écart   0.0 %  z  0.0
OK  MMVD 0,3 (léger)   Rapport B2/B1 médian         Rust    1.7375  référence    1.6904  écart   2.8 %  z  1.5
OK  MMVD 0,3 (léger)   Diastole / systole           Rust    2.7478  référence    2.7886  écart   1.5 %  z  1.0
OK  MMVD 0,5 (modéré)  Centroïde spectral (Hz)      Rust   91.3894  référence   91.2445  écart   0.2 %  z  0.9
OK  MMVD 0,5 (modéré)  Énergie 20–50 Hz             Rust    0.0485  référence    0.0489  écart   0.8 %  z  0.5
OK  MMVD 0,5 (modéré)  Énergie 50–100 Hz            Rust    0.6469  référence    0.6483  écart   0.2 %  z  0.5
OK  MMVD 0,5 (modéré)  Énergie 100–200 Hz           Rust    0.2885  référence    0.2866  écart   0.7 %  z  0.7
OK  MMVD 0,5 (modéré)  Énergie 200–400 Hz           Rust    0.0142  référence    0.0145  écart   2.4 %  z  1.5
OK  MMVD 0,5 (modéré)  B2 > B1 (part des paires)    Rust    0.9000  référence    0.8889  écart   1.3 %  z  1.1
OK  MMVD 0,5 (modéré)  Rapport B2/B1 médian         Rust    1.6547  référence    1.6400  écart   0.9 %  z  0.6
OK  MMVD 0,5 (modéré)  Diastole / systole           Rust    2.8801  référence    2.9167  écart   1.3 %  z  1.0
```
