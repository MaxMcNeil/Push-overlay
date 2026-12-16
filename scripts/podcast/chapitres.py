#!/usr/bin/env python3
"""🎙️ Podcast — chapitres CALÉS SUR TA VRAIE VOIX (pas sur une estimation) + fichiers de publication.

Le script (OSINT-teleprompter-, style podcast) donne les titres et le texte de chaque chapitre ; ta voix est transcrite
(faster-whisper « tiny », rapide, mots horodatés) et le DÉBUT de chaque chapitre est retrouvé dans ce que tu as
vraiment dit (fenêtre autour de la position attendue). Un chapitre introuvable (passage sauté, improvisé) est placé
par interpolation entre ses voisins retrouvés. Les temps tiennent compte de la vitesse de la vidéo finale (1.1).

Entrées : input/voice.wav, input/script/script_annote.md (facultatif), input/script/description.txt (facultatif)
Env     : VITESSE (1 ou 1.1), LANGUE (fr, ar, en, it…), CHAINE (nom affiché dans le MP3), TITRE
Sorties : output/podcast/chapitres-youtube.txt, description-youtube.txt, mp3-meta.txt (chapitres du MP3), transcript.json
"""
import json
import os
import re
import subprocess
import sys
import unicodedata
from difflib import SequenceMatcher

OUT = "output/podcast"
INTERNES = {"hook", "citation", "accueil et programme", "accueil", "ouverture", "programme"}


def norm(s):
    s = unicodedata.normalize("NFKD", s.lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.findall(r"[a-z0-9؀-ۿ]+", s)


def hms(t):
    t = int(round(t))
    h, m, s = t // 3600, t % 3600 // 60, t % 60
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m:02d}:{s:02d}"


def sections(path):
    try:
        txt = open(path, encoding="utf-8").read()
    except OSError:
        return []
    out = []
    for bloc in re.split(r"\n(?=## )", txt):
        if not bloc.startswith("## "):
            continue
        titre, _, corps = bloc.partition("\n")
        corps = re.sub(r"\[F\d+\]|[🎬📼⏹▶].*?$|^>.*$", " ", corps, flags=re.M)
        out.append({"titre": titre[3:].strip(), "mots": norm(corps)})
    return out


def transcrire(wav, langue):
    cache = f"{OUT}/transcript.json"
    if os.path.exists(cache):
        return json.load(open(cache))
    from faster_whisper import WhisperModel
    m = WhisperModel(os.getenv("WHISPER_MODELE", "tiny"), device="cpu", compute_type="int8", cpu_threads=os.cpu_count() or 4)
    segs, info = m.transcribe(wav, language=(langue or None), word_timestamps=True, vad_filter=True, beam_size=1)
    mots = []
    for s in segs:
        for w in s.words or []:
            for t in norm(w.word):
                mots.append([round(w.start, 2), t])
    json.dump(mots, open(cache, "w"))
    return mots


def caler(secs, mots, duree):
    """Retourne la liste des temps de début (secondes, voix d'origine) de chaque section, croissante."""
    total = sum(len(s["mots"]) for s in secs) or 1
    toks = [w for _, w in mots]
    n = len(toks)
    temps, cumul = [], 0
    for s in secs:
        est = duree * cumul / total
        cumul += len(s["mots"])
        anc = s["mots"][:12]
        best, bj = 0.0, None
        if len(anc) >= 4 and n:
            fen = max(180.0, duree * 0.12)
            lo = next((i for i, (t, _) in enumerate(mots) if t >= est - fen), 0)
            hi = next((i for i, (t, _) in enumerate(mots) if t > est + fen), n)
            for j in range(lo, max(lo, hi - 3)):
                if toks[j] not in anc[:4] and toks[j] != anc[0]:      # filtre rapide : un des 4 premiers mots
                    continue
                r = SequenceMatcher(None, anc, toks[j:j + len(anc) + 3], autojunk=False).ratio()
                if r > best:
                    best, bj = r, j
        temps.append([mots[bj][0] if bj is not None and best >= 0.5 else None, est, round(best, 2)])
    # interpolation des sections non retrouvées entre voisins retrouvés (sinon estimation proportionnelle)
    trouves = [(i, t[0]) for i, t in enumerate(temps) if t[0] is not None]
    res = []
    for i, (t, est, sc) in enumerate(temps):
        if t is None:
            av = max((x for x in trouves if x[0] < i), default=None, key=lambda x: x[0])
            ap = min((x for x in trouves if x[0] > i), default=None, key=lambda x: x[0])
            if av and ap:
                ea, eb = temps[av[0]][1], temps[ap[0]][1]
                t = av[1] + (ap[1] - av[1]) * ((est - ea) / (eb - ea) if eb > ea else 0.5)
            elif av:
                t = av[1] + (est - temps[av[0]][1])
            elif ap:
                t = max(0.0, ap[1] - (temps[ap[0]][1] - est))
            else:
                t = est
        res.append((t, sc))
    for i in range(1, len(res)):                              # toujours croissant
        if res[i][0] <= res[i - 1][0]:
            res[i] = (res[i - 1][0] + 1, res[i][1])
    return res


