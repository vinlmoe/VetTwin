// Échocardiographie virtuelle (prototype) : image formée par une physique simplifiée sur une
// scène 3D dont la géométrie vient du modèle (API `echo`).
// - Géométrie : diamètre, longueur et paroi du VG (volume myocardique conservé), croissant du
//   VD, oreillettes observées (volumes), ouvertures valvulaires suivant les débits : tout est
//   calculé par le moteur à chaque instant ; ce fichier ne fait que placer ces formes dans un
//   thorax schématique (`render` de modules/echo.json, evidence D).
// - Image : diffuseurs attachés aux tissus (le speckle suit le myocarde), réflexion spéculaire
//   aux interfaces (impédances), atténuation en f·profondeur, ombre des côtes, réverbération
//   pleurale (lignes A), réponse impulsionnelle axiale et latérale (focalisation), compression
//   logarithmique, gain, TGC.
// - Sonde : point de contact sur la paroi thoracique et trois angles ; option gyroscope du
//   téléphone (DeviceOrientation).
// Usage pédagogique uniquement.

// t et T sont déjà pris ici (temps, tissus) : les fonctions de traduction sont importées sous _t et _T.
import { t as _t, T as _T, DEC } from './i18n.js';

const D2R = Math.PI / 180;
const T = { AIR: 0, WALL: 1, BONE: 2, LUNG: 3, FAT: 4, PERI: 5, MYO: 6, BLOOD: 7, VALVE: 8 };
const TISSUE_KEY = ['', 'wall', 'bone', 'lung', 'fat', 'peri', 'myo', 'blood', 'valve'];

// ------------------------------------------------------------------ vecteurs
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const rotAbout = (v, k, ang) => { // Rodrigues
  const c = Math.cos(ang), s = Math.sin(ang), kv = cross(k, v), kd = dot(k, v);
  return [v[0] * c + kv[0] * s + k[0] * kd * (1 - c), v[1] * c + kv[1] * s + k[1] * kd * (1 - c), v[2] * c + kv[2] * s + k[2] * kd * (1 - c)];
};

function bulletR(d, l, z) {
  if (z < 0 || z > l) return 0;
  const h = l / 2;
  if (z <= h) return d / 2;
  const u = (z - h) / h;
  return (d / 2) * Math.sqrt(Math.max(0, 1 - u * u));
}

// ------------------------------------------------------------------ bruit attaché aux tissus
function hash3(x, y, z) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h >>> 0;
}
const SPK = new Float32Array(2);
const CELL = 0.03; // cm : maille des diffuseurs (plus fine que la réponse impulsionnelle)
// Bruit de valeur lisse (trilinéaire) dans [-1, 1] : irrégularités de forme (trabéculations).
function vnoise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), sz = fz * fz * (3 - 2 * fz);
  const v = (a, b, c) => hash3(ix + a, iy + b, iz + c) / 2147483648 - 1;
  const l = (a, b, u) => a + (b - a) * u;
  return l(l(l(v(0, 0, 0), v(1, 0, 0), sx), l(v(0, 1, 0), v(1, 1, 0), sx), sy),
    l(l(v(0, 0, 1), v(1, 0, 1), sx), l(v(0, 1, 1), v(1, 1, 1), sx), sy), sz);
}
// Facteur local de rétrodiffusion posé par la classification (bords endocardiques, couches pariétales).
let BST = 1;
const TEX = 0.15; // cm : maille de la microstructure (densité locale des diffuseurs)
// Modulation lognormale de la rétrodiffusion, attachée au tissu (aspect granuleux hétérogène).
function texture(mx, my, mz) {
  const h = hash3(Math.floor(mx / TEX) + 7919, Math.floor(my / TEX), Math.floor(mz / TEX));
  const u1 = (h + 1) / 4294967297, u2 = (Math.imul(h ^ 0x27d4eb2d, 0x165667b1) >>> 0) / 4294967296;
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}
const TEX_SD = [0, 1.1, 0.3, 0.3, 0.9, 0.6, 1.6, 0, 0.3]; // écart-type de ln(rétrodiffusion) par tissu
function scatter(mx, my, mz) {
  const h1 = hash3(Math.floor(mx / CELL), Math.floor(my / CELL), Math.floor(mz / CELL));
  const h2 = Math.imul(h1 ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  const u1 = (h1 + 1) / 4294967297, u2 = h2 / 4294967296;
  const r = Math.sqrt(-2 * Math.log(u1));
  SPK[0] = r * Math.cos(2 * Math.PI * u2); SPK[1] = r * Math.sin(2 * Math.PI * u2);
}

// ------------------------------------------------------------------ cœur segmenté sur scanner
// Rodero et al. 2021, cohorte de cœurs sains à quatre cavités (Zenodo 10.5281/zenodo.4590294,
// CC BY 4.0), cœur n° 18, prétraité par tools/heart_mesh.py (heart_mesh.json, mm, repère cardiaque).
// ANATOMIE HUMAINE, faute de segmentation canine ouverte à cavités étiquetées : seule la forme est
// reprise (endocarde et épicarde des ventricules, septums, lumières des oreillettes et de l'aorte,
// position des anneaux) ; toutes les dimensions viennent du moteur à chaque instant.
let MESH = null;
try {
  const res = await fetch(new URL('./heart_mesh.json', import.meta.url));
  if (res.ok) MESH = prepMesh(await res.json());
} catch (e) { MESH = null; } // sans maillage : scène schématique

function prepMesh(j) {
  const P = j.polar, nz = P.nz, np = P.nphi, tab = (k) => Float32Array.from(P[k]);
  const a = tab('lv_endo'), b = tab('lv_epi'), c = tab('rv_endo'), d = tab('rv_epi');
  // références équatoriales (30 à 60 % de la longueur) : rayon endocardique et paroi du VG, paroi du VD
  let a0 = 0, w0 = 0, n0 = 0, rw0 = 0, nr = 0;
  for (let i = Math.round(0.3 * (nz - 1)); i <= Math.round(0.6 * (nz - 1)); i++) for (let q = 0; q < np; q++) {
    const k = i * np + q;
    a0 += a[k]; w0 += b[k] - a[k]; n0++;
    if (c[k] - b[k] > 2) { rw0 += d[k] - c[k]; nr++; }
  }
  a0 /= n0; w0 /= n0; rw0 /= Math.max(1, nr);
  // Mesures aux calipers. Le diamètre du VG se mesure du septum à la paroi libre (mode TM, coupe
  // parasternale) : la référence d'échelle est le rayon endocardique moyen dans ces deux directions
  // (±10°), de 30 à 50 % de la longueur, et non la moyenne sur le tour (le VG du maillage est ovale).
  { let sa = 0, na = 0;
    for (let i = Math.round(0.3 * (nz - 1)); i <= Math.round(0.5 * (nz - 1)); i++) for (const q0 of [0, np / 2]) for (let dq = -2; dq <= 2; dq++) { sa += a[i * np + ((q0 + dq + np) % np)]; na++; }
    a0 = sa / na; }
  // Épaisseur de paroi du VG : le modèle donne le septum et la paroi libre égaux ; le motif du maillage
  // est rapporté à sa moyenne au niveau de mesure (30 à 45 % de la longueur) dans chaque direction
  // (lissée sur ±15°) : à ce niveau, la paroi vaut w partout ; le long du cœur (base, apex), le motif du maillage est conservé.
  const wn = new Float32Array(nz * np);
  { const wq = new Float32Array(np);
    for (let q = 0; q < np; q++) { let sw = 0, nw = 0; for (let i = Math.round(0.3 * (nz - 1)); i <= Math.round(0.45 * (nz - 1)); i++) for (let dq = -3; dq <= 3; dq++) { sw += b[i * np + ((q + dq + np) % np)] - a[i * np + ((q + dq + np) % np)]; nw++; } wq[q] = Math.max(1, sw / nw); }
    for (let i = 0; i < nz; i++) for (let q = 0; q < np; q++) wn[i * np + q] = (b[i * np + q] - a[i * np + q]) / wq[q]; }
  const dec = (b64) => { const s = atob(b64), q = new Int8Array(s.length); for (let i = 0; i < s.length; i++) q[i] = (s.charCodeAt(i) << 24) >> 24; return q; };
  const lu = j.lumens;
  // lumières de la base : OG, OD, aorte (avec la chambre de chasse du VG au-dessus du plan de la base)
  const lobes = ['la', 'ra', 'ao'].map((k) => ({ q: dec(lu.grids[k]), o: lu.origin, h: lu.h, n: lu.n, qs: lu.q, cen: lu.centroids[k], vol: lu.volumes[k] }));
  // OG : le rapport OG/Ao se mesure en petit axe de la base, dans un plan qui montre à la fois les cusps
  // aortiques et le corps de l'OG. Référence : la corde de l'OG sur la droite qui joint le centre de
  // l'aorte au niveau des cusps (0,3 diamètre au-dessus de l'anneau) au centre de l'OG.
  const R = j.rings, nA = norm(R.aortic.axis), sv = 0.6 * R.aortic.r, p0 = add(R.aortic.c, mul(nA, sv));
  const ur = norm(sub(lobes[0].cen, p0)), ut = norm(cross(nA, ur));
  let dr = 0;
  for (let q = 0; q < 100; q += 0.25) if (sdfAt(lobes[0], p0[0] + ur[0] * q, p0[1] + ur[1] * q, p0[2] + ur[2] * q) < 0) dr += 0.25;
  const laAxes = { u: [ur, ut, cross(ur, ut)], dr, sv };
  // OD : axes principaux de la lumière (du plus court au plus long), pour l'ellipsoïde du modèle canin
  const raAxes = principalAxes(lobes[1]);
  return { nz, np, a, b, c, d, wn, laAxes, raAxes, a0, w0, rw0, R0: a0 + w0, L: j.lv_length, zc: j.lv_cavity_length / j.lv_length,
    lo: j.bounds.lo, hi: j.bounds.hi, centroid: j.bounds.centroid, lobes, rings: j.rings };
}
// Table polaire (zn ∈ [0, 1] de la base à l'apex, φ depuis e1 vers e2), interpolation bilinéaire.
function polarAt(m, tab, ph, zn) {
  const x = Math.min(Math.max(zn, 0), 1) * (m.nz - 1), i = Math.min(m.nz - 2, Math.floor(x)), f = x - i;
  let y = (ph / (2 * Math.PI)) * m.np; y -= Math.floor(y / m.np) * m.np;
  const a = Math.floor(y) % m.np, b = (a + 1) % m.np, g = y - Math.floor(y);
  const r0 = tab[i * m.np + a] * (1 - g) + tab[i * m.np + b] * g, r1 = tab[(i + 1) * m.np + a] * (1 - g) + tab[(i + 1) * m.np + b] * g;
  return r0 * (1 - f) + r1 * f;
}
// Distance signée (mm, négative dedans) d'une grille {q, o, h, n, qs} : enveloppe du maillage ou lobe ; trilinéaire, loin dehors hors grille.
// Axes principaux (vecteurs unitaires, du moins au plus étendu) des points intérieurs d'une grille de distance.
function principalAxes(g) {
  const n = g.n, C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], m = [0, 0, 0];
  let w = 0;
  const pts = [];
  for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) {
    if (g.q[(i * n[1] + j) * n[2] + k] >= 0) continue;
    const p = [g.o[0] + i * g.h, g.o[1] + j * g.h, g.o[2] + k * g.h]; pts.push(p); w++;
    for (let a = 0; a < 3; a++) m[a] += p[a];
  }
  for (let a = 0; a < 3; a++) m[a] /= w || 1;
  for (const p of pts) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += (p[a] - m[a]) * (p[b] - m[b]);
  // Jacobi (matrice symétrique 3×3)
  const V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 30; sweep++) for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
    if (Math.abs(C[p][q]) < 1e-12) continue;
    const th = 0.5 * Math.atan2(2 * C[p][q], C[q][q] - C[p][p]), c = Math.cos(th), sn = Math.sin(th);
    for (let k = 0; k < 3; k++) { const a = C[k][p], b = C[k][q]; C[k][p] = c * a - sn * b; C[k][q] = sn * a + c * b; }
    for (let k = 0; k < 3; k++) { const a = C[p][k], b = C[q][k]; C[p][k] = c * a - sn * b; C[q][k] = sn * a + c * b; }
    for (let k = 0; k < 3; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - sn * b; V[k][q] = sn * a + c * b; }
  }
  return [0, 1, 2].sort((a, b) => C[a][a] - C[b][b]).map((a) => [V[0][a], V[1][a], V[2][a]]);
}
// minimum adouci (polynomial) : raccord arrondi de rayon ~k entre deux champs de distance
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };
function sdfAt(m, x, y, z) {
  const fx = (x - m.o[0]) / m.h, fy = (y - m.o[1]) / m.h, fz = (z - m.o[2]) / m.h;
  const n = m.n;
  if (fx < 0 || fy < 0 || fz < 0 || fx >= n[0] - 1 || fy >= n[1] - 1 || fz >= n[2] - 1) return 30;
  const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz), ax = fx - ix, ay = fy - iy, az = fz - iz;
  const q = m.q, s1 = n[2], s0 = n[1] * n[2], b = ix * s0 + iy * s1 + iz;
  const l = (u, v, w) => u + (v - u) * w;
  const c00 = l(q[b], q[b + s0], ax), c10 = l(q[b + s1], q[b + s0 + s1], ax), c01 = l(q[b + 1], q[b + s0 + 1], ax), c11 = l(q[b + s1 + 1], q[b + s0 + s1 + 1], ax);
  return l(l(c00, c10, ay), l(c01, c11, ay), az) * m.qs;
}

// ------------------------------------------------------------------ scène statique
function buildScene(r) {
  const E = r.echo, R = E.render, bw = E.bw, k13 = Math.cbrt(bw), st = E.static;
  const th = R.thorax, X = th.width_cm_per_kg13 * k13 / 2, Y = th.depth_cm_per_kg13 * k13 / 2;
  const wall = th.wall_cm_per_kg13 * k13;
  const ribSp = th.rib_spacing_cm_per_kg13 * k13, ribW = th.rib_width_cm_per_kg13 * k13;
  const hz = R.heart, lref = st.lv_ref, mesh = MESH;
  const center = [hz.center_frac[0] * X, hz.center_frac[1] * Y, hz.center_frac[2] * Y];
  // orientation (placeholders documentés, evidence D) : axe du VG (base → apex) ventral, caudal et
  // vers la gauche ; septum (VG → VD) vers la droite et crânialement, tourné autour de l'axe. Le
  // cœur segmenté n'impose que la forme, pas l'orientation dans le thorax du chien.
  const tilt = hz.long_axis_tilt_deg * D2R, yaw = hz.long_axis_yaw_deg * D2R;
  const e3 = norm([Math.sin(yaw), -Math.cos(tilt), -Math.sin(tilt)]);
  let e1 = norm(sub([-1, 0, 0.35], mul(e3, dot([-1, 0, 0.35], e3))));
  e1 = norm(rotAbout(e1, e3, hz.septum_roll_deg * D2R));
  const e2 = cross(e3, e1);
  let heartLen, origin, Smm = 0;
  if (mesh) {
    // échelle : rayon épicardique équatorial du VG du maillage = celui du VG de référence du modèle
    Smm = ((lref.d + 2 * lref.w) / 2) / mesh.R0; // cm par mm du maillage
    heartLen = (mesh.hi[2] - mesh.lo[2]) * Smm;
    const c = mesh.centroid;
    origin = sub(center, mul(add(add(mul(e1, c[0]), mul(e2, c[1])), mul(e3, c[2])), Smm));
    // mise en place dans le thorax : fitDynamic, une fois la scène construite
  } else {
    heartLen = lref.l + lref.w + 0.6 * Math.cbrt(E.truth.la_max || 20) * 1.3;
    // origine du repère cardiaque : centre de la base du VG
    origin = sub(center, mul(e3, heartLen / 2 - 0.6 * Math.cbrt(E.truth.la_max || 20) * 1.3));
  }
  const nR = th.n_ribs, ribs = [];
  for (let i = 0; i < nR; i++) ribs.push(center[2] + (i - (nR - 1) / 2) * ribSp);
  const tis = TISSUE_KEY.map((k) => (k ? R.tissues[k] : { alpha_db_cm_mhz: 0, backscatter: 0, z: 0.0004 }));
  const sc = {
    bw, X, Y, wall, keel: th.ventral_taper || 0, Xi: X - wall, Yi: Y - wall, Xr: X - 0.25 * wall, Yr: Y - 0.25 * wall,
    ribs, ribW, notchY: hz.lung_notch_y_frac * Y, notchYL: (hz.lung_notch_y_frac - 0.45) * Y, e1, e2, e3, origin, center,
    origin0: origin.slice(), epiLmax: Math.max(...E.series.lv_l.map((x, i) => x + E.series.lv_w[i])),
    zLo: center[2] - heartLen * 0.75, zHi: center[2] + heartLen * 0.75, tis,
    geo: E.geometry, st, mesh, Smm, heartLen,
    // tronc pulmonaire : anneau du Doppler (continuité) et diamètre du tronc du modèle (AP/Ao, suit la PAPs)
    apu: E.doppler?.static?.a_pu || Math.PI * (st.ao_d / 2) ** 2, mpaD: st.mpa_d || 0.92 * st.ao_d,
    // profondeur d'image par défaut réglée sur le poids ; avec le maillage, remplacée plus bas par la
    // taille du cœur. Profondeur utile pour cadrer les repères d'une coupe : 92 % de celle-ci.
    defDepth: Math.round(Math.min(18, Math.max(5, 4.2 * k13)) * 2) / 2,
  };
  sc.keyDepth = mesh ? 0.92 * sc.defDepth : 9.5;
  if (mesh) {
    // anneau tricuspide : il doit tenir dans la cavité du VD à tout instant, donc au plus petit volume
    const v = r.series.v_rv, imin = v.reduce((b, x, i) => (x < v[b] ? i : b), 0);
    sc.vopen = leafletMotion(r);
    sc.place = {};
    sc.place.rt = frameGeometry(r, sc, Math.min(imin, v.length - 2) / r.fs).rt;
    fitDynamic(r, sc);
    // profondeur par défaut sur la taille du cœur, comme l'opérateur qui cadre le cœur entier : distance
    // maximale sur le cycle de l'apex épicardique au toit de l'OG (la plus grande dimension du cœur
    // gauche, coupe apicale), multipliée par un facteur réglé pour que le chien sain garde la profondeur
    // de l'ancienne règle sur le poids (render.heart.default_depth_per_extent, placeholder D)
    const kd = hz.default_depth_per_extent;
    if (kd) {
      sc.heartExtent = heartExtent(r, sc);
      sc.defDepth = Math.round(Math.min(20, Math.max(5, kd * sc.heartExtent)) * 2) / 2;
      sc.keyDepth = 0.92 * sc.defDepth;
    }
  }
  return sc;
}

// Plus grande dimension du cœur gauche sur le cycle : de l'apex épicardique au toit de l'OG (même
// repère que la coupe apicale), aux instants de volume maximal du VG, de l'OG et de l'OD.
function heartExtent(r, sc) {
  const S = r.echo.series, n = S.lv_d.length, arg = (a) => a.reduce((b, x, i) => (x > a[b] ? i : b), 0);
  let D = 0;
  for (const i of new Set([arg(S.lv_d), arg(S.la_v), arg(S.ra_v)])) {
    const G = frameGeometry(r, sc, Math.min(i, n - 2) / r.fs), roof = laRoofOf(G);
    D = Math.max(D, Math.hypot(roof[0], roof[1], roof[2] - G.epiL));
  }
  return D;
}
// toit de l'OG (à l'opposé de l'anneau mitral), en coordonnées du cœur
function laRoofOf(G) {
  const M = [G.M[0], G.M[1], 0];
  return [G.LAc[0] + 0.9 * (G.LAc[0] - M[0]), G.LAc[1] + 0.9 * (G.LAc[1] - M[1]), 1.9 * G.LAc[2]];
}
// Mouvement des feuillets : écartement mitral et tricuspide calculé par le moteur (API `echo`,
// séries mi_leaflet et tr_leaflet : grande ouverture à l'onde E en 45 ms, demi-fermeture en
// diastasis, réouverture à l'onde A ; Laniado 1975, Yellin 1981). Cusps aortiques : ouverture du
// moteur, lissée sur la même durée (affichage).
function leafletMotion(r) {
  const S = r.echo.series, fs = r.fs, hw = Math.max(1, Math.round(0.0225 * fs));
  const smooth = (a) => {
    const n = a.length, c = new Float64Array(n + 1), o = new Float32Array(n);
    for (let i = 0; i < n; i++) c[i + 1] = c[i] + a[i];
    for (let i = 0; i < n; i++) { const lo = Math.max(0, i - hw), hi = Math.min(n, i + hw + 1); o[i] = (c[hi] - c[lo]) / (hi - lo); }
    return o;
  };
  return { mi: S.mi_leaflet, tr: S.tr_leaflet, ao: smooth(S.ao_open.map((x) => Math.pow(x, 0.7))),
    pu: S.pu_open ? smooth(S.pu_open.map((x) => Math.pow(x, 0.7))) : null };
}
// Mise en place vérifiée aux instants de plus grand volume (VG, OG, OD) : tout point du cœur (y
// compris ses vaisseaux) doit rester à 4 mm de la paroi thoracique. On cherche le plus petit
// déplacement transversal (pas de 2,5 mm, jusqu'à 5 cm) depuis la position anatomique qui y parvient ;
// à défaut, celui qui laisse le moins de cœur dehors (la paroi l'emporte alors au rendu).
function fitDynamic(r, sc) {
  const S = r.echo.series, n = S.lv_d.length, arg = (a) => a.reduce((b, x, i) => (x > a[b] ? i : b), 0);
  const ts = [...new Set([arg(S.lv_d), arg(S.la_v), arg(S.ra_v)])].map((i) => Math.min(i, n - 2) / r.fs);
  const rel = [];
  for (const t of ts) {
    const G = frameGeometry(r, sc, t), bb = G.bb, st = 0.35, o = sub(sc.origin, sc.origin0);
    for (let x = bb[0]; x < bb[1]; x += st) for (let y = bb[2]; y < bb[3]; y += st) for (let z = bb[4]; z < bb[5]; z += st) {
      if (!meshVentricles(G, x, y, z, t, 0) && !meshBase(G, x, y, z, t, 0) && !(G.pa && paQuery(G, x, y, z) < 0 && PAQ.kind <= 1)) continue;
      rel.push([0, 1, 2].map((k) => o[k] + sc.e1[k] * x + sc.e2[k] * y + sc.e3[k] * z));
    }
  }
  const o0 = sc.origin0, Xi = sc.Xi - 0.4, Yi = sc.Yi - 0.4;
  const outside = (dx, dy) => {
    let c = 0;
    for (const q of rel) {
      const x = o0[0] + dx + q[0], y = o0[1] + dy + q[1];
      if ((x / taper(sc, y) / Xi) ** 2 + (y / Yi) ** 2 > 1) c++;
    }
    return c;
  };
  let best = { c: outside(0, 0), dx: 0, dy: 0, d: 0 };
  if (best.c > 0) {
    for (let dx = -5; dx <= 5; dx += 0.25) for (let dy = -5; dy <= 5; dy += 0.25) {
      const d = Math.hypot(dx, dy);
      if (d > 5 || d >= best.d && best.c === 0) continue;
      const c = outside(dx, dy);
      if (c < best.c || (c === best.c && d < best.d)) best = { c, dx, dy, d };
    }
  }
  for (const v of [sc.center, sc.origin0]) { v[0] += best.dx; v[1] += best.dy; }
  sc.origin = sc.origin0.slice();
  sc.fitOutside = best.c;
}

