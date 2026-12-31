# État — Push-overlay

Ce qui bloque, pourquoi, quand ça se débloque et quoi faire.

<!-- workflows:start -->
## Workflows

_Vérifié le 31/12/2026 à 17:23 (heure italienne), automatiquement à la fin de chacun de tes lancements (aucune exécution planifiée)._

- ℹ️ **Build Video** : dernier lancement annulé (31/12 à 17:23) — à la main ou remplacé par un plus récent ; dernier succès le 23/12 à 16:06 · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/52998117087)
- ✅ **Debug Beauté (temporaire)** : dernier lancement réussi (20/12 à 00:17) · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/50552606246)
- ✅ **Émission radio** : dernier lancement réussi (23/12 à 00:37) · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/51190468105)
- ✅ **Faceless live arabic** : dernier lancement réussi (25/12 à 14:52) · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/51792178771)
- ℹ️ **🎙️ Podcast (grand dossier)** : jamais lancé (ou en cours)
- ✅ **Publier un live écrit à la main (temporaire)** : dernier lancement réussi (15/12 à 13:36) · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/49541350218)
- ❌ **Sujets du jour Golfe (3 textes arabes à lire → vidéos Faceless)** : dernier lancement en échec (20/12 à 20:22, failure), 4 échecs d'affilée — dernier succès le 10/12 à 13:28 · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/50663996797)
  - **Cause** : quota ou limite atteint chez Gemini (Google IA) (étape « sujets → Actu du Golfe + écriture des 3 sujets (arabe, valeur ajoutée, faits vérifiés) »)
  - **Quoi faire** : se débloque demain à 9 h 01 (remise à zéro des quotas Google)
  - Message : `"message":"API rate limit exceeded",`
- ✅ **Ranger les releases** : dernier lancement réussi (24/10 à 20:22) · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/40120369392)
- ❌ **Video to Shorts** : dernier lancement en échec (31/12 à 17:13, failure) — dernier succès le 29/12 à 12:30 · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/52996342742)
  - **Cause** : erreur dans le programme (pas un problème de quota ni de clé) (étape « render (01) → Rendu du short (identité Shorts, 2e essai en mode sûr si besoin) »)
  - **Quoi faire** : à corriger dans le code : transmets la ligne d'erreur ci-dessous
  - Message : `at checkExecSyncError (node:child_process:916:11)`
- ✅ **War Room Golfe (Gulf Think-Tank, arabe)** : dernier lancement réussi (28/11 à 14:03) · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/46143462201)
- ✅ **War Room visible (toi plein écran)** : dernier lancement réussi (24/12 à 17:55) · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/51627942320)
- ✅ **War Room du jour** : dernier lancement réussi (24/12 à 12:24) · [voir](https://github.com/MaxMcNeil/Push-overlay/actions/runs/51563271547)

<!-- workflows:end -->
