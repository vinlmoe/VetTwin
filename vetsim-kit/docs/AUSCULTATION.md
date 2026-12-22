# Module auscultation (synthèse des bruits du cœur)

**Usage pédagogique uniquement.**

- Code : `crates/vetsim-core/src/pcg.rs` (`synthesize_pcg`, `patient_pcg`), port fidèle de `reference/python/signals_pcg_v5.py` (contre-vérification secondaire).
- Paramètres : `modules/auscultation.json`. Chaque groupe porte `source`, `evidence` et `calibre_sur`. Schéma : `schema/auscultation.schema.json`. Aucune constante numérique dans le code.
- Entrées : un battement simulé (`PcgInputs` : séries, période, durée de contraction, POG) et les instants de battement du module autonome. Avec la même graine et la même durée, ces instants sont ceux de l'ECG.
- Sortie : signal normalisé (crête à 1), WAV PCM 16 bits mono, grade de souffle indicatif, type de souffle, B3.
- Sites : `base` (B2 > B1, calé sur un enregistrement) et `apex` (B1 > B2, calé sur cinq enregistrements de régurgitation mitrale ; le souffle est calé à ce site).
- Vérifications :
  - `cargo test --test auscultation` : rejeu des tirages NumPy, identité avec la référence à 4e-15 ;
  - `cargo test --test auscultation_properties` : propriétés du prompt ;
  - `python tests/pcg_acceptance.py --cmd target/release/vetsim-cli --seeds 300 --ref-json tests/pcg_reference_python.json` : critères mesurés par `pcg_metrics.py`. Le rapport est dans `docs/PCG_CONFORMITE.md`. Depuis le 22/12/2026, ses 33 lignes sont dans leur cible, sans écart connu.

