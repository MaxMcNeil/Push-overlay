#!/data/data/com.termux/files/usr/bin/bash
# 🎙 COMMENTAIRE D'UNE VIDÉO — lancé TOUT SEUL par le Prompteur quand tu as lu ton script « commentaire » jusqu'au bout.
#   1) attend la fin de ton enregistrement (caméra du téléphone : le fichier le plus récent qui ne grossit plus) ;
#   2) regarde s'il y a du fond vert derrière toi (quelques images, sans IA) ;
#   3) l'envoie dans Google Drive → « montage-joints », sous un nom « moi-commentaire-… » (là où est déjà la vidéo commentée) ;
#   4) lance le bon traitement : fond vert → « replace-background-beauty », sinon → « yeux-sans-fond-vert », avec la chaîne
#      enchaînée « Montage LV final » en mode « commentaire d'une vidéo » (la vidéo commentée est reprise toute seule).
# À la main (même effet) : bash <(curl -fsSL https://raw.githubusercontent.com/MaxMcNeil/Push-overlay/main/scripts/termux/commentaire.sh)
# Écran noir (objectif caché) = SANS VISAGE → « Faceless live arabic » (ta voix + extraits de la vidéo commentée).
# Journal : ~/commentaire.log ; notification à chaque étape si Termux:API est installé.
set -uo pipefail
# arrêt brutal (Android qui tue Termux, économie de batterie) : on le DIT au lieu de mourir en silence
trap 'notif "✗ Arrêté par Android (économie de batterie ?). Réglage Honor : Batterie → Lancement d applications → Termux : tout autoriser. Puis relance : bash ~/.commentaire.sh ${DEBUT:-0}"; exit 1' TERM HUP INT
DEBUT="${1:-0}"            # heure (secondes) où tu as chargé le script dans le Prompteur : seules les vidéos tournées après comptent
JOINTS="montage-joints"; VDO="MaxMcNeil/vdo-BACKGROUND-replace-GREEN-"
# notification Android : en arrière-plan et limitée à 5 s — sans l'appli Termux:API, « termux-notification » reste bloquée
# pour toujours (c'est ce qui figeait le script juste après « j'attends la fin de ton enregistrement »)
notif() { echo "$(date +%H:%M:%S) $1"; command -v termux-notification >/dev/null && { timeout 5 termux-notification --id commentaire --title "🎙 Commentaire" --content "$1" >/dev/null 2>&1 </dev/null & } ; true; }
for o in rclone gh ffmpeg; do command -v "$o" >/dev/null || pkg install -y "$o" >/dev/null 2>&1; done
gh auth status >/dev/null 2>&1 || { notif "✗ gh non connecté dans Termux : « gh auth login » une fois, puis relance la ligne du journal"; exit 1; }
[ -d ~/storage/shared ] || { termux-setup-storage; notif "✗ Autorise l'accès aux fichiers (fenêtre Android), puis relance"; exit 1; }
REMOTE=$(rclone listremotes 2>/dev/null | grep -m1 -x 'gdrive:' || rclone listremotes 2>/dev/null | head -1); REMOTE="${REMOTE%:}"
[ -n "$REMOTE" ] || { notif "✗ Google Drive non relié à Termux (rclone config)"; exit 1; }

