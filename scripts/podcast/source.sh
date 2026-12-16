#!/usr/bin/env bash
# 🎙️ Podcast — récupère TON ENREGISTREMENT (voix seule ou vidéo), sans aucun nom imposé.
#   SOURCE vide  = le plus RÉCENT entre : ton dernier fichier dans Google Drive (dossier des lives, ex. lives-obs) et ta
#                  dernière release avec un son ou une vidéo (les releases de résultats out-… ne comptent pas)
#   SOURCE       = lien Google Drive d'un fichier · tag de release · lives:<nom du fichier dans le dossier Drive des lives>
# Produit : input/podcast/<fichier>, input/voice.wav (mono 48 kHz) ; écrit dans GITHUB_OUTPUT :
#   genre=video|audio  nom=  tag=  lien=<lien que les autres outils savent lire : Drive ou fichier de release>  duree=
set -euo pipefail
out() { echo "$1=$2" >> "${GITHUB_OUTPUT:-/dev/null}"; }
die() { echo "::error::$*"; exit 1; }
MEDIA='\.(mp3|m4a|wav|ogg|oga|opus|aac|flac|mp4|mov|mkv|webm|m4v|avi|3gp)$'
DOSSIER="${LIVES_DRIVE:-lives-obs}"
rm -rf input/podcast; mkdir -p input/podcast

REMOTE=""
if [ -n "${RCLONE_CONF:-}" ]; then
  command -v rclone >/dev/null || { curl -sSf https://rclone.org/install.sh | sudo bash >/dev/null; }
  mkdir -p ~/.config/rclone && printf '%s\n' "$RCLONE_CONF" > ~/.config/rclone/rclone.conf
  REMOTE=$(grep -m1 -oE '^\[[^]]+\]' ~/.config/rclone/rclone.conf | tr -d '[]')
fi
drive_get() {   # $1 = nom dans le dossier Drive des lives
  [ -n "$REMOTE" ] || die "Secret RCLONE_CONF absent : impossible de lire Google Drive."
  rclone copyto "$REMOTE:$DOSSIER/$1" "input/podcast/$1" -q || die "Fichier « $1 » introuvable dans Drive/$DOSSIER."
  local id; id=$(rclone lsjson "$REMOTE:$DOSSIER/$1" --no-mimetype 2>/dev/null | jq -r '.[0].ID // empty')
  out nom "$1"; out tag ""; out decoupe "lives:$1"; [ -n "$id" ] && out lien "https://drive.google.com/file/d/$id/view" || out lien "$REMOTE:$DOSSIER/$1"
}
release_get() { # $1 = tag
  gh release view "$1" --repo "$REPO" >/dev/null 2>&1 || die "Release « $1 » introuvable."
  local n; n=$(gh release view "$1" --repo "$REPO" --json assets -q '[.assets[]|select(.name|test("'"$MEDIA"'";"i"))]|sort_by(.size)|reverse|.[0].name // empty')
  [ -n "$n" ] || die "La release « $1 » ne contient ni son ni vidéo."
  gh release download "$1" --repo "$REPO" --pattern "$n" --dir input/podcast --clobber
  local u; u="https://github.com/$REPO/releases/download/$1/$(jq -rn --arg s "$n" '$s|@uri')"
  out nom "$n"; out tag "$1"; out lien "$u"; out decoupe "$u"
}
SRC="$(echo "${SOURCE:-}" | xargs || true)"
if [ -z "$SRC" ]; then
  REL=$(gh api "repos/$REPO/releases?per_page=50" -q '
    [ .[] | select(.draft|not) | select(.tag_name | test("^(out-|renders$)"; "i") | not)
      | select([.assets[].name | test("'"$MEDIA"'"; "i")] | any)
      | { tag: .tag_name, t: ([.published_at, .created_at] + [.assets[] | .updated_at] | map(select(. != null)) | max) } ]
    | sort_by(.t) | reverse | .[0] // empty | "\(.t) \(.tag)"' 2>/dev/null || true)
  DRV=""
  [ -n "$REMOTE" ] && DRV=$(rclone lsjson "$REMOTE:$DOSSIER" --files-only --no-mimetype 2>/dev/null \
    | jq -r '[.[] | select(.Name|test("'"$MEDIA"'";"i"))] | sort_by(.ModTime) | reverse | .[0] // empty | "\(.ModTime) \(.Name)"' || true)
  if [ -n "$DRV" ] && { [ -z "$REL" ] || [[ "${DRV%% *}" > "${REL%% *}" ]]; }; then
    echo "::notice::Enregistrement utilisé : Drive/$DOSSIER/${DRV#* } (le plus récent). Pour un autre : champ « source »."
    drive_get "${DRV#* }"
  elif [ -n "$REL" ]; then
    echo "::notice::Enregistrement utilisé : release « ${REL#* } » (la plus récente). Pour un autre : champ « source »."
    release_get "${REL#* }"
  else die "Aucun enregistrement trouvé : ni dans Drive/$DOSSIER, ni dans une release. Dépose ta voix ou ta vidéo, ou remplis « source »."; fi
else
  case "$SRC" in
    lives:*) drive_get "${SRC#lives:}" ;;
    *drive.google.com*|*docs.google.com*)
      id=$(grep -oE '(/d/|[?&]id=)[A-Za-z0-9_-]{10,}' <<<"$SRC" | head -1 | sed -E 's#^(/d/|[?&]id=)##')
      [ -n "$id" ] || die "Lien Google Drive non reconnu (il faut le lien d'un FICHIER)."
      [ -n "$REMOTE" ] && rclone backend copyid "$REMOTE:" "$id" input/podcast/ --drive-acknowledge-abuse -q \
        || { pip install -q --break-system-packages gdown 2>/dev/null || pip install -q gdown; (cd input/podcast && gdown -q "https://drive.google.com/uc?id=$id"); } \
        || die "Téléchargement Google Drive refusé : partage le fichier « Tous les utilisateurs disposant du lien »."
      out nom "$(ls input/podcast | head -1)"; out tag ""; out lien "https://drive.google.com/file/d/$id/view"; out decoupe "https://drive.google.com/file/d/$id/view" ;;
    *) release_get "$SRC" ;;
  esac