// Géométrie instantanée (interpolée sur les séries du moteur).
function frameGeometry(r, sc, t) {
  const S = r.echo.series, fs = r.fs, n = S.lv_d.length;
  const x = Math.min(Math.max(t * fs, 0), n - 1.001), i = Math.floor(x), f = x - i;
  const at = (a) => a[i] + (a[i + 1] - a[i]) * f;
  const d = at(S.lv_d), l = at(S.lv_l), w = at(S.lv_w), rvt = at(S.rv_t);
  const la = [at(S.la_ax[0]), at(S.la_ax[1]), at(S.la_ax[2])], ra = [at(S.ra_ax[0]), at(S.ra_ax[1]), at(S.ra_ax[2])];
  const st = sc.st, g = sc.geo;
  const epiD = d + 2 * w, epiL = l + w;
  // apex quasi immobile, base mobile (descente de l'anneau en systole) : l'origine du repère
  // cardiaque (centre de la base) avance vers l'apex de 85 % du raccourcissement
  const bs = 0.85 * (sc.epiLmax - epiL);
  sc.origin = add(sc.origin0, mul(sc.e3, bs));
  const lr = g.rv_length_fraction * epiL;
  const G = {
    d, l, w, epiD, epiL, rvt, lr, rvw: st.rv_wall, cosCov: Math.cos(g.rv_coverage_deg * D2R),
    // anneau mitral (repère cardiaque, plan de la base)
    M: [-0.18 * d, 0], rm: 0.5 * st.mitral_annulus_d, lfm: st.leaflet_l,
    am: (sc.vopen ? at(sc.vopen.mi) : Math.pow(at(S.mi_open), 0.7)) * sc.geo.mitral_open_deg * D2R,
    // racine aortique
    A: [0.42 * d, 0.28 * d, -0.15], ao: norm([0.1, 0.25, -1]), rao: st.ao_d / 2, aoLen: 3.2 * st.ao_d,
    // anneau aortique (charnières des cusps) : plus étroit que la racine au niveau des cusps (Ao)
    rann: st.ao_annulus_d / 2,
    aa: (sc.vopen ? at(sc.vopen.ao) : Math.pow(at(S.ao_open), 0.7)) * 80 * D2R,
    // tricuspide (base du croissant du VD)
    Tc: [epiD / 2 + rvt / 2, 0], rt: Math.max(0.3, 0.55 * rvt + 0.3), at: (sc.vopen ? at(sc.vopen.tr) : Math.pow(at(S.tr_open), 0.7)) * sc.geo.tricuspid_open_deg * D2R,
    la, ra,
  };
  { const ax = G.A[0] - G.M[0], ay = G.A[1] - G.M[1], an = Math.hypot(ax, ay) || 1; G.aoDir = [ax / an, ay / an]; }
  G.pap = [-1, 1].map((sg) => {
    const ph = Math.PI + sg * 0.45, z = 0.58 * l, rIn = bulletR(d, l, z);
    const a = 0.16 * d, al = 0.2 * l;
    const c = [Math.cos(ph) * (rIn - 0.6 * a), Math.sin(ph) * (rIn - 0.6 * a), z];
    const tip = [c[0] * 0.92, c[1] * 0.92, z - al * 0.95];
    // extrémités libres des feuillets (dans le plan du pilier)
    const alM = Math.pow(at(S.mi_open), 0.7) * sc.geo.mitral_open_deg * D2R;
    const ch = [-0.35, 0, 0.35].map((dp) => {
      const pp = ph + dp, rr = 0.5 * st.mitral_annulus_d - st.leaflet_l * Math.cos(alM) * 0.9;
      return [-0.18 * d + Math.cos(pp) * rr, Math.sin(pp) * rr, st.leaflet_l * Math.sin(alM) * 0.9 + 0.05];
    });
    return { c, a, al, tip, ch };
  });
  G.LAc = [G.M[0] - 0.05 * la[0], G.M[1] - 0.1 * la[1], -(la[2] / 2 - 0.45)];
  G.RAc = [epiD / 2 + rvt * 0.6 + 0.15 * ra[0], -0.25 * ra[1], -(ra[2] / 2 - 0.25)];
  G.laW = 0.18; G.raW = 0.15; G.aoW = 0.16; G.vth = 0.09; G.vthM = 0.13; G.periW = 0.15; G.envW = 0.3;
  if (sc.mesh) {
    meshGeometry(sc, G, at(S.la_v), at(S.ra_v), at(r.series.v_rv), S.lv_twist ? at(S.lv_twist) : 0);
    const po = sc.vopen && sc.vopen.pu ? at(sc.vopen.pu) : Math.pow(at(S.pu_open || S.ao_open), 0.7);
    pulmonaryGeometry(sc, G, po);
  }
  // sac péricardique : ellipsoïde englobante
  const top = Math.min(-la[2] + 0.25, -ra[2] + 0.25, -G.aoLen * 0.6);
  const bot = epiL + 0.25;
  G.sac = { c: [0.25 * (rvt + G.rvw), 0, (top + bot) / 2], a: [epiD / 2 + rvt + G.rvw + 0.55, Math.max(epiD / 2, la[1] * 0.75) + 0.6, (bot - top) / 2 + 0.25] };
  return G;
}

