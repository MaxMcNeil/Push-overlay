#!/data/data/com.termux/files/usr/bin/bash
# RÉCUPÉRER LE REPLAY D'UN DIRECT quand YouTube bloque GitHub — une seule ligne Termux, n'importe quand (même le lendemain) :
#   bash <(curl -fsSL https://raw.githubusercontent.com/MaxMcNeil/Push-overlay/main/scripts/termux/recuperer-replay.sh) <lien du replay>
# 1) télécharge le replay sur TON téléphone (YouTube ne le bloque pas) ;
# 2) le dépose dans Google Drive → lives-obs ;
# 3) si une découpe attend déjà dans GitHub, elle le prend toute seule ; sinon la découpe est relancée (formule « depuis le script »).
set -uo pipefail
URL="${1:-}"; [ -n "$URL" ] || { echo "✗ Donne le lien du replay : … recuperer-replay.sh https://youtu.be/XXXX"; exit 1; }
REPO=MaxMcNeil/Push-overlay; DOSSIER="${LIVES_DRIVE:-lives-obs}"
command -v yt-dlp >/dev/null || pip install -q -U yt-dlp
command -v ffmpeg >/dev/null || pkg install -y ffmpeg
command -v rclone >/dev/null || pkg install -y rclone
command -v gh >/dev/null || pkg install -y gh
REMOTE=$(rclone listremotes 2>/dev/null | head -n1 | tr -d ':'); REMOTE="${REMOTE:-gdrive}"
F="live-$(date +%Y%m%d-%H%M).mp4"
echo "▶ Replay : $URL"
for i in 1 2 3 4; do
  yt-dlp -f "bv*[height<=1920]+ba/b" --merge-output-format mp4 -o "$HOME/$F" "$URL" && break
  echo "… replay pas encore prêt : nouvel essai dans 3 min"; sleep 180
done
[ -s "$HOME/$F" ] || { echo "✗ Téléchargement impossible (le replay est-il encore en traitement chez YouTube ?)."; exit 1; }
echo "▶ Envoi dans Google Drive → $REMOTE:$DOSSIER ($(du -m "$HOME/$F" | cut -f1) Mo)…"
rclone mkdir "$REMOTE:$DOSSIER" 2>/dev/null || true
rclone copy "$HOME/$F" "$REMOTE:$DOSSIER" -P || { echo "✗ Envoi Drive impossible (rclone config ?)."; exit 1; }
rm -f "$HOME/$F"
att=$(gh run list --repo "$REPO" --workflow video-to-shorts.yml --limit 5 --json status -q '[.[] | select(.status=="in_progress" or .status=="queued")] | length' 2>/dev/null || echo 0)
if [ "${att:-0}" -gt 0 ]; then
  echo "✓ Terminé : la découpe qui attend dans GitHub prend la vidéo toute seule (Shorts + reportages programmés)."
else
  gh workflow run video-to-shorts.yml --repo "$REPO" -f source="lives:$F" -f formule="depuis le script" \
    && echo "✓ Découpe relancée avec ta vidéo : Shorts + reportages programmés, rien d'autre à faire." \
    || echo "✗ Relance impossible : Actions → Video to Shorts → source = lives:$F , formule = depuis le script"
fi
