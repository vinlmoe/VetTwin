#!/usr/bin/env python3
"""Prétraitement d'un cœur à quatre cavités étiqueté pour l'échocardiographie virtuelle (web/echo.js).

Source : Rodero C. et al., « Virtual cohort of adult healthy four-chamber heart meshes from CT
images », Zenodo, doi 10.5281/zenodo.4590294, licence CC BY 4.0 (Rodero et al. 2021, PLoS Comput
Biol 17:e1008851). Cœur n° 18 : maillage tétraédrique issu d'un scanner en télédiastole d'un adulte
sans cardiopathie, étiqueté (myocarde des quatre cavités, parois de l'aorte et du tronc pulmonaire,
plans des quatre valves, abouchements veineux).

ANATOMIE HUMAINE : aucune segmentation canine ouverte à cavités étiquetées n'a été trouvée. Seule
la forme est reprise ; toutes les dimensions affichées restent celles du modèle canin (echo.js).

Produit web/heart_mesh.json (mm, repère cardiaque : origine sur l'axe du VG dans le plan de l'anneau
mitral, e3 de la base vers l'apex, e1 vers le VD) :
- profils polaires des ventricules autour de l'axe du VG : endocarde et épicarde du VG (septum
  compris), face externe de la cavité et de la paroi du VD ;
- lumières de la base (distance signée, négative dans le sang) : OG, OD, aorte (avec la chambre de
  chasse du VG au-dessus du plan de la base), chambre de chasse du VD ;
- anneaux mitral, tricuspide, aortique et pulmonaire (centre, rayon, axe) ; volumes des oreillettes.
Les anneaux atrio-ventriculaires sont ramenés dans le plan de la base (valves paramétriques).

Usage (depuis vetsim-kit/) :
    curl -L -o 18.tar.gz https://zenodo.org/api/records/4590294/files/18.tar.gz/content
    tar xzf 18.tar.gz && python3 tools/heart_mesh.py 18.vtk
Dépendances : numpy, scipy.
"""
import base64
import itertools
import json
import sys

import numpy as np
from scipy import ndimage as ndi

SRC = sys.argv[1] if len(sys.argv) > 1 else '18.vtk'
OUT = 'web/heart_mesh.json'
H = 0.75           # mm : voxel de travail
NZ, NPHI = 41, 72
SDF_H = 1.5        # mm : pas des champs de distance exportés
SDF_Q = 0.25       # mm : quantification (int8)
LUMEN_SMOOTH_MM = 1.5  # mm : écart-type du lissage des lumières de la base
BODY_MM = 7.5      # mm : rayon de l'ouverture qui isole le corps des oreillettes (sans auricule ni veines)
LV, RV, LA, RA, AO, PA, MV, TV, AV, PV = range(1, 11)  # étiquettes de la source


def load(path):
    f = open(path)

    def skip(tag):
        for line in f:
            if line.startswith(tag):
                return line
    n = int(skip('POINTS').split()[1])
    P = np.loadtxt(itertools.islice(f, n))
    nc = int(skip('CELL_TYPES').split()[1])
    skip('CELLS')
    C = np.loadtxt(itertools.islice(f, nc), dtype=np.int32)[:, 1:]
    skip('SCALARS ID')
    f.readline()
    L = np.loadtxt(itertools.islice(f, nc), dtype=np.int16)
    return P, C, L


def voxelize(P, C, L):
    lo = P.min(0) - 6
    n = np.ceil((P.max(0) + 6 - lo) / H).astype(int)
    lab = np.zeros(n, np.uint8)
    T = P[C]
    W = [np.full(4, .25)]
    for a in range(4):
        w = np.zeros(4); w[a] = 1; W.append(w)
        w = np.full(4, .125); w[a] = .625; W.append(w)
        for b in range(a + 1, 4):
            w = np.zeros(4); w[a] = w[b] = .5; W.append(w)
    order = np.argsort(-(L <= 6).astype(int), kind='stable')  # parois d'abord, plans valvulaires ensuite
    for w in W:
        i = np.floor((np.einsum('a,nad->nd', w, T) - lo) / H).astype(int)
        lab[i[order, 0], i[order, 1], i[order, 2]] = L[order]
    return lab, lo


