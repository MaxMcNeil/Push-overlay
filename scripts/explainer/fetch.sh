#!/usr/bin/env bash
# Récupère le fichier VOIX (et les photos éventuelles) pour « Faceless live arabic ».
#   SOURCE = tag de release, lien Google Drive, lien direct, ou vide (= dernière release dont le tag commence par voix/voice/audio)
#   La voix n'a pas besoin d'un nom particulier : elle est détectée (pick-voice.mjs).
#   PHOTOS = tag d'une release de captures / photos / vidéos (facultatif ; celles jointes à la release de la voix sont aussi prises)
# Produit : input/voice.wav (mono 48 kHz, vérifié), input/video.mp4 (même son + image noire : pour scripts/transcribe.mjs),
#           input/photos/NN-nom.jpg (≤ 2160 px, orientation corrigée), input/clips/NN-nom.mp4 (vidéos à monter).
#           Écrit tag=, photos_tag=, voice_name=, photos=, clips=, medias= dans GITHUB_OUTPUT.
set -euo pipefail
out() { echo "$1=$2" >> "${GITHUB_OUTPUT:-/dev/null}"; }
die() { echo "::error::$*"; exit 1; }
AUDIO_RE='\.(mp3|m4a|wav|ogg|oga|opus|aac|flac|wma|amr|3gp|mp4|mov|mkv|webm|m4v)$'
IMG_RE='\.(jpe?g|jfif|png|webp|avif|heic|heif|gif|bmp|tiff?)$'   # formats d'images du web et des téléphones
rm -rf input/raw input/photos input/clips input/voice.* input/video.*; mkdir -p input/raw input/photos

drive_id() { local u="$1"
  if [[ "$u" =~ /file/d/([A-Za-z0-9_-]{10,}) ]]; then echo "${BASH_REMATCH[1]}"
  elif [[ "$u" =~ [?\&]id=([A-Za-z0-9_-]{10,}) ]]; then echo "${BASH_REMATCH[1]}"; fi; }
from_drive() { local id; id=$(drive_id "$1")
  [ -n "$id" ] || die "Lien Google Drive non reconnu (attendu : https://drive.google.com/file/d/ID/view — le lien d'un FICHIER, pas d'un dossier)."
  if [ -n "${RCLONE_CONF:-}" ]; then
    command -v rclone >/dev/null || { curl -sSf https://rclone.org/install.sh | sudo bash >/dev/null; }
    mkdir -p ~/.config/rclone && printf '%s\n' "$RCLONE_CONF" > ~/.config/rclone/rclone.conf
    local remote; remote=$(grep -m1 -oE '^\[[^]]+\]' ~/.config/rclone/rclone.conf | tr -d '[]')
    rclone backend copyid "$remote:" "$id" input/raw/ --drive-acknowledge-abuse -q && return 0
    echo "::warning::rclone n'a pas pu lire le fichier : essai par lien public"
  fi
  pip install -q --break-system-packages gdown 2>/dev/null || pip install -q gdown
  (cd input/raw && gdown -q "https://drive.google.com/uc?id=$id") || die "Téléchargement Google Drive refusé : partage le fichier « Tous les utilisateurs disposant du lien → Lecteur »."
}
# Champ « source » vide : la release la plus récemment TOUCHÉE (créée, ou fichier ajouté) qui contient un son ou une vidéo,
# quel que soit son nom. Les releases de RÉSULTATS (out-…, renders) ne comptent jamais.
latest_voice_tag() {
  gh api "repos/$REPO/releases?per_page=50" -q '
    [ .[] | select(.draft|not)
      | select(.tag_name | test("^(out-|renders$)"; "i") | not)
      | select([.assets[].name | test("\\.(mp3|m4a|wav|ogg|oga|opus|aac|flac|wma|amr|weba|mp4|mov|mkv|webm|m4v|avi|3gp)$"; "i")] | any)
      | { tag: .tag_name, t: ([.published_at, .created_at] + [.assets[] | .updated_at, .created_at] | map(select(. != null)) | max) } ]
    | sort_by(.t) | reverse | .[0].tag // empty' 2>/dev/null || true
}
from_release() { local tag="$1"
  gh release view "$tag" --repo "$REPO" >/dev/null 2>&1 || die "Release « $tag » introuvable. Vérifie le tag (Releases → le texte à côté de l'icône d'étiquette)."
  out tag "$tag"; SRC_TAG="$tag"
  local names; names=$(gh release view "$tag" --repo "$REPO" --json assets -q '.assets[].name')
  if grep -Eiq "$AUDIO_RE" <<<"$names"; then
    gh release download "$tag" --repo "$REPO" --dir input/raw --clobber
  else
    local link; link=$(gh release view "$tag" --repo "$REPO" --json body,name -q '.name+" "+.body' | grep -oE 'https?://(drive|docs)\.google\.com/[^ )>"]+' | head -n1 || true)
    [ -n "$link" ] || die "La release « $tag » ne contient ni fichier audio (mp3, m4a, wav, ogg, opus…) ni lien Google Drive."
    [ -n "$names" ] && gh release download "$tag" --repo "$REPO" --dir input/raw --clobber || true
    from_drive "$link"
  fi
}

SRC="$(echo "${SOURCE:-}" | xargs || true)"; SRC_TAG=""
if [ -z "$SRC" ]; then SRC=$(latest_voice_tag); [ -n "$SRC" ] || die "Aucune source : aucune release avec un son ou une vidéo. Dépose ta voix dans une release (n'importe quel nom), ou remplis le champ « source »."; echo "Source automatique : release « $SRC » (la dernière où tu as déposé un son ou une vidéo)"; echo "::notice::Source utilisée : release « $SRC » (la plus récente avec un son ou une vidéo). Pour en choisir une autre : champ « source »."; fi
case "$SRC" in
  *drive.google.com*|*docs.google.com*) from_drive "$SRC" ;;
  http://*|https://*) curl -sSL --fail --retry 3 --max-time 1800 -o "input/raw/voice-$(basename "${SRC%%\?*}")" "$SRC" || die "Téléchargement impossible : $SRC" ;;
  *) from_release "$SRC" ;;
