// scripts/warroom/qualite.mjs — garde-fous de QUALITÉ de la War Room (France et Golfe), testables seuls.
// Nés de la comparaison du 29/11/2026 entre l'édition du workflow et une War Room écrite à la main :
//  1) un site sans rapport avec l'info (ex. un site d'horticulture) servait de SEULE source à deux dossiers, et son adresse
//     « https://… » était lue telle quelle à l'antenne ;
//  2) 8 dossiers sur 10 étaient des faits divers : le public de la chaîne vient pour la politique, l'argent, le pouvoir ;
//  3) la transition et la 1re phrase du dossier racontaient le même fait deux fois, séparées par « Précision importante… » ;
//  4) faute de point avant « Le NON du jour », la signature n'était pas reconnue et une 2e (de repli) était ajoutée.

/** Nom lisible à l'antenne d'une source : jamais « https://www.exemple.com/page ». */
export function nomLisible(nom) {
  let n = String(nom || "").trim();
  if (/^(https?:\/\/|www\.)/i.test(n) || /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(n)) {
    n = n.replace(/^https?:\/\//i, "").replace(/^www\./i, "").split(/[/?#]/)[0];
    n = n.replace(/\.(com|fr|net|org|info|io|eu|be|ch|ca|co\.uk|uk|news|tv|media|press|blog|online|site)$/i, "");
    n = n.replace(/[-_.]+/g, " ").trim();
    n = n ? `le site ${n}` : "un seul site";
  }
  return n;
}

// mots qui signalent un MÉDIA (presse, radio, télé, site d'info) dans le nom d'une source inconnue
const MEDIA = /\b(actu|actus|actualite|actualites|info|infos|information|news|journal|presse|press|media|medias|mag|magazine|tv|tele|television|radio|gazette|times|post|tribune|courrier|monde|matin|soir|hebdo|quotidien|reporter|reporters|investigation|politique|politico|observateur|depeche|republicain|independant|nouvelles|herald|daily|chronicle|telegraph|express|agence|blick|zeitung|diario|corriere|repubblica|alarabiya|arabiya|arabia|aljazeera|jazeera|sky|cnn|bbc|fox|nbc|abc|cbs|watson|brut|konbini|huffpost|huffington|slate|blast|marianne|causeur|figaro|parisien|liberation|humanite|point|obs|bfm|bfmtv|cnews|lci|rmc|rtl|franceinfo|tf1|m6|arte|afp|reuters|ouest|sud|nord|est|midi)\b/;
const plat = (x) => String(x).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9؀-ۿ]+/g, " ").trim();

/** Une source inconnue n'est crédible comme SEULE source que si son nom ressemble à un média (ou si elle est reconnue). */
export function sourceCredible(nom, estReconnu = () => false) {
  if (estReconnu(nom)) return true;
  const n = ` ${plat(String(nom).replace(/^https?:\/\//i, "").replace(/^www\./i, ""))} `;
  if (/[؀-ۿ]/.test(n)) return true;            // médias arabophones : nom en arabe, jugé par la note de l'IA
  // nom collé à un mot de presse (« abcnews », « 01net », « valeurs actuelles », « clubic »…) : un média aussi
  return MEDIA.test(n) || /(news|actu|press|media|journal|times|tribune|gazette|post\b|01net|clubic|numerama|lesnumeriques|zdnet|national\b)/.test(n);
}

/** Catégories « faits divers » plafonnées (le public vient pour la politique, l'argent, le pouvoir). */
export const CATS_FAITS_DIVERS = ["FAIT DIVERS", "INSOLITE"];
export function plafonnerFaitsDivers(liste, max, cat = (g) => g.note?.categorie, impose = (g) => !!g.impose) {
  let n = 0;
  const gardes = [], ecartes = [];
  for (const g of liste) {
    if (!impose(g) && CATS_FAITS_DIVERS.includes(String(cat(g) || "").toUpperCase()) && n++ >= max) ecartes.push(g);
    else gardes.push(g);
  }
  return { gardes, ecartes };
}

const PHRASES = (t) => String(t).split(/(?<=[.!?…؟])\s+/).filter(Boolean);
const finPonctuee = (t) => { const x = String(t || "").trim(); return !x || /[.!?…؟»"”)]$/.test(x) ? x : `${x}.`; };
const motsDe = (t) => new Set(plat(t).split(" ").filter((w) => w.length > 3));
function proches(a, b) {
  const A = motsDe(a), B = motsDe(b);
  if (Math.min(A.size, B.size) < 5) return false;          // une phrase courte d'insistance (« Macron savait. ») n'est jamais un doublon
  let k = 0; for (const w of A) if (B.has(w)) k++;
  return k / Math.min(A.size, B.size) >= 0.6;
}
const AVERT = /^(Précision importante|توضيح هام)(?=[\s:،.]|$)/;

/** Texte lu pour un dossier : [transition] + 1re phrase (le choc) + [avertissement source unique] + suite.
 *  - la transition qui redit la 1re phrase est retirée (jamais deux fois le même fait) ;
 *  - l'avertissement « source unique » passe APRÈS la phrase choc (le choc d'abord, la protection juste après) ;
 *  - chaque morceau finit par une ponctuation (sinon deux phrases se collent à l'oral). */
export function assemblerDossier(transition, texte) {
  let ps = PHRASES(String(texte || "").trim());
  let avert = "";
  if (ps.length && AVERT.test(ps[0])) avert = ps.shift();
  // l'IA répète parfois la phrase choc avant ET après l'avertissement : une seule fois
  const choc = ps.shift() || "";
  if (ps.length && proches(choc, ps[0])) ps.shift();
  let tr = String(transition || "").trim();
  if (tr && choc && proches(tr, choc)) tr = "";
  return [finPonctuee(tr), finPonctuee(choc), finPonctuee(avert), ...ps.map(finPonctuee)].filter(Boolean).join(" ").replace(/\s{2,}/g, " ").trim();
}

/** Remet un point avant la signature collée à la phrase précédente, et ne garde que la PREMIÈRE signature. */
export function reparerSignature(cloture, signatures = ["Le NON du jour", "La position du jour", "خلاصة القول اليوم"]) {
  let t = String(cloture || "");
  for (const s of signatures) t = t.replace(new RegExp(`([\\p{L}\\p{N}])\\s+(${s})`, "giu"), "$1. $2");
  const ps = PHRASES(t);
  let vu = false;
  const gardees = ps.filter((p) => { const sig = signatures.some((s) => p.trimStart().toLowerCase().startsWith(s.toLowerCase())); if (!sig) return true; if (vu) return false; vu = true; return true; });
  return { texte: gardees.join(" "), aSignature: vu };
}
