#!/usr/bin/env python3
"""Flux podcast (RSS) — Spotify, Apple Podcasts, Deezer, Amazon Music, Podcast Addict… lisent ce flux tout seuls.

Appelé à la fin du workflow 🎙️ Podcast :  flux.py <dossier output/podcast> <langue> <url du mp3> <taille mp3 en octets> <dossier gh-pages>

- Une émission par chaîne : podcast/fr/feed.xml (Le Journal du NON), podcast/ar/feed.xml (Gulf Think-Tank).
- Chaque épisode : titre, description + chapitres horodatés (Spotify les rend cliquables), durée, pochette.
- Pochette 3000×3000 (exigence Apple) créée une fois depuis le logo de la chaîne.
- E-mail du propriétaire (exigé par Spotify et Apple pour vérifier l'émission) : variable PODCAST_EMAIL du dépôt.
"""
import html
import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from email.utils import format_datetime

SITE = os.getenv("PODCAST_SITE", "https://maxmcneil.github.io/Push-overlay")
EMISSIONS = {
    "fr": {"titre": "Le Journal du NON — le podcast", "auteur": "Le Journal du NON", "langue": "fr",
           "categorie": ("News", "Politics"), "lien": "",
           "description": "Les grands dossiers du Journal du NON : ce qu'on ne vous dit pas, les faits, les chiffres, "
                          "l'histoire de comment on en est arrivé là — et à qui ça profite. Sans langue de bois."},
    "ar": {"titre": "Gulf Think-Tank — بودكاست", "auteur": "Gulf Think-Tank", "langue": "ar",
           "categorie": ("News", "Politics"), "lien": "",
           "description": "ملفات كبرى عن الخليج والعالم: ما لا يُقال، الوقائع والأرقام، وكيف وصلنا إلى هنا."},
}


def e(s):
    return html.escape(str(s or ""), quote=True)


def hms(t):
    t = int(t)
    return f"{t // 3600}:{t % 3600 // 60:02d}:{t % 60:02d}" if t >= 3600 else f"{t // 60:02d}:{t % 60:02d}"


def pochette(lg, racine, dest):
    if os.path.exists(dest):
        return
    from PIL import Image, ImageDraw, ImageFont
    W = 3000
    im = Image.new("RGB", (W, W), (11, 20, 38))
    d = ImageDraw.Draw(im)
    for i, c in enumerate([(31, 79, 209), (244, 241, 234), (214, 31, 44)]):          # bande tricolore en bas
        d.rectangle([i * W // 3, W - 90, (i + 1) * W // 3, W], fill=c)
    logo = Image.open(os.path.join(racine, "chaines", lg, "logo.png")).convert("RGBA").resize((1700, 1700))
    im.paste(logo, ((W - 1700) // 2, 330), logo)
    try:
        f = ImageFont.truetype("/usr/share/fonts/truetype/noto/NotoSans-Black.ttf", 300)
    except OSError:
        f = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 280)
    t = "PODCAST"
    d.text(((W - d.textlength(t, font=f)) / 2, 2180), t, font=f, fill=(226, 177, 60))
    im.save(dest, quality=90)


def main():
    out, lg, url, taille, pages = sys.argv[1:6]
    lg = lg if lg in EMISSIONS else "fr"
    E = dict(EMISSIONS[lg])
    E["lien"] = E["lien"] or f"{SITE}/podcast/{lg}/feed.xml"
    racine = os.getcwd()
    rep = os.path.join(pages, "podcast", lg)
    os.makedirs(rep, exist_ok=True)
    pochette(lg, racine, os.path.join(rep, "pochette.jpg"))

    fiche = json.load(open(os.path.join(out, "podcast-fiche.json"), encoding="utf-8"))
    duree = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0",
                                  os.path.join(out, "podcast.mp3")], capture_output=True, text=True).stdout.strip() or 0)
    chap = "\n".join(f"{hms(c['t'])} {c['titre']}" for c in fiche.get("chapitres", []))
    desc = (fiche.get("description") or "").strip()
    desc = desc.split("\n\n#")[0].strip()          # les hashtags YouTube n'ont rien à faire sur Spotify
    corps = desc + ("\n\nChapitres :\n" + chap if chap else "")

    etat_f = os.path.join(rep, "episodes.json")
    episodes = json.load(open(etat_f, encoding="utf-8")) if os.path.exists(etat_f) else []
    guid = os.path.basename(url)
    episodes = [x for x in episodes if x["guid"] != guid]
    episodes.insert(0, {"guid": guid, "titre": fiche.get("titre") or "Épisode", "description": corps, "url": url,
                        "taille": int(taille), "duree": int(duree),
                        "date": format_datetime(datetime.now(timezone.utc))})
    json.dump(episodes, open(etat_f, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    mail = os.getenv("PODCAST_EMAIL", "").strip()
    cat, sous = E["categorie"]
    items = "".join(f"""
  <item>
    <title>{e(x['titre'])}</title>
    <description><![CDATA[{x['description'].replace(']]>', ']] >').replace(chr(10), '<br>')}]]></description>
    <itunes:summary>{e(x['description'])}</itunes:summary>
    <enclosure url="{e(x['url'])}" length="{x['taille']}" type="audio/mpeg"/>
    <guid isPermaLink="false">{e(x['guid'])}</guid>
    <pubDate>{x['date']}</pubDate>
    <itunes:duration>{x['duree']}</itunes:duration>
    <itunes:explicit>false</itunes:explicit>
    <itunes:episodeType>full</itunes:episodeType>
  </item>""" for x in episodes)
    xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>{e(E['titre'])}</title>
  <link>{e(E['lien'])}</link>
  <atom:link href="{SITE}/podcast/{lg}/feed.xml" rel="self" type="application/rss+xml"/>
  <language>{E['langue']}</language>
  <description>{e(E['description'])}</description>
  <itunes:summary>{e(E['description'])}</itunes:summary>
  <itunes:author>{e(E['auteur'])}</itunes:author>
  <itunes:owner><itunes:name>{e(E['auteur'])}</itunes:name>{f'<itunes:email>{e(mail)}</itunes:email>' if mail else ''}</itunes:owner>
  <itunes:image href="{SITE}/podcast/{lg}/pochette.jpg"/>
  <image><url>{SITE}/podcast/{lg}/pochette.jpg</url><title>{e(E['titre'])}</title><link>{e(E['lien'])}</link></image>
  <itunes:category text="{cat}"><itunes:category text="{sous}"/></itunes:category>
  <itunes:explicit>false</itunes:explicit>
  <itunes:type>episodic</itunes:type>{items}
</channel>
</rss>
"""
    open(os.path.join(rep, "feed.xml"), "w", encoding="utf-8").write(xml)
    if not mail:
        print("::warning::Variable PODCAST_EMAIL absente : Spotify et Apple ne pourront pas vérifier que l'émission est à toi.")
    print(f"Flux {lg} : {len(episodes)} épisode(s) — {SITE}/podcast/{lg}/feed.xml")


if __name__ == "__main__":
    main()
