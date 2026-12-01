#!/usr/bin/env python3
"""Prétraitement du cœur canin segmenté sur scanner pour l'échocardiographie virtuelle (web/echo.js).

Source : « Normal Canine Heart Anatomy », Pixelbeaker, Sketchfab, licence CC BY 4.0
(https://sketchfab.com/3d-models/normal-canine-heart-anatomy-5b4dec17040248948059e998b46f0b86),
segmenté sur le scanner d'un chien de grande race. Surface externe pleine (épicarde, oreillettes,
gros vaisseaux, coronaires) : les cavités ne sont pas segmentées ; echo.js les creuse dans
l'enveloppe à partir des dimensions du modèle.

Coordonnées du maillage : millimètres du scanner, x vers la gauche, y dorsal, z crânial (repère
vérifié sur l'anatomie : apex ventral, caudal et à gauche ; aorte descendante dorsale) — le même
repère que la scène de echo.js.

Produit web/heart_mesh.json :
- repère cardiaque (origine au centre de la base du VG, e3 base → apex, e1 vers le VD) ;
- profil polaire de l'enveloppe des ventricules autour de l'axe du VG, R(zn, φ) en mm ;
- champ de distance signée (négatif dedans) de l'enveloppe complète dans le repère cardiaque.

Usage : python3 tools/heart_mesh.py [maillage.obj(.gz)]   (depuis vetsim-kit/)
Dépendances : numpy, scipy, scikit-image, trimesh.
"""
import base64
import gzip
import json
import sys

import numpy as np
import trimesh
from scipy import ndimage as ndi
from skimage.draw import polygon
from skimage.feature import peak_local_max
from skimage.segmentation import watershed

SRC = sys.argv[1] if len(sys.argv) > 1 else 'assets/heart/canine_heart_ct.obj.gz'
OUT = 'web/heart_mesh.json'
H = 1.0           # mm : voxel de travail
# Plan atrio-ventriculaire : distance apex → sillon coronaire le long de l'axe, lue sur les coupes
# grand axe du maillage (fin du massif ventriculaire, début des oreillettes et des gros vaisseaux).
S_BASE = 68.0     # mm
RV_ANGLE_RANGE = (20, 40)  # mm depuis l'apex : niveaux où le débord du VD est lisible
SDF_H = 1.5       # mm : pas du champ de distance exporté
SDF_Q = 0.25      # mm : quantification (int8)
NZ, NPHI = 41, 72
CORE_R = 5        # voxels : rayon de l'ouverture (troncs de moins de ~1 cm de diamètre)
STUB_MM = 15.0    # mm : longueur de vaisseau conservée au-delà du massif
CLOSE_MM = 6.0    # mm : rayon de la fermeture qui lisse les oreillettes
BODY_MM = 7.5     # mm : rayon de l'ouverture qui isole le corps des oreillettes
HUG_MM = 12.0     # mm : distance à l'enveloppe ventriculaire en deçà de laquelle une structure adhère au cœur


def load(path):
    op = gzip.open if path.endswith('.gz') else open
    V, F = [], []
    with op(path, 'rt') as f:
        for line in f:
            if line.startswith('v '):
                V.append([float(x) for x in line.split()[1:4]])
            elif line.startswith('f '):
                F.append([int(t.split('/')[0]) - 1 for t in line.split()[1:]])
    return np.array(V), np.array(F)


def voxelize(V, F):
    m = trimesh.Trimesh(V, F, process=False)
    lo = np.floor(V.min(0)) - 6
    n = ((np.ceil(V.max(0)) + 6 - lo) / H).astype(int) + 1
    vol = np.zeros(n, bool)
    zs = lo[2] + np.arange(n[2]) * H
    for k, s in enumerate(m.section_multiplane([0, 0, 0], [0, 0, 1], list(zs))):
        if s is None:
            continue
        M = np.zeros(n[:2], bool)
        for loop in s.to_3D().discrete:  # règle pair-impair
            rr, cc = polygon((loop[:, 0] - lo[0]) / H, (loop[:, 1] - lo[1]) / H, shape=M.shape)
            T = np.zeros_like(M)
            T[rr, cc] = True
            M ^= T
        vol[:, :, k] = M
    return vol, lo


