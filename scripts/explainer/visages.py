#!/usr/bin/env python3
"""OÙ SONT LES VISAGES dans un extrait ? (02/01/2027) — pour que le cadre artistique s'adapte à eux, jamais l'inverse.
Usage : visages.py <vidéo> <début s> <durée s>  →  une ligne JSON :
 {"w":..,"h":..,"zone":[x0,y0,x1,y1], "tetes":[{"cx","cy","rx","ry"}…]}   en PIXELS de la vidéo.
 zone  = l'image utile, sans les bandes noires (bande des sous-titres incrustés, marges) ;
 tetes = chaque personne visible, tête ENTIÈRE (cheveux, menton), sur toute la durée de l'extrait (mouvements compris).
Détecteur YuNet (petit modèle joint au dépôt, sans GPU ni réseau)."""
import json, subprocess, sys
from pathlib import Path


def importer():
    try:
        import cv2, numpy  # noqa: F401
    except ImportError:
        for extra in (["--break-system-packages"], []):
            if subprocess.run([sys.executable, "-m", "pip", "install", "-q", *extra, "opencv-python-headless", "numpy"],
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=240).returncode == 0:
                break
    import cv2, numpy
    return cv2, numpy


def images(cv2, np, f, t0, dur, n=18):
    cap = cv2.VideoCapture(f)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    out = []
    for k in range(n):
        cap.set(cv2.CAP_PROP_POS_FRAMES, int((t0 + dur * (k + 0.5) / n) * fps))
        ok, im = cap.read()
        if ok:
            out.append(im)
    return out


def zone_utile(np, cv2, ims):
    """bandes noires (même avec du texte blanc dessus) collées aux bords, sur TOUTES les images regardées"""
    h, w = ims[0].shape[:2]
    G = np.stack([cv2.cvtColor(i, cv2.COLOR_BGR2GRAY) for i in ims])
    lig = np.median(G, axis=2).max(axis=0) < 22           # la ligne est noire sur plus de la moitié de sa largeur, tout le temps
    col = np.median(G, axis=1).max(axis=0) < 22

    def bord(v):
        a, b, n = 0, len(v), len(v)
        while a < n * 0.45 and v[a]:
            a += 1
        while b > n * 0.55 and v[b - 1]:
            b -= 1
        m = int(round(n * 0.012))                         # le filet de séparation part avec la bande
        return (a + m if a > n * 0.03 else 0), (b - m if n - b > n * 0.03 else n)
    (y0, y1), (x0, x1) = bord(lig), bord(col)
    return [x0, y0, x1, y1]


def tetes(cv2, np, ims, modele):
    h, w = ims[0].shape[:2]
    z = min(1.0, 960 / max(w, h))
    det = cv2.FaceDetectorYN.create(modele, "", (round(w * z), round(h * z)), 0.7, 0.3, 50)
    G = []                                                # groupes : une personne = un endroit + une taille
    for k, im in enumerate(ims):
        _, F = det.detect(cv2.resize(im, (round(w * z), round(h * z))))
        for f in (F if F is not None else []):
            x, y, a, b = (float(v) / z for v in f[:4])
            cx, cy = x + a / 2, y + b / 2
            g = next((g for g in G if abs(g["cx"] - cx) < 0.9 * a and abs(g["cy"] - cy) < 0.9 * b and 0.5 < b / g["b"] < 2), None)
            if g is None:
                g = {"cx": cx, "cy": cy, "b": b, "v": [], "k": set()}
                G.append(g)
            g["v"].append((x, y, x + a, y + b))
            g["k"].add(k)
            g["cx"], g["cy"], g["b"] = cx, cy, b
    G = [g for g in G if len(g["k"]) >= max(2, 0.17 * len(ims))]
    if not G:
        return []
    for g in G:
        v = np.array(g["v"])
        g["bx"] = [np.percentile(v[:, 0], 8), np.percentile(v[:, 1], 8), np.percentile(v[:, 2], 92), np.percentile(v[:, 3], 92)]
        g["t"] = float(np.median(v[:, 3] - v[:, 1]))
    grand = max(g["t"] for g in G)
    out = []
    for g in G:
        if g["t"] < 0.38 * grand:                         # petite photo, passant au loin : pas la personne qui parle
            continue
        x0, y0, x1, y1 = g["bx"]
        a, b = x1 - x0, y1 - y0
        y0 -= 0.36 * b                                    # front + cheveux
        y1 += 0.10 * b                                    # menton / barbe
        x0 -= 0.17 * a                                    # oreilles
        x1 += 0.17 * a
        x0, y0, x1, y1 = max(0, x0), max(0, y0), min(w, x1), min(h, y1)
        out.append({"cx": round((x0 + x1) / 2, 1), "cy": round((y0 + y1) / 2, 1), "rx": round((x1 - x0) / 2, 1), "ry": round((y1 - y0) / 2, 1)})
    return sorted(out, key=lambda t: t["cx"])


def analyser(f, t0=0.0, dur=10.0):
    cv2, np = importer()
    ims = images(cv2, np, f, t0, dur)
    if not ims:
        return None
    h, w = ims[0].shape[:2]
    z = zone_utile(np, cv2, ims)
    T = tetes(cv2, np, ims, str(Path(__file__).resolve().parents[2] / "models" / "visages_yunet.onnx"))
    for t in T:                                           # une tête n'est jamais coupée par la zone
        z = [min(z[0], t["cx"] - t["rx"]), min(z[1], t["cy"] - t["ry"]), max(z[2], t["cx"] + t["rx"]), max(z[3], t["cy"] + t["ry"])]
    return {"w": w, "h": h, "zone": [round(v, 1) for v in z], "tetes": T}


if __name__ == "__main__":
    print(json.dumps(analyser(sys.argv[1], float(sys.argv[2] if len(sys.argv) > 2 else 0), float(sys.argv[3] if len(sys.argv) > 3 else 10))))