// Géométrie instantanée sur le cœur segmenté. Les formes viennent du maillage, les dimensions du
// moteur à cet instant :
// - VG : rayon endocardique équatorial moyen = d/2, paroi équatoriale moyenne = w (le motif
//   d'épaisseur du maillage est conservé : septum, paroi libre, apex), longueurs l et epiL ;
// - VD : cavité réelle (elle enveloppe le septum), dilatée radialement pour contenir la part
//   échographiquement visible du volume simulé du VD ; paroi libre = rv_wall ;
// - OG, OD : lumières réelles, homothétie autour de leur anneau pour que le corps ait le volume simulé ;
// - aorte : lumière réelle (sinus compris), mise au diamètre du modèle autour de l'anneau aortique.
const RAD = new Float64Array(4); // rayons dynamiques (cm) : endocarde VG, épicarde VG, cavité VD, épicarde VD
function znOf(G, h3) {
  const m = G.mesh;
  return h3 <= G.l ? Math.max(0, h3) / G.l * m.zc : Math.min(1, m.zc + (h3 - G.l) / Math.max(1e-6, G.epiL - G.l) * (1 - m.zc));
}
// Le raccourcissement radial n'est pas uniforme le long du cœur : la base, tenue par le squelette
// fibreux (anneaux), bouge peu ; l'amplitude croît jusqu'au tiers de la longueur, puis reste entière.
// BASE_MOTION : part de l'excursion radiale conservée dans le plan de la base (placeholder).
const BASE_MOTION = 0.35, BASE_ZONE = 0.3;
const lvl = (zn) => { const u = Math.min(1, Math.max(0, zn / BASE_ZONE)); return BASE_MOTION + (1 - BASE_MOTION) * u * u * (3 - 2 * u); };
const kaAt = (G, zn) => G.kaRef * Math.pow(G.ka / G.kaRef, lvl(zn));   // endocarde du VG
const krvAt = (G, zn) => G.S * Math.pow(G.srv, lvl(zn));               // cavité du VD
// Torsion : la section du niveau zn tourne de −twist·zn autour de l'axe (apex antihoraire vu de
// l'apex ; la base, à laquelle tiennent les valves, sert de repère). `radii` reçoit l'angle spatial
// et renvoie l'angle matériel (celui des tables du maillage et du speckle).
function radii(G, ph, zn) {
  ph += G.twist * zn;
  const m = G.mesh, a = polarAt(m, m.a, ph, zn), b = polarAt(m, m.b, ph, zn), c = polarAt(m, m.c, ph, zn), d = polarAt(m, m.d, ph, zn);
  RAD[0] = a * kaAt(G, zn); RAD[1] = RAD[0] + polarAt(m, m.wn, ph, zn) * G.w; RAD[2] = RAD[1] + (c - b) * krvAt(G, zn); RAD[3] = RAD[2] + (d - c) * G.kd;
  return ph;
}
function meshGeometry(sc, G, laV, raV, rvV, twistDeg) {
  const m = sc.mesh, S = sc.Smm, pl = (sc.place ??= {});
  G.mesh = m; G.S = S;
  G.twist = twistDeg * D2R;
  // parois des oreillettes et de l'aorte : placeholders du schéma (pour un chien de 30 kg),
  // proportionnelles à la taille du cœur ; feuillet péricardique fin, graisse épicardique mince
  const fw = Math.min(1.4, Math.max(0.6, S / 0.09));
  G.laW *= fw; G.raW *= fw; G.aoW *= fw;
  G.periW = 0.08 * fw; G.envW = 0.2 * fw;
  G.tunV = 0.9 * fw; G.tunA = 0.6 * fw; // cm : hauteurs des entonnoirs valvulaires (placeholders)
  G.ka = (G.d / 2) / m.a0; G.kd = G.rvw / m.rw0;
  G.kaRef = (sc.st.lv_ref.d / 2) / m.a0; // échelle au volume de référence : la base s'en écarte peu
  // VD : dilatation radiale de la cavité pour contenir la part du volume simulé que l'échographie
  // montre comme cavité (rv_echo_visible_fraction, bloc `rv` de echo.json : trabéculation) ;
  // bissection sur `srv`, rapport à l'échelle du maillage ; l'excursion est réduite près de la base,
  // comme pour le VG
  {
    const dz = G.epiL / (m.nz - 1), dph = 2 * Math.PI / m.np, row = Math.round(0.02 * (m.nz - 1));
    const kaR = [], lv = [];
    for (let i = 0; i < m.nz; i++) { kaR.push(kaAt(G, i / (m.nz - 1))); lv.push(lvl(i / (m.nz - 1))); }
    const vol = (srv) => {
      let v = 0;
      for (let i = row; i < m.nz; i++) {
        const kr = S * Math.pow(srv, lv[i]);
        for (let q = 0; q < m.np; q++) {
          const k = i * m.np + q, ex = (m.c[k] - m.b[k]) * kr;
          if (ex <= 0) continue;
          const B = m.a[k] * kaR[i] + m.wn[k] * G.w;
          v += 0.5 * ((B + ex) ** 2 - B * B) * dph * dz;
        }
      }
      return v;
    };
    const vVis = sc.geo.rv_echo_visible_fraction * rvV;
    let lo = 0, hi = 4;
    for (let i = 0; i < 26; i++) { const mid = (lo + hi) / 2; if (vol(mid) < vVis) lo = mid; else hi = mid; }
    G.srv = (lo + hi) / 2; G.krv = S * G.srv;
  }
  // anneaux : mitral et aortique solidaires de l'endocarde du VG, tricuspide dans la cavité du VD
  // (même fraction de son épaisseur que dans le maillage) ; ramenés dans le plan de la base
  const R = m.rings;
  const kaB = kaAt(G, 0); // échelle radiale dans le plan de la base
  G.M = [R.mitral.c[0] * kaB, R.mitral.c[1] * kaB];
  {
    const ph = Math.atan2(R.tricuspid.c[1], R.tricuspid.c[0]), z0 = 0.05, k0 = Math.round(z0 * (m.nz - 1)) * m.np;
    pl.tf ??= Math.min(0.75, Math.max(0.25, (Math.hypot(R.tricuspid.c[0], R.tricuspid.c[1]) - polarAt(m, m.b, ph, z0)) / Math.max(1, polarAt(m, m.c, ph, z0) - polarAt(m, m.b, ph, z0))));
    void k0;
    radii(G, ph, z0);
    const rr = RAD[1] + pl.tf * (RAD[2] - RAD[1]);
    G.Tc = [rr * Math.cos(ph), rr * Math.sin(ph)];
    // rayon de l'anneau tricuspide : constant au cours du cycle (fixé à l'instant du plus petit VD)
    G.rt = pl.rt ?? Math.max(0.3, Math.min(R.tricuspid.r * S, 0.48 * (RAD[2] - RAD[1])));
  }
  G.A = [R.aortic.c[0] * kaB, R.aortic.c[1] * kaB, R.aortic.c[2] * S];
  { // les anneaux du modèle sont plus larges que ceux du maillage : la racine aortique s'écarte de
    // l'anneau mitral jusqu'à lui être accolée sans le recouvrir
    const ux = G.A[0] - G.M[0], uy = G.A[1] - G.M[1], ul = Math.hypot(ux, uy) || 1, dA = Math.max(ul, 0.95 * (G.rm + G.rann));
    G.A[0] = G.M[0] + ux / ul * dA; G.A[1] = G.M[1] + uy / ul * dA;
  }
  G.ao = norm(R.aortic.axis);
  G.kAo = Math.min(1.5, Math.max(0.6, G.rao / (R.aortic.r * S)));
  { const ax = G.A[0] - G.M[0], ay = G.A[1] - G.M[1], an = Math.hypot(ax, ay) || 1; G.aoDir = [ax / an, ay / an]; }
  // oreillettes : le corps de la lumière (sans auricule ni veines) a le volume simulé
  const kOf = (V, vt) => Math.min(2.2, Math.max(0.5, Math.cbrt(Math.max(0.05, V) / (vt.body_fraction * vt.volume_mm3 * S ** 3))));
  G.kLa = kOf(laV, m.lobes[0].vol); G.kRa = kOf(raV, m.lobes[1].vol);
  // OG : sa corde radiale (celle du rapport OG/Ao) vaut le diamètre transverse du modèle ; les deux
  // autres directions se partagent le reste du volume. L'OG du maillage humain, aplatie, devient
  // ainsi presque sphérique, comme celle du modèle canin.
  const kr = Math.min(2.5, Math.max(0.5, G.la[0] / (m.laAxes.dr * S)));
  const ko = Math.min(2.5, Math.max(0.4, Math.sqrt(G.kLa ** 3 / kr)));
  G.kLa3 = [kr, ko, ko]; G.kLaMax = Math.max(kr, ko);
  // ancrages des lumières : point du maillage (mm) ↔ point dynamique (cm)
  G.anchor = [
    { cm: [R.mitral.c[0], R.mitral.c[1], 0], cd: [G.M[0], G.M[1], 0], k: G.kLa, k3: G.kLa3, u: m.laAxes.u, wall: G.laW },
    { cm: [R.tricuspid.c[0], R.tricuspid.c[1], 0], cd: [G.Tc[0], G.Tc[1], 0], k: G.kRa, wall: G.raW },
    { cm: R.aortic.c, cd: G.A, k: G.kAo, wall: G.aoW },
  ];
  const place = (L) => {
    const an = G.anchor[L], c = sub(m.lobes[L].cen, an.cm);
    if (!an.k3) return [0, 1, 2].map((i) => an.cd[i] + c[i] * an.k * S);
    let o = add(an.cd, an.off || ZERO3);
    for (let a = 0; a < 3; a++) o = add(o, mul(an.u[a], dot(c, an.u[a]) * an.k3[a] * S));
    return o;
  };
  // L'OG repose sur l'anneau : son centre est abaissé (vers la base) jusqu'à la demi-hauteur de
  // l'ellipsoïde du modèle. Dans le maillage humain, mis à l'échelle, le corps flottait au-dessus d'un
  // long vestibule : OG trop haute et trop étroite en coupe 4 cavités (LAD sous l'intervalle de
  // référence de Visser et al. 2019, 1,11 à 1,14 cm/kg^0,309 pour 1,19 à 1,56).
  {
    const e = laEllipsoid(G, [0, 0, 0], m.laAxes.u), ext = Math.sqrt(e.s.reduce((t, sa, a) => t + (sa * e.u[a][2]) ** 2, 0));
    const c0 = place(0);
    G.anchor[0].off = [0, 0, Math.max(0, -ext - c0[2])];
  }
  // Calage de la corde de l'OG sur la droite de mesure (centre de l'aorte au niveau des cusps → centre
  // de l'OG) : elle vaut le diamètre transverse du modèle ; quelques itérations, car la droite dépend
  // de la position relative de l'aorte et de l'OG.
  {
    const lax = m.laAxes, an = G.anchor[0];
    G.pv = [0, 1, 2].map((i) => G.A[i] + G.ao[i] * lax.sv * G.kAo * S);
    for (let it = 0; it < 6; it++) {
      const c = place(0), u = norm(sub(c, G.pv));
      G.laE = laEllipsoid(G, c, lax.u);
      let ch = 0;
      for (let q = 0; q < 10; q += 0.02) if (lobeDist(G, 0, G.pv[0] + u[0] * q, G.pv[1] + u[1] * q, G.pv[2] + u[2] * q) < 0) ch += 0.02;
      if (ch < 0.1) break;
      const kr2 = Math.min(2.5, Math.max(0.5, an.k3[0] * G.la[0] / ch)), ko2 = Math.min(2.5, Math.max(0.4, Math.sqrt(G.kLa ** 3 / kr2)));
      an.k3 = [kr2, ko2, ko2];
      // aorte : diamètre moyen dans ce même plan (coupe un peu oblique) = diamètre du modèle
      const n = norm(sub(G.ao, mul(u, dot(G.ao, u)))), v = cross(n, u), a2 = G.anchor[2];
      let sum = 0;
      for (let a = 0; a < 8; a++) {
        const w = add(mul(u, Math.cos(a * Math.PI / 8)), mul(v, Math.sin(a * Math.PI / 8)));
        for (let q = -4; q < 4; q += 0.02) { const ks = lobePoint(G, 2, G.pv[0] + w[0] * q, G.pv[1] + w[1] * q, G.pv[2] + w[2] * q); if (sdfAt(m.lobes[2], LP[0], LP[1], LP[2]) * ks < 0) sum += 0.02; }
      }
      if (sum > 0.5) { a2.k = Math.min(1.5, Math.max(0.5, a2.k * (2 * G.rao) / (sum / 8))); G.kAo = a2.k; G.pv = [0, 1, 2].map((i) => G.A[i] + G.ao[i] * lax.sv * G.kAo * S); }
    }
    G.kLa3 = an.k3; G.kLaMax = Math.max(...an.k3);
  }
  G.LAc = place(0); G.RAc = place(1);
  G.laE = laEllipsoid(G, G.LAc, m.laAxes.u);
  { const ds = G.ra.slice().sort((a, b) => a - b); G.raE = { c: G.RAc, u: m.raAxes, s: ds.map((x) => x / 2) }; } // plus court ↔ plus court
  for (const [L, c, ring] of [[0, G.LAc, G.rm], [1, G.RAc, G.rt]]) {
    const an = G.anchor[L], hv = Math.min(Math.abs(c[2]), 0.9 * ring), f = hv / Math.max(1e-6, Math.abs(c[2]));
    an.ring = ring; an.hv = hv; an.top = [an.cd[0] + (c[0] - an.cd[0]) * f, an.cd[1] + (c[1] - an.cd[1]) * f];
  }
  // piliers : contre la paroi libre du VG (côté opposé au VD)
  for (const pm of G.pap) {
    const z = pm.c[2], ph = Math.atan2(pm.c[1], pm.c[0]) - G.twist * znOf(G, z); // le pilier tourne avec sa paroi
    radii(G, ph, znOf(G, z));
    pm.c = [Math.cos(ph) * (RAD[0] - 0.6 * pm.a), Math.sin(ph) * (RAD[0] - 0.6 * pm.a), z];
    pm.tip = [pm.c[0] * 0.92, pm.c[1] * 0.92, pm.tip[2]];
  }
  // valve aortique : cusps semi-lunaires ; fermées, elles montent de la paroi vers le centre (cône
  // de 25° pointant vers l'aorte) au lieu d'un disque plat ; ouvertes, elles se plaquent à la paroi
  G.aa = (25 + 55 * Math.max(0, G.aa / (80 * D2R))) * D2R;
  // valves à deux feuillets : mitrale (grand feuillet du côté de l'aorte), tricuspide (grand feuillet
  // du côté de la paroi libre, petit feuillet septal) ; ouverture = angle du modèle à cet instant
  const gg = sc.geo;
  G.mv = makeValve([G.M[0], G.M[1]], G.rm, G.aoDir, 1.32 * G.lfm, G.am / (gg.mitral_open_deg * D2R), gg.mitral_open_deg * D2R, G.vthM);
  { const tl = Math.hypot(G.Tc[0], G.Tc[1]) || 1;
    G.tv = makeValve([G.Tc[0], G.Tc[1]], G.rt, [G.Tc[0] / tl, G.Tc[1] / tl], 1.15 * G.rt, G.at / (gg.tricuspid_open_deg * D2R), gg.tricuspid_open_deg * D2R, G.vth); }
  // cordages : de chaque pilier vers les bords libres des deux feuillets mitraux, de son côté
  for (const pm of G.pap) {
    const sd = Math.sign(-(pm.c[0] - G.M[0]) * G.aoDir[1] + (pm.c[1] - G.M[1]) * G.aoDir[0]) || 1;
    pm.ch = [G.mv.tipA(sd * 0.45 * G.rm), G.mv.tipA(sd * 0.1 * G.rm), G.mv.tipP(sd * 0.45 * G.rm)];
  }
  // boîte englobante (repère cardiaque, cm) : maillage agrandi par la plus forte échelle
  const k = Math.max(1, G.kLaMax, G.kRa, G.kAo, G.ka / S, G.krv / S) * S, mg = 1.5;
  G.bb = [m.lo[0] * k - mg, m.hi[0] * k + mg, m.lo[1] * k - mg, m.hi[1] * k + mg, m.lo[2] * k - mg, Math.max(m.hi[2] * k, G.epiL) + mg];
}
// Valve, tronc et branches pulmonaires. La source (cœur humain) ne garde du tronc qu'un anneau
// d'environ 1 cm autour de la valve : seul l'anneau pulmonaire (centre, axe) vient du maillage.
// - anneau : position du maillage, suivie comme la paroi du VD (rapport au rayon épicardique local) ;
//   rayon de l'aire de l'anneau du Doppler (continuité : la vitesse affichée est celle du moteur) ;
// - tronc : diamètre du modèle (AP/Ao, qui suit la PAPs : il se dilate en HTP), courbe de Bézier
//   qui part dans l'axe de la valve et contourne l'aorte par la gauche jusqu'à la bifurcation,
//   dorsale à l'aorte (disposition du chien : le tronc naît du cône artériel, à gauche et
//   crânialement, et se divise au-dessus de la base du cœur) ;
// - branches droite (dorsale à l'aorte, vers la droite) et gauche (vers la gauche et dorsalement),
//   de rayon r·2^(−1/3) (loi de Murray, deux branches égales).
// Longueurs et angles : placeholders (evidence D). Un raccord court en amont de la valve ouvre la
// chambre de chasse du VD sur l'anneau.
function pulmonaryGeometry(sc, G, open) {
  const m = G.mesh, Rp = m.rings.pulmonic;
  if (!Rp) { G.pa = null; return; }
  const phm = Math.atan2(Rp.c[1], Rp.c[0]), zn = Math.max(0, Rp.c[2]) / m.L;
  radii(G, phm - G.twist * zn, zn);
  const dM = polarAt(m, m.d, phm, zn), rho = Math.hypot(Rp.c[0], Rp.c[1]) * RAD[3] / Math.max(1e-6, dM);
  const ph = phm - G.twist * zn, h3 = zn <= m.zc ? zn / m.zc * G.l : G.l + (zn - m.zc) / (1 - m.zc) * (G.epiL - G.l);
  const P = [rho * Math.cos(ph), rho * Math.sin(ph), h3], ax = norm(Rp.axis);
  const rpv = Math.sqrt(sc.apu / Math.PI), rmpa = sc.mpaD / 2, rbr = rmpa * Math.pow(2, -1 / 3);
  // directions du thorax dans le repère cardiaque : gauche (+x) et dorsal (+y)
  const left = norm([sc.e1[0], sc.e2[0], sc.e3[0]]), dors = norm([sc.e1[1], sc.e2[1], sc.e3[1]]);
  const perp = (v) => norm(sub(v, mul(G.ao, dot(v, G.ao))));
  // Le tronc s'enroule autour de l'aorte : bifurcation du côté dorsal et un peu à gauche de l'aorte,
  // peu au-dessus du niveau de la valve (un demi-diamètre le long de l'aorte), assez loin de son axe
  // pour que la branche droite passe derrière elle. Trajet : courbe de Bézier cubique, tangente à l'axe
  // de la valve au départ et au cercle autour de l'aorte à l'arrivée.
  const wall = 0.6 * G.aoW;
  // Le tracé est ensuite écarté des oreillettes et de l'aorte (paroi comprise) : un point dont la
  // lumière pénètre une de ces cavités est poussé le long du gradient de leur distance.
  const clear = (p, r) => {
    for (let it = 0; it < 6; it++) {
      const need = r + wall + 0.05, d = baseClear(G, p[0], p[1], p[2]);
      if (d >= need) break;
      const e = 0.05, g = [0, 1, 2].map((k) => { const a = p.slice(), b = p.slice(); a[k] += e; b[k] -= e; return baseClear(G, a[0], a[1], a[2]) - baseClear(G, b[0], b[1], b[2]); });
      const gn = Math.hypot(...g) || 1;
      p = add(p, mul(g, (need - d) / gn));
    }
    return p;
  };
  const sB = dot(sub(P, G.A), G.ao) + 0.5 * sc.mpaD, Q = add(G.A, mul(G.ao, sB));
  const bdir = perp(add(mul(left, 0.35), dors)), B = clear(add(Q, mul(bdir, G.rao + G.aoW + rbr + 0.35)), rmpa);
  let tB = norm(cross(G.ao, bdir));
  if (dot(tB, sub(B, P)) < 0) tB = mul(tB, -1);
  const L0 = Math.hypot(...sub(B, P)), C1 = add(P, mul(ax, 0.45 * L0)), C2 = sub(B, mul(tB, 0.45 * L0));
  const pts = [], rad = [], kind = [];
  const push = (p, r, k) => { pts.push(p); rad.push(r); kind.push(k); };
  push(sub(P, mul(ax, 1.1 * rpv)), rpv, 0); // raccord dans la chambre de chasse du VD (amont)
  const NB = 12;
  for (let i = 0; i <= NB; i++) {
    const u = i / NB, a = (1 - u) ** 3, b = 3 * u * (1 - u) ** 2, c = 3 * u * u * (1 - u), d = u ** 3;
    const r = rpv + (rmpa - rpv) * Math.min(1, u / 0.2), q = [0, 1, 2].map((k) => a * P[k] + b * C1[k] + c * C2[k] + d * B[k]);
    push(i >= 2 && i < NB ? clear(q, r) : q, r, 1); // départ (contre la valve) et bifurcation : fixes
  }
  const segs = [];
  for (let i = 0; i + 1 < pts.length; i++) segs.push([pts[i], pts[i + 1], rad[i], rad[i + 1], kind[i + 1]]);
  const branch = (dir, k) => {
    const Lb = 1.6 * sc.mpaD, NS = 6;
    let p = B;
    for (let i = 1; i <= NS; i++) {
      const u = i / NS, d = norm(add(mul(tB, 0.35 * (1 - u)), mul(dir, 0.65 + 0.35 * u)));
      const q = clear(add(p, mul(d, Lb / NS)), rbr);
      segs.push([p, q, i === 1 ? rmpa : rbr, rbr, k]);
      p = q;
    }
  };
  branch(perp(mul(left, -1)), 2);                      // branche droite, derrière l'aorte
  branch(norm(add(mul(left, 0.75), mul(dors, 0.65))), 3); // branche gauche
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const [a, b, ra, rb] of segs) for (let k = 0; k < 3; k++) {
    const r = Math.max(ra, rb) + wall + 0.5;
    lo[k] = Math.min(lo[k], a[k] - r, b[k] - r); hi[k] = Math.max(hi[k], a[k] + r, b[k] + r);
  }
  G.pa = { P, ax, rpv, rmpa, rbr, B, segs, wall, lo, hi, ang: (25 + 55 * Math.max(0, Math.min(1, open))) * D2R };
  if (G.bb) for (let k = 0; k < 3; k++) { G.bb[2 * k] = Math.min(G.bb[2 * k], lo[k]); G.bb[2 * k + 1] = Math.max(G.bb[2 * k + 1], hi[k]); }
}
// Distance signée (cm) à la lumière du tronc et des branches pulmonaires (négative dedans) ; renseigne
// PAQ : rayon local, tangente, segment (0 raccord amont, 1 tronc, 2 branche droite, 3 gauche) et amont
// de la valve.
const PAQ = { r: 0, tan: [0, 0, 1], kind: 0, up: false, rho: 0 };
function paQuery(G, h1, h2, h3) {
  const A = G.pa;
  if (!A || h1 < A.lo[0] || h1 > A.hi[0] || h2 < A.lo[1] || h2 > A.hi[1] || h3 < A.lo[2] || h3 > A.hi[2]) return 30;
  let best = 30;
  for (const [a, b, ra, rb, k] of A.segs) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], L2 = ux * ux + uy * uy + uz * uz || 1e-9;
    const t = Math.max(0, Math.min(1, ((h1 - a[0]) * ux + (h2 - a[1]) * uy + (h3 - a[2]) * uz) / L2));
    const dx = h1 - a[0] - t * ux, dy = h2 - a[1] - t * uy, dz = h3 - a[2] - t * uz, r = ra + (rb - ra) * t;
    const rh = Math.sqrt(dx * dx + dy * dy + dz * dz), d = rh - r;
    if (d < best) { best = d; PAQ.r = r; PAQ.rho = rh; PAQ.kind = k; const l = Math.sqrt(L2); PAQ.tan = [ux / l, uy / l, uz / l]; }
  }
  PAQ.up = (h1 - A.P[0]) * A.ax[0] + (h2 - A.P[1]) * A.ax[1] + (h3 - A.P[2]) * A.ax[2] < 0 && PAQ.kind <= 1;
  return best;
}
// Ventricules du cœur segmenté. Renvoie le tissu, ou 0 hors des ventricules ; `g` ≠ 0 : test de l'enveloppe décalée de g.
function meshVentricles(G, h1, h2, h3, t, g) {
  if (h3 < -Math.abs(g) || h3 > G.epiL + Math.max(0, g)) return 0;
  const zn = znOf(G, h3), rho = Math.sqrt(h1 * h1 + h2 * h2);
  const ph = radii(G, Math.atan2(h2, h1), zn); // angle matériel
  const rA = RAD[0], rB = RAD[1], rC = RAD[2], rD = RAD[3];
  if (g !== 0) return h3 >= 0 && rho < rD + g ? T.MYO : 0;
  if (h3 < 0 || rho >= rD) return 0;
  // près de la base, les cavités convergent vers leurs orifices (VG : mitral et aortique ; VD :
  // tricuspide) : la paroi s'incurve jusqu'aux anneaux
  const fun = funnel(G, h1, h2, h3, G.tunV, true);
  // trabéculations : endocarde irrégulier, plus marqué vers l'apex ; attaché au tissu (zn, ph)
  const rin = rA * (1 + (0.03 + 0.07 * zn) * vnoise(zn * 9, Math.cos(ph) * 3 + 11, Math.sin(ph) * 3));
  if (rho < rin && fun & 1) {
    for (const pm of G.pap) {
      const q = ((h1 - pm.c[0]) / pm.a) ** 2 + ((h2 - pm.c[1]) / pm.a) ** 2 + ((h3 - pm.c[2]) / pm.al) ** 2;
      if (q < 1) { matHeart(h1 / G.d * 4, h2 / G.d * 4, zn * 8, 6); BST = q > 0.75 ? 1.8 : 1; return T.MYO; }
      // cordages : fins et peu échogènes (rarement vus comme des lignes continues)
      for (const ch of pm.ch) if (segDist2(h1, h2, h3, pm.tip, ch) < 0.0006) { matHeart(h1, h2, h3, 7); BST = 0.12; return T.VALVE; }
    }
    matBlood(h1, h2, h3, t, RG.LV); return T.BLOOD;
  }
  if (rho < rB) {
    const nu = Math.max(0, rho - rin) / Math.max(1e-6, rB - rin), rr = 2 + nu * 0.9;
    MAT[0] = 1000 + rr * Math.cos(ph) * 1.6; MAT[1] = rr * Math.sin(ph) * 1.6; MAT[2] = zn * 8;
    // endocarde et épicarde plus échogènes (fibres et tissu conjonctif)
    BST = 1 + 1.8 * Math.exp(-nu / 0.06) + 1.2 * Math.exp(-(1 - nu) / 0.05);
    return T.MYO;
  }
  if (rho < rC && fun & 2) { matBlood(h1, h2, h3, t, RG.RV); return T.BLOOD; }
  // paroi du VD (et toit des cavités) : coordonnées matérielles normalisées, le speckle suit la paroi
  { const nu = rho < rC ? (rho - rB) / Math.max(1e-6, rC - rB) : 1 + (rho - rC) / Math.max(1e-6, rD - rC), rr = 5 + nu * 0.9;
    MAT[0] = 2300 + rr * Math.cos(ph) * 1.6; MAT[1] = rr * Math.sin(ph) * 1.6; MAT[2] = zn * 8;
    if (rho >= rC) BST = 1 + 1.2 * Math.exp(-(nu - 1) / 0.08); }
  return T.MYO;
}
// Entonnoirs valvulaires à la distance `z` (≥ 0) de la base : bit 1 = du côté gauche (orifice mitral, et
// aortique si `ao`), bit 2 = du côté droit (tricuspide) ; le rayon admis croît de l'anneau à toute la cavité
// sur la hauteur `hz`.
function funnel(G, h1, h2, z, hz, ao) {
  if (z >= hz) return 3;
  const u = Math.max(0, z) / hz, sp = 3 * G.rm * u * u;
  let b = 0;
  if (Math.hypot(h1 - G.M[0], h2 - G.M[1]) < G.rm + sp) b |= 1;
  else if (ao) {
    const r1 = h1 - G.A[0], r2 = h2 - G.A[1], r3 = z - G.A[2], sa = r1 * G.ao[0] + r2 * G.ao[1] + r3 * G.ao[2];
    if (Math.sqrt(Math.max(0, r1 * r1 + r2 * r2 + r3 * r3 - sa * sa)) < G.rann + sp) b |= 1;
  }
  if (Math.hypot(h1 - G.Tc[0], h2 - G.Tc[1]) < G.rt + sp) b |= 2;
  return b;
}
// Vestibules valvulaires : contenus dans le cœur segmenté, paroi exclue (sans maillage : toujours).
function meshIn(G, h1, h2, h3) {
  if (!G.mesh) return true;
  return !!(meshVentricles(G, h1, h2, h3, 0, -0.15) || meshBase(G, h1, h2, h3, 0, -0.15));
}
// Point du maillage (mm) correspondant au point (h1, h2, h3) pour la lumière `L` ; renvoie l'échelle
// locale (cm par mm) et écrit le point dans LP.
const LP = new Float64Array(3);
// Distance signée (cm) au corps d'une lumière de la base, sans paroi ni vestibule ; renseigne LP. L'OG du
// maillage humain, aplatie et irrégulière, est rapprochée de l'ellipsoïde du modèle canin (même centre,
// axes du repère de l'OG, diamètres = axes simulés) : moyenne pondérée des deux distances, poids LA_ROUND
// (0,9 : mesures de l'OG en coupe 4 cavités dans les intervalles de Visser et al. 2019, voir docs/ECHO.tex).
// De même pour l'OD (axes principaux de sa lumière, associés aux axes simulés par ordre de longueur).
// Sur les coupes de chien, les oreillettes paraissent rondes ; le poids est un choix de rendu (placeholder).
const LA_ROUND = 0.9, RA_ROUND = 0.6;
// Ellipsoïde de l'OG : axe 0 (corde de mesure OG/Ao) = premier axe simulé ; des deux autres, le plus long
// est mis le long de u[1] (parallèle au plan de la base), le plus court le long de u[2] (vers le toit).
// En coupe 4 cavités, l'OG du chien est un peu plus large (parallèlement à l'anneau) que haute
// (Visser et al. 2019, fig. 1 ; LAD dans l'intervalle de référence).
const laEllipsoid = (G, c, u) => ({ c, u, s: [G.la[0] / 2, Math.max(G.la[1], G.la[2]) / 2, Math.min(G.la[1], G.la[2]) / 2] });
function lobeDist(G, L, h1, h2, h3) {
  const d = sdfAt(G.mesh.lobes[L], ...lobeLP(G, L, h1, h2, h3)) * lobeKs;
  const E = L === 0 ? G.laE : L === 1 ? G.raE : null;
  if (!E) return d;
  const r0 = h1 - E.c[0], r1 = h2 - E.c[1], r2 = h3 - E.c[2];
  let k0 = 0, k1 = 0;
  for (let a = 0; a < 3; a++) { const x = r0 * E.u[a][0] + r1 * E.u[a][1] + r2 * E.u[a][2], sa = E.s[a]; k0 += (x / sa) ** 2; k1 += (x / (sa * sa)) ** 2; }
  k0 = Math.sqrt(k0); k1 = Math.sqrt(k1) || 1e-9;
  const w = L === 0 ? LA_ROUND : RA_ROUND;
  return (1 - w) * d + w * (k0 * (k0 - 1) / k1); // ellipsoïde : borne de distance (exacte en surface)
}
let lobeKs = 1;
const lobeLP = (G, L, h1, h2, h3) => { lobeKs = lobePoint(G, L, h1, h2, h3); return [LP[0], LP[1], LP[2]]; };
// Distance (cm) à la face externe de la paroi des lumières de la base (OG, OD, aorte), sans le vestibule.
function baseClear(G, h1, h2, h3) {
  let best = 30;
  for (let L = 0; L < 3; L++) best = Math.min(best, lobeDist(G, L, h1, h2, h3) - G.anchor[L].wall);
  return best;
}
const ZERO3 = [0, 0, 0];
function lobePoint(G, L, h1, h2, h3) {
  const an = G.anchor[L], up = Math.min(1, Math.max(0, -h3 / 0.8));
  if (an.k3) {
    // échelles propres à chaque direction (repère de l'OG), ramenées à 1 dans le plan de la base
    const o = an.off || ZERO3, r0 = h1 - an.cd[0] - o[0], r1 = h2 - an.cd[1] - o[1], r2 = h3 - an.cd[2] - o[2];
    let x = an.cm[0], y = an.cm[1], z = an.cm[2], ks = 1;
    for (let a = 0; a < 3; a++) {
      const u = an.u[a], ka = (1 + (an.k3[a] - 1) * up) * G.S, q = (r0 * u[0] + r1 * u[1] + r2 * u[2]) / ka;
      x += u[0] * q; y += u[1] * q; z += u[2] * q; ks *= ka;
    }
    LP[0] = x; LP[1] = y; LP[2] = z;
    return Math.cbrt(ks);
  }
  if (L === 2) {
    // racine aortique : échelle axiale an.k ; échelle radiale réduite à l'anneau (anneau canin = 0,70 Ao,
    // plus étroit, relativement, que celui du maillage humain), raccordée à an.k au plan des cusps
    const r0 = h1 - an.cd[0], r1 = h2 - an.cd[1], r2 = h3 - an.cd[2], a = G.ao;
    const sa = r0 * a[0] + r1 * a[1] + r2 * a[2], ka = an.k * G.S;
    const fA = Math.min(1, G.rann / (G.mesh.rings.aortic.r * ka)), s1 = G.mesh.laAxes.sv * ka;
    const u = Math.min(1, Math.max(0, sa / s1)), kr = ka * (fA + (1 - fA) * u * u * (3 - 2 * u));
    LP[0] = an.cm[0] + a[0] * sa / ka + (r0 - a[0] * sa) / kr;
    LP[1] = an.cm[1] + a[1] * sa / ka + (r1 - a[1] * sa) / kr;
    LP[2] = an.cm[2] + a[2] * sa / ka + (r2 - a[2] * sa) / kr;
    return kr;
  }
  const ks = (1 + (an.k - 1) * up) * G.S;
  LP[0] = an.cm[0] + (h1 - an.cd[0]) / ks; LP[1] = an.cm[1] + (h2 - an.cd[1]) / ks; LP[2] = an.cm[2] + (h3 - an.cd[2]) / ks;
  return ks;
}
// Base du cœur segmenté : lumières de l'OG, de l'OD et de l'aorte, entourées de leur paroi. Chaque
// lumière suit son anneau (ancrage) ; les oreillettes s'agrandissent au-dessus de la base seulement.
// Distances signées brutes (cm) aux lumières de la base au dernier appel de meshBase (OG, OD, aorte ;
// 30 si non calculées) et lumière retenue (-1 : aucune) : servent aux cloisons avec le tronc pulmonaire.
const LD = new Float64Array(3);
let BASE_LOBE = -1;
function meshBase(G, h1, h2, h3, t, g) {
  const m = G.mesh;
  LD.fill(30); BASE_LOBE = -1;
  if (h3 >= 0) { // les ventricules l'emportent dans leur enveloppe
    if (h3 > G.epiL) return 0;
    radii(G, Math.atan2(h2, h1), znOf(G, h3));
    if (Math.hypot(h1, h2) < RAD[3] + 0.02) return 0;
  }
  let best = 30, lobe = -1, wall = 0, mx = 0, my = 0, mz = 0;
  for (let L = 0; L < 3; L++) {
    const an = G.anchor[L];
    let d = lobeDist(G, L, h1, h2, h3);
    const x = LP[0], y = LP[1], z = LP[2];
    if (L < 2 && h3 <= 0 && -h3 < 1.4 * an.hv) {
      // vestibule : dôme (demi-ellipsoïde de rayon l'anneau, de hauteur 1,4 hv) qui raccorde l'anneau,
      // plus large dans le modèle que dans le maillage, au corps de l'oreillette, sans vide au-dessus
      // de la valve. Un tronc de cône donnait des flancs droits (oreillette en tube ou en cloche).
      const hc = 1.4 * an.hv, u = Math.min(1, -h3 / an.hv), cx = an.cd[0] + (an.top[0] - an.cd[0]) * u, cy = an.cd[1] + (an.top[1] - an.cd[1]) * u;
      const q = Math.hypot(Math.hypot(h1 - cx, h2 - cy) / an.ring, h3 / hc);
      // union adoucie (rayon de raccord 0,5 × anneau) : pas d'arête entre le dôme et le corps
      d = smin(d, (q - 1) * Math.min(an.ring, hc), 0.5 * an.ring);
    }
    LD[L] = d;
    d -= an.wall;
    if (d < best) { best = d; lobe = L; wall = an.wall; mx = x; my = y; mz = z; }
  }
  if (g !== 0) return best < g ? T.MYO : 0;
  if (best >= 0) return 0;
  // sang sous la paroi ; plancher des oreillettes ouvert seulement aux orifices mitral et tricuspide
  let open = best < -wall;
  // cloisons : deux lumières qui ne communiquent pas (OG, OD, aorte) restent séparées par une paroi
  // (septum interatrial, paroi aortique) même quand les lumières mises à l'échelle se touchent ou se
  // chevauchent ; le point n'est du sang que s'il est plus profond dans sa lumière que dans l'autre
  // d'au moins l'épaisseur de la cloison (la plus épaisse des deux parois)
  if (open) for (let M = 0; M < 3; M++) if (M !== lobe && best + wall > LD[M] - Math.max(wall, G.anchor[M].wall)) { open = false; break; }
  if (open && lobe < 2) open = !!(funnel(G, h1, h2, -h3, G.tunA, false) & (lobe === 0 ? 1 : 2));
  if (open) { BASE_LOBE = lobe; matBlood(h1, h2, h3, t, lobe === 0 ? RG.LA : lobe === 1 ? RG.RA : RG.AO); return T.BLOOD; }
  // coordonnées matérielles = celles du maillage (à son échelle) : le speckle suit la paroi qui se dilate
  matHeart(mx * G.S, my * G.S, mz * G.S, lobe === 0 ? 4 : lobe === 1 ? 5 : 0);
  if (lobe < 2) BST = 1.5; else { BST = 2.2; return T.PERI; } // paroi aortique : fibreuse, échogène
  return T.MYO;
}

