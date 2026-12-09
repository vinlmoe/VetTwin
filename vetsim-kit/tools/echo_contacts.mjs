#!/usr/bin/env node
// Cohérence des formes de la scène de web/echo.js : surfaces de contact sans paroi entre des cavités qui
// ne communiquent pas (OG–OD, OG–Ao, OD–Ao, Ao–AP, VD–Ao…), sur une grille 3D du repère cardiaque, en
// télédiastole et en télésystole, et volumes de sang de chaque région. Les communications normales
// (VG–OG par l'orifice mitral, VG–Ao, VD–OD, VD–AP et les vestibules valvulaires) ne sont pas comptées.
// Usage (depuis vetsim-kit/) :
//   cargo run -q --release -p vetsim-api --example echo_dump -- --bw 30 [--disease mmvd:0.9] > /tmp/e30.json
//   node tools/echo_contacts.mjs /tmp/e30.json [...] [--step 0.08]
// Sortie : une ligne JSON par fichier et par instant ; contacts en cm², volumes en mL.
import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
globalThis.fetch = async (u) => { const p = fileURLToPath(u); return { ok: fs.existsSync(p), json: async () => JSON.parse(fs.readFileSync(p, 'utf8')) }; };
const { _internals: I } = await import(new URL('../web/echo.js', import.meta.url));

const N = { 1: 'VG', 2: 'VD', 3: 'OG', 4: 'OD', 5: 'Ao', 6: 'VM', 7: 'VT', 8: 'AP' };
const RG = I.RG;
const pair = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
const OK = new Set([pair(RG.LV, RG.LA), pair(RG.LV, RG.AO), pair(RG.LV, RG.MV), pair(RG.LA, RG.MV),
  pair(RG.RV, RG.RA), pair(RG.RV, RG.TV), pair(RG.RA, RG.TV), pair(RG.RV, RG.PA)]);
const args = process.argv.slice(2), si = args.indexOf('--step');
const step = si >= 0 ? +args[si + 1] : 0.08;
const files = args.filter((a, i) => !a.startsWith('--') && (si < 0 || i !== si + 1));
for (const file of files) {
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const [lab, t] of [['TD', r.echo.truth.instants[1][0]], ['TS', r.echo.truth.instants[1][1]]]) {
    const sc = I.buildScene(r), G = I.frameGeometry(r, sc, t);
    const R = Math.max(G.epiD, 4) / 2 + 4, z0 = -Math.max(G.la[2], G.ra[2], G.aoLen) - 1.5, z1 = G.epiL + 0.5;
    const nx = Math.ceil(2 * R / step), nz = Math.ceil((z1 - z0) / step), grid = new Uint8Array(nx * nx * nz);
    for (let k = 0; k < nz; k++) for (let j = 0; j < nx; j++) for (let i = 0; i < nx; i++) {
      const h = [-R + i * step, -R + j * step, z0 + k * step], p = I.fromHeart(sc, h);
      if (I.classify(sc, G, p[0], p[1], p[2], h[0], h[1], h[2], t) === I.T.BLOOD) grid[(k * nx + j) * nx + i] = I.region();
    }
    const at = (i, j, k) => (i < 0 || j < 0 || k < 0 || i >= nx || j >= nx || k >= nz ? 0 : grid[(k * nx + j) * nx + i]);
    const cnt = {}, vol = {};
    for (let k = 0; k < nz; k++) for (let j = 0; j < nx; j++) for (let i = 0; i < nx; i++) {
      const a = at(i, j, k); if (!a) continue;
      vol[N[a]] = (vol[N[a]] || 0) + step ** 3;
      for (const [di, dj, dk] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
        const b = at(i + di, j + dj, k + dk);
        if (!b || b === a || OK.has(pair(a, b))) continue;
        const key = [N[Math.min(a, b)], N[Math.max(a, b)]].join('–');
        cnt[key] = (cnt[key] || 0) + step * step;
      }
    }
    const rd = (o, n) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, +v.toFixed(n)]));
    console.log(JSON.stringify({ file, bw: r.echo.bw, instant: lab, contacts_cm2: rd(cnt, 2), volumes_ml: rd(vol, 1) }));
  }
}
