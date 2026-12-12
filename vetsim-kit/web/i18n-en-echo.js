// Traductions anglaises (echo). Clés : chaînes françaises du code (gabarits : « {} » à la place des valeurs).
export default {
  dict: {
    // avertissement
    "Prototype d'échocardiographie virtuelle. La géométrie des cavités vient du modèle : volumes, paroi à volume myocardique constant, OG et OD observées, ouvertures valvulaires suivant les débits. Forme du cœur : cœur humain sain segmenté sur scanner (Rodero et al. 2021, Zenodo 10.5281/zenodo.4590294, CC BY 4.0), mis aux dimensions du modèle canin ; anatomie humaine faute de segmentation canine ouverte. Le thorax, l'orientation du cœur et l'acoustique sont schématiques (evidence D). Usage pédagogique uniquement.":
      'Virtual echocardiography prototype. Chamber geometry comes from the model: volumes, wall thickness at constant myocardial volume, observed LA and RA, valve openings following the flows. Heart shape: healthy human heart segmented from CT (Rodero et al. 2021, Zenodo 10.5281/zenodo.4590294, CC BY 4.0), scaled to the dimensions of the canine model; human anatomy for lack of an open canine segmentation. The thorax, the orientation of the heart and the acoustics are schematic (evidence D). For teaching use only.',

    // coupes de référence
    'Parasternale droite grand axe 4 cavités': 'Right parasternal long-axis four-chamber',
    'Parasternale droite grand axe, chambre de chasse': 'Right parasternal long-axis, LV outflow tract',
    'Parasternale droite petit axe (piliers)': 'Right parasternal short-axis (papillary muscles)',
    'Parasternale droite petit axe, base (Ao/OG)': 'Right parasternal short-axis, base (Ao/LA)',
    'Apicale gauche 4 cavités': 'Left apical four-chamber',
    'Parasternale droite petit axe, base (tronc pulmonaire)': 'Right parasternal short-axis, base (pulmonary artery)',

    // barre de commandes
    'Lecture ou pause (espace)': 'Play or pause (space)',
    'image précédente (←)': 'previous frame (←)',
    'image suivante (→)': 'next frame (→)',
    'Mode TM': 'M-mode',
    'Doppler': 'Doppler',
    'aucun': 'off',
    'couleur': 'colour',
    'pulsé (PW)': 'pulsed-wave (PW)',
    'continu (CW)': 'continuous-wave (CW)',
    'couleur + PW': 'colour + PW',
    'couleur + CW': 'colour + CW',
    'Inverser gauche-droite': 'Flip left-right',
    'Harmonique': 'Harmonic',

    // sonde
    'Sonde': 'Probe',
    'Fenêtre': 'Window',
    'Hémithorax droit': 'Right hemithorax',
    'Hémithorax gauche': 'Left hemithorax',
    'Hauteur sur la paroi (ventral ↔ dorsal)': 'Height on the chest wall (ventral ↔ dorsal)',
    'Position crânio-caudale': 'Craniocaudal position',
    'Angulation crânio-caudale': 'Craniocaudal angulation',
    'Angulation dorso-ventrale': 'Dorsoventral angulation',
    'Rotation (repère)': 'Rotation (index marker)',
    'Sonde = téléphone (gyroscope)': 'Probe = phone (gyroscope)',
    'Recalibrer': 'Recalibrate',
    'Sur un téléphone : ouvrir cette page, tenir le téléphone comme une sonde (bord supérieur vers le thorax) puis activer. Le point de contact reste réglé par les curseurs.':
      'On a phone: open this page, hold the phone like a probe (top edge towards the thorax), then enable. The contact point is still set with the sliders.',
    'Aide (place la sonde sur la coupe de référence) :': 'Help (places the probe on the standard view):',
    'permission refusée': 'permission denied',
    'Gyroscope arrêté.': 'Gyroscope stopped.',
    'Gyroscope actif : la pose actuelle sert de référence. Inclinez le téléphone pour orienter le faisceau.':
      'Gyroscope on: the current pose is the reference. Tilt the phone to steer the beam.',
    'Gyroscope indisponible : {} (page servie en HTTPS requise sur téléphone).':
      'Gyroscope unavailable: {} (on a phone the page must be served over HTTPS).',
    'Coupe la plus proche : <b>{}</b>, qualité {} % (plan à {}°, cible à {} cm du plan)':
      'Closest view: <b>{}</b>, quality {}% (plane {}° off, target {} cm from the plane)',
    'Aucune coupe de référence reconnue.': 'No standard view recognised.',
    'Axe du VG hors du plan : {}° (raccourcissement apparent ≈ {} %)': 'LV long axis out of plane: {}° (apparent foreshortening ≈ {}%)',
    'coupe transverse (vue caudale)': 'transverse (caudal view)',
    'vue latérale droite': 'right lateral view',

    // Doppler
    'Échelle couleur (Nyquist)': 'Colour scale (Nyquist)',
    'Filtre de paroi': 'Wall filter',
    'Échelle PW (Nyquist)': 'PW scale (Nyquist)',
    'Échelle CW': 'CW scale',
    'Boîte couleur : centre': 'Colour box: centre',
    'Boîte couleur : largeur': 'Colour box: width',
    'Boîte couleur : haut': 'Colour box: top',
    'Boîte couleur : bas': 'Colour box: bottom',
    "PW/CW : clic sur l'image (pendant la lecture, ou Maj + clic) pour placer la ligne et la porte. La limite de Nyquist dépend de la profondeur (fréquence de répétition maximale) : au-delà, repliement spectral.":
      'PW/CW: click on the image (during playback, or Shift + click) to place the cursor line and the sample volume. The Nyquist limit depends on depth (maximum pulse repetition frequency): beyond it, the spectrum aliases.',
    '{} · {} MHz · échelle ±{} m/s{} · m/s': '{} · {} MHz · scale ±{} m/s{} · m/s',
    ' (Nyquist max à {} cm : {} m/s)': ' (max Nyquist at {} cm: {} m/s)',
    'À la porte, maintenant : vitesse du sang {} m/s, angle faisceau/flux {}° → vitesse mesurée {} m/s (cos θ).':
      'At the sample volume, now: blood velocity {} m/s, beam-to-flow angle {}° → measured velocity {} m/s (cos θ).',
    "Porte hors d'un flux notable à cet instant.": 'Sample volume outside any significant flow at this instant.',

    // réglages
    'Réglages': 'Settings',
    'Fréquence': 'Frequency',
    'Profondeur': 'Depth',
    'Focale': 'Focus',
    'Gain': 'Gain',
    'Gamme dynamique': 'Dynamic range',
    'TGC proche': 'TGC near',
    'TGC milieu': 'TGC mid',
    'TGC loin': 'TGC far',

    // textes sur les images
    '{} lignes × {} échantillons, {} ms par image': '{} lines × {} samples, {} ms per frame',
    '{} MHz  ·  prof. {} cm  ·  gain {} dB  ·  GD {} dB': '{} MHz  ·  depth {} cm  ·  gain {} dB  ·  DR {} dB',
    'FC {}/min': 'HR {}/min',
    'Mode TM : 3 s par balayage': 'M-mode: 3 s per sweep',

    // mesures
    'Mesures (image figée)': 'Measurements (frozen image)',
    'Mesure': 'Measurement',
    'Effacer': 'Clear',
    'Masquer modèle': 'Hide model',
    'Comparer au modèle': 'Compare with model',
    "Mettre en pause, puis cliquer-glisser sur l'image (ou sur le TM) entre les deux bords à mesurer.":
      'Pause, then click and drag on the image (or on the M-mode trace) between the two borders to measure.',
    'Vous': 'You',
    'Modèle': 'Model',
    'E mitrale (Doppler)': 'Mitral E (Doppler)',
    'A mitrale (Doppler)': 'Mitral A (Doppler)',
    'Vmax aortique (Doppler)': 'Aortic Vmax (Doppler)',
    'Vmax pulmonaire (Doppler)': 'Pulmonary Vmax (Doppler)',
    'Vmax IM (Doppler)': 'MR Vmax (Doppler)',
    'Vmax IT (Doppler)': 'TR Vmax (Doppler)',
    'LVIDd (VG télédiastole)': 'LVIDd (LV end-diastole)',
    'LVIDs (VG télésystole)': 'LVIDs (LV end-systole)',
    'SIVd': 'IVSd',
    'PPVGd': 'LVPWd',
    'SIVs': 'IVSs',
    'PPVGs': 'LVPWs',
    'OG (petit axe, fermeture Ao)': 'LA (short axis, aortic valve closure)',
    'Ao (petit axe)': 'Ao (short axis)',
    'AP (tronc pulmonaire)': 'MPA (main pulmonary artery)',
    'Autre (sans étiquette)': 'Other (unlabelled)',
    'FR = {} %{}': 'FS = {}%{}',
    ' (modèle {} %)': ' (model {}%)',
    ' (modèle {})': ' (model {})',
    'OG/Ao = {}{}': 'LA/Ao = {}{}',
    'AP/Ao = {}{}': 'MPA/Ao = {}{}',
    "Modèle (coupe parfaite, moyenne de {} battements) : LVIDd {} cm, LVIDs {} cm, paroi {}/{} cm, Ao {} cm, OG {} cm (fermeture aortique), volume de l'OG {}–{} mL ({} mL/kg), FE {} %.":
      'Model (perfect view, mean of {} beats): LVIDd {} cm, LVIDs {} cm, wall {}/{} cm, Ao {} cm, LA {} cm (aortic valve closure), LA volume {}–{} mL ({} mL/kg), EF {}%.',
    'Doppler : E {} m/s, A {} m/s': 'Doppler: E {} m/s, A {} m/s',
    " (pas d'onde A)": ' (no A wave)',
    ', Vmax aortique {} m/s (ITV {} cm), pulmonaire {} m/s': ', aortic Vmax {} m/s (VTI {} cm), pulmonary {} m/s',
    ' (TA {} ms, TA/TE {})': ' (AT {} ms, AT/ET {})',
    ', tronc pulmonaire {} cm (AP/Ao {})': ', main pulmonary artery {} cm (MPA/Ao {})',
    ', IM {} m/s (EROA {} cm²)': ', MR {} m/s (EROA {} cm²)',
    ', IT {} m/s → PAPs estimée {} mmHg (modèle {})': ', TR {} m/s → estimated sPAP {} mmHg (model {})',
  },
  // règles pour les textes variables : [expression régulière, remplacement]
  rules: [
  ],
};
