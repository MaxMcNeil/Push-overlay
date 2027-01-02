#!/usr/bin/env bash
# prendre-collage.sh <dossier collage> <dossier sortie> — remplace la vidéo mise à l'abri par la version avec collage SEULEMENT si
# chaque fichier est lisible jusqu'au bout et plus long que l'original. Tout ou rien (les chapitres suivent la vidéo). Jamais bloquant.
set -uo pipefail
C="$1"; S="$2"
duree() { ffprobe -v error -show_entries format=duration -of csv=p=0 "$1" 2>/dev/null; }
# les 5 dernières secondes se décodent vraiment, image par image, sans une seule erreur (un fichier coupé annonce quand même sa durée)
entiere() {
  local e n; e=$(ffmpeg -nostdin -v error -sseof -5 -i "$1" -map 0:v:0 -f null - 2>&1) || return 1
  n=$(ffmpeg -nostdin -v error -sseof -5 -i "$1" -map 0:v:0 -vf scale=16:16 -f rawvideo -pix_fmt gray - 2>/dev/null | wc -c)
  [ -z "$e" ] && [ "$n" -ge $((256 * 100)) ]
}
ls "$C"/explainer-*.mp4 >/dev/null 2>&1 || { echo "Pas de version avec collage : vidéo mise à l'abri utilisée."; exit 0; }
for v in "$S"/explainer-*.mp4; do
  c="$C/$(basename "$v")"; a=$(duree "$v"); b=$(duree "$c")
  python3 -c "import sys; a,b=float('${a:-0}' or 0),float('${b:-0}' or 0); sys.exit(0 if a>0 and a-0.3<=b<=a+20 else 1)" \
    && entiere "$c" \
    || { echo "::warning::version avec collage incomplète ($(basename "$v")) : vidéo mise à l'abri utilisée."; exit 0; }
done
cp -f "$C"/* "$S"/ && echo "✓ version avec collage utilisée"
exit 0
