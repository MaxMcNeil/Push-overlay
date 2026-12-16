#!/usr/bin/env bash
# Récupère la vidéo source dans input/video.<ext>.
# Ordre : champ SOURCE (lien Drive / tag de release / lien direct) → release qui a déclenché (EVENT_TAG)
#         → dernière release dont le tag commence par "shorts". Une release sans vidéo peut contenir un lien Drive
#         dans sa description. Google Drive : rclone si le secret RCLONE_CONF existe, sinon gdown (lien public).
set -euo pipefail
mkdir -p input
rm -f input/video.*
VIDEO_RE='\.(mp4|mov|mkv|webm|avi|m4v)$'
out() { echo "$1=$2" >> "${GITHUB_OUTPUT:-/dev/null}"; }
die() { echo "::error::$*"; exit 1; }

drive_id() { # extrait l'ID d'un lien Google Drive (file/d/ID, open?id=ID, uc?id=ID, ou ID nu)
  local u="$1"
  if [[ "$u" =~ /file/d/([A-Za-z0-9_-]{10,}) ]]; then echo "${BASH_REMATCH[1]}"
  elif [[ "$u" =~ [?\&]id=([A-Za-z0-9_-]{10,}) ]]; then echo "${BASH_REMATCH[1]}"
  elif [[ "$u" =~ ^[A-Za-z0-9_-]{25,}$ ]]; then echo "$u"
  fi
}
setup_rclone() {
  [ -n "${RCLONE_CONF:-}" ] || return 1
  command -v rclone >/dev/null || { curl -sSf https://rclone.org/install.sh | sudo bash >/dev/null; }
  mkdir -p ~/.config/rclone && printf '%s\n' "$RCLONE_CONF" > ~/.config/rclone/rclone.conf
  REMOTE=$(grep -m1 -oE '^\[[^]]+\]' ~/.config/rclone/rclone.conf | tr -d '[]')
  [ -n "$REMOTE" ] || return 1
}
from_drive() {
  local link="$1" id; id=$(drive_id "$link")
  [ -n "$id" ] || die "Lien Google Drive non reconnu : $link (attendu : https://drive.google.com/file/d/ID/view). Un lien de DOSSIER ne marche pas : partage le fichier vidéo."
  echo "Google Drive : fichier $id"
  if setup_rclone; then
    echo "→ rclone (compte Google connecté, remote « $REMOTE »)"
    mkdir -p input/dl && rclone backend copyid "$REMOTE:" "$id" input/dl/ --drive-acknowledge-abuse -q || die "rclone n'a pas pu lire le fichier (est-il dans ton Drive ou partagé avec toi ?)."
  else
    echo "→ gdown (le fichier doit être partagé « Tous les utilisateurs disposant du lien »)"
    pip install -q --break-system-packages gdown 2>/dev/null || pip install -q gdown
    mkdir -p input/dl && (cd input/dl && gdown -q "https://drive.google.com/uc?id=$id") \
      || die "Téléchargement Drive refusé. Partage le fichier « Tous les utilisateurs disposant du lien → Lecteur », ou ajoute le secret RCLONE_CONF (voir README). Si Google affiche « quota de téléchargement dépassé », seul RCLONE_CONF contourne la limite."
  fi
  local f; f=$(find input/dl -type f | head -n1)
  [ -n "$f" ] || die "Aucun fichier téléchargé depuis Drive."
  NAME=$(basename "$f"); mv "$f" "input/$NAME"; rm -rf input/dl
}
from_release() {
  local tag="$1" body link
  NAME=$(gh release view "$tag" --repo "$REPO" --json assets -q '.assets[].name' 2>/dev/null | grep -Ei "$VIDEO_RE" | head -n1 || true)
  out tag "$tag"
  if [ -n "$NAME" ]; then
    echo "Release $tag — vidéo : $NAME"
    gh release download "$tag" --repo "$REPO" --pattern "$NAME" --dir input --clobber
    return 0
  fi
  body=$(gh release view "$tag" --repo "$REPO" --json body,name -q '.name + " " + .body' 2>/dev/null || true)
  link=$(grep -oE 'https?://(drive|docs)\.google\.com/[^ )>"]+' <<<"$body" | head -n1 || true)
  [ -n "$link" ] || die "La release $tag ne contient ni vidéo ni lien Google Drive dans sa description."
  echo "Release $tag — lien Google Drive trouvé dans la description"
  from_drive "$link"
}

SRC="$(echo "${SOURCE:-}" | xargs || true)"
NAME=""
if [ -n "$SRC" ]; then
  if [[ "$SRC" =~ ^lives:(.+)$ ]]; then
    # « lives:<fichier> » : enregistrement déposé dans Google Drive → lives-obs (par recuperer-replay.sh depuis Termux)
    nom="${BASH_REMATCH[1]}"; setup_rclone || die "Le secret RCLONE_CONF manque pour lire Google Drive."
    echo "Google Drive → ${LIVES_DRIVE:-lives-obs}/$nom"; mkdir -p input
    timeout 3600 rclone copyto "$REMOTE:${LIVES_DRIVE:-lives-obs}/$nom" "input/$nom" -q --drive-acknowledge-abuse || die "Copie impossible depuis Drive : $nom"
    NAME="$nom"
  elif [[ "$SRC" =~ (drive|docs)\.google\.com ]] || [[ "$SRC" =~ ^[A-Za-z0-9_-]{25,}$ ]]; then from_drive "$SRC"
  elif [[ "$SRC" =~ youtube\.com/|youtu\.be/ ]]; then
    # replay de ton direct. YouTube bloque souvent les serveurs GitHub (« Sign in to confirm you're not a bot »),
    # alors la source sûre est TON enregistrement, déposé dans le dossier Google Drive « lives-obs » (OBS l'y enregistre
    # via Google Drive pour ordinateur, ou ton téléphone l'y copie en une commande Termux). Ordre :
    #   1) 2 essais YouTube rapides ; 2) surveillance du dossier Drive pendant 2 h 30 (nouvel essai YouTube tous les 15 min).
    echo "YouTube : $SRC"; mkdir -p input/dl; OKYT=""
    DOSSIER_LIVES="${LIVES_DRIVE:-lives-obs}"
    for i in 1 2; do bash scripts/shorts/youtube-dl.sh "$SRC" input/dl && { OKYT=1; break; }; [ "$i" = 1 ] && { echo "replay pas encore disponible : nouvel essai dans 3 min"; sleep 180; }; done
    if [ -z "$OKYT" ]; then
      setup_rclone || die "YouTube refuse le téléchargement depuis GitHub, et le secret RCLONE_CONF manque pour lire ton enregistrement sur Google Drive."
      echo "::warning::YouTube refuse le replay depuis GitHub : j'attends ton enregistrement dans Google Drive → « $DOSSIER_LIVES » (3 h 40 max). Depuis Termux : bash <(curl -fsSL https://raw.githubusercontent.com/MaxMcNeil/Push-overlay/main/scripts/termux/recuperer-replay.sh) $SRC"
      bash scripts/release-status.sh "" run "YouTube bloque GitHub : en attente de ton enregistrement dans Google Drive → $DOSSIER_LIVES" 2>/dev/null || true
      # 🔔 prévenir TOUT DE SUITE sur le téléphone (notification de l'appli GitHub) avec la ligne Termux exacte, lien du replay compris
      LIGNE="bash <(curl -fsSL https://raw.githubusercontent.com/MaxMcNeil/Push-overlay/main/scripts/termux/recuperer-replay.sh) $SRC"
      ISSUE=$(gh issue create --repo "$REPO" --title "🔴 Découpe après-live en attente : 1 ligne Termux à lancer" --body "YouTube bloque les serveurs GitHub pour le replay $SRC.

Ton téléphone, lui, n'est pas bloqué. Copie cette ligne dans **Termux** (maintenant ou plus tard, même demain) :

\`\`\`
$LIGNE
\`\`\`

Elle télécharge le replay sur ton téléphone, le dépose dans Google Drive → $DOSSIER_LIVES, et la découpe qui attend le prend toute seule (ou elle est relancée si elle a fini d'attendre).
Cette alerte se ferme toute seule quand la vidéo est récupérée. @MaxMcNeil" 2>/dev/null | grep -oE '[0-9]+$' || true)
      [ -n "$ISSUE" ] && echo "Alerte envoyée sur ton téléphone (issue #$ISSUE)"
      fermer() { [ -n "${ISSUE:-}" ] && gh issue close "$ISSUE" --repo "$REPO" --comment "$1" >/dev/null 2>&1 || true; }
      prev=""; t0=$(date +%s)
      while [ $(( $(date +%s) - t0 )) -lt 13200 ]; do   # 3 h 40 (la tâche s'arrête à 5 h)
        # vidéo la plus récente du dossier, modifiée il y a moins de 6 h ; prise quand sa taille ne bouge plus (envoi terminé)
        cur=$(timeout 120 rclone lsjson "$REMOTE:$DOSSIER_LIVES" --files-only 2>/dev/null | python3 -c '
import json,sys,datetime as d
try: L=json.load(sys.stdin)
except Exception: L=[]
now=d.datetime.now(d.timezone.utc); ok=[]
for f in L:
    if not f["Name"].lower().endswith((".mp4",".mkv",".mov",".flv",".ts",".webm")): continue
    t=d.datetime.fromisoformat(f["ModTime"].replace("Z","+00:00"))
    if (now-t).total_seconds() < 6*3600 and f["Size"] > 50_000_000: ok.append((t,f["Name"],f["Size"]))
if ok:
    t,n,z=max(ok); print(f"{n}\t{z}")' || true)
        if [ -n "$cur" ] && [ "$cur" = "$prev" ]; then
          nom=$(cut -f1 <<<"$cur"); echo "Enregistrement trouvé dans Drive : $nom ($(( $(cut -f2 <<<"$cur") / 1048576 )) Mo)"
          timeout 3600 rclone copyto "$REMOTE:$DOSSIER_LIVES/$nom" "input/dl/$nom" -q --drive-acknowledge-abuse || die "Copie impossible depuis Drive : $nom"
          case "$nom" in *.mp4) ;; *) ffmpeg -loglevel error -y -i "input/dl/$nom" -c copy -movflags +faststart "input/dl/${nom%.*}.mp4" && rm -f "input/dl/$nom";; esac
          OKYT=1; break
        fi
        [ -n "$cur" ] && echo "Enregistrement en cours d'envoi dans Drive : $(cut -f1 <<<"$cur") ($(( $(cut -f2 <<<"$cur") / 1048576 )) Mo)…"
        prev="$cur"; sleep 120
        # toutes les 15 min, nouvel essai YouTube (le blocage est parfois levé)
        if [ $(( ( $(date +%s) - t0 ) / 120 % 8 )) = 0 ]; then bash scripts/shorts/youtube-dl.sh "$SRC" input/dl && { OKYT=1; break; }; fi
      done
    fi
    if [ -z "$OKYT" ]; then
      [ -n "${ISSUE:-}" ] && gh issue comment "$ISSUE" --repo "$REPO" --body "⏱ La découpe a fini d'attendre. Lance quand même la ligne Termux ci-dessus : elle relancera la découpe toute seule." >/dev/null 2>&1 || true
      die "Replay introuvable : YouTube bloque GitHub et aucun enregistrement n'est arrivé dans Google Drive → $DOSSIER_LIVES en 3 h 40. Lance la ligne Termux de l'alerte (issue) : elle récupère le replay ET relance la découpe."
    fi
    [ -n "${ISSUE:-}" ] && fermer "✓ Vidéo récupérée : la découpe continue."
    f=$(ls -S input/dl/*.mp4 | head -n1); NAME=$(basename "$f"); mv "$f" "input/$NAME"; rm -rf input/dl
  elif [[ "$SRC" =~ (drive|docs)\.google\.com/ ]]; then from_drive "$SRC"   # lien d'un fichier Drive (ex. podcast)
  elif [[ "$SRC" =~ ^https?:// ]]; then
    NAME=$(basename "${SRC%%\?*}"); [[ "$NAME" =~ $VIDEO_RE ]] || NAME="video.mp4"
    echo "Lien direct : $SRC"; curl -fL --retry 3 -o "input/$NAME" "$SRC" || die "Téléchargement impossible : $SRC"
  else from_release "$SRC"
  fi
elif [ -n "${EVENT_TAG:-}" ]; then from_release "$EVENT_TAG"
else
  T=$(gh release list --repo "$REPO" --limit 40 --json tagName -q '.[].tagName' | grep -iE '^short' | head -n1 || true)
  [ -n "$T" ] || die "Aucune source : remplis le champ « source » (lien Drive) ou publie une release dont le tag commence par « shorts »."
  from_release "$T"
fi

EXT="${NAME##*.}"; EXT=$(echo "$EXT" | tr 'A-Z' 'a-z')
[[ ".$EXT" =~ $VIDEO_RE ]] || EXT="mp4"
mv "input/$NAME" "input/video.$EXT"
BASE=$(basename "$NAME" ".${NAME##*.}" | tr -c 'A-Za-z0-9._-' '_' | cut -c1-40)
out base "$BASE"
# note visible dans le résumé du run (permet de relancer/diagnostiquer sans fouiller les journaux)
echo "::notice title=Source de la vidéo::${SRC:-${EVENT_TAG:-dernière release shorts}} → $NAME"
ls -la input/
ffprobe -v error -show_entries stream=codec_type,width,height:format=duration,size -of compact=p=0 "input/video.$EXT" \
  || die "Le fichier téléchargé n'est pas une vidéo lisible (lien Drive privé ? page HTML reçue à la place de la vidéo ?)."

# 📐 Un replay de direct YouTube peut CHANGER DE RÉSOLUTION en cours de route (adaptation au débit) : ffmpeg plante alors
# au milieu d'un Short (« Padded dimensions cannot be smaller than input dimensions »). On vérifie les images-clés (rapide)
# et, si plusieurs tailles coexistent, on remet toute la vidéo à la taille la plus fréquente une seule fois, ici.
V="input/video.$EXT"
TAILLES=$(timeout 900 ffprobe -v error -skip_frame nokey -select_streams v:0 -show_entries frame=width,height -of csv=p=0 "$V" 2>/dev/null \
  | sed 's/,$//' | sort | uniq -c | sort -rn || true)
N=$(printf '%s\n' "$TAILLES" | grep -c '[0-9]' || true)
if [ "${N:-0}" -gt 1 ]; then
  WH=$(printf '%s\n' "$TAILLES" | head -n1 | awk '{print $2}'); W=${WH%,*}; H=${WH#*,}
  W=$(( W / 2 * 2 )); H=$(( H / 2 * 2 ))
  echo "::warning title=Résolution variable::Le replay change de taille en cours de route ($(printf '%s' "$TAILLES" | tr '\n' ';' | tr -s ' ')) → tout est remis en ${W}x${H} avant la découpe."
  ffmpeg -hide_banner -loglevel error -y -i "$V" \
    -vf "scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1" \
    -c:v libx264 -preset veryfast -crf 18 -c:a copy -movflags +faststart "input/norm.mp4" \
    && mv -f "input/norm.mp4" "input/video.mp4" && { [ "$V" = "input/video.mp4" ] || rm -f "$V"; } \
    && echo "Vidéo normalisée en ${W}x${H}" \
    || echo "::warning::Normalisation impossible : on garde l'original"
  [ -f input/video.mp4 ] && [ "$EXT" != mp4 ] && out ext mp4 || true
fi
