// Traductions anglaises (data) : textes fournis par les modules de données (web/modules.json) et
// par le moteur Rust (libellés, signes émergents, mécanismes, causes de décès, journal
// d'anesthésie, messages d'erreur). Clés : chaînes françaises telles que le moteur les renvoie.
// Les modules et le moteur ne sont pas modifiés : ce fichier est le seul endroit où vit l'anglais.

// ------------------------------------------------------------------ correspondances exactes
const dict = {
  // ---- maladies (modules/diseases/*.json : name.fr)
  'Hypoadrénocorticisme (Addison)': "Hypoadrenocorticism (Addison's disease)",
  'Fibrillation atriale': 'Atrial fibrillation',
  'Bloc atrioventriculaire': 'Atrioventricular block',
  'Maladie rénale chronique (IRIS 1-4)': 'Chronic kidney disease (IRIS 1–4)',
  'Maladie valvulaire mitrale dégénérative (MMVD)': 'Myxomatous mitral valve disease (MMVD)',
  'Pneumonie': 'Pneumonia',
  'Hypertension pulmonaire pré-capillaire': 'Precapillary pulmonary hypertension',
  'Maladie du sinus': 'Sick sinus syndrome',
  'Extrasystoles ventriculaires': 'Ventricular premature complexes',

  // ---- stades (clés de severity.stages ; les stades ACVIM et IRIS gardent leur nom)
  'discret': 'mild',
  'modere': 'moderate',
  'crise': 'Addisonian crisis',
  'reponse_lente': 'slow ventricular response',
  'reponse_moderee': 'moderate ventricular response',
  'reponse_rapide': 'rapid ventricular response',
  'premier_degre': 'first-degree',
  'deuxieme_degre': 'second-degree',
  'troisieme_degre': 'third-degree',
  'IRIS1': 'IRIS 1',
  'IRIS2': 'IRIS 2',
  'IRIS3': 'IRIS 3',
  'IRIS4': 'IRIS 4',
  'legere': 'mild',
  'moderee': 'moderate',
  'severe': 'severe',
  'rares': 'rare',
  'frequentes': 'frequent',
  'tres_frequentes': 'very frequent',

  // ---- descriptions des maladies (description.fr)
  "De la forme discrète à la crise addisonienne : Na et Cl ↓ (même mécanisme), K ↑, hypovolémie (bvf ↓), vasodilatation, hypoglycémie possible. Azotémie prérénale et FC inappropriément basse émergent du moteur. Acidose métabolique (anions non mesurés retenus : hypoaldostéronisme, azotémie), calée le 20/11/2026 sur Chalifoux 2023 et Hall 2023.":
    "From the mild form to the Addisonian crisis: Na and Cl ↓ (same mechanism), K ↑, hypovolemia (bvf ↓), vasodilation, possible hypoglycemia. Prerenal azotemia and an inappropriately low HR emerge from the engine. Metabolic acidosis (retained unmeasured anions: hypoaldosteronism, azotemia), calibrated on 20/11/2026 against Chalifoux 2023 and Hall 2023.",
  "Activations atriales désorganisées (af = 1) ; la sévérité règle la période réfractaire du nœud AV, donc la réponse ventriculaire. FC et irrégularité émergent de la conduction (cachée) ; la perte de la contraction atriale abaisse le débit.":
    "Disorganized atrial activations (af = 1); severity sets the refractory period of the AV node, and therefore the ventricular response. HR and irregularity emerge from (concealed) conduction; the loss of atrial contraction lowers cardiac output.",
  "1er degré : délai nodal allongé ; 2e degré : période réfractaire nodale allongée (Wenckebach émergent) ; 3e degré : échec de la conduction infranodale, échappement ventriculaire (42/min, sourcé).":
    "First degree: prolonged nodal delay; second degree: prolonged nodal refractory period (emergent Wenckebach); third degree: failure of infranodal conduction, ventricular escape rhythm (42/min, sourced).",
  "Perte de néphrons exponentielle avec la sévérité (calée sur les bornes de créatininémie IRIS), acidose (xa), hyperphosphatémie, anémie, hypoalbuminémie, hyperkaliémie tardive, hypertension possible. Hypertension rénale (consigne du baroréflexe relevée de 30·s mmHg : PAS 154–157 en IRIS II–III contre 129, Pelander 2017 ; 156 contre 138, Sharkey 2009) ; coefficient néphronique recalé (2,4 → 2,0) avec l'axe cardio-rénal, mêmes créatininémies par stade (20/11/2026).":
    "Exponential nephron loss with severity (calibrated on the IRIS creatinine cut-offs), acidosis (xa), hyperphosphatemia, anemia, hypoalbuminemia, late hyperkalemia, possible hypertension. Renal hypertension (baroreflex set point raised by 30·s mmHg: SAP 154–157 in IRIS II–III versus 129, Pelander 2017; 156 versus 138, Sharkey 2009); nephron coefficient recalibrated (2.4 → 2.0) with the cardiorenal axis, same creatinine values per stage (20/11/2026).",
  "Stades ACVIM B1, B2, C, D. Régurgitation mitrale croissante, dilatation VG, rétention hydrosodée tardive, déséquilibre autonome (sympathique ↑, vagal ↓, baroréflexe ↓). Les signes (souffle, œdème, hypoxémie, tachycardie) émergent du moteur.":
    "ACVIM stages B1, B2, C, D. Increasing mitral regurgitation, LV dilation, late sodium and water retention, autonomic imbalance (sympathetic ↑, vagal ↓, baroreflex ↓). The signs (murmur, edema, hypoxemia, tachycardia) emerge from the engine.",
  "Altération des échanges (gradient alvéolo-artériel), léger hypermétabolisme, hyperventilation non hypoxique (récepteurs pulmonaires, inflammation) avec compensation rénale chlorée de l'alcalose respiratoire, tachycardie. Calée le 20/11/2026 sur Viitanen 2017 et Young 2022 (docs/VALIDATION_HORS_CALIBRAGE.tex). Respiration rapide et superficielle : FR ×(1 + 1,1s) à ventilation alvéolaire donnée (FR 43/min à A-a 31, Viitanen 2017 ; 41–50, Young 2022 ; 21/11/2026).":
    "Impaired gas exchange (alveolar–arterial gradient), mild hypermetabolism, non-hypoxic hyperventilation (pulmonary receptors, inflammation) with renal chloride compensation of the respiratory alkalosis, tachycardia. Calibrated on 20/11/2026 against Viitanen 2017 and Young 2022 (docs/VALIDATION_HORS_CALIBRAGE.tex). Rapid shallow breathing: RR ×(1 + 1.1s) at a given alveolar ventilation (RR 43/min at A-a 31, Viitanen 2017; 41–50, Young 2022; 21/11/2026).",
  "Bloc de sortie sino-atrial (pauses), bradycardie sinusale, foyers d'échappement déprimés.":
    "Sinoatrial exit block (pauses), sinus bradycardia, depressed escape foci.",
  "Foyer ectopique ventriculaire (Poisson) ; battement prématuré à QRS large, VES réduit (déficit de pouls), conduction rétrograde dans le nœud AV.":
    "Ventricular ectopic focus (Poisson); premature beat with a wide QRS, reduced stroke volume (pulse deficit), retrograde conduction into the AV node.",

  // ---- motifs de consultation (presentation.owner_complaint.fr)
  'abattement': 'lethargy',
  'vomissements intermittents': 'intermittent vomiting',
  'tremblements': 'tremors',
  'collapsus': 'collapse',
  "intolérance à l'effort": 'exercise intolerance',
  'toux': 'cough',
  'rythme irrégulier perçu': 'irregular heartbeat noticed',
  'syncope': 'syncope',
  'faiblesse': 'weakness',
  'polyuro-polydipsie': 'polyuria and polydipsia',
  'perte de poids': 'weight loss',
  'vomissements': 'vomiting',
  'toux nocturne': 'nocturnal cough',
  'souffle découvert fortuitement': 'incidentally detected murmur',
  'dyspnée': 'dyspnea',
  'fièvre': 'fever',
  'léthargie': 'lethargy',
  'souvent asymptomatique': 'often asymptomatic',
  'syncope (formes sévères)': 'syncope (severe forms)',

  // ---- examens (presentation.exams)
  'ionogramme (Na:K)': 'electrolytes (Na:K)',
  'test de stimulation ACTH': 'ACTH stimulation test',
  'ECG': 'ECG',
  'glycémie': 'blood glucose',
  'Holter': 'Holter monitoring',
  'échocardiographie': 'echocardiography',
  "test à l'atropine": 'atropine response test',
  'biochimie': 'serum biochemistry',
  'urines (DU, UPC)': 'urinalysis (USG, UPC)',
  'pression artérielle': 'arterial blood pressure',
  'échographie rénale': 'renal ultrasonography',
  'SDMA': 'SDMA',
  'auscultation': 'auscultation',
  'radiographie thoracique': 'thoracic radiography',
  'NT-proBNP': 'NT-proBNP',
  'gaz du sang': 'blood gas analysis',
  'SpO2': 'SpO2',
  'troponine': 'troponin',

  // ---- médicaments (modules/drugs/*.json) et agents d'anesthésie (name.fr)
  'Atropine': 'Atropine',
  'Bêtabloquant (générique)': 'Beta-blocker (generic)',
  'Furosémide': 'Furosemide',
  'Opioïde (générique)': 'Opioid (generic)',
  'Pimobendane': 'Pimobendan',
  'Acépromazine': 'Acepromazine',
  'Alfaxalone': 'Alfaxalone',
  'Atipamézole': 'Atipamezole',
  'Bupivacaïne (bloc locorégional)': 'Bupivacaine (locoregional block)',
  'Dexmédétomidine': 'Dexmedetomidine',
  'Fentanyl': 'Fentanyl',
  'Kétamine': 'Ketamine',
  'Lidocaïne': 'Lidocaine',
  'Méthadone': 'Methadone',
  'Midazolam': 'Midazolam',
  'Naloxone': 'Naloxone',
  'Propofol': 'Propofol',
  'Isoflurane': 'Isoflurane',
  'Sévoflurane': 'Sevoflurane',
  "Constantes du modèle d'anesthésie": 'Anesthesia model constants',

  // ---- scénarios chirurgicaux (procedures : name.fr, steps[].label.fr, territories)
  'Orchiectomie (chien)': 'Orchiectomy (male dog)',
  'Ovariohystérectomie (chienne)': 'Ovariohysterectomy (bitch)',
  'Incision prescrotale': 'Prescrotal incision',
  'Ligature du premier cordon spermatique': 'Ligation of the first spermatic cord',
  'Ligature du second cordon spermatique': 'Ligation of the second spermatic cord',
  'Fermeture': 'Closure',
  'Incision cutanée et de la ligne blanche': 'Skin and linea alba incision',
  'Extériorisation de la corne utérine': 'Exteriorization of the uterine horn',
  'Rupture du ligament suspenseur et ligature du pédicule ovarien': 'Breaking of the suspensory ligament and ligation of the ovarian pedicle',
  'Second pédicule ovarien': 'Second ovarian pedicle',
  'Ligature du col utérin': 'Ligation of the uterine cervix',
  'Fermeture de la paroi et de la peau': 'Closure of the abdominal wall and skin',
  'scrotum': 'scrotum',
  'spermatic_cord': 'spermatic cord',
  'abdominal_wall': 'abdominal wall',
  'viscera': 'viscera',
  'skin': 'skin',

  // ---- blocs du modèle (crates/vetsim-core/src/blocks.rs : label_fr)
  'Patient (poids, allométrie)': 'Patient (body weight, allometry)',
  'Système autonome, baroréflexe et conduction': 'Autonomic nervous system, baroreflex and conduction',
  'Ventricule gauche': 'Left ventricle',
  'Ventricule droit': 'Right ventricle',
  'Valves': 'Valves',
  'Circulation systémique': 'Systemic circulation',
  'Circulation pulmonaire et OG': 'Pulmonary circulation and LA',
  'Volémie': 'Blood volume',
  'Ventilation et échanges gazeux': 'Ventilation and gas exchange',
  "Transport de l'O₂ (Hb)": 'O₂ transport (Hb)',
  'Acide-base (Stewart)': 'Acid–base (Stewart)',
  'Métabolisme et lactate': 'Metabolism and lactate',
  'Rein (DFG, clairance)': 'Kidney (GFR, clearance)',
  'Foie (clairance)': 'Liver (clearance)',
  'Thermorégulation': 'Thermoregulation',
  'Pupille': 'Pupil',
  'Digestif et sécrétions': 'Gastrointestinal tract and secretions',
  'Système nerveux central': 'Central nervous system',

  // ---- mécanismes de décompensation (vetsim-api : mechanism_label_fr)
  'dépression myocardique et vasoplégie par acidémie': 'myocardial depression and vasoplegia due to acidemia',
  'dépression myocardique par hypoxie tissulaire': 'myocardial depression due to tissue hypoxia',
  'ischémie myocardique (pression de perfusion coronaire basse)': 'myocardial ischemia (low coronary perfusion pressure)',
  'faiblesse des muscles respiratoires (hypokaliémie)': 'respiratory muscle weakness (hypokalemia)',
  "arrêt atrial hyperkaliémique (pas d'onde P ni de contraction atriale)": 'hyperkalemic atrial standstill (no P wave and no atrial contraction)',
  'trouble de conduction (FC ventriculaire inférieure à la FC sinusale)': 'conduction disturbance (ventricular rate lower than the sinus rate)',
  "métabolisme anaérobie (extraction d'O₂ élevée, lactate)": 'anaerobic metabolism (high O₂ extraction, lactate)',
  'œdème pulmonaire (POG élevée)': 'pulmonary edema (high LAP)',
  'hypoperfusion rénale (PAM basse)': 'renal hypoperfusion (low MAP)',
  'baroréflexe épuisé (tonus sympathique maximal)': 'baroreflex exhausted (maximal sympathetic tone)',
  'mécanisme': 'mechanism',

  // ---- causes de décès (vetsim-api : death_label_fr)
  'arrêt cardiaque (FC sous le seuil de pompe)': 'cardiac arrest (HR below the pump threshold)',
  'effondrement circulatoire (débit cardiaque effondré)': 'circulatory collapse (cardiac output collapsed)',
  'choc irréversible (PAM sous le seuil de perfusion)': 'irreversible shock (MAP below the perfusion threshold)',
  "dette d'oxygène (consommation d'O₂ supérieure à l'apport)": 'oxygen debt (O₂ consumption exceeds delivery)',
  'aucun état stationnaire viable': 'no viable steady state',
  'spirale de décompensation non résolue': 'unresolved decompensation spiral',
  'décès': 'death',

  // ---- signes émergents (vetsim-api : emergent_signs, label_fr et source) et souffles
  'aucun': 'none',
  'holosystolique apexien gauche': 'left apical holosystolic',
  'diastolique basal gauche': 'left basilar diastolic',
  'signals.py : souffle si débit régurgitant > 3 mL/s ; grade heuristique (à calibrer)': 'signals.py: murmur if regurgitant flow > 3 mL/s; heuristic grade (to be calibrated)',
  'bruit de galop (B3)': 'gallop sound (S3)',
  'signals.py : B3 si POG > 15 mmHg et remplissage rapide': 'signals.py: S3 if LAP > 15 mmHg and rapid filling',
  'œdème pulmonaire probable (POG élevée)': 'probable pulmonary edema (high LAP)',
  'MSD Vet Manual (modules/diseases/mmvd.json) : œdème si POG > ~20 mmHg': 'MSD Vet Manual (modules/diseases/mmvd.json): edema if LAP > ~20 mmHg',
  "rapport Na:K bas (évocateur d'hypoadrénocorticisme)": 'low Na:K ratio (suggestive of hypoadrenocorticism)',
  'MSD Vet Manual (modules/diseases/addison.json) : Na:K < 27': 'MSD Vet Manual (modules/diseases/addison.json): Na:K < 27',
  'azotémie (créatininémie ≥ stade IRIS 2)': 'azotemia (serum creatinine ≥ IRIS stage 2)',
  'IRIS (modules/diseases/ckd.json) : stade 2 dès 125 µmol/L': 'IRIS (modules/diseases/ckd.json): stage 2 from 125 µmol/L',
  "hyperkaliémie avec modifications de l'ECG (T ample)": 'hyperkalemia with ECG changes (tall T wave)',
  "signals.py : effets de K+ sur l'ECG au-delà de 5,5 mmol/L": 'signals.py: effects of K+ on the ECG above 5.5 mmol/L',

  // ---- avertissements et notes joints aux réponses du moteur
  "Usage pédagogique uniquement : ne jamais utiliser pour décider d'une dose ou d'un traitement réel.": 'For teaching purposes only: never use it to decide on a real dose or treatment.',
  'hors du domaine validé (furosémide seul, ≤ 14 j, sans levier alimentaire, charge de K ni IEC)': 'outside the validated domain (furosemide alone, ≤ 14 days, no dietary intervention, K load or ACE inhibitor)',
  'rein dynamique (bilans Na, K, RAAS) ; usage pédagogique uniquement': 'dynamic kidney (Na and K balances, RAAS); for teaching purposes only',
  'Amplitudes de variabilité intra-individuelle non calées (placeholders, preuve D). Usage pédagogique uniquement.': 'Within-individual variability amplitudes not calibrated (placeholders, evidence D). For teaching purposes only.',
  "séquence de conduction, ondes de l'ECG, activations, volumes, pressions et débits du modèle ; géométrie schématique ; usage pédagogique uniquement": 'conduction sequence, ECG waves, activations, volumes, pressures and flows from the model; schematic geometry; for teaching purposes only',
  'géométrie tirée des volumes du modèle ; OG et OD observées (sans rétroaction) ; scène et acoustique schématiques (evidence D) ; usage pédagogique uniquement': 'geometry derived from the model volumes; LA and RA observed (no feedback); schematic scene and acoustics (evidence D); for teaching purposes only',
  "pressions simulées battement par battement sur la séquence de conduction de l'ECG": 'pressures simulated beat by beat on the conduction sequence of the ECG',

  // ---- journal d'anesthésie (vetsim-core : anesthesia, libellés fixes)
  'circuit filtre': 'circle (rebreathing) circuit',
  'circuit sans réinhalation': 'non-rebreathing circuit',
  'intubation': 'intubation',
  'extubation': 'extubation',
  'ventilation spontanée': 'spontaneous ventilation',
  'oxygène au masque': 'oxygen by mask',
  "arrêt de l'oxygène au masque": 'mask oxygen stopped',
  'fin de chirurgie': 'end of surgery',
  'réchauffement actif': 'active warming',
  'arrêt du réchauffement': 'warming stopped',
  'décès : arrêt hypoxique': 'death: hypoxic arrest',
  'décès : choc irréversible': 'death: irreversible shock',

  // ---- erreurs du moteur que l'interface peut provoquer (messages fixes)
  'intubation impossible : déglutition présente (plan trop léger)': 'intubation impossible: swallowing reflex present (plane too light)',
  'ventilation contrôlée impossible sans intubation': 'controlled ventilation impossible without intubation',
  'aucun scénario chargé': 'no surgical scenario loaded',
  "modules d'anesthésie non chargés": 'anesthesia modules not loaded',
  'aucun module chargé (appeler loadModules)': 'no module loaded (call loadModules)',
  'module echo non chargé': 'echo module not loaded',
  'module « renal » non chargé (loadModules)': '“renal” module not loaded (loadModules)',
  'configuration « variation » non chargée (loadModules)': '“variation” configuration not loaded (loadModules)',
  'configuration auscultation non chargée (clé « auscultation » de loadModules)': 'auscultation configuration not loaded (“auscultation” key of loadModules)',
  'texture naturelle demandée mais groupe « texture » absent': 'natural texture requested but the “texture” group is missing',
  'aucun battement': 'no beat',
  'aucun battement complet dans la fenêtre': 'no complete beat in the window',
  'réponse heart illisible': 'unreadable heart response',
  'identifiant de maladie requis': 'disease identifier required',
  'donner « stage » ou « severity », pas les deux': 'give “stage” or “severity”, not both',
  'donner « doses » + « at_h » OU « conc »/« D »/« U », pas les deux': 'give “doses” + “at_h” OR “conc”/“D”/“U”, not both',
  "instant d'examen (h) requis, entre 0 et 60 jours": 'examination time (h) required, between 0 and 60 days',
  'FC entre 20 et 300 /min attendue': 'HR between 20 and 300 /min expected',
  'au plus 2000 instants': 'at most 2000 time points',
  'au plus 400 instants': 'at most 400 time points',
  'instant entre 0 et t_end_h': 'time between 0 and t_end_h',
  'au plus 60 jours': 'at most 60 days',
  "tableau d'instants (h) requis": 'array of time points (h) required',
  'instant entre 0 et 1 an': 'time between 0 and 1 year',
  'instants strictement croissants requis': 'strictly increasing time points required',
  'entre 1 et 500 trajectoires': 'between 1 and 500 trajectories',
  "au plus 20 000 évaluations (n × nombre d'instants)": 'at most 20,000 evaluations (n × number of time points)',
  'facteur entre 0 et 5': 'factor between 0 and 5',
  'sévérité par jour entre −1 et 1': 'severity per day between −1 and 1',
  'valeurs finies': 'finite values',
  'durée entre 1 et 60 s': 'duration between 1 and 60 s',
  'durée entre 1 et 30 s': 'duration between 1 and 30 s',
  'durée entre 0,5 et 300 s': 'duration between 0.5 and 300 s',
  'fréquence entre 1000 et 48000 Hz': 'sampling rate between 1000 and 48000 Hz',
  'fréquence entre 20 et 500 Hz': 'sampling rate between 20 and 500 Hz',
  'fréquence ECG entre 50 et 2000 Hz': 'ECG sampling rate between 50 and 2000 Hz',
  'tableau de doses requis': 'array of doses required',
  'au plus 500 administrations': 'at most 500 administrations',
  '« iv », « po » ou « im » (« sc ») attendu': '“iv”, “po” or “im” (“sc”) expected',
  'D ou U non fini': 'D or U is not finite',
  'D/U fournis mais aucun module diurétique chargé': 'D/U given but no diuretic module loaded',
  'objet JSON attendu': 'JSON object expected',
  'objet attendu': 'object expected',
  'nombre attendu': 'number expected',
  'nombre attendu (mg/L)': 'number expected (mg/L)',
  'nombre > 0 attendu': 'number > 0 expected',
  'nombre requis': 'number required',
  'entier ≥ 0 attendu': 'integer ≥ 0 expected',
  'entier requis': 'integer required',
  'booléen attendu': 'boolean expected',
  'booléen ou objet attendu': 'boolean or object expected',
  'chaîne attendue': 'string expected',
  'chaîne requise': 'string required',
  'tableau attendu': 'array expected',
  'identifiant requis': 'identifier required',
  'objet {médicament: mg/L} attendu': 'object {drug: mg/L} expected',
};

