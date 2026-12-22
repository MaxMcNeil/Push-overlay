#!/usr/bin/env python3
"""Écran du live encore incrusté au DÉBUT d'un passage ? (lives sur fond vert)

Sur un live où tu es devant ton fond vert, la bande du haut de l'image est verte quand l'écran du live est coupé, et sombre
quand l'écran (bandeau « ANALYSE INDÉPENDANTE », carte du dossier) est encore affiché. On regarde une image toutes les
0,5 s depuis le début du passage et on renvoie le nombre de secondes où l'écran est encore là (0 = propre).
Pas de fond vert (le milieu du passage n'a pas le haut vert) → « inconnu » : on ne touche à rien.

  python3 ecran_incruste.py VIDEO DEBUT FIN [MAX_S]   → affiche « 2.5 » (secondes) ou « 0 » ou « inconnu »
  python3 ecran_incruste.py --couverture VIDEO DEBUT FIN → part du passage avec l'écran incrusté (« 0.35 ») ou « inconnu »
  python3 ecran_incruste.py --titre VIDEO → hauteur de la bande titre du live (« 0.103 ») ou « 0 »
"""
import subprocess
import sys


def _px(src, t, vf, n):
    try:
        raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.2f}", "-i", src, "-frames:v", "1",
                              "-vf", vf, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, timeout=60).stdout
    except Exception:  # noqa: BLE001
        return None
    if len(raw) < n * 3:
        return None
    return [raw[i:i + 3] for i in range(0, len(raw) - 2, 3)]


# BANDE TITRE du live (PNG overlay OBS, affichée tout le live) : sa place n'est PAS fixe — tu peux la monter, la descendre,
# changer sa hauteur. On la MESURE sur chaque enregistrement (16 images) : la rangée de lignes non vertes, toujours
# présente, en haut de l'image (entre 0 et 30 % de la hauteur). On retire tout ce qui est au-dessus de son bord bas.
#   • bande jusqu'à 20 % de la hauteur : retirée (recadrage léger, même format) ;
#   • plus bas : on ne recadre pas (ce serait couper ta tête), avertissement dans le résumé.
# Contrôle de l'écran War Room (refuse un Short / une Première où il est resté affiché) dans une zone que la bande ne
# couvre pas : côtés du bandeau « ANALYSE INDÉPENDANTE » (10,5 → 14,5 %) si la bande s'arrête avant ; sinon le bord gauche
# du panneau du dossier (60 → 80 % de la hauteur, 4 → 14 % de la largeur). Sans bande : l'ancienne zone (1,5 → 6 %).
_TITRE = {}
TITRE_MAX = 0.20


def bande(src, t):
    """Pixels de la zone de contrôle de l'écran du live."""
    T = titre(src)
    if 0 < T <= 0.103:
        return _px(src, t, "split[a][b];[a]crop=iw*0.17:ih*0.04:iw*0.03:ih*0.105[g];[b]crop=iw*0.17:ih*0.04:iw*0.80:ih*0.105[d];"
                           "[g][d]hstack,scale=180:8", 180 * 8)
    if T > 0.103 or T < 0:
        return _px(src, t, "crop=iw*0.10:ih*0.20:iw*0.04:ih*0.60,scale=36:40", 36 * 40)
    return _px(src, t, "crop=iw:ih*0.045:0:ih*0.015,scale=180:8", 180 * 8)


def _profil(src, t):
    """Part de pixels NON verts par ligne, de 0 à 30 % de la hauteur (60 lignes de 0,5 %)."""
    px = _px(src, t, "crop=iw:ih*0.30:0:0,scale=90:60", 90 * 60)
    if not px:
        return None
    return [sum(1 for p in px[r * 90:(r + 1) * 90] if not vert(p)) / 90 for r in range(60)]


def titre(src):
    """Bord bas de la bande titre (part de la hauteur, ex. 0.109) ; 0 = pas de bande ; -1 = bande trop basse pour la retirer."""
    if src in _TITRE:
        return _TITRE[src]
    tot = duree(src)
    res = 0.0
    if tot > 0:
        bandes = []
        for p in (_profil(src, tot * (i + 0.5) / 16) for i in range(16)):
            if not p:
                continue
            r = 0
            while r < 30 and p[r] < 0.6:          # la bande commence au plus à 15 % (au-dessus : ton fond vert)
                r += 1
            if r >= 30 or (r > 0 and max(p[:r]) > 0.15):
                continue
            e = r
            while e < 60 and p[e] >= 0.6:
                e += 1
            # sous la bande : surtout du vert (ta tête peut y être, pas un écran plein) → live sur fond vert, bande mesurée
            if e < 58 and max(p[e:e + 2]) <= 0.5 and min(p[e:e + 12]) <= 0.35:
                bandes.append((r, e))
        # la bande est TOUJOURS là, les écrans War Room descendent plus bas : la plus haute fin de bande, vue ≥ 3 fois
        if len(bandes) >= 3:
            m = min(e for _, e in bandes)
            if sum(1 for _, e in bandes if e <= m + 1) >= 3:
                h = round((m + 1) * 0.005 + 0.004, 3)
                res = h if 0.03 <= h <= TITRE_MAX else (-1 if h > TITRE_MAX else 0.0)
    _TITRE[src] = res
    return res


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
    if sys.argv[1] == "--titre":          # hauteur de la bande titre à retirer des Shorts et Premières (0 = aucune)
        print(titre(sys.argv[2]))
        return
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