## Texture naturelle (version 1.2.0 du module)
Code : `crates/vetsim-core/src/pcg_texture.rs` ; paramètres : groupe `texture` de `modules/auscultation.json` (facultatif, niveau de preuve D : réglages d'écoute, aucune mesure). L'API (`pcg`, application web, démo KMP) l'applique par défaut, `"natural": false` la retire ; la CLI ne l'applique qu'avec `--natural`, si bien que les critères d'acceptation et les contre-vérifications portent toujours sur la synthèse de référence.

Ce que la couche ajoute :
- bruits cardiaques : fréquence instantanée décroissante pendant le bruit, f(t) = f·(1 + c·e^(−t/τ))/(1 + 2c/3), dont la moyenne pondérée par l'énergie vaut f ; part de bruit à bande limitée (25–130 Hz) sous la même enveloppe, en mélange à puissance constante ; variation battement à battement de f (σ 4 %) et de τ (σ 10 %) ;
- fond : la puissance du fond de référence est conservée. Elle est répartie entre le grondement de contact (même filtre que la référence), dont le niveau dérive lentement (passe-bas à 0,4 Hz, gain lognormal de puissance moyenne 1), et un murmure respiratoire (50–140 Hz). Ce murmure suit la respiration du modèle : inspiration quand sin(2π f_resp t) > 0, comme le dédoublement de B2, et expiration à 35 %. Son niveau varie d'une respiration à l'autre ;
- frottements de poil : salves brèves (15–60 ms, 250–900 Hz), 0,12 par seconde en moyenne ;
- fondu de 30 ms aux deux extrémités (pas de clic en lecture en boucle).

Les tirages de la texture viennent d'un flux à part (`streams::AUSCULTATION_TEXTURE`) : la suite des tirages de la synthèse de référence ne change pas, et les battements, instants, grade, souffle et B3 sont identiques avec et sans texture.

Vérifications (`cargo test --release --test auscultation_texture`) : niveau du fond diastolique par bande rapporté à B1 à ±3 dB de la référence, centroïde à ±15 %, chien sain et MMVD 0,5, 8 graines. Mesures du 08/12/2026 (12 graines, médianes, bandes 50–100, 100–200 et 200–400 Hz) :

| Cas | Référence (dB) | Texture (dB) | Centroïde réf. → texture |
|---|---|---|---|
| Sain | −27,7 ; −26,6 ; −43,0 | −27,9 ; −27,1 ; −40,9 | 81,5 → 87,2 Hz |
| MMVD 0,5 | −28,2 ; −26,2 ; −34,2 | −28,8 ; −26,8 ; −34,5 | 97,1 → 99,1 Hz |

Une première version (murmure respiratoire à 80–300 Hz) montait la bande 200–400 Hz de 10 dB : le test l'a refusée.

Limites : la texture n'est calée sur aucun enregistrement. Le murmure respiratoire et les frottements sont des réglages d'écoute. Le halètement et les bruits respiratoires anormaux ne sont pas modélisés.

## Comparaison avec de vrais enregistrements
`python tests/pcg_compare_real.py --real DOSSIER --cmd target/release/vetsim-cli [--args "--disease mmvd:0.3"]` mesure les enregistrements réels de `DOSSIER` et la synthèse par la même chaîne (mono, 4000 Hz, crête à 1), puis affiche les écarts : spectre et pente, B1→B2, rapport B2/B1, durée des bruits, variabilité d'amplitude, niveau et timbre du bruit de fond, niveau, forme et timbre de l'intervalle systolique (souffle). `DOSSIER` reste hors du dépôt (licence TiHo) ; seuls les chiffres en sortent. Le script mesure ; il ne modifie aucun paramètre.
- Calage : `python tests/pcg_calibration_real.py --real DOSSIER --cmd target/release/vetsim-cli` reproduit les tableaux de `docs/VERIFICATION_PCG.md` (bibliothèque TiHo, 17/11/2026). La version 1.1.0 de `modules/auscultation.json` en découle : B1 en deux composantes (durée mesurée), bruit de fond sans aigus, souffle mitral au niveau mesuré pour chaque grade, site apex calé. La version 1.3.0 (22/12/2026) refait le gain de B2 des deux sites (`s2_gain` 3,1 → 6,8) sur le même rapport B2/B1 publié, après que le recalage du VG du 08/12/2026 eut divisé par deux l'amplitude de B2 (`docs/PROVENANCE.md`).

## Limites de validité
- Calage sur la bibliothèque TiHo (Hanovre) : trois enregistrements sans souffle et cinq de régurgitation mitrale, **un chien par grade** (`docs/VERIFICATION_PCG.md`). Licence CC BY-NC-ND 4.0 : aucun enregistrement n'est copié, redistribué ni embarqué ; seuls les chiffres mesurés sont utilisés.
- Le site « base » reprend un enregistrement que la bibliothèque décrit comme pris à l'apex gauche : attribution à revoir. Aucun enregistrement de souffle à la base.
- B1→B2 vaut 0,204 s à FC 90 depuis le recalage du VG du 08/12/2026, dans la cible de 0,15 à 0,25 s (0,26 s auparavant, contre 0,18 s mesuré sur 20 enregistrements : c'était l'écart le plus audible du module). Le rapport diastole/systole suit : 2,17 à FC 90 et 2,56 à FC 72, pour une cible > 1,8.
- Le dédoublement de B2 reste une valeur fixe (0,008 s + 0,030 s × inspiration) et non la chronologie du modèle : au-delà de 20 kg celui-ci ferme la valve pulmonaire avant l'aortique (B2 split −16 ms à 20 kg, −10 à 40 kg), l'inverse de la physiologie (`docs/PROVENANCE.md`, écarts non corrigés du 22/12/2026).
- Le garde-fou `t_ac ≥ t_mc + 0,7 ts` compense l'éjection trop courte de l'hémodynamique en régurgitation mitrale sévère. C'est une rustine documentée ; l'hémodynamique n'est pas corrigée dans le module audio.
- Les seuils de grade (10, 25, 50, 80, 120 mL/s) ne sont pas calibrés.
- Le préréglage de FC « repos » à 72/min est un réglage d'usage ; la valeur calibrée du chien sain est 87/min.