dernier() {   # la vidéo la plus récente de l'appareil photo (plus de 300 Ko), tournée après le chargement du script.
              # Sans « find » (celui de certains téléphones ne voit rien dans le stockage partagé) : simple liste + stat
  local best="" bt=0 f t z lim=$(( DEBUT > 0 ? DEBUT - 300 : 0 ))
  shopt -s nullglob nocaseglob
  for f in ~/storage/shared/DCIM/*.{mp4,mov,mkv,webm,3gp} ~/storage/shared/DCIM/*/*.{mp4,mov,mkv,webm,3gp} \
           ~/storage/shared/Movies/*.{mp4,mov,mkv,webm,3gp} ~/storage/shared/Movies/*/*.{mp4,mov,mkv,webm,3gp}; do
    t=$(stat -c %Y "$f" 2>/dev/null) || continue; z=$(stat -c %s "$f" 2>/dev/null) || continue
    [ "$z" -gt 300000 ] && [ "$t" -ge "$lim" ] && [ "$t" -gt "$bt" ] && { best="$f"; bt=$t; }
  done
  shopt -u nullglob nocaseglob
  printf '%s' "$best"
}
notif "Script lu jusqu'au bout : j'attends la fin de ton enregistrement…"
F=""; t0=$(date +%s)
# 2e argument facultatif : le chemin exact de la vidéo (secours si la recherche automatique ne la voit pas)
if [ -n "${2:-}" ] && [ -f "$2" ]; then F="$2"; notif "Vidéo donnée : $(basename "$F")"; fi
while [ -z "$F" ]; do
  F=$(dernier)
  if [ -n "$F" ]; then
    a=$(stat -c %s "$F"); sleep 20; b=$(stat -c %s "$F" 2>/dev/null || echo 0)
    age=$(( $(date +%s) - $(stat -c %Y "$F" 2>/dev/null || echo 0) ))
    [ "$a" = "$b" ] && [ "$age" -ge 15 ] && break          # le fichier ne grossit plus : l'enregistrement est arrêté
    F=""                                                    # encore en cours d'enregistrement : on réessaie
  else
    sleep 20
  fi
  [ $(( $(date +%s) - t0 )) -lt 2700 ] || { notif "✗ Aucun enregistrement terminé en 45 min. Arrête l'enregistrement puis relance : bash ~/.commentaire.sh $DEBUT"; exit 1; }
done
notif "Enregistrement trouvé : $(basename "$F") ($(du -h "$F" | cut -f1))"
# 🛟 FILET DE SÉCURITÉ (26/12/2026) : si Android coupe Termux en plein travail (rien ne peut alors s'afficher), la commande de
# reprise EXACTE est déjà prête dans ~/reprendre-commentaire.sh ; elle s'affiche en gros à la prochaine ouverture de Termux
# (et dans ce journal). Elle disparaît toute seule dès que le montage est lancé.
printf '#!/data/data/com.termux/files/usr/bin/bash\n# reprise du commentaire coupé (%s)\ntermux-wake-lock 2>/dev/null; curl -fsSL https://raw.githubusercontent.com/MaxMcNeil/Push-overlay/main/scripts/termux/commentaire.sh -o ~/.commentaire.sh && bash ~/.commentaire.sh 0 "%s" 2>&1 | tee -a ~/commentaire.log; termux-wake-unlock 2>/dev/null\n' "$(date '+%d/%m %H:%M')" "$F" > ~/reprendre-commentaire.sh
echo "$(date +%H:%M:%S) 🛟 Si ça s'arrête avant « Montage lancé », tape : bash ~/reprendre-commentaire.sh"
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

# fond vert ? 5 images réduites à 32×18 : part des pixels franchement verts
dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$F" 2>/dev/null | cut -d. -f1); dur=${dur:-60}
vert=0; tot=0; lum=0
for pc in 10 30 50 70 90; do
  r=$(ffmpeg -nostdin -loglevel error -ss $(( dur * pc / 100 )) -i "$F" -frames:v 1 -vf scale=32:18 -f rawvideo -pix_fmt rgb24 - 2>/dev/null \
      | od -An -tu1 -v | awk '{for(i=1;i<=NF;i++)a[n++]=$i} END{v=0;t=0;l=0;for(i=0;i+2<n;i+=3){r=a[i];g=a[i+1];b=a[i+2];t++;l+=(r+g+b)/3;if(g>70&&g>r+25&&g>b+25)v++}printf "%d %d %d\n",v,t,l}')
  set -- $r; vert=$(( vert + ${1:-0} )); tot=$(( tot + ${2:-0} )); lum=$(( lum + ${3:-0} ))
done
moy=$(( tot > 0 ? lum / tot : 0 ))      # luminosité moyenne 0–255 : écran noir (objectif caché) = sans visage
pct=$(( tot > 0 ? vert * 100 / tot : 0 ))

