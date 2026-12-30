#!/usr/bin/env bash
# SHORT D'UN LIVE SUR FOND VERT : même traitement que ta chaîne fond vert → Montage, AVANT le rendu du Short :
#   - fond vert remplacé par ton décor vertical (même outil, même réglages que vdo-BACKGROUND-replace-GREEN-) ;
#   - yeux bleu clair 45 % ;
#   - vitesse 1,1 (voix accélérée sans changer sa hauteur) — horaires des mots recalés (sous-titres synchrones).
# usage : plateau-short.sh <dossier du passage : video.mp4, transcript.json, meta.json>
# Pas de fond vert dans le passage → rien n'est fait. Un souci (outil, mémoire…) → passage d'origine gardé + avertissement :
# le Short sort quand même, jamais cassé.
set -uo pipefail
D="$1"
V="$D/video.mp4"
VIT="${SHORTS_VITESSE:-1.1}"
FOND="${SHORTS_FOND:-auto}"
OWNER="${OWNER:-MaxMcNeil}"
test -s "$V" || { echo "plateau-short : $V introuvable"; exit 0; }

# 1) le passage est-il filmé sur fond vert ? (part de pixels nettement verts sur 5 images)
VERT=$(python3 - "$V" <<'PY'
import subprocess, sys
import numpy as np
v = sys.argv[1]
d = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", v],
                         capture_output=True, text=True).stdout.strip() or 0)
parts = []
for k in range(5):
    t = d * (k + 0.5) / 5
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", "%.2f" % t, "-i", v, "-frames:v", "1", "-vf", "scale=90:160",
                          "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    if len(raw) == 90 * 160 * 3:
        a = np.frombuffer(raw, np.uint8).reshape(160, 90, 3).astype(int)
        r, g, b = a[..., 0], a[..., 1], a[..., 2]
        parts.append(((g > r + 40) & (g > b + 25) & (g > 60)).mean())
print("oui" if parts and float(np.median(parts)) >= 0.12 else "non")
PY
)
if [ "$VERT" != "oui" ]; then
  echo "Pas de fond vert dans ce passage : Short rendu tel quel."
  exit 0
fi

T=$(mktemp -d)
garde() { echo "::warning title=Short fond vert::$1 — Short rendu SANS décor ni yeux ni vitesse (passage d'origine)"; rm -rf "$T"; exit 0; }

# 2) outils du fond vert (dépôt public : rien à configurer)
git clone -q --depth 1 "https://github.com/$OWNER/vdo-BACKGROUND-replace-GREEN-" "$T/vdo" || garde "dépôt fond vert inaccessible"
# MediaPipe a besoin de libEGL : absente des runners GitHub → 0 % de visages (ni yeux ni peau) — installée ici
ldconfig -p | grep -q "libEGL.so.1" || sudo apt-get install -y -qq --no-install-recommends libgl1 libegl1 libgles2 libglib2.0-0 >/dev/null 2>&1 \
  || echo "::warning::libEGL non installée : yeux et peau risquent de ne pas être retouchés"
python3 -m venv "$T/venv" || garde "Python indisponible"
"$T/venv/bin/pip" install --quiet "mediapipe==1.1.1" || "$T/venv/bin/pip" install --quiet mediapipe \
  || echo "::warning::MediaPipe indisponible : yeux naturels sur ce Short"
"$T/venv/bin/python" -c "import cv2, numpy" 2>/dev/null || "$T/venv/bin/pip" install --quiet numpy opencv-contrib-python-headless \
  || garde "OpenCV indisponible"
M="$T/vdo/models"; mkdir -p "$M"
test -s "$M/face_landmarker.task" || curl -fsSL --retry 3 -o "$M/face_landmarker.task" \
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task" || true
test -s "$M/selfie_multiclass_256x256.tflite" || curl -fsSL --retry 3 -o "$M/selfie_multiclass_256x256.tflite" \
  "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite" || true

# 3) mesure du vert (même calcul que le workflow fond vert)
SRC="$V" GITHUB_OUTPUT="$T/plan.txt" "$T/venv/bin/python" "$T/vdo/scripts/beauty_plan.py" >/dev/null 2>"$T/plan.err" \
  || garde "mesure du fond vert impossible ($(tail -c 200 "$T/plan.err"))"
