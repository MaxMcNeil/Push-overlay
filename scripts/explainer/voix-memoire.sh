#!/usr/bin/env bash
# voix-memoire.sh lire|garder — la transcription d'une voix est gardée avec son empreinte : même voix → mêmes mots, donc mêmes
# questions à l'IA (déjà payées). Voix différente d'un seul octet → nouvelle transcription.
set -uo pipefail
non() { [ "${1:-}" = garder ] && exit 0; exit 1; }          # garder : jamais bloquant ; lire : 1 = rien en mémoire, on transcrit
[ -n "${IA_MEMOIRE_DIR:-}" ] || non "$1"
[ "$1" = lire ] && [ "${IA_MEMOIRE:-oui}" = non ] && exit 1
V=$(ls input/voice.wav 2>/dev/null) || non "$1"
F="$IA_MEMOIRE_DIR/voix-$(sha256sum "$V" | cut -c1-32)"
case "$1" in
  lire) [ -s "$F.json" ] && [ -s "$F.txt" ] && jq -e '.words|length>0' "$F.json" >/dev/null 2>&1 || exit 1
        mkdir -p content; cp "$F.json" content/transcript.json; cp "$F.txt" content/script.txt; echo "💾 Transcription déjà faite pour cette voix : reprise." ;;
  garder) [ -s content/transcript.json ] && [ -s content/script.txt ] && mkdir -p "$IA_MEMOIRE_DIR" && cp content/transcript.json "$F.json" && cp content/script.txt "$F.txt"; exit 0 ;;
esac