// ------------------------------------------------------------------ classification d'un point
const MAT = new Float64Array(3);
function classify(sc, G, x, y, z, h1, h2, h3, t) {
  x /= taper(sc, y); // thorax en carène : plus étroit ventralement
  const qo = (x / sc.X) ** 2 + (y / sc.Y) ** 2;
  MAT[0] = x; MAT[1] = y; MAT[2] = z;
  BST = 1; REGION = 0;
  if (qo > 1) return T.AIR;
  const qi = (x / sc.Xi) ** 2 + (y / sc.Yi) ** 2;
  if (qi > 1) {
    const qr = (x / sc.Xr) ** 2 + (y / sc.Yr) ** 2;
    if (qr <= 1) {
      for (const rz of sc.ribs) if (Math.abs(z - rz) < sc.ribW / 2) return T.BONE;
    }
    // couches de la paroi (u = 0 à la peau, 1 au fascia endothoracique) : peau, tissu sous-cutané,
    // muscles striés séparés par des fascias, graisse extrapleurale
    const u = (1 - Math.sqrt(qo)) / (1 - Math.sqrt(sc.Xi / sc.X)) ;
    const fas = (c, w) => Math.exp(-(((u - c) / w) ** 2));
    if (u < 0.05) { BST = 2.2; return T.WALL; }
    if (u < 0.22) { BST = 0.35 + 3 * fas(0.14, 0.015); return T.FAT; }
    BST = Math.max(0.05, 0.45 + 0.9 * vnoise(z * 6, u * 14, x * 2)) + 4 * fas(0.22, 0.012) + 3 * fas(0.55, 0.012) + 4 * fas(0.88, 0.015);
    // stries musculaires : diffuseurs allongés le long des fibres (crânio-caudales)
    MAT[2] = z * 0.25;
    return T.WALL;
  }
  const sac = G.sac, bb = G.bb;
  const sv = bb ? (h1 > bb[0] && h1 < bb[1] && h2 > bb[2] && h2 < bb[3] && h3 > bb[4] && h3 < bb[5] ? 0 : 2)
    : ((h1 - sac.c[0]) / sac.a[0]) ** 2 + ((h2 - sac.c[1]) / sac.a[1]) ** 2 + ((h3 - sac.c[2]) / sac.a[2]) ** 2;
  if (sv < 1) {
    const id = heartTissue(G, h1, h2, h3, t, 0);
    if (id) return id;
    // enveloppe : graisse épicardique dans les sillons, péricarde à la surface externe, puis poumon
    if (envelope(G, h1, h2, h3, G.envW)) {
      if (envelope(G, h1, h2, h3, G.envW - G.periW)) { matHeart(h1, h2, h3, 8); return T.FAT; }
      matHeart(h1, h2, h3, 9); BST = 2.5; return T.PERI;
    }
  }
  if (sc.mesh) {
    // médiastin ventral (graisse) sous les incisures cardiaques du poumon : bord du poumon en dôme,
    // ondulé, plus ventral aux extrémités crâniale et caudale (pas de plans de coupe)
    const qz = ((z - sc.center[2]) / (0.75 * sc.heartLen)) ** 2;
    const ny = (x <= 0 ? sc.notchY : sc.notchYL) - 0.55 * sc.Y * qz + 0.5 * vnoise(x * 0.6 + 41, z * 0.45, 3);
    return y > ny ? T.LUNG : T.FAT;
  }
  // incisures cardiaques : à droite (fenêtre parasternale), plus petite et plus ventrale à gauche (fenêtre apicale)
  if (z < sc.zLo || z > sc.zHi) return T.LUNG;
  if (x <= 0 ? y > sc.notchY : y > sc.notchYL) return T.LUNG;
  return T.FAT;
}

// Valve atrio-ventriculaire à deux feuillets inégaux (grand feuillet du côté `dir`, petit feuillet à
// l'opposé), charnières sur l'anneau de rayon `r`. Chaque feuillet est une lame courbe de longueur
// fixe : fermée, elle descend doucement vers le ventricule puis se redresse dans la zone de
// coaptation (pointes accolées, tournées vers le ventricule) ; ouverte (o = 1), elle pivote de
// `thMax` autour de sa charnière. Les coupes parallèles à `dir` sont des copies réduites de la coupe
// centrale (feuillets plus courts vers les commissures). Longueur du grand feuillet : celle du
// modèle ; le petit feuillet est ajusté pour atteindre la ligne de coaptation.
const VN = 10, V_CLOSED0 = 12 * D2R, V_TIP = 85 * D2R;
let V_MEANCOS = 0;
for (let i = 0; i < VN; i++) V_MEANCOS += Math.cos(V_CLOSED0 + (V_TIP - V_CLOSED0) * ((i + 0.5) / VN) ** 4) / VN;
function makeValve(c, r, dir, La, o, thMax, thk) {
  const uc = Math.max(-0.6 * r, Math.min(0.3 * r, r - La * V_MEANCOS)); // ligne de coaptation (coupe centrale)
  const line = (L, sg) => {
    const pts = [[sg * r, 0]];
    for (let i = 0; i < VN; i++) {
      const w = (i + 0.5) / VN;
      const ph = (1 - o) * (V_CLOSED0 + (V_TIP - V_CLOSED0) * w ** 4) + o * (thMax + 12 * D2R * (w - 0.5));
      const q = pts[i];
      pts.push([q[0] - sg * (L / VN) * Math.cos(ph), q[1] + (L / VN) * Math.sin(ph)]);
    }
    return pts;
  };
  const a = line((r - uc) / V_MEANCOS, 1), p = line((r + uc) / V_MEANCOS, -1);
  const smax = Math.max(...a.map((q) => q[1]), ...p.map((q) => q[1]));
  const at = (pts, v) => { const k = Math.sqrt(Math.max(0, 1 - (v / r) ** 2)); return [c[0] + dir[0] * pts[VN][0] * k - dir[1] * v, c[1] + dir[1] * pts[VN][0] * k + dir[0] * v, pts[VN][1] * k]; };
  const mu = (a[VN][0] + p[VN][0]) / 2;
  return { c, r, dir, a, p, smax, thk, tipA: (v) => at(a, v), tipP: (v) => at(p, v), mid: [c[0] + dir[0] * mu, c[1] + dir[1] * mu, (a[VN][1] + p[VN][1]) / 2] };
}
function valveHit(V, h1, h2, h3) {
  if (h3 < -V.thk || h3 > V.smax + V.thk) return false;
  const x = h1 - V.c[0], y = h2 - V.c[1], u = x * V.dir[0] + y * V.dir[1], v = -x * V.dir[1] + y * V.dir[0];
  const k2 = 1 - (v / V.r) ** 2;
  if (k2 < 0.03) return false;
  const k = Math.sqrt(k2), U = u / k, S = h3 / k;
  if (Math.abs(U) > V.r + V.thk) return false;
  for (const pts of [V.a, V.p]) {
    for (let i = 0; i < VN; i++) {
      const ax = pts[i][0], ay = pts[i][1], bx = pts[i + 1][0] - ax, by = pts[i + 1][1] - ay;
      const tt = Math.max(0, Math.min(1, ((U - ax) * bx + (S - ay) * by) / (bx * bx + by * by)));
      const dx = U - ax - tt * bx, dy = S - ay - tt * by;
      const th = V.thk * (0.7 + 0.6 * (i + tt) / VN); // lame plus épaisse vers le bord libre
      if ((dx * dx + dy * dy) * k2 < th * th / 4) return true;
    }
  }
  return false;
}
// Feuillet valvulaire en entonnoir : charnière au rayon `ra`, ouvert de l'angle `al` vers +s.
function leaflet(rho, s, ra, lf, al, thk) {
  if (rho > ra * 1.02) return false;
  const ca = Math.cos(al);
  if (rho < ra - lf * ca) return false;
  const sl = (ra - rho) * Math.tan(al);
  return Math.abs(s - sl) * ca < thk / 2;
}

function heartTissue(G, h1, h2, h3, t, g) {
  if (g > 0) return envelope(G, h1, h2, h3, g);
  // racine aortique et valve aortique
  const r1 = h1 - G.A[0], r2 = h2 - G.A[1], r3 = h3 - G.A[2];
  const sa = r1 * G.ao[0] + r2 * G.ao[1] + r3 * G.ao[2];
  const p1 = r1 - sa * G.ao[0], p2 = r2 - sa * G.ao[1], p3 = r3 - sa * G.ao[2];
  const rhoA = Math.sqrt(p1 * p1 + p2 * p2 + p3 * p3);
  if (sa > -0.6 && sa < G.aoLen && rhoA < G.rao + G.aoW) {
    if (sa > -0.25 && sa < G.rann * 1.2 && leaflet(rhoA, sa, G.rann, G.rann * 1.02, G.aa, G.vth)) { matHeart(h1, h2, h3, 0); return T.VALVE; }
    // sur le cœur segmenté, la racine (lumière et paroi) est celle du maillage : seules les cusps sont paramétriques
    if (!G.mesh) {
      if (rhoA < G.rao) { matBlood(h1, h2, h3, t, RG.AO); return T.BLOOD; }
      if (sa > 0.05) { matHeart(h1, h2, h3, 0); return T.PERI; }
    }
  }
  // valve mitrale (s'ouvre vers l'apex, +h3) et vestibule
  const m1 = h1 - G.M[0], m2 = h2 - G.M[1], rhoM = Math.sqrt(m1 * m1 + m2 * m2);
  if (rhoM < G.rm * 1.05 && h3 > -1.2 && h3 < (G.mv ? G.mv.smax : G.lfm) + 0.1) {
    const lfm = G.lfm * (1 + 0.32 * ((m1 * G.aoDir[0] + m2 * G.aoDir[1]) / Math.max(1e-6, rhoM)));
    if (G.mv ? valveHit(G.mv, h1, h2, h3) && meshVentricles(G, h1, h2, h3, 0, -0.02) : leaflet(rhoM, h3, G.rm, lfm, G.am, G.vthM)) { matHeart(h1, h2, h3, 1); BST = G.mv ? 0.6 : 1.2; return T.VALVE; }
    // vestibule mitral : raccorde l'anneau à l'OG sans interstice
    if (h3 <= 0 && !G.mesh && rhoM < G.rm * (1 + 0.25 * Math.min(1, -h3 / 1.2)) && meshIn(G, h1, h2, h3)) { matBlood(h1, h2, h3, t, RG.MV); return T.BLOOD; }
  }
  // valve tricuspide
  const t1 = h1 - G.Tc[0], t2 = h2 - G.Tc[1], rhoT = Math.sqrt(t1 * t1 + t2 * t2);
  if (rhoT < G.rt * 1.05 && h3 > -1.2 && h3 < (G.tv ? G.tv.smax : G.rt) + 0.1) {
    if (G.tv ? valveHit(G.tv, h1, h2, h3) && meshVentricles(G, h1, h2, h3, 0, -0.02) : leaflet(rhoT, h3, G.rt, G.rt * 0.9, G.at, G.vth)) { matHeart(h1, h2, h3, 2); if (G.tv) BST = 0.6; return T.VALVE; }
    if (h3 <= 0 && !G.mesh && rhoT < G.rt && meshIn(G, h1, h2, h3)) { matBlood(h1, h2, h3, t, RG.TV); return T.BLOOD; }
  }
  if (G.mesh) {
    const pq = G.pa ? paQuery(G, h1, h2, h3) : 30;
    if (pq < G.pa?.wall) {
      // valve pulmonaire : cusps semi-lunaires, comme l'aortique
      const A = G.pa, q1 = h1 - A.P[0], q2 = h2 - A.P[1], q3 = h3 - A.P[2], sp = q1 * A.ax[0] + q2 * A.ax[1] + q3 * A.ax[2];
      const rp = Math.sqrt(Math.max(0, q1 * q1 + q2 * q2 + q3 * q3 - sp * sp));
      if (sp > -0.25 && sp < A.rpv * 1.2 && leaflet(rp, sp, A.rpv, A.rpv * 1.02, A.ang, G.vth)) { matHeart(h1, h2, h3, 10); return T.VALVE; }
    }
    const up = PAQ.up, kind = PAQ.kind;
    LD.fill(30); BASE_LOBE = -1;
    const id = meshVentricles(G, h1, h2, h3, t, 0) || meshBase(G, h1, h2, h3, t, 0);
    // cloison entre le tronc pulmonaire et les lumières de la base (aorte, oreillettes) : la plus épaisse
    // des deux parois
    const paW = G.pa.wall, sep = (M) => Math.max(paW, G.anchor[M].wall);
    if (id === T.BLOOD && BASE_LOBE >= 0 && LD[BASE_LOBE] > pq - sep(BASE_LOBE)) { matHeart(h1, h2, h3, 11); BST = 2.0; return T.PERI; }
    if (pq < 0) {
      // les autres cavités l'emportent ; la lumière ouvre la paroi du VD
      if (id === T.BLOOD && REGION !== RG.RV) return id;
      for (let M = 0; M < 3; M++) if (pq > LD[M] - sep(M)) { matHeart(h1, h2, h3, 11); BST = 2.0; return T.PERI; }
      PAQ.up = up; PAQ.kind = kind;
      matBlood(h1, h2, h3, t, up ? RG.RV : RG.PA); return T.BLOOD;
    }
    if (id) return id;
    if (pq < G.pa.wall) { matHeart(h1, h2, h3, 11); BST = 2.0; return T.PERI; } // paroi artérielle, fibreuse
    return 0;
  }
  const rho = Math.sqrt(h1 * h1 + h2 * h2);
  // VG : cavité et myocarde (coordonnées matérielles normalisées : le speckle suit la paroi)
  if (h3 >= 0 && h3 <= G.epiL) {
    const ph = Math.atan2(h2, h1), zn = h3 / G.epiL;
    // trabéculations : endocarde irrégulier, plus marqué vers l'apex ; attaché au tissu (zn, ph)
    const tr = 1 + (0.03 + 0.07 * zn) * vnoise(zn * 9, Math.cos(ph) * 3 + 11, Math.sin(ph) * 3);
    const rin0 = bulletR(G.d, G.l, h3), rin = rin0 * tr, rout = bulletR(G.epiD, G.epiL, h3) * (1 + 0.035 * vnoise(zn * 4 + 5, Math.cos(ph) * 1.6, Math.sin(ph) * 1.6));
    if (rho < rin) {
      // piliers (paroi libre, à l'opposé du septum) et cordages vers les feuillets mitraux
      for (const pm of G.pap) {
        const q = ((h1 - pm.c[0]) / pm.a) ** 2 + ((h2 - pm.c[1]) / pm.a) ** 2 + ((h3 - pm.c[2]) / pm.al) ** 2;
        if (q < 1) { matHeart(h1 / G.d * 4, h2 / G.d * 4, zn * 8, 6); BST = q > 0.75 ? 1.8 : 1; return T.MYO; }
        for (const ch of pm.ch) if (segDist2(h1, h2, h3, pm.tip, ch) < 0.0016) { matHeart(h1, h2, h3, 7); BST = 0.8; return T.VALVE; }
      }
      matBlood(h1, h2, h3, t, RG.LV); return T.BLOOD;
    }
    if (rho < rout) {
      const nu = (rho - rin) / Math.max(1e-6, rout - rin);
      const rr = 2 + nu * 0.9, zz = zn * 8;
      MAT[0] = 1000 + rr * Math.cos(ph) * 1.6; MAT[1] = rr * Math.sin(ph) * 1.6; MAT[2] = zz;
      // endocarde et épicarde plus échogènes (fibres et tissu conjonctif)
      BST = 1 + 1.8 * Math.exp(-nu / 0.06) + 1.2 * Math.exp(-(1 - nu) / 0.05);
      return T.MYO;
    }
  }
  // VD : croissant et paroi libre
  if (h3 >= 0 && h3 <= G.lr + G.rvt + G.rvw && rho > 1e-6 && h1 / rho >= G.cosCov) {
    const ro = bulletR(G.epiD + 2 * G.rvt, G.lr + G.rvt, h3), rw = bulletR(G.epiD + 2 * G.rvt + 2 * G.rvw, G.lr + G.rvt + G.rvw, h3);
    if (rho < ro) { matBlood(h1, h2, h3, t, RG.RV); return T.BLOOD; }
    if (rho < rw) { matHeart(h1, h2, h3, 3); return T.MYO; }
  }
  // oreillettes (ellipsoïdes, paroi mince)
  for (const [c, a, wth, k] of [[G.LAc, G.la, G.laW, 4], [G.RAc, G.ra, G.raW, 5]]) {
    const dx = (h1 - c[0]) / (a[1] / 2), dy = (h2 - c[1]) / (a[0] / 2), dz = (h3 - c[2]) / (a[2] / 2);
    // forme irrégulière (auricule, veines pulmonaires) : rayon modulé par un bruit lisse de la direction
    const rn = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    const q = (dx * dx + dy * dy + dz * dz) / (1 + 0.12 * vnoise(dx / rn * 1.5 + 3 * k, dy / rn * 1.5, dz / rn * 1.5)) ** 2;
    if (q < 1) { matBlood(h1, h2, h3, t, k === 4 ? RG.LA : RG.RA); return T.BLOOD; }
    const g = 1 + wth / ((a[0] + a[1] + a[2]) / 6);
    if (q < g * g) { matHeart(h1, h2, h3, k); return T.MYO; }
  }
  return 0;
}
// Enveloppe des cavités dilatée de `g` (péricarde).
function envelope(G, h1, h2, h3, g) {
  if (G.mesh) {
    return !!(meshVentricles(G, h1, h2, h3, 0, g) || meshBase(G, h1, h2, h3, 0, g) || (G.pa && paQuery(G, h1, h2, h3) < G.pa.wall + g));
  }
  const rho = Math.sqrt(h1 * h1 + h2 * h2);
  if (h3 >= -g && h3 <= G.epiL + g && rho < bulletR(G.epiD + 2 * g, G.epiL + g, Math.max(0, h3))) return true;
  if (h3 >= -g && h3 <= G.lr + G.rvt + G.rvw + g && rho > 1e-6 && h1 / rho >= G.cosCov - 0.15
    && rho < bulletR(G.epiD + 2 * (G.rvt + G.rvw + g), G.lr + G.rvt + G.rvw + g, Math.max(0, h3))) return true;
  for (const [c, a, wth] of [[G.LAc, G.la, G.laW], [G.RAc, G.ra, G.raW]]) {
    const q = ((h1 - c[0]) / (a[1] / 2 + wth + g)) ** 2 + ((h2 - c[1]) / (a[0] / 2 + wth + g)) ** 2 + ((h3 - c[2]) / (a[2] / 2 + wth + g)) ** 2;
    if (q < 1) return true;
  }
  const r1 = h1 - G.A[0], r2 = h2 - G.A[1], r3 = h3 - G.A[2];
  const sa = r1 * G.ao[0] + r2 * G.ao[1] + r3 * G.ao[2];
  if (sa > -0.6 && sa < G.aoLen * 0.7) {
    const p1 = r1 - sa * G.ao[0], p2 = r2 - sa * G.ao[1], p3 = r3 - sa * G.ao[2];
    if (Math.sqrt(p1 * p1 + p2 * p2 + p3 * p3) < G.rao + G.aoW + g) return true;
  }
  return false;
}
// Carré de la distance du point au segment [a, b].
function segDist2(x, y, z, a, b) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const L2 = ux * ux + uy * uy + uz * uz || 1e-9;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * ux + (y - a[1]) * uy + (z - a[2]) * uz) / L2));
  const dx = x - a[0] - t * ux, dy = y - a[1] - t * uy, dz = z - a[2] - t * uz;
  return dx * dx + dy * dy + dz * dz;
}
function matHeart(h1, h2, h3, k) { MAT[0] = 2000 + 100 * k + h1; MAT[1] = h2; MAT[2] = h3; }
function matBlood(h1, h2, h3, t, rg) { MAT[0] = 5000 + h1 + 7.3 * t; MAT[1] = h2 - 3.1 * t; MAT[2] = h3 + 5.7 * t; REGION = rg; }
// Région du sang au dernier point classé (pour le champ de vitesses du Doppler).
const RG = { NONE: 0, LV: 1, RV: 2, LA: 3, RA: 4, AO: 5, MV: 6, TV: 7, PA: 8 };
let REGION = 0;

// ------------------------------------------------------------------ sonde
function probeFrame(sc, pose) {
  const side = pose.side === 'left' ? 1 : -1, psi = pose.psi * D2R;
  const P = surfacePoint(sc, side, psi, sc.center[2] + pose.z);
  const n = wallNormal(sc, P); // normale entrante
  const tz = norm(sub([0, 0, 1], mul(n, n[2])));
  const tc = cross(n, tz);
  const b = norm(add(add(n, mul(tz, Math.tan(pose.tiltZ * D2R))), mul(tc, Math.tan(pose.tiltC * D2R))));
  const L0 = norm(sub(tz, mul(b, dot(tz, b))));
  const L = norm(add(mul(L0, Math.cos(pose.rot * D2R)), mul(cross(b, L0), Math.sin(pose.rot * D2R))));
  return { P: add(P, mul(n, 0.02)), b, L, n, tz, tc, side };
}
// Pose depuis (point de contact, faisceau, marqueur) : inverse de probeFrame.
function poseFrom(sc, P, b, L) {
  const side = P[0] >= 0 ? 'left' : 'right', sx = side === 'left' ? 1 : -1;
  const psi = Math.atan2(P[1] / sc.Y, (sx * P[0]) / taper(sc, P[1]) / sc.X) / D2R;
  const z = P[2] - sc.center[2];
  const pose = { side, psi, z, tiltZ: 0, tiltC: 0, rot: 0 };
  const f = probeFrame(sc, pose);
  pose.tiltZ = Math.atan2(dot(b, f.tz), dot(b, f.n)) / D2R;
  pose.tiltC = Math.atan2(dot(b, f.tc), dot(b, f.n)) / D2R;
  const L0 = norm(sub(f.tz, mul(b, dot(f.tz, b))));
  pose.rot = Math.atan2(dot(L, cross(b, L0)), dot(L, L0)) / D2R;
  return pose;
}
const toHeart = (sc, p) => { const q = sub(p, sc.origin); return [dot(q, sc.e1), dot(q, sc.e2), dot(q, sc.e3)]; };
const fromHeart = (sc, h) => add(sc.origin, add(add(mul(sc.e1, h[0]), mul(sc.e2, h[1])), mul(sc.e3, h[2])));
const dirFromHeart = (sc, h) => norm(add(add(mul(sc.e1, h[0]), mul(sc.e2, h[1])), mul(sc.e3, h[2])));