def fiche_script():
    """Titre, description, mots-clés et hashtags écrits avec le script (description.txt d'OSINT-teleprompter-)."""
    try:
        d = open("input/script/description.txt", encoding="utf-8").read()
    except OSError:
        return {}
    titres = re.search(r"=== TITRES[^\n]*===\s*\n([\s\S]*?)\n\s*===", d)
    titre = next((x.strip() for x in (titres.group(1).splitlines() if titres else []) if x.strip()), "")
    corps = re.split(r"=== DESCRIPTION[^\n]*===\s*\n", d)[-1] if "=== DESCRIPTION" in d else d
    lignes = corps.strip().split("\n")
    tags, hashtags, garde = [], [], []
    for l in lignes:
        if re.match(r"^\s*#\w", l):
            hashtags += re.findall(r"#[\w\u0600-\u06ff]+", l)
        elif l.count(",") >= 5 and not re.search(r"[.!?]\s*$", l.strip()):
            tags += [x.strip() for x in l.split(",") if x.strip()]
        elif re.match(r"^\d{1,2}:\d{2}(?::\d{2})? ", l):
            continue                      # chapitres estimés : remplacés par les vrais
        else:
            garde.append(l)
    desc = re.sub(r"\n{3,}", "\n\n", "\n".join(garde)).strip()
    desc = re.sub(r"^(Dans ce live|In this live|In questa diretta)\s*:", lambda m: {"Dans ce live": "Dans cet épisode",
                  "In this live": "In this episode", "In questa diretta": "In questo episodio"}[m.group(1)] + " :", desc, flags=re.M)
    return {"titre": titre[:100], "description": desc[:4500], "tags": tags[:30], "hashtags": hashtags[:15]}


def main():
    os.makedirs(OUT, exist_ok=True)
    v = float(os.getenv("VITESSE", "1") or 1)
    duree = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", "input/voice.wav"],
                                 capture_output=True, text=True).stdout.strip() or 0)
    secs = sections("input/script/script_annote.md")
    chap = []
    if secs:
        mots = transcrire("input/voice.wav", os.getenv("LANGUE", ""))
        print(f"   transcription : {len(mots)} mots")
        cal = caler(secs, mots, duree)
        ok = sum(1 for _, sc in cal if sc >= 0.5)
        print(f"   chapitres retrouvés dans ta voix : {ok}/{len(secs)} (les autres placés entre leurs voisins)")
        intro = os.getenv("INTRO", "Introduction")
        for s, (t, sc) in zip(secs, cal):
            titre = s["titre"]
            if titre.lower() in INTERNES or not chap:
                if not chap:
                    chap.append([0.0, intro])
                continue
            if titre.lower() == chap[-1][1].lower():
                continue
            if any(titre.lower() == c[1].lower() for c in chap):
                titre = {"fr": "Le mot de la fin", "it": "L'ultima parola", "en": "Final word"}.get(os.getenv("LANGUE", "fr"), titre)
            chap.append([t / v, titre])
    fin = duree / v
    # YouTube : 1er à 0:00, chaque chapitre ≥ 10 s (sinon fusionné), au moins 3 chapitres
    propre = []
    for t, ti in chap:
        if propre and t - propre[-1][0] < 10:
            continue
        if fin - t < 10:
            continue
        propre.append([t, ti])
    if propre:
        propre[0][0] = 0.0
    lignes = [f"{hms(t)} {ti}" for t, ti in propre] if len(propre) >= 3 else []
    open(f"{OUT}/chapitres-youtube.txt", "w", encoding="utf-8").write("\n".join(lignes) + ("\n" if lignes else ""))
    print("\n".join(lignes) or "   (moins de 3 chapitres : pas de chapitres YouTube)")
    # description : bloc de chapitres estimé remplacé par le vrai
    try:
        d = open("input/script/description.txt", encoding="utf-8").read()
        bloc = re.compile(r"(?:^\d{1,2}:\d{2}(?::\d{2})? .*\n?)+", re.M)
        d = bloc.sub(("\n".join(lignes) + "\n") if lignes else "", d, count=1) if bloc.search(d) else (d.rstrip() + "\n\n" + "\n".join(lignes) + "\n")
        open(f"{OUT}/description-youtube.txt", "w", encoding="utf-8").write(d)
    except OSError:
        pass
    # fiche pour le MONTAGE (Montage LV final la reprend : titre, description, mots-clés, et ces chapitres replacés sur la
    # vidéo finale, inserts et animations compris) — temps = vidéo d'entrée du montage (déjà à la vitesse finale)
    fiche = fiche_script()
    fiche["chapitres"] = [{"t": round(t, 2), "titre": ti} for t, ti in propre]
    json.dump(fiche, open(f"{OUT}/podcast-fiche.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    # métadonnées du MP3 (titre, chaîne, chapitres lisibles dans les lecteurs de podcast)
    esc = lambda s: re.sub(r"([=;#\\\n])", r"\\\1", s)
    m = [";FFMETADATA1", f"title={esc(os.getenv('TITRE', '') or 'Podcast')}", f"artist={esc(os.getenv('CHAINE', ''))}",
         f"album={esc(os.getenv('CHAINE', ''))} — podcast", "genre=Podcast"]
    for i, (t, ti) in enumerate(propre):
        fin_c = propre[i + 1][0] if i + 1 < len(propre) else fin
        m += ["[CHAPTER]", "TIMEBASE=1/1000", f"START={int(t * 1000)}", f"END={int(fin_c * 1000)}", f"title={esc(ti)}"]
    open(f"{OUT}/mp3-meta.txt", "w", encoding="utf-8").write("\n".join(m) + "\n")


if __name__ == "__main__":
    sys.exit(main())
