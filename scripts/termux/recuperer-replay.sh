#!/data/data/com.termux/files/usr/bin/bash
# RÉCUPÉRER LE REPLAY D'UN DIRECT quand YouTube bloque GitHub — une seule ligne Termux, n'importe quand (même le lendemain) :
#   bash <(curl -fsSL https://raw.githubusercontent.com/MaxMcNeil/Push-overlay/main/scripts/termux/recuperer-replay.sh) <lien du replay> [fr|ar]
# 1) télécharge le replay sur TON téléphone (YouTube ne le bloque pas) ;
# 2) le dépose dans Google Drive → lives-obs ;
# 3) si une découpe attend déjà dans GitHub, elle le prend toute seule ; sinon la découpe est relancée (formule « depuis le script »).
set -uo pipefail
URL="${1:-}"; [ -n "$URL" ] || { echo "✗ Donne le lien du replay : … recuperer-replay.sh https://youtu.be/XXXX"; exit 1; }
REPO=MaxMcNeil/Push-overlay; DOSSIER="${LIVES_DRIVE:-lives-obs}"
pip install -q -U yt-dlp 2>/dev/null || true   # toujours à jour : un yt-dlp ancien = erreurs 403 sur les fragments
# l'après-live automatique (lancé par le Prompteur) télécharge déjà ce replay ? → on ne fait pas le travail en double
if pgrep -f "\.apres-live\.sh" >/dev/null 2>&1; then
  echo "✓ L'après-live automatique est déjà en train de récupérer le replay (journal : tail ~/apres-live.log). Rien à faire."; exit 0
fi
command -v ffmpeg >/dev/null || pkg install -y ffmpeg
command -v rclone >/dev/null || pkg install -y rclone
command -v gh >/dev/null || pkg install -y gh
command -v jq >/dev/null || pkg install -y jq
CH="${2:-fr}"

# relance « comme après un live » : même chemin que liveYOUTUBE-AUTO (découpe PUIS programmation YouTube automatique)
relancer_decoupe() { # $1 = fichier dans Drive, $2 = lien du replay, $3 = chaîne fr|ar
  local vid; vid=$(printf '%s' "$2" | sed -nE 's#.*(youtu\.be/|v=|/live/|/shorts/)([A-Za-z0-9_-]{11}).*#\2#p')
  [ -n "$vid" ] || vid="manuel-$(date +%Y%m%d%H%M)"
  jq -nc --arg u "lives:$1" --arg c "$3" --arg i "live-$vid" --arg o "relance Termux $(date +%d/%m)" \
    '{event_type:"decoupe-live",client_payload:{video_url:$u,chaine:$c,chaine_id:$i,formule:"depuis le script",origine:$o}}' \
    | gh api repos/MaxMcNeil/Push-overlay/dispatches --input - >/dev/null
}
REMOTE=$(rclone listremotes 2>/dev/null | head -n1 | tr -d ':'); REMOTE="${REMOTE:-gdrive}"
F="live-$(date +%Y%m%d-%H%M).mp4"
echo "▶ Replay : $URL"
# JAMAIS DE REPLAY TROUÉ (25/12/2026) : juste après un direct, YouTube refuse des morceaux (403) tant que le replay
# définitif n'est pas prêt. Avant, yt-dlp les SAUTAIT (vidéo trouée). Maintenant : un morceau refusé = on efface et on
# réessaie 7 min plus tard (10 essais, ~1 h 15) ; le téléphone peut rester verrouillé.
termux-wake-lock 2>/dev/null || true
for i in $(seq 1 10); do
  rm -f "$HOME/$F" "$HOME/$F".part* "$HOME/${F%.mp4}".f*.* 2>/dev/null
  yt-dlp -f "bv*[height<=1920]+ba/b" --merge-output-format mp4 --abort-on-unavailable-fragments --fragment-retries 5 \
    -o "$HOME/$F" "$URL" && break
  rm -f "$HOME/$F" 2>/dev/null
  echo "… replay pas encore complet chez YouTube (essai $i/10) : nouvel essai dans 7 min, rien à faire"; sleep 420
done
termux-wake-unlock 2>/dev/null || true
[ -s "$HOME/$F" ] || { echo "✗ Téléchargement impossible (le replay est-il encore en traitement chez YouTube ?)."; exit 1; }
echo "▶ Envoi dans Google Drive → $REMOTE:$DOSSIER ($(du -m "$HOME/$F" | cut -f1) Mo)…"
rclone mkdir "$REMOTE:$DOSSIER" 2>/dev/null || true
rclone copy "$HOME/$F" "$REMOTE:$DOSSIER" -P || { echo "✗ Envoi Drive impossible (rclone config ?)."; exit 1; }
rm -f "$HOME/$F"
att=$(gh run list --repo "$REPO" --workflow video-to-shorts.yml --limit 5 --json status -q '[.[] | select(.status=="in_progress" or .status=="queued")] | length' 2>/dev/null || echo 0)
if [ "${att:-0}" -gt 0 ]; then
  echo "✓ Terminé : la découpe qui attend dans GitHub prend la vidéo toute seule (Shorts + reportages programmés)."
else
  relancer_decoupe "$F" "$URL" "$CH" \
    && echo "✓ Découpe relancée avec ta vidéo : Shorts + reportages découpés PUIS programmés sur YouTube, rien d'autre à faire." \
    || echo "✗ Relance impossible (gh connecté ? « gh auth login »)"
fi
rm -f ~/reprendre-apres-live.sh   # reprise terminée : plus d avertissement à l ouverture de Termux
