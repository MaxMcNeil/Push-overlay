#!/usr/bin/env bash
# 🐑 Programme le Short d'AVANT-LIVE dans l'heure qui suit (liveYOUTUBE-AUTO → « programmer-post »), quelles que soient
# les conditions. Usage : programmer-post.sh <tag de la release> <dossier contenant post-communaute-moutons.json> <fr|ar>
# Jamais bloquant : si quelque chose manque, on le dit et le workflow continue.
TAG="$1"; DIR="$2"; CH="${3:-fr}"
J="$DIR/post-communaute-moutons.json"
[ -s "$DIR/communaute.json" ] && { l=$(jq -r ".lang // empty" "$DIR/communaute.json" 2>/dev/null); [ "$l" = ar ] && CH=ar || { [ -n "$l" ] && CH=fr; }; }
[ -s "$J" ] || { echo "Short moutons : pas de fiche → rien à programmer"; exit 0; }
[ "${3:-fr}" = ar ] && { echo "Chaîne arabe : pas de Short moutons (seul le post Communauté est gardé)"; exit 0; }
[ -n "${PUBLI_TOKEN:-}" ] || { echo "::warning::Secret PUBLI_TOKEN absent : le Short 🐑 reste dans la release $TAG (non programmé)."; exit 0; }
P=$(jq -c --arg t "$TAG" --arg c "$CH" --arg d "${REPO:-MaxMcNeil/Push-overlay}" \
  '{event_type:"programmer-post",client_payload:{tag:$t,chaine:$c,depot:$d,fichier:"post-communaute-moutons.mp4",titre:.titre,description:.description,tags:.tags,dans_min:"60"}}' "$J")
curl -fsS -X POST -H "Authorization: Bearer $PUBLI_TOKEN" -H "Accept: application/vnd.github+json" \
  "https://api.github.com/repos/${DEPOT_PUBLICATION:-MaxMcNeil/liveYOUTUBE-AUTO}/dispatches" -d "$P" \
  && { echo "🐑 Short d'avant-live : programmation demandée (publication dans l'heure)"; [ -n "${GITHUB_STEP_SUMMARY:-}" ] && echo "### 🐑 Short d'avant-live programmé dans l'heure (liveYOUTUBE-AUTO)" >> "$GITHUB_STEP_SUMMARY"; } \
  || echo "::warning::Programmation du Short 🐑 refusée : il reste dans la release $TAG."
exit 0