# ---------------------------------------------------------------------------------------------------------------------
# 🕶 SANS VISAGE (écran noir : objectif caché, chaîne arabe) → « Faceless live arabic » : ta VOIX seule + les extraits
# de la vidéo commentée (coupés ici d'après passages.json du script) ; à chaque « اسمعوا هذا » l'extrait se joue avec son son,
# ta voix attend puis reprend ; cartes, carte et drapeau du pays, photos de presse vérifiées, miniature sans visage, fiche
# optimisée, Première horizontale + direct vertical (publication automatique). Jamais d'écran noir dans la vidéo publiée.
# ⚡ SHORT (choisi au partage) : même chemin avec ou sans visage — le Montage voit l'écran noir et met à la place de ta
# caméra la vidéo commentée (ou la page du document), sous-titres, drapeau du pays en arabe (28/12/2026)
COURT=""
if [ "$moy" -lt 25 ]; then
  OSC="MaxMcNeil/OSINT-teleprompter-"
  derc=$(gh api "repos/$OSC/contents/prompter" -q '[.[]|select(.type=="dir" and (.name|test("_commentaire-")))|.name]|sort|last' 2>/dev/null)
  case "$derc" in *_commentaire*-short-*) COURT=1; notif "⚡ Short sans visage (écran noir) : voix + vidéo commentée / document → Short publié" ;; esac
