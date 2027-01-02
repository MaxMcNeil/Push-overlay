#!/usr/bin/env bash
# sous-2go.sh video.mp4… — limite des fichiers d'une release GitHub : 2 Go. Seules les vidéos trop grosses sont réencodées
# (débit calculé pour tenir juste en dessous, donc le moins de perte possible). L'original n'est remplacé que si le résultat est bon.
set -uo pipefail
MAX="${MAX_OCTETS:-1950000000}"; rc=0
for v in "$@"; do
  [ -f "$v" ] || continue
  s=$(stat -c %s "$v"); [ "$s" -le "$MAX" ] && { echo "✓ $(basename "$v") : $((s / 1000000)) Mo"; continue; }
  d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$v")
  ok=""; for part in 94 86; do        # 2e essai plus serré si l'encodeur a dépassé
    k=$(python3 -c "print(max(500, int($MAX * 8 * $part / 100 / $d / 1000 - 192)))")
    echo "$(basename "$v") : $((s / 1000000)) Mo, trop gros pour GitHub → réencodé à $k kb/s"
    t="${v%.mp4}.leger.mp4"
    nice -n 10 ffmpeg -nostdin -v error -y -i "$v" -map 0:v:0 -map 0:a:0 -map_metadata 0 -c:v libx264 -preset veryfast -b:v "${k}k" -maxrate "$((k * 5 / 4))k" -bufsize "$((k * 2))k" \
      -pix_fmt yuv420p -c:a copy -movflags +faststart "$t" || { rm -f "$t"; continue; }
    d2=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$t")
    if [ "$(stat -c %s "$t")" -le "$MAX" ] && python3 -c "import sys; sys.exit(abs($d - $d2) > 1)"; then mv -f "$t" "$v"; ok=1; echo "✓ $(( $(stat -c %s "$v") / 1000000 )) Mo"; break; fi
    rm -f "$t"
  done
  [ -n "$ok" ] || { echo "::warning::$(basename "$v") reste trop gros"; rc=1; }
done
exit 0
