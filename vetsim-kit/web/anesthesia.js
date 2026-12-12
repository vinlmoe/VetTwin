// Onglet « Anesthésie » de VetTwins : session en temps réel de la prémédication au réveil.
// Le moteur (WebAssembly) porte toute la physiologie ; ce fichier n'affiche que ses sorties et
// lui transmet les actions. Usage pédagogique uniquement.
import { COLORS, timeChart, setup } from './charts.js';
import { decodeWav as decodeWavFile } from './engine.js';
import { t, T, tx, DEC, EN } from './i18n.js';

const fmt = (v, d = 0) => (v === undefined || v === null || Number.isNaN(v) ? '—' : Number(v).toFixed(d).replace('.', DEC));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clock = (t) => { const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:${String(s).padStart(2, '0')}`; };

const PLANE_FR = { awake: t('vigile'), sedated: t('sédation'), light: t('plan léger'), surgical: t('plan chirurgical'), deep: t('plan profond'), excessive: t('surdosage') };
const ALARM_FR = {
  hypotension: t('Hypotension (PAM < 60)'), hypertension: t('Hypertension'), bradycardia: t('Bradycardie'), tachycardia: t('Tachycardie'),
  desaturation: t('Désaturation (SpO₂ < 90 %)'), apnea: t('Apnée'), hypercapnia: t('Hypercapnie (PaCO₂ > 60)'), hypothermia: t('Hypothermie (< 36 °C)'),
  movement: t('Mouvement'), cardiac_arrest: t('Arrêt cardiorespiratoire'), tissue_hypoxia: t('Hypoxie tissulaire (dette d\u2019O₂)'),
};
const DEATH_FR = {
  cardiac_arrest: t('arrêt cardiaque'), circulatory_collapse: t('effondrement circulatoire'), irreversible_shock: t('choc irréversible'),
  oxygen_debt: t("dette d'oxygène"), hypoxic_arrest: t('arrêt cardiaque hypoxique'), no_steady_state: t('aucun état viable'), vicious_circle: t('spirale de décompensation'),
};
const CLASS_FR = {
  alpha2_agonist: t('α2-agoniste'), phenothiazine: t('phénothiazine'), benzodiazepine: t('benzodiazépine'), opioid: t('opioïde'),
  hypnotic: t('hypnotique'), dissociative: t('dissociatif'), local_anesthetic: t('anesthésique local'), antagonist: t('antagoniste'),
};
const MS_FR = [['loc', t('Perte de conscience')], ['intubation', t('Intubation')], ['vaporizer_off', t('Arrêt du vaporisateur')],
  ['swallowing', t('Retour de la déglutition')], ['extubation', t('Extubation')], ['head_lift', t('Relevé de la tête')], ['sternal', t('Décubitus sternal')]];

const A = {
  list: null, session: null, key: null, hist: [], snap: null, waves: null, running: false, speed: 10, timer: null, last: null,
  mon: null, sound: false, audio: null, raf: 0, lastAlarm: 0,
  steth: false, stethSite: 'apex', stethGain: null,
  syr: [], pumps: [], nextId: 1,
  machine: { o2: 2, circuit: 'circle', vap: null, pct: 0, vent: false, rr: 10, vt: 12 },
  prep: { agent: null, conc: '', vol: 10, pAgent: null, pConc: '', pVol: 50, pRate: 5 },
  procedure: '', rec: null, lastWave: 0, err: null,
  journal: [], setup: null, patient: null, startedAt: null, student: '',
  form: { agent: null, dose: '', route: 'iv', push: 30, cri: '', vap: 'isoflurane', pct: 2, fgf: 2, rr: 10, vt: 12, block: null, territory: null, fluids: 5, bolus: 10, bleed: 5 },
};

/** Point d'entrée : `ctx = {ctl, inputs, rerender}`. */
export function renderAnesthesia(v, ctx) {
  const { ctl, inputs } = ctx;
  if (!A.list) {
    try { A.list = ctl.call('message', JSON.stringify({ op: 'anesthesia_list' })); } catch (e) {
      v.innerHTML = `<div class="card"><p>${T`Modules d'anesthésie indisponibles : ${esc(tx(e.message))}`}</p></div>`; return;
    }
    A.form.agent = A.list.agents[0] && A.list.agents[0].id;
    A.form.vap = A.list.inhalants[0] ? A.list.inhalants[0].id : null;
    A.form.block = (A.list.agents.find((a) => a.routes.local) || {}).id || null;
  }
  const key = JSON.stringify([inputs.bw, inputs.disease, inputs.stage]);
  A.bw = inputs.bw;
  if (A.key !== key) stop();
  v.innerHTML = layout(ctl, inputs, key);
  wire(v, ctl, inputs, key, ctx);
  if (A.snap) paint(v);
}

function stop() {
  if (A.timer) clearTimeout(A.timer);
  A.timer = null; A.running = false; A.effSpeed = null;
}

function start(ctl, inputs, key) {
  stop();
  // la session précédente est libérée dans le moteur ; le patient aussi, une fois la session
  // créée (elle copie ses paramètres)
  if (A.session) { try { ctl.call('message', JSON.stringify({ op: 'anesthesia_end', options: { session: A.session } })); } catch (e) { /* moteur antérieur */ } A.session = null; }
  const opts = { seed: inputs.seed || 1 };
  if (A.procedure) opts.procedure = A.procedure;
  const r = ctl.withPatient(inputs, ({ id }) => ctl.call('message', JSON.stringify({ op: 'anesthesia_start', patient: id, options: opts })));
  A.journal = []; A.startedAt = new Date().toISOString();
  A.patient = { bw: inputs.bw, disease: inputs.disease || null, stage: inputs.stage || null, seed: opts.seed };
  A.setup = {
    syringes: A.syr.map((x) => ({ agent: x.agent, mg_per_ml: x.conc, ml: x.vol })),
    pumps: A.pumps.map((x) => ({ agent: x.agent, mg_per_ml: x.conc, ml: x.vol, ml_per_h: x.rate })),
    machine: { ...A.machine, vent: false },
  };
  A.session = r.session; A.key = key; A.costPerStep = null; A.hist = [r.snapshot]; A.snap = r.snapshot; A.rec = null; A.waves = null; A.lastWave = -1e9; A.mon = null;
  // nouvelle session : seringues et pousse-seringues préparés conservés (pleins, à l'arrêt)
  for (const x of A.syr) x.left = x.vol;
  for (const x of A.pumps) { x.left = x.vol; x.on = false; }
  A.machine.vent = false;
  event(ctl, { type: 'fresh_gas', l_min: A.machine.o2 });
  event(ctl, { type: 'circuit', kind: A.machine.circuit });
  if (A.machine.vap && A.machine.pct > 0) event(ctl, { type: 'vaporizer', agent: A.machine.vap, pct: A.machine.pct });
}

/** Libellé d'une action pour la barre d'état. */
function describe(ev) {
  const d = {
    bolus: () => `${ev.agent} ${String(ev.mg_per_kg).replace('.', DEC)} mg/kg ${ev.route.toUpperCase()}${ev.route === 'iv' ? T` (injection ${ev.duration_s ?? 30} s)` : ''}`,
    cri: () => (ev.mg_per_kg_h ? T`perfusion de ${ev.agent} ${ev.mg_per_kg_h} mg/kg/h` : T`arrêt de la perfusion de ${ev.agent}`),
    vaporizer: () => (ev.pct ? T`vaporisateur ${ev.agent} ${ev.pct} %` : T`vaporisateur ${ev.agent} fermé`),
    fresh_gas: () => T`gaz frais ${ev.l_min} L/min`, circuit: () => (ev.kind === 'circle' ? t('circuit filtre (réinhalation)') : t('circuit sans réinhalation')), intubate: () => t('intubation'), extubate: () => t('extubation'),
    ventilation: () => (ev.mode === 'controlled' ? T`ventilation contrôlée ${ev.rr}/min, ${ev.vt_ml_kg} mL/kg` : t('ventilation spontanée')),
    oxygen: () => (ev.on ? t('oxygène au masque') : t("arrêt de l'oxygène")), stimulus: () => t('stimulus test (30 s)'),
    procedure_step: () => t('temps opératoire'), end_surgery: () => t('fin de chirurgie'), local_block: () => T`bloc ${ev.agent} (${ev.territory})`,
    fluids: () => T`cristalloïde ${ev.ml_kg_h} mL/kg/h`, fluid_bolus: () => T`bolus de ${ev.ml_kg} mL/kg`, hemorrhage: () => T`hémorragie ${ev.ml_kg} mL/kg`,
    warming: () => (ev.on ? t('réchauffement actif') : t('arrêt du réchauffement')),
  }[ev.type];
  return d ? d() : ev.type;
}

/**
 * Journal de la session (export) : tout ce que fait l'étudiant (`action`, y compris les actions
 * refusées par le moteur), la conduite de la simulation (`session` : lecture, pause, vitesse) et
 * les réactions du modèle (`model` : alarmes, changements de plan, décès). `t_s` est le temps
 * simulé, `wall` l'heure réelle.
 */
function log(kind, text, ok = true, extra = {}) {
  const e = { t_s: A.snap ? A.snap.t_s : 0, wall: new Date().toISOString(), kind, text, ok, ...extra };
  A.journal.push(e);
  return e;
}
/** Action de l'étudiant : journalisée et affichée dans la barre d'état. */
function note(text, ok = true, extra = {}) { A.last = log('action', text, ok, extra); return A.last; }

function event(ctl, ev) {
  A.err = null;
  try {
    ctl.call('message', JSON.stringify({ op: 'anesthesia_event', options: { session: A.session, event: ev } }));
    note(describe(ev), true, { event: ev });
  } catch (e) {
    A.err = tx(e.message.replace(/^.*entrée invalide : /, ''));
    note(T`${describe(ev)} : refusé (${A.err})`, false, { event: ev, error: A.err });
  }
}

/** Réactions du modèle entre deux instantanés consécutifs, ajoutées au journal. */
function observe(prev, s) {
  const at = (text, ok = true) => { A.journal.push({ t_s: s.t_s, wall: new Date().toISOString(), kind: 'model', text, ok }); };
  const a0 = prev ? prev.alarms : [];
  for (const a of s.alarms) if (!a0.includes(a)) at(T`alarme : ${ALARM_FR[a] || a}`, false);
  for (const a of a0) if (!s.alarms.includes(a)) at(T`fin d'alarme : ${ALARM_FR[a] || a}`);
  if (prev && prev.depth.plane !== s.depth.plane) at(T`plan : ${PLANE_FR[prev.depth.plane]} → ${PLANE_FR[s.depth.plane]}`);
  if (s.agitation && !(prev && prev.agitation)) at(t('réveil agité : douleur probable'), false);
  if (s.dead && !(prev && prev.dead)) at(T`décès : ${DEATH_FR[s.dead] || s.dead}`, false);
}