fi
F=$(find input/podcast -maxdepth 1 -type f | head -1); [ -n "$F" ] || die "Téléchargement vide."
if ffprobe -v error -select_streams v:0 -show_entries stream=codec_type,width,height -of csv=p=0 "$F" 2>/dev/null | grep -q video \
   && [ "$(ffprobe -v error -select_streams v:0 -count_packets -show_entries stream=nb_read_packets -of csv=p=0 -read_intervals '%+20' "$F" 2>/dev/null || echo 0)" -gt 40 ]; then
  out genre video; G=video
else out genre audio; G=audio; fi
ffmpeg -nostdin -y -v error -i "$F" -map 0:a:0 -vn -ac 1 -ar 48000 -c:a pcm_s16le input/voice.wav || die "Pas de son lisible dans $(basename "$F")."
D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 input/voice.wav | cut -d. -f1); out duree "$D"
echo "Enregistrement : $(basename "$F") — $G — $((D / 60)) min $((D % 60)) s"
[ "$D" -ge 300 ] || echo "::warning::Enregistrement de $((D / 60)) min seulement : est-ce bien le podcast ?"
# limite de GitHub : 6 h par job. Montage LV final ≈ 2× la durée de la vidéo → au-delà de ~2 h 30 de vidéo finale, risque
[ "$D" -le 9900 ] || echo "::warning::Enregistrement de $((D / 60)) min : au-delà de ~2 h 45, le montage vidéo risque de dépasser la limite de 6 h de GitHub. Coupe-le en 2 épisodes (le MP3 et les chapitres, eux, sont toujours faits)."
