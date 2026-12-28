#!/usr/bin/env python3
"""🎙 VOIX ÉTOUFFÉE (28/12/2026) : « on dirait un vieux baffle ». Mesuré sur les replays des lives : tout est entre 80 et
500 Hz, presque rien au-dessus de 700 Hz (10 dB de moins qu'une voix normale). Ce script MESURE la voix, et SEULEMENT si elle
est étouffée : retire le bourdonnement des bas-médiums, redonne la présence, remet le niveau à -16 LUFS. L'image est
recopiée telle quelle. Une voix déjà claire n'est pas touchée. Usage : son-clair.py video.mp4 [--essai sortie.mp4]"""
import os, subprocess, sys
import numpy as np

SR = 48000
BANDES = [(80, 180), (180, 350), (350, 700), (700, 1500), (1500, 3000), (3000, 5000), (5000, 8000)]
# équilibre d'une voix claire (dB par rapport au total) : mesuré sur tes enregistrements nets (caméra du téléphone, commentaires)
CIBLE = np.array([-10.0, -4.0, -6.0, -13.0, -17.0, -21.0, -21.0])
# boost maximal par bande (28/12 : « trop de grésillement ») : au-delà, on amplifie surtout les défauts de compression du replay
PLAFOND = [2, 1, 1, 7, 6, 2, 0]
# après le boost : débruitage (les silences restent silencieux) et coupe des aigus où il n'y a que du grésillement
PROPRE = ["afftdn=nr=14:nf=-55:tn=1", "lowpass=f=8500:p=2"]
CENTRES, LARGEURS = [130, 260, 500, 1050, 2200, 3900, 6300], [1.0, 1.0, 1.1, 1.1, 1.1, 1.2, 1.2]


def lire(src, filtre=None):
    cmd = ["ffmpeg", "-v", "error", "-i", src, "-map", "0:a:0", "-vn"] + (["-af", filtre] if filtre else []) + ["-ac", "1", "-ar", str(SR), "-f", "f32le", "-"]
    return np.frombuffer(subprocess.run(cmd, check=True, capture_output=True).stdout, np.float32)


def equilibre(x):
    n = 4096
    fr = x[: len(x) // n * n].reshape(-1, n)
    e = (fr ** 2).mean(1)
    v = fr[e > max(np.percentile(e, 60), 1e-7)]          # seulement les moments où tu parles
    if len(v) < 20:
        return None
    S = sum((np.abs(np.fft.rfft(v[i:i + 500] * np.hanning(n), axis=1)) ** 2).sum(0) for i in range(0, len(v), 500))
    f = np.fft.rfftfreq(n, 1 / SR)
    return np.array([10 * np.log10(S[(f >= a) & (f < b)].sum() / S.sum() + 1e-12) for a, b in BANDES])


def manque(b):
    """dB qui manquent à la présence (700–5000 Hz) par rapport au corps de la voix (80–700 Hz)."""
    r = lambda v: 10 * np.log10(sum(10 ** (v[3:6] / 10))) - 10 * np.log10(sum(10 ** (v[0:3] / 10)))
    return float(r(CIBLE) - r(b))


def filtres(gains):
    return ",".join(["highpass=f=75"] + [f"equalizer=f={c}:t=o:w={w}:g={g:.1f}" for c, w, g in zip(CENTRES, LARGEURS, gains) if abs(g) >= 0.5] + PROPRE)


def regler(x_src, b):
    """Gains par bande, ajustés en 3 essais sur la voix elle-même (les filtres voisins se recouvrent)."""
    g = np.zeros(len(BANDES))
    mesure = b
    for _ in range(3):
        ecart = CIBLE - mesure
        ecart -= ecart[2]                                # 350–700 Hz sert de repère
        g = np.clip(g + 0.7 * ecart, [-7, -8, -3, 0, 0, 0, 0], PLAFOND)
        p = subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-af", filtres(g), "-f", "f32le", "-"],
                           input=x_src.tobytes(), check=True, capture_output=True).stdout
        mesure = equilibre(np.frombuffer(p, np.float32))
    return g, mesure


def main():
    src = sys.argv[1]
    x = lire(src)
    b = equilibre(x)
    if b is None:
        print("Voix : trop peu de parole pour mesurer, son gardé tel quel."); return
    m = manque(b)
    if m < 4.0:
        print(f"Voix : claire (écart {m:+.1f} dB), son gardé tel quel."); return
    g, apres = regler(x[: SR * 600], b)                  # réglage sur les 10 premières minutes
    print(f"Voix étouffée : il manque {m:.1f} dB de présence → correction (après : {manque(apres):+.1f} dB)")
    af = filtres(g) + ",acompressor=threshold=-18dB:ratio=1.8:attack=15:release=250,loudnorm=I=-16:TP=-1.5:LRA=11,alimiter=limit=0.89:level=disabled,aresample=48000"
    sortie = sys.argv[sys.argv.index("--essai") + 1] if "--essai" in sys.argv else None
    tmp = sortie or (os.path.splitext(src)[0] + ".clair" + os.path.splitext(src)[1])
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", src, "-map", "0:v?", "-map", "0:a:0", "-c:v", "copy", "-af", af,
                    "-c:a", "libopus" if src.endswith(".webm") else "aac", "-b:a", "192k", tmp], check=True)
    if not sortie:
        os.replace(tmp, src)


if __name__ == "__main__":
    main()