// ------------------------------------------------------------------ identifiants du moteur
// Causes de décès (Error::NonViable::cause et journal d'anesthésie « décès : {cause} »).
const CAUSES = {
  cardiac_arrest: 'cardiac arrest', circulatory_collapse: 'circulatory collapse',
  irreversible_shock: 'irreversible shock', oxygen_debt: 'oxygen debt',
  no_steady_state: 'no viable steady state', vicious_circle: 'unresolved decompensation spiral',
  hypoxic_arrest: 'hypoxic arrest',
};
// Grandeurs de « {what} invalide : {x} » (actions d'anesthésie).
const WHAT = {
  'dose': 'dose', 'débit': 'rate', 'réglage': 'setting', 'débit de gaz frais': 'fresh gas flow',
  'fréquence': 'respiratory rate', 'volume courant': 'tidal volume', 'intensité': 'intensity',
  'durée': 'duration', 'volume': 'volume',
};
const NUM = '(-?[\\d.]+(?:e[-+]?\\d+)?|NaN|-?inf)';
const re = (src) => new RegExp('^' + src.replace(/<n>/g, NUM) + '$');

/** Traduction d'un fragment par ce dictionnaire (messages composés : chemin, liste, préfixe). */
function tr(s) {
  if (Object.prototype.hasOwnProperty.call(dict, s)) return dict[s];
  for (const [r, rep] of rules) if (r.test(s)) return s.replace(r, rep);
  if (globalThis.__i18nMissing) globalThis.__i18nMissing.add(s);
  return s;
}
const terr = (x) => (Object.prototype.hasOwnProperty.call(dict, x) ? dict[x] : x.replace(/_/g, ' '));