def cavities(lab):
    """Sang : composantes fermées du complément (VG, VD, OG, OD) et lumière de l'aorte (tube ouvert)."""
    tis = lab > 0
    closed = ndi.binary_closing(np.pad(tis, 3))[3:-3, 3:-3, 3:-3]
    comp, nc = ndi.label(~closed)
    sizes = ndi.sum(~closed, comp, range(1, nc + 1))
    blood = np.zeros(lab.shape, np.uint8)
    for k in np.argsort(-sizes)[:12] + 1:
        if k == comp[0, 0, 0] or sizes[k - 1] * H ** 3 < 300:
            continue
        m = comp == k
        ring = ndi.binary_dilation(m, iterations=3) & tis
        blood[m] = np.bincount(lab[ring], minlength=25)[1:7].argmax() + 1
    # aorte : remplissage des anneaux de paroi, coupe par coupe, dans les trois directions
    w = ndi.binary_closing(np.pad((lab == AO) | (lab == AV), 2))[2:-2, 2:-2, 2:-2]
    cnt = np.zeros(w.shape, bool)
    for ax in range(3):
        for i in range(w.shape[ax]):
            sl = [slice(None)] * 3; sl[ax] = i; sl = tuple(sl)
            if w[sl].any():
                cnt[sl] |= ndi.binary_fill_holes(w[sl]) & ~w[sl]
    lum = ndi.binary_opening(cnt & ~tis & (blood == 0))
    c, n = ndi.label(lum)
    blood[c == 1 + np.argmax(ndi.sum(lum, c, range(1, n + 1)))] = AO
    for k, nm in ((LV, 'VG'), (RV, 'VD'), (LA, 'OG'), (RA, 'OD'), (AO, 'aorte')):
        print(f'sang {nm} : {(blood == k).sum() * H ** 3 / 1000:.1f} mL')
    return blood


def b64(a):
    return base64.b64encode(np.clip(np.round(a / SDF_Q), -127, 127).astype(np.int8).tobytes()).decode()


