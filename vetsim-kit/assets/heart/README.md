# Cœur canin segmenté sur scanner

`canine_heart_ct.obj.gz` : « Normal Canine Heart Anatomy », par Pixelbeaker,
https://sketchfab.com/3d-models/normal-canine-heart-anatomy-5b4dec17040248948059e998b46f0b86

- Licence : Creative Commons Attribution 4.0 (CC BY 4.0). Attribution requise : citer l'auteur et la page ci-dessus.
- Contenu : surface externe pleine segmentée sur le scanner d'un chien de grande race (épicarde, oreillettes, gros vaisseaux, coronaires) ; les cavités ne sont pas segmentées.
- Modification : décimation quadrique de 179 274 à 90 000 triangles (volume conservé, 447,7 mL). Unités : mm, repère du scanner (x gauche, y dorsal, z crânial).

Prétraitement pour l'échographie virtuelle : `python3 tools/heart_mesh.py` (depuis `vetsim-kit/`) → `web/heart_mesh.json`.