// ------------------------------------------------------------------ textes à parties variables
// [expression régulière, remplacement] ; la première règle qui convient est appliquée.
const rules = [
  // ---- stades ACVIM (inchangés ; en règle pour ne pas masquer une clé « C » ou « D » d'un autre dictionnaire)
  [/^(B1|B2|C|D)$/, '$1'],

  // ---- signe émergent : « souffle holosystolique apexien gauche grade 3/6 »
  [/^souffle (.+) grade (\d)\/6$/, (_, l, g) => `${tr(l)} murmur, grade ${g}/6`],

  // ---- journal d'anesthésie (les agents et les territoires y figurent par leur identifiant)
  [re('(\\w+) <n> mg/kg (IV|IM|SC)'), '$1 $2 mg/kg $3'],
  [re('(\\w+) perfusion <n> mg/kg/h'), '$1 infusion $2 mg/kg/h'],
  [re('vaporisateur (\\w+) <n> %'), '$1 vaporizer $2%'],
  [re('gaz frais <n> L/min'), 'fresh gas $1 L/min'],
  [re('ventilation contrôlée <n>/min, <n> mL/kg'), 'controlled ventilation $1/min, $2 mL/kg'],
  [re('stimulus <n> \\((\\w+), <n> s\\)'), (_, i, t, d) => `stimulus ${i} (${terr(t)}, ${d} s)`],
  [/^chirurgie : (.+)$/, (_, l) => `surgery: ${tr(l)}`],
  [/^bloc locorégional (\w+) \((\w+)\)$/, (_, a, t) => `locoregional block ${a} (${terr(t)})`],
  [re('cristalloïde <n> mL/kg/h'), 'crystalloid $1 mL/kg/h'],
  [re('bolus de cristalloïde <n> mL/kg'), 'crystalloid bolus $1 mL/kg'],
  [re('hémorragie <n> mL/kg'), 'hemorrhage $1 mL/kg'],
  [/^décès : (\w+)$/, (_, c) => `death: ${CAUSES[c] || c}`],

  // ---- erreurs du moteur (vetsim-core : Error ; vetsim-api : ApiError)
  [/^entrée invalide : (.+)$/s, (_, m) => `invalid input: ${tr(m)}`],
  [/^patient décédé : (.+)$/, (_, l) => `patient deceased: ${tr(l)}`],
  [/^patient non viable : (\w+)$/, (_, c) => `non-viable patient: ${CAUSES[c] || c}`],
  [/^intégration hémodynamique : (.+)$/, (_, m) => `hemodynamic integration: ${tr(m)}`],
  [re('pas trop petit à t = <n>'), 'step size too small at t = $1'],
  [re('état non fini à t = <n>'), 'non-finite state at t = $1'],
  [re('nombre maximal de pas atteint à t = <n>'), 'maximum number of steps reached at t = $1'],
  [re('poids corporel invalide : <n> kg \\(doit être fini et > 0\\)'), 'invalid body weight: $1 kg (must be finite and > 0)'],
  [re('sévérité invalide : <n> \\(doit être dans \\[0, 1\\]\\)'), 'invalid severity: $1 (must be within [0, 1])'],
  [/^maladie inconnue « (.*) »$/, 'unknown disease “$1”'],
  [/^maladie « (.*) » : stade inconnu « (.*) »$/, 'disease “$1”: unknown stage “$2”'],
  [/^médicament inconnu « (.*) »$/, 'unknown drug “$1”'],
  [/^patient inconnu « (.*) »$/, 'unknown patient “$1”'],
  [/^session inconnue « (.*) »$/, 'unknown session “$1”'],
  [/^scénario inconnu « (.*) »$/, 'unknown surgical scenario “$1”'],
  [/^événement inconnu « (.*) »$/, 'unknown event “$1”'],
  [/^opération inconnue « (.*) »$/, 'unknown operation “$1”'],
  [/^variable inconnue « (.*) »$/, 'unknown variable “$1”'],
  [/^site d'auscultation inconnu « (.*) »$/, 'unknown auscultation site “$1”'],
  [/^voie « (.*) » \(iv, im, sc\)$/, 'route “$1” (iv, im, sc)'],
  [/^circuit « (.*) »$/, 'circuit “$1”'],
  [/^mode « (.*) »$/, 'mode “$1”'],
  [/^(.+) : tirage « (.*) » : probabilité (\S+) hors de \[0, 1\]$/, '$1: draw “$2”: probability $3 outside [0, 1]'],
  [/^(.+) : pas de solution dans \[(\S+), (\S+)\] \((.+)\)$/, '$1: no solution in [$2, $3] ($4)'],
  [/^(.+) : JSON illisible \((.*)\)$/s, '$1: unreadable JSON ($2)'],
  [/^(dose|débit|réglage|débit de gaz frais|fréquence|volume courant|intensité|durée|volume) invalide : (\S+)$/, (_, w, x) => `invalid ${WHAT[w]}: ${x}`],
  [re("durée d'injection <n> s"), 'injection duration $1 s'],
  [/^voie (IM|SC) non décrite pour (\w+)(?: \(ka_im_per_h absent\))?$/, '$1 route not described for $2'],
  [re('temps opératoire <n> inconnu'), 'unknown surgical step $1'],
  [/^(\w+) : pas d'usage locorégional décrit$/, '$1: no locoregional use described'],
  [re('pas <n> s invalide \\(0–60 s\\)'), 'invalid time step $1 s (0–60 s)'],
  [re('pas <n> h invalide'), 'invalid time step $1 h'],
  [re('instant <n> h invalide \\(≥ 0\\)'), 'invalid time $1 h (≥ 0)'],
  [re('horizon <n> h invalide'), 'invalid horizon $1 h'],
  [/^dose de (\w+) invalide : (\S+) mg\/kg$/, 'invalid dose of $1: $2 mg/kg'],
  [/^concentration de (\w+) non finie$/, 'non-finite concentration of $1'],
  [/^(\w+) non fini$/, '$1 is not finite'],
  [re('débit cardiaque <n> L/min ≤ 0'), 'cardiac output $1 L/min ≤ 0'],
  [re('FC <n> /min'), 'HR $1 /min'],
  [re('FC <n> hors du domaine simulable'), 'HR $1 outside the simulable range'],
  [/^échantillonnage incomplet \((\d+\/\d+)\)$/, 'incomplete sampling ($1)'],
  [/^options PCG invalides \(fs (\S+), durée (\S+), f_resp (\S+)\)$/, 'invalid PCG options (fs $1, duration $2, f_resp $3)'],
  [re("inhibition de l'enzyme de conversion <n> hors de 0–1"), 'ACE inhibition $1 outside 0–1'],
  [re('(\\w+) <n> hors de 0–5'), '$1 $2 outside 0–5'],
  [/^(\d+) pas : au plus 20 000 \(augmenter dt_h\)$/, '$1 steps: at most 20,000 (increase dt_h)'],

  // ---- messages composés par engine.js et les workers : « /chemin message », « a ; b »
  [/^(\/[\w/.-]+) (.+)$/s, (_, p, m) => `${p} ${tr(m)}`],
  [/^(.+?) ; (\/.+)$/s, (_, a, b) => `${tr(a)}; ${tr(b)}`],
];

export default { dict, rules };