def main():
    V, F = load(SRC)
    vol, lo = voxelize(V, F)
    print(f'volume : {vol.sum() * H ** 3 / 1000:.1f} mL')
    # Vaisseaux pulmonaires coupés au bord du segment (troncs partis dans les poumons) : ils seraient
    # noyés dans le poumon, invisibles à l'écho. On garde ce qui est à moins de STUB_MM du massif
    # principal (ouverture morphologique : ventricules, oreillettes, gros troncs).
    ball = np.linalg.norm(np.mgrid[-CORE_R:CORE_R + 1, -CORE_R:CORE_R + 1, -CORE_R:CORE_R + 1], axis=0) <= CORE_R
    core = ndi.binary_opening(vol, structure=ball)
    lab, n = ndi.label(core)
    core = lab == 1 + np.argmax(ndi.sum(core, lab, range(1, n + 1)))
    vol &= ndi.distance_transform_edt(~core) * H <= STUB_MM
    lab, n = ndi.label(vol)
    vol = lab == 1 + np.argmax(ndi.sum(vol, lab, range(1, n + 1)))
    print(f'après retrait des troncs pulmonaires : {vol.sum() * H ** 3 / 1000:.1f} mL')
    edt_in = ndi.distance_transform_edt(vol) * H
    sdf = ndi.distance_transform_edt(~vol) * H - edt_in  # négatif dedans
    idx = np.argwhere(vol)
    P = lo + idx * H
    E = edt_in[vol]
    volf = vol.astype(np.float32)

    # Axe du massif ventriculaire : ligne des points les plus profonds de coupes successives.
    thick = edt_in > 6
    lab, n = ndi.label(thick)
    big = lab == 1 + np.argmax(ndi.sum(thick, lab, range(1, n + 1)))
    Q = lo + np.argwhere(big) * H
    ap = Q[Q[:, 2].argmin()]  # point épais le plus caudal : départ de la recherche
    ax = Q.mean(0) - ap
    ax /= np.linalg.norm(ax)
    for _ in range(4):
        s = (P - ap) @ ax
        pts = []
        for s0 in range(15, 56, 5):
            m = np.abs(s - s0) < 1.0
            pts.append(P[m][E[m].argmax()])
        pts = np.array(pts)
        c = pts.mean(0)
        ax2 = np.linalg.svd(pts - c)[2][0]
        ax = ax2 * np.sign(ax2 @ ax)
        s = (P - c) @ ax
        near = np.linalg.norm((P - c) - np.outer(s, ax), axis=1) < 8
        ap = c + ax * s[near].min()
    # Coupes petit axe (repère provisoire u1 ≈ droite du patient, u2 = ax × u1).
    u1 = np.cross(ax, [0, 1, 0.0])
    u1 /= np.linalg.norm(u1)
    u2 = np.cross(ax, u1)
    g = np.linspace(-70, 70, 281)
    S2, T2 = np.meshgrid(g, g, indexing='ij')

    def section(s0):
        X = (ap + ax * s0)[None, None, :] + S2[..., None] * u1 + T2[..., None] * u2
        I = (X - lo) / H
        im = ndi.map_coordinates(volf, [I[..., 0], I[..., 1], I[..., 2]], order=1) > 0.5
        lab, n = ndi.label(im)
        m = lab == 1 + np.argmax(ndi.sum(im, lab, range(1, n + 1)))
        return ndi.binary_fill_holes(m)

    # Direction du VD : décalage du centre de la section par rapport à son point le plus profond
    # (le VG, épais, porte le point le plus profond ; le croissant du VD déplace le centre).
    off, deep = [], []
    for s0 in range(RV_ANGLE_RANGE[0], RV_ANGLE_RANGE[1] + 1, 5):
        m = section(s0)
        e = ndi.distance_transform_edt(m)
        i = np.unravel_index(e.argmax(), e.shape)
        k = np.argwhere(m)
        off.append([g[k[:, 0]].mean() - g[i[0]], g[k[:, 1]].mean() - g[i[1]]])
        deep.append([g[i[0]], g[i[1]]])
    off = np.mean(off, 0)
    deep = np.mean(deep, 0)
    e1 = off[0] * u1 + off[1] * u2
    e1 /= np.linalg.norm(e1)
    e3 = -ax  # base → apex
    e2 = np.cross(e3, e1)
    apex_lv = ap + deep[0] * u1 + deep[1] * u2  # apex sur l'axe du VG
    origin = apex_lv + ax * S_BASE
    print('apex', apex_lv.round(1), 'origine (base)', origin.round(1))
    print('e1', e1.round(3), 'e2', e2.round(3), 'e3', e3.round(3))

    def to_mesh(h):  # repère cardiaque (mm) → maillage (mm)
        return origin + h[..., 0:1] * e1 + h[..., 1:2] * e2 + h[..., 2:3] * e3

    def sdf_at(X):
        I = (X - lo) / H
        return ndi.map_coordinates(sdf, [I[..., 0], I[..., 1], I[..., 2]], order=1, mode='nearest')

    # Profil polaire : premier point de sortie de l'enveloppe le long de rayons issus de l'axe du VG.
    zn = np.linspace(0, 1, NZ)
    ph = np.arange(NPHI) * 2 * np.pi / NPHI
    r = np.arange(0, 90, 0.25)
    ZZ, PP, RR = np.meshgrid(zn * S_BASE, ph, r, indexing='ij')
    hc = np.stack([RR * np.cos(PP), RR * np.sin(PP), ZZ], -1)
    inside = sdf_at(to_mesh(hc)) < 0
    out = ~inside
    out[..., -1] = True
    first = np.argmax(out, axis=-1)
    R = r[first].astype(float)
    R[first == 0] = 0.0
    # sillons étroits (coronaires, sillon interventriculaire) : le rayon sort trop tôt sur une ou deux
    # cases ; filtre médian (3 niveaux × 5 angles, périodique en angle)
    Rw = np.concatenate([R[:, -2:], R, R[:, :2]], 1)
    R = ndi.median_filter(Rw, size=(3, 5), mode='nearest')[:, 2:-2]
    # sillon atrio-ventriculaire : dans le dixième basal, l'enveloppe se creuse et le croissant du VD
    # disparaît par endroits ; le massif ventriculaire y prolonge son contour à 10 % de la longueur
    # (les anneaux valvulaires s'appuient sur un toit complet)
    i0 = int(round(0.1 * (NZ - 1)))
    R[:i0] = R[i0]
    print('rayon équatorial moyen (zn 0,3–0,6) :', R[int(0.3 * NZ):int(0.6 * NZ)].mean().round(1), 'mm')

    # Vaisseaux qui longent les ventricules sans y adhérer (aorte descendante, veine cave caudale,
    # parallèles au grand axe dans le scanner) : retirés, car le cœur est réorienté dans la scène.
    # On garde, sous le plan de la base, ce qui est à moins de HUG_MM de l'enveloppe ventriculaire.
    hv = (P - origin) @ np.stack([e1, e2, e3], 1)
    below = hv[:, 2] > 5
    znv = np.clip(hv[:, 2] / S_BASE, 0, 1) * (NZ - 1)
    phv = np.mod(np.arctan2(hv[:, 1], hv[:, 0]), 2 * np.pi) / (2 * np.pi) * NPHI
    Rv = ndi.map_coordinates(np.concatenate([R, R[:, :1]], 1), [znv, phv], order=1)
    drop = below & ((np.hypot(hv[:, 0], hv[:, 1]) > Rv + HUG_MM) | (hv[:, 2] > S_BASE + 5))
    vol[tuple(idx[drop].T)] = False
    lab, n = ndi.label(vol)
    vol = lab == 1 + np.argmax(ndi.sum(vol, lab, range(1, n + 1)))
    print(f'après retrait des vaisseaux non adhérents : {vol.sum() * H ** 3 / 1000:.1f} mL')
    sdf = ndi.distance_transform_edt(~vol) * H - ndi.distance_transform_edt(vol) * H

    # Champ de distance dans le repère cardiaque.
    hm = (V - origin) @ np.stack([e1, e2, e3], 1)
    blo = np.floor(hm.min(0)) - 8
    bhi = np.ceil(hm.max(0)) + 8
    n = ((bhi - blo) / SDF_H).astype(int) + 1
    gx, gy, gz = (blo[i] + np.arange(n[i]) * SDF_H for i in range(3))
    HX = np.stack(np.meshgrid(gx, gy, gz, indexing='ij'), -1)
    D = sdf_at(to_mesh(HX))
    q = np.clip(np.round(D / SDF_Q), -127, 127).astype(np.int8)

    # Lobes de la base (hors massif ventriculaire) : ligne de partage des eaux sur la profondeur,
    # graines aux maxima de profondeur — OG (gauche, dorsale, loin de la base), OD (côté du VD),
    # troncs artériels (ventraux, près de la base), vaisseaux éloignés. Le septum interatrial suit
    # ainsi le rétrécissement entre les lobes.
    zn = np.clip(HX[..., 2] / S_BASE, 0, 1) * (NZ - 1)
    phg = np.mod(np.arctan2(HX[..., 1], HX[..., 0]), 2 * np.pi) / (2 * np.pi) * NPHI
    Rg = ndi.map_coordinates(np.concatenate([R, R[:, :1]], 1), [zn, phg], order=1)
    vent = (HX[..., 2] >= 0) & (HX[..., 2] <= S_BASE) & (np.hypot(HX[..., 0], HX[..., 1]) < Rg + 1)
    base = (D < 0) & ~vent
    Eb = ndi.distance_transform_edt(base) * SDF_H
    dist = np.linalg.norm(HX, axis=-1)
    pk = [tuple(i) for i in peak_local_max(np.where(base, Eb, 0), min_distance=5, threshold_abs=5, labels=base.astype(int))]
    pk.sort(key=lambda i: -Eb[i])

    def pick(cond, name):
        for i in pk:
            if cond(*HX[i]):
                print(f'graine {name} : {HX[i].round(1)} mm, profondeur {Eb[i]:.1f} mm')
                return i
        raise SystemExit(f'graine {name} introuvable')
    mk = np.zeros(n, np.int32)
    mk[base & (dist > 50)] = 3
    mk[pick(lambda x, y, z: x < 0 and z < -15, 'OG')] = 1
    mk[pick(lambda x, y, z: x > 15 and z < 0, 'OD')] = 2
    iart = pick(lambda x, y, z: y < -5 and -20 < z < 0 and abs(x) < 15, 'troncs artériels')
    mk[iart] = 4
    lab = watershed(-Eb, mk, mask=base)
    for k, nm in ((1, 'OG'), (2, 'OD'), (3, 'vaisseaux éloignés'), (4, 'troncs artériels')):
        print(f'{nm} : {(lab == k).sum() * SDF_H ** 3 / 1000:.1f} mL')
    # axe des troncs artériels près de la base (racine aortique paramétrique placée dessus)
    # (centres du lobe à deux hauteurs : la largeur du bloc aorte + tronc pulmonaire fausserait une ACP)
    ac = HX[(lab == 4) & (HX[..., 2] > -8) & (HX[..., 2] < -2)].mean(0)
    af = HX[(lab == 4) & (HX[..., 2] > -25) & (HX[..., 2] < -15)].mean(0)
    adir = (af - ac) / np.linalg.norm(af - ac)
    # Oreillettes lissées : la surface externe est creusée de sillons (entre corps, auricule et veines)
    # que la lumière réelle n'a pas ; fermeture morphologique de chaque oreillette (rayon CLOSE_MM),
    # sans empiéter sur les ventricules ni sur les autres lobes. Le corps (ouverture de rayon BODY_MM,
    # sans auricule ni veines) donne la part du volume mesurée en échographie.
    def ball(r_mm):
        r = int(round(r_mm / SDF_H))
        return np.linalg.norm(np.mgrid[-r:r + 1, -r:r + 1, -r:r + 1], axis=0) <= r
    atria, vols = {}, {}
    for k, nm in ((1, 'la'), (2, 'ra')):
        pad = int(round(CLOSE_MM / SDF_H)) + 1
        mk0 = np.pad(lab == k, pad)
        closed = ndi.binary_closing(mk0, structure=ball(CLOSE_MM))[pad:-pad, pad:-pad, pad:-pad]
        closed &= ~vent & ~((lab > 0) & (lab != k))
        if k == 2:
            closed &= ~atria['la']
        atria[nm] = closed
        body = ndi.binary_opening(closed, structure=ball(BODY_MM))
        dl = (ndi.distance_transform_edt(closed)) * SDF_H
        vols[nm] = {'body_fraction': round(float(body.sum() / closed.sum()), 4),
                    'erosion_mm': [0.5 * i for i in range(13)],
                    'volume_mm3': [round(float((dl > 0.5 * i).sum() * SDF_H ** 3), 1) for i in range(13)]}
        print(f'{nm} lissée : {closed.sum() * SDF_H ** 3 / 1000:.1f} mL, part du corps {vols[nm]["body_fraction"]:.2f}')
    base = base | atria['la'] | atria['ra']
    # distances signées par lobe (OG, OD, autres = vaisseaux et troncs), recadrées sur la base
    bi = np.argwhere(base)
    c0 = np.maximum(bi.min(0) - 3, 0)
    c1 = np.minimum(bi.max(0) + 4, n)

    def lobe_sdf(mask):
        mm = mask[c0[0]:c1[0], c0[1]:c1[1], c0[2]:c1[2]]
        d = (ndi.distance_transform_edt(~mm) - ndi.distance_transform_edt(mm)) * SDF_H
        return base64.b64encode(np.clip(np.round(d / SDF_Q), -127, 127).astype(np.int8).tobytes()).decode()
    lobes = {'origin': (blo + c0 * SDF_H).tolist(), 'n': (c1 - c0).tolist(), 'h': SDF_H, 'q': SDF_Q,
             'la': lobe_sdf(atria['la']), 'ra': lobe_sdf(atria['ra']), 'other': lobe_sdf((lab == 3) | (lab == 4)),
             'volumes': vols,
             'artery': {'c': ac.round(2).tolist(), 'dir': adir.round(4).tolist()}}
    out = {
        'source': 'Normal Canine Heart Anatomy, Pixelbeaker (Sketchfab, CC BY 4.0), scanner d\'un chien de grande race ; prétraité par tools/heart_mesh.py',
        'units': 'mm',
        'frame_in_ct': {'origin': origin.round(3).tolist(), 'e1': e1.round(5).tolist(), 'e2': e2.round(5).tolist(), 'e3': e3.round(5).tolist()},
        'lv_length': S_BASE,
        'polar': {'nz': NZ, 'nphi': NPHI, 'r': R.round(2).ravel().tolist()},
        'lobes': lobes,
        'sdf': {'origin': blo.tolist(), 'h': SDF_H, 'n': n.tolist(), 'q': SDF_Q,
                'order': 'x plus lent, z plus rapide (C)', 'b64': base64.b64encode(q.tobytes()).decode()},
    }
    json.dump(out, open(OUT, 'w'))
    print(OUT, 'grille', n.tolist())


if __name__ == '__main__':
    main()