// Intersection du rayon p + s·u (s > 0) avec la paroi externe du thorax.
// Largeur relative du thorax à la hauteur y (1 dorsalement, 1 − κ au sternum).
function taper(sc, y) { return 1 - sc.keel * (1 - Math.max(-1, Math.min(1, y / sc.Y))) / 2; }
// Normale entrante de la paroi externe au point P.
function wallNormal(sc, P) {
  const tp = taper(sc, P[1]), xs = P[0] / tp;
  const gx = 2 * xs / (sc.X * sc.X) / tp;
  const gy = 2 * P[1] / (sc.Y * sc.Y) + 2 * xs * xs / (sc.X * sc.X) * (sc.keel / (2 * sc.Y)) / tp;
  return norm([-gx, -gy, 0]);
}
function surfacePoint(sc, sx, psiRad, z) { const y = sc.Y * Math.sin(psiRad); return [sx * sc.X * Math.cos(psiRad) * taper(sc, y), y, z]; }
const inside = (sc, p) => (p[0] / taper(sc, p[1]) / sc.X) ** 2 + (p[1] / sc.Y) ** 2 < 1;
function hitWall(sc, p, u) {
  let a = 0, b = 0.5;
  while (inside(sc, add(p, mul(u, b))) && b < 200) { a = b; b *= 2; }
  for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (inside(sc, add(p, mul(u, m)))) a = m; else b = m; }
  return add(p, mul(u, (a + b) / 2));
}
function hitWallOld(sc, p, u) {
  const a = (u[0] / sc.X) ** 2 + (u[1] / sc.Y) ** 2, bq = 2 * (p[0] * u[0] / sc.X ** 2 + p[1] * u[1] / sc.Y ** 2);
  const c = (p[0] / sc.X) ** 2 + (p[1] / sc.Y) ** 2 - 1;
  const s = (-bq + Math.sqrt(Math.max(0, bq * bq - 4 * a * c))) / (2 * a);
  return add(p, mul(u, s));
}

// ------------------------------------------------------------------ coupes de référence
function views(sc, G) {
  const lvMid = fromHeart(sc, [0, 0, G.l * 0.45]);
  const aoAxis = dirFromHeart(sc, G.ao);
  const laMid = fromHeart(sc, G.LAc);
  const aoAtLa = fromHeart(sc, add(G.A, mul(G.ao, Math.abs(G.LAc[2]) * 0.9)));
  if (G.mesh) return meshViews(sc, G, laMid, aoAxis, aoAtLa);
  return [
    { id: 'rplax4', name: _t('Parasternale droite grand axe 4 cavités'), side: 'right', target: lvMid, normal: sc.e2, beam: mul(sc.e1, -1), lat: mul(sc.e3, -1), lax: true,
      keys: [fromHeart(sc, [0, 0, G.epiL * 0.95]), laMid, fromHeart(sc, [G.M[0], 0, 0])] },
    { id: 'rplax5', name: _t('Parasternale droite grand axe, chambre de chasse'), side: 'right', target: fromHeart(sc, [0.2 * G.d, 0.14 * G.d, G.l * 0.35]),
      normal: norm(cross(sc.e3, dirFromHeart(sc, [0.83, 0.55, 0]))), beam: mul(dirFromHeart(sc, [0.83, 0.55, 0]), -1), lat: mul(sc.e3, -1), lax: true },
    { id: 'rpsa', name: _t('Parasternale droite petit axe (piliers)'), side: 'right', target: fromHeart(sc, [0, 0, G.l * 0.55]), normal: sc.e3, beam: mul(sc.e1, -1), lat: sc.e2 },
    { id: 'rpsab', name: _t('Parasternale droite petit axe, base (Ao/OG)'), side: 'right', target: mul(add(aoAtLa, laMid), 0.5), normal: aoAxis, beam: mul(sc.e1, -1), lat: sc.e2 },
    { id: 'lap4', name: _t('Apicale gauche 4 cavités'), side: 'left', target: fromHeart(sc, [0, 0, G.l * 0.3]), normal: sc.e2, beam: mul(sc.e3, -1), lat: sc.e1, lax: true,
      keys: [laMid, fromHeart(sc, [0, 0, G.epiL * 0.9])] },
  ];
}

// Coupes de référence sur le maillage : les plans passent par les repères anatomiques réels.
// 4 cavités : apex, centres des anneaux mitral et tricuspide ; chambre de chasse : apex, centres de
// l'anneau mitral et de la racine aortique.
function meshViews(sc, G, laMid, aoAxis, aoAtLa) {
  const ap = [0, 0, G.epiL], M = [G.M[0], G.M[1], 0], Tc = [G.Tc[0], G.Tc[1], 0], A = [G.A[0], G.A[1], 0];
  const plane = (p, q) => { const n = norm(cross(sub(p, ap), sub(q, ap))); return n[1] < 0 ? mul(n, -1) : n; };
  const h4 = plane(M, Tc), h5 = plane(A, M);
  const n4 = dirFromHeart(sc, h4), n5 = dirFromHeart(sc, h5);
  const inPlane = (n) => norm(sub(sc.e1, mul(n, dot(sc.e1, n)))); // direction du plan la plus proche de e1 (vers le VD)
  const mid = (p, q, z) => fromHeart(sc, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, z]);
  // petit axe de la base : plan passant par le centre de l'aorte au niveau des cusps et par le centre de
  // l'OG, aussi perpendiculaire à l'aorte que possible
  const ud = norm(sub(G.LAc, G.pv)), nb = norm(sub(G.ao, mul(ud, dot(G.ao, ud)))), baseMid = mul(add(G.pv, G.LAc), 0.5);
  // toit de l'OG (à l'opposé de l'anneau) : l'oreillette doit tenir entière dans le secteur
  const laRoof = fromHeart(sc, laRoofOf(G));
  return [
    { id: 'rplax4', name: _t('Parasternale droite grand axe 4 cavités'), side: 'right', target: mid(M, [0, 0, 0], G.l * 0.45), normal: n4, beam: mul(inPlane(n4), -1), lat: mul(sc.e3, -1), lax: true,
      keys: [fromHeart(sc, [0, 0, G.epiL * 0.95]), laMid, fromHeart(sc, M), laRoof] },
    { id: 'rplax5', name: _t('Parasternale droite grand axe, chambre de chasse'), side: 'right', target: mid(A, M, G.l * 0.3),
      normal: n5, beam: mul(inPlane(n5), -1), lat: mul(sc.e3, -1), lax: true, keys: [fromHeart(sc, A), fromHeart(sc, M)] },
    { id: 'rpsa', name: _t('Parasternale droite petit axe (piliers)'), side: 'right', target: fromHeart(sc, [0, 0, G.l * 0.55]), normal: sc.e3, beam: mul(sc.e1, -1), lat: sc.e2 },
    { id: 'rpsab', name: _t('Parasternale droite petit axe, base (Ao/OG)'), side: 'right', target: fromHeart(sc, baseMid), normal: dirFromHeart(sc, nb), beam: mul(sc.e1, -1), lat: sc.e2 },
    { id: 'lap4', name: _t('Apicale gauche 4 cavités'), side: 'left', target: mid(M, [0, 0, 0], G.l * 0.3), normal: n4, beam: mul(sc.e3, -1), lat: inPlane(n4), lax: true,
      keys: [laMid, fromHeart(sc, [0, 0, G.epiL * 0.9])] },
    ...(G.pa ? [paView(sc, G)] : []),
  ];
}
// Petit axe de la base, tronc pulmonaire : plan passant par le centre de l'aorte au niveau des cusps,
// l'anneau pulmonaire et la bifurcation (l'aorte en coupe, la chambre de chasse du VD, la valve et le
// tronc qui l'entourent).
function paView(sc, G) {
  const A = G.pa, n = norm(cross(sub(A.P, G.pv), sub(A.B, G.pv))), c = mul(add(add(G.pv, A.P), A.B), 1 / 3);
  const nn = dirFromHeart(sc, n);
  return { id: 'rpsapa', name: _t('Parasternale droite petit axe, base (tronc pulmonaire)'), side: 'right', target: fromHeart(sc, c),
    normal: dot(nn, sc.e3) < 0 ? mul(nn, -1) : nn, beam: mul(sc.e1, -1), lat: sc.e2, keys: [fromHeart(sc, G.pv), fromHeart(sc, A.P), fromHeart(sc, A.B)] };
}

// Pose qui réalise une coupe de référence : recherche du point de contact sur toute la paroi du
// côté de la fenêtre (faisceau vers la cible, dans le plan de référence, sans poumon ni côte).
function solveView(sc, G, v, t) {
  const sx = v.side === 'left' ? 1 : -1;
  let best = null;
  for (let psi = -84; psi <= 40; psi += 3) {
    for (let z = -9; z <= 9; z += 0.5) {
      const P0 = surfacePoint(sc, sx, psi * D2R, sc.center[2] + z);
      const n = wallNormal(sc, P0);
      const P = add(P0, mul(n, 0.02));
      const b = norm(sub(v.target, P));
      if (dot(b, n) < 0.35) continue; // angulation au-delà de ~70° : impossible
      const off = Math.abs(dot(b, v.normal)); // le faisceau doit être dans le plan de référence
      if (off > 0.35) continue;
      const along = dot(b, v.beam); // sens d'insonation de la coupe de référence
      let L = norm(cross(v.normal, b));
      if (dot(L, v.lat) < 0) L = mul(L, -1);
      const dist = Math.hypot(...sub(v.target, P));
      let bad = 0;
      for (const ang of [-0.45, -0.22, 0, 0.22, 0.45]) {
        const u = norm(add(mul(b, Math.cos(ang)), mul(L, Math.sin(ang))));
        for (let s2 = 0.1; s2 < dist; s2 += 0.15) {
          const p = add(P, mul(u, s2)), h = toHeart(sc, p);
          const id = classify(sc, G, p[0], p[1], p[2], h[0], h[1], h[2], t);
          if (id === T.LUNG || id === T.BONE) { bad += 1; break; }
        }
      }
      let miss = 0;
      for (const kp of v.keys || []) {
        const q = sub(kp, P), zb = dot(q, b), xl = dot(q, L);
        if (zb <= 0 || Math.abs(Math.atan2(xl, zb)) > 36 * D2R || Math.hypot(zb, xl) > sc.keyDepth) miss += 1;
      }
      let best1 = null;
      // orientation dans le plan : la cible peut être décalée de l'axe pour cadrer les repères
      for (const tilt of [-20, -10, 0, 10, 20]) {
        const bb = norm(rotAbout(b, v.normal, tilt * D2R));
        let LL = norm(cross(v.normal, bb)); if (dot(LL, v.lat) < 0) LL = mul(LL, -1);
        let m2 = 0;
        for (const kp of v.keys || []) {
          const q = sub(kp, P), zb = dot(q, bb), xl = dot(q, LL);
          if (zb <= 0 || Math.abs(Math.atan2(xl, zb)) > 36 * D2R || Math.hypot(zb, xl) > sc.keyDepth) m2 += 1;
        }
        if (!best1 || m2 < best1.m) best1 = { m: m2, b: bb, L: LL, tilt };
      }
      void miss;
      const score = bad * 10 + off * 40 + (1 - along) * 8 + dist * 0.2 + best1.m * 6 + Math.abs(best1.tilt) * 0.03;
      if (!best || score < best.s) best = { s: score, P, b: best1.b, L: best1.L };
    }
  }
  return poseFrom(sc, sub(best.P, mul(wallNormal(sc, best.P), 0.02)), best.b, best.L);
}

function viewScore(sc, f, vw) {
  const n = norm(cross(f.b, f.L));
  const ang = Math.acos(Math.min(1, Math.abs(dot(n, vw.normal)))) / D2R;
  const off = Math.abs(dot(sub(vw.target, f.P), n));
  const toT = norm(sub(vw.target, f.P));
  const dev = Math.acos(Math.min(1, dot(toT, f.b))) / D2R;
  return { ang, off, dev, q: Math.max(0, 1 - ang / 30) * Math.max(0, 1 - off / 1.5) * Math.max(0, 1 - Math.max(0, dev - 30) / 20) };
}

// ------------------------------------------------------------------ formation de l'image
function makeEngine() {
  return { NL: 0, NS: 0, re: null, im: null, env: null, tmpR: null, tmpI: null, lut: null, key: '' };
}

function setupGrid(eng, set, W, H) {
  const NL = set.lines, NS = Math.round(set.depth / 0.025);
  const key = [NL, NS, set.depth, set.sector, W, H].join(':');
  if (eng.key === key) return;
  eng.key = key; eng.NL = NL; eng.NS = NS;
  eng.re = new Float32Array(NL * NS); eng.im = new Float32Array(NL * NS);
  eng.tmpR = new Float32Array(NL * NS); eng.tmpI = new Float32Array(NL * NS);
  eng.env = new Float32Array(NL * NS);
  // table de conversion secteur → pixels
  const half = set.sector / 2 * D2R, scale = (H - 8) / set.depth, cx = W / 2;
  eng.scale = scale; eng.cx = cx;
  eng.lut = new Int32Array(W * H).fill(-1); eng.lutF = new Float32Array(W * H * 2);
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const xc = (px - cx) / scale, yc = (py - 4) / scale;
      const rr = Math.hypot(xc, yc), th = Math.atan2(xc, yc);
      if (yc <= 0 || rr >= set.depth || Math.abs(th) > half) continue;
      const li = (th + half) / (2 * half) * (NL - 1), si = rr / set.depth * (NS - 1);
      const i0 = Math.min(NL - 2, Math.floor(li)), s0 = Math.min(NS - 2, Math.floor(si));
      eng.lut[py * W + px] = i0 * NS + s0; eng.lutF[2 * (py * W + px)] = li - i0; eng.lutF[2 * (py * W + px) + 1] = si - s0;
    }
  }
}

// Calcule les lignes d'angles `thetas` (radians) : signal complexe en bande de base.
function acquire(sc, G, f, set, t, thetas, re, im, NS, seedT, ids) {
  const dr = set.depth / NS, fMHz = set.freq, tis = sc.tis;
  // imagerie harmonique : émission à f, réception à 2f ; atténuation à f à l'aller et 2f au retour
  const fAtt = set.harmonic ? 1.5 * fMHz : fMHz, fRx = set.harmonic ? 2 * fMHz : fMHz;
  const lam = 0.154 / fRx; // cm
  const hP = toHeart(sc, f.P);
  for (let li = 0; li < thetas.length; li++) {
    const th = thetas[li], c = Math.cos(th), s = Math.sin(th);
    const u = [f.b[0] * c + f.L[0] * s, f.b[1] * c + f.L[1] * s, f.b[2] * c + f.L[2] * s];
    const hu = [dot(u, sc.e1), dot(u, sc.e2), dot(u, sc.e3)];
    let att = 0, trans = 1, prev = T.WALL, pleura = -1, pleuraA = 0, trans0 = 0;
    const base = li * NS;
    for (let k = 0; k < NS; k++) {
      const rr = (k + 0.5) * dr;
      const x = f.P[0] + u[0] * rr, y = f.P[1] + u[1] * rr, z = f.P[2] + u[2] * rr;
      const id = classify(sc, G, x, y, z, hP[0] + hu[0] * rr, hP[1] + hu[1] * rr, hP[2] + hu[2] * rr, t);
      const tp = tis[id];
      let ar = 0, ai = 0;
      if (id !== T.AIR && trans > 1e-6) {
        // aller-retour : 2 × att/20 dB ; l'harmonique se forme avec la propagation (faible en surface)
        const amp = trans * Math.pow(10, -att / 10) * (set.harmonic ? 1 - 0.75 * Math.exp(-rr / 1.2) : 1);
        scatter(MAT[0], MAT[1], MAT[2]);
        const bs = Math.sqrt(tp.backscatter * BST * Math.exp(TEX_SD[id] * texture(MAT[0], MAT[1], MAT[2]) - TEX_SD[id] * TEX_SD[id] / 2)) * amp;
        ar = bs * SPK[0]; ai = bs * SPK[1];
        if (id !== prev) {
          const z1 = tis[prev].z, z2 = tp.z, R = ((z2 - z1) / (z2 + z1)) ** 2;
          const sp = 2.2 * Math.sqrt(R) * amp;
          ar += sp; ai += sp * 0.3;
          trans *= 1 - R;
          if (id === T.LUNG && pleura < 0) { pleura = k; pleuraA = sp; trans0 = amp; }
        }
        att += tp.alpha_db_cm_mhz * fAtt * dr;
      } else if (id === T.AIR) trans = 0;
      // surface pulmonaire : ligne pleurale brillante puis zone texturée qui s'éteint (réverbérations
      // dans les alvéoles sous-pleurales), indépendamment de la transmission dans le poumon
      if (id === T.LUNG && pleura >= 0) {
        const dd = (k - pleura) * dr;
        if (dd < 2.5) {
          scatter(x * 3.1 + 900, y * 3.1, z * 0.4 + 37 * Math.floor(t * 2));
          const pa = trans0 * (1.8 * Math.exp(-dd / 0.12) + 0.2 * Math.exp(-dd / 0.6));
          ar += pa * SPK[0]; ai += pa * SPK[1];
        }
      }
      prev = id;
      if (ids) ids[base + k] = id;
      re[base + k] = ar; im[base + k] = ai;
    }
    // réverbérations entre la sonde et la plèvre (lignes A)
    if (pleura > 0) {
      for (let m = 2; m <= 6; m++) {
        const k = pleura * m;
        if (k >= NS) break;
        const a = pleuraA * Math.pow(0.45, m - 1) * Math.pow(10, -(0.6 * fMHz * (m - 1) * pleura * dr) / 10);
        for (let j = -1; j <= 1; j++) if (k + j < NS && k + j >= 0) re[base + k + j] += a * (j === 0 ? 1 : 0.5);
      }
    }
    // bruit électronique et halo de réverbérations pariétales (clutter du champ proche,
    // décroissant avec la profondeur ; plus faible en harmonique)
    const hz = set.harmonic ? 0.012 : 0.03;
    for (let k = 0; k < NS; k++) {
      const rr = (k + 0.5) * dr;
      const h = hash3(li + seedT * 131, k, 77), g = hash3(li >> 1, k >> 2, 1201 + (seedT >> 3));
      const cl = hz * Math.exp(-rr / 2.2);
      re[base + k] += ((h & 0xffff) / 65536 - 0.5) * 2.2e-5 + cl * ((g & 0xffff) / 65536 - 0.5);
      im[base + k] += ((h >>> 16) / 65536 - 0.5) * 2.2e-5 + cl * ((g >>> 16) / 65536 - 0.5);
    }
  }
  return lam;
}

// Réponse impulsionnelle : axiale (≈ 1 longueur d'onde) puis latérale (faisceau focalisé).
function psf(set, NL, NS, re, im, tr, ti, lam, dth) {
  const dr = set.depth / NS;
  // impulsion d'environ 2 cycles : résolution axiale ≈ λ (FWHM)
  const sa = Math.max(0.6, (lam / 2.355) / dr), ra = Math.ceil(2.5 * sa);
  const ka = []; for (let j = -ra; j <= ra; j++) ka.push(Math.exp(-0.5 * (j / sa) ** 2));
  for (let l = 0; l < NL; l++) {
    const b = l * NS;
    for (let k = 0; k < NS; k++) {
      let sr = 0, si = 0;
      for (let j = -ra; j <= ra; j++) {
        const q = k + j; if (q < 0 || q >= NS) continue;
        sr += re[b + q] * ka[j + ra]; si += im[b + q] * ka[j + ra];
      }
      tr[b + k] = sr; ti[b + k] = si;
    }
  }
  const A = set.aperture, F = set.focus;
  for (let k = 0; k < NS; k++) {
    const rr = (k + 0.5) * dr;
    const w0 = lam * F / A, dof = 7 * lam * (F / A) ** 2;
    const wb = Math.min(A, w0 * Math.sqrt(1 + ((rr - F) / dof) ** 2));
    const sl = Math.min(6, Math.max(0.5, (wb / 2.355) / (rr * dth)));
    const rl = Math.ceil(2.2 * sl);
    for (let l = 0; l < NL; l++) {
      let sr = 0, si = 0, ws = 0;
      for (let j = -rl; j <= rl; j++) {
        const q = l + j; if (q < 0 || q >= NL) continue;
        const wgt = Math.exp(-0.5 * (j / sl) ** 2);
        sr += tr[q * NS + k] * wgt; si += ti[q * NS + k] * wgt; ws += wgt;
      }
      re[l * NS + k] = sr / Math.sqrt(ws); im[l * NS + k] = si / Math.sqrt(ws);
    }
    // lobes secondaires de l'ouverture : piédestal à −28 dB sur ±3 largeurs de faisceau
    // (voile des cavités au voisinage des structures brillantes)
    const rw = Math.min(NL - 1, Math.ceil(3 * sl) + 4), sideA = 0.04;
    let cr = 0, ci = 0;
    const pr = new Float64Array(NL + 1), pi = new Float64Array(NL + 1);
    for (let l = 0; l < NL; l++) { cr += tr[l * NS + k]; ci += ti[l * NS + k]; pr[l + 1] = cr; pi[l + 1] = ci; }
    for (let l = 0; l < NL; l++) {
      const a = Math.max(0, l - rw), b = Math.min(NL, l + rw + 1), n = b - a;
      re[l * NS + k] += sideA * (pr[b] - pr[a]) / Math.sqrt(n);
      im[l * NS + k] += sideA * (pi[b] - pi[a]) / Math.sqrt(n);
    }
  }
}

function tgcAt(set, rr) {
  const u = rr / set.depth, g = set.tgc;
  const v = u < 0.5 ? g[0] + (g[1] - g[0]) * (u / 0.5) : g[1] + (g[2] - g[1]) * ((u - 0.5) / 0.5);
  return v + 2 * 0.35 * set.freq * rr; // compensation de l'atténuation moyenne d'un trajet mixte sang/tissu
}

