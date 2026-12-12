// scripts/warroom/hygiene.mjs — CONTRÔLE QUALITÉ SANS IA de ce qui est lu ou affiché à l'antenne.
//
// Ces règles ne dépendent d'AUCUN fournisseur d'IA : quand Gemini & co sont saturés (édition « incomplète » du 05/12/2026), elles
// s'appliquent quand même. Constats du 05/12 qu'elles corrigent :
//   • titres coupés au milieu par « … » (« Un homme de 55 ans condamné à 19… », « au moins huit morts dont trois étrangers et… »),
//     repris tels quels dans l'ouverture (« Au programme ce soir : … et. ») ;
//   • mise en forme de modèle laissée dans le texte à lire (« **Déroulement** », « **Analyse** », « (source 6) ») ;
//   • dossier qui commence au milieu de l'histoire (« L'agresseur a été interpellé… ») parce que le contrôle des faits a retiré
//     la phrase d'accroche : le fait choc est remis en tête, tiré du titre réel de l'article (donc des sources).

// petits mots sur lesquels un titre ne finit jamais ; nombres (« à 19 ») non plus : l'unité manquerait
const VIDES_FIN = new Set(("le la les l un une des de du d à au aux et ou ni mais en pour par sur sous dans avec sans dont qui que qu "
  + "après avant contre chez vers entre selon depuis lors son sa ses leur leurs ce cet cette ces plus très trop the of to in on for and a an").split(" "));
