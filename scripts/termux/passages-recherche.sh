#!/data/data/com.termux/files/usr/bin/bash
# PASSAGES YOUTUBE REFUSÉS AU SERVEUR → téléchargés par TON TÉLÉPHONE, puis la vidéo Faceless est refaite avec eux.
#   bash <(curl -fsSL https://raw.githubusercontent.com/MaxMcNeil/Push-overlay/main/scripts/termux/passages-recherche.sh)
# Facultatif : sans cette ligne, la vidéo existe déjà (sans ces passages). Ne touche à rien d'autre :
#   1) lit la liste « passages-telephone.json » de la release 🔎 RECHERCHE (le dernier Faceless) ;
#   2) télécharge UNIQUEMENT ces passages (quelques secondes chacun) sur ton téléphone ;
#   3) les dépose (avec les photos vérifiées de la recherche) dans une nouvelle release « passages-AAAAMMJJ-HHMM » ;
#   4) relance « Faceless live arabic » avec la MÊME voix + ces passages (recherche = non : pas de nouvelle recherche).
set -uo pipefail
REPO=MaxMcNeil/Push-overlay
command -v yt-dlp >/dev/null || pip install -q -U yt-dlp
command -v ffmpeg >/dev/null || pkg install -y ffmpeg
command -v gh >/dev/null || pkg install -y gh
command -v jq >/dev/null || pkg install -y jq
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
gh release download out-recherche -R "$REPO" -p passages-telephone.json -D "$T" 2>/dev/null \
  || { echo "✓ Aucun passage refusé dans la dernière recherche : rien à faire."; exit 0; }
VOIX=$(jq -r '.voix // ""' "$T/passages-telephone.json"); N=$(jq '.passages | length' "$T/passages-telephone.json")
[ "$N" -gt 0 ] || { echo "✓ Aucun passage à récupérer."; exit 0; }
echo "▶ $N passage(s) à télécharger (voix : ${VOIX:-dernière})"
OK=0
for k in $(seq 0 $((N - 1))); do
  ID=$(jq -r ".passages[$k].id" "$T/passages-telephone.json"); A=$(jq -r ".passages[$k].a" "$T/passages-telephone.json")
  B=$(jq -r ".passages[$k].b" "$T/passages-telephone.json")
  NOM=$(jq -r ".passages[$k] | \"recherche-\(.chaine)-\(.sujet)\"" "$T/passages-telephone.json" | tr -cs 'A-Za-z0-9-' '-' | cut -c1-60)
  if yt-dlp -q --no-playlist --download-sections "*$A-$B" --force-keyframes-at-cuts -f "bv*[height<=1080]+ba/b[height<=1080]/b" \
       --merge-output-format mp4 -o "$T/$(printf '%02d' $((k + 1)))-$NOM.%(ext)s" "https://www.youtube.com/watch?v=$ID"; then
    OK=$((OK + 1)); echo "  ✓ passage $((k + 1))"
  else echo "  ✗ passage $((k + 1)) indisponible (vidéo supprimée ?)"; fi
done
[ "$OK" -gt 0 ] || { echo "✗ Aucun passage téléchargé : la vidéo reste telle quelle."; exit 1; }
# les photos de presse vérifiées de la recherche repartent avec (la relance ne refait pas de recherche)
gh release download out-recherche -R "$REPO" -p "*.jpg" -p "*.jpeg" -p "*.png" -p "*.webp" -D "$T" 2>/dev/null || true
TAG="passages-$(date +%Y%m%d-%H%M)"
gh release create "$TAG" -R "$REPO" --prerelease --title "🎬 Passages YouTube récupérés par le téléphone" --notes "Pour la voix ${VOIX:-?}" "$T"/*.mp4 $(ls "$T"/*.jpg "$T"/*.jpeg "$T"/*.png "$T"/*.webp 2>/dev/null) >/dev/null \
  || { echo "✗ Dépôt sur GitHub impossible (connexion ?) : relance la ligne."; exit 1; }
gh api "repos/$REPO/actions/workflows/faceless-live-arabic.yml/dispatches" -f ref=main ${VOIX:+-f "inputs[source]=$VOIX"} \
  -f "inputs[photos]=$TAG" -f "inputs[recherche]=non" >/dev/null \
  && echo "✓ $OK passage(s) déposé(s) ($TAG) — Faceless relancé avec ta même voix. Résultat dans les Releases." \
  || echo "⚠ Passages déposés ($TAG) mais relance impossible : lance « Faceless live arabic » avec photos = $TAG"
