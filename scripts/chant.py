"""CHANT RESTÉ DANS LA VOIX (23/12/2026) : Demucs range le CHANTEUR d'une musique avec les voix ; après avoir retiré la
musique, la voix chantée restait (« la musique est enlevée, mais le chanteur est resté »).

Règle de sécurité ABSOLUE : la voix de la personne qui parle ne doit jamais être touchée. Un passage n'est rendu muet que
s'il remplit LES DEUX conditions :
  1. c'est du CHANT : notes tenues (hauteur stable plus de 150 ms d'affilée, comme une mélodie), alors que la parole
     glisse sans cesse d'une syllabe à l'autre ;
  2. ce n'est PAS la voix principale : empreinte vocale (modèle ECAPA de SpeechBrain) éloignée de celle de la personne
     qui parle le plus dans la vidéo. Sans le modèle (installation impossible), le critère 1 seul est appliqué, avec un
     seuil beaucoup plus strict.
Un passage où la personne parle PAR-DESSUS la chanson est gardé entier (on ne coupe jamais sa voix pour retirer le chant).
Fondus de 80 ms, au moins 1 s de chant d'affilée pour couper. Jamais bloquant : la moindre erreur → voix inchangée.

Usage : python chant.py <voix.wav> <sortie.wav>  → écrit la sortie et affiche un résumé (JSON sur la dernière ligne)."""
from __future__ import annotations

import json
import os
import sys
import wave

import numpy as np

SR = 16000
FEN, PAS = 1.5, 0.5            # fenêtres d'analyse (s)


def lire(p):
    with wave.open(str(p), "rb") as w:
        sr, ch, n = w.getframerate(), w.getnchannels(), w.getnframes()
        x = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float32) / 32768.0
    return x.reshape(-1, ch), sr


def mono16(x, sr):
    m = x.mean(axis=1)
    if sr != SR:
        idx = np.arange(0, len(m), sr / SR)
        m = np.interp(idx, np.arange(len(m)), m).astype(np.float32)
    return m