function toGray(set, re, im, env, NL, NS) {
  const dr = set.depth / NS, ref = 20 * Math.log10(Math.sqrt(0.3));
  // réduction de speckle légère (comme les filtres des échographes) : moyenne locale 3 × 3 de
  // l'intensité, mêlée à l'intensité brute ; comble les trous profonds du speckle de Rayleigh
  const P = new Float32Array(NL * NS);
  for (let i = 0; i < P.length; i++) P[i] = re[i] * re[i] + im[i] * im[i];
  const mix = set.srf ?? 0.5;
  for (let k = 0; k < NS; k++) {
    const add0 = set.gain + tgcAt(set, (k + 0.5) * dr) - ref;
    for (let l = 0; l < NL; l++) {
      const i = l * NS + k;
      let m = 0, n = 0;
      for (let dl = -1; dl <= 1; dl++) {
        const ll = l + dl; if (ll < 0 || ll >= NL) continue;
        for (let dk = -1; dk <= 1; dk++) { const kk = k + dk; if (kk < 0 || kk >= NS) continue; m += P[ll * NS + kk]; n++; }
      }
      const pw = (1 - mix) * P[i] + mix * m / n;
      const db = 10 * Math.log10(pw + 1e-24) + add0;
      const x = Math.min(1, Math.max(0, (db + set.dr) / set.dr - set.offset));
      env[i] = Math.pow(x, set.gamma);
    }
  }
}

// ------------------------------------------------------------------ Doppler
// Champ de vitesses du sang construit à partir des débits et des vitesses du moteur (API
// `echo.doppler`) : jets turbulents libres en aval des orifices (cône potentiel puis
// décroissance Uc = U0·B·d0/x, demi-largeur r½ = S·x ; Pope 2000), convergence hémisphérique
// en amont (v = Q / 2πr² : la zone de convergence, base de la PISA, en découle), écoulement en
// bloc dans l'aorte. Vitesses en cm/s, repère cardiaque.
const C_CM_S = 154000;
function dopplerFrame(r, t) {
  const D = r.echo.doppler.series, S = r.series, n = D.v_mi.length;
  const x = Math.min(Math.max(t * r.fs, 0), n - 1.001), i = Math.floor(x), f = x - i;
  const at = (a) => a[i] + (a[i + 1] - a[i]) * f;
  const o = {};
  for (const k of ['v_mi', 'a_mi', 'v_ao', 'v_tr', 'a_tv', 'v_pu', 'v_mr', 'eroa_mr', 'v_trj', 'eroa_tr', 'v_ar', 'v_pr']) o[k] = D[k] ? at(D[k]) : 0;
  for (const k of ['q_mi', 'q_ao', 'q_tr', 'q_pu']) o[k] = at(S[k]);
  return o;
}
const FLOW = new Float64Array(4); // vx, vy, vz (repère cardiaque), écart-type turbulent
function addJet(p, o, ax, U0, d0, geo) {
  if (U0 <= 0 || d0 <= 0) return;
  const r0 = p[0] - o[0], r1 = p[1] - o[1], r2 = p[2] - o[2];
  const x = r0 * ax[0] + r1 * ax[1] + r2 * ax[2];
  if (x <= 0) return;
  const rho2 = Math.max(0, r0 * r0 + r1 * r1 + r2 * r2 - x * x);
  const core = geo.jet_decay_b * d0;
  const Uc = x < core ? U0 : U0 * core / x, rh = Math.max(d0 / 2, geo.jet_spread_rate * x);
  const u = Uc * Math.exp(-0.693 * rho2 / (rh * rh));
  FLOW[0] += u * ax[0]; FLOW[1] += u * ax[1]; FLOW[2] += u * ax[2];
  FLOW[3] = Math.max(FLOW[3], (x < core ? 0.04 : 0.22) * u);
}
function addSink(p, o, ax, Q, r0, cap) {
  if (Q <= 0) return;
  const d0 = p[0] - o[0], d1 = p[1] - o[1], d2 = p[2] - o[2];
  if (d0 * ax[0] + d1 * ax[1] + d2 * ax[2] > 0) return; // seulement en amont
  const rr = Math.sqrt(d0 * d0 + d1 * d1 + d2 * d2) || 1e-6;
  const v = Math.min(cap, Q / (2 * Math.PI * Math.max(r0, rr) ** 2));
  FLOW[0] -= v * d0 / rr; FLOW[1] -= v * d1 / rr; FLOW[2] -= v * d2 / rr;
}
function flowAt(G, Dd, geo, h, region) {
  FLOW[0] = FLOW[1] = FLOW[2] = 0; FLOW[3] = 2;
  const tipM = G.mv ? G.mv.mid : [G.M[0], G.M[1], G.lfm * Math.sin(G.am)], orM = [G.M[0], G.M[1], 0];
  const tipT = G.tv ? G.tv.mid : [G.Tc[0], G.Tc[1], G.rt * 0.9 * Math.sin(G.at)], orT = [G.Tc[0], G.Tc[1], 0];
  const dE = 2 * Math.sqrt(Dd.a_mi / Math.PI), dT = 2 * Math.sqrt(Dd.a_tv / Math.PI);
  const dMR = 2 * Math.sqrt(Math.max(0, Dd.eroa_mr) / Math.PI), dTR = 2 * Math.sqrt(Math.max(0, Dd.eroa_tr) / Math.PI);
  const up = [0, 0, 1], down = [0, 0, -1], negAo = [-G.ao[0], -G.ao[1], -G.ao[2]];
  switch (region) {
    case RG.LV:
      addJet(h, tipM, up, Dd.v_mi, dE, geo);
      addSink(h, G.A, G.ao, Dd.q_ao, G.rann, Dd.v_ao);
      if (Dd.v_mr > 0) addSink(h, orM, down, -Dd.q_mi, dMR / 2, Dd.v_mr);
      if (Dd.v_ar > 0) addJet(h, G.A, negAo, Dd.v_ar, 0.3, geo);
      break;
    case RG.AO: {
      const r0 = h[0] - G.A[0], r1 = h[1] - G.A[1], r2 = h[2] - G.A[2];
      const sa = r0 * G.ao[0] + r1 * G.ao[1] + r2 * G.ao[2];
      const rho = Math.sqrt(Math.max(0, r0 * r0 + r1 * r1 + r2 * r2 - sa * sa)) / G.rao;
      const u = Dd.v_ao * (1 - 0.25 * rho * rho) / 0.875;
      FLOW[0] = u * G.ao[0]; FLOW[1] = u * G.ao[1]; FLOW[2] = u * G.ao[2]; FLOW[3] = 0.03 * u + 2;
      break;
    }
    case RG.LA: case RG.MV:
      addSink(h, orM, up, Dd.q_mi, G.rm, Dd.v_mi);
      if (Dd.v_mr > 0) addJet(h, orM, down, Dd.v_mr, dMR, geo);
      break;
    case RG.RV:
      addJet(h, tipT, up, Dd.v_tr, dT, geo);
      if (Dd.v_trj > 0) addSink(h, orT, down, -Dd.q_tr, dTR / 2, Dd.v_trj);
      if (G.pa) {
        // chambre de chasse : convergence vers l'anneau pulmonaire ; fuite pulmonaire en diastole
        addSink(h, G.pa.P, G.pa.ax, Dd.q_pu, G.pa.rpv, Dd.v_pu);
        if (Dd.v_pr > 0) addJet(h, G.pa.P, mul(G.pa.ax, -1), Dd.v_pr, 0.3, geo);
      }
      break;
    case RG.PA: {
      // tronc et branches : écoulement le long de l'axe local, profil aplati (pic central = v_pu à
      // l'anneau). Le débit est conservé quand la lumière s'élargit (tronc dilaté, branches : v = Q / A),
      // sans accélération artificielle si le tronc est plus étroit que l'anneau.
      const A = G.pa, rr = PAQ.rho / Math.max(1e-6, PAQ.r), k = PAQ.kind >= 2 ? 0.5 : 1;
      const u = Dd.v_pu * Math.min(1, k * (A.rpv * A.rpv) / (PAQ.r * PAQ.r)) * (1 - 0.25 * rr * rr);
      FLOW[0] = u * PAQ.tan[0]; FLOW[1] = u * PAQ.tan[1]; FLOW[2] = u * PAQ.tan[2]; FLOW[3] = 0.03 * Math.abs(u) + 2;
      break;
    }
    case RG.RA: case RG.TV:
      addSink(h, orT, up, Dd.q_tr, G.rt, Dd.v_tr);
      if (Dd.v_trj > 0) addJet(h, orT, down, Dd.v_trj, dTR, geo);
      break;
    default: break;
  }
}
// Vitesse Doppler (cm/s, positive vers la sonde) au point p du faisceau de direction u.
function dopplerAt(sc, G, Dd, geo, p, u, t) {
  const h = toHeart(sc, p);
  const id = classify(sc, G, p[0], p[1], p[2], h[0], h[1], h[2], t);
  if (id !== T.BLOOD) return null;
  flowAt(G, Dd, geo, h, REGION);
  const vb0 = FLOW[0] * sc.e1[0] + FLOW[1] * sc.e2[0] + FLOW[2] * sc.e3[0];
  const vb1 = FLOW[0] * sc.e1[1] + FLOW[1] * sc.e2[1] + FLOW[2] * sc.e3[1];
  const vb2 = FLOW[0] * sc.e1[2] + FLOW[1] * sc.e2[2] + FLOW[2] * sc.e3[2];
  return { v: -(vb0 * u[0] + vb1 * u[1] + vb2 * u[2]), s: FLOW[3], speed: Math.hypot(FLOW[0], FLOW[1], FLOW[2]), dir: [vb0, vb1, vb2] };
}
const dopFreq = (set) => (set.harmonic ? 1.6 * set.freq : set.freq); // MHz, émission Doppler
// Limite de Nyquist (cm/s) pour une profondeur maximale d'échantillonnage `dmax` (cm).
const nyquistMax = (set, dmax) => C_CM_S * (C_CM_S / (2 * dmax)) / (4 * dopFreq(set) * 1e6);
let SEED = 1;
const gauss = () => { SEED = (Math.imul(SEED, 1664525) + 1013904223) >>> 0; const u1 = (SEED + 1) / 4294967297; SEED = (Math.imul(SEED, 1664525) + 1013904223) >>> 0; return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * SEED / 4294967296); };
const wrap = (v, vn) => { const w = 2 * vn; return ((((v + vn) % w) + w) % w) - vn; };

// Doppler couleur dans la boîte : vitesse moyenne estimée (bruit, turbulence) et repliement.
function colorDoppler(sc, G, Dd, geo, f, set, t, box, eng) {
  const NS = eng.NS, dr = set.depth / NS, half = set.sector / 2 * D2R, dth = 2 * half / (eng.NL - 1);
  const l0 = Math.max(0, Math.round((box.th0 + half) / dth)), l1 = Math.min(eng.NL - 1, Math.round((box.th1 + half) / dth));
  const s0 = Math.max(0, Math.round(box.r0 / dr)), s1 = Math.min(NS - 1, Math.round(box.r1 / dr));
  const LS = 2, SS = 4, nl = Math.floor((l1 - l0) / LS) + 1, ns = Math.floor((s1 - s0) / SS) + 1;
  const vn = Math.min(set.cScale, nyquistMax(set, box.r1));
  const vel = new Float32Array(nl * ns).fill(NaN), vr = new Float32Array(nl * ns);
  for (let a = 0; a < nl; a++) {
    const th = -half + (l0 + a * LS) * dth, c = Math.cos(th), s = Math.sin(th);
    const u = [f.b[0] * c + f.L[0] * s, f.b[1] * c + f.L[1] * s, f.b[2] * c + f.L[2] * s];
    for (let k = 0; k < ns; k++) {
      const rr = (s0 + k * SS + 0.5) * dr;
      const q = dopplerAt(sc, G, Dd, geo, [f.P[0] + u[0] * rr, f.P[1] + u[1] * rr, f.P[2] + u[2] * rr], u, t);
      if (!q) continue;
      const est = q.v + q.s * gauss() + 0.02 * vn * gauss();
      if (Math.abs(q.v) < set.wallFilter * vn && q.s < 0.3 * vn) continue; // filtre de paroi
      vel[a * ns + k] = wrap(est, vn) / vn;
      vr[a * ns + k] = Math.min(1, q.s / (0.5 * vn));
    }
  }
  return { l0, s0, LS, SS, nl, ns, vel, vr, vn };
}
function colorOf(v, vr) {
  const a = Math.abs(v);
  let r, g, b;
  if (v >= 0) { r = Math.min(1, 0.35 + 1.1 * a); g = Math.max(0, 1.5 * a - 0.55); b = 0; } else { b = Math.min(1, 0.4 + 1.1 * a); g = Math.max(0, 1.5 * a - 0.55); r = 0; }
  g = Math.min(1, g + 0.7 * vr);
  return [255 * r, 255 * g, 255 * b];
}

// Une colonne du spectre (PW : volume d'échantillonnage ; CW : toute la ligne).
function spectrumColumn(sc, r, set, pose, gate, tc, mode, nb, vmax) {
  const G = frameGeometry(r, sc, tc), Dd = dopplerFrame(r, tc), geo = r.echo.geometry, f = probeFrame(sc, pose);
  if (set.flip) f.L = mul(f.L, -1);
  const c = Math.cos(gate.theta), s = Math.sin(gate.theta);
  const u = [f.b[0] * c + f.L[0] * s, f.b[1] * c + f.L[1] * s, f.b[2] * c + f.L[2] * s];
  const per = norm(cross(cross(f.b, f.L), u));
  const hist = new Float32Array(nb);
  const vn = mode === 'pw' ? Math.min(nyquistMax(set, gate.r), set.pwScale) : vmax;
  const N = mode === 'pw' ? 28 : 70;
  for (let i = 0; i < N; i++) {
    const rr = mode === 'pw' ? gate.r + (Math.random() - 0.5) * set.gateLen : 0.4 + Math.random() * (set.depth - 0.4);
    const lat = (Math.random() - 0.5) * (mode === 'pw' ? 0.25 : 0.2);
    const p = add(add(f.P, mul(u, rr)), mul(per, lat));
    const q = dopplerAt(sc, G, Dd, geo, p, u, tc);
    if (!q) continue;
    for (let j = 0; j < 4; j++) {
      let v = q.v + q.s * gauss();
      v = mode === 'pw' ? wrap(v, vn) : Math.max(-vmax, Math.min(vmax, v));
      const sb = 0.05 * Math.abs(v) + 2; // élargissement spectral (ouverture)
      const bc = (v + vn) / (2 * vn) * (nb - 1), bw = sb / (2 * vn) * (nb - 1);
      for (let k = Math.max(0, Math.floor(bc - 2 * bw)); k <= Math.min(nb - 1, Math.ceil(bc + 2 * bw)); k++) hist[k] += Math.exp(-0.5 * ((k - bc) / Math.max(0.5, bw)) ** 2);
    }
  }
  return { hist, vn };
}