esac

# photos d'une release séparée (facultatif)
PH="$(echo "${PHOTOS:-}" | xargs || true)"
if [ -n "$PH" ] && [ "$PH" != "$SRC_TAG" ]; then
  if gh release view "$PH" --repo "$REPO" >/dev/null 2>&1; then
    mkdir -p input/raw/ph && gh release download "$PH" --repo "$REPO" --dir input/raw/ph --clobber || true; out photos_tag "$PH"
  else echo "::warning::Release de photos « $PH » introuvable : montage sans photos."; fi
elif [ -n "$SRC_TAG" ]; then out photos_tag "$SRC_TAG"; fi

# --- la voix : DÉTECTÉE, aucun nom imposé (scripts/explainer/pick-voice.mjs) : fichier son > vidéo à image fixe > la plus
#     longue ; un enregistrement d'écran de téléphone est un extrait. Les AUTRES vidéos sont des extraits à monter
#     (input/clips) ; les autres fichiers SON deviennent aussi des extraits (à faire écouter avec « اسمعوا »).
mapfile -t CAND < <(find input/raw -maxdepth 1 -type f ! -iregex ".*\.\(jpe?g\|jfif\|png\|webp\|avif\|heic\|heif\|gif\|bmp\|tiff?\|txt\|md\|json\|pdf\)$" | sort)
[ "${#CAND[@]}" -gt 0 ] || die "Aucun fichier audio ou vidéo dans la release : dépose ta voix (mp3, m4a, wav, ou une vidéo)."
PICK=$(node scripts/explainer/pick-voice.mjs "${CAND[@]}") || die "Détection de la voix impossible (fichiers illisibles ?)."
VOICE=$(node -e 'const j=JSON.parse(process.argv[1]);process.stdout.write(j.voice||"")' "$PICK")
WHY=$(node -e 'const j=JSON.parse(process.argv[1]);process.stdout.write(j.why||"")' "$PICK")
SURE=$(node -e 'const j=JSON.parse(process.argv[1]);process.stdout.write(j.sure?"1":"0")' "$PICK")
mapfile -t EXTRA_AUDIO < <(node -e 'const j=JSON.parse(process.argv[1]);for(const f of j.extraAudio||[])console.log(f)' "$PICK")
[ -n "$VOICE" ] || die "Aucun fichier avec du son (au moins 3 s) : dépose ta voix (mp3, m4a, wav, ou une vidéo avec son)."
mkdir -p input
if [ "$SURE" = "1" ]; then echo "Voix détectée : $WHY"; printf 'Voix détectée : %s\n' "$WHY" > input/voice-choice.txt
else echo "::warning::Voix choisie sans certitude : $WHY — si ce n'est pas ta voix, mets-la seule dans la release ou en fichier son (mp3/m4a)."
  printf '⚠ Voix choisie SANS CERTITUDE : %s — si ce n'"'"'est pas ta voix, dépose-la en fichier son (mp3/m4a) ou seule dans la release.\n' "$WHY" > input/voice-choice.txt; fi