def hauteurs(m):
    """Hauteur (Hz, 0 = non voisé) toutes les 10 ms, autocorrélation normalisée 75–600 Hz."""
    fl, hop = 640, 160
    n = max(0, (len(m) - fl) // hop)
    out = np.zeros(n, dtype=np.float32)
    lmin, lmax = SR // 600, SR // 75
    win = np.hanning(fl).astype(np.float32)
    for a in range(0, n, 4000):
        b = min(n, a + 4000)
        idx = (np.arange(a, b)[:, None] * hop) + np.arange(fl)[None, :]
        F = m[idx] * win
        e = (F ** 2).sum(axis=1)
        S = np.fft.rfft(F, 2 * fl, axis=1)
        ac = np.fft.irfft(S * np.conj(S), axis=1)[:, :fl]
        ac = ac / (ac[:, :1] + 1e-9)
        seg = ac[:, lmin:lmax]
        k = seg.argmax(axis=1)
        v = seg[np.arange(len(k)), k]
        f0 = SR / (k + lmin)
        ok = (v > 0.55) & (e > 1e-4 * fl * 0.01)
        out[a:b] = np.where(ok, f0, 0)
    return out


def tenu(f0):
    """Par trame : 1 si elle fait partie d'une NOTE TENUE : sur 150 ms autour d'elle, tout est voisé et la hauteur reste
    dans 0,6 demi-ton (une mélodie chantée). La parole glisse de plusieurs demi-tons par syllabe → jamais « tenue »."""
    n = len(f0)
    st = np.where(f0 > 0, 12 * np.log2(np.maximum(f0, 1) / 100.0), np.nan)
    # médiane sur 5 trames : retire les sauts d'octave isolés de l'autocorrélation
    pad = np.pad(st, 2, mode="edge")
    st = np.nanmedian(np.stack([pad[i:i + n] for i in range(5)]), axis=0) if n else st
    L = 15
    res = np.zeros(n, dtype=bool)
    if n < L:
        return res
    W = np.lib.stride_tricks.sliding_window_view(st, L)
    voise = ~np.isnan(W).any(axis=1)
    with np.errstate(all="ignore"):
        etendue = np.nanmax(W, axis=1) - np.nanmin(W, axis=1)
    ok = voise & (etendue < 0.6)
    for i in np.where(ok)[0]:
        res[i:i + L] = True
    return res


def empreintes(m, fen):
    """Empreinte vocale ECAPA par fenêtre (None si SpeechBrain indisponible)."""
    try:
        import torch
        try:
            from speechbrain.inference.speaker import EncoderClassifier
        except ImportError:
            from speechbrain.pretrained import EncoderClassifier
        enc = EncoderClassifier.from_hparams(source="speechbrain/spkrec-ecapa-voxceleb", savedir=os.path.expanduser("~/.cache/ecapa"),
                                             run_opts={"device": "cpu"})
        E = []
        with torch.no_grad():
            for a in range(0, len(fen), 32):
                lot = np.stack([m[int(s * SR):int(s * SR) + int(FEN * SR)] for s in fen[a:a + 32]])
                e = enc.encode_batch(torch.from_numpy(lot)).squeeze(1).numpy()
                E.append(e / (np.linalg.norm(e, axis=1, keepdims=True) + 1e-9))
        return np.concatenate(E)
    except Exception as e:  # noqa: BLE001
        print(f"  empreinte vocale indisponible ({str(e)[:80]}) : critère « chant » seul, seuil strict")
        return None


def main(src, dst):
    x, sr = lire(src)
    m = mono16(x, sr)
    f0 = hauteurs(m)
    nt = tenu(f0)
    duree = len(m) / SR
    debuts = np.arange(0, max(0.0, duree - FEN), PAS)
    rms = np.array([np.sqrt(np.mean(m[int(s * SR):int((s + FEN) * SR)] ** 2) + 1e-12) for s in debuts])
    actif = rms > max(1e-3, np.percentile(rms, 30) * 1.5) if len(rms) else np.array([], bool)
    chant = np.zeros(len(debuts))
    for i, s in enumerate(debuts):
        a, b = int(s * 100), int((s + FEN) * 100)
        v = (f0[a:b] > 0).sum()
        chant[i] = nt[a:b].sum() / v if v >= 30 else 0.0
    E = empreintes(m, debuts[actif]) if actif.sum() >= 6 else None
    autre = np.zeros(len(debuts), dtype=bool)
    if E is not None:
        parole = actif.copy()
        parole[actif] = chant[actif] < 0.30                    # fenêtres de PAROLE claire → voix principale
        if parole.sum() >= 4:
            P = E[(chant[actif] < 0.30)]
            ref = P.mean(axis=0)
            ref /= np.linalg.norm(ref) + 1e-9
            sim = E @ ref
            autre[np.where(actif)[0]] = sim < 0.45
        seuil = 0.60
    else:
        autre[:] = True
        seuil = 0.80                                            # sans empreinte : seulement le chant très net
    couper = actif & autre & (chant >= seuil)
    # au moins 1 s de chant d'affilée (2 fenêtres consécutives)
    c2 = couper & (np.roll(couper, 1) | np.roll(couper, -1))
    # coupe trame par trame : seulement les trames de NOTE TENUE (élargies de 80 ms) DANS une zone de chant → une phrase
    # parlée collée au chant n'est jamais rognée
    zone = np.zeros(len(nt), dtype=bool)
    for i in np.where(c2)[0]:
        zone[int(debuts[i] * 100):int((debuts[i] + FEN) * 100)] = True
    nt_l = np.convolve(nt.astype(float), np.ones(17), mode="same") > 0
    trames = zone & nt_l
    gain = np.ones(len(m), dtype=np.float32)
    for j in np.where(trames)[0]:
        gain[j * 160:(j + 1) * 160 + 480] = 0.0
    k = int(0.08 * SR)
    if c2.any():
        gain = np.convolve(gain, np.ones(k) / k, mode="same").astype(np.float32)
    g = np.interp(np.arange(len(x)) * (SR / sr), np.arange(len(gain)), gain).astype(np.float32) if sr != SR else gain[:len(x)]
    y = (x * g[:, None] if len(g) == len(x) else x)
    with wave.open(str(dst), "wb") as w:
        w.setnchannels(x.shape[1]); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes((np.clip(y, -1, 1) * 32767).astype(np.int16).tobytes())
    sec = float((gain < 0.5).sum() / SR)
    r = {"chant_retire_s": round(sec, 1), "empreinte": E is not None, "fenetres_chant": int(c2.sum())}
    print(f"  chant retiré : {sec:.0f} s ({'empreinte vocale + notes tenues' if E is not None else 'notes tenues seules, seuil strict'}) ; "
          "la voix principale n'est jamais coupée")
    print(json.dumps(r))
    return r


if __name__ == "__main__":
    try:
        main(sys.argv[1], sys.argv[2])
    except Exception as e:  # noqa: BLE001
        import shutil
        shutil.copy(sys.argv[1], sys.argv[2])
        print(f"::warning::retrait du chant impossible ({str(e)[:100]}) : voix gardée telle quelle")
        print(json.dumps({"chant_retire_s": 0, "erreur": str(e)[:200]}))