// ------------------------------------------------------------------ montage
export function mountEcho(v, r, E, ui) {
  if (E.raf) cancelAnimationFrame(E.raf);
  if (typeof window !== 'undefined') window.__echo = E; // accès pour les tests de l'interface
  if (E.onKey) window.removeEventListener('keydown', E.onKey);
  const sc = buildScene(r), dur = r.duration_s, tr = r.echo.truth;
  const set = E.set;
  if (!set.depth) set.depth = sc.defDepth;
  if (!set.focus) set.focus = set.depth * 0.5;
  if (!set.freq) set.freq = set.harmonic ? (r.echo.bw < 10 ? 3.5 : r.echo.bw < 25 ? 1.7 : 1.5) : (r.echo.bw < 10 ? 7 : r.echo.bw < 25 ? 5 : 3.5);
  const G0 = frameGeometry(r, sc, 0);
  const VIEWS = views(sc, G0);
  if (!E.pose) E.pose = solveView(sc, G0, VIEWS[0], 0);
  const fmt = ui.fmt;
  const slider = (id, lab, min, max, step, val, unit = '°') => `<label class="ec-sl">${lab} <b id="${id}-v">${fmt(val, step < 1 ? 1 : 0)}${unit}</b>
     <input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${val}"></label>`;
  const P = E.pose;
  v.innerHTML = `<div class="warn">${_t("Prototype d'échocardiographie virtuelle. La géométrie des cavités vient du modèle : volumes, paroi à volume myocardique constant, OG et OD observées, ouvertures valvulaires suivant les débits. Forme du cœur : cœur humain sain segmenté sur scanner (Rodero et al. 2021, Zenodo 10.5281/zenodo.4590294, CC BY 4.0), mis aux dimensions du modèle canin ; anatomie humaine faute de segmentation canine ouverte. Le thorax, l'orientation du cœur et l'acoustique sont schématiques (evidence D). Usage pédagogique uniquement.")}</div>
  <div class="ec">
    <div class="ec-main">
      <div class="ec-bar">
        <button class="hv-play" id="e-play" aria-label="${_t('Lecture ou pause (espace)')}">${E.playing ? '❚❚' : '▶'}</button>
        <span id="e-time" class="note"></span>
        <span class="hv-seg">${[0.1, 0.25, 0.5, 1].map((s) => `<button data-espeed="${s}" class="${E.speed === s ? 'on' : ''}">×${String(s).replace('.', DEC)}</button>`).join('')}</span>
        <button id="e-prev" title="${_t('image précédente (←)')}">◀︎</button><button id="e-next" title="${_t('image suivante (→)')}">▶︎</button>
        <label class="inline"><input type="checkbox" id="e-mm" ${E.mmode ? 'checked' : ''}> ${_t('Mode TM')}</label>
        <label class="inline">${_t('Doppler')} <select id="e-dop">${[['off', _t('aucun')], ['color', _t('couleur')], ['pw', _t('pulsé (PW)')], ['cw', _t('continu (CW)')], ['color+pw', _t('couleur + PW')], ['color+cw', _t('couleur + CW')]].map(([k, l]) => `<option value="${k}" ${E.dop === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="inline"><input type="checkbox" id="e-flip" ${set.flip ? 'checked' : ''}> ${_t('Inverser gauche-droite')}</label>
        <label class="inline"><input type="checkbox" id="e-harm" ${set.harmonic ? 'checked' : ''}> ${_t('Harmonique')}</label>
      </div>
      <canvas id="e-img" width="640" height="560" class="ec-img"></canvas>
      <canvas id="e-mmc" width="640" height="300" class="ec-img" ${E.mmode ? '' : 'hidden'}></canvas>
      <canvas id="e-spec" width="640" height="300" class="ec-img" ${/pw|cw/.test(E.dop) ? '' : 'hidden'}></canvas>
      <div class="note" id="e-dopinfo"></div>
      <div class="note" id="e-perf"></div>
    </div>
    <div class="ec-side">
      ${ui.card(_t('Sonde'), `
        <div class="row"><label>${_t('Fenêtre')}<select id="e-side"><option value="right" ${P.side === 'right' ? 'selected' : ''}>${_t('Hémithorax droit')}</option><option value="left" ${P.side === 'left' ? 'selected' : ''}>${_t('Hémithorax gauche')}</option></select></label></div>
        ${slider('e-psi', _t('Hauteur sur la paroi (ventral ↔ dorsal)'), -85, 60, 0.5, P.psi)}
        ${slider('e-z', _t('Position crânio-caudale'), -12, 12, 0.05, P.z, ' cm')}
        ${slider('e-tz', _t('Angulation crânio-caudale'), -60, 60, 0.5, P.tiltZ)}
        ${slider('e-tc', _t('Angulation dorso-ventrale'), -60, 60, 0.5, P.tiltC)}
        ${slider('e-rot', _t('Rotation (repère)'), -180, 180, 1, P.rot)}
        <div class="row"><button id="e-gyro">${_t('Sonde = téléphone (gyroscope)')}</button><button id="e-cal" hidden>${_t('Recalibrer')}</button></div>
        <div class="note" id="e-gyro-st">${_t('Sur un téléphone : ouvrir cette page, tenir le téléphone comme une sonde (bord supérieur vers le thorax) puis activer. Le point de contact reste réglé par les curseurs.')}</div>
        <div id="e-score" class="note"></div>
        <div class="note">${_t('Aide (place la sonde sur la coupe de référence) :')}</div>
        <div class="ec-views">${VIEWS.map((x, i) => `<button data-view="${i}">${x.name}</button>`).join('')}</div>
        <canvas id="e-inset" width="320" height="170" class="ec-inset"></canvas>`)}
      ${ui.card(_t('Doppler'), `
        ${slider('e-cs', _t('Échelle couleur (Nyquist)'), 10, 150, 1, set.cScale, ' cm/s')}
        ${slider('e-wf', _t('Filtre de paroi'), 0, 0.3, 0.01, set.wallFilter, '')}
        ${slider('e-pws', _t('Échelle PW (Nyquist)'), 20, 300, 1, set.pwScale, ' cm/s')}
        ${slider('e-cws', _t('Échelle CW'), 100, 800, 10, set.cwScale, ' cm/s')}
        ${slider('e-bx', _t('Boîte couleur : centre'), -40, 40, 1, E.box.c, '°')}
        ${slider('e-bw', _t('Boîte couleur : largeur'), 10, 80, 1, E.box.w, '°')}
        ${slider('e-br0', _t('Boîte couleur : haut'), 0.5, 15, 0.1, E.box.r0, ' cm')}
        ${slider('e-br1', _t('Boîte couleur : bas'), 1, 20, 0.1, E.box.r1, ' cm')}
        <div class="note">${_t("PW/CW : clic sur l'image (pendant la lecture, ou Maj + clic) pour placer la ligne et la porte. La limite de Nyquist dépend de la profondeur (fréquence de répétition maximale) : au-delà, repliement spectral.")}</div>`)}
      ${ui.card(_t('Réglages'), `
        ${slider('e-freq', _t('Fréquence'), 2, 10, 0.5, set.freq, ' MHz')}
        ${slider('e-depth', _t('Profondeur'), 3, 20, 0.5, set.depth, ' cm')}
        ${slider('e-focus', _t('Focale'), 1, 20, 0.5, set.focus, ' cm')}
        ${slider('e-gain', _t('Gain'), -30, 30, 1, set.gain, ' dB')}
        ${slider('e-dr', _t('Gamme dynamique'), 30, 80, 1, set.dr, ' dB')}
        <div class="row">${[_t('TGC proche'), _t('TGC milieu'), _t('TGC loin')].map((k, i) => slider('e-tgc' + i, k, -20, 20, 1, set.tgc[i], ' dB')).join('')}</div>`)}
      ${ui.card(_t('Mesures (image figée)'), `
        <div class="row"><label>${_t('Mesure')}<select id="e-mlab">${MEAS.map((m) => `<option value="${m[0]}">${m[1]}</option>`).join('')}</select></label>
        <button id="e-mclear">${_t('Effacer')}</button><button id="e-truth">${E.showTruth ? _t('Masquer modèle') : _t('Comparer au modèle')}</button></div>
        <div class="note">${_t("Mettre en pause, puis cliquer-glisser sur l'image (ou sur le TM) entre les deux bords à mesurer.")}</div>
        <div id="e-mlist"></div>`)}
    </div>
  </div>`;
  const $ = (s) => v.querySelector(s);
  const cv = $('#e-img'), ctx = cv.getContext('2d');
  const mm = $('#e-mmc'), mctx = mm.getContext('2d');
  const W = cv.width, IH = cv.height - 90; // bas : ECG
  const img = ctx.createImageData(W, IH);
  const eng = E.eng || (E.eng = makeEngine());
  const mmBuf = E.mmBuf && E.mmBuf.width === mm.width ? E.mmBuf : (E.mmBuf = mctx.createImageData(mm.width, mm.height - 50));
  E.mmT = E.mmT || [];
  let frame = 0, dirty = true;

  const geomNow = () => frameGeometry(r, sc, E.t);
  const pose = () => E.pose;

  function drawB() {
    setupGrid(eng, set, W, IH);
    const G = geomNow(), f = probeFrame(sc, pose());
    if (set.flip) f.L = mul(f.L, -1);
    const NL = eng.NL, NS = eng.NS, half = set.sector / 2 * D2R, dth = 2 * half / (NL - 1);
    const thetas = Array.from({ length: NL }, (_, i) => -half + i * dth);
    const t0 = performance.now();
    const lam = acquire(sc, G, f, set, E.t, thetas, eng.re, eng.im, NS, frame);
    psf(set, NL, NS, eng.re, eng.im, eng.tmpR, eng.tmpI, lam, dth);
    toGray(set, eng.re, eng.im, eng.env, NL, NS);
    const env = eng.env;
    if (!eng.prev || eng.prev.length !== env.length) eng.prev = new Float32Array(env);
    const pk = E.playing ? set.persist : 0;
    for (let i = 0; i < env.length; i++) { env[i] = pk * eng.prev[i] + (1 - pk) * env[i]; eng.prev[i] = env[i]; }
    const d = img.data;
    let col = null;
    if (/color/.test(E.dop)) {
      const bx = { th0: (E.box.c - E.box.w / 2) * D2R, th1: (E.box.c + E.box.w / 2) * D2R, r0: E.box.r0, r1: Math.min(set.depth, E.box.r1) };
      col = colorDoppler(sc, G, dopplerFrame(r, E.t), r.echo.geometry, f, set, E.t, bx, eng);
      col.bx = bx;
    }
    for (let p = 0; p < W * IH; p++) {
      const i = eng.lut[p];
      let g = 0;
      if (i >= 0) {
        const fx = eng.lutF[2 * p], fy = eng.lutF[2 * p + 1];
        g = (env[i] * (1 - fy) + env[i + 1] * fy) * (1 - fx) + (env[i + NS] * (1 - fy) + env[i + NS + 1] * fy) * fx;
      }
      const c = Math.round(255 * g);
      d[4 * p] = c; d[4 * p + 1] = c; d[4 * p + 2] = Math.min(255, c + 4); d[4 * p + 3] = 255;
      if (col && i >= 0 && g < 0.62) {
        const li = Math.floor(i / NS) + eng.lutF[2 * p], si = (i % NS) + eng.lutF[2 * p + 1];
        const a = Math.round((li - col.l0) / col.LS), k = Math.round((si - col.s0) / col.SS);
        if (a >= 0 && a < col.nl && k >= 0 && k < col.ns) {
          const v = col.vel[a * col.ns + k];
          if (!Number.isNaN(v)) { const rgb = colorOf(v, col.vr[a * col.ns + k]); d[4 * p] = rgb[0]; d[4 * p + 1] = rgb[1]; d[4 * p + 2] = rgb[2]; }
        }
      }
    }
    E.lastCol = col;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, cv.height);
    ctx.putImageData(img, 0, 0);
    overlay(f, G);
    drawEcg();
    $('#e-perf').textContent = _T`${NL} lignes × ${NS} échantillons, ${fmt(performance.now() - t0, 0)} ms par image`;
    frame++;
    return { f, G };
  }

  function overlay(f, G) {
    ctx.save();
    ctx.font = '12px system-ui'; ctx.fillStyle = '#9fd3c7';
    ctx.fillText(_T`${set.harmonic ? `H ${fmt(set.freq, 1)}/${fmt(2 * set.freq, 1)}` : fmt(set.freq, 1)} MHz  ·  prof. ${fmt(set.depth, 1)} cm  ·  gain ${set.gain} dB  ·  GD ${set.dr} dB`, 8, 16);
    ctx.fillText(_T`FC ${fmt(r.hr, 0)}/min`, W - 90, 16);
    // échelle de profondeur
    ctx.strokeStyle = '#6aa'; ctx.fillStyle = '#6aa';
    for (let c = 1; c < set.depth; c++) {
      const y = 4 + c * eng.scale;
      ctx.fillRect(W - 14, y, c % 5 === 0 ? 10 : 5, 1);
      if (c % 5 === 0) ctx.fillText(String(c), W - 34, y + 4);
    }
    // repère de la sonde (point d'index)
    const half = set.sector / 2 * D2R, rr = 1.2;
    ctx.fillStyle = '#ffb000';
    ctx.beginPath(); ctx.arc(eng.cx + Math.sin(half) * rr * eng.scale, 4 + Math.cos(half) * rr * eng.scale, 4, 0, 7); ctx.fill();
    // ligne TM
    if (E.mmode) {
      const th = E.mTheta;
      ctx.strokeStyle = 'rgba(120,220,255,.7)'; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(eng.cx, 4); ctx.lineTo(eng.cx + Math.sin(th) * set.depth * eng.scale, 4 + Math.cos(th) * set.depth * eng.scale); ctx.stroke();
      ctx.setLineDash([]);
    }
    // mesures
    const P2 = (th, rr) => [eng.cx + Math.sin(th) * rr * eng.scale, 4 + Math.cos(th) * rr * eng.scale];
    if (E.lastCol) {
      const b = E.lastCol.bx;
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1; ctx.beginPath();
      let q = P2(b.th0, b.r0); ctx.moveTo(q[0], q[1]);
      for (let a = b.th0; a <= b.th1 + 1e-6; a += (b.th1 - b.th0) / 16) { q = P2(a, b.r0); ctx.lineTo(q[0], q[1]); }
      for (let a = b.th1; a >= b.th0 - 1e-6; a -= (b.th1 - b.th0) / 16) { q = P2(a, b.r1); ctx.lineTo(q[0], q[1]); }
      ctx.closePath(); ctx.stroke();
      // barre de couleurs et limite de Nyquist
      for (let y = 0; y < 100; y++) { const v = 1 - y / 50; const c = colorOf(v, 0); ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; ctx.fillRect(10, 40 + y, 10, 1); }
      ctx.fillStyle = '#ddd'; ctx.font = '11px system-ui';
      ctx.fillText(`+${fmt(E.lastCol.vn, 0)}`, 24, 46); ctx.fillText(`−${fmt(E.lastCol.vn, 0)} cm/s`, 24, 140);
    }
    if (/pw|cw/.test(E.dop)) {
      const g = E.gate, a = P2(g.theta, 0), b = P2(g.theta, set.depth);
      ctx.strokeStyle = 'rgba(160,255,160,.75)'; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]);
      if (/pw/.test(E.dop)) {
        const nx = Math.cos(g.theta) * 6, ny = -Math.sin(g.theta) * 6;
        for (const rr of [g.r - set.gateLen / 2, g.r + set.gateLen / 2]) { const c = P2(g.theta, rr); ctx.beginPath(); ctx.moveTo(c[0] - nx, c[1] - ny); ctx.lineTo(c[0] + nx, c[1] + ny); ctx.stroke(); }
      } else { const c = P2(g.theta, g.r); ctx.beginPath(); ctx.arc(c[0], c[1], 4, 0, 7); ctx.stroke(); }
    }
    for (const m of E.meas) if (m.where === 'b') drawCaliper(ctx, m, eng.cx, eng.scale, 0);
    if (E.drag && E.drag.where === 'b') drawCaliper(ctx, E.drag, eng.cx, eng.scale, 0);
    ctx.restore();
    void f; void G;
  }

  function drawCaliper(c, m, cx, s, oy) {
    c.strokeStyle = '#ffe26a'; c.fillStyle = '#ffe26a'; c.lineWidth = 1.2;
    const X = (p) => (m.where === 'b' ? cx + p[0] * s : p[0]);
    const Yp = (p) => (m.where === 'b' ? 4 + p[1] * s : p[1]) + oy;
    c.beginPath(); c.moveTo(X(m.a), Yp(m.a)); c.lineTo(X(m.b), Yp(m.b)); c.stroke();
    for (const p of [m.a, m.b]) { c.beginPath(); c.moveTo(X(p) - 5, Yp(p)); c.lineTo(X(p) + 5, Yp(p)); c.moveTo(X(p), Yp(p) - 5); c.lineTo(X(p), Yp(p) + 5); c.stroke(); }
    c.font = '12px system-ui';
    c.fillText(`${m.lab ? labOf(m.lab) + ' ' : ''}${fmt(m.cm, 2)} cm`, X(m.b) + 6, Yp(m.b) - 6);
  }

  function drawEcg() {
    const y0 = IH + 10, h = 70, win = 3;
    ctx.fillStyle = '#000'; ctx.fillRect(0, IH, W, cv.height - IH);
    ctx.strokeStyle = '#3ad16b'; ctx.lineWidth = 1.2; ctx.beginPath();
    const fsE = r.ecg_fs, t1 = E.t, t0 = t1 - win;
    for (let px = 0; px < W; px++) {
      const tt = t0 + (px / W) * win;
      const i = Math.round(tt * fsE);
      const val = i >= 0 && i < r.ecg.length ? r.ecg[i] : 0;
      const y = y0 + h * 0.6 - val * h * 0.28;
      if (px === 0) ctx.moveTo(px, y); else ctx.lineTo(px, y);
    }
    ctx.stroke();
    ctx.fillStyle = '#e0465a'; ctx.fillRect(W - 2, y0, 2, h);
  }

  // ---------------------------------------------- mode TM
  function mmColumn(tcol) {
    const G = frameGeometry(r, sc, tcol), f = probeFrame(sc, pose());
    if (set.flip) f.L = mul(f.L, -1);
    const NS = eng.NS, half = set.sector / 2 * D2R, dth = 2 * half / (eng.NL - 1);
    const thetas = [-2, -1, 0, 1, 2].map((k) => E.mTheta + k * dth);
    const re = new Float32Array(5 * NS), im = new Float32Array(5 * NS), t1 = new Float32Array(5 * NS), t2 = new Float32Array(5 * NS), env = new Float32Array(5 * NS);
    const lam = acquire(sc, G, f, set, tcol, thetas, re, im, NS, Math.floor(tcol * 997));
    psf(set, 5, NS, re, im, t1, t2, lam, dth);
    toGray(set, re, im, env, 5, NS);
    return env.subarray(2 * NS, 3 * NS);
  }
  function drawM(advanceTo) {
    const MW = mm.width, MH = mm.height - 50, sweep = 3;
    const colDt = sweep / MW;
    if (E.mLast === undefined || advanceTo < E.mLast || advanceTo - E.mLast > sweep) E.mLast = advanceTo - colDt;
    let n = 0;
    while (E.mLast + colDt <= advanceTo && n < 40) {
      E.mLast += colDt; n++;
      const col = Math.floor(((E.mLast % sweep) + sweep) % sweep / colDt) % MW;
      const env = mmColumn(E.mLast), NS = env.length, dd = mmBuf.data;
      for (let y = 0; y < MH; y++) {
        const g = env[Math.min(NS - 1, Math.floor((y / MH) * NS))] * 255;
        const p = 4 * (y * MW + col);
        dd[p] = g; dd[p + 1] = g; dd[p + 2] = Math.min(255, g + 4); dd[p + 3] = 255;
      }
      E.mmT[col] = E.mLast;
    }
    mctx.fillStyle = '#000'; mctx.fillRect(0, 0, MW, mm.height);
    mctx.putImageData(mmBuf, 0, 0);
    const cur = Math.floor(((E.mLast % sweep) + sweep) % sweep / colDt);
    mctx.fillStyle = '#e0465a'; mctx.fillRect(cur, 0, 2, MH);
    // ECG sous le TM
    mctx.strokeStyle = '#3ad16b'; mctx.beginPath();
    for (let px = 0; px < MW; px++) {
      const tt = E.mmT[px]; if (tt === undefined) continue;
      const i = Math.round(tt * r.ecg_fs), val = r.ecg[i] || 0;
      const y = MH + 30 - val * 14;
      if (px === 0 || E.mmT[px - 1] === undefined || Math.abs(E.mmT[px - 1] - tt) > 0.1) mctx.moveTo(px, y); else mctx.lineTo(px, y);
    }
    mctx.stroke();
    mctx.fillStyle = '#9fd3c7'; mctx.font = '12px system-ui'; mctx.fillText(_t('Mode TM : 3 s par balayage'), 8, 14);
    for (const m of E.meas) if (m.where === 'm') drawCaliper(mctx, m, 0, 0, 0);
    if (E.drag && E.drag.where === 'm') drawCaliper(mctx, E.drag, 0, 0, 0);
  }

  // ---------------------------------------------- spectre Doppler (PW / CW)
  const sp = $('#e-spec'), sctx = sp.getContext('2d');
  const SW = sp.width, SH = sp.height - 50, NB = SH;
  const spBuf = E.spBuf && E.spBuf.width === SW ? E.spBuf : (E.spBuf = sctx.createImageData(SW, SH));
  E.spT = E.spT || [];
  function drawS(advanceTo) {
    const mode = /pw/.test(E.dop) ? 'pw' : 'cw', sweep = 3, colDt = sweep / SW;
    const vmax = mode === 'cw' ? set.cwScale : Math.min(nyquistMax(set, E.gate.r), set.pwScale);
    E.spScale = vmax;
    if (E.sLast === undefined || advanceTo < E.sLast || advanceTo - E.sLast > sweep) E.sLast = advanceTo - colDt;
    let n = 0;
    while (E.sLast + colDt <= advanceTo && n < 30) {
      E.sLast += colDt; n++;
      const col = Math.floor(((E.sLast % sweep) + sweep) % sweep / colDt) % SW;
      const { hist } = spectrumColumn(sc, r, set, pose(), E.gate, E.sLast, mode, NB, vmax);
      const mx = mode === 'pw' ? 30 : 60, dd = spBuf.data;
      for (let y = 0; y < SH; y++) {
        const hv = hist[NB - 1 - y];
        const g = Math.min(255, 255 * Math.log1p(hv * 3) / Math.log1p(mx * 3) + 10 * Math.random());
        const p = 4 * (y * SW + col); dd[p] = g; dd[p + 1] = g; dd[p + 2] = g; dd[p + 3] = 255;
      }
      E.spT[col] = E.sLast;
    }
    sctx.fillStyle = '#000'; sctx.fillRect(0, 0, SW, sp.height);
    sctx.putImageData(spBuf, 0, 0);
    const cur = Math.floor(((E.sLast % sweep) + sweep) % sweep / colDt);
    sctx.fillStyle = '#e0465a'; sctx.fillRect(cur, 0, 2, SH);
    // ligne de base et graduations (m/s ; positif = vers la sonde)
    sctx.strokeStyle = '#6aa'; sctx.fillStyle = '#9fd3c7'; sctx.font = '11px system-ui';
    sctx.beginPath(); sctx.moveTo(0, SH / 2); sctx.lineTo(SW, SH / 2); sctx.stroke();
    const step = vmax > 300 ? 100 : vmax > 120 ? 50 : 20;
    for (let v = -Math.floor(vmax / step) * step; v <= vmax; v += step) {
      const y = SH / 2 - v / vmax * SH / 2; sctx.fillRect(SW - 10, y, 10, 1); sctx.fillText(fmt(v / 100, step >= 100 ? 0 : 1), SW - 40, y + 4);
    }
    sctx.fillText(_T`${mode === 'pw' ? 'PW' : 'CW'} · ${fmt(dopFreq(set), 1)} MHz · échelle ±${fmt(vmax / 100, 2)} m/s${mode === 'pw' ? _T` (Nyquist max à ${fmt(E.gate.r, 1)} cm : ${fmt(nyquistMax(set, E.gate.r) / 100, 2)} m/s)` : ''} · m/s`, 8, 14);
    // ECG
    sctx.strokeStyle = '#3ad16b'; sctx.beginPath();
    for (let px = 0; px < SW; px++) {
      const tt = E.spT[px]; if (tt === undefined) continue;
      const val = r.ecg[Math.round(tt * r.ecg_fs)] || 0, y = SH + 30 - val * 14;
      if (px === 0 || E.spT[px - 1] === undefined || Math.abs(E.spT[px - 1] - tt) > 0.1) sctx.moveTo(px, y); else sctx.lineTo(px, y);
    }
    sctx.stroke();
    for (const m of E.meas) if (m.where === 's') {
      const y = SH / 2 - m.v / vmax * SH / 2; sctx.strokeStyle = '#ffe26a'; sctx.beginPath(); sctx.moveTo(m.x - 12, y); sctx.lineTo(m.x + 12, y); sctx.stroke();
      sctx.fillStyle = '#ffe26a'; sctx.fillText(`${m.lab ? labOf(m.lab) + ' ' : ''}${fmt(m.v / 100, 2)} m/s · ${fmt(4 * (m.v / 100) ** 2, 0)} mmHg`, m.x + 14, y - 4);
    }
  }
  function dopInfo() {
    if (!/pw|cw/.test(E.dop)) { $('#e-dopinfo').textContent = ''; return; }
    const G = geomNow(), Dd = dopplerFrame(r, E.t), f = probeFrame(sc, pose());
    if (set.flip) f.L = mul(f.L, -1);
    const c = Math.cos(E.gate.theta), s2 = Math.sin(E.gate.theta);
    const u = [f.b[0] * c + f.L[0] * s2, f.b[1] * c + f.L[1] * s2, f.b[2] * c + f.L[2] * s2];
    const q = dopplerAt(sc, G, Dd, r.echo.geometry, add(f.P, mul(u, E.gate.r)), u, E.t);
    $('#e-dopinfo').textContent = q && q.speed > 5
      ? _T`À la porte, maintenant : vitesse du sang ${fmt(q.speed / 100, 2)} m/s, angle faisceau/flux ${fmt(Math.acos(Math.min(1, Math.abs(q.v) / q.speed)) / D2R, 0)}° → vitesse mesurée ${fmt(q.v / 100, 2)} m/s (cos θ).`
      : _t("Porte hors d'un flux notable à cet instant.");
  }

  // ---------------------------------------------- schéma d'orientation (deux projections)
  function drawInset(f) {
    const c = $('#e-inset'), g = c.getContext('2d'), w = c.width, h = c.height, G = geomNow();
    g.clearRect(0, 0, w, h); g.fillStyle = '#f7f9fa'; g.fillRect(0, 0, w, h);
    const k = (h - 30) / (2 * sc.Y);
    const panels = [
      { ox: w * 0.25, lab: _t('coupe transverse (vue caudale)'), px: (p) => -p[0], py: (p) => -p[1], ax: sc.X },
      { ox: w * 0.73, lab: _t('vue latérale droite'), px: (p) => p[2], py: (p) => -p[1], ax: Math.max(sc.Y, 1) },
    ];
    for (const pn of panels) {
      const P = (p) => [pn.ox + pn.px(p) * k, h / 2 + 4 + pn.py(p) * k];
      g.strokeStyle = '#9aa7b0'; g.beginPath();
      if (pn === panels[0]) g.ellipse(pn.ox, h / 2 + 4, sc.X * k, sc.Y * k, 0, 0, 7);
      else g.rect(pn.ox - 0.42 * w * 0.5, h / 2 + 4 - sc.Y * k, 0.42 * w, 2 * sc.Y * k);
      g.stroke();
      if (pn === panels[1]) {
        g.strokeStyle = '#c9b8a6';
        for (const z of sc.ribs) { const a = P([0, sc.Y, z]); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(a[0], h / 2 + 4 + sc.Y * k * 0.8); g.stroke(); }
      }
      // cœur : VG (axe et contour approximatif), OG
      const base = P(sc.origin), apex = P(fromHeart(sc, [0, 0, G.epiL])), la = P(fromHeart(sc, G.LAc));
      g.strokeStyle = '#c0392b'; g.lineWidth = G.epiD * k; g.lineCap = 'round'; g.globalAlpha = 0.35;
      g.beginPath(); g.moveTo(base[0], base[1]); g.lineTo(apex[0], apex[1]); g.stroke();
      g.globalAlpha = 0.35; g.fillStyle = '#2e6fd1'; g.beginPath(); g.arc(la[0], la[1], G.la[0] / 2 * k, 0, 7); g.fill();
      g.globalAlpha = 1; g.lineWidth = 1;
      // secteur de la sonde
      const half = set.sector / 2 * D2R;
      g.fillStyle = 'rgba(255,176,0,.35)'; g.strokeStyle = '#e08a00'; g.beginPath();
      const p0 = P(f.P); g.moveTo(p0[0], p0[1]);
      for (let a = -half; a <= half + 1e-6; a += half / 8) {
        const u = add(mul(f.b, Math.cos(a)), mul(f.L, Math.sin(a)));
        const q = P(add(f.P, mul(u, set.depth))); g.lineTo(q[0], q[1]);
      }
      g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#111'; g.beginPath(); g.arc(p0[0], p0[1], 3, 0, 7); g.fill();
      g.fillStyle = '#5b6b77'; g.font = '11px system-ui'; g.fillText(pn.lab, pn.ox - 70, 12);
    }
  }

  function updateScore(f) {
    let best = null;
    for (const vw of VIEWS) {
      const s = viewScore(sc, f, vw);
      if (!best || s.q > best.s.q) best = { vw, s };
    }
    const n = norm(cross(f.b, f.L)), lvTilt = Math.asin(Math.min(1, Math.abs(dot(sc.e3, n)))) / D2R;
    let html = best.s.q > 0.05
      ? _T`Coupe la plus proche : <b>${best.vw.name}</b>, qualité ${fmt(100 * best.s.q, 0)} % (plan à ${fmt(best.s.ang, 0)}°, cible à ${fmt(best.s.off, 1)} cm du plan)`
      : _t('Aucune coupe de référence reconnue.');
    if (best.vw.lax && best.s.q > 0.05) html += '<br>' + _T`Axe du VG hors du plan : ${fmt(lvTilt, 0)}° (raccourcissement apparent ≈ ${fmt(100 * (1 - Math.cos(lvTilt * D2R)), 0)} %)`;
    $('#e-score').innerHTML = html;
  }

  function renderMeas() {
    const dt = r.echo.doppler.truth;
    const dTruth = { dE: dt.e, dA: dt.a, dAo: dt.ao_peak, dPu: dt.pu_peak, dMR: dt.mr_peak, dTR: dt.tr_peak };
    const rows = E.meas.filter((m) => m.lab).map((m) => m.where === 's'
      ? `<tr><td>${labOf(m.lab)}</td><td>${fmt(Math.abs(m.v) / 100, 2)} m/s (${fmt(4 * (m.v / 100) ** 2, 0)} mmHg)</td>${E.showTruth ? `<td>${dTruth[m.lab] ? fmt(dTruth[m.lab] / 100, 2) + ' m/s' : '—'}</td>` : ''}</tr>`
      : `<tr><td>${labOf(m.lab)}</td><td>${fmt(m.cm, 2)} cm</td>${E.showTruth ? `<td>${truthOf(m.lab)}</td>` : ''}</tr>`);
    const get = (k) => { const x = E.meas.filter((m) => m.lab === k); return x.length ? x.reduce((a, m) => a + (m.where === 's' ? Math.abs(m.v) : m.cm), 0) / x.length : null; };
    const dv = [];
    const lvd = get('lvidd'), lvs = get('lvids'), la = get('la'), ao = get('ao');
    if (lvd && lvs) dv.push(_T`FR = ${fmt(100 * (1 - lvs / lvd), 0)} %${E.showTruth ? _T` (modèle ${fmt(100 * tr.fs, 0)} %)` : ''}`);
    if (lvd) dv.push(`LVIDdN = ${fmt(lvd / Math.pow(r.echo.bw, 0.294), 2)}${E.showTruth ? _T` (modèle ${fmt(tr.lvidd_n, 2)})` : ''}`);
    if (la && ao) dv.push(_T`OG/Ao = ${fmt(la / ao, 2)}${E.showTruth ? _T` (modèle ${fmt(tr.la_ao, 2)})` : ''}`);
    const mpa = get('mpa');
    if (mpa && ao) dv.push(_T`AP/Ao = ${fmt(mpa / ao, 2)}${E.showTruth && tr.mpa_ao ? _T` (modèle ${fmt(tr.mpa_ao, 2)})` : ''}`);
    const dE = get('dE'), dA = get('dA');
    if (dE && dA) dv.push(`E/A = ${fmt(dE / dA, 2)}${E.showTruth && dt.e_a ? _T` (modèle ${fmt(dt.e_a, 2)})` : ''}`);
    $('#e-mlist').innerHTML = (rows.length ? `<table class="ec-tab"><tr><th>${_t('Mesure')}</th><th>${_t('Vous')}</th>${E.showTruth ? `<th>${_t('Modèle')}</th>` : ''}</tr>${rows.join('')}</table>` : '')
      + (dv.length ? `<div class="note">${dv.join(' · ')}</div>` : '')
      + (E.showTruth ? `<div class="note">${_T`Modèle (coupe parfaite, moyenne de ${tr.n_beats} battements) : LVIDd ${fmt(tr.lvidd, 2)} cm, LVIDs ${fmt(tr.lvids, 2)} cm, paroi ${fmt(tr.wall_d, 2)}/${fmt(tr.wall_s, 2)} cm, Ao ${fmt(tr.ao, 2)} cm, OG ${fmt(tr.la_d, 2)} cm (fermeture aortique), volume de l'OG ${fmt(tr.la_min, 1)}–${fmt(tr.la_max, 1)} mL (${fmt(tr.la_max / r.echo.bw, 2)} mL/kg), FE ${fmt(100 * tr.ef, 0)} %.`} ${_T`Doppler : E ${fmt(dt.e / 100, 2)} m/s, A ${fmt(dt.a / 100, 2)} m/s`}${dt.e_a ? `, E/A ${fmt(dt.e_a, 2)}` : _t(" (pas d'onde A)")}${_T`, Vmax aortique ${fmt(dt.ao_peak / 100, 2)} m/s (ITV ${fmt(dt.ao_vti, 1)} cm), pulmonaire ${fmt(dt.pu_peak / 100, 2)} m/s`}${dt.pu_at ? _T` (TA ${fmt(dt.pu_at, 0)} ms, TA/TE ${fmt(dt.pu_at_et, 2)})` : ''}${tr.mpa_ao ? _T`, tronc pulmonaire ${fmt(tr.mpa, 2)} cm (AP/Ao ${fmt(tr.mpa_ao, 2)})` : ''}${dt.mr_peak ? _T`, IM ${fmt(dt.mr_peak / 100, 2)} m/s (EROA ${fmt(dt.eroa_mr, 2)} cm²)` : ''}${dt.tr_peak ? _T`, IT ${fmt(dt.tr_peak / 100, 2)} m/s → PAPs estimée ${fmt(dt.pasp_est, 0)} mmHg (modèle ${fmt(dt.pasp_true, 0)})` : ''}.</div>` : '');
  }
  const truthOf = (k) => { const v = { lvidd: tr.lvidd, lvids: tr.lvids, ivsd: tr.wall_d, lvwd: tr.wall_d, ivss: tr.wall_s, lvws: tr.wall_s, la: tr.la_d, ao: tr.ao, mpa: tr.mpa }[k];
    return v !== undefined ? fmt(v, 2) + ' cm' : '—'; };

  // ---------------------------------------------- boucle
  function tick(now) {
    if (!cv.isConnected) { window.removeEventListener('keydown', E.onKey); E.raf = null; return; }
    const dt = E.last ? Math.min(0.1, (now - E.last) / 1000) : 0;
    E.last = now;
    if (E.playing) { E.t = (E.t + dt * E.speed) % (dur - 0.05); dirty = true; }
    if (dirty) {
      const { f } = drawB();
      if (E.mmode) drawM(E.t);
      if (/pw|cw/.test(E.dop)) { drawS(E.t); dopInfo(); }
      drawInset(f); updateScore(f);
      $('#e-time').textContent = `t = ${fmt(E.t, 3)} s`;
      dirty = !!E.playing;
    }
    E.raf = requestAnimationFrame(tick);
  }

  // ---------------------------------------------- commandes
  const bindPose = (id, key, d = 1) => {
    $('#' + id).oninput = (ev) => { E.pose[key] = +ev.target.value; $('#' + id + '-v').textContent = fmt(+ev.target.value, d) + (key === 'z' ? ' cm' : '°'); dirty = true; };
  };
  bindPose('e-psi', 'psi'); bindPose('e-z', 'z', 2); bindPose('e-tz', 'tiltZ'); bindPose('e-tc', 'tiltC'); bindPose('e-rot', 'rot', 0);
  $('#e-side').onchange = (ev) => { E.pose.side = ev.target.value; dirty = true; };
  const bindSet = (id, key, unit, d = 1, after) => {
    $('#' + id).oninput = (ev) => { set[key] = +ev.target.value; $('#' + id + '-v').textContent = fmt(set[key], d) + unit; if (after) after(); dirty = true; E.mLast = undefined; };
  };
  bindSet('e-freq', 'freq', ' MHz'); bindSet('e-depth', 'depth', ' cm'); bindSet('e-focus', 'focus', ' cm');
  bindSet('e-gain', 'gain', ' dB', 0); bindSet('e-dr', 'dr', ' dB', 0);
  [0, 1, 2].forEach((i) => { $('#e-tgc' + i).oninput = (ev) => { set.tgc[i] = +ev.target.value; $('#e-tgc' + i + '-v').textContent = set.tgc[i] + ' dB'; dirty = true; }; });
  const syncPoseUI = () => {
    for (const [id, key, d] of [['e-psi', 'psi', 1], ['e-z', 'z', 2], ['e-tz', 'tiltZ', 1], ['e-tc', 'tiltC', 1], ['e-rot', 'rot', 0]]) {
      $('#' + id).value = E.pose[key]; $('#' + id + '-v').textContent = fmt(E.pose[key], d) + (key === 'z' ? ' cm' : '°');
    }
    $('#e-side').value = E.pose.side;
  };
  v.querySelectorAll('[data-view]').forEach((b) => {
    b.onclick = () => { E.pose = solveView(sc, geomNow(), VIEWS[+b.dataset.view], E.t); syncPoseUI(); dirty = true; E.mLast = undefined; };
  });
  $('#e-play').onclick = () => { E.playing = !E.playing; $('#e-play').textContent = E.playing ? '❚❚' : '▶'; dirty = true; };
  v.querySelectorAll('[data-espeed]').forEach((b) => { b.onclick = () => { E.speed = +b.dataset.espeed; v.querySelectorAll('[data-espeed]').forEach((x) => x.classList.toggle('on', x === b)); }; });
  const step = (k) => { E.playing = false; $('#e-play').textContent = '▶'; E.t = Math.max(0, Math.min(dur - 0.05, E.t + k / 60)); dirty = true; };
  $('#e-prev').onclick = () => step(-1); $('#e-next').onclick = () => step(1);
  $('#e-mm').onchange = (ev) => { E.mmode = ev.target.checked; mm.hidden = !E.mmode; E.mLast = undefined; dirty = true; };
  $('#e-dop').onchange = (ev) => { E.dop = ev.target.value; sp.hidden = !/pw|cw/.test(E.dop); E.sLast = undefined; E.spT = []; dirty = true; };
  bindSet('e-cs', 'cScale', ' cm/s', 0); bindSet('e-wf', 'wallFilter', '', 2); bindSet('e-pws', 'pwScale', ' cm/s', 0); bindSet('e-cws', 'cwScale', ' cm/s', 0);
  for (const [id, k, d, u] of [['e-bx', 'c', 0, '°'], ['e-bw', 'w', 0, '°'], ['e-br0', 'r0', 1, ' cm'], ['e-br1', 'r1', 1, ' cm']]) {
    $('#' + id).oninput = (ev) => { E.box[k] = +ev.target.value; $('#' + id + '-v').textContent = fmt(E.box[k], d) + u; dirty = true; };
  }
  $('#e-flip').onchange = (ev) => { set.flip = ev.target.checked; dirty = true; };
  $('#e-harm').onchange = (ev) => { set.harmonic = ev.target.checked; dirty = true; E.mLast = undefined; };
  $('#e-mclear').onclick = () => { E.meas = []; renderMeas(); dirty = true; };
  $('#e-truth').onclick = () => { E.showTruth = !E.showTruth; $('#e-truth').textContent = E.showTruth ? _t('Masquer modèle') : _t('Comparer au modèle'); renderMeas(); };

  // calipers et ligne TM
  const toCm = (ev) => {
    const b = cv.getBoundingClientRect(), px = (ev.clientX - b.left) * (cv.width / b.width), py = (ev.clientY - b.top) * (cv.height / b.height);
    return [(px - eng.cx) / eng.scale, (py - 4) / eng.scale];
  };
  cv.onpointerdown = (ev) => {
    const p = toCm(ev);
    if (/pw|cw/.test(E.dop) && (ev.shiftKey || E.playing)) {
      E.gate = { theta: Math.atan2(p[0], p[1]), r: Math.hypot(p[0], p[1]) }; E.sLast = undefined; E.spT = []; dirty = true; return;
    }
    if (E.mmode && ev.shiftKey || (E.mmode && E.playing)) { E.mTheta = Math.atan2(p[0], p[1]); E.mLast = undefined; dirty = true; return; }
    if (E.playing) return;
    E.drag = { where: 'b', a: p, b: p, cm: 0, lab: $('#e-mlab').value };
    cv.setPointerCapture(ev.pointerId);
  };
  cv.onpointermove = (ev) => { if (!E.drag || E.drag.where !== 'b') return; E.drag.b = toCm(ev); E.drag.cm = Math.hypot(E.drag.b[0] - E.drag.a[0], E.drag.b[1] - E.drag.a[1]); dirty = true; };
  cv.onpointerup = () => { if (E.drag && E.drag.where === 'b' && E.drag.cm > 0.05) E.meas.push(E.drag); E.drag = null; renderMeas(); dirty = true; };
  const mPx = (ev) => { const b = mm.getBoundingClientRect(); return [(ev.clientX - b.left) * (mm.width / b.width), (ev.clientY - b.top) * (mm.height / b.height)]; };
  mm.onpointerdown = (ev) => { if (E.playing) return; const p = mPx(ev); E.drag = { where: 'm', a: p, b: p, cm: 0, lab: $('#e-mlab').value }; mm.setPointerCapture(ev.pointerId); };
  mm.onpointermove = (ev) => { if (!E.drag || E.drag.where !== 'm') return; const p = mPx(ev); E.drag.b = [E.drag.a[0], p[1]]; E.drag.cm = Math.abs(p[1] - E.drag.a[1]) / (mm.height - 50) * set.depth; dirty = true; };
  mm.onpointerup = cv.onpointerup;
  sp.onpointerdown = (ev) => {
    if (E.playing) return;
    const b = sp.getBoundingClientRect(), x = (ev.clientX - b.left) * (sp.width / b.width), y = (ev.clientY - b.top) * (sp.height / b.height);
    const v = (SH / 2 - y) / (SH / 2) * E.spScale;
    E.meas.push({ where: 's', x, v, lab: $('#e-mlab').value }); renderMeas(); dirty = true;
  };

  // gyroscope du téléphone : rotation relative à la pose de calibration
  const Rm = (a, b, g) => { // W3C DeviceOrientation (Z-X'-Y'')
    const ca = Math.cos(a * D2R), sa = Math.sin(a * D2R), cb = Math.cos(b * D2R), sb = Math.sin(b * D2R), cg = Math.cos(g * D2R), sg = Math.sin(g * D2R);
    return [[ca * cg - sa * sb * sg, -cb * sa, ca * sg + cg * sa * sb], [cg * sa + ca * sb * sg, ca * cb, sa * sg - ca * cg * sb], [-cb * sg, sb, cb * cg]];
  };
  const mt = (A, x) => [A[0][0] * x[0] + A[1][0] * x[1] + A[2][0] * x[2], A[0][1] * x[0] + A[1][1] * x[1] + A[2][1] * x[2], A[0][2] * x[0] + A[1][2] * x[1] + A[2][2] * x[2]];
  const mv = (A, x) => [A[0][0] * x[0] + A[0][1] * x[1] + A[0][2] * x[2], A[1][0] * x[0] + A[1][1] * x[1] + A[1][2] * x[2], A[2][0] * x[0] + A[2][1] * x[1] + A[2][2] * x[2]];
  const onOri = (ev) => {
    if (ev.alpha === null) return;
    const R = Rm(ev.alpha, ev.beta, ev.gamma);
    if (!E.gyro.R0) { E.gyro.R0 = R; const f = probeFrame(sc, E.pose); E.gyro.b0 = f.b; E.gyro.L0 = f.L; E.gyro.P = f.P; return; }
    // axes du téléphone dans le repère de calibration : R0ᵀ·R·e
    const rel = (e) => mt(E.gyro.R0, mv(R, e));
    const M = (x) => add(add(mul(E.gyro.L0, x[0]), mul(E.gyro.b0, x[1])), mul(cross(E.gyro.L0, E.gyro.b0), x[2]));
    const b = norm(M(rel([0, 1, 0]))), L = norm(M(rel([1, 0, 0])));
    const pz = poseFrom(sc, sub(E.gyro.P, mul(probeFrame(sc, E.pose).n, 0.02)), b, L);
    E.pose.tiltZ = Math.max(-60, Math.min(60, pz.tiltZ)); E.pose.tiltC = Math.max(-60, Math.min(60, pz.tiltC)); E.pose.rot = pz.rot;
    syncPoseUI(); dirty = true;
  };
  E.gyro = E.gyro || {};
  $('#e-gyro').onclick = async () => {
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const p = await DeviceOrientationEvent.requestPermission(); if (p !== 'granted') throw new Error(_t('permission refusée'));
      }
      if (E.gyro.on) { window.removeEventListener('deviceorientation', onOri); E.gyro = {}; $('#e-gyro-st').textContent = _t('Gyroscope arrêté.'); $('#e-cal').hidden = true; return; }
      E.gyro = { on: true }; window.addEventListener('deviceorientation', onOri);
      $('#e-cal').hidden = false;
      $('#e-gyro-st').textContent = _t('Gyroscope actif : la pose actuelle sert de référence. Inclinez le téléphone pour orienter le faisceau.');
    } catch (e) { $('#e-gyro-st').textContent = _T`Gyroscope indisponible : ${e.message} (page servie en HTTPS requise sur téléphone).`; }
  };
  $('#e-cal').onclick = () => { E.gyro.R0 = null; };

  E.onKey = (ev) => {
    if (ev.target && /INPUT|SELECT|TEXTAREA/.test(ev.target.tagName)) return;
    if (ev.code === 'Space') { ev.preventDefault(); $('#e-play').click(); }
    if (ev.code === 'ArrowLeft') { ev.preventDefault(); step(-1); }
    if (ev.code === 'ArrowRight') { ev.preventDefault(); step(1); }
  };
  window.addEventListener('keydown', E.onKey);
  if (E.mTheta === undefined) E.mTheta = 0;
  renderMeas();
  E.last = null;
  E.raf = requestAnimationFrame(tick);
}

const MEAS = [['dE', _t('E mitrale (Doppler)')], ['dA', _t('A mitrale (Doppler)')], ['dAo', _t('Vmax aortique (Doppler)')], ['dPu', _t('Vmax pulmonaire (Doppler)')], ['dMR', _t('Vmax IM (Doppler)')], ['dTR', _t('Vmax IT (Doppler)')],
  ['lvidd', _t('LVIDd (VG télédiastole)')], ['lvids', _t('LVIDs (VG télésystole)')], ['ivsd', _t('SIVd')], ['lvwd', _t('PPVGd')],
  ['ivss', _t('SIVs')], ['lvws', _t('PPVGs')], ['la', _t('OG (petit axe, fermeture Ao)')], ['ao', _t('Ao (petit axe)')], ['mpa', _t('AP (tronc pulmonaire)')], ['', _t('Autre (sans étiquette)')]];
const labOf = (k) => (MEAS.find((m) => m[0] === k) || ['', ''])[1].split(' (')[0];

// Accès aux fonctions internes pour les tests et le diagnostic (aucun effet sur l'interface).
// Statistiques des niveaux de gris par tissu (0–255) sur une image calculée hors affichage.
function grayStats(r, set, viewIdx, t) {
  const sc = buildScene(r), G = frameGeometry(r, sc, t);
  const pose = solveView(sc, G, views(sc, G)[viewIdx], t), f = probeFrame(sc, pose);
  const NL = set.lines, NS = Math.round(set.depth / 0.025), half = set.sector / 2 * D2R, dth = 2 * half / (NL - 1);
  const thetas = Array.from({ length: NL }, (_, i) => -half + i * dth);
  const re = new Float32Array(NL * NS), im = new Float32Array(NL * NS), a = new Float32Array(NL * NS), b = new Float32Array(NL * NS), env = new Float32Array(NL * NS), ids = new Uint8Array(NL * NS);
  const lam = acquire(sc, G, f, set, t, thetas, re, im, NS, 1, ids);
  psf(set, NL, NS, re, im, a, b, lam, dth);
  toGray(set, re, im, env, NL, NS);
  const out = {};
  for (const [name, id] of Object.entries(T)) {
    const v = []; for (let i = 0; i < env.length; i++) if (ids[i] === id && (i % NS) * set.depth / NS > 0.3) v.push(255 * env[i]);
    if (v.length < 50) continue;
    v.sort((x, y) => x - y);
    const q = (p) => Math.round(v[Math.floor(p * (v.length - 1))]);
    out[name] = { n: v.length, p10: q(0.1), med: q(0.5), p90: q(0.9) };
  }
  return out;
}
// Position (angle dans le secteur, profondeur) d'un point du repère cardiaque dans l'image.
function projectHeart(r, pose, set, t, hk) {
  const sc = buildScene(r), G = frameGeometry(r, sc, t), f = probeFrame(sc, pose);
  if (set.flip) f.L = mul(f.L, -1);
  const h = typeof hk === 'function' ? hk(G) : hk;
  const q = sub(fromHeart(sc, h), f.P);
  return { theta: Math.atan2(dot(q, f.L), dot(q, f.b)), r: Math.hypot(...q) };
}
// Diagnostic : régions et vitesses le long d'une ligne.
function probeLine(r, pose, set, t, theta) {
  const sc = buildScene(r), G = frameGeometry(r, sc, t), f = probeFrame(sc, pose), Dd = dopplerFrame(r, t);
  if (set.flip) f.L = mul(f.L, -1);
  const u = norm(add(mul(f.b, Math.cos(theta)), mul(f.L, Math.sin(theta))));
  const out = [];
  for (let rr = 0.2; rr < set.depth; rr += 0.25) {
    const q = dopplerAt(sc, G, Dd, r.echo.geometry, add(f.P, mul(u, rr)), u, t);
    out.push(q ? `${rr.toFixed(2)}:${Object.keys(RG).find((k) => RG[k] === REGION)}:${q.v.toFixed(0)}` : `${rr.toFixed(2)}:-`);
  }
  return { Dd, line: out.join(' ') };
}
// heartTissueAt : tissu cardiaque (valves, ventricules, base) en un point du repère cardiaque.
const heartTissueAt = (G, h1, h2, h3, t) => heartTissue(G, h1, h2, h3, t, 0);
export const _internals = { dopplerAt, paQuery, PAQ, acquire, psf, toGray, fromHeart, kaAt, region: () => REGION, meshVentricles, meshBase, polarAt, radii, znOf, RAD, heartTissueAt, buildScene, frameGeometry, classify, probeFrame, solveView, views, toHeart, T, grayStats, projectHeart, probeLine, flowAt, dopplerFrame, FLOW, RG };
