#!/data/data/com.termux/files/usr/bin/bash
# APRÈS LE LIVE, depuis Termux, une seule commande (Le Journal du NON = fr, Gulf think-tank = ar) :
#   bash <(curl -fsSL https://raw.githubusercontent.com/MaxMcNeil/Push-overlay/main/scripts/termux/apres-live.sh) fr
# 1) lance « Après le live » (sauf s'il tourne déjà, lancé par l'appli Prompteur) ;
# 2) attend la fin du direct et récupère son lien ;
# 3) télécharge le replay sur ton téléphone (YouTube ne bloque pas ton téléphone) et le dépose dans Google Drive → lives-obs ;
# 4) la découpe, qui attend dans GitHub, le prend toute seule. Rien d'autre à faire.
set -uo pipefail
CH="${1:-fr}"; REPO=MaxMcNeil/liveYOUTUBE-AUTO; DOSSIER="${LIVES_DRIVE:-lives-obs}"
REMOTE=$(rclone listremotes 2>/dev/null | head -n1 | tr -d ':'); REMOTE="${REMOTE:-gdrive}"
pip install -q -U yt-dlp 2>/dev/null || true   # toujours à jour : un yt-dlp ancien = erreurs 403 sur les fragments YouTube
command -v ffmpeg >/dev/null || pkg install -y ffmpeg
command -v rclone >/dev/null || pkg install -y rclone
echo "▶ $(date '+%d/%m %H:%M') — chaîne : $CH — dossier Drive : $REMOTE:$DOSSIER"
command -v jq >/dev/null || pkg install -y jq >/dev/null 2>&1

# relance « comme après un live » : même chemin que liveYOUTUBE-AUTO (découpe PUIS programmation YouTube automatique)
relancer_decoupe() { # $1 = fichier dans Drive, $2 = lien du replay, $3 = chaîne fr|ar
  local vid; vid=$(printf '%s' "$2" | sed -nE 's#.*(youtu\.be/|v=|/live/|/shorts/)([A-Za-z0-9_-]{11}).*#\2#p')
  [ -n "$vid" ] || vid="manuel-$(date +%Y%m%d%H%M)"
  jq -nc --arg u "lives:$1" --arg c "$3" --arg i "live-$vid" --arg o "relance Termux $(date +%d/%m)" \
    '{event_type:"decoupe-live",client_payload:{video_url:$u,chaine:$c,chaine_id:$i,formule:"depuis le script",origine:$o}}' \
    | gh api repos/MaxMcNeil/Push-overlay/dispatches --input - >/dev/null
}
gh auth status >/dev/null 2>&1 || { echo "✗ gh n'est pas connecté dans Termux : lance « gh auth login » une fois, puis recommence."; exit 1; }
rclone mkdir "$REMOTE:$DOSSIER" 2>/dev/null || true
# 1) « Après le live » : déjà lancé il y a moins de 2 h ? sinon on le lance
recent=$(gh run list --repo "$REPO" --workflow apres-live.yml --limit 1 --json createdAt,status -q '.[0] | select((now - (.createdAt|fromdate)) < 7200) | .status' 2>/dev/null || true)
if [ -n "$recent" ]; then echo "✓ « Après le live » déjà lancé (par l'appli) : je ne le relance pas."
else gh workflow run apres-live.yml --repo "$REPO" -f chaine="$CH" && echo "✓ « Après le live » lancé." && sleep 20; fi
# 2) lien du direct : écrit par « Après le live » quand le direct est terminé
echo "… j'attends la fin du direct (lien du replay)"
URL=""
for i in $(seq 1 120); do
  id=$(gh run list --repo "$REPO" --workflow apres-live.yml --limit 1 --json databaseId -q '.[0].databaseId' 2>/dev/null)
  URL=$(gh run view "$id" --repo "$REPO" --log 2>/dev/null | grep -o 'Direct terminé.*(https://youtu\.be/[A-Za-z0-9_-]*)' | grep -o 'https://youtu\.be/[A-Za-z0-9_-]*' | head -n1)
  [ -n "$URL" ] && break; sleep 60
