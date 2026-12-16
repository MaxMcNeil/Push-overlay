#!/usr/bin/env bash
# 🎙️ Podcast — récupère le SCRIPT de l'épisode écrit par OSINT-teleprompter- (style « podcast ») : chapitres, script,
# fiche YouTube, post. Aucun nom à retenir : SCRIPT vide = le DERNIER podcast écrit, quelle que soit la branche ;
# sinon le nom (ou le début du nom) de son dossier dans prompter/ (ex. 2026-12-17_09h12_euro).
# Produit input/script/ (chapitres.txt, script_annote.md, description.txt, post-communaute.txt, requete.json…) ;
# écrit dossier= langue= dans GITHUB_OUTPUT. Sans script trouvé : le podcast part quand même (chapitres sans titres).
set -uo pipefail
out() { echo "$1=$2" >> "${GITHUB_OUTPUT:-/dev/null}"; }
DEPOT="${DEPOT_SCRIPTS:-MaxMcNeil/OSINT-teleprompter-}"
rm -rf /tmp/osint input/script; mkdir -p input/script
git clone -q --filter=blob:none --no-checkout "https://github.com/$DEPOT" /tmp/osint || { echo "::warning::Dépôt $DEPOT illisible : pas de script."; exit 0; }
cd /tmp/osint
git fetch -q origin '+refs/heads/*:refs/remotes/origin/*' || true
WANT="$(echo "${SCRIPT:-}" | xargs || true)"
# dernier commit (toutes branches) qui a écrit un chapitres.txt — un dossier précis si SCRIPT est rempli
L=$(git log --remotes=origin --format='%H' --name-only --diff-filter=AM -- 'prompter/*/chapitres.txt' 2>/dev/null \
  | awk -v w="$WANT" '/^[0-9a-f]{40}$/{c=$0;next} NF{split($0,p,"/"); if(w==""||index(p[2],w)==1){print c" "$0; exit}}')
[ -n "$L" ] || { echo "::warning::Aucun script de podcast trouvé dans $DEPOT${WANT:+ (dossier « $WANT »)} : chapitres sans titres."; exit 0; }
C=${L%% *}; F=${L#* }; D=$(dirname "$F")
for f in $(git ls-tree --name-only "$C" "$D/"); do git show "$C:$f" > "$OLDPWD/input/script/$(basename "$f")" 2>/dev/null || true; done
cd "$OLDPWD"
LG=$(jq -r '.langue // empty' input/script/requete.json 2>/dev/null || true)
echo "Script du podcast : $D (${LG:-langue ?})"; echo "::notice::Script utilisé : $D"
out dossier "$(basename "$D")"; out langue "${LG:-}"
