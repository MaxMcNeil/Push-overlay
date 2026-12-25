#!/usr/bin/env bash
# scripts/lib/silences.sh <fichier.wav> — TES SILENCES raccourcis, EN PLACE, avant toute transcription (tout reste synchronisé).
# Toute pause de plus de 0,45 s est ramenée à 0,45 s (les respirations normales ne sont pas touchées), dont celle qui suit
# « اسمعوا / écoutez » : l'extrait arrive tout de suite. Seuil calé sur TA voix (volume moyen − 20 dB, entre −55 et −30 dB),
# jamais une valeur fixe : bruit de pièce, souris, porte, voiture restent des silences. Garde-fou : si plus de 45 % du fichier
# devait sauter (seuil mal calé = paroles coupées), le fichier d'origine est gardé. Jamais bloquant.
# Désactiver : SILENCES=non (ou FACELESS_SILENCES=non).
f="${1:?fichier audio}"
[ "${SILENCES:-${FACELESS_SILENCES:-oui}}" = non ] && { echo "silences : gardés tels quels (SILENCES=non)"; exit 0; }
[ -s "$f" ] || exit 0
MEAN=$(ffmpeg -nostdin -v info -i "$f" -af volumedetect -f null - 2>&1 | grep -oE 'mean_volume: -?[0-9.]+' | awk '{print $2}')
TH=$(awk -v m="${MEAN:--30}" 'BEGIN{t=m-20; if(t<-55)t=-55; if(t>-30)t=-30; printf "%.0f", t}')
D0=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f")
tmp="${f%.*}.court.wav"
if ffmpeg -nostdin -y -v error -i "$f" -af "silenceremove=stop_periods=-1:stop_duration=0.45:stop_threshold=${TH}dB:stop_silence=0:detection=rms:window=0.03" \
     -c:a pcm_s16le "$tmp" && [ -s "$tmp" ]; then
  D1=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$tmp")
  if awk -v a="$D0" -v b="$D1" 'BEGIN{exit !(b >= a*0.55)}'; then
    mv "$tmp" "$f"; echo "✂ silences raccourcis : $(printf '%.0f' "$D0") s → $(printf '%.0f' "$D1") s (seuil ${TH} dB)"
  else rm -f "$tmp"; echo "::warning::silences : trop de voix aurait été retirée ($D0 → $D1 s) — fichier gardé tel quel"; fi
else rm -f "$tmp"; echo "silences : traitement impossible — fichier gardé tel quel"; fi
exit 0
