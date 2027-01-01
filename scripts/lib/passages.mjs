// scripts/lib/passages.mjs — PASSAGES FORTS (01/01/2027) : rien de mou dans un script (Shorts 🎬, vidéos 📼, ouvertures).
// Équivalent de OSINT-teleprompter- src/passages.py (mêmes règles, mêmes garde-fous) :
//   1. l'IA note chaque passage et réécrit ceux qui sont sous 9/10 ; 2. contrôles sans IA (chiffre, nom ou citation absent du script, réserve
//   perdue, longueur) ; 3. un juge compare avant / après : gardé SEULEMENT si c'est fidèle ET meilleur. Un refus motivé = un seul nouvel essai.
// Au moindre doute, le texte d'origine reste. Jamais bloquant. PASSAGES_FORTS=non : désactivé.
export const SEUIL = 9, GARDE = 8;
export const actif = () => String(process.env.PASSAGES_FORTS || "oui").trim().toLowerCase() !== "non";
export const REGLE = `PASSAGES FORTS (règle de la chaîne ; le public décide en 2 secondes, et les deux tiers partent avant 1 min 30) :
- SHORT (20 à 55 s, UNE idée, compris par quelqu'un qui n'a rien vu d'autre), construit comme un scénario :
  1. la 1re phrase EST le choc : une scène, un chiffre, une contradiction, une conséquence pour celui qui regarde, 16 mots au plus ;
     jamais une date, un rappel d'histoire, une définition, une présentation (« La CSG, à sa naissance… » est un mauvais début) ;
  2. une ou deux phrases pour savoir qui et où, glissées dans un fait ;
  3. AGGRAVATION : « et le plus dingue, c'est… », un fait plus dur que le premier ;
  4. CHUTE : une question ou une phrase qui claque et qui renvoie à la 1re phrase (le Short tourne en boucle).
- VIDÉO (reportage de 3 à 5 min) : le chiffre ou le fait le plus dur de TOUT le reportage est dans la 1re phrase (jamais gardé pour la
  minute suivante : « voilà ce que des médecins ont mesuré… » sans donner le résultat est un mauvais début) ; juste après, une promesse
  PRÉCISE de ce qui vient plus loin dans ce même texte ; puis un fait nouveau toutes les 2 ou 3 phrases. Décor, dates et méthode viennent
  APRÈS, à petites doses. Elle se comprend SEULE : personne ni exemple présenté ailleurs dans le live. La fin reprend le choc du début.
- DOSSIER / OUVERTURE / RÉACTION : la 1re phrase est le fait qui choque, pas l'annonce du sujet ; le contexte après.
- Parlé, phrases courtes, mots de tous les jours, colère froide. Fort par les FAITS, jamais par des adjectifs ni des mots gonflés.`;
const CONSIGNE = { short: "SHORT entier à noter et réécrire", video: "DÉBUT DE VIDÉO (environ 90 premières secondes, la suite du reportage vient juste après)",
  dossier: "OUVERTURE DE DOSSIER (ses premières phrases, la suite vient juste après)", ouverture: "OUVERTURE du texte (la suite vient juste après)" };
const L = "\\p{L}\\p{N}_";
const MOT = (x, f = "iu") => new RegExp(`(?<![${L}])(?:${x})(?![${L}])`, f);
const RESERVE = [MOT("selon|d'après|aurai(?:t|ent)|serai(?:t|ent)|présumé\\p{L}*|suppos\\p{L}+|accus\\p{L}+|soupçon\\p{L}*|pas (?:encore )?(?:confirm\\p{L}+|jug\\p{L}+|prouv\\p{L}+)|non confirm\\p{L}+|enquête|plainte|v[ée]rifi\\p{L}*|si c'est vrai|mon analyse|à mon avis|affirme\\p{L}*|dénonce\\p{L}*"),
  /حسب|بحسب|وفق|غير مؤكد|لم يتأكد|تحقيق|يزعم|زعم|مزاعم|يقول|أتأكد|التحقق|اتهام/];