/**
 * Lecture : un pas par seconde réelle, enchaîné par setTimeout (jamais d'empilement). Le calcul
 * de chaque pas est borné (TICK_BUDGET_S) : un patient coûteux (MMVD : ≈ 0,2 s par seconde
 * simulée) avance moins vite que la vitesse demandée au lieu de geler l'interface, et la vitesse
 * effective est affichée.
 */
const TICK_S = 1, TICK_BUDGET_S = 0.45;
function play(ctl, v) {
  if (A.running || !A.session || (A.snap && A.snap.dead)) return;
  A.running = true;
  let last = performance.now();
  const tick = () => {
    if (!A.running) return;
    const t0 = performance.now(), wall = Math.min(3 * TICK_S, (t0 - last) / 1000);
    last = t0;
    advance(ctl, wall, v, true);
    if (!A.running) return;
    const spent = (performance.now() - t0) / 1000;
    A.timer = setTimeout(tick, Math.max(50, 1000 * (TICK_S - spent)));
  };
  A.timer = setTimeout(tick, 1000 * TICK_S);
}

function advance(ctl, wallS, v, budget = false) {
  // pas de 1 s jusqu'à ×10, de 5 s au-delà ; en lecture, nombre de pas limité par le coût mesuré
  const sim = wallS * A.speed, dt = A.speed > 10 ? 5 : 1;
  let n = Math.max(1, Math.round(sim / dt));
  if (budget) n = Math.max(1, Math.min(n, A.costPerStep ? Math.floor(TICK_BUDGET_S / A.costPerStep) : 2));
  const c0 = performance.now();
  const wantWaves = !A.mon || A.mon.pending.length === 0;
  try {
    const r = ctl.call('message', JSON.stringify({ op: 'anesthesia_step', options: { session: A.session, dt_s: dt, n, all: true, waves_s: wantWaves ? 6 : 0, seed: 1, pcg: wantWaves && A.steth ? { site: A.stethSite } : false } }));
    if (budget) {
      // coût moyen d'un pas (moyenne glissante), hors segment de tracés si possible
      const c = (performance.now() - c0) / 1000 / n;
      A.costPerStep = A.costPerStep ? 0.7 * A.costPerStep + 0.3 * c : c;
      A.effSpeed = wallS > 0 ? (n * dt) / wallS : null;
    }
    const t0 = A.snap ? A.snap.t_s : 0;
    for (const s of r.snapshots) { observe(A.hist[A.hist.length - 1], s); A.hist.push(s); }
    if (A.hist.length > 20000) A.hist.splice(0, A.hist.length - 20000);
    A.snap = r.snapshots[r.snapshots.length - 1];
    if (r.ecg) { A.waves = { ecg: r.ecg, fs: r.ecg_fs, pr: r.pressures, at: performance.now() }; A.lastWave = performance.now(); feedMonitor(r); }
    pumpTick(ctl, A.snap.t_s - t0);
    if (A.snap.dead) stop();
  } catch (e) { A.err = tx(e.message); stop(); }
  paint(v);
}

// ------------------------------------------------------------------ gabarit
function opt(list, sel, label) { return list.map((x) => `<option value="${x.id}"${x.id === sel ? ' selected' : ''}>${esc(label(x))}</option>`).join(''); }

