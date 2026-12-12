// Traductions anglaises (misc). Clés : chaînes françaises du code (gabarits : « {} » à la place des valeurs).
// Fichiers couverts : charts.js, heart.js, engine.js, engine-worker.js, mc-worker.js.
export default {
  dict: {
    // ---- charts.js : instants de traitement (jour, heure)
    'J{} {} h': 'D{} {} h',
    'J{}': 'D{}',

    // ---- heart.js : phases mécaniques du cœur gauche
    'Contraction isovolumique': 'Isovolumic contraction',
    'Éjection': 'Ejection',
    'Relaxation isovolumique': 'Isovolumic relaxation',
    'Remplissage passif (E)': 'Passive filling (E)',
    'Systole atriale (A)': 'Atrial systole (A)',
    'Diastole, valves fermées': 'Diastole, valves closed',
    // gros vaisseaux et cavités (abréviations)
    'VCS': 'CrVC',
    'VP': 'PV',
    'Ao': 'Ao',
    'AP': 'PA',
    'OD': 'RA',
    'OG': 'LA',
    'VD': 'RV',
    'VG': 'LV',
    // valves
    'Tricuspide': 'Tricuspid',
    'Pulmonaire': 'Pulmonic',
    'Aortique': 'Aortic',
    'Mitrale': 'Mitral',
    'Mitral': 'Mitral',
    // origine des battements et devenir des influx
    'Battement sinusal conduit': 'Conducted sinus beat',
    'Échappement jonctionnel': 'Junctional escape beat',
    'Échappement ventriculaire': 'Ventricular escape beat',
    'Extrasystole ventriculaire': 'Ventricular premature complex',
    'conduit': 'conducted',
    'bloqué au nœud AV (période réfractaire)': 'blocked at the AV node (refractory period)',
    'bloqué dans le nœud AV (conduction cachée)': 'blocked within the AV node (concealed conduction)',
    'bloqué : influx précédent encore dans le His-Purkinje': 'blocked: previous impulse still in the His-Purkinje system',
    'bloqué sous le His (bloc infranodal)': 'blocked below the His bundle (infranodal block)',
    'arrivé aux ventricules réfractaires': 'reached refractory ventricles',
    // barre de lecture
    'Lecture ou pause (espace)': 'Play or pause (space bar)',
    'Instant': 'Time',
    'Vitesse': 'Speed',
    'Battement précédent (←)': 'Previous beat (←)',
    'Battement suivant (→)': 'Next beat (→)',
    '⟨ battement': '⟨ beat',
    'battement ⟩': 'beat ⟩',
    // scène
    'Électrique': 'Electrical',
    'Mécanique': 'Mechanical',
    'Schéma animé du cœur : cavités, valves, gros vaisseaux et tissu de conduction': 'Animated diagram of the heart: chambers, valves, great vessels and conduction tissue',
    'Phases du cœur gauche': 'Phases of the left heart',
    'nœud sinusal': 'sinus node',
    'nœud AV': 'AV node',
    'Régurgitation mitrale': 'Mitral regurgitation',
    'Myocarde dépolarisé': 'Depolarized myocardium',
    'Paroi active (épaissie)': 'Active wall (thickened)',
    'Tissu de conduction': 'Conduction tissue',
    'Débit antérograde': 'Forward flow',
    'Régurgitation, blocage, foyer': 'Regurgitation, block, ectopic focus',
    // tracés synchronisés
    'ECG, dérivation II': 'ECG, lead II',
    'Activation mécanique': 'Mechanical activation',
    'Pressions (mmHg)': 'Pressures (mmHg)',
    'Débits valvulaires (mL/s)': 'Valve flows (mL/s)',
    'Volumes ventriculaires (mL)': 'Ventricular volumes (mL)',
    'Ventricules (élastance active)': 'Ventricles (active elastance)',
    'Oreillettes': 'Atria',
    'Aorte': 'Aorta',
    '< 0 : régurgitation': '< 0: regurgitation',
    // puces d'état
    'Conduit depuis les oreillettes fibrillantes': 'Conducted from the fibrillating atria',
    'influx au nœud AV : {}{}': 'impulse at the AV node: {}{}',
    'décharge sinusale bloquée à la sortie': 'sinus discharge blocked at exit (sinoatrial exit block)',
    'oreillettes en fibrillation': 'atria in fibrillation',
    'aucune activation atriale (arrêt atrial)': 'no atrial activation (atrial standstill)',
    ' + régurgitation mitrale': ' + mitral regurgitation',
    '{}{} · VG {} mL · PVG {} / POG {} / PAo {} mmHg': '{}{} · LV {} mL · LVP {} / LAP {} / AoP {} mmHg',
    "Tout ce qui est animé vient du moteur : séquence de conduction et devenir de chaque influx au nœud AV, bornes des ondes P, QRS et T de l'ECG, activation mécanique, volumes, pressions et débits simulés battement par battement. Conventions du modèle : l'influx atteint le nœud AV après la conduction intra-atriale (PA) ; la mécanique ventriculaire démarre au début du QRS + délai électromécanique ; la repolarisation atriale suit l'onde Ta de l'ECG. Géométrie et trajets schématiques ; ventricules à l'échelle de la racine cubique du volume, oreillettes amplifiées (leur volume inclut les veines). Clavier : espace (lecture), ← → (battement). Usage pédagogique uniquement.":
      'Everything that is animated comes from the engine: the conduction sequence and the fate of each impulse at the AV node, the onset and end of the P, QRS and T waves of the ECG, mechanical activation, and the volumes, pressures and flows simulated beat by beat. Model conventions: the impulse reaches the AV node after intra-atrial conduction (PA); ventricular mechanics start at QRS onset + electromechanical delay; atrial repolarization follows the Ta wave of the ECG. Geometry and pathways are schematic; ventricles are scaled to the cube root of volume, atria are amplified (their volume includes the veins). Keyboard: space bar (play), ← → (beat). For teaching purposes only.',

    // ---- engine.js, engine-worker.js, mc-worker.js : messages produits hors du moteur
    'échec du calcul en arrière-plan': 'background computation failed',
  },
  // règles pour les textes variables : [expression régulière, remplacement]
  rules: [
    // engine-worker.js (le worker ne connaît pas la langue : message traduit sur le fil principal)
    [/^méthode inconnue « (.*) »$/, 'unknown method “$1”'],
  ],
};
