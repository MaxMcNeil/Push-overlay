#!/data/data/com.termux/files/usr/bin/bash
# 🎙️ PODCAST, depuis Termux, une seule ligne — envoie ton DERNIER enregistrement du téléphone (vidéo de l'appareil photo,
# ou mémo vocal / enregistreur) dans Google Drive → dossier des lives, puis lance le workflow « Podcast » de Push-overlay.
#   bash <(curl -fsSL https://raw.githubusercontent.com/MaxMcNeil/Push-overlay/main/scripts/termux/podcast.sh)
# Un fichier précis : ajoute son chemin à la fin de la ligne. Rien à renommer.
set -uo pipefail
DOSSIER="${LIVES_DRIVE:-lives-obs}"
REMOTE=$(rclone listremotes 2>/dev/null | head -n1 | tr -d ':'); REMOTE="${REMOTE:-gdrive}"
command -v rclone >/dev/null || pkg install -y rclone
command -v gh >/dev/null || pkg install -y gh
gh auth status >/dev/null 2>&1 || { echo "✗ gh n'est pas connecté dans Termux : lance « gh auth login » une fois, puis recommence."; exit 1; }
[ -d ~/storage/shared ] || { echo "→ autorise l'accès aux fichiers du téléphone (fenêtre Android), puis relance la ligne."; termux-setup-storage; exit 1; }
F="${1:-}"
if [ -z "$F" ]; then
  # le plus RÉCENT parmi les dossiers où Android range vidéos et enregistrements (plus de 5 min : jamais un petit clip)
  F=$(find ~/storage/shared/DCIM ~/storage/shared/Movies ~/storage/shared/Recordings ~/storage/shared/Music \
           ~/storage/shared/Download ~/storage/shared/Sounds -maxdepth 3 -type f \
           -iregex '.*\.\(mp4\|mov\|mkv\|webm\|3gp\|m4a\|mp3\|wav\|aac\|ogg\|opus\|amr\)' -size +5M -printf '%T@ %p\n' 2>/dev/null \
      | sort -rn | head -1 | cut -d' ' -f2-)
fi
[ -n "$F" ] && [ -f "$F" ] || { echo "✗ Aucun enregistrement trouvé sur le téléphone (ou chemin donné introuvable)."; exit 1; }
N="podcast-$(date +%Y%m%d-%H%M)-$(basename "$F" | tr -c 'A-Za-z0-9._-' '_')"
echo "▶ Enregistrement : $F ($(du -h "$F" | cut -f1)) → Drive/$DOSSIER/$N"
rclone mkdir "$REMOTE:$DOSSIER" 2>/dev/null || true
rclone copyto "$F" "$REMOTE:$DOSSIER/$N" --progress --retries 5 --low-level-retries 20 --drive-chunk-size 64M || { echo "✗ Envoi vers Google Drive interrompu : relance la même ligne (l'envoi recommence)."; command -v termux-notification >/dev/null && { timeout 5 termux-notification --title "🎙️ Podcast" --content "⚠ Envoi interrompu : relance" >/dev/null 2>&1 </dev/null & }; exit 1; }
notif() { command -v termux-notification >/dev/null && { timeout 5 termux-notification --title "🎙️ Podcast" --content "$1" >/dev/null 2>&1 </dev/null & }; }
if gh workflow run podcast.yml --repo MaxMcNeil/Push-overlay -f source="lives:$N"; then
  echo "✓ Workflow « Podcast » lancé : https://github.com/MaxMcNeil/Push-overlay/actions/workflows/podcast.yml"
  notif "Envoyé dans Drive, workflow Podcast lancé ✓"
else
  echo "✗ Lancement refusé : lance « 🎙️ Podcast » à la main, champ source = lives:$N"; notif "⚠ Envoyé, mais workflow non lancé (source = lives:$N)"
fi
