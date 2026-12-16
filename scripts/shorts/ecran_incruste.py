#!/usr/bin/env python3
"""Écran du live encore incrusté au DÉBUT d'un passage ? (lives sur fond vert)

Sur un live où tu es devant ton fond vert, la bande du haut de l'image est verte quand l'écran du live est coupé, et sombre
quand l'écran (bandeau « ANALYSE INDÉPENDANTE », carte du dossier) est encore affiché. On regarde une image toutes les
0,5 s depuis le début du passage et on renvoie le nombre de secondes où l'écran est encore là (0 = propre).
Pas de fond vert (le milieu du passage n'a pas le haut vert) → « inconnu » : on ne touche à rien.

  python3 ecran_incruste.py VIDEO DEBUT FIN [MAX_S]   → affiche « 2.5 » (secondes) ou « 0 » ou « inconnu »
  python3 ecran_incruste.py --couverture VIDEO DEBUT FIN → part du passage avec l'écran incrusté (« 0.35 ») ou « inconnu »
"""
import subprocess
import sys


def bande(src, t):
    """Pixels de la bande du haut (1,5 % → 6 % de la hauteur), 180 de large."""
    try:
        raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.2f}", "-i", src, "-frames:v", "1",
                              "-vf", "crop=iw:ih*0.045:0:ih*0.015,scale=180:8", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                             capture_output=True, timeout=60).stdout
    except Exception:  # noqa: BLE001
        return None
    if len(raw) < 180 * 8 * 3:
        return None
    return [raw[i:i + 3] for i in range(0, len(raw) - 2, 3)]


def vert(px):
    r, g, b = px
    return g > r + 20 and g > b + 15 and g > 50 and max(r, b) < 170


def haut_vert(src, t, seuil=0.985):
    """True = bande du haut uniformément verte (écran du live coupé) ; False = texte / bandeau incrusté ; None = illisible."""
    px = bande(src, t)
    if not px:
        return None
    return sum(1 for p in px if vert(p)) / len(px) >= seuil


def duree(src):
    try:
        return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", src],
                                    capture_output=True, text=True, timeout=60).stdout.strip())
    except Exception:  # noqa: BLE001
        return 0.0


def couverture(src, debut, fin):
    """Part du passage où l'écran du live est incrusté (0..1), « inconnu » si ce n'est pas un live sur fond vert.

    On regarde ~1 image toutes les 6 s sur TOUT le passage (40 au plus). Un passage entièrement couvert par l'écran n'a
    aucune image au haut vert : on vérifie alors sur l'ensemble de l'enregistrement que c'est bien un live sur fond vert."""
    n = max(6, min(40, int((fin - debut) / 6)))
    vus = [haut_vert(src, debut + (fin - debut) * (i + 0.5) / n) for i in range(n)]
    vus = [v for v in vus if v is not None]
    if not vus:
        return "inconnu"
    ecran = sum(1 for v in vus if not v) / len(vus)
    if ecran >= 0.999:
        tot = duree(src)
        if tot <= 0:
            return "inconnu"
        tout = [haut_vert(src, tot * (i + 0.5) / 30) for i in range(30)]
        if sum(1 for v in tout if v) < 3:          # nulle part de haut vert : pas un live sur fond vert
            return "inconnu"
    return f"{ecran:.2f}"


def main():
    if sys.argv[1] == "--couverture":
        print(couverture(sys.argv[2], float(sys.argv[3]), float(sys.argv[4])))
        return
    src, debut, fin = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
    mx = float(sys.argv[4]) if len(sys.argv) > 4 else 30.0
    milieu = haut_vert(src, debut + (fin - debut) * 0.6)
    if not milieu:
        print("inconnu")
        return
    t = debut
    while t < min(fin, debut + mx):
        v = haut_vert(src, t)
        if v:
            print(f"{t - debut:.1f}")
            return
        t += 0.5
    print(f"{min(fin, debut + mx) - debut:.1f}")


if __name__ == "__main__":
    main()