get() { grep "^$1=" "$T/plan.txt" | tail -1 | cut -d= -f2-; }
KEY=$(get key); FPS=$(get fps); OW=$(get out_w); OH=$(get out_h)
[ -n "$KEY" ] && [ -n "$OW" ] || garde "fond vert non mesuré"
# décor : rotation day / bibliotheque, le MÊME pour tous les Shorts et Premières de ce live (choisi ici, donc seulement s'il y a du vert)
if [ "$FOND" = auto ]; then
  FOND=$(python3 "$(dirname "${BASH_SOURCE[0]}")/rotation_fond.py" "${FOND_CLE:-run:${GITHUB_RUN_ID:-0}}") || FOND=day
fi
echo "Décor du Short : $FOND"
BG="$T/vdo/input/background-vertical.jpg"
[ "$FOND" = bibliotheque ] && [ -s "$T/vdo/input/background-bibliotheque-vertical.jpg" ] && BG="$T/vdo/input/background-bibliotheque-vertical.jpg"
[ "$OW" -gt "$OH" ] && BG="${BG/-vertical/}"

# 4) fond vert + yeux bleu clair + peau trop orange adoucie (option passée seulement si l'outil la connaît : jamais de casse)
PEAU=(); grep -q -- '"--peau"' "$T/vdo/scripts/beauty.py" && PEAU=(--peau "${SHORTS_PEAU:-garde}")
"$T/venv/bin/python" "$T/vdo/scripts/beauty.py" --src "$V" --w "$OW" --h "$OH" --fps "$FPS" --bg "$BG" --key "$KEY" \
  --skin 0 --eyes "${SHORTS_YEUX:-75}" --eye-color bleu_clair --clean-edges true --vert-interieur doux --contour fin "${PEAU[@]}" \
  --models "$M" --out "$T/k.mp4" 2>&1 | grep -v "^\s*$" | tee "$T/beaute.log" | tail -6
grep -q "visage détecté sur 0 (0 %)" "$T/beaute.log" && echo "::warning title=Yeux non retouchés::Aucun visage détecté sur ce Short ($(grep -m1 -iE "indisponible|error" "$T/beaute.log" | cut -c1-160))"
test -s "$T/k.mp4" || garde "fond vert en échec"

# 5) vitesse (image + voix, même durée) puis son d'origine remis
S=$(python3 -c "s=float('$VIT'.replace(',','.')); print('%.4f' % (s if 0.8 <= s <= 1.5 else 1.0))")
ffmpeg -v error -y -i "$T/k.mp4" -i "$V" -filter_complex "[0:v]setpts=PTS/$S[v];[1:a]atempo=$S[a]" \
  -map "[v]" -map "[a]" -r "${FPS:-30}" -c:v libx264 -preset veryfast -crf 17 -pix_fmt yuv420p \
  -c:a aac -b:a 192k -shortest -movflags +faststart "$T/out.mp4" || garde "vitesse / son en échec"
d0=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$V")
d1=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$T/out.mp4")
python3 -c "import sys; sys.exit(0 if abs($d1 - $d0 / $S) < 0.8 else 1)" || garde "durée inattendue ($d1 s au lieu de $d0/$S)"

# 6) horaires des mots / coupes / moments recalés sur la nouvelle vitesse (sous-titres et effets synchrones)
python3 - "$D" "$S" <<'PY' || garde "horaires non recalés"
import json, sys
d, s = sys.argv[1], float(sys.argv[2])
KEYS = {"t0", "t1", "t", "start", "end", "duration", "at", "final_duration"}
def sc(x, k=None):
    if isinstance(x, dict):
        return {kk: (round(v / s, 3) if kk in KEYS and isinstance(v, (int, float)) and not isinstance(v, bool) else sc(v, kk))
                for kk, v in x.items()}
    if isinstance(x, list):
        return [round(v / s, 3) if k == "cuts" and isinstance(v, (int, float)) else sc(v, k) for v in x]
    return x
for f in ("transcript.json", "meta.json"):
    p = f"{d}/{f}"
    try:
        j = json.load(open(p, encoding="utf-8"))
    except FileNotFoundError:
        continue
    if f == "meta.json":
        j = {k: (round(v / s, 3) if k in ("final_duration",) and isinstance(v, (int, float)) else v) for k, v in j.items()}
        j["plateau"] = {"fond": "décor vertical", "yeux": "bleu clair", "vitesse": s}
    else:
        j = sc(j)
    json.dump(j, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
PY
cp "$T/out.mp4" "$V"
echo "✓ Short sur fond vert : décor, yeux bleu clair, vitesse ×$S"
rm -rf "$T"