const NOMBRES = /^(\d[\d\s.,]*|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingt|trente|quarante|cinquante|soixante|cent|cents|mille|million|millions|milliard|milliards)$/i;
const net = (w) => String(w).toLowerCase().replace(/^[«"“(]+|[»"”),;:.!?…]+$/g, "").replace(/['’]$/, "");
const finFaible = (w) => { const x = net(w); return !x || VIDES_FIN.has(x) || NOMBRES.test(x) || /['’]$/.test(w); };
const majuscule = (s) => s.replace(/^(\s*[«"“]?\s*)(\p{Ll})/u, (m, a, c) => a + c.toUpperCase());

/** Un titre d'écran / de programme n'est jamais coupé au milieu ni terminé par « … », un petit mot ou un nombre. */
export function titreValide(s) {
  const t = String(s || "").trim();
  if (!t || /(\.\.\.|…)\s*$/.test(t)) return false;
  const w = t.split(/\s+/);
  return w.length >= 2 && w.length <= 12 && !finFaible(w[w.length - 1]);
}

/** Raccourcit un titre (≤ max mots) SANS le couper au milieu d'une idée : d'abord à une articulation (« : », « , », « – »),
 *  sinon au dernier mot plein ; jamais de « … ». Première lettre en majuscule. */
export function titreCourt(s, max = 9) {
  let t = String(s || "").replace(/\s+/g, " ").replace(/\s*(\.\.\.|…)\s*$/, "").replace(/^["«»“”\s]+|["«»“”\s]+$/g, "").trim();
  if (!t) return "";
  const tailler = (x) => {
    let w = x.split(/\s+/).filter(Boolean);
    if (w.length > max) w = w.slice(0, max);
    while (w.length > 2 && finFaible(w[w.length - 1])) w.pop();
    return w.join(" ").replace(/[\s,;:–—-]+$/, "");
  };
  if (t.split(/\s+/).length > max) {
    // une articulation donne souvent un titre complet : « Clichy : une élue agressée devant chez elle » → partie la plus parlante
    const parts = t.split(/\s*(?::|;|–|—|\s-\s)\s*|,\s+/).map((x) => x.trim()).filter(Boolean);
    const bonne = parts.find((p) => { const n = p.split(/\s+/).length; return n >= 3 && n <= max; });
    t = bonne || tailler(t);
  }
  t = tailler(t);
  return majuscule(t);
}

/** Retire la mise en forme qu'un modèle laisse parfois dans un texte à LIRE : titres de section en gras ou « # », renvois
 *  « (source 6) », « [source 3] », « (sources 2 et 4) ». Le contenu des passages en gras ordinaires est gardé. */
const SECTIONS = /^(d[ée]roulement|analyse|contexte|accroche|introduction|conclusion|mon analyse|la contre-lecture|contre-lecture|question|r[ée]sum[ée]|faits?|background|chronologie|en bref|d[ée]tails?)$/i;
export function sansMiseEnForme(t) {
  return String(t || "")
    .replace(/^\s{0,3}#{1,6}\s+[^\n]*\n?/gm, "")                                  // lignes de titre markdown
    .replace(/\*\*\s*([^*]{1,60}?)\s*\*\*\s*:?/g, (m, x) => (SECTIONS.test(x.trim().replace(/[:.]$/, "")) ? " " : `${x} `))
    .replace(/__([^_]{1,60})__/g, "$1")
    .replace(/\s*[([]\s*(?:sources?|src\.?|r[ée]f\.?|المصدر|مصدر)\s*(?:n[°o]\s*)?\d{1,2}(?:\s*(?:,|et|&|-|–)\s*\d{1,2})*\s*[)\]]/gi, "")
    .replace(/\s{2,}/g, " ").replace(/\s+([.,;:!?])/g, (m, p) => (/[;:!?]/.test(p) ? ` ${p}` : p)).trim();
}

/** Phrase d'accroche factuelle tirée du titre RÉEL d'un article (donc des sources) : « <titre>, selon <média>. » */
export function accrocheDepuisTitre(titre, media) {
  let t = String(titre || "").replace(/\s+[-–—|]\s+[^-–—|]{2,40}$/, "")
    .replace(/^\s*(DIRECT|VIDÉO|VIDEO|INFO [^.:]{1,25}|EXCLUSIF|PHOTOS?|ENQUÊTE|TÉMOIGNAGE)\s*[.:]\s*/i, "")
    .replace(/^["«»“”\s]+|["«»“”\s.…]+$/g, "").trim();
  if (t.split(/\s+/).length < 4) return "";
  t = majuscule(t);
  return media ? `${t}, selon ${media}.` : `${t}.`;
}

const SEP = /(?<=[.!?…])\s+/;
const plat = (x) => String(x).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
/** Le contrôle des faits a-t-il retiré la phrase d'ouverture ? (le texte final ne commence plus par la même phrase) */
// La phrase a pu être seulement « recadrée sur la preuve » (reformulée) : elle n'est perdue que si ses mots porteurs (noms, verbes,
// chiffres) ont disparu du début du texte — sinon on ajouterait un doublon (vu le 06/12 : titre d'article + même fait reformulé).
const porteurs = (x) => new Set(plat(x).split(" ").filter((w) => w.length >= 4 || /^\d/.test(w)));
export function accrochePerdue(avant, apres) {
  const p0 = String(avant || "").split(SEP)[0], a = plat(p0);
  if (!a) return false;
  const debut = String(apres || "").split(SEP).slice(0, 2).join(" ");
  if (plat(debut).startsWith(a.slice(0, 60))) return false;
  const m = porteurs(p0), d = porteurs(debut);
  if (!m.size) return false;
  let k = 0; for (const w of m) if (d.has(w)) k++;
  return k / m.size < 0.5;
}

/** VIEILLE AFFAIRE RÉCHAUFFÉE (vu le 05/12/2026 : « affaire Arnault », vieille de dix mois, présentée comme une info du jour).
 *  Une affaire commencée il y a plus de 30 jours n'entre au live que si elle a un FAIT NOUVEAU des dernières 48 h ; un fait daté
 *  de plus de 3 jours n'est jamais « l'info du jour ». Renvoie la raison du refus, ou "" si le sujet est d'actualité. */
export function affairePerimee(note, maintenant = Date.now()) {
  const n = note || {};
  if (n.affaire_ancienne === true && !String(n.fait_nouveau || "").trim()) return "affaire ancienne sans fait nouveau";
  const d = Date.parse(String(n.date_fait || "").slice(0, 10));
  if (isFinite(d) && maintenant - d > 3 * 86400e3) return `fait daté du ${String(n.date_fait).slice(0, 10)}`;
  return "";
}

// FINITION ORALE (12/12/2026, vue sur l'édition du jour : « Contexte. », « Mécanisme. », « Projection. » lus à l'antenne ;
// « À mon sens… Je pense… Deux scénarios… Le signe à surveiller… » dans CHAQUE dossier ; « Selon Democracy Now! » phrase orpheline).
const ETIQ_SEULE = /^(?:le |la |l'|mon |ma )?(contexte|m[ée]canisme|projection|analyse|historique|parall[èe]le(?: historique)?|corr[ée]lations?|d[ée]cryptage|d[ée]roul[ée]|enjeux?|bilan|perspective|conclusion|r[ée]v[ée]lation|accroche)\s*[.:]\s*/i;
const TIC = /^(?:à mon sens|à mon avis|selon moi|je pense (?:également |aussi )?que|je pense|je crois que|mon analyse est la suivante|il me semble que)\s*[:,]?\s*/i;
const ORPHELINE = /^(?:selon|d['’]apr[èe]s|source|sources)\b[^,;:.!?…]{0,40}[.!?…]$/i;   // « Selon X ! » seul : pas de virgule, 6 mots au plus
export function finitionOrale(texte) {
  let tics = 0;
  const ps = String(texte || "").split(/(?<=[.!?…])\s+(?=[\p{Lu}«"“0-9])/u).map((p) => {
    let x = p.replace(ETIQ_SEULE, "");
    if (TIC.test(x) && tics++ >= 1) x = x.replace(TIC, "");
    return x ? x.charAt(0).toUpperCase() + x.slice(1) : x;
  }).filter((p) => p && p.split(/\s+/).length >= 2 && !(ORPHELINE.test(p.trim()) && p.trim().split(/\s+/).length <= 6) && !/^[a-z(]/.test(p.trim()));
  return ps.join(" ").replace(/\s{2,}/g, " ").trim();
}
/** Minutage du prompteur : jamais « 08:60 » (l'arrondi se fait AVANT le découpage en minutes). */
export const mmss = (s) => { const r = Math.round(s); return `${String(Math.floor(r / 60)).padStart(2, "0")}:${String(r % 60).padStart(2, "0")}`; };
