# Architecture

```
modules/*.json ──► vetsim-core (Rust) ◄── vetsim-cli (tests de conformité)
 (schema/*.json)        │
                        ├── vetsim-ffi (UniFFI, API par messages JSON)
                        │        └── kmp-demo (Kotlin Multiplatform, Compose)
                        └── (option) vetsim-server (axum) pour Moodle / jeux en ligne
```

## Principes
1. **Le moteur ne connaît aucune maladie ni aucun médicament.** Il lit des modules JSON, tire une sévérité, applique des modificateurs de paramètres, simule. Les signes cliniques émergent des couplages.
2. **JSON déclaratif pour les paramètres, code pour les équations.** Un nouveau mécanisme (bloc AV, fibrillation atriale, diabète) passe par un *hook* Rust nommé et référencé par le module (`"engine_hook"`), jamais par un langage dans le JSON.
3. **Déterminisme et reproductibilité** : graine explicite, mêmes sorties sur toutes les plateformes.
4. **Noyau sans I/O** : compatible Android, iOS, wasm32. Le chargement des fichiers est fait par l'appelant (le CLI ou KMP) qui passe des chaînes JSON au noyau.
5. **Provenance obligatoire** : chaque module porte `evidence` (A à D), `refs` et des `targets` de validation rejouées par les tests.

## Modules du noyau (miroir des fichiers Python)
Le Rust est normatif ; le Python est une implémentation secondaire de contre-vérification.

| Rust (normatif) | Python (secondaire) | Rôle |
|---|---|---|
| `dsl` | `tests/dsl_ref.py` | interpréteur d'expressions |
| `modules` | `diseases.py`, `pkpd.py` | chargement, validation, application des effets, tirages |
| `patient` | `params.py`, `patient.py` | patient sain (allométrie), variabilité, état |
| `hemo` | `physio.py` (simulate_hemo) | boucle cardiovasculaire à 6 compartiments |
| `gas` | `physio.py` (stewart, gas_exchange…) | acide-base de Stewart, échanges gazeux |
| `engine` | `physio.py` (evaluate) | boucle baroréflexe, perfusion, lactate, rein |
| `pkpd` | `pkpd.py` | PK 2 compartiments + dépôt oral, effets, diurèse |
| `autonomic` | `autonomic.py` | tonus sympathique/vagal, RSA, nœud sinusal, VFC |
| `signals` | `signals.py` | ECG (gaussiennes), PCG |
| `calibrate` | `calibrate.py` | banc de cibles (option, en test) |

## Stabilité des interfaces
Le contrat CLI (`docs/CLI_CONTRACT.md`) et l'API JSON de KMP (`docs/KMP.md`) sont versionnés (`api_version`). Toute rupture incrémente la version majeure.

## Performance (09/12/2026)
Le coût d'un patient est celui de son état stationnaire : baroréflexe, orifice mitral dynamique et couplages de décompensation relancent la boucle cardiovasculaire des dizaines de fois (48 simulations de 22 battements pour une MMVD sévère). Toute optimisation doit rendre **les mêmes bits** ; aucune ne touche à l'ordre des opérations flottantes.

- **Second membre de l'ODE** (`hemo.rs`) : l'ouverture `tanh` de chaque valve est calculée une fois pour le débit antérograde et la fuite, l'échelle allométrique des orifices une fois par simulation, l'activation du VD est celle du VG quand leurs fenêtres de dépolarisation sont les mêmes. Battement par battement, la recherche du battement courant repart du rang précédent.
- **Intégrateur** (`ode.rs`) : les coefficients de la sortie dense ne sont calculés que pour les pas réellement échantillonnés (les deux derniers battements).
- **API** (`vetsim-api/src/memo.rs`) : `evaluate` est une fonction pure des paramètres ; les dernières évaluations sont gardées (clé : bits de tous les paramètres, 32 entrées, 16 Mo au plus). L'état, les signaux, le son, le cœur 3D et l'échographie d'un même patient ne coûtent plus qu'une évaluation.
- **Cohortes** (`par.rs`) : banc de calibration et Monte-Carlo répartis sur les cœurs hors wasm32, résultats rendus dans l'ordre des graines.
- **Tests** : les crates de calcul sont optimisées en profil dev (`Cargo.toml`), assertions de debug et contrôles de débordement conservés.

Vérifier une optimisation : compiler l'ancienne et la nouvelle version, puis comparer leurs sorties octet par octet avec `python3 tests/cross_platform.py --ref <ancien vetsim-cli> --cmd <nouveau>` et avec l'exemple `api_dump` (`cargo run --release -p vetsim-api --example api_dump > sortie.txt`, puis `cmp`), qui rejoue une session d'API complète et affiche le temps de chaque opération.