function layout(ctl, inputs, key) {
  const L = A.list, f = A.form;
  const started = A.session && A.key === key;
  const proc = L.procedures.find((p) => p.id === A.procedure);
  const agentLabel = (a) => `${tx(a.name)} (${a.classes.map((c) => CLASS_FR[c] || c).join(', ')}) [${a.evidence}]`;
  const ag = L.agents.find((a) => a.id === f.agent) || {};
  const routes = ['iv', ...(ag.routes && ag.routes.im ? ['im'] : []), ...(ag.routes && ag.routes.sc ? ['sc'] : [])];
  if (!routes.includes(f.route)) f.route = 'iv';
  const territories = proc ? proc.territories : ['skin'];
  if (!territories.includes(f.territory)) f.territory = territories[0];
  return `
  <div class="card anesth-head">
    <div class="row">
      <label>${t('Scénario chirurgical')} <select id="an-proc"><option value="">${t('Aucun')}</option>${opt(L.procedures, A.procedure, (p) => tx(p.name))}</select></label>
      <button id="an-start" class="${started ? '' : 'primary'}">${started ? t('Recommencer') : t('Démarrer la session')}</button>
      <button id="an-play" ${started && !(A.snap && A.snap.dead) ? '' : 'disabled'}>${A.running ? t('Pause') : t('Lecture')}</button>
      <span class="seg">${[1, 10, 60].map((x) => `<button data-speed="${x}" class="${A.speed === x ? 'on' : ''}">×${x}</button>`).join('')}</span>
      <button id="an-step" ${started && !A.running ? '' : 'disabled'}>+1 min</button>
      <span class="clock" id="an-clock">${started ? clock(A.snap.t_s) : '—'}</span>
    </div>
    <p class="sub">${t('Patient de la barre latérale (poids, maladie). Toutes les valeurs du modèle sont pédagogiques ; beaucoup sont des placeholders (niveau D). Ne jamais utiliser pour une anesthésie réelle.')}</p>
    ${A.err ? `<p class="warn">${esc(A.err)}</p>` : ''}
  </div>
  ${started ? `<div class="anesth-status" id="an-status"></div>` : ''}
  ${started ? `
  <div class="anesth-grid">
    <div class="monitor card" id="an-monitor">
      <div class="mon-top"><div id="an-mon-head"></div><div class="mon-btns"><button id="an-steth" class="mon-sound" title="${t("Auscultation cardiaque en temps réel, synchronisée sur l'ECG")}">${A.steth ? t('🩺 Stéthoscope') : t('🩺 Stéthoscope coupé')}</button><select id="an-steth-site" class="mon-sound" title="${t("Site d'auscultation")}"><option value="apex"${A.stethSite === 'apex' ? ' selected' : ''}>${t('apex gauche')}</option><option value="base"${A.stethSite === 'base' ? ' selected' : ''}>${t('base')}</option></select><button id="an-sound" class="mon-sound">${A.sound ? t('🔊 Bips') : t('🔇 Bips coupés')}</button></div></div>
      <div class="mon-waves"><canvas id="an-ecg"></canvas><canvas id="an-art"></canvas><canvas id="an-cap"></canvas></div>
      <div class="mon-vals" id="an-mon-vals"></div>
    </div>
    <div class="card">
      <h3>${t('Signes cliniques')}</h3>
      <div id="an-signs"></div>
    </div>
  </div>
  ${stations(true)}
  <div class="card">
    <h3>${t('Tendances')}</h3>
    <div class="trend"><span>${t('FC (vert), PAM (rouge)')}</span><canvas id="an-t1"></canvas></div>
    <div class="trend"><span>${t('SpO₂ (bleu), EtCO₂ (violet)')}</span><canvas id="an-t2"></canvas></div>
    <div class="trend"><span>${t('Profondeur Δ en équivalents MAC (bleu), nociception nette ×2 (rouge), stimulus ×2 (orange)')}</span><canvas id="an-t3"></canvas></div>
  </div>
  <div class="anesth-actions">
    <div class="card">
      <h3>${t('Chirurgie et douleur')}</h3>
      ${proc ? `<div class="steps">${proc.steps.map((s, i) => `<button data-step="${i}" title="${T`intensité ${fmt(s.intensity, 1)}, ${fmt(s.duration_s / 60, 0)} min`}">${esc(tx(s.label))}</button>`).join('')}
        <button id="an-end" class="danger">${t('Fin de chirurgie')}</button></div>` : `<p class="sub">${t('Choisir un scénario avant de démarrer pour disposer des temps opératoires.')}</p>`}
      <div class="row"><button id="an-pinch">${t('Stimulus test (pince, 30 s)')}</button></div>
      ${A.form.block ? `<div class="row"><label>${t('Bloc')} <select id="an-block">${opt(L.agents.filter((a) => a.routes.local), f.block, (a) => tx(a.name))}</select></label>
        <label>${t('Territoire')} <select id="an-terr">${territories.map((t) => `<option ${t === f.territory ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <button id="an-block-go">${t('Réaliser')}</button></div>` : ''}
    </div>
    <div class="card">
      <h3>${t('Fluides, thermique')}</h3>
      <div class="row"><label>${t('Cristalloïde (mL/kg/h)')} <input id="an-fl" type="number" min="0" value="${f.fluids}"></label><button id="an-fl-go">${t('Régler')}</button></div>
      <div class="row"><label>${t('Bolus (mL/kg)')} <input id="an-bo" type="number" min="0" value="${f.bolus}"></label><button id="an-bo-go">${t('Administrer')}</button></div>
      <div class="row"><label>${t('Hémorragie (mL/kg)')} <input id="an-bl" type="number" min="0" value="${f.bleed}"></label><button id="an-bl-go">${t('Simuler')}</button></div>
      <div class="row"><button id="an-warm">${t('Réchauffement actif')}</button><button id="an-warm-off">${t('Arrêt')}</button></div>
    </div>
  </div>
  <div class="card">
    <h3>${t("Feuille d'anesthésie")}</h3>
    <div class="row"><button id="an-rec">${t('Actualiser')}</button>
      <label>${t('Étudiant (facultatif)')} <input id="an-student" type="text" value="${esc(A.student)}" placeholder="${t('nom ou identifiant')}"></label>
      <button id="an-exp-csv" title="${t("Chronologie pour tableur : constantes toutes les 10 s, actions de l'étudiant et réactions du modèle")}">${t('Exporter le suivi (CSV)')}</button>
      <button id="an-exp-json" title="${t("Session complète : patient, matériel, journal horodaté, instantanés du modèle, feuille d'anesthésie")}">${t('Exporter la session (JSON)')}</button></div>
    <p class="sub">${t("L'export retrace tout ce qu'a fait l'étudiant (actions refusées comprises) et la réponse du modèle. Le fichier est produit dans le navigateur ; rien n'est envoyé.")}</p>
    <div id="an-record"></div>
  </div>` : `<p class="sub prep-hint">${t('Préparez seringues, pousse-seringues et machine, puis démarrez la session.')}</p>${stations(false)}`}`;
}

function num(id) { const x = parseFloat(document.getElementById(id).value); return Number.isFinite(x) ? x : null; }

function wire(v, ctl, inputs, key, ctx) {
  const on = (id, f) => { const el = document.getElementById(id); if (el) el.onclick = f; };
  const rerender = () => renderAnesthesia(v, ctx);
  const ev = (e) => { event(ctl, e); advance(ctl, 0.0001, v); rerender(); };
  const sel = document.getElementById('an-proc'); if (sel) sel.onchange = () => { A.procedure = sel.value; };
  on('an-start', () => {
    try { start(ctl, inputs, key); A.err = null; A.last = log('session', t('session démarrée')); } catch (e) { A.err = tx(e.message); }
    rerender(); play(ctl, v); rerender();
  });
  on('an-play', () => { if (A.running) { stop(); log('session', t('pause')); } else { play(ctl, v); log('session', T`lecture ×${A.speed}`); } rerender(); });
  for (const b of v.querySelectorAll('[data-speed]')) b.onclick = () => { A.speed = +b.dataset.speed; A.costPerStep = null; if (A.session) log('session', T`vitesse ×${A.speed}`); rerender(); };
  on('an-step', () => { log('session', t('avance de 1 min')); const s0 = A.speed; A.speed = 60; advance(ctl, 1, v); A.speed = s0; rerender(); });
  on('an-sound', () => {
    A.sound = !A.sound;
    if (A.sound && !A.audio) { try { A.audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { A.sound = false; } }
    if (A.audio && A.audio.state === 'suspended') A.audio.resume();
    const b = document.getElementById('an-sound'); if (b) b.textContent = A.sound ? t('🔊 Bips') : t('🔇 Bips coupés');
  });
  // stéthoscope : le son du cœur arrive avec le prochain segment du moniteur (on le redemande)
  const refreshWaves = () => { if (A.mon) A.mon.pending = []; if (A.session && !(A.snap && A.snap.dead)) advance(ctl, 0.0001, v); };
  on('an-steth', () => {
    A.steth = !A.steth;
    if (A.steth && !A.audio) { try { A.audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { A.steth = false; } }
    if (A.audio && A.audio.state === 'suspended') A.audio.resume();
    const b = document.getElementById('an-steth'); if (b) b.textContent = A.steth ? t('🩺 Stéthoscope') : t('🩺 Stéthoscope coupé');
    if (A.session) log('session', A.steth ? T`stéthoscope posé (${A.stethSite === 'apex' ? t('apex gauche') : t('base')})` : t('stéthoscope retiré'));
    if (A.steth) refreshWaves();
  });
  const site = document.getElementById('an-steth-site');
  if (site) site.onchange = () => { A.stethSite = site.value; if (A.steth && A.session) log('session', T`stéthoscope déplacé (${A.stethSite === 'apex' ? t('apex gauche') : t('base')})`); if (A.steth) refreshWaves(); };
  wireStations(v, ctl, ev, rerender);
  if (!A.session || A.key !== key) return;
  const f = A.form;
  const ag = document.getElementById('an-agent');
  if (ag) ag.onchange = () => { f.agent = ag.value; rerender(); };
  const keep = (id, k) => { const el = document.getElementById(id); if (el) el.onchange = () => { f[k] = el.value; }; };
  keep('an-dose', 'dose'); keep('an-push', 'push'); keep('an-route', 'route'); keep('an-cri', 'cri'); keep('an-vap', 'vap'); keep('an-pct', 'pct'); keep('an-fgf', 'fgf');
  keep('an-rr', 'rr'); keep('an-vt', 'vt'); keep('an-block', 'block'); keep('an-terr', 'territory'); keep('an-fl', 'fluids'); keep('an-bo', 'bolus'); keep('an-bl', 'bleed');
  for (const b of v.querySelectorAll('[data-step]')) b.onclick = () => ev({ type: 'procedure_step', index: +b.dataset.step });
  on('an-end', () => ev({ type: 'end_surgery' }));
  on('an-pinch', () => ev({ type: 'stimulus', intensity: 1.0, duration_s: 30, territory: f.territory || 'skin' }));
  on('an-block-go', () => ev({ type: 'local_block', agent: document.getElementById('an-block').value, territory: document.getElementById('an-terr').value }));
  on('an-fl-go', () => ev({ type: 'fluids', ml_kg_h: num('an-fl') || 0 }));
  on('an-bo-go', () => ev({ type: 'fluid_bolus', ml_kg: num('an-bo') || 0 }));
  on('an-bl-go', () => ev({ type: 'hemorrhage', ml_kg: num('an-bl') || 0 }));
  on('an-warm', () => ev({ type: 'warming', on: true }));
  on('an-warm-off', () => ev({ type: 'warming', on: false }));
  on('an-rec', () => { try { A.rec = ctl.call('message', JSON.stringify({ op: 'anesthesia_record', options: { session: A.session } })); } catch (e) { A.err = tx(e.message); } paintRecord(); });
  const st = document.getElementById('an-student'); if (st) st.oninput = () => { A.student = st.value; };
  on('an-exp-csv', () => download('csv', exportCsv(sessionExport(ctl)), 'text/csv;charset=utf-8'));
  on('an-exp-json', () => download('json', JSON.stringify(sessionExport(ctl), null, 1), 'application/json'));
  paintRecord();
}

// ------------------------------------------------------------------ export de la session
const EXPORT_EVERY_S = 10;

/**
 * Chronologie exportée : un instantané du modèle toutes les `EXPORT_EVERY_S` secondes simulées,
 * plus un à chaque entrée du journal (l'instantané qui suit l'action ou porte la réaction).
 */
function timeline() {
  const rows = [], J = A.journal;
  let j = 0, lastT = -Infinity;
  A.hist.forEach((s, i) => {
    const entries = [];
    while (j < J.length && J[j].t_s <= s.t_s) entries.push(J[j++]);
    if (entries.length || s.t_s - lastT >= EXPORT_EVERY_S || i === A.hist.length - 1) { rows.push({ s, entries }); lastT = s.t_s; }
  });
  // entrées postérieures au dernier instantané (action faite en pause, pas encore simulée)
  if (j < J.length && rows.length) rows[rows.length - 1].entries.push(...J.slice(j));
  return rows;
}

/** Session complète, sérialisable : c'est le contenu du fichier JSON et la source du CSV. */
function sessionExport(ctl) {
  let rec = null;
  try { rec = ctl.call('message', JSON.stringify({ op: 'anesthesia_record', options: { session: A.session } })); } catch (e) { /* session libérée */ }
  const last = A.snap || {};
  return {
    format: 'vettwins-anesthesia-session', version: 1,
    notice: t('Simulation pédagogique (VetTwins). Aucune valeur ne doit servir à une anesthésie réelle.'),
    exported_at: new Date().toISOString(), started_at: A.startedAt,
    student: A.student.trim() || null,
    patient: A.patient,
    procedure: A.procedure || null,
    setup: A.setup,
    duration_s: last.t_s ?? 0,
    outcome: { dead: last.dead || null, plane: last.depth ? last.depth.plane : null, intubated: !!last.intubated },
    milestones: rec ? rec.milestones : null,
    journal: A.journal,
    timeline: timeline().map(({ s }) => s),
    record: rec ? rec.record : null,
    engine_log: rec ? rec.log : null,
  };
}

/**
 * CSV pour tableur, BOM UTF-8. En français : séparateur « ; » et virgule décimale ; en anglais :
 * séparateur « , » et point décimal.
 */
function exportCsv(x) {
  const SEP = EN ? ',' : ';', special = EN ? /[,"\n]/ : /[;"\n]/;
  const q = (v) => { const c = v === null || v === undefined ? '' : String(v); return special.test(c) ? `"${c.replace(/"/g, '""')}"` : c; };
  const f = (v, d = 0) => (v === null || v === undefined || Number.isNaN(v) ? '' : Number(v).toFixed(d).replace('.', DEC));
  const yn = (b) => (b ? t('oui') : t('non'));
  const head = [
    [t('Format'), x.format + ' v' + x.version], [t('Avertissement'), x.notice], [t('Étudiant'), x.student || ''],
    [t('Début (heure réelle)'), x.started_at], [t('Export (heure réelle)'), x.exported_at],
    [t('Patient'), `${f(x.patient.bw, 1)} kg, ${x.patient.disease ? `${x.patient.disease}${x.patient.stage ? T` stade ${x.patient.stage}` : ''}` : t('sain')}`],
    [t('Scénario'), x.procedure || t('aucun')], [t('Durée simulée'), clock(x.duration_s)],
    [t('Issue'), x.outcome.dead ? T`décès : ${DEATH_FR[x.outcome.dead] || x.outcome.dead}` : T`vivant, ${PLANE_FR[x.outcome.plane] || ''}`],
    ...(x.milestones ? MS_FR.filter(([k]) => x.milestones[k] !== null).map(([k, l]) => [l, clock(x.milestones[k])]) : []),
    [t('Seringues préparées avant le départ'), x.setup.syringes.map((s) => `${s.agent} ${s.mg_per_ml} mg/mL × ${s.ml} mL`).join(', ') || t('aucune')],
    [t('Pousse-seringues préparés avant le départ'), x.setup.pumps.map((s) => T`${s.agent} ${s.mg_per_ml} mg/mL × ${s.ml} mL à ${s.ml_per_h} mL/h`).join(', ') || t('aucun')],
  ];
  const cols = ['Temps', 't (s)', "Actions de l'étudiant", 'Conduite de la simulation', 'Réactions du modèle', 'FC (/min)', 'PAS (mmHg)', 'PAD (mmHg)', 'PAM (mmHg)', 'SpO2 (%)', 'EtCO2 (mmHg)', 'FR (/min)',
    'T (°C)', 'FiO2 (%)', 'Agent inhalé', 'Fi (%)', 'Fe (%)', 'Delta (éq. MAC)', 'Plan', 'Conscience (%)', 'Stimulus', 'Nociception nette', 'Antinociception (%)', 'Douleur (0-10)',
    'Débit cardiaque (L/min)', 'pH', 'PaCO2 (mmHg)', 'PaO2 (mmHg)', 'Lactate (mmol/L)', 'Intubé', 'Ventilation contrôlée', 'Apnée', 'Mouvement', 'Alarmes actives', 'Concentrations (Cp/Ce mg/L)'].map(t);
  const lines = [...head.map((r) => r.map(q).join(SEP)), '', cols.map(q).join(SEP)];
  for (const { s, entries } of timeline()) {
    const vi = s.vitals || {}, d = s.depth, n = s.nociception;
    const gas = s.inhalants.find((i) => i.vaporizer > 0) || s.inhalants.reduce((a, b) => (b.fe > (a ? a.fe : 0.001) ? b : a), null);
    const txt = (k) => entries.filter((e) => e.kind === k).map((e) => (e.t_s === s.t_s ? e.text : `[${clock(e.t_s)}] ${e.text}`)).join(' | ');
    lines.push([clock(s.t_s), f(s.t_s), txt('action'), txt('session'), txt('model'), f(vi.hr), f(vi.sap), f(vi.dap), f(vi.map), f(vi.spo2), f(s.etco2), f(s.rr),
      f(s.temp_c, 1), f(100 * s.fio2), gas ? gas.id : '', gas ? f(gas.fi, 2) : '', gas ? f(gas.fe, 2) : '', f(d.delta, 2), PLANE_FR[d.plane], f(100 * d.awareness), f(n.stimulus, 2), f(n.nu, 2), f(100 * n.antinociception), f(n.pain_score, 1),
      f(vi.co, 2), f(vi.ph, 2), f(vi.paco2), f(vi.pao2), f(vi.lactate, 1), yn(s.intubated), yn(s.controlled), yn(s.apnea), yn(s.reflexes.movement), s.alarms.map((a) => ALARM_FR[a] || a).join(' | '),
      s.agents.filter((a) => a.cp > 0 || a.ce > 0).map((a) => `${a.id} ${f(a.cp, 4)}/${f(a.ce, 4)}`).join(' | ')].map(q).join(SEP));
  }
  return '\ufeff' + lines.join('\r\n') + '\r\n';
}