fi
if [ "$moy" -lt 25 ] && [ -z "$COURT" ]; then
  notif "Écran noir (luminosité $moy) → montage SANS VISAGE (ta voix + extraits de la vidéo commentée)"
  W="$HOME/.commentaire-sv"; rm -rf "$W"; mkdir -p "$W"
  ffmpeg -nostdin -loglevel error -y -i "$F" -vn -ac 1 -c:a aac -b:a 128k "$W/voix-commentaire.m4a" || { notif "✗ Son de l'enregistrement illisible"; exit 1; }
  OS="MaxMcNeil/OSINT-teleprompter-"
  command -v jq >/dev/null || pkg install -y jq >/dev/null 2>&1
  n=0; vid=""
  # 📄 COMMENTAIRE D'UN DOCUMENT (27/12/2026) : si le commentaire écrit le plus récent est celui d'un document (PDF / photo),
  # ta voix part avec la liste des citations et les pages : le document s'affiche en grand quand tu le cites, surligné au fil
  # de ta voix (même rendu que le montage avec visage) — pas d'extraits vidéo à couper
  der=$(gh api "repos/$OS/contents/prompter" -q '[.[]|select(.type=="dir" and (.name|test("_commentaire-")))|.name]|sort|last' 2>/dev/null)
  case "$der" in *_commentaire-doc-*)
    command -v zip >/dev/null || pkg install -y zip >/dev/null 2>&1
    mkdir -p "$W/pages"
    if gh api -H "Accept: application/vnd.github.raw" "repos/$OS/contents/prompter/$der/document.json" > "$W/commentaire-document.json" 2>/dev/null \
       && [ -s "$W/commentaire-document.json" ] && rclone copy "$REMOTE:montage-documents/$der" "$W/pages" -q --retries 3 \
       && ls "$W"/pages/*.jpg >/dev/null 2>&1 && (cd "$W/pages" && zip -q -r ../document-pages.zip .); then
      notif "📄 Commentaire d'un document : $(ls "$W"/pages | wc -l) page(s) — affichées quand tu les cites"
      TAG="voix-commentaire-$(date +%Y%m%d-%H%M)"
      gh release create "$TAG" -R MaxMcNeil/Push-overlay -t "🕶 Commentaire d'un document sans visage — $(date "+%d/%m %H:%M")" \
         -n "Voix du commentaire + document commenté (citations et pages). Faceless live arabic s'en charge." \
         "$W/voix-commentaire.m4a" "$W/commentaire-document.json" "$W/document-pages.zip" >/dev/null \
        || { notif "✗ Dépôt sur GitHub impossible (réseau ?) : relance bash ~/.commentaire.sh $DEBUT"; exit 1; }
      for i in 1 2 3; do
        if gh workflow run faceless-live-arabic.yml -R MaxMcNeil/Push-overlay -f source="$TAG" -f extraits=tout -f format="les deux"; then
          notif "✓ Montage sans visage lancé (ta voix + le document affiché quand tu le cites → Première + direct). Rien d'autre à faire."
          rm -f ~/reprendre-commentaire.sh; rm -rf "$W"; exit 0
        fi
        sleep 15
      done
      notif "✗ Faceless non lancé : lance « Faceless live arabic » à la main, source = $TAG"; exit 1
    fi
    notif "✗ Document commenté introuvable (pages absentes de Drive montage-documents/$der) : montage NON lancé"; exit 1 ;;
  esac
  # le commentaire le plus récent DONT la vidéo commentée est bien dans Drive (un essai fait sur une branche n'y dépose rien :
  # il ne doit jamais masquer le vrai) — 5 derniers commentaires essayés, du plus récent au plus ancien
  for dos in $(gh api "repos/$OS/contents/prompter" -q '[.[]|select(.type=="dir" and (.name|test("_commentaire-")))|.name]|sort|reverse|.[0:5]|.[]' 2>/dev/null); do
    gh api -H "Accept: application/vnd.github.raw" "repos/$OS/contents/prompter/$dos/passages.json" > "$W/passages.json" 2>/dev/null || continue
    v=$(jq -r '.video // empty' "$W/passages.json"); [ -n "$v" ] || continue
    if rclone copyto "$REMOTE:$JOINTS/$v" "$W/source.${v##*.}" -q --retries 3; then vid="$v"; notif "Vidéo commentée : $v"; break; fi
  done
  # ▶ LA VIDÉO CONTINUE SOUS TA VOIX (30/12/2026) : les secondes qui SUIVENT chaque extrait, sans le son (suite-00 = après
  # l'ouverture choc, suite-NN = après l'extrait NN). Extrait tout à la fin de la vidéo : les secondes d'avant. Jamais bloquant.
  suite_de() {   # numéro, début, fin, durée voulue
    local D s; D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$W/source.${vid##*.}" 2>/dev/null)
    s=$(awk -v D="${D:-0}" -v a="$2" -v b="$3" -v d="$4" 'BEGIN{ if (D-b>=2.5) printf "%.2f", b; else if (a>=2.5) printf "%.2f", (a>d ? a-d : 0) }')
    [ -n "$s" ] || return 0
    ffmpeg -nostdin -loglevel error -y -ss "$s" -t "$4" -i "$W/source.${vid##*.}" -an -c:v libx264 -preset veryfast -crf 22 -pix_fmt yuv420p "$W/suite-$1.mp4" || rm -f "$W/suite-$1.mp4"
  }
  if [ -n "$vid" ]; then
    if true; then
      while IFS=$'\t' read -r -u 3 k a b t; do
        [ -n "$a" ] || continue
        nom=$(printf '%02d-extrait' "$k")     # numéro seul : l'ordre du script ; le montage reconnaît chaque extrait à ce qu'on y entend
        ffmpeg -nostdin -loglevel error -y -ss "$a" -to "$b" -i "$W/source.${vid##*.}" -c:v libx264 -preset veryfast -crf 21 -c:a aac -b:a 160k "$W/$nom.mp4" && n=$((n+1)) && suite_de "$(printf '%02d' "$k")" "$a" "$b" 5
      done 3< <(jq -r '.passages[] | [.n, .start, .end, .titre] | @tsv' "$W/passages.json")
      # 1 à 3 ouvertures choc (du plus fort au moins fort) → UN fichier joué en entier au tout début du montage
      : > "$W/ouv.txt"; k=0
      while IFS=$'\t' read -r -u 3 a b; do
        [ -n "$a" ] || continue
        ffmpeg -nostdin -loglevel error -y -ss "$a" -to "$b" -i "$W/source.${vid##*.}" -vf "scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,fps=30,format=yuv420p" \
          -c:v libx264 -preset veryfast -crf 21 -c:a aac -ar 48000 -ac 2 -b:a 160k "$W/ouv$k.mp4" && echo "file '$W/ouv$k.mp4'" >> "$W/ouv.txt" && k=$((k+1))
      done 3< <(jq -r '(.ouvertures // [.ouverture])[] | select(. != null) | [.start, .end] | @tsv' "$W/passages.json")
      IFS=$'\t' read -r a b < <(jq -r '((.ouvertures // [.ouverture]) | map(select(. != null)) | last) // empty | [.start, .end] | @tsv' "$W/passages.json") && [ -n "$a" ] && suite_de 00 "$a" "$b" 8
      [ "$k" -gt 0 ] && ffmpeg -nostdin -loglevel error -y -f concat -safe 0 -i "$W/ouv.txt" -c copy "$W/ouverture-choc.mp4" && notif "$k ouverture(s) choc prête(s)"
    fi
  fi
  # le script que tu as lu part avec ta voix : chaque extrait est calé dessus, même si « اسمعوا هذا » est mal entendu (jamais bloquant)
  gh api -H "Accept: application/vnd.github.raw" "repos/$OS/contents/prompter/$dos/script_teleprompter.txt" > "$W/script-prompteur.txt" 2>/dev/null || rm -f "$W/script-prompteur.txt"
  [ -s "$W/script-prompteur.txt" ] || rm -f "$W/script-prompteur.txt"
  if [ "$n" -gt 0 ]; then notif "$n extrait(s) de la vidéo commentée coupés"
  else notif "✗ Extraits introuvables (vidéo commentée absente de Drive) : montage NON lancé — jamais une vidéo sans extraits. Relance le commentaire depuis le partage TikTok/YouTube."; exit 1; fi
  TAG="voix-commentaire-$(date +%Y%m%d-%H%M)"
  gh release create "$TAG" -R MaxMcNeil/Push-overlay -t "🕶 Commentaire sans visage — $(date "+%d/%m %H:%M")" \
     -n "Voix du commentaire + extraits de la vidéo commentée (dans l'ordre du script). Faceless live arabic s'en charge." \
     "$W"/voix-commentaire.m4a $(ls "$W"/ouverture-choc.mp4 2>/dev/null) $(ls "$W"/[0-9][0-9]-*.mp4 2>/dev/null) $(ls "$W"/suite-[0-9][0-9].mp4 2>/dev/null) $(ls "$W"/script-prompteur.txt 2>/dev/null) >/dev/null \
    || { notif "✗ Dépôt sur GitHub impossible (réseau ?) : relance bash ~/.commentaire.sh $DEBUT"; exit 1; }
  for i in 1 2 3; do
    if gh workflow run faceless-live-arabic.yml -R MaxMcNeil/Push-overlay -f source="$TAG" -f extraits=tout -f format="les deux"; then
      notif "✓ Montage sans visage lancé (voix + $n extrait(s) → Première + direct, miniature et fiche). Rien d'autre à faire."
      rm -f ~/reprendre-commentaire.sh
      echo "Suivi : https://github.com/MaxMcNeil/Push-overlay/actions/workflows/faceless-live-arabic.yml"
      rm -rf "$W"; exit 0
    fi
    sleep 15
  done
  notif "✗ Faceless non lancé : lance « Faceless live arabic » à la main, source = $TAG"; exit 1
fi
if [ "$pct" -ge 10 ]; then WF=replace-background-beauty.yml; QUOI="fond vert ($pct % de vert) → retrait du fond + yeux"
else WF=yeux-sans-fond-vert.yml; QUOI="pas de fond vert ($pct %) → yeux seulement"; fi
notif "$QUOI"

N="moi-commentaire-$(date +%Y%m%d-%H%M).$(echo "${F##*.}" | tr 'A-Z' 'a-z')"
notif "Envoi dans Google Drive → $JOINTS/$N …"
rclone mkdir "$REMOTE:$JOINTS" 2>/dev/null || true
ok=0
for i in 1 2 3; do
  rclone copyto "$F" "$REMOTE:$JOINTS/$N" --retries 5 --low-level-retries 20 --drive-chunk-size 64M -q && { ok=1; break; }
  sleep 30
done
[ "$ok" = 1 ] || { notif "✗ Envoi Drive interrompu (réseau ?) : relance bash ~/.commentaire.sh $DEBUT"; exit 1; }

# source vide = « ta vidéo moi… la plus récente de montage-joints » : exactement celle-ci
for i in 1 2 3; do
  # « les deux » : ta vidéo du téléphone est verticale → une version HORIZONTALE est montée aussi, et c'est elle qui part en
  # Première au meilleur créneau (miniature 16:9 avec ton visage, titre, description, tags et hashtags optimisés) ; la verticale
  # part en direct sur la chaîne de sa langue (publication automatique de liveYOUTUBE-AUTO, comme pour tes autres montages)
  # vitesse 1.1 (ta voix garde sa hauteur) comme toute la chaîne fond vert ; yeux bleu clair naturels (réglage par défaut 45)
  if gh workflow run "$WF" -R "$VDO" -f enchainer=true -f vitesse=1.1 -f chaine_mode="commentaire d'une vidéo" -f chaine_format="les deux"; then
    notif "✓ Montage lancé ($QUOI → Montage commentaire → Première + miniature + fiche YouTube). Rien d'autre à faire."
    rm -f ~/reprendre-commentaire.sh
    echo "Suivi : https://github.com/$VDO/actions/workflows/$WF"
    exit 0
  fi
  sleep 15
done
notif "✗ Workflow non lancé : lance « $WF » à la main (Chaîne : oui, mode = commentaire d'une vidéo). Ta vidéo est dans Drive/$JOINTS/$N"
exit 1
