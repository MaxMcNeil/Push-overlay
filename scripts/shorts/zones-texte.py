#!/usr/bin/env python3
"""scripts/shorts/zones-texte.py <vidéo> — repère les BANDES DE TEXTE DÉJÀ INCRUSTÉES dans la vidéo (sous-titres sur boîte de
couleur façon TikTok, bandeaux, titres), pour que les textes du Short ne se posent JAMAIS dessus.
Méthode : 16 images réparties sur la vidéo ; une bande = des lignes où une large boîte de couleur saturée (ou très claire / très
sombre et uniforme) revient au MÊME endroit dans beaucoup d'images, avec du texte dedans (beaucoup de contours).
Sortie JSON : {"bands": [{"y0": 0.62, "y1": 0.74}, ...]} (fractions de la hauteur) — jamais bloquant ({"bands": []})."""
import json, sys
try:
    import cv2, numpy as np
except Exception:
    print(json.dumps({"bands": []})); sys.exit(0)
cap = cv2.VideoCapture(sys.argv[1]); n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
if n < 2: print(json.dumps({"bands": []})); sys.exit(0)
hits = None; k = 0
for i in range(16):
    cap.set(cv2.CAP_PROP_POS_FRAMES, int((i + 0.5) * n / 16)); ok, f = cap.read()
    if not ok: continue
    h, w = f.shape[:2]; f = cv2.resize(f, (240, int(240 * h / w)))
    hsv = cv2.cvtColor(f, cv2.COLOR_BGR2HSV); g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)
    box = ((hsv[..., 1] > 130) & (hsv[..., 2] > 90))                      # boîte de couleur vive (rouge, jaune, bleu…)
    edges = np.abs(cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3)) > 90           # contours verticaux = lettres
    row_box = box.mean(1); row_txt = edges.mean(1)
    # texte blanc cerné de noir sans boîte : beaucoup de contours ET de pixels très clairs sur la ligne
    white = (g > 225).mean(1)
    r = ((row_box > 0.35) & (row_txt > 0.05)) | ((row_txt > 0.16) & (white > 0.08))
    hits = r.astype(np.float32) if hits is None else hits[:len(r)] + r[:len(hits)]
    k += 1
if not k: print(json.dumps({"bands": []})); sys.exit(0)
rate = hits / k; H = len(rate); on = rate >= 0.4                             # présente dans au moins 40 % des images
bands, y = [], 0
while y < H:
    if on[y]:
        y0 = y
        while y < H and (on[y] or (y + 3 < H and on[y + 1: y + 4].any())): y += 1
        if (y - y0) / H >= 0.025: bands.append({"y0": round(max(0, y0 / H - 0.015), 3), "y1": round(min(1, y / H + 0.015), 3)})
    y += 1
print(json.dumps({"bands": bands}))