def main():
    P, C, L = load(SRC)
    lab, lo = voxelize(P, C, L)
    blood = cavities(lab)
    pts = lambda m: lo + (np.argwhere(m) + 0.5) * H

    # Repère cardiaque.
    lvb = pts(blood == LV)
    cl = lvb.mean(0)
    e3 = np.linalg.svd(lvb - cl, full_matrices=False)[2][0]
    mv = pts(lab == MV)
    if (mv.mean(0) - cl) @ e3 > 0:
        e3 = -e3  # e3 : de la base vers l'apex
    e1 = pts(blood == RV).mean(0) - cl
    e1 -= e3 * (e1 @ e3)
    e1 /= np.linalg.norm(e1)
    e2 = np.cross(e3, e1)
    origin = cl + e3 * ((mv.mean(0) - cl) @ e3)  # sur l'axe, dans le plan de l'anneau mitral
    E = np.stack([e1, e2, e3], 1)
    toh = lambda X: (X - origin) @ E
    L_lv = toh(pts(lab == LV))[:, 2].max()          # apex épicardique
    L_cav = toh(lvb)[:, 2].max()                    # apex de la cavité
    print(f'longueur du VG : {L_lv:.1f} mm (cavité {L_cav:.1f} mm)')

    def sample(vol, hc, order=0):
        I = ((origin + hc @ E.T) - lo) / H - 0.5
        return ndi.map_coordinates(vol, [I[..., 0], I[..., 1], I[..., 2]], order=order, mode='constant', cval=0)

    # Sang ramené au plan de la base : au-dessus (h3 < 0), le sang ventriculaire appartient à
    # l'oreillette ou à la chambre de chasse la plus proche ; au-dessous, le sang atrial au ventricule.
    idx = np.argwhere(blood > 0)
    hh = toh(lo + (idx + 0.5) * H)
    bl = blood[tuple(idx.T)]
    cen = {k: toh(pts(lab == k).mean(0)) for k in (MV, TV, AV, PV)}
    side = np.zeros(len(idx), np.uint8)  # 1 VG, 2 VD, 3 OG, 4 OD, 5 aorte + chambre de chasse VG, 6 chambre de chasse VD
    up = hh[:, 2] < 0
    near = lambda a, b: np.linalg.norm(hh - cen[a], axis=1) < np.linalg.norm(hh - cen[b], axis=1)
    side[(bl == LV) & ~up] = 1
    side[(bl == LA) & ~up] = 1
    side[(bl == RV) & ~up] = 2
    side[(bl == RA) & ~up] = 2
    side[(bl == LA) & up] = 3
    side[(bl == LV) & up & ~near(AV, MV)] = 3
    side[(bl == LV) & up & near(AV, MV)] = 5
    side[bl == AO] = 5
    side[(bl == RA) & up] = 4
    side[(bl == RV) & up & ~near(PV, TV)] = 4
    side[(bl == RV) & up & near(PV, TV)] = 6
    print('centres valves', {k: v.round(1).tolist() for k, v in cen.items()}, 'VD au-dessus du plan :', int(((bl == RV) & up).sum() * H ** 3), 'mm3, h3 min du VD', hh[bl == RV][:, 2].min().round(1))
    reg = np.zeros(lab.shape, np.uint8)
    reg[tuple(idx.T)] = side

    # Profils polaires des ventricules (rayons le long de demi-droites issues de l'axe du VG).
    zn = np.linspace(0, 1, NZ)
    ph = np.arange(NPHI) * 2 * np.pi / NPHI
    r = np.arange(0, 90, 0.25)
    ZZ, PP, RR = np.meshgrid(zn * L_lv, ph, r, indexing='ij')
    hc = np.stack([RR * np.cos(PP), RR * np.sin(PP), ZZ], -1)
    sreg, slab = sample(reg, hc), sample(lab, hc)
    last = lambda m: np.where(m.any(-1), r[m.shape[-1] - 1 - np.argmax(m[..., ::-1], -1)] + 0.25, 0.0)
    a = np.where(sreg[..., 0] == 1, r[np.argmax(sreg != 1, -1)], 0.0)   # endocarde du VG
    b = np.maximum(last(slab == LV), a)                                 # épicarde du VG (septum compris)
    c = np.maximum(last(sreg == 2), b)                                  # face externe de la cavité du VD
    d = np.maximum(last(slab == RV), c)                                 # épicarde du VD
    tabs = []
    for t in (a, b, c, d):
        tw = np.concatenate([t[:, -2:], t, t[:, :2]], 1)
        tabs.append(ndi.median_filter(tw, size=(3, 5), mode='nearest')[:, 2:-2])
    a, b, c, d = tabs
    # plan de la base : les deux premiers niveaux touchent les plans valvulaires et les oreillettes
    # (contour débordant) ; ils reprennent le contour du troisième
    for t in (a, b, c, d):
        t[:2] = t[2]
    b = np.maximum(b, a); c = np.maximum(c, b); d = np.maximum(d, c)
    eq = slice(int(0.3 * NZ), int(0.6 * NZ))
    print(f'VG équatorial : rayon endocardique {a[eq].mean():.1f} mm, paroi {(b - a)[eq].mean():.1f} mm ; '
          f'VD : cavité max {(c - b)[eq].max():.1f} mm')

    # Lumières de la base (champs de distance dans le repère cardiaque).
    hall = toh(lo + (np.argwhere(lab > 0) + 0.5) * H)
    blo = np.floor(hall.min(0)) - 8
    bhi = np.ceil(hall.max(0)) + 8
    n = ((bhi - blo) / SDF_H).astype(int) + 1
    HX = np.stack(np.meshgrid(*(blo[i] + np.arange(n[i]) * SDF_H for i in range(3)), indexing='ij'), -1)
    # Distance signée calculée au voxel de travail puis lissée (gaussienne, LUMEN_SMOOTH_MM) avant
    # rééchantillonnage : sans lissage, l'escalier des voxels et les pointes isolées de la
    # segmentation, agrandis par la mise à l'échelle des oreillettes, donnaient des contours
    # dentelés.
    def smooth_sdf(k):
        m = reg == k
        m = ndi.binary_opening(m) | ndi.binary_erosion(m)  # retire les voxels isolés
        sd = (ndi.distance_transform_edt(~m) - ndi.distance_transform_edt(m)) * H
        sd = ndi.gaussian_filter(sd, LUMEN_SMOOTH_MM / H)
        I = ((origin + HX @ E.T) - lo) / H - 0.5
        return ndi.map_coordinates(sd, [I[..., 0], I[..., 1], I[..., 2]], order=1, mode='constant', cval=30.0)
    sdfs = {nm: smooth_sdf(k) for nm, k in (('la', 3), ('ra', 4), ('ao', 5), ('rvot', 6))}
    masks = {nm: sd < 0 for nm, sd in sdfs.items()}
    anyb = np.argwhere(masks['la'] | masks['ra'] | masks['ao'] | masks['rvot'])
    c0 = np.maximum(anyb.min(0) - 6, 0)
    c1 = np.minimum(anyb.max(0) + 7, n)
    crop = lambda m: m[c0[0]:c1[0], c0[1]:c1[1], c0[2]:c1[2]]
    lum, vols, cent = {}, {}, {}
    for nm, m in masks.items():
        if m.sum() * SDF_H ** 3 < 500:
            continue  # dans ce cœur, le VD ne dépasse pas le plan de la base
        lum[nm] = b64(crop(sdfs[nm]))
        v = float(m.sum() * SDF_H ** 3)
        cent[nm] = HX[m].mean(0).round(2).tolist()
        r_open = int(round(BODY_MM / SDF_H))
        ball = np.linalg.norm(np.mgrid[-r_open:r_open + 1, -r_open:r_open + 1, -r_open:r_open + 1], axis=0) <= r_open
        vols[nm] = {'volume_mm3': round(v, 1), 'body_fraction': round(float(ndi.binary_opening(m, structure=ball).sum() / m.sum()), 4)}
        print(f'lumière {nm} : {v / 1000:.1f} mL, part du corps {vols[nm]["body_fraction"]:.2f}')

    # Anneaux valvulaires.
    def ring(k):
        q = toh(pts(lab == k))
        cq = q.mean(0)
        u, s, vt = np.linalg.svd(q - cq, full_matrices=False)
        lam = s ** 2 / len(q)
        return cq, float(np.sqrt(2 * (lam[0] + lam[1]))), vt[2]
    rings = {}
    for k, nm in ((MV, 'mitral'), (TV, 'tricuspid'), (AV, 'aortic')):
        cq, rad, nrm = ring(k)
        if nrm[2] > 0:
            nrm = -nrm  # vers le haut (aval pour l'aorte)
        rings[nm] = {'c': cq.round(2).tolist(), 'r': round(rad, 2), 'axis': nrm.round(4).tolist()}
        print(f'anneau {nm} : centre {cq.round(1)}, rayon {rad:.1f} mm, axe {nrm.round(2)}')
    # anneau pulmonaire : axe orienté vers l'aval (à l'opposé du myocarde du VD). Le tronc pulmonaire
    # de la source est tronqué à environ 1 cm de la valve : il est construit dans echo.js.
    cq, rad, nrm = ring(PV)
    if (cq - toh(pts(lab == RV)).mean(0)) @ nrm < 0:
        nrm = -nrm
    rings['pulmonic'] = {'c': cq.round(2).tolist(), 'r': round(rad, 2), 'axis': nrm.round(4).tolist()}
    print(f'anneau pulmonic : centre {cq.round(1)}, rayon {rad:.1f} mm, axe {nrm.round(2)}')

    out = {
        'source': 'Rodero et al. 2021, cohorte de cœurs sains à quatre cavités (Zenodo 10.5281/zenodo.4590294, CC BY 4.0), cœur n° 18 (humain) ; prétraité par tools/heart_mesh.py',
        'species': 'human', 'units': 'mm',
        'frame_in_ct': {'origin': origin.round(3).tolist(), 'e1': e1.round(5).tolist(), 'e2': e2.round(5).tolist(), 'e3': e3.round(5).tolist()},
        'lv_length': round(float(L_lv), 2), 'lv_cavity_length': round(float(L_cav), 2),
        'bounds': {'lo': hall.min(0).round(1).tolist(), 'hi': hall.max(0).round(1).tolist(), 'centroid': hall.mean(0).round(2).tolist()},
        'polar': {'nz': NZ, 'nphi': NPHI, 'lv_endo': a.round(2).ravel().tolist(), 'lv_epi': b.round(2).ravel().tolist(),
                  'rv_endo': c.round(2).ravel().tolist(), 'rv_epi': d.round(2).ravel().tolist()},
        'lumens': {'origin': (blo + c0 * SDF_H).tolist(), 'n': (c1 - c0).tolist(), 'h': SDF_H, 'q': SDF_Q,
                   'order': 'x plus lent, z plus rapide (C)', 'grids': lum, 'volumes': vols, 'centroids': cent},
        'rings': rings,
    }
    json.dump(out, open(OUT, 'w'))
    print(OUT, 'grille', (c1 - c0).tolist())


if __name__ == '__main__':
    main()