out voice_name "$(basename "$VOICE")"
echo "Voix : $(basename "$VOICE")"
ffmpeg -nostdin -y -v error -i "$VOICE" -map 0:a:0 -vn -ac 1 -ar 48000 -c:a pcm_s16le input/voice.wav || die "Fichier audio illisible ou abîmé : $(basename "$VOICE")."
# TES SILENCES raccourcis (avant toute transcription : tout reste synchronisé) — pauses de plus de 0,45 s ramenées à 0,45 s,
# dont celle qui suit « اسمعوا / écoutez » (l'extrait arrive tout de suite). Seuil calé sur TA voix (volume moyen − 20 dB),
# jamais sur une valeur fixe : bruit de pièce, souris, voiture… restent des silences. Voix déjà transcrite (émission radio) :
# pas touchée (ses minutages doivent rester exacts). FACELESS_SILENCES=non pour garder la voix telle quelle.
if [ "${FACELESS_SILENCES:-oui}" != non ] && ! ls input/raw/voix-transcript.json >/dev/null 2>&1; then
  MEAN=$(ffmpeg -v info -i input/voice.wav -af volumedetect -f null - 2>&1 | grep -oE 'mean_volume: -?[0-9.]+' | awk '{print $2}')
  TH=$(awk -v m="${MEAN:--30}" 'BEGIN{t=m-20; if(t<-55)t=-55; if(t>-30)t=-30; printf "%.0f", t}')
  D0=$(ffprobe -v error -show_entries format=duration -of csv=p=0 input/voice.wav)
  if ffmpeg -nostdin -y -v error -i input/voice.wav -af "silenceremove=stop_periods=-1:stop_duration=0.45:stop_threshold=${TH}dB:stop_silence=0:detection=rms:window=0.03" \
       -ac 1 -ar 48000 -c:a pcm_s16le input/voice-court.wav && [ -s input/voice-court.wav ]; then
    D1=$(ffprobe -v error -show_entries format=duration -of csv=p=0 input/voice-court.wav)
    # garde-fou : jamais plus de 45 % de la voix retirée (seuil mal calé = paroles coupées) → voix d'origine gardée
    if awk -v a="$D0" -v b="$D1" 'BEGIN{exit !(b >= a*0.55)}'; then
      mv input/voice-court.wav input/voice.wav
      echo "✂ silences raccourcis : $(printf '%.0f' "$D0") s → $(printf '%.0f' "$D1") s (seuil ${TH} dB)"
    else echo "::warning::silences : trop de voix aurait été retirée ($D0 → $D1 s) — voix gardée telle quelle"; rm -f input/voice-court.wav; fi
  fi
fi
DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 input/voice.wav | cut -d. -f1)
[ "${DUR:-0}" -ge 3 ] || die "Voix trop courte (${DUR:-0} s) : il faut au moins 3 secondes de parole."
MAX=${EXPLAINER_MAX_MIN:-180}
[ "$DUR" -le $((MAX * 60)) ] || die "Voix de $((DUR / 60)) min : la limite est de $MAX min (3 h) par run. Coupe le fichier en deux parties."
VOL=$(ffmpeg -v info -i input/voice.wav -af volumedetect -f null - 2>&1 | grep -oE 'max_volume: (-?[0-9.]+|-inf)' | awk '{print ($2=="-inf")?-99:$2}' || echo 0)
VOL=${VOL:-0}
awk "BEGIN{exit !($VOL < -55)}" && die "Le fichier audio est silencieux (niveau maximal $VOL dB)." || true
ffmpeg -nostdin -y -v error -f lavfi -i "color=c=black:s=320x180:r=2" -i input/voice.wav -shortest -c:v libx264 -preset ultrafast -tune stillimage -pix_fmt yuv420p -c:a aac -b:a 128k input/video.mp4
echo "Voix prête : ${DUR} s"; out duration "$DUR"

