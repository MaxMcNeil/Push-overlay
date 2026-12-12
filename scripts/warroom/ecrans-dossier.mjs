// scripts/warroom/ecrans-dossier.mjs — RÉTENTION : plusieurs écrans par dossier.
// Mesuré sur les vrais lives : une image qui ne bouge pas fait partir les spectateurs qui arrivent du fil des Shorts.
// Chaque dossier est donc découpé en PARTIES d'environ 60 à 90 s de lecture (75 s visées), coupées entre deux phrases,
// et chaque partie a son propre écran (même dossier, un fait clé différent mis en avant).
//
// Compatibilité avec l'appli Prompteur (inchangée) : elle lit le PREMIER nombre après « ▶ DOSSIER » et affiche
// wr-<nombre>.webm/mp4. Chaque écran reçoit donc un NUMÉRO GLOBAL unique (1, 2, 3… sur tout le live), et le numéro du
// dossier (« 2/5 ») est écrit APRÈS, pour le présentateur :
//   ▶ DOSSIER 4 · 2/5 · CORRUPTION · 03:12      ← 1er écran du dossier 2 (titre du dossier en dessous)
//   ▶ DOSSIER 5 · 2/5 (suite) · 04:27           ← 2e écran du même dossier
// Le workflow compte les DOSSIERS avec les seules lignes « · i/N · » (jamais les « (suite) »).
//
// WARROOM_ECRAN_S : durée visée d'un écran en secondes (défaut 75) ; 0 = un seul écran par dossier (ancien comportement).

const _e = process.env.WARROOM_ECRAN_S;
const CIBLE_S = _e === undefined || String(_e).trim() === "" || !Number.isFinite(Number(_e)) ? 75 : Number(_e);
const MAX_PARTIES = 4;                      // jamais plus de 4 écrans pour un même dossier
const mots = (t) => String(t).split(/\s+/).filter(Boolean).length;

/** Découpe un texte en parties d'environ CIBLE_S secondes de lecture, uniquement entre deux phrases. */
export function decouper(texte, wpm, cibleS = CIBLE_S) {
  const tx = String(texte || "").trim();
  if (!tx) return [""];
  const total = mots(tx);
  const cible = Math.max(40, Math.round((wpm * cibleS) / 60));
  if (!(cibleS > 0) || total < cible * 1.5) return [tx];             // dossier court : un seul écran
  const m = Math.min(MAX_PARTIES, Math.max(1, Math.round(total / cible)));
  if (m <= 1) return [tx];
  const phrases = tx.split(/(?<=[.!?…؟])\s+/).filter(Boolean);
  if (phrases.length < m) return [tx];                                  // pas assez de phrases pour couper proprement
  const parts = [];
  let cur = [], n = 0, reste = total;
  for (let k = 0; k < phrases.length; k++) {
    const p = phrases[k], w = mots(p);
    const restantes = m - parts.length;                                 // parties encore à remplir (dont la courante)
    const vise = reste / restantes;
    // on ferme la partie quand elle a atteint sa part (et qu'il reste assez de phrases pour les suivantes)
    if (cur.length && restantes > 1 && n + w / 2 > vise && phrases.length - k >= restantes - 1) {
      parts.push(cur.join(" ")); reste -= n; cur = []; n = 0;
    }
    cur.push(p); n += w;
  }
  if (cur.length) parts.push(cur.join(" "));
  // garde-fou : aucune partie minuscule (moins de 35 % de la cible) → fusion avec la précédente
  for (let i = parts.length - 1; i > 0; i--) if (mots(parts[i]) < cible * 0.35) { parts[i - 1] += " " + parts[i]; parts.splice(i, 1); }
  if (mots(parts[0]) < cible * 0.35 && parts.length > 1) { parts[1] = parts[0] + " " + parts[1]; parts.shift(); }
  return parts;
}

/** Fait clé mis en avant sur l'écran n° p d'un dossier (0 = vue d'ensemble, aucun fait mis en avant). */
export function focusPour(p, nbFaits) {
  if (p <= 0 || !(nbFaits > 0)) return null;
  return (p - 1) % nbFaits;
}

// RÉTENTION — MICRO-RELANCE À CHAQUE CHANGEMENT D'ÉCRAN (toutes les 60 à 90 s) : le spectateur qui arrive du fil des Shorts au
// milieu d'un dossier décide en quelques secondes ; il entend donc, au début de chaque écran « (suite) », UNE phrase qui lui dit
// de quoi on parle (le titre du dossier) et le fait mis en avant à l'écran au même moment. Formules en rotation, jamais « nous ».
// DÉSACTIVÉE par défaut depuis le 12/12 (le bandeau overlay dit déjà le sujet) ; WARROOM_RELANCE_ECRAN=1 pour la réactiver.
const RELANCE_ON = String(process.env.WARROOM_RELANCE_ECRAN ?? "0").trim() === "1";   // 12/12 : désactivée par défaut (le bandeau suffit)
const INTROS = {
  fr: ["Vous arrivez ? Le dossier :", "Pour ceux qui viennent d'arriver :", "Je le redis pour ceux qui arrivent :", "Vous venez d'arriver ? En deux mots :"],
  ar: ["وصلتم للتو؟ الملف:", "لمن وصل الآن:", "أعيد لمن انضم للتو:", "باختصار لمن يتابع الآن:"],
};
const nu = (x) => String(x || "").replace(/[«»"“”]/g, "").replace(/\s+/g, " ").trim().replace(/[\s.…!?؟:;,،]+$/, "");
/** Phrase de relance dite au début de l'écran n° p (p ≥ 1) d'un dossier. */
export function relanceEcran({ p, titre, fait, golfe, k = 0 }) {
  const t = nu(titre);
  if (!RELANCE_ON || p < 1 || !t) return "";
  const L = INTROS[golfe ? "ar" : "fr"];
  const f = nu(fait);
  return `${L[k % L.length]} ${t}.${f && f !== t ? ` ${f}.` : ""}`;
}

/** Lignes du prompteur pour UN dossier + liste de ses écrans. `ecran0` = premier numéro d'écran global libre.
 *  texteLu = tout ce qui est lu pour ce dossier (relances comprises), pour le minutage. */
export function blocDossier({ i, total, categorie, titre, texte, faits, t0, wpm, ecran0, golfe, mmss }) {
  const parties = decouper(texte, wpm);
  const lignes = [], ecrans = [], lus = [];
  let t = t0;
  parties.forEach((tx, p) => {
    const ecran = ecran0 + p, focus = focusPour(p, (faits || []).length);
    const rel = relanceEcran({ p, titre, fait: focus == null ? "" : faits[focus], golfe, k: ecran0 + p });
    if (p === 0) lignes.push(`▶ DOSSIER ${ecran} · ${i}/${total} · ${categorie} · ${mmss(t)}`, `« ${titre} »`, "", tx, "");
    else lignes.push(`▶ DOSSIER ${ecran} · ${i}/${total} ${golfe ? "(تابع)" : "(suite)"} · ${mmss(t)}`, "", ...(rel ? [rel, ""] : []), tx, "");
    ecrans.push({ ecran, focus });
    const lu = rel ? `${rel} ${tx}` : tx;
    lus.push(lu);
    t += (mots(lu) / wpm) * 60;
  });
  return { lignes, ecrans, prochain: ecran0 + parties.length, texteLu: lus.join(" ") };
}