done
[ -n "$URL" ] || { echo "✗ Lien du direct introuvable après 2 h. Lance-moi avec le lien : yt-dlp … (voir l'avertissement dans GitHub)"; exit 1; }
echo "✓ Replay : $URL"
# 🛟 FILET DE SÉCURITÉ (26/12/2026) : si Android coupe Termux pendant le téléchargement ou l'envoi, la commande de reprise
# EXACTE est prête dans ~/reprendre-apres-live.sh et s'affiche en gros à la prochaine ouverture de Termux (supprimée à la fin).
printf '#!/data/data/com.termux/files/usr/bin/bash\n# reprise de l après-live coupé (%s)\nbash <(curl -fsSL https://raw.githubusercontent.com/MaxMcNeil/Push-overlay/main/scripts/termux/recuperer-replay.sh) "%s" %s 2>&1 | tee -a ~/apres-live.log\n' "$(date '+%d/%m %H:%M')" "$URL" "$CH" > ~/reprendre-apres-live.sh
echo "🛟 Si ça s'arrête avant « Terminé », tape : bash ~/reprendre-apres-live.sh"
if ! grep -q "reprendre-commentaire" ~/.bashrc 2>/dev/null; then
  cat >> ~/.bashrc <<'RC'
# 🛟 Le Journal du NON : un envoi coupé par Android ? la commande de reprise s'affiche ici toute seule
for _r in ~/reprendre-commentaire.sh ~/reprendre-apres-live.sh; do
  if [ -f "$_r" ] && ! pgrep -f "commentaire\.sh|apres-live\.sh" >/dev/null 2>&1; then
    printf '\n\033[1;41;97m  ⚠ ENVOI INTERROMPU PAR ANDROID — rien n'"'"'est perdu  \033[0m\n'
    printf '\033[1;93m  Pour reprendre, tape (ou copie) :\033[0m\n\n      bash %s\n\n' "$_r"
  fi
done
RC
fi
# 3) téléchargement (quelques essais : le replay met parfois quelques minutes à être prêt) puis dépôt dans Drive
F="$HOME/live-$(date +%Y%m%d-%H%M).mp4"
# juste après la fin du direct, YouTube sert encore le flux « live » : fragments refusés (403). Jamais de vidéo trouée :
# un fragment manquant = on efface et on réessaie plus tard, quand le replay définitif est prêt (10 essais, ~1 h 15)
sleep 300
for i in $(seq 1 10); do
  rm -f "$F" "$F".part* "${F%.mp4}".f*.* 2>/dev/null
  yt-dlp -f "bv*[height<=1920]+ba/b" --merge-output-format mp4 --abort-on-unavailable-fragments --fragment-retries 5 -o "$F" "$URL" && break
  rm -f "$F" 2>/dev/null
  echo "replay pas encore prêt (essai $i/10) : nouvel essai dans 7 min"; sleep 420
done
[ -s "$F" ] || { echo "✗ Téléchargement impossible."; exit 1; }
echo "▶ Envoi dans Google Drive ($(du -m "$F" | cut -f1) Mo)…"
rclone copy "$F" "$REMOTE:$DOSSIER" -P || { echo "✗ Envoi Drive impossible (rclone config ?)."; exit 1; }
NOM=$(basename "$F"); rm -f "$F"
# 4) la découpe attend-elle encore dans GitHub ? sinon (YouTube a laissé passer GitHub, ou l'attente est finie) : rien à faire
#    si elle a déjà réussi, relance avec TA vidéo si elle a échoué
P=MaxMcNeil/Push-overlay
att=$(gh run list --repo "$P" --workflow video-to-shorts.yml --limit 5 --json status -q '[.[] | select(.status=="in_progress" or .status=="queued")] | length' 2>/dev/null || echo 0)
der=$(gh run list --repo "$P" --workflow video-to-shorts.yml --limit 1 --json conclusion -q '.[0].conclusion' 2>/dev/null || true)
if [ "${att:-0}" -gt 0 ]; then echo "✓ $(date +%H:%M) Terminé : la découpe qui attend dans GitHub prend la vidéo (Shorts + reportages programmés)."
elif [ "$der" = "failure" ]; then
  relancer_decoupe "$NOM" "${URL:-}" "$CH" \
    && echo "✓ $(date +%H:%M) La découpe avait échoué : relancée avec ta vidéo (programmation YouTube comprise)." || echo "✗ Relance impossible (gh connecté ?)"
else echo "✓ $(date +%H:%M) Terminé : la découpe avait déjà la vidéo (rien d'autre à faire)."; fi
rm -f ~/reprendre-apres-live.sh
