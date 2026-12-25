#!/usr/bin/env bash
# scripts/lib/rogner-extraits.sh <dossier> — EXTRAITS de la vidéo commentée rognés au début et à la fin de la PAROLE.
# Constaté le 25/12/2026 : des extraits finissaient (ou commençaient) par plusieurs secondes sans parole → un « trou »
# entre la fin de l'extrait et ta voix qui reprend. Chaque extrait garde 0,15 s avant le premier son de parole et 0,30 s
# après le dernier (jamais un mot coupé). Mesure par tranches de 50 ms sur la bande de la voix (vent, musique grave ignorés),
# seuil calé sur l'extrait lui-même. Garde-fous : rien n'est touché si moins de 0,4 s à gagner ou si plus de la moitié devait
# sauter (mesure douteuse). Jamais bloquant. Désactiver : ROGNER_EXTRAITS=non.
d="${1:?dossier}"
[ "${ROGNER_EXTRAITS:-oui}" = non ] && { echo "extraits : non rognés (ROGNER_EXTRAITS=non)"; exit 0; }
shopt -s nullglob nocaseglob
for f in "$d"/*.mp4 "$d"/*.mov "$d"/*.mkv "$d"/*.webm "$d"/*.m4v; do
  D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f" 2>/dev/null); [ -n "$D" ] || continue
  ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$f" 2>/dev/null | grep -q . || continue
  bornes=$(ffmpeg -nostdin -v error -i "$f" -vn -af "highpass=f=200,highpass=f=200,lowpass=f=4500,aresample=16000,asetnsamples=800,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-" -f null - 2>/dev/null \
    | awk 'BEGIN { n=0 } /pts_time/ { for (i=1;i<=NF;i++) if ($i ~ /^pts_time:/) { split($i,x,":"); t=x[2] } } /RMS_level/ { split($0,y,"="); v=(y[2] ~ /inf|nan/) ? -120 : y[2]+0; if (v<-120) v=-120; T[n]=t; V[n]=v; n++ }
      END { if (n < 10) exit; for (i=0;i<n;i++) S[i]=V[i]; m=n; for (i=0;i<m;i++) for (j=i+1;j<m;j++) if (S[j]<S[i]) { w=S[i]; S[i]=S[j]; S[j]=w }
        th = S[int(n*0.70)] - 22; if (th < S[int(n*0.05)] + 6) th = S[int(n*0.05)] + 6
        a=-1; b=-1; for (i=0;i<n;i++) if (V[i] >= th) { if (a<0) a=T[i]; b=T[i]+0.05 }
        if (a >= 0) printf "%.3f %.3f\n", a, b }')
  [ -n "$bornes" ] || continue
  set -- $bornes
  a=$(awk -v a="$1" 'BEGIN{a-=0.15; if(a<0)a=0; printf "%.3f", a}'); b=$(awk -v b="$2" -v D="$D" 'BEGIN{b+=0.30; if(b>D)b=D; printf "%.3f", b}')
  if awk -v a="$a" -v b="$b" -v D="$D" 'BEGIN{exit !((a + (D-b)) >= 0.4 && (b-a) >= D*0.5)}'; then
    tmp="${f%.*}.rogne.mp4"
    if ffmpeg -nostdin -y -v error -ss "$a" -to "$b" -i "$f" -map '0:v:0?' -map '0:a:0?' -c:v libx264 -preset veryfast -crf 20 -pix_fmt yuv420p -c:a aac -b:a 160k -movflags +faststart "$tmp" && [ -s "$tmp" ]; then
      mv "$tmp" "$f"; echo "✂ $(basename "$f") : silences retirés (début $(printf '%.1f' "$a") s, fin $(awk -v D="$D" -v b="$b" 'BEGIN{printf "%.1f", D-b}') s)"
    else rm -f "$tmp"; fi
  fi
done
exit 0
