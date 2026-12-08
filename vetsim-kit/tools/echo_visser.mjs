#!/usr/bin/env node
// Mesures de l'OG et du VG de Visser et al. 2019 (J Vet Intern Med 33:1909-1920, PMC6766555) reproduites
// dans la coupe simulée parasternale droite grand axe 4 cavités de web/echo.js : ligne charnière-charnière
// de l'anneau mitral, grand axe perpendiculaire en son milieu, Simpson monoplan, LAD à mi-hauteur de l'OG
// parallèlement à l'anneau (télésystole), LVID entre 25 et 45 % de la longueur (télédiastole, télésystole).
// Usage (depuis vetsim-kit/) :
//   cargo run -q -p vetsim-api --example echo_dump -- --bw 30 > /tmp/e30.json
//   node tools/echo_visser.mjs /tmp/e30.json [...]
// Sortie : une ligne JSON par fichier, puis le tableau normalisé (cm/kg^b, mL/kg) à comparer aux
// intervalles de référence de l'article.
import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
globalThis.fetch = async (u) => { const p = fileURLToPath(u); return { ok: fs.existsSync(p), json: async () => JSON.parse(fs.readFileSync(p, 'utf8')) }; };
const { _internals: I } = await import(new URL('../web/echo.js', import.meta.url));