function download(ext, text, type) {
  const who = A.student.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = `${t('vettwins-anesthesie')}${who ? '_' + who : ''}_${stamp}.${ext}`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ------------------------------------------------------------------ dessin
function paint(v) {
  const s = A.snap; if (!s) return;
  const c = document.getElementById('an-clock'); if (c) c.textContent = clock(s.t_s);
  paintStatus();
  paintStations();
  const m = document.getElementById('an-mon-vals'); if (!m) return;
  const vi = s.vitals || {};
  const gas = s.inhalants.find((i) => i.vaporizer > 0) || s.inhalants.reduce((a, b) => (b.fe > (a ? a.fe : -1) ? b : a), null);
  const big = (lab, val, unit, cls) => `<div class="mv ${cls}"><span>${lab}</span><b>${val}</b><i>${unit}</i></div>`;
  const head = document.getElementById('an-mon-head');
  if (head) head.innerHTML = `${s.dead ? `<div class="mon-dead">${T`Décès : ${esc(DEATH_FR[s.dead] || s.dead)}`}</div>` : ''}
    <div class="mon-alarms">${s.alarms.map((a) => `<span>${esc(ALARM_FR[a] || a)}</span>`).join('')}</div>${stethLine()}`;
  m.innerHTML = `
      ${big(t('FC'), fmt(vi.hr), '/min', 'g')}
      ${big(t('PA'), `${fmt(vi.sap)}/${fmt(vi.dap)}`, `(${fmt(vi.map)}) mmHg`, 'r')}
      ${big('SpO₂', fmt(vi.spo2), '%', 'b')}
      ${big('EtCO₂', fmt(s.etco2), 'mmHg', 'y')}
      ${big(t('FR'), fmt(s.rr), s.controlled ? t('/min (VC)') : '/min', 'y')}
      ${big(t('T°'), fmt(s.temp_c, 1), '°C', 'w')}
      ${gas ? big(`Fi/Fe ${esc(gas.id)}`, `${fmt(gas.fi, 1)}/${fmt(gas.fe, 1)}`, '%', 'w') : ''}
      ${big('Δ', fmt(s.depth.delta, 2), t('éq. MAC'), 'w')}`;
  const signs = document.getElementById('an-signs');
  if (signs) {
    const r = s.reflexes, d = s.depth, n = s.nociception;
    const yes = (b) => (b ? t('présent') : t('absent'));
    signs.innerHTML = `<table class="vals"><tbody>
      <tr><td>${t('Plan')}</td><td><b>${PLANE_FR[d.plane]}</b></td></tr>
      <tr><td>${t('Conscience')}</td><td>${T`${fmt(100 * d.awareness)} %`}</td></tr>
      <tr><td>${t('Réflexe palpébral')}</td><td>${yes(r.palpebral)}</td></tr>
      <tr><td>${t('Position du globe')}</td><td>${r.eye_ventromedial ? t('ventromédiale') : t('centrale')}${r.mydriasis ? t(', mydriase') : ''}</td></tr>
      <tr><td>${t('Tonus de la mâchoire')}</td><td>${[t('absent'), t('diminué'), t('présent')][r.jaw_tone]}</td></tr>
      <tr><td>${t('Déglutition')}</td><td>${yes(r.swallowing)}</td></tr>
      <tr><td>${t('Mouvement')}</td><td>${r.movement ? `<b class="warn">${t('oui')}</b>` : t('non')}</td></tr>
      <tr><td>${t('Épargne de MAC')}</td><td>${T`${fmt(100 * d.mac_reduction)} %`}</td></tr>
      <tr><td>${t('Nociception nette')}</td><td>${T`${fmt(n.nu, 2)} (stimulus ${fmt(n.stimulus, 2)}, antinociception ${fmt(100 * n.antinociception)} %)`}</td></tr>
      <tr><td>${t('Sensibilisation centrale')}</td><td>${T`${fmt(100 * n.sensitization)} %`}</td></tr>
      <tr><td>${t('Indice de douleur (modèle, 0–10)')}</td><td>${n.pain_score === null ? t('non évaluable') : fmt(n.pain_score, 1)}</td></tr>
      ${s.agitation ? `<tr><td colspan="2" class="warn">${t('Réveil agité : douleur probable')}</td></tr>` : ''}
      ${vi.conduction_block ? `<tr><td colspan="2" class="warn">${t('Trouble de conduction (bloc AV)')}</td></tr>` : ''}
      <tr><td>pH / PaCO₂ / PaO₂</td><td>${fmt(vi.ph, 2)} / ${fmt(vi.paco2)} / ${fmt(vi.pao2)} mmHg</td></tr>
      <tr><td>${t('Débit cardiaque')}</td><td>${fmt(vi.co, 2)} L/min</td></tr>
      <tr><td>${t('Lactate / glucose')}</td><td>${fmt(vi.lactate, 1)} / ${fmt(vi.glucose, 1)} mmol/L</td></tr>
      <tr><td>${t('Hématocrite')}</td><td>${T`${fmt(vi.hct)} %`}</td></tr>
    </tbody></table>
    <details><summary>${t('Concentrations')}</summary><table class="vals"><tbody>
      ${s.agents.filter((a) => a.cp > 0 || a.ce > 0).map((a) => `<tr><td>${esc(a.id)}</td><td>Cp ${fmt(a.cp, 4)} / Ce ${fmt(a.ce, 4)} mg/L${a.cri_mg_kg_h ? T` (perfusion ${fmt(a.cri_mg_kg_h, 3)} mg/kg/h)` : ''}</td></tr>`).join('')}
      ${s.inhalants.filter((i) => i.fe > 0.001).map((i) => `<tr><td>${esc(i.id)}</td><td>${T`Fe ${fmt(i.fe, 2)} %, cerveau ${fmt(i.brain_mac, 2)} MAC`}</td></tr>`).join('')}
    </tbody></table></details>`;
  }
  startMonitor();
  drawTrends();
}

function drawTrends() {
  const all = A.hist; if (!all.length) return;
  // fenêtre des 60 dernières minutes : seuls les instantanés visibles sont convertis en séries
  // (l'historique garde jusqu'à 20 000 instantanés)
  const tEnd = all[all.length - 1].t_s / 60, x1 = Math.max(10, tEnd), x0 = Math.max(0, x1 - 60);
  let i0 = 0, hi = all.length - 1;
  while (i0 < hi) { const m = (i0 + hi) >> 1; if (all[m].t_s / 60 < x0) i0 = m + 1; else hi = m; }
  const H = all.slice(Math.max(0, i0 - 1));
  const t = H.map((s) => s.t_s / 60);
  const ser = (f, color) => ({ t, y: H.map((s) => { const x = f(s); return x === null || x === undefined ? NaN : x; }), color });
  const c1 = document.getElementById('an-t1'), c2 = document.getElementById('an-t2'), c3 = document.getElementById('an-t3');
  if (!c1) return;
  timeChart(c1, { series: [ser((s) => s.vitals && s.vitals.hr, COLORS.ecg), ser((s) => s.vitals && s.vitals.map, COLORS.ao)], x0, x1, ticks: 'min', yMin: 0, refLines: [60] });
  timeChart(c2, { series: [ser((s) => s.vitals && s.vitals.spo2, COLORS.lv), ser((s) => s.etco2, COLORS.pa)], x0, x1, ticks: 'min', yMin: 0, yMax: 100 });
  timeChart(c3, { series: [ser((s) => s.depth.delta, COLORS.lv), ser((s) => 2 * s.nociception.nu, COLORS.ao), ser((s) => 2 * s.nociception.stimulus, COLORS.la)], x0, x1, ticks: 'min', yMin: 0, refLines: [1] });
}

function paintRecord() {
  const el = document.getElementById('an-record'); if (!el) return;
  const r = A.rec;
  if (!r) { el.innerHTML = `<p class="sub">${t('Relevé automatique toutes les 5 minutes ; appuyer sur « Actualiser ».')}</p>`; return; }
  const ms = MS_FR.filter(([k]) => r.milestones[k] !== null).map(([k, l]) => `<li>${T`${l} : ${clock(r.milestones[k])}`}</li>`).join('');
  el.innerHTML = `
    <table class="vals record"><thead><tr><th>${t('Temps')}</th><th>${t('FC')}</th><th>${t('PAS/PAD (PAM)')}</th><th>SpO₂</th><th>EtCO₂</th><th>${t('FR')}</th><th>${t('T°')}</th><th>${t('Fe agent')}</th><th>Δ</th><th>${t('Plan')}</th></tr></thead><tbody>
    ${r.record.map((x) => `<tr><td>${clock(x.t_s)}</td><td>${fmt(x.hr)}</td><td>${fmt(x.sap)}/${fmt(x.dap)} (${fmt(x.map)})</td><td>${fmt(x.spo2)}</td><td>${fmt(x.etco2)}</td><td>${fmt(x.rr)}</td><td>${fmt(x.temp_c, 1)}</td><td>${fmt(x.fe_agent, 2)}</td><td>${fmt(x.delta, 2)}</td><td>${PLANE_FR[x.plane]}</td></tr>`).join('')}
    </tbody></table>
    <div class="row" style="align-items:flex-start;gap:24px">
      <div><h4>${t('Jalons')}</h4><ul>${ms || '<li>—</li>'}</ul></div>
      <div><h4>${t('Journal')}</h4><ul class="log">${r.log.map((x) => `<li>${clock(x.t_s)} ${esc(tx(x.event))}</li>`).join('')}</ul></div>
    </div>`;
}

/** Barre d'état fixe : temps, lecture, constantes clés, plan, dernière action. */
function paintStatus() {
  const el = document.getElementById('an-status'); const s = A.snap; if (!el || !s) return;
  const hdr = document.querySelector('header.case');
  el.style.top = (hdr ? hdr.offsetHeight : 0) + 'px';
  const vi = s.vitals || {};
  const slow = A.running && A.effSpeed && A.effSpeed < 0.85 * A.speed;
  const state = s.dead ? `<b class="warn">${t('décès')}</b>` : A.running ? `▶ ${T`lecture ×${A.speed}`}${slow ? ` <span class="warn" title="${t("calcul du modèle limité pour garder l'interface réactive")}">${T`(effectif ×${fmt(A.effSpeed, A.effSpeed < 10 ? 1 : 0)} : patient coûteux à simuler)`}</span>` : ''}` : `<b class="warn">${t('⏸ en pause : appuyer sur Lecture')}</b>`;
  const last = A.last ? `<span class="${A.last.ok ? '' : 'warn'}">${clock(A.last.t_s)} ${esc(A.last.text)}</span>` : '';
  el.innerHTML = `<span class="clock">${clock(s.t_s)}</span> ${state}
    <span>${t('FC')} <b>${fmt(vi.hr)}</b></span><span>${t('PA')} <b>${fmt(vi.sap)}/${fmt(vi.dap)} (${fmt(vi.map)})</b></span>
    <span>SpO₂ <b>${fmt(vi.spo2)}</b></span><span>EtCO₂ <b>${fmt(s.etco2)}</b></span>
    <span>${t('plan')} <b>${PLANE_FR[s.depth.plane]}</b></span>${s.alarms.length ? `<span class="warn">${s.alarms.map((a) => ALARM_FR[a] || a).join(', ')}</span>` : ''}
    <span class="last">${last}</span>`;
}

// ------------------------------------------------------------------ moniteur défilant et son
// Les tracés (ECG D II, pression artérielle) viennent du moteur par segments de quelques
// secondes ; ils sont découpés aux ondes R puis mis bout à bout et défilent à vitesse réelle
// (balayage de 6 s), indépendamment de l'accélération de la simulation, comme un moniteur.
const SWEEP_S = 6, GAP_S = 0.25;

function rPeaks(ecg, fs) {
  let mx = -Infinity; for (const x of ecg) if (x > mx) mx = x;
  const thr = 0.5 * mx, out = [], refr = Math.round(0.2 * fs);
  for (let i = 1; i < ecg.length - 1; i++) {
    if (ecg[i] > thr && ecg[i] >= ecg[i - 1] && ecg[i] > ecg[i + 1] && (!out.length || i - out[out.length - 1] > refr)) out.push(i);
  }
  return out;
}

/** Segment reçu du moteur : coupé entre la première et la dernière onde R (battements entiers). */
function feedMonitor(r) {
  const fs = r.ecg_fs, ecg = r.ecg;
  const pr = r.pressures, k = pr ? Math.max(1, Math.round(fs / pr.fs)) : 1;
  const art = ecg.map((_, i) => (pr ? pr.ao[Math.min(pr.ao.length - 1, Math.floor(i / k))] : NaN));
  const pk = rPeaks(ecg, fs);
  let seg;
  const snd = r.pcg ? decodeWav(r.pcg.wav_base64) : null, kp = snd ? r.pcg.fs / fs : 0;
  if (pk.length >= 2) {
    const a = pk[0], b = pk[pk.length - 1];
    seg = { ecg: ecg.slice(a, b), art: art.slice(a, b), peaks: pk.slice(0, -1).map((i) => i - a) };
    if (snd) seg.pcg = snd.subarray(Math.round(a * kp), Math.round(b * kp));
  } else { seg = { ecg, art, peaks: pk }; if (snd) seg.pcg = snd; }
  if (snd) { seg.pcgFs = r.pcg.fs; seg.pcgInfo = { grade: r.pcg.grade, murmur: r.pcg.murmur, s3: r.pcg.s3, site: r.pcg.site }; }
  if (!A.mon) A.mon = { fs, ecg: [], art: [], peaks: [], base: 0, pos: 0, pending: [], last: null, t: performance.now() };
  A.mon.pending.push(seg);
  if (A.mon.pending.length > 2) A.mon.pending.shift();
}

function appendSeg(M) {
  const seg = M.pending.length ? M.pending.shift() : M.last;
  if (!seg) return false;
  M.last = seg;
  const off = M.base + M.ecg.length;
  playSegment(seg, Math.max(0, (off - (M.base + M.pos)) / M.fs));
  for (let i = 0; i < seg.ecg.length; i++) { M.ecg.push(seg.ecg[i]); M.art.push(seg.art[i]); }
  for (const p of seg.peaks) M.peaks.push(off + p);
  return seg.ecg.length > 0;
}

/** Ce qu'entend le stéthoscope (dernier segment reçu du moteur). */
function stethLine() {
  if (!A.steth) return '';
  const seg = A.mon && A.mon.pending.concat(A.mon.last ? [A.mon.last] : []).find((x) => x.pcgInfo);
  if (!seg) return `<div class="sub">${t('Stéthoscope : en attente du prochain segment…')}</div>`;
  const i = seg.pcgInfo, where = i.site === 'apex' ? t('apex gauche') : t('base');
  return `<div class="sub">${T`Stéthoscope (${where}) : ${i.grade ? T`souffle ${esc(tx(i.murmur))}, grade ${i.grade}/6` : t('pas de souffle')}`}${i.s3 ? t(', B3') : ''}</div>`;
}

/** WAV PCM 16 bits (base64) → échantillons. */
const decodeWav = (b64) => decodeWavFile(b64).samples;

/** Joue le son d'un segment du moniteur dans `delay` s (fondus de 5 ms aux raccords). */
function playSegment(seg, delay) {
  const ac = A.audio;
  if (!ac || !A.steth || !seg.pcg || !seg.pcg.length || (A.snap && A.snap.dead)) return;
  if (!seg.buf) {
    const n = seg.pcg.length, buf = ac.createBuffer(1, n, seg.pcgFs), d = buf.getChannelData(0), f = Math.min(n >> 1, Math.round(0.005 * seg.pcgFs));
    d.set(seg.pcg);
    for (let i = 0; i < f; i++) { const w = i / f; d[i] *= w; d[n - 1 - i] *= w; }
    seg.buf = buf;
  }
  if (!A.stethGain) { A.stethGain = ac.createGain(); A.stethGain.gain.value = 0.9; A.stethGain.connect(ac.destination); }
  const src = ac.createBufferSource();
  src.buffer = seg.buf; src.connect(A.stethGain); src.start(ac.currentTime + delay);
}

function startMonitor() {
  if (A.raf) return;
  const frame = (now) => {
    const ecgC = document.getElementById('an-ecg');
    if (!ecgC || !A.session) { A.raf = 0; return; }
    A.raf = requestAnimationFrame(frame);
    drawMonitor(now);
  };
  A.raf = requestAnimationFrame(frame);
}

function beep(freq, dur, type = 'sine', vol = 0.15, delay = 0) {
  const ac = A.audio; if (!ac || !A.sound) return;
  const t0 = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(ac.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}

function drawMonitor(now) {
  const s = A.snap; if (!s) return;
  const M = A.mon;
  const ecgC = document.getElementById('an-ecg'), artC = document.getElementById('an-art'), capC = document.getElementById('an-cap');
  const fs = M ? M.fs : 250;
  // tête de lecture à vitesse réelle
  let prev = 0, P = 0;
  if (M) {
    const dt = Math.min(0.25, (now - M.t) / 1000); M.t = now;
    prev = M.base + M.pos; M.pos += dt * fs;
    while (M.pos >= M.ecg.length && appendSeg(M)) { /* rallonge par battements entiers */ }
    if (M.pos >= M.ecg.length) M.pos = M.ecg.length - 1;
    const keep = Math.ceil(SWEEP_S * fs) + 10, drop = Math.floor(M.pos) - keep;
    if (drop > 0) { M.ecg.splice(0, drop); M.art.splice(0, drop); M.base += drop; M.pos -= drop; M.peaks = M.peaks.filter((p) => p >= M.base); }
    P = M.base + M.pos;
    // bip à chaque QRS franchi par la tête de lecture ; tonalité selon la SpO2
    if (!s.dead) for (const pk of M.peaks) if (pk > prev && pk <= P) {
      const spo2 = s.vitals ? s.vitals.spo2 : 90;
      beep(Math.max(250, Math.min(900, 300 + 6 * (spo2 - 60))), 0.06);
    }
  } else P = (now / 1000) * fs;
  // alarmes sonores (toutes les 4 s) ; arrêt : tonalité continue répétée
  if (A.sound && (s.alarms.length || s.dead) && now - A.lastAlarm > (s.dead ? 1000 : 4000)) {
    A.lastAlarm = now;
    if (s.dead) beep(960, 0.9, 'square', 0.08);
    else [0, 0.18, 0.36].forEach((d, i) => beep(i === 1 ? 740 : 880, 0.12, 'square', 0.07, d));
  }
  const sweep = (c, yOf, lo, hi, color, left) => {
    const { ctx, w, h } = setup(c);
    const W = w - left, n = Math.floor((SWEEP_S - GAP_S) * fs), Y = (v) => 4 + (1 - (v - lo) / (hi - lo)) * (h - 8);
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.font = '10px system-ui'; 
    if (left) { ctx.fillText(String(hi), 2, 10); ctx.fillText(String(lo), 2, h - 3); }
    ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.beginPath();
    let lastX = null;
    for (let k = n; k >= 0; k--) {
      const ia = P - k, v = yOf(ia);
      if (!Number.isFinite(v)) { lastX = null; continue; }
      const x = left + (((ia / fs) % SWEEP_S) / SWEEP_S) * W;
      if (lastX === null || x < lastX) ctx.moveTo(x, Y(v)); else ctx.lineTo(x, Y(v));
      lastX = x;
    }
    ctx.stroke();
  };
  const at = (arr, ia) => { if (!M) return NaN; const i = Math.floor(ia - M.base); return i >= 0 && i < arr.length ? arr[i] : NaN; };
  const flat = s.dead || !M;
  sweep(ecgC, (ia) => (flat ? 0 : at(M.ecg, ia)), -1.5, 2.5, '#35e08a', 0);
  sweep(artC, (ia) => (s.dead ? 0 : at(M ? M.art : [], ia)), 0, 200, '#ff6b6b', 26);
  // capnogramme : plateau à l'EtCO2, au rythme respiratoire, sur le même balayage
  const per = s.rr > 0 ? 60 / s.rr : Infinity;
  sweep(capC, (ia) => {
    if (!Number.isFinite(per) || s.dead) return 0;
    const ph = ((ia / fs) % per) / per, e = s.etco2;
    return ph < 0.4 ? 0 : ph < 0.45 ? e * (ph - 0.4) / 0.05 : ph < 0.9 ? e * (0.92 + 0.08 * (ph - 0.45) / 0.45) : e * (1 - (ph - 0.9) / 0.1);
  }, 0, 60, '#f2d45c', 26);
}

// ------------------------------------------------------------------ postes : pharmacie, pousse-seringues, machine
// Présentations commerciales (docs/ANESTHESIE_SOURCES.md, § Présentations) : aide à la
// préparation des seringues, pas des paramètres du modèle. Concentrations telles qu'étiquetées
// (sel pour la dexmédétomidine, la méthadone, l'atipamézole) ; la dose du modèle est celle de
// l'étiquette. Relevées dans les résumés de la base UE et de la BDPM (RCP non ouverts).
const PRES = {
  propofol: [['Vetofol, PropoVet', 10]],
  alfaxalone: [['Alfaxan Multidose', 10]],
  ketamine: [['Imalgène 1000, Kétamine 1000', 100]],
  dexmedetomidine: [['Dexdomitor 0,5 mg/mL', 0.5], ['Dexdomitor 0,1 mg/mL', 0.1]],
  methadone: [['Comfortan, Insistor', 10]],
  fentanyl: [['Fentadon', 0.05]],
  midazolam: [['midazolam 5 mg/mL (humain)', 5], ['midazolam 1 mg/mL (humain)', 1]],
  lidocaine: [['Lurocaïne, Lidor', 20]],
  bupivacaine: [['bupivacaïne 0,5 % (humain)', 5], ['bupivacaïne 0,25 % (humain)', 2.5]],
  atipamezole: [['Antisedan, Atipazole', 5]],
  naloxone: [['naloxone 0,4 mg/mL (humain)', 0.4]],
  acepromazine: [['Calmivet', 5]],
};
const presOf = (id) => (PRES[id] || [['concentration libre', 1]]).map(([n, c]) => [t(n), c]);
const CONC = Object.fromEntries(Object.entries(PRES).map(([k, v]) => [k, v[0][1]]));
const productOf = (id, c) => { const m = presOf(id).find(([, x]) => x === c); return m ? m[0] : t('concentration libre'); };
const n2 = (x, d = 2) => fmt(x, Math.abs(x) >= 10 ? 1 : d);
const agentName = (id) => { const a = A.list.agents.find((x) => x.id === id); return a ? tx(a.name) : id; };
const routesOf = (id) => { const a = A.list.agents.find((x) => x.id === id); return a ? ['iv', ...(a.routes.im ? ['im'] : []), ...(a.routes.sc ? ['sc'] : [])] : ['iv']; };

/** Débit perfusé par agent (mg/kg/h), somme des pousse-seringues en marche. */
function criOf(agent) {
  return A.pumps.filter((p) => p.on && p.agent === agent && p.left > 0).reduce((s, p) => s + (p.rate * p.conc) / A.bw, 0);
}
function syncCri(ctl, agent) {
  if (A.session) event(ctl, { type: 'cri', agent, mg_per_kg_h: criOf(agent) });
}
/** Volumes perfusés pendant `dt` s simulées ; arrêt automatique d'une seringue vide. */
function pumpTick(ctl, dt) {
  if (!(dt > 0)) return;
  for (const p of A.pumps) {
    if (!p.on) continue;
    p.left = Math.max(0, p.left - (p.rate * dt) / 3600);
    if (p.left <= 0) {
      p.on = false; syncCri(ctl, p.agent);
      A.last = log('model', T`pousse-seringue ${agentName(p.agent)} vide : perfusion arrêtée`, false);
    }
  }
}

function stations(started) {
  const L = A.list, P = A.prep, M = A.machine;
  if (!P.agent) P.agent = 'propofol'; if (!P.pAgent) P.pAgent = 'fentanyl';
  if (!M.vap && L.inhalants.length) M.vap = L.inhalants[0].id;
  const c0 = P.conc === '' ? CONC[P.agent] ?? 1 : +P.conc, pc0 = P.pConc === '' ? CONC[P.pAgent] ?? 1 : +P.pConc;
  const dis = started ? '' : 'disabled';
  const syr = A.syr.map((x) => {
    const r = routesOf(x.agent), frac = x.vol ? x.left / x.vol : 0;
    return `<div class="syr ${x.left <= 0 ? 'empty' : ''}">
      <div class="syr-head"><b>${esc(agentName(x.agent))}</b> ${n2(x.conc, 3)} mg/mL <span class="sub">${esc(productOf(x.agent, x.conc))}</span><button class="mini" data-syr-del="${x.id}" title="${t('jeter')}">✕</button></div>
      <div class="bar"><i style="width:${(100 * frac).toFixed(0)}%"></i></div>
      <div class="sub">${T`reste ${n2(x.left, 1)} / ${n2(x.vol, 1)} mL (${n2(x.left * x.conc)} mg)`}</div>
      <div class="row">
        <label>${t('Volume (mL)')} <input data-syr-vol="${x.id}" type="number" step="0.1" min="0" value="${x.inj ?? ''}"></label>
        <label>${t('Voie')} <select data-syr-route="${x.id}">${r.map((v) => `<option ${v === (x.route || 'iv') ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label>${t('Durée (s)')} <input data-syr-dur="${x.id}" type="number" min="0" value="${x.dur ?? 30}"></label>
        <button data-syr-go="${x.id}" ${dis || (x.left <= 0 ? 'disabled' : '')}>${t('Injecter')}</button>
      </div>
      <div class="sub dose" data-syr-dose="${x.id}">${x.inj ? `= ${n2((x.inj * x.conc) / A.bw, 3)} mg/kg` : ''}</div>
    </div>`;
  }).join('') || `<p class="sub">${t('Aucune seringue préparée.')}</p>`;
  const pumps = A.pumps.map((x) => `<div class="pump ${x.on ? 'on' : ''}">
      <div class="syr-head"><b>${esc(agentName(x.agent))}</b> ${n2(x.conc, 3)} mg/mL<button class="mini" data-pump-del="${x.id}" title="${t('retirer')}">✕</button></div>
      <div class="pump-lcd"><span data-pump-rate="${x.id}">${n2(x.rate, 1)} mL/h</span><span>${n2((x.rate * x.conc) / A.bw, 3)} mg/kg/h · ${n2((1000 * x.rate * x.conc) / A.bw / 60, 2)} µg/kg/min</span></div>
      <div class="bar"><i id="pump-bar-${x.id}" style="width:${(100 * x.left / x.vol).toFixed(0)}%"></i></div>
      <div class="sub" id="pump-left-${x.id}">${T`reste ${n2(x.left, 1)} / ${n2(x.vol, 1)} mL`}</div>
      <div class="row"><label>${t('Débit (mL/h)')} <input data-pump-newrate="${x.id}" type="number" step="0.1" min="0" value="${x.rate}"></label>
        <button data-pump-set="${x.id}">${t('Régler')}</button>
        <button data-pump-toggle="${x.id}" class="${x.on ? 'on' : ''}" ${dis || (x.left <= 0 ? 'disabled' : '')}>${x.on ? t('⏸ Pause') : t('▶ Démarrer')}</button></div>
    </div>`).join('') || `<p class="sub">${t('Aucun pousse-seringue préparé.')}</p>`;
  const inh = L.inhalants.find((i) => i.id === M.vap);
  const intub = A.snap && started ? A.snap.intubated : false;
  return `<div class="anesth-stations">
    <div class="card station">
      <h3>${t('💉 Pharmacie : seringues')}</h3>
      <div class="prep">
        <label>${t('Agent')} <select id="pr-agent">${opt(L.agents, P.agent, (a) => tx(a.name))}</select></label>
        <label>${t('Présentation')} <select id="pr-pres">${presOf(P.agent).map(([n, c]) => `<option value="${c}" ${c === c0 ? 'selected' : ''}>${T`${esc(n)} : ${n2(c, 3)} mg/mL`}</option>`).join('')}${presOf(P.agent).some(([, c]) => c === c0) ? '' : `<option selected>${t('autre')}</option>`}</select></label>
        <label>mg/mL <input id="pr-conc" type="number" step="any" min="0" value="${c0}"></label>
        <label>${t('Volume (mL)')} <input id="pr-vol" type="number" step="0.1" min="0" value="${P.vol}"></label>
        <button id="pr-go" class="primary">${t('Préparer')}</button>
      </div>
      <p class="sub">${T`${n2(c0 * P.vol)} mg, soit ${n2((c0 * P.vol) / A.bw, 3)} mg/kg pour ${fmt(A.bw, 1)} kg.`}</p>
      <div class="syr-list">${syr}</div>
    </div>
    <div class="card station">
      <h3>${t('⏱ Pousse-seringues (CRI)')}</h3>
      <div class="prep">
        <label>${t('Agent')} <select id="pp-agent">${opt(L.agents, P.pAgent, (a) => tx(a.name))}</select></label>
        <label>${t('mg/mL (dilution)')} <input id="pp-conc" type="number" step="any" min="0" value="${pc0}"></label>
        <label>${t('Volume (mL)')} <input id="pp-vol" type="number" step="1" min="0" value="${P.pVol}"></label>
        <label>${t('Débit (mL/h)')} <input id="pp-rate" type="number" step="0.1" min="0" value="${P.pRate}"></label>
        <button id="pp-go" class="primary">${t('Préparer')}</button>
      </div>
      <p class="sub">${T`${n2((P.pRate * pc0) / A.bw, 3)} mg/kg/h, soit ${n2((1000 * P.pRate * pc0) / A.bw / 60, 2)} µg/kg/min. Diluer : baisser la concentration.`}</p>
      <div class="syr-list">${pumps}</div>
    </div>
    <div class="card station machine">
      <h3>${t("🫁 Machine d'anesthésie")}</h3>
      <div class="mach-row"><span>${t('O₂ (gaz frais)')}</span><button class="mini" data-m="o2:-0.5">−</button><b>${fmt(M.o2, 1)} L/min</b><button class="mini" data-m="o2:0.5">+</button></div>
      <div class="mach-row"><span>${t('Circuit')}</span><select id="m-circuit"><option value="circle" ${M.circuit === 'circle' ? 'selected' : ''}>${t('filtre (réinhalation)')}</option><option value="non_rebreathing" ${M.circuit === 'non_rebreathing' ? 'selected' : ''}>${t('sans réinhalation')}</option></select></div>
      ${inh ? `<div class="mach-row"><span>${t('Vaporisateur')}</span><select id="m-vap">${opt(L.inhalants, M.vap, (i) => T`${tx(i.name)} (MAC ${fmt(i.mac_pct, 1)} %)`)}</select></div>
      <div class="mach-row vap"><span></span><button class="mini" data-m="pct:-0.25">−</button><b class="dial">${T`${fmt(M.pct, 2)} %`}</b><button class="mini" data-m="pct:0.25">+</button><button class="mini" data-m="pct:off">${t('fermer')}</button><span class="sub">${T`max ${fmt(inh.vaporizer_max_pct, 0)} %`}</span></div>` : ''}
      <div class="mach-row"><span>${t('Ventilateur')}</span><label>${t('FR')} <input id="m-rr" type="number" min="0" value="${M.rr}"></label><label>${t('VT mL/kg')} <input id="m-vt" type="number" min="0" value="${M.vt}"></label>
        <button id="m-vent" class="${M.vent ? 'on' : ''}" ${started && intub ? '' : 'disabled'}>${M.vent ? t('VC en marche') : t('VC arrêtée')}</button></div>
      <div class="mach-live" id="an-m-live"></div>
      <h3>${t('Patient')}</h3>
      <div class="row"><button id="m-intub" ${dis}>${intub ? t('Extuber') : t('Intuber et brancher')}</button>
        <button id="m-mask" ${started && !intub ? '' : 'disabled'}>${t('O₂ au masque')}</button></div>
      <div class="mach-live" id="an-m-extub"></div>
    </div>
  </div>`;
}

function wireStations(v, ctl, ev, rerender) {
  const g = (id) => document.getElementById(id), P = A.prep, M = A.machine;
  const val = (id) => { const x = parseFloat(g(id).value); return Number.isFinite(x) ? x : null; };
  const bind = (id, f, evName = 'onchange') => { const el = g(id); if (el) el[evName] = f; };
  bind('pr-agent', () => { P.agent = g('pr-agent').value; P.conc = ''; rerender(); });
  bind('pr-conc', () => { P.conc = g('pr-conc').value; rerender(); });
  bind('pr-pres', () => { const c = parseFloat(g('pr-pres').value); if (Number.isFinite(c)) { P.conc = String(c); rerender(); } });
  bind('pr-vol', () => { P.vol = val('pr-vol') ?? P.vol; rerender(); });
  bind('pr-go', () => {
    const conc = val('pr-conc'), vol = val('pr-vol');
    if (!(conc > 0 && vol > 0)) return;
    A.syr.push({ id: A.nextId++, agent: P.agent, conc, vol, left: vol, route: routesOf(P.agent).includes('im') && P.agent === 'dexmedetomidine' ? 'im' : 'iv', dur: 30 });
    note(T`seringue préparée : ${agentName(P.agent)} ${n2(conc)} mg/mL, ${n2(vol, 1)} mL`, true, { syringe: { agent: P.agent, mg_per_ml: conc, ml: vol } });
    rerender();
  }, 'onclick');
  bind('pp-agent', () => { P.pAgent = g('pp-agent').value; P.pConc = ''; rerender(); });
  bind('pp-conc', () => { P.pConc = g('pp-conc').value; rerender(); });
  bind('pp-vol', () => { P.pVol = val('pp-vol') ?? P.pVol; rerender(); });
  bind('pp-rate', () => { P.pRate = val('pp-rate') ?? P.pRate; rerender(); });
  bind('pp-go', () => {
    const conc = val('pp-conc'), vol = val('pp-vol'), rate = val('pp-rate');
    if (!(conc > 0 && vol > 0 && rate >= 0)) return;
    A.pumps.push({ id: A.nextId++, agent: P.pAgent, conc, vol, left: vol, rate, on: false });
    note(T`pousse-seringue préparé : ${agentName(P.pAgent)} ${n2(conc, 3)} mg/mL, ${n2(rate, 1)} mL/h`, true, { pump: { agent: P.pAgent, mg_per_ml: conc, ml: vol, ml_per_h: rate } });
    rerender();
  }, 'onclick');
  const find = (arr, id) => arr.find((x) => x.id === +id);
  for (const el of v.querySelectorAll('[data-syr-vol]')) el.oninput = () => {
    const x = find(A.syr, el.dataset.syrVol); x.inj = parseFloat(el.value) || null;
    const d = v.querySelector(`[data-syr-dose="${x.id}"]`); if (d) d.textContent = x.inj ? `= ${n2((x.inj * x.conc) / A.bw, 3)} mg/kg` : '';
  };
  for (const el of v.querySelectorAll('[data-syr-route]')) el.onchange = () => { find(A.syr, el.dataset.syrRoute).route = el.value; };
  for (const el of v.querySelectorAll('[data-syr-dur]')) el.onchange = () => { find(A.syr, el.dataset.syrDur).dur = parseFloat(el.value); };
  for (const el of v.querySelectorAll('[data-syr-go]')) el.onclick = () => {
    const x = find(A.syr, el.dataset.syrGo), ml = Math.min(x.inj || 0, x.left);
    if (!(ml > 0)) { A.last = { t_s: A.snap.t_s, text: t('indiquer le volume à injecter (mL)'), ok: false }; paintStatus(); return; }
    const route = x.route || 'iv', e = { type: 'bolus', agent: x.agent, mg_per_kg: (ml * x.conc) / A.bw, route };
    if (route === 'iv' && Number.isFinite(x.dur)) e.duration_s = x.dur;
    event(ctl, e);
    if (A.last && A.last.ok) { x.left -= ml; A.last.text += T` (${n2(ml, 2)} mL de la seringue)`; A.last.syringe = { mg_per_ml: x.conc, ml, ml_left: x.left }; }
    advance(ctl, 0.0001, v); rerender();
  };
  for (const el of v.querySelectorAll('[data-syr-del]')) el.onclick = () => { const x = find(A.syr, el.dataset.syrDel); note(T`seringue jetée : ${agentName(x.agent)} (reste ${n2(x.left, 1)} mL)`); A.syr = A.syr.filter((x) => x.id !== +el.dataset.syrDel); rerender(); };
  for (const el of v.querySelectorAll('[data-pump-set]')) el.onclick = () => {
    const x = find(A.pumps, el.dataset.pumpSet), r = parseFloat(v.querySelector(`[data-pump-newrate="${x.id}"]`).value);
    if (!(r >= 0)) return; x.rate = r;
    if (x.on) syncCri(ctl, x.agent);
    const e = note(T`${agentName(x.agent)} : débit ${n2(r, 1)} mL/h`); e.pump = { agent: x.agent, mg_per_ml: x.conc, ml_per_h: r, on: x.on }; rerender();
  };
  for (const el of v.querySelectorAll('[data-pump-toggle]')) el.onclick = () => {
    const x = find(A.pumps, el.dataset.pumpToggle); x.on = !x.on; syncCri(ctl, x.agent);
    if (A.last && A.last.ok) A.last.text = x.on ? T`pousse-seringue ${agentName(x.agent)} démarré (${n2(x.rate, 1)} mL/h)` : T`pousse-seringue ${agentName(x.agent)} en pause`;
    advance(ctl, 0.0001, v); rerender();
  };
  for (const el of v.querySelectorAll('[data-pump-del]')) el.onclick = () => {
    const x = find(A.pumps, el.dataset.pumpDel); A.pumps = A.pumps.filter((y) => y !== x); if (x.on) syncCri(ctl, x.agent);
    note(T`pousse-seringue retiré : ${agentName(x.agent)}`); rerender();
  };
  const live = (e) => { if (A.session) ev(e); else rerender(); };
  for (const el of v.querySelectorAll('[data-m]')) el.onclick = () => {
    const [k, d] = el.dataset.m.split(':');
    if (k === 'o2') { M.o2 = Math.max(0, Math.round((M.o2 + +d) * 10) / 10); live({ type: 'fresh_gas', l_min: M.o2 }); }
    if (k === 'pct') {
      const inh = A.list.inhalants.find((i) => i.id === M.vap);
      M.pct = d === 'off' ? 0 : Math.min(inh ? inh.vaporizer_max_pct : 8, Math.max(0, M.pct + +d));
      live({ type: 'vaporizer', agent: M.vap, pct: M.pct });
    }
  };
  bind('m-circuit', () => { M.circuit = g('m-circuit').value; live({ type: 'circuit', kind: M.circuit }); });
  bind('m-vap', () => {
    const old = M.vap; M.vap = g('m-vap').value;
    if (A.session && M.pct > 0) event(ctl, { type: 'vaporizer', agent: old, pct: 0 });
    M.pct = 0; rerender();
  });
  bind('m-rr', () => { M.rr = val('m-rr') ?? M.rr; if (M.vent) live({ type: 'ventilation', mode: 'controlled', rr: M.rr, vt_ml_kg: M.vt }); });
  bind('m-vt', () => { M.vt = val('m-vt') ?? M.vt; if (M.vent) live({ type: 'ventilation', mode: 'controlled', rr: M.rr, vt_ml_kg: M.vt }); });
  bind('m-vent', () => {
    M.vent = !M.vent;
    live(M.vent ? { type: 'ventilation', mode: 'controlled', rr: M.rr, vt_ml_kg: M.vt } : { type: 'ventilation', mode: 'spontaneous' });
    if (A.last && !A.last.ok) M.vent = false;
  }, 'onclick');
  bind('m-intub', () => {
    if (!A.session) return;
    if (A.snap.intubated) {
      event(ctl, { type: 'extubate' }); M.vent = false;
      if (M.pct > 0 && A.last) A.last.text += t(' (vaporisateur encore ouvert : sans effet sur le patient extubé)');
    } else event(ctl, { type: 'intubate' });
    advance(ctl, 0.0001, v); rerender();
  }, 'onclick');
  bind('m-mask', () => ev({ type: 'oxygen', on: A.snap.fio2 < 0.3 }), 'onclick');
}

/** Mise à jour à chaque pas : volumes des pompes, lecture de la machine, critères d'extubation. */
function paintStations() {
  const s = A.snap; if (!s) return;
  for (const x of A.pumps) {
    const b = document.getElementById(`pump-bar-${x.id}`), l = document.getElementById(`pump-left-${x.id}`);
    if (b) b.style.width = `${(100 * x.left / x.vol).toFixed(0)}%`;
    if (l) l.textContent = T`reste ${n2(x.left, 1)} / ${n2(x.vol, 1)} mL (perfusé ${n2(x.vol - x.left, 1)} mL)`;
  }
  const g = s.inhalants.find((i) => i.id === A.machine.vap);
  const live = document.getElementById('an-m-live');
  if (live) live.innerHTML = `${T`FiO₂ ${fmt(100 * s.fio2)} %`} · ${g ? T`Fi/Fe ${esc(g.id)} ${fmt(g.fi, 2)}/${fmt(g.fe, 2)} % (${fmt(g.brain_mac, 2)} MAC cérébrale)` : ''}
    · ${s.controlled ? T`ventilation contrôlée ${fmt(s.rr)}/min` : T`spontanée ${fmt(s.rr)}/min`}${s.apnea ? ` · <b class="warn">${t('apnée')}</b>` : ''}`;
  const ex = document.getElementById('an-m-extub');
  if (ex) {
    const r = s.reflexes, d = s.depth, vapOpen = A.machine.pct > 0;
    const ok = (b) => (b ? '✓' : '✗');
    if (s.intubated) {
      const ready = r.swallowing && !s.controlled && !s.apnea;
      ex.innerHTML = `<b>${t('Intubé, branché au circuit.')}</b> ${t("Critères d'extubation :")} ${ok(r.swallowing)} ${t('déglutition')} · ${ok(!s.controlled)} ${t('ventilation spontanée')} · ${ok(!s.apnea)} ${t("pas d'apnée")} · ${ok(!vapOpen)} ${t('vaporisateur fermé')}
        <br>${ready ? `<b class="ok">${t('Extubation possible.')}</b>` : t('Extubation prématurée : risque d’hypoxémie et d’obstruction (non modélisée).')} ${T`Conscience ${fmt(100 * d.awareness)} %.`}`;
    } else {
      ex.innerHTML = `<b>${t('Non intubé')}</b> (${s.fio2 > 0.3 ? t('O₂ au masque') : t('air ambiant')}). ${t('Intubation possible :')} ${ok(!r.swallowing)} ${t('déglutition abolie')} · ${T`tonus de la mâchoire ${[t('absent'), t('diminué'), t('présent')][r.jaw_tone]}.`}`;
    }
  }
}