# --- photos : converties en JPEG sûrs (orientation EXIF appliquée, taille bornée) ; une image illisible est ignorée
n=0
while IFS= read -r f; do
  # le nom d'origine est gardé (après le numéro) : il peut indiquer la source à créditer (« reuters-article.jpg »)
  b="${f##*/}"; b="${b%.*}"
  n=$((n + 1)); o=$(printf 'input/photos/%02d-%s.jpg' "$n" "$(printf '%s' "$b" | tr -c 'A-Za-z0-9._-' '_' | cut -c1-60)")
  # ffmpeg d'abord ; repli ImageMagick (AVIF à grille, HEIC d'iPhone, GIF animé : 1re image) ; vraiment illisible → signalé
  if ! ffmpeg -nostdin -y -v error -i "$f" -frames:v 1 -vf "scale='min(2160,iw)':'min(2160,ih)':force_original_aspect_ratio=decrease" -q:v 3 "$o" 2>/dev/null || [ ! -s "$o" ]; then
    rm -f "$o"
    if ! { command -v convert >/dev/null && convert "${f}[0]" -auto-orient -resize "2160x2160>" -quality 92 "$o" </dev/null 2>/dev/null && [ -s "$o" ]; }; then
      echo "::warning::Image illisible ignorée : $(basename "$f")"; rm -f "$o"; n=$((n - 1))
    fi
  fi
  [ "$n" -ge 60 ] && { echo "::warning::Plus de 60 images : seules les 60 premières sont montées."; break; }
done < <(find input/raw -type f -iregex ".*\.\(jpe?g\|jfif\|png\|webp\|avif\|heic\|heif\|gif\|bmp\|tiff?\)$" | sort)
echo "Captures / photos : $n"; out photos "$n"

# --- vidéos à monter (tout sauf la voix) : copiées telles quelles, dans l'ordre des noms ; une vidéo illisible est ignorée
mkdir -p input/clips; c=0
while IFS= read -r f; do
  [ "$f" = "$VOICE" ] && continue
  if ffprobe -v error -select_streams v:0 -show_entries stream=codec_type -of csv=p=0 "$f" 2>/dev/null | grep -q video; then
    c=$((c + 1)); cp "$f" "$(printf 'input/clips/%02d-%s' "$c" "$(printf '%s' "$(basename "$f")" | tr -c 'A-Za-z0-9._-' '_')")"
  else echo "::warning::Vidéo illisible ignorée : $(basename "$f")"; fi
  [ "$c" -ge 20 ] && { echo "::warning::Plus de 20 vidéos : seules les 20 premières sont montées."; break; }
done < <(find input/raw -type f -iregex ".*\.\(mp4\|mov\|mkv\|webm\|m4v\|avi\)$" | sort)
# --- autres fichiers SON (extraits audio : discours, déclaration…) → vidéo « onde sonore » à faire écouter sur mot déclencheur
for f in "${EXTRA_AUDIO[@]}"; do
  [ "$c" -ge 20 ] && break
  c=$((c + 1)); b="${f##*/}"; b="${b%.*}"
  o="$(printf 'input/clips/%02d-%s.audio.mp4' "$c" "$(printf '%s' "$b" | tr -c 'A-Za-z0-9._-' '_' | cut -c1-60)")"
  ffmpeg -nostdin -y -v error -i "$f" -filter_complex "[0:a]aformat=channel_layouts=mono,showwaves=s=1280x720:mode=cline:rate=30:colors=0xE8D9A8,format=yuv420p[v]" \
    -map "[v]" -map 0:a:0 -c:v libx264 -preset veryfast -crf 23 -c:a aac -b:a 160k -shortest "$o" \
    || { echo "::warning::Extrait audio illisible ignoré : $(basename "$f")"; rm -f "$o"; c=$((c - 1)); }
done
echo "Vidéos à monter : $c"; out clips "$c"; out medias "$((n + c))"
rm -rf input/raw