const VERIF = /v[ée]rifi|إثبات|أتأكد|التحقق/i;
const INVITE = /abonne[sz]?[- ](?:toi|vous)|abonnez|likez|lâche[sz]? un (?:like|pouce)|partage[sz] (?:la|cette|ce|le) (?:vid|live|direct|short)|clochette|écrivez\s+[«"\d]|اشتركوا?|فعّ?لوا? الجرس/i;
const SALUT = /^[^\p{L}\p{N}]*(?:bonjour|bonsoir|salut|bienvenue|مرحبا|أهلا|السلام عليكم)/iu;
const NOUS = MOT("nous|notre|nos");
const ARABE = /[\u0600-\u06FF]/, CIT = /«\s*([^»]{3,}?)\s*»|“([^”]{3,}?)”/g;
const nb = (t) => String(t || "").split(/\s+/).filter(Boolean).length;
const plat = (t) => String(t || "").replace(/’/g, "'").replace(/[\s\u00a0\u202f]+/g, " ").trim();
const reserve = (t) => RESERVE.some((r) => r.test(plat(t)));
const chiffres = (t) => new Set((String(t || "").replace(/[٠-٩]/g, (c) => "٠١٢٣٤٥٦٧٨٩".indexOf(c)).replace(/(?<=\d)[\s\u00a0\u202f](?=\d{3}(?!\d))/g, "").match(/\d+(?:[.,]\d+)?/g) || []).map((x) => x.replace(",", ".")));
const LETTRES = Object.fromEntries("zéro un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize".split(" ").map((m, i) => [m, String(i)])
  .concat([["vingt", "20"], ["trente", "30"], ["quarante", "40"], ["cinquante", "50"], ["soixante", "60"], ["cent", "100"], ["mille", "1000"]]));
const connus = (t) => { const s = chiffres(t); for (const m of String(t || "").toLowerCase().match(/\p{L}+/gu) || []) if (LETTRES[m] && Object.hasOwn(LETTRES, m)) s.add(LETTRES[m]); return s; };
const absents = (a, ...b) => { const k = new Set(b.flatMap((x) => [...connus(x)])); return [...chiffres(a)].filter((x) => !k.has(x)); };
const noms = (t) => { const o = new Set(); for (const ph of String(t || "").split(/(?<=[.!?…:])\s+|[«»“”"\n]/)) for (let w of (ph.match(/\p{L}[\p{L}\p{N}'’-]*/gu) || []).slice(1)) { w = w.replace(/^(?:l|d|j|c|s|n|m|t|qu)['’]/i, ""); if (w.length > 2 && /^\p{Lu}/u.test(w)) o.add(w.toLowerCase().replace(/’/g, "'")); } return o; };
export const bornes = (x) => { if (x.mots) return x.mots; const n = nb(x.texte); return x.type === "short" ? [Math.max(50, Math.floor(n * 0.6)), Math.min(140, Math.max(60, Math.floor(n * 1.25)))] : [Math.max(8, Math.floor(n * 0.75)), Math.max(12, Math.floor(n * 1.25) + 2)]; };

/** Contrôles sans IA. "" = acceptable. */
export function refus(x, neuf, source) {
  const av = String(x.texte), n = nb(neuf), [lo, hi] = bornes(x);
  if (n < lo || n > hi) return `${n} mots, il en faut ${lo} à ${hi}`;
  if (ARABE.test(neuf) !== ARABE.test(av)) return "langue changée";
  if (ARABE.test(av) && /[A-Za-z]{2,}/.test(neuf) && !/[A-Za-z]{2,}/.test(av)) return "mots en lettres latines";
  const plus = absents(neuf, source, av); if (plus.length) return `chiffre absent du script : ${plus.join(", ")}`;
  const bas = plat(`${source} ${av}`).toLowerCase();
  const nx = [...noms(neuf)].filter((w) => !bas.includes(w)); if (nx.length) return `nom absent du script : ${nx.slice(0, 4).join(", ")}`;
  for (const m of neuf.matchAll(CIT)) { const c = plat(m[1] || m[2]).toLowerCase().replace(/^[ .!?…,]+|[ .!?…,]+$/g, ""); if (c && !bas.includes(c)) return `citation absente du script : « ${c.slice(0, 50)} »`; }
  if (reserve(av) && !reserve(neuf)) return "réserve ou attribution perdue (selon…, d'après…, enquête en cours…)";
  if (VERIF.test(av) && !VERIF.test(neuf)) return "l'aveu « aucun moyen de le vérifier » a disparu";
  if (INVITE.test(neuf)) return "appel à s'abonner / liker / partager";
  if (SALUT.test(neuf)) return "salutation";
  if (NOUS.test(neuf.replace(CIT, "")) && !NOUS.test(av.replace(CIT, ""))) return "« nous / notre / nos »";
  if (/⟦|▶|🎬|📼|\*\*/u.test(neuf)) return "marqueur dans le texte";
  return "";
}
const bloc = (x, s = null) => [`### ${x.id} — ${CONSIGNE[x.type]} : ${bornes(x)[0]} à ${bornes(x)[1]} mots`, x.lieu && `(dans : ${x.lieu})`,
  x.avant && `Juste avant, à l'oral : « … ${String(x.avant).split(/\s+/).slice(-35).join(" ")} »`, `TEXTE : ${String(x.texte).trim()}`,
  x.apres && `Juste après, à l'oral : « ${String(x.apres).split(/\s+/).slice(0, 60).join(" ")} … »`, x.titre && `TITRE : ${x.titre}`, x.fin && `FIN DE LA VIDÉO : ${x.fin}`,
  x.phrases?.length && `SUITE DE LA VIDÉO, phrase par phrase : ${x.phrases.map(([k, p]) => `[${k}] ${p}`).join(" ")}`,
  ...(s ? [`NOUVEAU TEXTE : ${s.texte}`, s.titre && `NOUVEAU TITRE : ${s.titre}`, s.fin && `NOUVEAU FIN : ${s.fin}`, ...Object.entries(s.retouches || {}).map(([k, v]) => `PHRASE [${k}] REMPLACÉE PAR : ${v}`)] : [])].filter(Boolean).join("\n");

const reecrire = (items, langue, source, retours) => `Voici des passages d'un script lu à voix haute, ${langue}.
${REGLE}

Pour CHAQUE passage : "note" de 0 à 10 du texte ACTUEL, sans indulgence (10 = impossible de partir ; un début qui explique, annonce ou date = 5 au plus).
Note de ${SEUIL} ou plus : rien d'autre à donner, SAUF un "titre" corrigé si le TITRE actuel dit plus que le script. Sinon, réécris-le (${langue}) selon la règle :
- MÊMES faits. Tu peux remonter un fait, un chiffre ou une scène pris dans le SCRIPT ci-dessous, mais RIEN qui n'y soit pas : aucun chiffre, nom, date, lien ou
  citation ajouté. Un chiffre est repris avec ce qu'il mesure vraiment (« imposable en totalité » n'est pas « taxé à 100 % » ; un risque n'est pas une certitude) ;
- toutes les attributions et réserves restent (« selon… », « d'après… », « rien n'est jugé », « pas confirmé », « une seule source »), dites une seule fois ; une accusation contre une personne PAS condamnée n'est jamais durcie en culpabilité, mais le TON peut être aussi dur que tu veux ; une personne condamnée est nommée pour ce qu'elle est ;
- ne retire jamais un fait parce qu'il te semble douteux, faux ou choquant : l'auteur le garde et le traite lui-même à l'antenne ;
- même niveau de langue ; aucune salutation, aucun « abonnez-vous » ; jamais « nous / notre / nos » ;
- s'enchaîne naturellement avec ce qui est dit juste avant et juste après, sans répéter mot pour mot la suite ; respecte le nombre de mots indiqué.
"titre" (si un TITRE est donné) : provocateur, 70 caractères au plus, strictement vrai d'après le script ; pour un Short, une question ou une analyse.
"fin" (si une FIN est donnée) : 1 ou 2 phrases qui reprennent le choc du début, puis une question ouverte ou une phrase qui claque.
"retouches" (seulement si une SUITE DE LA VIDÉO est donnée) : les phrases incompréhensibles pour quelqu'un qui n'a vu QUE cette vidéo (un prénom ou un exemple présenté
ailleurs, « comme tout à l'heure »…), réécrites en gardant le sens : {"numéro": "phrase"} ; 4 au plus, aucune si tout est clair.
${Object.keys(retours).length ? `CORRECTIONS DEMANDÉES sur ta proposition précédente : ${Object.entries(retours).map(([k, v]) => `${k} : ${v}`).join(" ; ")}` : ""}
SCRIPT COMPLET (seule source autorisée) :
${source.slice(0, 120000)}

PASSAGES :
${items.map((x) => bloc(x)).join("\n\n")}
Réponds UNIQUEMENT en JSON : {"passages": [{"id": "…", "note": 0, "texte": "", "titre": "", "fin": "", "retouches": {}}]}`;
const juger = (paires, langue, source) => `On a réécrit des passages d'un script (${langue}). Compare chaque NOUVEAU TEXTE à l'ancien et au SCRIPT.
"fidele" = false si le nouveau texte, titre, fin ou une phrase remplacée dit PLUS que le script : chiffre qui ne mesure plus la même chose, risque devenu certitude, lien de
cause ajouté, réserve ou attribution perdue, personne non condamnée présentée comme coupable, fait absent du script ; ou si la suite devient incohérente ou répétée. Explique en une phrase dans "probleme".
"avant" et "apres" : note de 0 à 10 selon cette règle, sans indulgence :
${REGLE}

SCRIPT COMPLET :
${source.slice(0, 120000)}

${paires.map(([x, s]) => bloc(x, s)).join("\n\n")}
Réponds UNIQUEMENT en JSON : {"avis": [{"id": "…", "fidele": true, "probleme": "", "avant": 0, "apres": 0}]}`;
const SYS1 = "Tu es le meilleur scénariste de YouTube pour la rétention, et un journaliste rigoureux. Réponds en JSON valide.";
const SYS2 = "Tu es à la fois vérificateur de faits et spectateur pressé. Réponds en JSON valide.";
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const parId = (l) => new Map((Array.isArray(l) ? l : []).filter((r) => r && typeof r === "object").map((r) => [String(r.id), r]));

/** items = [{id, type, texte, avant, apres, titre, fin, phrases: [[n°, phrase]], lieu, mots}] ; ask(sys, user) → objet JSON.
 *  Renvoie une Map id → {texte, titre, fin, retouches, avant, apres} : passages améliorés seulement. */
export async function ameliorer(items, langue, source, ask, log = () => {}) {
  const garde = new Map();
  items = items.filter((x) => nb(x.texte) >= 6);
  if (!actif() || !items.length) return garde;
  const dem = async (s, u) => { try { return await ask(s, u); } catch (e) { log(`  passages forts : IA indisponible (${String(e.message).slice(0, 80)}) → textes d'origine gardés`); return null; } };
  let retours = {}, reste = items;
  for (let tour = 0; tour < 2 && reste.length; tour++) {
    const r = parId((await dem(SYS1, reecrire(reste, langue, source, retours)))?.passages);
    if (!r.size) break;
    const paires = []; retours = {};
    for (const x of reste) {
      const b = r.get(x.id); if (!b) continue;
      const bon = !tour && num(b.note) >= SEUIL, t2 = x.titre ? String(b.titre || "").trim() : "";
      if (bon && !(t2 && t2 !== String(x.titre).trim())) continue;
      const s = { texte: bon ? x.texte : String(b.texte || "").trim(), titre: t2, fin: !bon && x.fin ? String(b.fin || "").trim() : "", retouches: {}, seul: bon };
      if (!s.texte) continue;
      if (!String(x.texte).includes("\n")) s.texte = s.texte.replace(/\s*\n\s*/g, " ");
      const m = bon ? "" : refus(x, s.texte, source);
      if (m) { retours[x.id] = m; continue; }
      const bas = plat(source).toLowerCase();
      if (s.titre && (s.titre.length > 100 || absents(s.titre, source).length || [...noms(s.titre)].some((w) => !bas.includes(w)) || ARABE.test(s.titre) !== ARABE.test(x.titre))) s.titre = "";
      if (s.fin && refus({ type: "fin", texte: x.fin, mots: [5, 60] }, s.fin, source)) s.fin = "";
      const ph = new Map((x.phrases || []).map(([k, p]) => [Number(k), p]));
      if (!bon && b.retouches && typeof b.retouches === "object") for (const [k, v] of Object.entries(b.retouches).slice(0, 4))
        if (ph.has(Number(k)) && String(v || "").trim() && !refus({ type: "phrase", texte: ph.get(Number(k)), mots: [2, Math.max(14, Math.floor(nb(ph.get(Number(k))) * 1.8))] }, String(v), source)) s.retouches[Number(k)] = String(v).trim();
      if (bon && !s.titre) continue;
      paires.push([x, s]);
    }
    const avis = paires.length ? parId((await dem(SYS2, juger(paires, langue, source)))?.avis) : new Map();
    for (const [x, s] of paires) {
      const v = avis.get(x.id); if (!v) continue;                    // pas d'avis = pas de preuve que c'est fidèle
      const av = num(v.avant), ap = num(v.apres);
      if (s.seul) { if (v.fidele === true) garde.set(x.id, { ...s, avant: av, apres: Math.max(av, ap) }); continue; }
      if (v.fidele === true && ap > av && ap >= GARDE) garde.set(x.id, { ...s, avant: av, apres: ap });
      else if (v.fidele !== true || ap < GARDE) retours[x.id] = String(v.probleme || `pas assez fort (${ap}/10) : le choc plus tôt, une vraie aggravation`).slice(0, 200);
    }
    reste = reste.filter((x) => retours[x.id] && !garde.has(x.id));
  }
  log(`  🔥 passages forts : ${garde.size} réécrit(s) sur ${items.length} relu(s)${garde.size ? " — " + [...garde].map(([k, v]) => `${k} ${v.avant}→${v.apres}/10`).join(", ") : ""}`
    + (Object.keys(retours).some((k) => !garde.has(k)) ? ` ; gardés tels quels : ${Object.entries(retours).filter(([k]) => !garde.has(k)).map(([k, v]) => `${k} (${v.slice(0, 70)})`).join(" · ")}` : ""));
  return garde;
}
