#!/data/data/com.termux/files/usr/bin/bash
# 🎙 COMMENTAIRE D'UNE VIDÉO — lancé TOUT SEUL par le Prompteur quand tu as lu ton script « commentaire » jusqu'au bout.
#   1) attend la fin de ton enregistrement (caméra du téléphone : le fichier le plus récent qui ne grossit plus) ;
#   2) regarde s'il y a du fond vert derrière toi (quelques images, sans IA) ;
#   3) l'envoie dans Google Drive → « montage-joints », sous un nom « moi-commentaire-… » (là où est déjà la vidéo commentée) ;
#   4) lance le bon traitement : fond vert → « replace-background-beauty », sinon → « yeux-sans-fond-vert », avec la chaîne
#      enchaînée « Montage LV final » en mode « commentaire d'une vidéo » (la vidéo commentée est reprise toute seule).
# À la main (même effet) : bash <(curl -fsSL https://raw.githubusercontent.com/MaxMcNeil/Push-overlay/main/scripts/termux/commentaire.sh)
# Journal : ~/commentaire.log ; notification à chaque étape si Termux:API est installé.
set -uo pipefail
DEBUT="${1:-0}"            # heure (secondes) où tu as chargé le script dans le Prompteur : seules les vidéos tournées après comptent
JOINTS="montage-joints"; VDO="MaxMcNeil/vdo-BACKGROUND-replace-GREEN-"
notif() { echo "$(date +%H:%M:%S) $1"; command -v termux-notification >/dev/null && termux-notification --id commentaire --title "🎙 Commentaire" --content "$1" >/dev/null 2>&1 || true; }
for o in rclone gh ffmpeg; do command -v "$o" >/dev/null || pkg install -y "$o" >/dev/null 2>&1; done
gh auth status >/dev/null 2>&1 || { notif "✗ gh non connecté dans Termux : « gh auth login » une fois, puis relance la ligne du journal"; exit 1; }
[ -d ~/storage/shared ] || { termux-setup-storage; notif "✗ Autorise l'accès aux fichiers (fenêtre Android), puis relance"; exit 1; }
REMOTE=$(rclone listremotes 2>/dev/null | grep -m1 -x 'gdrive:' || rclone listremotes 2>/dev/null | head -1); REMOTE="${REMOTE%:}"
[ -n "$REMOTE" ] || { notif "✗ Google Drive non relié à Termux (rclone config)"; exit 1; }

dernier() {   # la vidéo la plus récente de l'appareil photo (plus de 5 Mo), tournée après le chargement du script
  find ~/storage/shared/DCIM ~/storage/shared/Movies -maxdepth 3 -type f -iregex '.*\.\(mp4\|mov\|mkv\|webm\|3gp\)' \
       -size +5M -newermt "@$(( DEBUT > 0 ? DEBUT - 300 : 0 ))" -printf '%T@ %p\n' 2>/dev/null | sort -rn | head -1 | cut -d' ' -f2-
}
notif "Script lu jusqu'au bout : j'attends la fin de ton enregistrement…"
F=""; t0=$(date +%s)
while :; do
  F=$(dernier)
  if [ -n "$F" ]; then
    a=$(stat -c %s "$F"); sleep 20; b=$(stat -c %s "$F" 2>/dev/null || echo 0)
    age=$(( $(date +%s) - $(stat -c %Y "$F" 2>/dev/null || echo 0) ))
    [ "$a" = "$b" ] && [ "$age" -ge 15 ] && break          # le fichier ne grossit plus : l'enregistrement est arrêté
  else
    sleep 20
  fi
  [ $(( $(date +%s) - t0 )) -lt 2700 ] || { notif "✗ Aucun enregistrement terminé en 45 min. Arrête l'enregistrement puis relance : bash ~/.commentaire.sh $DEBUT"; exit 1; }
done
notif "Enregistrement trouvé : $(basename "$F") ($(du -h "$F" | cut -f1))"

# fond vert ? 5 images réduites à 32×18 : part des pixels franchement verts
dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$F" 2>/dev/null | cut -d. -f1); dur=${dur:-60}
vert=0; tot=0
for pc in 10 30 50 70 90; do
  r=$(ffmpeg -loglevel error -ss $(( dur * pc / 100 )) -i "$F" -frames:v 1 -vf scale=32:18 -f rawvideo -pix_fmt rgb24 - 2>/dev/null \
      | od -An -tu1 -v | awk '{for(i=1;i<=NF;i++)a[n++]=$i} END{v=0;t=0;for(i=0;i+2<n;i+=3){r=a[i];g=a[i+1];b=a[i+2];t++;if(g>70&&g>r+25&&g>b+25)v++}print v" "t}')
  vert=$(( vert + ${r% *} )); tot=$(( tot + ${r#* } ))
done
pct=$(( tot > 0 ? vert * 100 / tot : 0 ))
if [ "$pct" -ge 10 ]; then WF=replace-background-beauty.yml; QUOI="fond vert ($pct % de vert) → retrait du fond + yeux"
else WF=yeux-sans-fond-vert.yml; QUOI="pas de fond vert ($pct %) → yeux seulement"; fi
notif "$QUOI"

N="moi-commentaire-$(date +%Y%m%d-%H%M).$(echo "${F##*.}" | tr 'A-Z' 'a-z')"
notif "Envoi dans Google Drive → $JOINTS/$N …"
rclone mkdir "$REMOTE:$JOINTS" 2>/dev/null || true
ok=0
for i in 1 2 3; do
  rclone copyto "$F" "$REMOTE:$JOINTS/$N" --retries 5 --low-level-retries 20 --drive-chunk-size 64M -q && { ok=1; break; }
  sleep 30
done
[ "$ok" = 1 ] || { notif "✗ Envoi Drive interrompu (réseau ?) : relance bash ~/.commentaire.sh $DEBUT"; exit 1; }

# source vide = « ta vidéo moi… la plus récente de montage-joints » : exactement celle-ci
for i in 1 2 3; do
  # « les deux » : ta vidéo du téléphone est verticale → une version HORIZONTALE est montée aussi, et c'est elle qui part en
  # Première au meilleur créneau (miniature 16:9 avec ton visage, titre, description, tags et hashtags optimisés) ; la verticale
  # part en direct sur la chaîne de sa langue (publication automatique de liveYOUTUBE-AUTO, comme pour tes autres montages)
  if gh workflow run "$WF" -R "$VDO" -f enchainer=true -f chaine_mode="commentaire d'une vidéo" -f chaine_format="les deux"; then
    notif "✓ Montage lancé ($QUOI → Montage commentaire → Première + miniature + fiche YouTube). Rien d'autre à faire."
    echo "Suivi : https://github.com/$VDO/actions/workflows/$WF"
    exit 0
  fi
  sleep 15
done
notif "✗ Workflow non lancé : lance « $WF » à la main (Chaîne : oui, mode = commentaire d'une vidéo). Ta vidéo est dans Drive/$JOINTS/$N"
exit 1
