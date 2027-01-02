#!/usr/bin/env python3
"""COMME FILMÉ À L'HORIZONTALE (02/01/2027) : vidéo verticale d'une personne → vrai plan large 16:9, sans bandes ni colonne.
  1) le visage est suivi pendant toute la vidéo (YuNet) : le cadre suit doucement, comme un cadreur, tête jamais coupée ;
  2) on garde TOUTE la largeur filmée, cadrée tête + buste ;
  3) les côtés sont élargis progressivement : le centre (la personne) garde ses proportions exactes, seul le décor s'étire.
Usage : paysage.py <entrée> <sortie.mp4> <images/s> <largeur> <hauteur>  → code 0 = fait ; 3 = impossible (pas de visage, trop près…) : mise en page d'avant."""
import os, subprocess, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "explainer"))
from visages import importer  # noqa: E402
cv2, np = importer()

W, H = 1280, 720
MODELE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "models", "visages_yunet.onnx")


def tete(det, im, z):
    """(centre x, haut des cheveux, menton) de la plus grande tête, ou None"""
    _, F = det.detect(cv2.resize(im, None, fx=z, fy=z) if z != 1 else im)
    if F is None:
        return None
    x, y, a, b = (float(v) / z for v in max(F, key=lambda f: f[2] * f[3])[:4])
    return (x + a / 2, y - 0.38 * b, y + 1.06 * b)


def cote(n_out, n_src, k, intact=0.42):
    """un côté : n_out pixels de sortie pour n_src (en demi-largeurs) ; échelle exacte (pente k) près de la personne, puis étirement doux"""
    lim = min(intact, 0.55 * n_src)
    u = np.linspace(0, n_out, 2001)
    u0 = min(lim / k, 0.9 * n_out)
    lim = u0 * k
    t = np.clip((u - u0) / (n_out - u0), 0, 1)
    L, p = n_out - u0, (n_src - lim) / (n_out - u0)
    fin = max(0.45 * p, 2 * p - k)                            # au bord l'image avance toujours : jamais de traînée
    h10, h01, h11 = t**3 - 2*t**2 + t, -2*t**3 + 3*t**2, t**3 - t**2
    s = np.where(u <= u0, k * u, lim * (1 - h01) + h10 * L * min(k, 2.2 * p) + h01 * n_src + h11 * L * fin)
    return u, np.maximum.accumulate(np.clip(s, 0, n_src))


def carte(w, h, cx):
    """colonnes de sortie → colonnes filmées. cx = place de la personne (−1…1) : c'est ELLE qui garde ses proportions exactes"""
    k = (W / H) / (w / h)
    s0 = float(np.clip(cx, -0.45, 0.45))
    o0 = 0.55 * s0                                            # un peu ramenée vers le centre
    x = np.linspace(-1, 1, W)
    ug, sg = cote(1 + o0, 1 + s0, k)
    ud, sd = cote(1 - o0, 1 - s0, k)
    s = np.where(x < o0, s0 - np.interp(o0 - x, ug, sg), s0 + np.interp(x - o0, ud, sd))
    return ((s + 1) / 2 * (w - 1)).astype(np.float32)


def lire(src, w, h, fps):
    """images à cadence CONSTANTE (les téléphones filment à cadence variable : sinon le son se décale), vidéo déjà redressée"""
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-nostdin", "-i", src, "-map", "0:v:0", "-vf", f"setpts=PTS-STARTPTS,fps={fps},scale={w}:{h},setsar=1",
                          "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], stdout=subprocess.PIPE)
    while True:
        b = p.stdout.read(w * h * 3)
        if len(b) < w * h * 3:
            break
        yield np.frombuffer(b, np.uint8).reshape(h, w, 3)
    p.stdout.close()
    p.wait()


def main(src, out, fps="30", w=0, h=0):
    w, h = int(w) // 2 * 2, int(h) // 2 * 2
    if h > 1920:
        w, h = round(w * 1920 / h / 2) * 2, 1920
    cad = float(eval(fps, {"__builtins__": {}})) if "/" in str(fps) and str(fps).replace("/", "").replace(".", "").isdigit() else float(fps)
    if not w or h < w * 1.15:
        return 3
    z = min(1.0, 640 / h)
    det = cv2.FaceDetectorYN.create(MODELE, "", (round(w * z), round(h * z)), 0.65, 0.3, 50)
    pas, vu, coupes, n, av = max(1, round(cad / 4)), {}, [0], 0, None
    for im in lire(src, w, h, fps):
        pt = cv2.resize(im, (48, 86), interpolation=cv2.INTER_AREA).astype(np.int16)
        if av is not None and np.abs(pt - av).mean() > 34:
            coupes.append(n)                                  # changement de plan : le cadre saute avec lui, sans glisser
        av = pt
        if n % pas == 0 or coupes[-1] == n:
            petit = cv2.resize(im, (round(w * z), round(h * z)))
            t = tete(det, petit, 1)
            if t:
                vu[n] = tuple(v / z for v in t)
        n += 1
    if n < 5 or len(vu) < 0.5 * n / pas:
        print(f"visage vu sur {len(vu)}/{n // pas} mesures : pas assez", file=sys.stderr)
        return 3
    K = np.array(sorted(vu))
    haut, bas = np.array([vu[k][1] for k in K]), np.array([vu[k][2] for k in K])
    th = float(np.percentile(bas - haut, 85))                 # hauteur de tête
    # tête ≈ moitié du cadre au plus ; l'étirement moyen des côtés reste raisonnable (≤ 1,7)
    ch = max(w / 1.5, min(w / 1.04, th * 1.62))
    if th > ch * 0.9:
        print("visage filmé de trop près pour un plan large", file=sys.stderr)
        return 3
    ch = int(min(ch, h)) // 2 * 2
    cible = haut - 0.13 * ch                                  # un peu d'air au-dessus des cheveux
    cible = np.where(bas + 0.06 * ch > cible + ch, bas + 0.06 * ch - ch, cible)
    Y = np.zeros(n)
    bornes = coupes + [n]
    dern = float(np.median(cible))
    for a, b in zip(bornes, bornes[1:]):
        m = (K >= a) & (K < b)
        if not m.any():
            Y[a:b] = dern
            continue
        y = np.interp(np.arange(a, b), K[m], cible[m])
        g = int(cad * 1.6)                                    # glissement doux (≈ 1,6 s), sans tremblement
        ker = np.hanning(2 * g + 1); ker /= ker.sum()
        Y[a:b] = np.convolve(np.pad(y, g, mode="edge"), ker, "valid")
        dern = Y[b - 1]
    Y = np.clip(Y, 0, h - ch)
    cx = float(np.median([vu[k][0] for k in K])) / w * 2 - 1
    mx = np.tile(carte(w, ch, cx), (H, 1))
    base = np.linspace(0, ch - 1, H, dtype=np.float32)[:, None].repeat(W, 1)
    p = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(fps), "-i", "-",
                          "-vf", "unsharp=5:5:0.45:5:5:0", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
    for k, im in enumerate(lire(src, w, h, fps)):
        p.stdin.write(cv2.remap(im, mx, base + np.float32(Y[min(k, n - 1)]), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).tobytes())
    p.stdin.close()
    if p.wait():
        return 3
    print(f"plan large 16:9 : {w}x{ch} sur {w}x{h}, {len(coupes) - 1} changement(s) de plan, côtés étendus ×{(W / H) / (w / ch):.2f}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(*sys.argv[1:6]))
    except Exception as e:  # noqa: BLE001 — jamais bloquant
        print("plan large impossible :", str(e)[:200], file=sys.stderr)
        sys.exit(3)
