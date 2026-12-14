#!/usr/bin/env bash
# Télécharge une vidéo YouTube (replay d'un direct compris) dans le dossier $2 : YouTube bloque souvent les serveurs GitHub,
# d'où 3 secours gratuits, comme dans OSINT-teleprompter : tes cookies (secret YT_COOKIES, facultatif) + jeton PO,
# autres « clients » YouTube, puis une autre adresse internet (Cloudflare WARP, sans compte).
# Usage : youtube-dl.sh <lien> <dossier>   → code 0 si une vidéo .mp4 est dans le dossier
set -uo pipefail
LIEN="$1"; DEST="$2"; mkdir -p "$DEST"
ERR="${RUNNER_TEMP:-/tmp}/ytdlp.err"
pip install -q -U "yt-dlp[default,curl-cffi]" >/dev/null 2>&1 || pip install -q -U yt-dlp >/dev/null 2>&1 || pip install -q yt-dlp
XA=()
if [ -n "${YT_COOKIES:-}" ]; then
  printf '%s\n' "$YT_COOKIES" > "${RUNNER_TEMP:-/tmp}/yt-cookies.txt"; chmod 600 "${RUNNER_TEMP:-/tmp}/yt-cookies.txt"
  XA+=(--cookies "${RUNNER_TEMP:-/tmp}/yt-cookies.txt")
fi
if command -v docker >/dev/null && timeout 120 pip install -q --timeout 30 bgutil-ytdlp-pot-provider >/dev/null 2>&1 \
   && timeout 180 docker run --name bgutil-provider -d --rm --init -p 4416:4416 brainicism/bgutil-ytdlp-pot-provider >/dev/null 2>&1; then
  echo "Jeton PO YouTube : prêt"
else
  pip uninstall -y -q bgutil-ytdlp-pot-provider >/dev/null 2>&1 || true
fi
# meilleure qualité jusqu'à 1080p (le replay d'un direct vertical est en 720×1280 ou 1080×1920)
dl() { yt-dlp --no-playlist --no-warnings -q --retries 10 --fragment-retries 20 --concurrent-fragments 4 \
         -f "bv*[height<=1920][ext=mp4]+ba[ext=m4a]/bv*[height<=1920]+ba/b" --merge-output-format mp4 \
         -o "$DEST/live_%(id)s.%(ext)s" "${XA[@]}" "$@" "$LIEN" 2> "$ERR"; }
ok() { ls "$DEST"/*.mp4 >/dev/null 2>&1; }
# plusieurs « clients » YouTube : chacun est filtré différemment (android_vr et web_safari passent souvent sans jeton)
for essai in 1 2 3 4 5; do
  case $essai in 2) V=(--extractor-args "youtube:player_client=tv");; 3) V=(--extractor-args "youtube:player_client=mweb");;
    4) V=(--extractor-args "youtube:player_client=android_vr");; 5) V=(--extractor-args "youtube:player_client=web_safari");; *) V=();; esac
  dl "${V[@]}" && ok && { [ "$essai" -gt 1 ] && echo "Replay récupéré (client YouTube n°$essai)"; exit 0; }
  sleep 6
done
if grep -qiE 'not a bot|sign in|403' "$ERR"; then
  K=/usr/share/keyrings/cloudflare-warp-archive-keyring.gpg
  if timeout 300 bash -c "curl -fsSL --retry 3 https://pkg.cloudflareclient.com/pubkey.gpg | sudo gpg --yes --dearmor --output $K \
       && echo 'deb [signed-by=$K] https://pkg.cloudflareclient.com/ $(lsb_release -cs) main' | sudo tee /etc/apt/sources.list.d/cloudflare-client.list >/dev/null \
       && sudo apt-get update -qq -o Dir::Etc::sourcelist=/etc/apt/sources.list.d/cloudflare-client.list -o Dir::Etc::sourceparts=- \
       && sudo apt-get install -y -qq --no-install-recommends cloudflare-warp" >/dev/null 2>&1; then
    for i in 1 2 3 4 5; do warp-cli --accept-tos status >/dev/null 2>&1 && break; sleep 3; done
    warp-cli --accept-tos registration new >/dev/null 2>&1 || true
    warp-cli --accept-tos mode proxy >/dev/null 2>&1 || true
    warp-cli --accept-tos connect >/dev/null 2>&1 || true
    for i in $(seq 1 15); do curl -s --max-time 10 -x socks5h://127.0.0.1:40000 https://www.cloudflare.com/cdn-cgi/trace | grep -q '^warp=on' && break; sleep 2; done
    { dl --proxy socks5://127.0.0.1:40000 && ok; } && { echo "Replay récupéré via Cloudflare WARP"; exit 0; }
    if curl -s --max-time 10 -x socks5h://127.0.0.1:40000 https://www.cloudflare.com/cdn-cgi/trace | grep -q '^warp=on'; then
      for c in tv android_vr web_safari; do
        { dl --proxy socks5://127.0.0.1:40000 --extractor-args "youtube:player_client=$c" && ok; } && { echo "Replay récupéré via Cloudflare WARP ($c)"; exit 0; }
      done
      echo "Cloudflare WARP connecté, mais YouTube refuse aussi"
    else echo "Cloudflare WARP : connexion impossible"; fi
  else echo "Cloudflare WARP : installation impossible"
  fi
fi
echo "yt-dlp : $(grep -m1 -iE 'error' "$ERR" | cut -c1-220)"
exit 1