const STEP = 0.02; // cm
function planeMap(sc, G, f, t, half) {
  // carte des régions dans le plan de coupe : coordonnées (x latéral, y profondeur)
  const W = Math.round(2 * half / STEP), H = Math.round(2 * half / STEP), reg = new Uint8Array(W * H);
  const y0 = f.depthC - half;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const dx = -half + i * STEP, dy = y0 + j * STEP;
    const p = [0, 1, 2].map((k) => f.P[k] + f.b[k] * dy + f.L[k] * dx), h = I.toHeart(sc, p);
    const id = I.classify(sc, G, p[0], p[1], p[2], h[0], h[1], h[2], t);
    reg[j * W + i] = id === 7 ? I.region() : 0;
  }
  return { W, H, reg, x0: -half, y0 };
}
const to2 = (sc, f, h) => { const p = I.fromHeart(sc, h), d = [0, 1, 2].map((k) => p[k] - f.P[k]); return [d[0] * f.L[0] + d[1] * f.L[1] + d[2] * f.L[2], d[0] * f.b[0] + d[1] * f.b[1] + d[2] * f.b[2], d[0] * f.n[0] + d[1] * f.n[1] + d[2] * f.n[2]]; };
function hinges(sc, G, f) {
  // intersection de l'anneau mitral (cercle de la base) avec le plan de coupe
  const pts = []; let prev = null;
  for (let a = 0; a <= 720; a++) {
    const th = a / 720 * 2 * Math.PI, q = to2(sc, f, [G.M[0] + G.rm * Math.cos(th), G.M[1] + G.rm * Math.sin(th), 0]);
    if (prev && Math.sign(prev[2]) !== Math.sign(q[2])) pts.push([(prev[0] + q[0]) / 2, (prev[1] + q[1]) / 2]);
    prev = q;
  }
  return pts.slice(0, 2);
}
function chamber(m, set, A, B) {
  // aire, grand axe (du milieu de l'anneau, perpendiculaire à la ligne charnière), Simpson monoplan, largeur à mi-hauteur
  const mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], u = [B[0] - A[0], B[1] - A[1]], ul = Math.hypot(...u); u[0] /= ul; u[1] /= ul;
  let nrm = [-u[1], u[0]];
  // côté de la cavité
  const s = [], w = [];
  let area = 0;
  for (let j = 0; j < m.H; j++) for (let i = 0; i < m.W; i++) {
    if (!set.has(m.reg[j * m.W + i])) continue;
    const x = m.x0 + i * STEP, y = m.y0 + j * STEP, h = (x - mid[0]) * nrm[0] + (y - mid[1]) * nrm[1];
    s.push(h); w.push((x - mid[0]) * u[0] + (y - mid[1]) * u[1]);
  }
  // oriente la normale vers la cavité (médiane des points)
  const med = s.slice().sort((a, b) => a - b)[s.length >> 1];
  const bins = new Map();
  for (let k = 0; k < s.length; k++) {
    const h = s[k] * Math.sign(med); if (h < 0) continue;
    area += STEP * STEP;
    const b = Math.floor(h / STEP); const o = bins.get(b) || [1e9, -1e9]; o[0] = Math.min(o[0], w[k]); o[1] = Math.max(o[1], w[k]); bins.set(b, o);
  }
  // grand axe : bins contigus depuis l'anneau
  let L = 0; while (bins.has(L)) L++;
  let vol = 0, maxW = 0; const wid = [];
  for (let b = 0; b < L; b++) { const [a, c] = bins.get(b); const wd = c - a + STEP; wid.push(wd); vol += Math.PI / 4 * wd * wd * STEP; }
  const len = L * STEP;
  return { area, len, vol, wid, widAt: (fr) => { const a = Math.floor(fr[0] * L), b = Math.max(a + 1, Math.floor(fr[1] * L)); return Math.max(...wid.slice(a, b)); }, mid: wid[Math.floor(L / 2)] };
}
const [, , ...files] = process.argv;
const rows = [];
for (const file of files) {
  const r = JSON.parse(fs.readFileSync(file, 'utf8')), E = r.echo, bw = E.bw, tr = E.truth, [ted, tes] = tr.instants[1];
  const sc = I.buildScene(r);
  const Ged = I.frameGeometry(r, sc, ted), vw = I.views(sc, Ged), pose = I.solveView(sc, Ged, vw[0], ted), f = I.probeFrame(sc, pose);
  f.n = [f.b[1] * f.L[2] - f.b[2] * f.L[1], f.b[2] * f.L[0] - f.b[0] * f.L[2], f.b[0] * f.L[1] - f.b[1] * f.L[0]];
  const out = { bw };
  for (const [tag, t] of [['d', ted], ['s', tes]]) {
    const G = I.frameGeometry(r, sc, t), [A, B] = hinges(sc, G, f);
    if (!B) { out['err' + tag] = 'anneau hors plan'; continue; }
    f.depthC = (A[1] + B[1]) / 2;
    const half = 4.5 * Math.cbrt(bw) / Math.cbrt(30) * 1.6, m = planeMap(sc, G, f, t, half);
    const lv = chamber(m, new Set([1, 6]), A, B);
    out['LVA' + tag] = lv.area; out['LVL' + tag] = lv.len; out['LVV' + tag] = lv.vol; out['LVID' + tag] = lv.widAt([0.25, 0.45]);
    if (tag === 's') { const la = chamber(m, new Set([3]), A, B); out.LAA = la.area; out.LAL = la.len; out.LAV = la.vol; out.LAD = la.mid; }
    out['ann' + tag] = Math.hypot(B[0] - A[0], B[1] - A[1]);
  }
  out.truth = { lvidd: tr.lvidd, lvids: tr.lvids, ef: tr.ef, la_max: tr.la_max, la_ao: tr.la_ao, ao: tr.ao };
  rows.push(out); console.log(JSON.stringify(out, (k, v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v));
}
console.log('kg  LVIDd/BW^.316 LVIDs/BW^.351 LAD/BW^.309 LAV mL/kg LVVd mL/kg LVVs mL/kg FE%');
for (const o of rows) {
  const b = o.bw, f = (x) => x.toFixed(2);
  console.log(b, f(o.LVIDd / b ** 0.316), f(o.LVIDs / b ** 0.351), f(o.LAD / b ** 0.309), f(o.LAV / b), f(o.LVVd / b), f(o.LVVs / b), (100 * (o.LVVd - o.LVVs) / o.LVVd).toFixed(1));
}
console.log('IR 95 % (Visser 2019) : 1.15-1.55  0.68-1.09  1.19-1.56  0.68-1.62  1.45-2.99  0.40-1.35  46.7-80.7');
