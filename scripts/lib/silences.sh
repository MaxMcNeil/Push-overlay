#!/usr/bin/env bash
# scripts/lib/silences.sh <fichier.wav> — TES SILENCES raccourcis, EN PLACE, avant toute transcription (tout reste synchronisé).
# Toute pause de plus de 0,45 s est ramenée à 0,45 s (les respirations normales ne sont pas touchées), dont celle qui suit
# « اسمعوا / écoutez » et celle qui suit chaque extrait : l'extrait arrive tout de suite, et tu reprends tout de suite après.
# DÉTECTION SUR UNE COPIE NETTOYÉE (25/12/2026) : le VENT (enregistrement dehors), la clim, la rue ou un micro collé à la bouche
# remplissaient tes silences de bruit grave → ils n'étaient plus vus comme des silences et restaient dans le montage. Les
# silences sont donc repérés sur une copie filtrée (graves du vent coupés, souffle retiré), puis coupés dans TON fichier.
# Seuil calé sur ta voix (volume moyen − 20 dB de la copie nettoyée, entre −55 et −28 dB), jamais une valeur fixe.
# Garde-fou : si plus de 45 % du fichier devait sauter (seuil mal calé = paroles coupées), le fichier d'origine est gardé.
# Jamais bloquant. Désactiver : SILENCES=non (ou FACELESS_SILENCES=non).
f="${1:?fichier audio}"
[ "${SILENCES:-${FACELESS_SILENCES:-oui}}" = non ] && { echo "silences : gardés tels quels (SILENCES=non)"; exit 0; }
[ -s "$f" ] || exit 0
GARDE=0.45
# voix gardée ; vent / grondements coupés net (3 filtres en cascade = pente raide sous 200 Hz), souffle retiré
NET="highpass=f=200,highpass=f=200,highpass=f=200,lowpass=f=5000,afftdn=nr=18:nf=-45"
# NIVEAUX : une mesure (RMS) par tranche de 50 ms sur la copie nettoyée — un silence = des tranches calmes d'affilée
# (une mesure moyenne, pas échantillon par échantillon : les rafales de vent ne cassent plus un silence)
D0=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f")
niv=$(mktemp)
ffmpeg -nostdin -v error -i "$f" -af "$NET,aresample=16000,asetnsamples=800,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-" -f null - 2>/dev/null \
  | awk '/pts_time/ { for (i=1;i<=NF;i++) if ($i ~ /^pts_time:/) { split($i,x,":"); t=x[2] } } /RMS_level/ { split($0,y,"="); v=(y[2] ~ /inf|nan/) ? -120 : y[2]+0; if (v < -120) v=-120; print t, v }' > "$niv"
# SEUIL ADAPTATIF : fond (10 % des tranches les plus calmes) et voix (70e centile) ; seuil au tiers entre les deux, au moins
# 6 dB au-dessus du fond : vent fort ou pièce calme, il suit toujours TON enregistrement
TH=$(awk '{print $2}' "$niv" | sort -n | awk '{a[n++]=$1} END { if (n < 20) { print -40; exit }
  fond=a[int(n*0.10)]; voix=a[int(n*0.70)]; t=fond+(voix-fond)*0.35; if (t<fond+6) t=fond+6; if (t<-55) t=-55; if (t>-25) t=-25; printf "%.1f", t }')
# chaque silence plus long que GARDE : on garde GARDE/2 au début et GARDE/2 à la fin, on retire le milieu
expr=$(awk -v th="$TH" -v g="$GARDE" -v D="$D0" '
  function fin(e) { if (s >= 0 && e - s > g) { a = s + g/2; b = e - g/2; if (s < 0.06) a = 0; n++; out = out (n>1?"+":"") "between(t," sprintf("%.3f",a) "," sprintf("%.3f",b) ")" } s = -1 }
  BEGIN { s = -1 }
  { if ($2 < th) { if (s < 0) s = $1 } else fin($1); last = $1 }
  END { fin(D); print out }' "$niv")
rm -f "$niv"
# BRUITS SANS PAROLE (chaise, claquements, souris, porte, moto…) : assez forts pour passer le seuil de volume ci-dessus,
# un détecteur de voix les repère ; on garde 0,15 s après ta phrase et 0,2 s avant la reprise
voix=$(python3 "$(dirname "$0")/parole.py" "$f" | python3 -c 'import json,sys
print("+".join(f"between(t,{a+0.15:.3f},{b-0.2:.3f})" for a,b in json.load(sys.stdin)))' 2>/dev/null)
if [ -n "$voix" ]; then expr="${expr:+$expr+}$voix"; fi
tmp="${f%.*}.court.wav"
if [ -z "$expr" ]; then echo "silences : aucune pause longue (seuil ${TH} dB)"; exit 0; fi
script=$(mktemp); printf "aselect='not(%s)',asetpts=N/SR/TB" "$expr" > "$script"
if ffmpeg -nostdin -y -v error -i "$f" -filter_script:a "$script" -c:a pcm_s16le "$tmp" && [ -s "$tmp" ]; then
  D1=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$tmp")
  if awk -v a="$D0" -v b="$D1" 'BEGIN{exit !(b >= a*0.55)}'; then
    mv "$tmp" "$f"; echo "✂ silences raccourcis : $(printf '%.0f' "$D0") s → $(printf '%.0f' "$D1") s (seuil ${TH} dB, détection sur copie nettoyée : vent et souffle ignorés)"
  else rm -f "$tmp"; echo "::warning::silences : trop de voix aurait été retirée ($D0 → $D1 s) — fichier gardé tel quel"; fi
else rm -f "$tmp"; echo "silences : traitement impossible — fichier gardé tel quel"; fi
rm -f "$script"
exit 0
