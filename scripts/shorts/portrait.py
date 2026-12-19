#!/usr/bin/env python3
"""Ton portrait pour la miniature d'un reportage (fr uniquement — jamais pour Gulf Think-Tank).

Image prise quand tu es POSÉ (bouche fermée et immobile MESURÉE image par image, pose.py ; secours : silence de la transcription), de face, regard dans la caméra, yeux ouverts et net ;
recadrée sur le visage et le cou (ni thorax ni ventre). Même méthode que la miniature de Montage LV final.
Usage : portrait.py <vidéo> <début s> <fin s> <transcript.json> <sortie.jpg>   (code 1 = aucun visage net trouvé)"""
import json
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np

src, t0, t1, trp, out = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), sys.argv[4], sys.argv[5]
W = json.load(open(trp, encoding="utf-8")).get("words", [])
# silences d'au moins 0,5 s entre deux mots, dans le reportage → milieu du silence
sil = [(a["t1"] + b["t0"]) / 2 for a, b in zip(W, W[1:]) if t0 + 2 < a["t1"] < t1 - 2 and b["t0"] - a["t1"] >= 0.5]
if len(sil) < 8:
    sil += list(np.linspace(t0 + 3, t1 - 3, 12))
pas = max(1, len(sil) // 40)
sil = sil[::pas][:40]


def regard(eye):
    e = eye[eye.shape[0] // 4: eye.shape[0] * 3 // 4 + 1, :]
    if e.size < 20:
        return 1.0, 1.0
    ys, xs = np.nonzero(e <= np.percentile(e, 12))
    if len(xs) < 3:
        return 1.0, 1.0
    return (float(xs.mean()) / max(1, e.shape[1] - 1)) * 2 - 1, (float(ys.mean()) / max(1, e.shape[0] - 1)) * 2 - 1


FACE = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
EYE = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_eye.xml")


def note(img):
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    faces = FACE.detectMultiScale(g, 1.1, 6, minSize=(max(60, g.shape[0] // 12),) * 2)
    if len(faces) == 0:
        return -1.0, None
    x, y, w, h = max(faces, key=lambda f: f[2] * f[3])
    roi = g[y:y + h, x:x + w]
    base = min(float(cv2.Laplacian(roi, cv2.CV_64F).var()), 400.0) / 400.0 + 0.3 * (w / g.shape[1])
    eyes = EYE.detectMultiScale(roi[: h * 6 // 10], 1.1, 5, minSize=(w // 10, w // 10))
    ga = [e for e in eyes if e[0] + e[2] / 2 < w / 2]
    dr = [e for e in eyes if e[0] + e[2] / 2 >= w / 2]
    if not ga or not dr:
        return base, (x, y, w, h)
    eg, ed = max(ga, key=lambda e: e[2]), max(dr, key=lambda e: e[2])
    cg, cd = eg[0] + eg[2] / 2, ed[0] + ed[2] / 2
    sym = 1 - min(1.0, abs((w / 2 - cg) - (cd - w / 2)) / (0.25 * w) + abs(eg[1] - ed[1]) / (0.15 * h))
    rg = regard(roi[eg[1]:eg[1] + eg[3], eg[0]:eg[0] + eg[2]])
    rd = regard(roi[ed[1]:ed[1] + ed[3], ed[0]:ed[0] + ed[2]])
    ecart = (abs(rg[0]) + abs(rd[0])) / 2 + 0.5 * (abs(rg[1]) + abs(rd[1])) / 2
    return base + 2.0 + 2.0 * max(0.0, sym) + 3.0 * max(0.0, 1 - ecart / 0.6), (x, y, w, h)


best = (-1.0, None, None)
# 1) MESURÉ (MediaPipe, pose.py) : tes vrais moments « posé bouche fermée et immobile », yeux ouverts, de face —
#    indépendant du minutage du script. 2) Secours : silences de la transcription (ci-dessous).
import os
mp_py = os.environ.get("MP_PYTHON")
if mp_py and os.path.exists(mp_py):
    js = out + ".pose.json"
    r = subprocess.run([mp_py, str(Path(__file__).with_name("pose.py")), src, js, f"{t0 + 1:.2f}", f"{t1 - 1:.2f}"],
                       capture_output=True, text=True, timeout=900)
    print((r.stdout.strip().splitlines() or ["pose : pas de sortie"])[-1])
    try:
        poses = json.load(open(js, encoding="utf-8")).get("choix", [])
    except (OSError, ValueError):
        poses = []
    for c in poses[:6]:
        r = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{c['t']:.2f}", "-i", src, "-frames:v", "1", "-f", "image2pipe", "-vcodec", "png", "-"],
                           capture_output=True, timeout=60)
        img = cv2.imdecode(np.frombuffer(r.stdout, np.uint8), cv2.IMREAD_COLOR) if r.stdout else None
        if img is None:
            continue
        s, box = note(img)
        if box is None:
            x, y, w, h = c["box"]
            box = (x, y, w, w)
        s = 100 + float(c["score"]) * 10 + max(0.0, s)     # un moment mesuré « posé » passe toujours devant
        if s > best[0]:
            best = (s, img, box)
    sil = [] if best[1] is not None else sil
for t in sil:
    r = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.2f}", "-i", src, "-frames:v", "1", "-f", "image2pipe", "-vcodec", "png", "-"],
                       capture_output=True, timeout=60)
    img = cv2.imdecode(np.frombuffer(r.stdout, np.uint8), cv2.IMREAD_COLOR) if r.stdout else None
    if img is None:
        continue
    s, box = note(img)
    if s > best[0]:
        best = (s, img, box)
if best[1] is None or best[0] < 2.0:          # pas de visage de face avec les 2 yeux : pas de portrait
    sys.exit(1)
img, (x, y, w, h) = best[1], best[2]
ch = min(img.shape[0], int(h * 1.75))          # visage + cou
cw = min(img.shape[1], int(ch * 0.82))
cx, cy = x + w // 2, y + int(h * 0.58)
l = max(0, min(img.shape[1] - cw, cx - cw // 2))
t = max(0, min(img.shape[0] - ch, cy - ch // 2))
cv2.imwrite(out, img[t:t + ch, l:l + cw], [cv2.IMWRITE_JPEG_QUALITY, 94])
print(f"portrait : note {best[0]:.1f}")
