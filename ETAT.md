# État — Push-overlay

Ce qui bloque, pourquoi, quand ça se débloque et quoi faire.

<!-- workflows:start -->
## Workflows

_Vérifié le 20/12/2026 à 17:16 (heure italienne), automatiquement à la fin de chacun de tes lancements (aucune exécution planifiée)._

- ✅ **Build Video** : dernier lancement réussi (15/12 à 10:50) · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/49509928817)
- ✅ **Debug Beauté (temporaire)** : dernier lancement réussi (20/12 à 00:17) · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/50552606246)
- ✅ **Émission radio** : dernier lancement réussi (04/12 à 10:18) · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/47303946369)
- ✅ **Faceless live arabic** : dernier lancement réussi (04/12 à 11:56) · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/47305270356)
- ℹ️ **🎙️ Podcast (grand dossier)** : jamais lancé (ou en cours)
- ✅ **Publier un live écrit à la main (temporaire)** : dernier lancement réussi (15/12 à 13:36) · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/49541350218)
- ❌ **Sujets du jour Golfe (3 textes arabes à lire → vidéos Faceless)** : dernier lancement en échec (19/12 à 20:06, failure), 3 échecs d'affilée — dernier succès le 10/12 à 13:28 · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/50521960388)
  - **Cause** : quota ou limite atteint chez Gemini (Google IA) (étape « sujets → Actu du Golfe + écriture des 3 sujets (arabe, valeur ajoutée, faits vérifiés) »)
  - **Quoi faire** : se débloque demain à 9 h 01 (remise à zéro des quotas Google)
  - Message : `Gemini gemini-3.7-flash (clé 1/1) : quota atteint (429, quota du JOUR de ce modèle) [GenerateRequestsPerDayPerProjectPerModel-FreeTier] → modèle suivant`
- ✅ **Ranger les releases** : dernier lancement réussi (24/10 à 20:22) · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/40120369392)
- ❌ **Video to Shorts** : dernier lancement en échec (20/12 à 17:16, failure) — dernier succès le 19/12 à 22:30 · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/50625139835)
  - **Cause** : YouTube bloque les serveurs de GitHub (vérification anti-robot) (étape « select → Récupérer la vidéo source (Release, Google Drive ou lien) »)
  - **Quoi faire** : rien à corriger dans le code : contournement nécessaire (analyse par Gemini, téléphone, ou cookies d'un compte secondaire)
  - Message : `yt-dlp : ERROR: [youtube] rXbEVF4GNSM: Sign in to confirm you’re not a bot. This helps protect our community. Use --cookies-from-browser or --cookies for the authentication. See  https://github.com/yt-dlp/yt-dlp/wiki/FAQ`
- ✅ **War Room Golfe (Gulf Think-Tank, arabe)** : dernier lancement réussi (28/11 à 14:03) · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/46143462201)
- ℹ️ **War Room visible (toi plein écran)** : dernier lancement annulé (25/11 à 08:02) — à la main ou remplacé par un plus récent · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/45563693994)
- ❌ **War Room du jour** : dernier lancement en échec (13/12 à 14:09, failure), 2 échecs d'affilée — dernier succès le 12/12 à 14:24 · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/49106381269)
  - **Cause** : quota ou limite atteint chez Gemini (Google IA) (étape « warroom → Collecte de l'actu + écriture du script »)
  - **Quoi faire** : se débloque demain à 9 h 01 (remise à zéro des quotas Google)
  - Message : `Gemini gemini-3.6-flash (clé 1/1) : quota atteint (429, quota du JOUR de ce modèle) [GenerateRequestsPerDayPerProjectPerModel-FreeTier] → modèle suivant`

<!-- workflows:end -->
