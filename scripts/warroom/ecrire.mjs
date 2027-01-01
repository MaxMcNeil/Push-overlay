// scripts/warroom/ecrire.mjs — WAR ROOM DU JOUR, étapes 2 à 4 :
//   2) regrouper les articles qui parlent du même événement, faire noter par l'IA le CHOC de chaque sujet (0 à 10),
//      garder seulement ce qui est solide (≥ 2 sources indépendantes, ou une source officielle, ou une revendication
//      présentée comme telle) ;
//   3) lire les articles des sujets retenus (texte réel), écrire chaque DOSSIER dans le style de la chaîne + les données
//      de l'écran War Room (titre, faits clés, chiffre clé, lieu, gravité, sources) ; tout chiffre absent des sources est retiré ;
//   4) ordre « démarrer fort, finir encore plus fort », ouverture, transitions, clôture → prompteur + plan de l'écran.
// Sorties (output/warroom) : prompteur.txt, warroom.json (pour l'écran), sources.md, journal des choix.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, existsSync, appendFileSync } from "fs";
import { providers, parseJson } from "../lib/llm.mjs";
import { FRANCAIS_DE_RUE } from "../lib/francais-de-rue.mjs";
import { collecter, deshtml, GOLFE } from "./collect.mjs";
// RÈGLE (19/12) — Le Journal du NON : début du direct en CAMÉRA SEULE (écran vide wr-90), toi en gros plan pour le fil vertical ;
// la War Room n'apparaît qu'au dossier 1. Le mot « ouverture » est banni de ce repère : l'app Prompteur l'enverrait sur wr-00.
const MARQUE_DEBUT_CAMERA = "▶ DOSSIER 90 · caméra seule au début : toi en gros plan, la War Room arrive au dossier 1";
import { blocDossier } from "./ecrans-dossier.mjs";
import { renforcer as renforcerPassages, choisir as choisirDecoupe, marquer as marquerDecoupe, lignesPrompteur, sansMarques } from "./decoupe.mjs";
import { preparerSondages, ligneSondage } from "./sondages.mjs";
import { nettoyer as conforme } from "../lib/conformite.mjs";
import { feuilleDeRoute, verifier as controleCharte } from "../lib/charte.mjs";
import { REGLE as REGLE_90S, defauts as defauts90s, sansInstallation } from "../lib/ouverture.mjs";
import { nomLisible, sourceCredible, plafonnerFaitsDivers, assemblerDossier, reparerSignature } from "./qualite.mjs";
import { titreCourt, titreValide, sansMiseEnForme, accrocheDepuisTitre, accrochePerdue, affairePerimee, finitionOrale, mmss } from "./hygiene.mjs";

const OUT = "output/warroom";
// FORMAT « sujets » (workflow « Sujets du jour Golfe ») : 3 dossiers longs, chacun un texte à lire tel quel pour une vidéo Faceless
// (sujets/sujet-N.txt) — pas d'écrans, pas de découpe en Shorts, pas de youtube.txt (Faceless fait sa propre fiche)
const SUJETS = process.env.WARROOM_FORMAT === "sujets";
// ÉDITION : France (Le Journal du NON, défaut) ou Golfe (Gulf Think-Tank : écrit et vérifié en français, puis traduit en arabe standard)
const ED = GOLFE ? {
  chaine: "Gulf Think-Tank",
  public: "pour le public des pays du GOLFE (Arabie saoudite, Émirats arabes unis, Qatar, Koweït, Oman, Bahreïn)",
  interet: `- "interet_fr" : 0 à 10 = à quel point le public du GOLFE s'y intéresse. Tout ce qui se passe dans les 6 pays du Golfe ou les
  touche directement (sécurité du Golfe, Iran, Yémen, mer Rouge, pétrole, investissements, diplomatie régionale, grandes puissances au
  Moyen-Orient, monde arabe, menace mondiale) = 7 à 10. Un événement lointain sans lien avec le Golfe = 0 à 3, sauf ampleur exceptionnelle.
  PRIORITÉ DES PAYS (public mesuré de la chaîne) : ARABIE SAOUDITE d'abord (+2), puis OMAN (+1), puis KOWEÏT, puis ÉMIRATS ; Qatar et
  Bahreïn ensuite. PRIORITÉ DES SUJETS (ce que ce public regarde) : guerres et menaces, trahisons et brouilles entre dirigeants ou pays,
  crises, crashs et accidents, incidents diplomatiques, alliances qui se font ou se défont, critique des politiques et des décisions,
  questions sociales : chômage, marché de l'emploi, poids des travailleurs étrangers, coût de la vie — les mauvaises nouvelles et les
  alertes d'abord ; une bonne nouvelle officielle sans enjeu = 2 au plus.
- "tabou_golfe" : true si le sujet consiste à attaquer LA PERSONNE d'un souverain du Golfe (roi, émir, sultan, prince héritier) ou de
  sa famille, ou l'islam ; sinon false (critiquer les décisions d'un gouvernement du Golfe est permis).`,
  contexte: `PUBLIC DU GOLFE : jamais « nous », « notre », « nos » ; dis « vous », « je ».
RÈGLE ABSOLUE : AUCUNE attaque, moquerie ou insinuation visant LA PERSONNE des souverains du Golfe (rois, émirs, sultans, princes
héritiers) ou de leurs familles, ni l'islam, les lieux saints et les symboles religieux.
PERMIS (et attendu, sinon le public te prendra pour un flatteur d'un État) : critiquer les DÉCISIONS, politiques et opérations des
gouvernements, ministères, armées et institutions du Golfe, avec des faits et toujours attribuées (« selon X », « d'après la source Y »,
« une seule source, invérifiable à ce stade, affirme que… ») ; on vise la décision, jamais la personne du souverain. La virulence, l'ironie mordante et l'humour noir visent les puissances étrangères, l'hypocrisie occidentale, le deux poids deux
mesures, la propagande, les milices et groupes armés, les médias qui manipulent — jamais les victimes.
TRAVAILLEURS ÉTRANGERS, EMPLOI : on parle de CHIFFRES (chômage des nationaux, part des étrangers par secteur, quotas de saoudisation /
omanisation / koweïtisation, licenciements, salaires) et de POLITIQUES — jamais d'insulte ni de généralisation contre une nationalité ou une
communauté (règles YouTube sur la haine : la vidéo serait démonétisée ou supprimée).
LES MAUVAISES NOUVELLES qui touchent un pays du Golfe (attaques, menaces, pertes économiques, incidents, rumeurs) sont les bienvenues
et donnent du piquant : raconte-les comme des faits, avec leur gravité, au conditionnel et en disant clairement « non confirmé » ou
« une seule source, invérifiable à ce stade, affirme que… » quand c'est le cas.`,
  signature: "La position du jour",
  accueil: "Bienvenue dans la War Room de Gulf Think-Tank.",
  paysPublic: /arabie|saoudi|[ée]mirats|qatar|kowe[iï]t|oman|bahre[iï]n|golfe/i,
  France: "le Golfe",
} : {
  chaine: "Le Journal du NON",
  public: "pour un public FRANÇAIS",
  interet: null,
  contexte: null,
  signature: "Le NON du jour",
  accueil: "Bienvenue dans le Journal du NON, et la réponse est Non.",
  paysPublic: /^france$/i,      // la métropole seulement : l'outre-mer reste classé comme l'international (demande du 06/12/2026)
  France: "la France",
};
const SIGN = new RegExp(`^${ED.signature}`, "i");
const WPM = Number(process.env.WARROOM_WPM || (GOLFE ? 105 : 145));          // l'arabe se lit plus lentement
const MAX_DOSSIERS = Number(process.env.WARROOM_MAX || (process.env.WARROOM_FORMAT === "sujets" ? 15 : 10));   // live ≈ 60 min : 10 dossiers profonds, pas 15 brèves
const T0 = Date.now(), BUDGET = Number(process.env.WARROOM_BUDGET_MIN || 120) * 60e3;
const reste = () => BUDGET - (Date.now() - T0);
const dormir = (s) => new Promise((r) => setTimeout(r, s * 1000));
const log = (...a) => console.log(...a);
// édition faible (IA surchargée, temps épuisé…) : jamais livrée en silence → avertissement en tête du prompteur et du résumé
const ALERTES = [];
const alerte = (x) => { if (!ALERTES.includes(x)) ALERTES.push(x); };
let TR_RATES = 0;

// ---------------------------------------------------------------- IA patiente (surcharge = attendre, jamais abandonner tôt)
// fort = true (par défaut) : SEULEMENT de grands modèles (jamais un petit modèle de repli qui écrirait un dossier médiocre) ;
// fort = false : tâches de tri / classement, où un modèle léger suffit.
async function ia(sys, user, { tours = 4, maxTokens = 6000, depart = 0, temperature = 0.6, fort = true } = {}) {
  if (!GOLFE) sys = `${sys}\n\n${FRANCAIS_DE_RUE}`;
  const p0 = providers();
  const prov = p0.map((_, i) => p0[(i + depart) % p0.length]);      // « voies » parallèles : chacune commence par un fournisseur différent
  if (!prov.length) throw new Error("aucune clé IA (GEMINI_API_KEY / GROQ_API_KEY)");
  let last = null;
  for (let k = 0; k < tours; k++) {
    if (k) { const w = [0, 45, 90, 180][k] || 180; if (reste() < (w + 120) * 1e3) break; log(`  ${/illisible/.test(String(last?.message)) ? "réponse IA illisible" : "IA indisponible"} : nouvel essai dans ${w} s`); await dormir(w * (1 + Math.random() * 0.25)); }
    for (const [nom, fn] of prov) {
      if (reste() < 90e3) break;
      try {
        const j = parseJson(await fn(sys, user, { json: true, temperature, maxTokens, fort, deadline: Date.now() + Math.min(7 * 60e3, reste() - 60e3) }));
        if (j) return j;
        last = new Error(`${nom} : réponse illisible`);
        log(`  ${nom} : réponse reçue mais JSON illisible → nouvel essai (ce n'est PAS une panne de l'IA)`);
      } catch (e) { last = e; log(`  ${nom} : ${String(e.message).slice(0, 140)}`); }
    }
  }
  throw last || new Error("IA indisponible");
}

// ---------------------------------------------------------------- 2) regrouper par événement
const MOTS_VIDES = new Set("le la les un une des de du d l et ou en au aux a à pour par sur dans avec sans the of to in on for and or with at by from is are was were be after over says say new news".split(" "));
const mots = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9؀-ۿ ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !MOTS_VIDES.has(w));
function regrouper(items) {
  const G = [];
  for (const x of items.sort((a, b) => Date.parse(b.date) - Date.parse(a.date))) {
    const m = new Set(mots(x.titre));
    let best = null, bs = 0;
    for (const g of G) {
      let inter = 0; for (const w of m) if (g.mots.has(w)) inter++;
      const sc = inter / Math.max(3, Math.min(m.size, g.mots.size));
      if (sc > bs) { bs = sc; best = g; }
    }
    if (best && bs >= 0.5) { best.items.push(x); for (const w of m) best.mots.add(w); }
    else G.push({ items: [x], mots: m });
  }
  return G.map((g, i) => {
    // les chaînes Telegram se recopient entre elles : TOUTES ensemble ne comptent que pour UNE source (jamais une « confirmation »)
    const sources = new Set(g.items.map((x) => x.origine === "telegram" ? "telegram" : (x.source || "").toLowerCase().replace(/^www\./, "")).filter(Boolean));
    return { id: i + 1, items: g.items, nb_sources: sources.size, officiel: g.items.some((x) => x.officiel), revendication: g.items.every((x) => x.revendication) };
  });
}

// ---------------------------------------------------------------- 2bis) l'IA note le choc (par paquets)
async function trier(groupes) {
  const notes = new Map();
  const file = [];
  let oublies_total = 0;
  for (let k = 0; k < groupes.length; k += 60) file.push(groupes.slice(k, k + 60));
  while (file.length) {
    const lot = file.shift();
    const liste = lot.map((g) => `#${g.id} [${g.nb_sources} source(s)${g.officiel ? ", officiel" : ""}${g.revendication ? ", REVENDICATION non confirmée" : ""}] ${g.items.slice(0, 3).map((x) => x.origine === "radio" && x.episode ? `[extrait de l'émission « ${String(x.episode).slice(0, 90)} »] ${x.titre}` : x.origine === "telegram" ? `[Telegram ${String(x.telegram || "").slice(0, 40)}] ${x.titre}` : x.titre).join(" | ").slice(0, 380)}`).join("\n");
    try {
      const j = await ia(`Tu es rédacteur en chef d'une émission d'actualité choc ${ED.public}. Réponds en JSON valide.`,
        `Pour chaque sujet ci-dessous (actualité des dernières 24 h), donne :
- "choc" : 0 à 10 = à quel point il CHOQUE, INDIGNE ou INQUIÈTE le grand public (catastrophe, morts, scandale, corruption, accident grave,
  guerre, escalade, fuite, révélation, piratage, fait divers grave, insolite et grave, rumeur/complot qui fait le buzz). 0 = banal, sport,
  people sans gravité, promotion, publicité, météo ordinaire, bourse ordinaire.
- "categorie" : CATASTROPHE, ACCIDENT, SCANDALE, CORRUPTION, POLITIQUE, GÉOPOLITIQUE, GUERRE, RÉVÉLATION, CYBER, FAIT DIVERS, INSOLITE ou RUMEUR.
  AUCUNE CENSURE : ne baisse JAMAIS la note parce qu'un sujet est sensible, dérangeant, politiquement incorrect, tabou, clivant,
  contesté, ou parce qu'il vient d'un média alternatif ou étranger. Seul compte le CHOC pour le public. La protection juridique se
  fait à l'écriture (tout est attribué : « selon X »), jamais en écartant le sujet. Un sujet tiède, consensuel ou institutionnel
  (annonce, réforme technique, cérémonie, déclaration sans conséquence) vaut 4 au plus, même s'il fait la une ailleurs.
${GOLFE ? `  Échelle MONDIALE : un accident ou un fait divers local avec une seule victime vaut 4 au plus (sauf circonstances inouïes) ;
  une guerre qui s'étend, une catastrophe meurtrière, un scandale d'État, une fuite massive valent 8 à 10.` : `  BARÈME DE LA CHAÎNE (public français adulte, 40 ans et plus, qui veut comprendre et s'indigner — PAS une échelle mondiale) :
  8 à 10 = ce dont la France entière parle et qui la met en colère ou l'inquiète : un crime qui émeut le pays (jeune tué pour rien,
  marche blanche, couteau, balles, policier ou enfant victime), un élu ou un puissant mis en cause (révélations, messages, enquête,
  privilèges, argent public, conflit d'intérêts), l'argent des Français (impôts, retraites, budget, taxes, prix, énergie, dette, aides
  supprimées), la santé (fuite de dossiers médicaux, hôpital, pénurie, épidémie), la sécurité (cyberattaque d'un service public,
  menace sur la France, guerre aux portes de l'Europe), un scandale d'État ou une justice incompréhensible.
  Un fait divers en France vaut 8 à 10 s'il fait réagir tout le pays ; 4 au plus s'il reste local et sans écho.
  Une décision budgétaire ou fiscale qui touche directement les retraités, les familles ou les salariés vaut 8 au moins.
  Un événement lointain (Serbie, Nigeria, Asie…) sans conséquence pour la France vaut 5 au plus, même meurtrier, SAUF ampleur historique.`}
  CYBER (piratage, rançongiciel, fuite) : 7 à 10 SEULEMENT pour une très grosse affaire (un État, un ministère, une armée, un
  hôpital ou un service public paralysé, des millions de personnes touchées, une infrastructure vitale, une marque que tout le monde
  connaît) ; une revendication contre une petite entreprise inconnue vaut 2 au plus.
  [Telegram …] = message d'une chaîne Telegram, NON VÉRIFIÉ : note le choc réel de l'événement s'il est grave et précis, mais un
  message vague, militant ou sans fait précis vaut 3 au plus.
${ED.interet || `- "interet_fr" : 0 à 10 = à quel point un Français moyen s'y intéresse et en parlerait. Tout ce qui se passe EN FRANCE ou touche
  directement les Français (victimes françaises, argent, prix, énergie, sécurité, Europe, guerre aux portes de l'Europe, grandes
  puissances, menace mondiale, buzz mondial) = 7 à 10. Un événement lointain sans lien avec la France (petit pays, politique locale
  étrangère, fait divers à l'étranger) = 0 à 3, même s'il est grave, SAUF s'il est d'une ampleur exceptionnelle.`}
- "actuel" : true si c'est un FAIT NOUVEAU des dernières 48 h ; false si c'est un récit du passé, un portrait, une rétrospective,
  un anniversaire, un documentaire, une série, un livre, une analyse sans fait nouveau. Un [extrait de l'émission …] où l'on parle
  d'histoire, d'un livre, d'ésotérisme ou d'une théorie générale, sans fait nouveau des dernières 48 h, est false.
- "affaire_ancienne" : true si l'affaire a COMMENCÉ il y a plus de 30 jours (procès, enquête, scandale, mort, conflit déjà connus).
- "fait_nouveau" : si affaire_ancienne = true, le FAIT NOUVEAU des dernières 48 h en une phrase (mise en examen, verdict, aveu,
  révélation, décision, nouvelle victime…) tel qu'il est écrit dans les titres ; "" s'il n'y en a pas (simple rappel, réaction,
  commentaire, tribune, « sept mois après… », retour sur l'affaire = "").
- "date_fait" : date (AAAA-MM-JJ) du fait nouveau rapporté, si les titres la donnent, sinon "".
- "categorie" : CATASTROPHE, ACCIDENT, SCANDALE, CORRUPTION, POLITIQUE, GÉOPOLITIQUE, GUERRE, RÉVÉLATION, CYBER, FAIT DIVERS, INSOLITE ou RUMEUR.
- "evenement" : l'événement en 3 à 8 mots, nommé de façon CANONIQUE (ex. « missile houthi sur gratte-ciel de Riyad »), pour repérer
  les doublons : deux sujets sur le même événement doivent recevoir la même formulation.
- "doublon_de" : numéro d'un AUTRE sujet de la liste qui parle du même événement, sinon 0.
- "pays" : pays principal concerné (en français), "ville" si connue.
Réponds : {"sujets": [{"id": 12, "choc": 8, "interet_fr": 9, "actuel": true, "affaire_ancienne": false, "fait_nouveau": "", "date_fait": "2026-12-05", "categorie": "SCANDALE", "evenement": "…", "doublon_de": 0, "pays": "France", "ville": ""}, …]}

${liste}`, { maxTokens: 6000, fort: false });
      for (const s of j.sujets || []) if (s && isFinite(s.id)) notes.set(Number(s.id), s);
      // réponse incomplète (coupée ou sujets sautés par l'IA) : seuls les sujets OUBLIÉS sont renvoyés, une fois, jamais tout le paquet
      const oublies = lot.filter((g) => !notes.has(g.id) && !g._renvoye);
      if (oublies.length) { for (const g of oublies) g._renvoye = true; oublies_total += oublies.length; for (let k = 0; k < oublies.length; k += 30) file.push(oublies.slice(k, k + 30)); }
    } catch (e) {
      // paquet trop long ou IA saturée : coupé en deux et retenté (plus petit = accepté par plus de modèles, moins de quota par appel)
      if (lot.length > 8 && reste() > 10 * 60e3) { log(`  tri de ${lot.length} sujets impossible (${String(e.message).slice(0, 80)}) : coupé en deux`); file.unshift(lot.slice(0, lot.length >> 1), lot.slice(lot.length >> 1)); }
      else log(`  tri de ${lot.length} sujets impossible (${e.message}) : ces sujets sont écartés`);
    }
  }
  if (oublies_total) log(`  ${oublies_total} sujet(s) sauté(s) par l'IA dans sa réponse → renvoyé(s) seuls ; ${notes.size}/${groupes.length} sujets notés au total`);
  // doublons signalés par l'IA : fusionnés dans le sujet le plus fourni
  for (const g of groupes) {
    const n = notes.get(g.id), d = n && Number(n.doublon_de);
    const cible = d && groupes.find((x) => x.id === d && x !== g && !x.fusionne);
    if (cible) { cible.items.push(...g.items); cible.nb_sources = new Set(cible.items.map((x) => (x.source || "").toLowerCase())).size; cible.officiel ||= g.officiel; g.fusionne = true; }
  }
  return groupes.filter((g) => !g.fusionne).map((g) => ({ ...g, note: notes.get(g.id) })).filter((g) => g.note);
}

// ---------------------------------------------------------------- 2ter) un seul dossier par événement (sur toute la liste)
// Les paquets de tri ne se voient pas entre eux : la même frappe peut sortir 3 fois. L'IA regroupe la liste finale ; un même
// événement ou sa suite directe du jour (ex. frappes sur Kyiv + projectile tombé en Pologne) = UN dossier, toutes sources réunies.
function fusionnerDans(cible, g) {
  cible.items.push(...g.items);
  cible.nb_sources = new Set(cible.items.map((x) => (x.source || "").toLowerCase().replace(/^www\./, ""))).size;
  cible.officiel ||= g.officiel; cible.revendication &&= g.revendication;
  if (Number(g.note.choc) > Number(cible.note.choc)) cible.note = { ...cible.note, choc: g.note.choc };
  g.fusionne = true;
}
async function fusionner(cands) {
  const liste = cands.map((g, i) => `#${i} [${g.note.pays || "?"}] ${g.note.evenement || ""} :: ${g.items.slice(0, 3).map((x) => x.titre).join(" | ").slice(0, 260)}`).join("\n");
  let groupes = null;
  try {
    const j = await ia("Tu es rédacteur en chef. Réponds en JSON valide.",
      `Voici les sujets retenus pour le live. Le public ne doit JAMAIS entendre deux fois la même histoire : regroupe tous ceux qui
relèvent du MÊME SUJET du jour — même loi ou même vote (à toutes ses étapes), même affaire ou procès, même fuite de données, même
catastrophe, et pour une guerre ou une crise : même pays visé / même front (ex. tous les sujets « frappes contre l'Iran »,
« menaces de l'Iran », « report des frappes » = UN groupe ; tous les sujets « missiles / objet tombé en Pologne » = UN groupe).
Restent séparés : des sujets vraiment distincts (ex. une attaque houthie sur Riyad et le dossier Iran-États-Unis).
Réponds : {"groupes": [[0, 7], [3, 12, 15]]} (seulement les groupes de 2 sujets ou plus ; [] s'il n'y a aucun doublon).

${liste}`, { maxTokens: 1500, fort: false });
    groupes = Array.isArray(j.groupes) ? j.groupes : null;
  } catch (e) { log(`  regroupement par l'IA impossible (${e.message}) : regroupement par mots-clés`); }
  if (!groupes) {        // repli : même pays et événement formulé presque pareil
    groupes = [];
    const vus = new Set();
    cands.forEach((a, i) => {
      if (vus.has(i)) return;
      const ma = new Set(mots(a.note.evenement || a.items[0].titre)), g = [i];
      cands.forEach((b, k) => {
        if (k <= i || vus.has(k) || (a.note.pays || "") !== (b.note.pays || "")) return;
        const mb = new Set(mots(b.note.evenement || b.items[0].titre));
        let inter = 0; for (const w of ma) if (mb.has(w)) inter++;
        if (inter / Math.max(2, Math.min(ma.size, mb.size)) >= 0.5) { g.push(k); vus.add(k); }
      });
      if (g.length > 1) groupes.push(g);
    });
  }
  let n = 0;
  for (const grp of groupes) {
    const gs = [...new Set((grp || []).map(Number))].filter((i) => cands[i] && !cands[i].fusionne).map((i) => cands[i]);
    if (gs.length < 2) continue;
    gs.sort((a, b) => b.nb_sources - a.nb_sources || Number(b.note.choc) - Number(a.note.choc));
    for (const g of gs.slice(1)) { fusionnerDans(gs[0], g); n++; }
  }
  log(`  ${n} doublon(s) fusionné(s) : ${cands.length - n} événements distincts`);
  return cands.filter((g) => !g.fusionne);
}

// ---------------------------------------------------------------- 3) lire les vrais articles
function texteArticle(html) {
  const ps = [...String(html).matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => m[1].replace(/<[^>]+>/g, " ")).map((t) => deshtml(deshtml(t)).replace(/\s+/g, " ").trim())
    .filter((p) => p.length > 60 && !/cookie|abonn|subscribe|newsletter|javascript|tous droits|all rights reserved/i.test(p));
  return ps.join("\n").slice(0, 5000);
}
async function lire(url) {
  if (!url || /news\.google\.com/.test(url)) return "";
  try {
    const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36" }, signal: AbortSignal.timeout(20000), redirect: "follow" });
    if (!r.ok) return "";
    return texteArticle(await r.text());
  } catch { return ""; }
}
// Sources en arabe (émissions transcrites, presse arabophone) : la vérification des faits retrouve chaque preuve mot pour mot dans les
// sources, ce qui est impossible entre une phrase française et un texte arabe. Une traduction ANGLAISE FIDÈLE (l'arabe → anglais est la
// paire la plus sûre des IA ; l'anglais est déjà vérifiable comme toute source étrangère) est ajoutée aux sources, signalée comme telle ;
// les preuves sont prises dedans. Un chiffre absent de l'original = traduction rejetée.
const ARABE = /[\u0600-\u06FF]/g;
async function traduireSources(g) {
  const t = String(g.texte || "");
  if ((t.match(ARABE) || []).length < 150) return;
  const blocs = t.split(/\n+/).filter((l) => (l.match(ARABE) || []).length >= 20).join("\n").slice(0, 6000);
  const j = await ia("You are a certified Arabic → English translator. Answer in valid JSON.",
    `Translate the Arabic text below into English, FAITHFULLY and COMPLETELY (automatic transcription of broadcasts, or press articles).
Rules: do not summarise, add or interpret anything; keep every proper name (usual English spelling: Ankara, Benghazi…) and every number
exactly as given (write digits, never words); an unintelligible passage becomes "[inaudible]"; keep media names and quotation marks.
Answer: {"traduction": "…"}

${blocs}`, { temperature: 0.1, maxTokens: 5000 });
  const fr = String(j?.traduction || "").trim();
  if (fr.split(/\s+/).length < 30) throw new Error("traduction trop courte");
  const nums = (x) => new Set((String(x).replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660)).match(/\d+/g) || []).filter((n) => n.length >= 2));
  const orig = nums(blocs), inv = [...nums(fr)].filter((n) => !orig.has(n));
  if (inv.length) throw new Error(`chiffre(s) absent(s) de l'original : ${inv.slice(0, 3).join(", ")}`);
  // traduction EN TÊTE : si le dossier est réécrit avec des sources raccourcies (première moitié gardée), elle reste
  g.texte = `FAITHFUL ENGLISH TRANSLATION (automatic) OF THE ARABIC PASSAGES BELOW — same source, attribute it the same way :\n${fr}\n\nORIGINAL :\n${t}`.slice(0, 15000);
  log(`    sources en arabe traduites en anglais pour la vérification (${fr.split(/\s+/).length} mots)`);
}
// Articles directs via Bing Actualités (RSS, gratuit, sans clé) : complète GDELT quand la presse vient de Google News (liens
// illisibles) — sans texte d'article, le contrôle des faits refuse presque tout et le dossier tombe à 1 minute.
// FOND (12/12/2026, audit : « une agence de presse, pas un analyste ») : AVANT d'écrire, la même affaire dans la presse des 30
// derniers jours — comment on en est arrivé là, les épisodes précédents, les chiffres déjà publiés. Ces faits passent le contrôle
// parce qu'ils sont DANS les sources, au lieu d'être écrits de mémoire puis retirés. WARROOM_FOND=0 pour couper.
const FOND_OFF = String(process.env.WARROOM_FOND ?? "1").trim() === "0";
async function fondPresse(g, deja = []) {
  const noms = [...new Set(g.items.slice(0, 6).flatMap((x) => (String(x.titre).replace(/^\s*\S+/, "").match(/(?<!\p{L})\p{Lu}[\p{L}'’-]{3,}/gu) || []))
    .filter((w) => !MAJ_COURANTS.has(plat(w))))].slice(0, 3);
  const cle = mots(String(g.note?.evenement || "")).slice(0, 6).join(" ");
  const q = cle && noms.length ? `${noms.join(" ")} ${mots(String(g.note?.evenement || "")).filter((m) => !noms.some((n) => plat(n) === m)).slice(0, 2).join(" ")}`.trim()
    : cle || noms.join(" ") || mots(g.items[0].titre).slice(0, 5).join(" ");
  if (!q) return "";
  const lignes = [], vus = new Set(g.items.map((x) => plat(x.titre).slice(0, 60)));
  try {        // Google Actualités, 30 jours : les titres datés racontent la chronologie de l'affaire
    const hl = GOLFE ? "hl=en-US&gl=US&ceid=US:en" : "hl=fr&gl=FR&ceid=FR:fr";
    const r = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(q + " when:30d")}&${hl}`, { signal: AbortSignal.timeout(20000) });
    const t = r.ok ? await r.text() : "";
    for (const it of t.split("<item>").slice(1, 25)) {
      const titre = deshtml((it.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "").replace(/<!\[CDATA\[|\]\]>/g, "").trim();
      const date = Date.parse((it.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || "");
      const k = plat(titre).slice(0, 60);
      if (!titre || vus.has(k) || !isFinite(date)) continue;
      vus.add(k); lignes.push([date, `• ${new Date(date).toISOString().slice(0, 10)} — ${titre}`]);
    }
  } catch {}
  const lus = [];
  for (const a of await bingNews(q, 8)) {          // 2 articles plus anciens lus en entier (le récit, pas seulement le titre)
    if (lus.length >= 2) break;
    if (deja.includes(a.url) || vus.has(plat(a.titre).slice(0, 60))) continue;
    const x = await lire(a.url).catch(() => null);
    if (x && x.length > 600) lus.push(`[${a.source}] ${a.titre}\n${x.slice(0, 2200)}`);
  }
  lignes.sort((a, b) => a[0] - b[0]);
  if (!lignes.length && !lus.length) return "";
  log(`    fond : ${lignes.length} titre(s) sur 30 jours, ${lus.length} article(s) de fond lus (« ${q} »)`);
  return [`FOND — LA MÊME AFFAIRE DANS LA PRESSE DES 30 DERNIERS JOURS (chronologie, épisodes précédents) :`,
    ...lignes.slice(-18).map((x) => x[1]), ...lus].join("\n").slice(0, 6500);
}
async function bingNews(q, n = 6) {
  try {
    const r = await fetch(`https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&setlang=${GOLFE ? "en-US" : "fr-FR"}`,
      { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36" }, signal: AbortSignal.timeout(20000) });
    const t = r.ok ? await r.text() : "";
    const un = (x) => String(x || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    const out = [];
    for (const it of t.split("<item>").slice(1)) {
      let url = un((it.match(/<link>([\s\S]*?)<\/link>/) || [])[1]).trim();
      if (/bing\.com/.test(url) && /[?&]url=/.test(url)) { try { url = new URL(url).searchParams.get("url") || url; } catch {} }
      const titre = un((it.match(/<title>([\s\S]*?)<\/title>/) || [])[1]).replace(/<[^>]+>/g, "").trim();
      const resume = un((it.match(/<description>([\s\S]*?)<\/description>/) || [])[1]).replace(/<[^>]+>/g, "").trim().slice(0, 400);
      let source = ""; try { source = new URL(url).hostname.replace(/^www\./, ""); } catch {}
      if (url && !/bing\.com|wikipedia\.org/.test(url)) out.push({ titre, url, source, resume });
      if (out.length >= n) break;
    }
    return out;
  } catch { return []; }
}

async function enrichir(g) {
  const CIBLE = SUJETS ? 5 : 3;           // sujets à lire (4 à 7 min) : plus d'articles, plus de faits prouvables
  const urls = [...new Set(g.items.map((x) => x.url).filter((u) => u && !/news\.google\.com/.test(u)))].slice(0, CIBLE);
  if (urls.length < (SUJETS ? CIBLE : 2)) {                // presse trouvée par Google News : liens directs cherchés via GDELT (mêmes mots-clés)
    const q = mots(g.items[0].titre).slice(0, 6).join(" ");
    try {
      const r = await fetch(`https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(q)}&mode=artlist&maxrecords=8&timespan=48h&format=json`, { signal: AbortSignal.timeout(30000) });
      const j = r.ok ? await r.json() : null;
      for (const a of j?.articles || []) if (urls.length < CIBLE && a.url && !urls.includes(a.url)) { urls.push(a.url); g.items.push({ titre: a.title, url: a.url, source: a.domain, date: new Date().toISOString(), origine: "gdelt" }); }
    } catch {}
    await dormir(5.5);
  }
  if (urls.length < (SUJETS ? CIBLE : 2)) {   // toujours trop peu : Bing Actualités (sujet précis, dernières 48 h)
    const q = String(g.note?.evenement || g.items[0].titre || "").replace(/[«»"“”]/g, " ").split(/\s+/).slice(0, 9).join(" ");
    for (const a of await bingNews(q)) {
      if (urls.length >= CIBLE) break;
      if (urls.includes(a.url)) continue;
      urls.push(a.url);
      g.items.push({ titre: a.titre, url: a.url, source: a.source, resume: a.resume, date: new Date().toISOString(), origine: "bing-actualites" });
    }
  }
  const textes = (await Promise.all(urls.map(lire))).filter(Boolean);
  g.texte = [g.items.map((x) => `• ${x.titre}${x.resume ? ` — ${x.resume}` : ""} (${x.source})`).join("\n"), ...textes].join("\n\n").slice(0, 9000);
  g.nb_sources = new Set(g.items.map((x) => (x.source || "").toLowerCase().replace(/^www\./, ""))).size;
  try { await traduireSources(g); } catch (e) { log(`    traduction des sources en arabe impossible (${String(e.message).slice(0, 80)}) : dossier écrit sur l'original`); }
  try { const ctx = await contexteWiki(g); if (ctx) g.texte += `\n\nCONTEXTE (Wikipédia, article « ${ctx.titre} ») :\n${ctx.extrait}`; } catch {}
  if (!FOND_OFF) try { const f = await fondPresse(g, urls); if (f) g.texte += `\n\n${f}`; } catch {}
  if (CONTRE_CATS.includes(g.note?.categorie)) {
    const autres = autresPour(g, POOL_AUTRES);
    if (autres.length) g.texte += `\n\nAUTRES LECTURES (presse étrangère et indépendante — à citer avec leur nom) :\n` + autres.map((x) => `• ${x.source} : ${x.titre}${x.resume ? ` — ${x.resume}` : ""}`).join("\n");
    const jugee = /condamn|verdict|jugement|prison ferme|cour d.assises|tribunal|relax|acquitt/.test(plat(g.items.map((x) => `${x.titre} ${x.resume || ""}`).join(" ")));
    g.precedents = jugee ? [] : precedentsPour(g);       // affaire déjà jugée : pas de fiche « démenti / aveu » du catalogue
    if (!g.precedents.length && !SUJETS_SANS_PREC) { try { g.precedents.push(...await precedentsDyn(g, 2 - g.precedents.length)); } catch (e) { log(`    précédents hors catalogue impossibles (${String(e.message).slice(0, 80)})`); } }
    g.autres = autres.map((x) => ({ nom: x.source, url: x.url || "" }));
  } else if (!SUJETS_SANS_PREC) {
    // VALEUR AJOUTÉE (12/12/2026) : TOUT dossier (fait divers, santé, argent, société…) reçoit un parallèle historique VÉRIFIÉ —
    // c'est la signature de la chaîne ; sans lui, le contrôle des faits retirait tout rappel historique écrit de mémoire.
    g.precedents = [];
    try { g.precedents.push(...await precedentsDyn(g, 2)); } catch (e) { log(`    précédents hors catalogue impossibles (${String(e.message).slice(0, 80)})`); }
  }
  if (g.precedents?.length) g.texte += `\n\nPRÉCÉDENTS HISTORIQUES AVÉRÉS RETENUS POUR CE DOSSIER :\n` + g.precedents.map((f) => `• ${f.fait} (Ce précédent illustre : ${f.type}.)`).join("\n");
  return g;
}

// ---------------------------------------------------------------- 3a) CONTRE-LECTURE
// Catégories où la contre-lecture est obligatoire ; précédents historiques AVÉRÉS (documentés, reconnus) que le texte peut citer :
// ils sont ajoutés aux sources du dossier, donc la vérification des faits les accepte.
let POOL_AUTRES = [];
const SUJETS_SANS_PREC = String(process.env.WARROOM_PRECEDENTS ?? "1").trim() === "0";
const CONTRE_CATS = ["GÉOPOLITIQUE", "GUERRE", "POLITIQUE", "SCANDALE", "CORRUPTION", "CYBER", "RÉVÉLATION"];
// Catalogue des précédents (scripts/warroom/precedents.md, modifiable sans toucher au code). Le PROGRAMME choisit les fiches qui
// collent au dossier ; l'IA ne reçoit que celles-là (0, 1 ou 2), donc elle ne peut ni oublier la bonne ni plaquer une fiche hors sujet.
let _cat = null;
const catalogue = () => _cat || (_cat = (() => {
  try {
    const src = readFileSync(new URL("./precedents.md", import.meta.url), "utf8");
    return src.split(/^## /m).slice(1).map((bloc) => {
      const [nom, ...l] = bloc.split("\n");
      const champ = (k) => (l.find((x) => x.startsWith(k + ":")) || "").slice(k.length + 1).trim();
      const liste = (k) => champ(k).split(",").map((x) => plat(x)).filter(Boolean);
      return { nom: nom.trim(), repere: liste("repere"), mots: liste("mots"), forts: liste("forts"), type: champ("type"), fait: champ("fait") };
    }).filter((f) => f.fait && f.repere.length && f.mots.length);
  } catch (e) { console.log(`::warning::catalogue des précédents illisible (${e.message}) : contre-lecture sans précédent`); return []; }
})());
// ---------------------------------------------------------------- précédents HORS catalogue (tout sujet, présent ou futur)
// L'IA PROPOSE un précédent réel (titre d'article Wikipédia) ; le PROGRAMME vérifie que la page existe et en lit l'extrait officiel ;
// une AUTRE IA écrit le fait UNIQUEMENT à partir de cet extrait et juge le parallèle ; le programme revérifie que dates, chiffres et noms
// du fait figurent bien dans l'extrait. Rien d'inventé ni de plaqué à contresens ne passe : au moindre doute, aucun précédent.
async function wiki(titre, complet = false) {
  for (const l of ["fr", "en"]) {
    try {
      const r = await fetch(`https://${l}.wikipedia.org/w/api.php?action=query&prop=extracts|pageprops${complet ? "" : "&exintro=1&exchars=1800"}&explaintext=1&exsectionformat=plain&redirects=1&ppprop=disambiguation&format=json&titles=${encodeURIComponent(titre)}`,
        { headers: { "user-agent": "JournalDuNon-WarRoom/1.0 (veille d'actualite)" }, signal: AbortSignal.timeout(15000) });
      if (!r.ok) continue;
      const p = Object.values((await r.json()).query?.pages || {})[0];
      const ext = String(p?.extract || "").trim().replace(/\n(?:Voir aussi|Notes et références|Références|Bibliographie|Liens externes|See also|References|External links|Further reading)\n[\s\S]*$/, "").slice(0, complet ? 9000 : 1800);
      if (!p || p.missing !== undefined || p.pageprops?.disambiguation !== undefined || ext.length < 200) continue;
      return { titre: p.title, extrait: ext, langue: l, url: `https://${l}.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, "_"))}` };
    } catch {}
  }
  return null;
}
// CONTEXTE : l'article Wikipédia de l'affaire, de la personne ou du lieu au cœur du dossier (recherche SANS IA, sur les noms propres
// des titres) ; gardé seulement si son titre partage un nom propre avec le dossier. Il donne le « avant » que les dépêches n'ont pas.
async function contexteWiki(g) {
  const titres = g.items.slice(0, 6).map((x) => x.titre).join(" ");
  const noms = [...new Set((titres.match(/(?<!\p{L})\p{Lu}[\p{L}'’-]{2,}/gu) || []).filter((w) => !MAJ_COURANTS.has(plat(w))))].slice(0, 6);
  if (!noms.length) return null;
  for (const l of ["fr", "en"]) {
    try {
      const r = await fetch(`https://${l}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(noms.slice(0, 4).join(" "))}&srlimit=3&format=json`,
        { headers: { "user-agent": "JournalDuNon-WarRoom/1.0 (veille d'actualite)" }, signal: AbortSignal.timeout(15000) });
      const res = r.ok ? (await r.json()).query?.search || [] : [];
      for (const h of res) {
        const t = plat(h.title);
        if (!noms.some((n) => t.includes(plat(n)))) continue;            // sans nom propre commun : hors sujet
        const w = await wiki(h.title, true);
        if (w && w.extrait.length >= 300) return { titre: w.titre, extrait: w.extrait.slice(0, 5000) };   // l'historique : la valeur ajoutée
      }
    } catch {}
  }
  return null;
}

async function precedentsDyn(g, n) {
  const dossier = `${g.items.slice(0, 6).map((x) => `• ${x.titre}`).join("\n")}\n${String(g.texte || "").slice(0, 1800)}`;
  const deja = (g.precedents || []).map((f) => f.nom);
  const prop = await ia("Tu es historien et rédacteur en chef d'une émission d'actualité. Réponds en JSON valide.",
    `Dossier d'actualité :
${dossier}

Propose 0 à 4 précédents historiques RÉELS, documentés (récents ou anciens, en France ou ailleurs), qui ÉCLAIRENT ce dossier : le
MÊME MÉCANISME (une alerte minimisée, un démenti suivi d'un aveu, une crise de la dette qui fait tomber un pouvoir, une fuite de données
qui se répète, une violence de rue qui monte puis qu'une politique fait reculer, des privilèges d'élus révélés, une épidémie qui revient
quand la vaccination baisse, une accusation servant de prétexte à une guerre…) ou la MÊME SITUATION dont l'issue connue dit ce qui
risque d'arriver ensuite. Le parallèle doit APPRENDRE quelque chose au public (ce qui s'est passé, comment ça a fini, ce qui a marché ou
échoué) ; pas un simple point commun de lieu, de pays ou de thème. Choisis pour la LEÇON, pas pour le thème : pour un jeune tué au
couteau, pas un attentat terroriste, mais une ville ou un pays qui a connu la même vague et ce qui l'a fait reculer ou empirer ; pour
une fuite de données, la fuite précédente et ce qu'elle a changé (ou pas) ; pour un budget, une crise de la dette et sa suite.
Préfère ce que le grand public ignore ou a oublié. Si rien ne colle, réponds [].
${deja.length ? `Déjà retenus (ne pas les redonner) : ${deja.join(" ; ")}.\n` : ""}Pour chacun : "article" = titre EXACT de son article Wikipédia (français ou anglais), "mecanisme" = le mécanisme commun en une phrase,
"lecon" = ce que son issue apprend sur la suite de ce dossier, en une phrase.
Réponds : {"precedents": [{"article": "…", "mecanisme": "…", "lecon": "…"}]}`, { maxTokens: 900, temperature: 0.2, tours: 2 });
  const out = [];
  for (const c of (prop.precedents || []).slice(0, 4)) {
    if (out.length >= n) break;
    const w = await wiki(String(c.article || "").trim(), true);      // article COMPLET : l'issue est rarement dans le chapeau
    if (!w || deja.some((d) => plat(d) === plat(w.titre))) continue;
    let j;
    try {
      j = await ia("Tu es historien et vérificateur de faits. Réponds en JSON valide.",
        `Voici l'extrait OFFICIEL de l'article « ${w.titre} » :
${w.extrait}

Dossier d'actualité à rapprocher :
${dossier}

Mécanisme proposé : ${c.mecanisme}
Leçon proposée : ${c.lecon || "—"}

1) "fait" : le précédent en 2 à 3 phrases françaises (70 mots max) : sa DATE, ce qui s'est passé, et COMMENT ÇA A FINI, écrit UNIQUEMENT avec ce que dit l'extrait (aucun chiffre, nom ni date qui n'y figure).
2) "pertinent" : true seulement si le dossier présente VRAIMENT le même mécanisme, sans accuser qui que ce soit.
3) "force" : 1 (parallèle discutable), 2 (bon), 3 (évident : le MÊME mécanisme, qu'un historien validerait sans hésiter). Dans le doute, 1.
   Refuse (pertinent=false) tout parallèle qui assimile des personnes actuelles (suspects, élus, victimes) à un coupable historique ;
   un fait divers peut être rapproché d'une VAGUE du même type et de la politique qui y a répondu, jamais d'un attentat ou d'un crime d'État.
   Garde les NOMS PROPRES tels qu'écrits dans l'extrait (même s'il est en anglais) ; écris les nombres en chiffres.
4) "type" : ce que le précédent APPREND sur la suite de ce dossier, en une phrase (la leçon, pas un résumé).
5) "repere" : 1 à 3 mots-clés (minuscules) par lesquels un texte le nommerait (ex. un nom de lieu ou de personne de l'extrait).
Réponds : {"fait": "…", "pertinent": true, "force": 2, "type": "…", "repere": ["…"]}`, { maxTokens: 500, depart: 1, temperature: 0.1, tours: 2 });
    } catch { continue; }
    const fait = LATIN(String(j.fait || "").trim()), ext = plat(w.extrait), extN = chiffres(w.extrait);
    const noms = (fait.replace(/^\s*\S+/, "").match(/\b\p{Lu}[\p{L}’'-]{2,}/gu) || []).flatMap((m) => plat(m).split(" ")).filter((x) => x && x.length >= 4 && !MAJ_COURANTS.has(x));
    const nomsOk = !noms.length || noms.filter((x) => ext.includes(x)).length >= Math.ceil(noms.length * 0.7);   // page anglaise : noms de pays/lieux traduits tolérés
    const repere = (Array.isArray(j.repere) ? j.repere : []).map((x) => plat(x)).filter((x) => x.length >= 3 && (ext.includes(x) || plat(fait).includes(x))).slice(0, 3);
    const sain = j.pertinent === true && Number(j.force) >= 2 && fait.length >= 40 && /\b(1[5-9]|20)\d\d\b/.test(fait) && repere.length
      && chiffres(fait).every((x) => extN.includes(x)) && nomsOk && !NOUS.test(fait);
    log(`    précédent hors catalogue « ${w.titre} » : ${sain ? "retenu" : "écarté"}${sain ? "" : j.pertinent === false ? " (parallèle non pertinent)" : " (non vérifiable dans la page)"}`);
    if (sain) out.push({ nom: w.titre, repere, mots: [], forts: [], type: String(j.type || c.mecanisme || "").trim(), fait: `${fait} (Source : Wikipédia, article « ${w.titre} ».)`, obligatoire: true, dynamique: true });
  }
  return out;
}
const contient = (txt, mot) => (" " + txt + " ").includes(" " + mot + " ");
// score d'une fiche pour un dossier : nombre de « mots » trouvés, à condition qu'au moins un mot « fort » (le thème précis) y soit
function precedentsPour(g) {
  const txt = plat(`${g.items.map((x) => `${x.titre} ${x.resume || ""}`).join(" ")} ${String(g.texte || "").slice(0, 4000)}`);
  return catalogue().map((f) => {
    const forts = f.forts.filter((m) => contient(txt, m)).length;
    const mots = f.mots.filter((m) => contient(txt, m)).length;
    return { f, score: forts ? mots + forts : 0 };
  }).filter((x) => x.score >= 3).sort((a, b) => b.score - a.score).slice(0, 2)
    .map((x) => ({ ...x.f, obligatoire: x.score >= 5 }));
}
const cite = (texte, f) => f.repere.some((r) => contient(plat(texte), r));
const ALIAS = { pologne: "poland polish", iran: "iranian tehran", "israël": "israel israeli", israel: "israeli", russie: "russia russian moscow", moscou: "moscow kremlin",
  ukraine: "ukrainian kyiv kiev", "états-unis": "us usa washington american", chine: "china chinese beijing", "yémen": "yemen houthi houthis", houthis: "houthi yemen",
  liban: "lebanon hezbollah", syrie: "syria syrian", gaza: "gaza palestinian hamas", "arabie": "saudi riyadh", danemark: "denmark danish copenhagen",
  allemagne: "germany german berlin", otan: "nato", turquie: "turkey turkish ankara", inde: "india indian", "corée": "korea korean", venezuela: "venezuelan",
  poutine: "putin", netanyahou: "netanyahu", "zelensky": "zelenskyy zelensky", trump: "trump", macron: "macron", xi: "xi jinping", "égypte": "egypt", irak: "iraq iraqi",
  afghanistan: "afghan taliban", soudan: "sudan", "mali": "mali", niger: "niger", "algérie": "algeria", maroc: "morocco", "tunisie": "tunisia" };
function autresPour(g, pool) {
  if (!pool?.length) return [];
  const titres = g.items.map((x) => `${x.titre} ${x.resume || ""}`).join(" ");
  const noms = new Set((titres.match(/(?<!\p{L})\p{Lu}[\p{L}'’-]{1,}/gu) || []).map((m) => plat(m)).filter((w) => w.length >= 2 && !MAJ_COURANTS.has(w)));
  const cles = new Set();
  for (const w of noms) { cles.add(w); for (const [k, v] of Object.entries(ALIAS)) if (plat(k) === w) v.split(" ").forEach((x) => cles.add(x)); }
  if (!cles.size) return [];
  const sc = pool.map((x) => { const m = new Set(plat(`${x.titre} ${x.resume || ""}`).split(" ")); return [x, [...cles].filter((k) => m.has(k)).length]; })
    .filter(([, s]) => s >= 2).sort((a, b) => b[1] - a[1]);
  const vus = new Set(), out = [];
  for (const [x] of sc) { if (vus.has(x.source)) continue; vus.add(x.source); out.push(x); if (out.length >= 4) break; }
  return out;
}

// étiquettes de plan que certains modèles écrivent dans le texte (« Mini-hook : », « Punchline : », « Question ouverte : »…) : retirées
const ETIQ = /(^|[.!?…]\s+)(?:mini[\s‑-]?hook|hook|accroche|punchline|chute|question ouverte|question au public|question|d[ée]cryptage|mon analyse|l'analyse|analyse indign[ée]e|analyse|angle|les faits|faits|conclusion|le contexte|contexte|le d[ée]roul[ée]ment|d[ée]roul[ée]ment|contre[\s-]?lecture)\s*:\s*/gi;
// majuscule après un point… sauf après une initiale ou une abréviation (« Florian M. soit jugé », « M. Dupont », « Mme. »)
const ABREV = /(?:^|\s)(?:\p{Lu}|M|Mme|Mlle|Dr|Pr|St|Ste|av|J\.-C|etc)\.\s+$/u;
const sansEtiquettes = (t) => { const x = String(t).replace(ETIQ, "$1");
  return x.replace(/(^|[.!?…]\s+)(\p{Ll})/gu, (m, a, c, i) => (a && ABREV.test(x.slice(Math.max(0, i - 12), i + a.length)) ? m : a + c.toUpperCase())); };
// un titre d'article recopié en tête de phrase SANS point (« … dès janvier 2027 Le 24 novembre, … ») : le point est remis ;
// et une majuscule mise à tort après une initiale (« Florian M. Soit jugé ») est corrigée
function recoller(texte, titres = []) {
  let t = String(texte);
  for (const ti of titres) {
    const x = String(ti || "").replace(/\s+[-–—|]\s+[^-–—|]{2,40}$/, "").trim();
    if (x.split(/\s+/).length < 4) continue;
    const k = t.indexOf(x);
    if (k >= 0 && /^\s+\p{Lu}/u.test(t.slice(k + x.length))) t = t.slice(0, k + x.length).replace(/[,;:]$/, "") + "." + t.slice(k + x.length);
  }
  return t.replace(/(\s\p{Lu}\.\s+)(Soit|Est|A|Sera|Avait|Aurait|Devra|Doit|Qui|Que|Dont|Et|Ou|Mais|Pour|Dans|Sur|Avec)\b/gu, (m, a, w) => a + w.toLowerCase());
}

// ---------------------------------------------------------------- 3bis) garde-fous contre l'invention
// a) une citation entre guillemets qui ne figure pas dans les sources = phrase retirée (les expressions courtes, ≤ 3 mots, restent)
const plat = (x) => String(x).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’'‘`]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
function citationsSures(texte, source, quiet = false) {
  const src = plat(source);
  const phr = texte.split(/(?<=[.!?…])\s+/);
  const ok = phr.filter((p) => [...p.matchAll(/[«“"]\s*([^»”"]{3,}?)\s*[»”"]/g)].every((m) => m[1].split(/\s+/).length <= 3 || src.includes(plat(m[1]))));
  if (ok.length < phr.length && !quiet) log(`    ${phr.length - ok.length} phrase(s) retirée(s) : citation absente des sources`);
  return ok.join(" ");
}
// un extrait « copié » par l'IA est retrouvé dans les sources même s'il diffère un peu (accents, apostrophes, un mot changé) :
// il faut une fenêtre du texte source où au moins 85 % de ses mots se retrouvent. Moins de 6 mots = pas une preuve.
function extraitPos(extrait, source) {
  const e = plat(extrait || "").split(" ").filter(Boolean);
  if (e.length < 4) return -1;
  const s = plat(source).split(" ");
  const L = e.length;
  for (let i = 0; i + L <= s.length; i++) if (s[i] === e[0] && s.slice(i, i + L).join(" ") === e.join(" ")) return i;   // copie exacte (≥ 4 mots : un titre court suffit)
  if (L < 6) return -1;
  const need = Math.ceil(L * 0.85);
  for (let i = 0; i + L <= s.length + 2; i++) {
    const win = new Map();
    for (const w of s.slice(i, i + L + 2)) win.set(w, (win.get(w) || 0) + 1);
    let ok = 0;
    for (const w of e) { const c = win.get(w); if (c) { ok++; win.set(w, c - 1); } }
    if (ok >= need) return i;
  }
  return -1;
}
const extraitTrouve = (extrait, source) => extraitPos(extrait, source) >= 0;
// les noms propres et les chiffres d'une phrase factuelle doivent se trouver AUTOUR de sa preuve (± 80 mots) : une preuve exacte sur
// la Grèce ne peut pas servir à une phrase qui dit « Strasbourg » (la ville a été déplacée par l'IA)
function prochesDeLaPreuve(phrase, preuve, source) {
  const i = extraitPos(preuve, source);
  if (i < 0) return false;
  // zone = la (ou les) phrase(s) des sources où se trouve la preuve
  const L = plat(preuve).split(" ").filter(Boolean).length;
  const zone = [];
  let k = 0;
  for (const ph of String(source).split(/(?<=[.!?…])\s+|\n+/)) {
    const w = plat(ph).split(" ").filter(Boolean);
    if (k + w.length > i && k < i + L) zone.push(...w);
    k += w.length;
  }
  const zw = new Set(zone), zj = zone.join(" ");
  const noms = (String(phrase).replace(/^\s*\S+/, "").match(/\b\p{Lu}[\p{L}’'-]{2,}/gu) || []).flatMap((m) => plat(m).split(" ")).filter((w) => w && !MAJ_COURANTS.has(w));
  const nums = chiffres(phrase).filter((n) => !/^(19|20)\d\d$/.test(n));
  return noms.every((w) => zw.has(w)) && nums.every((n) => zj.replace(/ /g, "").includes(n));
}

// tout nom propre d'une phrase factuelle (personne, ville, organisation…) doit exister dans les sources
const MAJ_COURANTS = new Set("le la les un une des de du et en au aux il elle ils elles je vous on ce cette ces son sa ses leur leurs selon pour par dans sur avec sans mais ou donc or ni car quand alors depuis après avant pendant face entre lors chaque tout tous toute toutes aucun aucune plus moins très trop bien mal regardez attention voici voilà enfin ensuite puis bref oui non france etat état république gouvernement ministre président".split(" "));
function nomsConnus(phrase, source) {
  const src = new Set(plat(source).split(" "));
  const mots = String(phrase).replace(/^\s*\S+/, "").match(/\b\p{Lu}[\p{L}’'-]{2,}/gu) || [];
  return mots.every((m) => { const w = plat(m).split(" "); return w.every((x) => MAJ_COURANTS.has(x) || src.has(x)); });
}

// b) vérification des faits par un AUTRE fournisseur que celui qui a écrit : chaque phrase qui affirme un fait absent des sources
//    (ou contredit par elles) est corrigée d'après les sources, ou retirée.
// victimes = le dossier touche des morts, blessés, enfants, violences sexuelles ou sinistrés : aucun humour toléré.
// verifierPhrases renvoie null si la vérification n'a pas pu se faire (IA saturée), sinon
//   { sorties: [phrase gardée | phrase recadrée | null], faits, avis, retirees, corrigees, refusees: [phrases retirées] }.
const MARQUE_AVIS = /^(le non du jour|la position du jour|et si|coïncidence|je ne (dis|vous dis) pas|posez-vous|à qui profite|à mon (sens|avis)|je (pense|crois|trouve|me demande|constate|vous laisse|dis non)|ce qui me révolte|selon moi|pour moi|franchement|il me semble|j'ai l'impression)/i;
async function verifierPhrases(phr, source, depart, victimes = false) {
  if (!phr.length) return { sorties: [], faits: 0, avis: 0, retirees: 0, corrigees: 0, refusees: [] };
  if (reste() < 5 * 60e3) return null;
  // PREUVE OBLIGATOIRE, phrase par phrase : chaque phrase factuelle doit être appuyée par un extrait EXACT des sources, retrouvé
  // mécaniquement. Pas de preuve retrouvée = phrase retirée (ou remplacée par une version qui colle à la preuve). Les liens de cause,
  // les lieux (ville, département, région), les qualifications et les déductions sont des faits comme les autres. Un avis, une
  // punchline ou une phrase d'humour qui glisse un fait (« la police débarque au siège… », « votre argent est en danger ») est un fait.
  let j;
  try {
    j = await ia("Tu es vérificateur de faits (fact-checker) et juriste pour une émission d'actualité. Réponds en JSON valide.",
      `Voici les phrases numérotées d'un texte, puis ses SOURCES. Pour CHAQUE phrase, donne :
- "type" : "fait" (affirme quelque chose sur le réel : événement, action, présence, nom, chiffre, date, lieu, cause, conséquence,
  qualification, comparaison, déduction, menace, danger), "analyse", "avis" (jugement personnel SANS aucun fait nouveau), "question",
  ou "humour" ;
  "analyse" = un RAISONNEMENT d'analyste construit sur des faits DÉJÀ présents dans le texte ou les sources : le mécanisme (« c'est la
  même mécanique qu'en 2013 »), qui gagne et qui paie, ce que le précédent laisse prévoir, une projection présentée comme telle
  (« ce qui risque d'arriver… »), un lien logique entre deux faits prouvés — À CONDITION de n'introduire AUCUN nom, chiffre, date,
  événement, accusation ou culpabilité nouveaux (sinon c'est un "fait") ; la valeur ajoutée de l'émission, à NE PAS traiter comme un fait ;
- "affirme_un_fait" : true si la phrase, même présentée comme un avis, une image, une punchline ou de l'humour, laisse entendre
  quelque chose sur le réel qui n'est pas déjà prouvé ailleurs (une action, une présence, un danger, une culpabilité) ; sinon false ;
- pour un "fait" (ou "affirme_un_fait": true) : "preuve" = un extrait COPIÉ MOT POUR MOT des sources (4 à 50 mots ; un titre d'article
  entier peut servir) qui prouve TOUT ce
  que dit la phrase — y compris le lieu exact, le lien de cause à effet, la qualification juridique. Si la phrase dit PLUS que ce que
  prouve l'extrait, donne "correction" = la phrase réécrite pour ne dire QUE ce que prouve l'extrait (même ton). Sans extrait : "preuve": "".
- une personne non condamnée présentée comme coupable, même par une image (« vendre les clés », « ceux qui l'ont brisée ») :
  "type": "fait", "correction" avec « accusé », « soupçonné », « mis en examen », ou "preuve": "" si impossible.
- une phrase qui renvoie à quelque chose que le texte n'a pas dit (« cette baisse », « ce décalage » sans antécédent) : "type": "fait", "preuve": "".${victimes ? `
- CE TEXTE PARLE DE VICTIMES : toute ironie, sarcasme ou moquerie est "humour" ; toute description explicite d'actes sexuels est
  un "fait" dont la "correction" n'utilise que les mots du droit (« viol », « agression sexuelle »).` : ""}
Réponds : {"phrases": [{"n": 0, "type": "fait", "affirme_un_fait": true, "preuve": "…", "correction": "…"}, …]} — une entrée par phrase.

PHRASES :
${phr.map((p, i) => `[${i}] ${p}`).join("\n")}

SOURCES :
${source}`, { maxTokens: 6000, depart, temperature: 0.1, tours: 2 });
  } catch (e) { log(`    vérification des faits impossible pour l'instant (${String(e.message).slice(0, 80)}) : nouvel essai à la fin`); return null; }
  const res = new Map((j.phrases || []).filter((x) => x && isFinite(x.n)).map((x) => [Number(x.n), x]));
  if (res.size < phr.length * 0.8) { log(`    vérification incomplète (${res.size}/${phr.length} phrases) : nouvel essai à la fin`); return null; }
  const prouve = (x) => extraitTrouve(x, source);
  const sure = (x) => x && !NOUS.test(x) && !QUEMANDE.test(x) && !HORS_DOSSIER.test(x) && chiffresSurs(x, source) && citationsSures(x, source, true) === x;
  const st = { sorties: [], faits: 0, avis: 0, retirees: 0, corrigees: 0, refusees: [] };
  const non = (p) => { st.sorties.push(null); st.retirees++; st.refusees.push(p); };
  phr.forEach((p, i) => {
    const r = res.get(i);
    const type = String(r?.type || "").toLowerCase();
    const question = type === "question" || /\?\s*$/.test(p);
    if (!r) { if (question || MARQUE_AVIS.test(p)) { st.sorties.push(p); st.avis++; } else non(p); return; }
    // un avis / une image / de l'humour sans fait : gardé (sauf humour sur un dossier à victimes), à condition de n'introduire
    // ni nom propre ni chiffre absents des sources (contrôle mécanique, indépendant de l'IA)
    if ((type === "question" || type === "avis" || type === "humour" || type === "analyse") && r.affirme_un_fait !== true) {
      if (type === "humour" && victimes) return non(p);
      if (!nomsConnus(p, source) || !chiffresSurs(p, source)) return non(p);
      st.sorties.push(p); if (!question) st.avis++; return;
    }
    // fait : preuve exacte obligatoire
    if (!prouve(r.preuve)) return non(p);
    const c = String(r.correction || "").trim();
    if (c && c !== p) { if (sure(c) && nomsConnus(c, source) && prochesDeLaPreuve(c, r.preuve, source)) { st.sorties.push(c); st.corrigees++; st.faits++; } else non(p); return; }
    if (!nomsConnus(p, source) || !prochesDeLaPreuve(p, r.preuve, source)) return non(p);
    st.sorties.push(p); st.faits++;
  });
  return st;
}
const phrases = (t) => String(t).split(/(?<=[.!?…])\s+/).filter(Boolean);
// une phrase qui redit une autre phrase du même texte (≥ 75 % de ses mots pleins s'y retrouvent) : la plus courte est retirée
function sansRedites(texte) {
  const ps = phrases(texte), M = ps.map((p) => new Set(plat(p).split(" ").filter((w) => w.length >= 4)));
  const out = ps.filter((p, i) => {
    if (M[i].size < 4 || /\?\s*$/.test(p)) return true;
    return !ps.some((q, k) => k !== i && M[k].size >= M[i].size && (M[k].size > M[i].size || k > i) && [...M[i]].filter((w) => M[k].has(w)).length >= Math.ceil(M[i].size * 0.75));
  });
  return out.join(" ");
}
// Renvoie { texte, ok, faits, avis, retirees, refusees } : ok = false si la vérification n'a pas pu se faire (nouvel essai à la fin,
// sinon dossier retiré).
async function verifierFaits(texte, source, depart, victimes = false) {
  const st = await verifierPhrases(phrases(texte), source, depart, victimes);
  if (!st) return { texte, ok: false, faits: 0, avis: 0, retirees: 0, refusees: [] };
  if (st.retirees || st.corrigees) log(`    vérification des faits : ${st.corrigees} phrase(s) recadrée(s) sur la preuve, ${st.retirees} retirée(s) (sans preuve)`);
  return { texte: st.sorties.filter(Boolean).join(" ").replace(/\s{2,}/g, " ").trim(), ok: true, faits: st.faits, avis: st.avis, retirees: st.retirees, refusees: st.refusees };
}
// un dossier « amputé » (faits retirés, opinions qui dominent) se lit mal : il est réécrit, ou retiré
// « avis » = l'analyse indignée assumée (« à mon sens… ») : c'est le style de la chaîne, elle n'élimine plus un dossier tant que
// les faits prouvés tiennent la route (vu le 03/12 : un dossier à 6 faits prouvés retiré pour 11 avis)
const maigre = (v) => v.ok && (v.faits < 3 || v.avis > v.faits * 2 + 2);
const ampute = (v) => v.ok && (maigre(v) || v.faits < 3 || v.retirees >= 2);

// c) MÉDIAS RECONNUS : si aucun ne rapporte le sujet, il n'est pas écarté (journalisme citoyen), mais le texte dit clairement qui
//    est la seule source (« selon X, seul à le rapporter à ce stade ») — la responsabilité de l'information reste à cette source.
const RECONNUS = ["afp", "reuters", "bfmtv", "bfm tv", "rmc", "tf1 info", "tf1info", "franceinfo fr", "lemonde", "lefigaro", "leparisien", "ouest-france", "associated press", "le monde", "franceinfo", "france info", "france 24", "france24", "rfi", "bfm", "le figaro",
  "liberation", "20 minutes", "20minutes", "ouest france", "l'express", "lexpress", "le point", "le parisien", "europe 1", "mediapart", "tf1",
  "france 3", "france 2", "france televisions", "francetvinfo", "ici.fr", "france bleu", "sud ouest", "la depeche", "le telegramme",
  "la voix du nord", "le progres", "nice matin", "corse matin", "la nouvelle republique", "lanouvellerepublique", "les echos", "la tribune",
  "courrier international", "l'obs", "nouvel obs", "marianne", "le jdd", "cnews", "lci", "rtl", "france inter", "le dauphine", "l'est republicain",
  "midi libre", "le republicain lorrain", "dna", "challenges", "capital", "l'opinion", "la croix", "l'humanite", "le canard enchaine",
  "public senat", "lcp", "arte", "euronews", "bbc", "cnn", "the guardian", "new york times", "nytimes", "washington post", "bloomberg",
  "financial times", "al jazeera", "le soir", "rtbf", "le temps", "le vif", "rts", "dw", "politico", "the times", "wall street journal",
  "le journal du dimanche", "la provence", "l'union", "le berry", "la montagne", "le populaire", "centre presse", "presse ocean",
  "cisa", "usgs", "gdacs", "gouv.fr", "service-public", "elysee", "interieur.gouv"];
const plat2 = (x) => plat(x).replace(/[-.]/g, " ");
const estReconnu = (nom) => { const n = ` ${plat2(nom)} `; return RECONNUS.some((r) => n.includes(` ${plat2(r)} `)); };
function seuleSource(g) {
  const noms = [...new Set(g.items.map((x) => String(x.source || "").trim()).filter(Boolean))];
  if (g.officiel || g.revendication) return null;
  if (g.nb_sources === 1) return noms.slice(0, 1);          // UNE seule source, même un grand média : toujours dit à l'antenne
  if (noms.some(estReconnu)) return null;
  return noms.slice(0, 2);
}
// jamais une adresse « https://… » lue à l'antenne : nom lisible (« le site exemple »)
const nomOral = (x) => nomLisible(String(x || "").replace(/\s*\([^)]*\)/g, "").replace(/[!?]+(?=\s|$)/g, "").replace(/\s{2,}/g, " ").trim());
const listeNoms = (n0) => { const n = [...new Set((n0 || []).map(nomOral).filter(Boolean))]; return n.length > 1 ? `${n.slice(0, -1).join(", ")} et ${n[n.length - 1]}` : n[0] || "un seul site"; };

// d) SUICIDE : un fait VRAI, vérifié et sourcé est dit à l'antenne (choix éditorial du 01/12/2026), comme tout autre fait ; mais
//    jamais le MOYEN ni le détail de l'acte (règles de l'OMS pour les médias : c'est ce détail qui crée l'effet d'imitation et qui fait
//    limiter la vidéo par YouTube), jamais d'humour ni de punchline dessus, jamais présenté comme une issue.
//    WARROOM_SUICIDE=0 : ancien comportement (sujet écarté, phrases retirées).
const SUICIDE_OK = String(process.env.WARROOM_SUICIDE ?? "1").trim() !== "0";
const METHODE = /\b(pendu|pendue|pendus|pendaison|pendre|corde|jet[ée]e? (du|d'un|de la|par la|sous)|saut[ée]e? (du|d'un|de la|par la|dans le vide)|d[ée]fenestr|par la fen[eê]tre|du haut d|arme (à feu|de service)|fusil|pistolet|revolver|balle dans|tir[ée]e? une balle|m[ée]dicaments?|comprim[ée]s|surdose|overdose|intoxi|pesticide|poison|gaz|veines?|poignets?|lame|couteau|rasoir|sous (un|le) train|voie ferr[ée]e|noy[ée]|noyade|asphyxi|br[uû]l[ée]|essence)\b/i;
const detailAutolyse = (x) => AUTOLYSE.test(plat0(x)) && (!SUICIDE_OK || METHODE.test(plat0(x)));
const AUTOLYSE = /(?<!(attentats?|drones?|missions?|kamikazes?|opérations?|commandos?|bombes?|vestes?|ceintures?)[- ])\bsuicid(e|es|é|ée|és|ées|er|ait|aient|ent|ant)?\b(?! (politique|électoral|commercial|économique|collectif des))|automutil|s'est donn[ée]e? la mort|mis fin à (ses|sa) (jours|vie)|immol|(s'est|s'était|se serait|s'être|s'étant) (en fait |lui-même |elle-même )*(inflig[ée]+s?|fait) (lui-même |elle-même )?(le |les |un |une |des |ses |ces |cette |ce )?(coup|blessure|plaie|entaille|lésion|mutilation)s?|(s'est|se serait|s'être) (lui-même |elle-même )?(poignard|tailladé|scarifi)/i;
const sujetAutolyse = (g) => AUTOLYSE.test(plat0(g.items.map((x) => `${x.titre} ${x.resume || ""}`).join(" ")) + " " + plat0(String(g.texte || "").slice(0, 4000)));
const plat0 = (x) => String(x).replace(/[’‘`]/g, "'").replace(/\s+/g, " ").toLowerCase();

// e) caractères d'un autre alphabet glissés par un modèle (arabe, cyrillique, chinois…) : retirés du texte lu
const LATIN = (s) => String(s).replace(/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}\s]|[\u0370-\u03FF\u0400-\u052F\u0590-\u08FF\u0900-\u0DFF\u3000-\u9FFF\uAC00-\uD7AF\uFE70-\uFEFF]/gu, "").replace(/\s{2,}/g, " ").replace(/\s+([,.;:!?…])/g, (m, c) => (/[;:!?]/.test(c) ? " " + c : c)).trim();

// ---------------------------------------------------------------- 3bis) écrire un dossier
const NOUS = /\b(nous|notre|nos)\b/i;
const HORS_DOSSIER = /\bbienvenue\b|dans les commentaires|en commentaire|\b(aucune|sans|pas d')\s*(ironie|humour)\b|\bpas de (blague|second degré)\b/i;   // consignes recopiées par l'IA : jamais lues à l'antenne     // l'accueil est dans l'ouverture seulement ; questions ouvertes, sans consigne
const ANGLES = [               // des ANGLES D'ANALYSE (opinion assumée) — jamais un prétexte pour inventer un fait « caché »
  "qui gagne, qui perd",
  "ton analyse de ce que ça révèle (présentée comme ton avis)",
  "la conséquence concrète pour le public",
  "le schéma qui se répète (seulement s'il est évident, sans inventer de précédent précis)",
  "la question qui fâche",
  "le détail le plus frappant DES SOURCES",
];
const QUEMANDE = /\b(likez|liker|partagez|abonnez|abonnez-vous|mettez un pouce|lâchez un like)\b|[ée]crivez\s+\S+\s+(dans le chat\s+)?si\b|tapez\s+\S+\s+si\b/i;
// nombres ÉCRITS EN LETTRES (« trois mille », « deux mille seize ») convertis en chiffres avant tout contrôle : sinon un chiffre
// inventé écrit en toutes lettres passerait la vérification. « million(s) / milliard(s) » restent des mots (« 3 millions »).
const NB = { zero: 0, "zéro": 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13,
  quatorze: 14, quinze: 15, seize: 16, vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, cent: 100, cents: 100, mille: 1000 };
const RE_NB = new RegExp(`(?<![\\p{L}])(?:${Object.keys(NB).join("|")})(?:(?:[\\s-]+(?:et[\\s-]+(?=(?:un|une|onze)(?![\\p{L}])))?)(?:${Object.keys(NB).join("|")}))*(?![\\p{L}])`, "giu");
function enChiffres(s) {
  return String(s).replace(RE_NB, (m) => {
    const w = m.toLowerCase().split(/[\s-]+/).filter((x) => x !== "et");
    if (w.length === 1 && NB[w[0]] < 10) return m;          // « un », « deux »… seuls : laissés (articles, « les deux pays »)
    let total = 0, cur = 0, prev = 0;
    for (const x of w) { const v = NB[x];
      if (v === 100) cur = (cur || 1) * 100;
      else if (v === 1000) { total += (cur || 1) * 1000; cur = 0; }
      else if (v === 20 && prev === 4) cur += 76;            // quatre-vingt(s)
      else cur += v;
      prev = v; }
    return String(total + cur);
  });
}
const chiffres = (s) => (String(enChiffres(s)).match(/\d[\d\s.,]*\d|\d/g) || []).map((n) => n.replace(/[\s.,]/g, "")).filter((n) => n.length >= 2);
function chiffresSurs(texte, source) {
  const ok = new Set(chiffres(source));
  const an = String(new Date().getFullYear());
  return chiffres(texte).every((n) => ok.has(n) || n === an || n.length < 2);      // une autre année que l'année en cours doit être dans les sources
}
async function ecrireDossier(g, rang = 0, depart = 0) {
  try { return await ecrireDossier0(g, rang, depart); }
  catch (e) {
    if (String(g.texte || "").length < 3000 || reste() < 8 * 60e3) throw e;
    log(`    nouvel essai avec des sources raccourcies (${String(e.message).slice(0, 80)})`);
    return ecrireDossier0({ ...g, texte: g.texte.slice(0, Math.round(g.texte.length / 2)) }, rang, depart + 1);
  }
}
async function ecrireDossier0(g, rang = 0, depart = 0) {
  const n = g.note, rev = g.revendication, rumeur = n.categorie === "RUMEUR", seule = seuleSource(g);
  const tg = [...new Set(g.items.filter((x) => x.origine === "telegram").map((x) => x.telegram || x.source))];
  const contre = CONTRE_CATS.includes(n.categorie);
  const mots_cible = SUJETS ? Math.round(Math.max(550, Math.min(950, 350 + g.texte.length / 18)))   // une vidéo de 4 à 7 min : historique, mécanisme, projection
    // MOINS DE DOSSIERS, PLUS PROFONDS (audit du 12/12) : les 2 plus forts sont de vrais récits d'enquête (≈ 6 min), les autres ≈ 3-4 min
    // LIVES PLUS LONGS (mesuré le 19/12 : l'audience montait encore à 40 min, YouTube pousse le live tant qu'il dure) :
    // les 3 plus forts = vrais récits d'enquête (≈ 6 min) — dont la 2e VAGUE vers 45 min —, les autres ≈ 4 min
    // (Golfe inchangé : mesuré sur Gulf Think-Tank, les longs directs y perdent 80 % du public à mi-parcours)
    : rang < (GOLFE ? 2 : 3) ? Math.round(Math.max(650, Math.min(1000, 400 + g.texte.length / 25)))
    : GOLFE ? Math.round(Math.max(420, Math.min(750, 280 + g.texte.length / 30)))
    : Math.round(Math.max(520, Math.min(850, 330 + g.texte.length / 28)));
  const j = await ia(`Tu écris pour un live YouTube d'actualité choc (chaîne « ${ED.chaine} »). Réponds en JSON valide.`,
    `Écris le DOSSIER ci-dessous pour le présentateur, qui le lira au prompteur.${n.affaire_ancienne && n.fait_nouveau ? `
AFFAIRE ANCIENNE : la PREMIÈRE PHRASE est le FAIT NOUVEAU du jour (« ${String(n.fait_nouveau).slice(0, 200)} »), daté (« ce samedi »,
« hier ») ; le rappel de l'affaire vient APRÈS, en deux ou trois phrases. Ne présente jamais un fait ancien comme s'il datait d'aujourd'hui.` : ""}
HUMOUR NOIR : jamais aux dépens des victimes (violences sexuelles, enfants, morts, sinistrés, malades) ; il vise les puissants,
les institutions, l'absurde. Si le dossier compte des morts, des blessés, des enfants victimes ou des violences sexuelles : AUCUN
humour, aucune ironie, aucun sarcasme dans tout le dossier — ton grave et factuel. Aucune image sexuelle ou gore : les violences sexuelles se disent avec les mots du droit (« viol », « agression sexuelle »), jamais
la description des actes. Français impeccable : aucun mot inventé ou approximatif.
STYLE « JOURNAL DU NON » (c'est ce qui fait venir le public, sinon il part) : du FEU. Indignation assumée, ironie mordante contre
les puissants, phrases courtes qui claquent, rythme oral, interpellation directe (« vous », « posez-vous la question »). JAMAIS le ton
tiède d'une dépêche ni la version des chaînes d'info répétée telle quelle.
C'EST UN RÉCIT, PAS UNE BRÈVE : le public doit COMPRENDRE comment on en est arrivé là. Déroulé obligatoire, sans titres ni étiquettes :
RÈGLE DE RÉTENTION (mesurée sur les vrais lives : la moitié du public part en quelques minutes quand un dossier s'ouvre par une
explication, et le spectateur qui arrive en plein milieu part en 20 s s'il tombe sur une explication) : LE CHOC D'ABORD, LE
CONTEXTE APRÈS. Ce qui fait partir, c'est la définition sèche, le rappel que tout le monde connaît et le ton de cours — PAS
l'histoire : un récit « comment on en est arrivé là » de 4 à 8 phrases est permis et attendu si CHAQUE phrase révèle un fait
(date, montant, nom, décision) ; une question ou une relance toutes les 4 à 5 phrases.
JAMAIS DE RAPPEL « POUR CEUX QUI ARRIVENT » (« Vous arrivez ? », « Pour ceux qui viennent d'arriver… », « Je le redis… ») : le bandeau
à l'écran dit déjà le sujet en cours ; ces phrases font revue de presse et font perdre du temps. À la place, la VALEUR AJOUTÉE de la
chaîne, ce qui fait que le public reste scotché ET apprend ce qu'aucun autre YouTubeur ne lui dit : PARALLÈLE HISTORIQUE (c'est la signature de la chaîne) : au moins UN précédent, récent ou ancien, que tu connais avec CERTITUDE (date, lieu, acteurs, issue vérifiables ; jamais inventé ni approximatif ; si tu as un doute, n'en mets pas), relié au dossier en une phrase qui dit ce que le précédent APPREND sur la suite. 
Puis le MÉCANISME (pourquoi, comment, qui gagne, qui paie, les intérêts cachés), les CORRÉLATIONS avec d'autres faits, et la PROJECTION
rationnelle (ce qui va probablement arriver, présenté comme ton analyse). TEST : qu'est-ce que le spectateur saura en partant qu'il ne
trouvait pas en 30 secondes sur Google Actualités ? Jamais « nous », jamais « likez / abonnez-vous ».
PHRASES D'ORAL : une idée par phrase ; dans les 2 premières minutes du dossier, 20 mots au plus par phrase.
LANGAGE COURANT (règle de la chaîne, toutes langues) : parle comme quelqu'un qui raconte l'affaire, en colère, à des gens chez lui — les mots de tous les jours, PAS le phrasé d'un présentateur de JT, d'un éditorialiste ni d'un livre. Interdit : « il convient de », « en effet », « par ailleurs », « d'autre part », « de plus », « en outre », « appréhender », « disséquer », « force est de constater », « mérite d'être souligné », les tournures administratives.
1) ACCROCHE (1 à 2 phrases) : le fait le plus fort, tout de suite (qui, quoi, combien) — jamais une définition, jamais un rappel
   historique, jamais « pour comprendre… » en ouverture ;
2) COMMENT ON EN EST ARRIVÉ LÀ : qui sont les acteurs, ce qui s'est passé AVANT, depuis quand, les décisions qui ont rendu ça
   possible — tiré des sources (y compris la partie « CONTEXTE » Wikipédia si elle existe), avec les dates, raconté comme une
   enquête où chaque phrase apprend quelque chose (jamais une définition, jamais un cours) ;
3) LE DÉROULEMENT : les faits dans l'ordre chronologique jusqu'à aujourd'hui, chaque étape reliée à la précédente (« c'est là que… »,
   « trois jours plus tard… », « et c'est précisément ce qui… »), chaque étape portant une révélation ;
4) ${contre ? `LA CONTRE-LECTURE (obligatoire ici) : « voilà la version qu'on vous sert partout… maintenant, à qui profite ? » — ce que disent
les AUTRES LECTURES listées dans les sources (presse étrangère, indépendante, l'autre camp), CITÉES PAR LEUR NOM (« selon Al Jazeera… »),
et/ou ${g.precedents?.length ? `le PRÉCÉDENT HISTORIQUE retenu dans les sources (${g.precedents.map((f) => f.nom).join(" ; ")}) — en expliquant en une phrase le parallèle${g.precedents.some((f) => f.obligatoire) ? ` (OBLIGATOIRE ici : ${g.precedents.filter((f) => f.obligatoire).map((f) => f.nom).join(" ; ")})` : ""} ; AUCUN autre précédent historique` : "un précédent historique que tu connais avec CERTITUDE (daté, vérifiable ; aucun si tu as un doute), en expliquant en une phrase le parallèle"} ; une hypothèse
dérangeante est permise si elle est présentée comme TA question ou comme ce qui circule (« et si… ? », « coïncidence ? », « je ne dis
pas que c'est vrai, je dis que la question se pose »), jamais comme un fait établi ; ` : `L'ANGLE qui dérange — « ${ANGLES[rang % ANGLES.length]} » — vu depuis le public, pas depuis les institutions ; `}
5) MON ANALYSE — POURQUOI, COMMENT, ET APRÈS : le mécanisme (qui a laissé faire, à qui ça profite) et la projection (ce qui peut
   arriver, ce qu'il faut surveiller), présentés comme ton avis ; l'indignation NAÎT des faits racontés juste avant (« et c'est là que ça devient insupportable : … »), elle vise
   les puissants, les institutions, l'hypocrisie, le deux poids deux mesures — ancrée dans un fait précis du récit (un délai, un écart,
   une contradiction) ; jamais une formule plaquée, jamais un slogan de plateau télé ; JAMAIS les victimes, JAMAIS une personne non
   condamnée présentée comme coupable ; dossier avec victimes : la colère vise le système, jamais une personne ;
6) UNE question ouverte qui pique, qui découle du récit.
N'ÉCRIS PAS « ${ED.signature} » dans ce dossier (il est réservé à la fin du live).
Le dossier est lu au milieu du live : pas de « Bienvenue », pas de salut, pas de « dans les commentaires ».
${ED.contexte || `HORS DU CONTEXTE : jamais « nous », « notre », « nos » ; dis « vous », « je ». Ne parle de la France ou des Français QUE si le sujet
les concerne directement (jamais de rapprochement forcé).`}
JAMAIS « likez », « partagez », « abonnez-vous », ni « écrivez X si… / tapez X si… ».
EXACTITUDE (protection juridique) : n'utilise QUE les faits des sources ci-dessous ; aucun chiffre, nom, date, citation ou détail
inventé, aucune « révélation » que les sources ne contiennent pas. Ton analyse est permise, mais présentée comme ton avis (« je pense »,
« à mon sens »), jamais comme un fait. Une citation entre guillemets doit figurer MOT POUR MOT dans les sources.
SUICIDE : s'il est vrai et dans les sources, dis-le, sobrement, comme un fait grave (« s'est donné la mort », « s'est suicidé »), et
la colère vise le système qui a laissé faire ; JAMAIS le moyen, le lieu précis ni le détail de l'acte, JAMAIS d'humour, d'ironie ou de
punchline dessus, JAMAIS présenté comme une issue ou un geste héroïque.
Une personne non condamnée n'est JAMAIS « meurtrier », « coupable », « violeur » : « accusé », « poursuivi », « soupçonné ».
Si les sources désignent la même affaire ou la même personne de plusieurs façons, c'est UNE seule affaire (ne la dédouble pas). Une
accusation reste une accusation (« selon… », « soupçonné », « présumé »).${rev ? ` C'est une REVENDICATION de cybercriminels sur leur site de
fuite, NON CONFIRMÉE : dis-le clairement (« revendique », « affirme », « rien ne confirme pour l'instant »).` : ""}${tg.length ? `
TELEGRAM : une partie des sources sont des chaînes Telegram (${tg.join(" ; ")}). Ce qui vient d'elles est NON VÉRIFIÉ : attribue-le
TOUJOURS (« selon la chaîne Telegram X, d'orientation … », « d'après des images qui circulent sur Telegram, que personne n'a pu
vérifier »), au conditionnel, en disant l'orientation de la chaîne indiquée entre parenthèses ; jamais présenté comme un fait établi.` : ""}${rumeur ? ` C'est une RUMEUR /
théorie qui circule : raconte ce qui circule et pourquoi ça prend, puis ce qu'on sait vraiment d'après les vérifications.` : ""}${seule ? `
SOURCE UNIQUE : aucun grand média ne rapporte ce sujet, seulement ${listeNoms(seule)}. Attribue CHAQUE fait à cette source (« selon
${seule[0]} », « d'après ${seule[0]} »), au conditionnel, et dis clairement qu'aucune autre rédaction ne le confirme à ce stade.` : ""}
VALEUR AJOUTÉE (obligatoire — c'est ce que le public venait chercher quand la chaîne faisait 14 000 à 24 000 vues : « merci, j'ai
appris quelque chose », « je découvre ça ») : le public a déjà vu les titres au JT et chez les autres youtubeurs. Ne résume PAS la
dépêche. Le dossier DOIT contenir, tirés des SOURCES ci-dessous :
  • AU MOINS DEUX éléments qu'ils n'ont pas eus — le détail enterré en bas d'article, le chiffre que personne ne met en avant, ce
    que dit la presse étrangère, une contradiction entre deux sources, une date ou une décision passée inaperçue ;
  • l'HISTORIQUE (comment on en est arrivé là, daté) et les CORRÉLATIONS (qui gagne, qui paie, quel autre fait des sources ou quel
    précédent ça rejoint) — ta matière est dans les blocs « FOND — LA MÊME AFFAIRE DANS LA PRESSE DES 30 DERNIERS JOURS » et
    « CONTEXTE (Wikipédia) » : raconte la chronologie avec ses DATES (épisodes précédents, promesses, alertes ignorées) — c'est prouvé ;
  • ton ANALYSE d'expert (le mécanisme, qui gagne et qui paie, ce que le précédent laisse prévoir) : elle est attendue et gardée tant
    qu'elle raisonne sur les faits des sources sans ajouter de nom, de chiffre ou d'événement ;
  • le MÉCANISME : pourquoi et comment c'est devenu possible (la règle, la faille, l'intérêt, l'argent) ;
  • ${g.precedents?.length ? `le PARALLÈLE HISTORIQUE fourni dans les sources (« PRÉCÉDENTS HISTORIQUES AVÉRÉS ») — OBLIGATOIRE : raconte-le en 2 à 4 phrases
    (la date, ce qui s'est passé, comment ça a fini) puis dis en une phrase ce qu'il APPREND sur ce dossier ; aucun autre précédent` : "aucun précédent historique écrit de mémoire (il serait retiré par le contrôle des faits)"} ;
  • une PROJECTION rationnelle présentée comme ton analyse, d'une forme qui VARIE d'un dossier à l'autre (une échéance datée, ce que le
    précédent laisse prévoir, qui va payer, ce que personne ne fera) — jamais la formule « deux scénarios » ni « le signe à surveiller » ;
  • ton analyse sans tic d'écriture : « à mon sens » / « je pense » UNE fois au plus dans le dossier ; ailleurs, l'avis se dit franchement
    (« Regardez qui paie. », « C'est exactement la mécanique de 2013. ») ; jamais d'étiquettes (« Contexte. », « Mécanisme. », « Projection. ») ;
puis la question que personne ne pose. L'indignation reste entière, mais elle S'APPUIE sur ce que le spectateur vient d'apprendre.
TEST : qu'est-ce que le spectateur saura en partant qu'il ne trouvait pas en 30 s sur Google Actualités ? Si rien : creuse les sources.
LONGUEUR : environ ${mots_cible} mots.
ÉCRAN (affiché derrière le présentateur) : titre en 3 à 7 mots ; 3 faits clés de 4 à 10 mots chacun, dans l'ordre où tu en parles ;
un chiffre clé SEULEMENT s'il est dans les sources ET mesure la gravité (morts, blessés, victimes, montant, peine,
nombre de personnes touchées) — jamais un âge, une date ou un numéro ; sinon null ; gravité 1 à 5.
Réponds : {"titre_ecran": "…", "texte": "…", "faits_cles": ["…","…","…"], "chiffre_cle": {"valeur": "…", "libelle": "…"} ou null,
"gravite": 4, "lieu": "Ville, Pays", "accroche_teaser": "une phrase de 12 mots max pour annoncer ce dossier plus tôt dans le live"}

CATÉGORIE : ${n.categorie} — PAYS : ${n.pays || "?"}
SOURCES (${g.nb_sources}) :
${g.texte}`, { maxTokens: 3500, depart, temperature: 0.45 });
  const nettoyer = (brut) => {
    // traces de mise en forme de certains modèles : « \\n » écrit en toutes lettres, renvois [3], puces « - » → retirés
    let tx = LATIN(sansEtiquettes(sansMiseEnForme(String(brut || "").replace(/\\n/g, " ").replace(/\s*\[\d{1,2}\]/g, "").replace(/(^|\n|[.!?…:])\s*[-•]\s+/g, "$1 ").replace(/\s*\n+\s*/g, " ").trim())));
    // contrôle : phrases avec « nous », quémande de likes, ou chiffre absent des sources → retirées
    const phr = tx.split(/(?<=[.!?…])\s+/);
    const bonnes = phr.filter((p) => !NOUS.test(p) && !QUEMANDE.test(p) && !HORS_DOSSIER.test(p) && chiffresSurs(p, g.texte));
    if (bonnes.length < phr.length) log(`    ${phr.length - bonnes.length} phrase(s) retirée(s) (chiffre absent des sources, « nous », salut ou appel au like)`);
    return citationsSures(bonnes.join(" "), g.texte);
  };
  const victimes = ["FAIT DIVERS", "ACCIDENT", "CATASTROPHE"].includes(n.categorie)
    || /\b(morts?|tu[ée]e?s?|décéd|bless|victime|enfant|bébé|fillette|garçonnet|mineur|viol|agression sexuelle|sinistr|évacu)/i.test(g.texte.slice(0, 3000));
  let texte = nettoyer(j.texte);
  const texteAvantControle = texte;      // pour savoir si le contrôle des faits a retiré la phrase d'accroche
  let v = await verifierFaits(texte, g.texte, depart + 1, victimes);
  // DOSSIER AMPUTÉ par le contrôle (faits sans preuve retirés, opinions qui dominent, phrases orphelines) : il n'est pas lu tel
  // quel. Il est RÉÉCRIT une fois, en sachant quelles phrases ont été refusées, puis revérifié ; la meilleure version est gardée.
  if (ampute(v) && reste() > 10 * 60e3) {
    log(`    dossier amputé par le contrôle (${v.faits} fait(s) prouvé(s), ${v.retirees} phrase(s) refusée(s)) : réécriture`);
    try {
      const j2 = await ia(`Tu écris pour un live YouTube d'actualité choc (chaîne « ${ED.chaine} »). Réponds en JSON valide.`,
        `Réécris ce dossier. Le contrôle des faits a REFUSÉ les phrases ci-dessous : elles affirmaient des choses que les sources ne
prouvent pas, ou renvoyaient à une information absente. Cette fois, CHAQUE phrase factuelle doit reprendre une information écrite
noir sur blanc dans les sources (mêmes lieux, mêmes chiffres, mêmes qualifications) ; tes avis sont permis mais présentés comme tels
(« je pense », « à mon sens ») et sans aucun fait nouveau ; une personne non condamnée est « accusée », « soupçonnée », « mise en examen ».
Le texte doit se comprendre seul : présente les faits avant de les commenter. Au moins 3 faits sourcés si les sources le permettent, plus de faits que d'avis.${seule ? `
SOURCE UNIQUE (${listeNoms(seule)}) : chaque fait est attribué à cette source, au conditionnel.` : ""}
Mêmes règles qu'avant : jamais « nous / notre / nos », jamais « likez / partagez / abonnez-vous », pas de « Bienvenue »,
${victimes ? "AUCUN humour (dossier avec victimes), " : "humour noir jamais aux dépens des victimes, "}un RÉCIT : accroche, contexte (ce qui s'est passé avant),
déroulement chronologique avec au moins deux éléments que le public ignorait, le mécanisme et une projection (ton avis), puis ton analyse indignée qui découle des faits (jamais contre une victime ni contre une personne non
condamnée, jamais « ${ED.signature} »${GOLFE ? ", jamais contre la personne d'un souverain du Golfe ou de sa famille" : ""}), puis une question ouverte au public à la fin.
Environ ${SUJETS ? Math.max(450, Math.min(900, 150 + 60 * Math.max(4, v.faits + 3))) : Math.round(mots_cible * 0.85)} mots (récit complet : faits prouvés + chronologie du FOND + analyse ; pas une brève).
Réponds : {"texte": "…"}

TEXTE PRÉCÉDENT (après contrôle) :
${v.texte}

PHRASES REFUSÉES :
${v.refusees.map((x) => `- ${x}`).join("\n")}

SOURCES :
${g.texte}`, { maxTokens: 3000, depart, temperature: 0.3 });
      const t2 = nettoyer(j2.texte);
      const v2 = t2 ? await verifierFaits(t2, g.texte, depart + 1, victimes) : null;
      if (v2?.ok && !maigre(v2) && (v2.faits > v.faits || maigre(v) || v2.retirees < v.retirees)) { v = v2; log(`    réécriture gardée (${v2.faits} fait(s) prouvé(s), ${v2.retirees} refusée(s))`); }
    } catch (e) { log(`    réécriture impossible (${String(e.message).slice(0, 80)})`); }
  }
  // CONTRÔLE « VALEUR AJOUTÉE » (demandé le 10/12 : le public venait pour « apprendre quelque chose », le temps de visionnage chute
  // quand un dossier ne fait que reprendre les titres). Un modèle léger juge le dossier contre les titres du jour ; s'il n'apprend
  // rien de plus (moins de 2 éléments inédits, ou ni historique ni mécanisme / projection), UNE réécriture ajoute ce qui manque,
  // tiré des sources, puis repasse le contrôle des faits ; elle n'est gardée que si elle reste aussi solide. Jamais bloquant.
  if (v.ok && !maigre(v) && reste() > 8 * 60e3 && process.env.WARROOM_VALEUR !== "0") {
    try {
      const titresJour = g.items.slice(0, 8).map((x) => `• ${x.titre}`).join("\n");
      const jv = await ia("Tu es un rédacteur en chef exigeant. Réponds en JSON valide.",
        `TITRES DU JOUR (ce que le public a déjà vu partout) :
${titresJour}

DOSSIER LU À L'ANTENNE :
${v.texte}

Évalue le DOSSIER : "inedits" = nombre d'informations précises qui ne sont PAS dans les titres (chiffre, date, décision, nom, lien
entre acteurs, détail de fond d'article) ; "historique" = true s'il raconte comment on en est arrivé là (au moins une étape
antérieure, datée) ; "mecanisme" = true s'il explique pourquoi / comment c'est devenu possible ou à qui ça profite ; "projection" = true
s'il dit ce qui peut arriver ensuite ; "manque" = en une phrase, ce qu'il faudrait ajouter, en cherchant dans ces SOURCES :
${g.texte.slice(0, 6000)}
Réponds : {"inedits": 0, "historique": false, "mecanisme": false, "projection": false, "manque": "…"}`,
        { maxTokens: 700, depart: depart + 2, temperature: 0.1, fort: false, tours: 2 });
      const nInedits = Number(jv.inedits) || 0;
      const bon = nInedits >= 2 && jv.historique === true && (jv.mecanisme === true || jv.projection === true);
      if (bon) log(`    valeur ajoutée ✓ (${nInedits} élément(s) inédit(s), historique${jv.mecanisme ? ", mécanisme" : ""}${jv.projection ? ", projection" : ""})`);
      else {
        log(`    valeur ajoutée insuffisante (${nInedits} inédit(s)${jv.historique ? "" : ", pas d'historique"}${jv.mecanisme || jv.projection ? "" : ", ni mécanisme ni projection"}) : réécriture`);
        const j3 = await ia(`Tu écris pour un live YouTube d'actualité choc (chaîne « ${ED.chaine} »). Réponds en JSON valide.`,
          `Réécris ce dossier pour qu'il APPRENNE quelque chose au public, qui a déjà vu les titres ci-dessous. Garde l'ouverture choc,
le ton (indignation, ironie contre les puissants, rythme oral), les faits déjà présents et la question finale, et AJOUTE depuis les
SOURCES uniquement : au moins deux éléments absents des titres (détail enterré, chiffre, date, décision, contradiction, presse étrangère),
comment on en est arrivé là (étapes datées, raconté comme une enquête), le mécanisme (à qui ça profite, quelle faille), et une
projection présentée comme ton avis (une échéance, ce que le précédent laisse prévoir, qui va payer — sans formule toute faite). Ce qui manque d'après la relecture : ${String(jv.manque || "").slice(0, 300)}
Aucun fait, chiffre, nom ou date absent des sources ; tes avis présentés comme tels ; une personne non condamnée est « accusée », « soupçonnée ».
Jamais « nous / notre / nos », jamais « likez / partagez / abonnez-vous », pas de « Bienvenue », jamais « ${ED.signature} »${victimes ? ", AUCUN humour (dossier avec victimes)" : ""}.
Environ ${Math.max(260, Math.min(SUJETS ? 1000 : 520, v.texte.split(/\s+/).length + 120))} mots.
Réponds : {"texte": "…"}

TITRES DU JOUR :
${titresJour}

DOSSIER ACTUEL :
${v.texte}

SOURCES :
${g.texte}`, { maxTokens: 3500, depart, temperature: 0.4 });
        const t3 = nettoyer(j3.texte);
        const v3 = t3 ? await verifierFaits(t3, g.texte, depart + 1, victimes) : null;
        if (v3?.ok && !maigre(v3) && v3.faits >= v.faits && v3.retirees <= Math.max(1, v.retirees)) { v = v3; log(`    réécriture « valeur ajoutée » gardée (${v3.faits} fait(s) prouvé(s))`); }
        else log(`    réécriture « valeur ajoutée » écartée (moins solide au contrôle des faits) : version précédente gardée`);
      }
    } catch (e) { log(`    contrôle « valeur ajoutée » impossible (${String(e.message).slice(0, 80)}) : dossier gardé tel quel`); }
  }
  texte = sansRedites(v.texte);
  if ((contre || g.precedents?.length) && v.ok) texte = await controlerPrecedents(texte, g, depart, victimes);
  if (maigre(v)) throw new Error(`trop peu de faits prouvés (${v.faits} fait(s), ${v.avis} avis) : dossier retiré`);
  // source unique : la précision est dite à l'antenne, mot pour mot, quoi qu'ait écrit l'IA
  if (seule && v.ok) texte = `Précision importante : cette information n'est rapportée que par ${listeNoms(seule)}, aucune autre rédaction ne la confirme à ce stade. ${texte}`;
  const cle = j.chiffre_cle && j.chiffre_cle.valeur && chiffresSurs(j.chiffre_cle.valeur, g.texte) ? { valeur: String(j.chiffre_cle.valeur).slice(0, 18), libelle: String(j.chiffre_cle.libelle || "").slice(0, 60) } : null;
  // l'ÉCRAN aussi ne dit que ce que dit le texte vérifié : un fait clé ou un titre dont les mots ne sont pas dans le texte vérifié
  // (ou les sources, pour le titre) est écarté ; le titre retombe alors sur le titre réel de l'article
  const motsDe = (s) => plat(s).split(" ").filter((w) => w.length >= 4);
  const couvert = (s, ref) => { const r = new Set(motsDe(ref)); const m = motsDe(s); return m.length > 0 && m.filter((w) => r.has(w)).length >= Math.ceil(m.length * 0.8); };
  const faits = (Array.isArray(j.faits_cles) ? j.faits_cles : []).map((x) => LATIN(String(x)).slice(0, 80)).filter((x) => x && chiffresSurs(x, g.texte) && couvert(x, texte)).slice(0, 3);
  const ref = `${texte} ${g.items.map((x) => x.titre).join(" ")}`;
  // un titre d'écran n'accuse JAMAIS (présomption d'innocence) : « taupe », « coupable », « meurtrier »… → titre réel de l'article
  const ACCUSE = /\b(taupe|tra[îi]tre|coupable|meurtri[eè]re?|assassin|violeur|p[ée]dophile|escroc|menteur|menteuse|corrompue?|voleur|voleuse|criminel(le)?|mafieux|complice)s?\b/i;
  const titreOk = j.titre_ecran && !ACCUSE.test(j.titre_ecran) && (() => { const m = motsDe(j.titre_ecran), r = new Set(motsDe(ref)); return m.length > 0 && m.filter((w) => r.has(w)).length >= Math.ceil(m.length * 0.5); })();
  // un passage de radio/émission (« Média : « phrase » ») ne fait pas un bon titre : on prend d'abord un vrai titre d'article
  const titrables = g.items.filter((x) => x.origine !== "radio").length ? g.items.filter((x) => x.origine !== "radio") : g.items;
  const fr = titrables[0]?.origine === "radio" ? undefined : titrables.find((x) => x.langue === "fr" || /[éèàùçêâîô]|\b(le|la|les|des|du|une|est|dans|pour)\b/i.test(x.titre));
  const titreArticle = () => {           // titre réel de l'article, rendu lisible : sans « DIRECT. », sans nom du média, coupé sur un mot
    let s = (fr || titrables[0]).titre.replace(/\s+[-–—|]\s+[^-–—|]{2,40}$/, "").replace(/^\s*(DIRECT|VIDÉO|VIDEO|INFO [^.:]{1,25}|EXCLUSIF|PHOTOS?|ENQUÊTE|TÉMOIGNAGE)\s*[.:]\s*/i, "");
    const [av, ap] = s.split(/\s+:\s+/);
    if (ap && av.split(/\s+/).length >= 3) s = av; else if (ap && ap.split(/\s+/).length >= 3) s = ap;
    // jamais coupé au milieu par « … » (vu le 05/12 : « Un homme de 55 ans condamné à 19… ») : coupé à une articulation ou sur un mot plein
    return titreCourt(s.replace(/^["«»“”\s]+|["«»“”\s]+$/g, ""), 9);
  };
  // ACCROCHE PERDUE : le contrôle des faits a retiré la phrase d'ouverture → le dossier commencerait au milieu de l'histoire
  // (vu le 05/12 : « L'agresseur a été interpellé… »). Le fait choc est remis en tête, tiré du titre RÉEL de l'article (les sources).
  {
    const corps = texte.replace(/^Précision importante :[^.]*\.\s*/, "");
    const art = fr || (titrables[0]?.langue === "fr" ? titrables[0] : null);
    if (art && accrochePerdue(texteAvantControle, corps)) {
      const acc = accrocheDepuisTitre(art.titre, nomLisible(art.source));
      if (acc && !corps.toLowerCase().includes(acc.toLowerCase().slice(0, 40))) {
        texte = `${acc} ${texte}`;        // le fait d'abord, la précision « source unique » juste après
        log(`    accroche retirée par le contrôle : fait choc remis en tête depuis le titre de l'article`);
      }
    }
  }
  texte = recoller(texte, g.items.map((x) => x.titre));
  // phrases recollées sans point (« …pédopornographiques L'accusé a… » / « …Il a… ») : point remis avant un début de phrase évident
  texte = texte.replace(/([a-zà-ÿ0-9»”)%])\s+(?=(?:Il|Elle|Ils|Elles|Mais|Pourtant|Cette|Ces|Selon|L['’]accusé|L['’]enquête|Le parquet)\s+[a-zà-ÿ])/g, "$1. ");
  texte = finitionOrale(relancesEspacees(phrasesCourtes(texte)));
  if (texte.split(/\s+/).length < 110) throw new Error("dossier trop court après contrôle (moins de 110 mots : une brève, pas un récit)");
  return {
    aVerifier: !v.ok, _src: g.texte, _victimes: victimes, _seule: seule,
    categorie: n.categorie, choc: Number(n.choc) || 0, gravite: Math.max(1, Math.min(5, Number(j.gravite) || Math.round((Number(n.choc) || 5) / 2))),
    titre: (() => { const x = LATIN(String((titreOk && j.titre_ecran) || (fr ? titreArticle() : (!ACCUSE.test(j.titre_ecran || "") && j.titre_ecran)) || titreArticle())); return titreValide(x) && x.length <= 70 ? x : titreCourt(x, 9); })(), lieu: String(j.lieu || [n.ville, n.pays].filter(Boolean).join(", ")).slice(0, 60),
    pays: n.pays || "", faits, chiffre: cle, texte, teaser: String(j.accroche_teaser || "").slice(0, 120), revendication: !!rev, rumeur, unique: seule ? seule.length : 0,
    sources: [...new Map([...g.items.filter((x) => x.source).map((x) => [x.source, { nom: x.source, url: x.url || "" }]), ...(g.autres || []).filter((x) => texte.includes(x.nom)).map((x) => [x.nom, x])]).values()].slice(0, 8),
  };
}

// Contrôle des précédents après écriture :
//  a) un précédent du catalogue cité alors qu'il n'a PAS été retenu pour ce dossier → ses phrases sont retirées (aucune IA) ;
//  b) un précédent retenu est jugé par une AUTRE IA que l'autrice : parallèle valable ou non ; non → ses phrases sont retirées ;
//  c) un précédent OBLIGATOIRE oublié → 1 à 2 phrases ajoutées (revérifiées) juste avant « Le NON du jour ».
async function controlerPrecedents(texte, g, depart, victimes) {
  const retenus = g.precedents || [], horsSujet = new Set();
  const sans = (tx, f) => phrases(tx).filter((p) => !cite(p, f)).join(" ");
  for (const f of catalogue()) if (!retenus.some((r) => r.nom === f.nom) && cite(texte, f)) { texte = sans(texte, f); log(`    précédent hors sujet retiré : ${f.nom}`); }
  for (const f of retenus.filter((r) => cite(texte, r))) {
    try {
      const j = await ia("Tu es rédacteur en chef et historien. Réponds en JSON valide.",
        `Dans ce dossier d'actualité, l'auteur compare la situation au précédent « ${f.nom} » (${f.type}).
Le parallèle ÉCLAIRE-t-il ce dossier (${f.type}) : même logique, même type de décision, de défaillance, de mensonge ou de rapport de
force — même si les détails diffèrent ? C'est la valeur ajoutée de la chaîne : on le GARDE dès qu'il apprend quelque chose au public sur
ce dossier. false SEULEMENT s'il n'a qu'un point commun de thème ou de pays, ou s'il assimile une personne actuelle (suspect, élu,
victime) à un coupable historique. Réponds {"pertinent": true|false, "raison": "…"}.

DOSSIER :
${texte}`, { maxTokens: 400, depart: depart + 1, temperature: 0.1, tours: 1 });
      if (j.pertinent === false) { horsSujet.add(f.nom); texte = sans(texte, f); log(`    précédent jugé hors sujet, retiré : ${f.nom} (${String(j.raison || "").slice(0, 80)})`); }
    } catch {}
  }
  for (const f of retenus.filter((r) => r.obligatoire && !horsSujet.has(r.nom) && !cite(texte, r))) {
    try {
      const j = await ia(`Tu écris pour un live YouTube d'actualité (« ${ED.chaine} »), ton indigné et direct. Réponds en JSON valide.`,
        `Écris 1 à 2 phrases (35 mots max) qui rappellent ce précédent et posent le parallèle avec le dossier, sous forme de question
ou de rappel (« Souvenez-vous… »), sans aucun fait nouveau sur le dossier, jamais « nous ».
PRÉCÉDENT : ${f.fait}
DOSSIER : ${texte.slice(0, 1500)}
Réponds : {"phrases": "…"}`, { maxTokens: 300, depart, temperature: 0.4, tours: 1 });
      const ajout = LATIN(String(j.phrases || "").trim());
      const st = ajout && cite(ajout, f) ? await verifierPhrases(phrases(ajout), g.texte, depart + 1, victimes) : null;
      const ok = st ? st.sorties.filter(Boolean).join(" ") : "";
      if (ok && cite(ok, f) && !NOUS.test(ok)) {
        const ps = phrases(texte), k = ps.findIndex((p) => SIGN.test(p));
        ps.splice(k >= 0 ? k : Math.max(0, ps.length - 1), 0, ok);
        texte = ps.join(" "); log(`    précédent obligatoire ajouté : ${f.nom}`);
      }
    } catch {}
  }
  return texte;
}

// ---------------------------------------------------------------- 3ter) relecture d'ensemble (comme un rédacteur en chef)
// Lit TOUS les dossiers ensemble : phrase incohérente ou mot qui n'existe pas, humour aux dépens d'une victime, image sexuelle ou
// gore, affirmation non sourcée, contradiction entre deux dossiers. Seules les phrases citées EXACTEMENT sont remplacées (ou
// retirées) ; une correction illisible ou qui ajoute un chiffre absent des sources est ignorée. Jamais bloquant.
// 🔥 PASSE « FEU » (23/12/2026 : « chronique télé sans âme, ça parle comme un livre, ni choc ni indignation ni colère ») :
// après tous les contrôles, chaque dossier est REDIT à l'oral, comme la chaîne le parle — phrases courtes, choc, colère, questions
// qui claquent — SANS toucher aux faits. Garde-fou mécanique (pas d'IA) : la version « feu » n'est gardée que si elle n'apporte
// AUCUN chiffre, AUCUN nom propre, AUCUNE citation absents de la version vérifiée, garde les attributions (« selon… ») et ne perd
// pas plus de 20 % du texte. Sinon la version vérifiée est lue telle quelle. Jamais bloquant.
const LIVRESQUE = /\b(il convient de|il paraît|en effet|par ailleurs|d'autre part|de plus,|en outre|appréhender|disséquer|s'enracine|mérite d'être examiné|sur le plan de l'analyse|en termes de|à l'aune|force est de constater|au demeurant|empreinte d'une vive)\b/gi;
function nomsPropres(t) {
  const out = new Set();
  for (const p of String(t).split(/(?<=[.!?…:«»"])\s+/)) {
    const m = p.match(/\b\p{Lu}[\p{L}'’-]{2,}/gu) || [];
    m.slice(1).forEach((w) => out.add(w.toLowerCase()));                        // le 1er mot d'une phrase n'est pas un nom propre
  }
  return out;
}
// mots à majuscule de l'oral qui ne sont pas des faits (aucun nom de personne, de lieu précis ni d'organisation)
const MAJ_COURANTES = new Set(["état", "etat", "france", "français", "française", "françaises", "europe", "république", "noël", "non", "vous", "justice", "gouvernement", "président", "assemblée", "parlement", "internet"]);
const guillemets = (t) => (String(t).match(/«[^»]{12,}»/g) || []).map((x) => x.replace(/\s+/g, " ").trim());
// 🧠 ANALYSE STRATÉGIQUE (23/12/2026 : « je veux du feu, valeur ajoutée, analyse stratégique, géopolitique, corrélations — je ne suis
// pas un présentateur BFM ») : le contrôle des faits, phrase par phrase, retirait toute analyse (elle n'est jamais dans les articles).
// Ici, APRÈS ce contrôle, l'IA payante écrit pour chaque dossier le bloc d'analyse que fait un analyste à la main : à qui ça profite,
// qui paie, la lecture géopolitique / de pouvoir, les CORRÉLATIONS avec les autres dossiers du jour, le précédent, la projection qui
// inquiète. Garde-fous MÉCANIQUES (sans IA), phrase par phrase : aucun chiffre hors des sources du jour (années passées permises),
// aucun nom de personne absent des sources du jour, aucune accusation (« coupable », « corrompu »…) ; seuls pays, capitales et
// institutions s'ajoutent. Une phrase qui échoue est retirée, le reste est gardé. Inséré avant la question finale. Jamais bloquant.
const INSTITUTIONS = new Set(("france allemagne italie espagne belgique suisse royaume-uni angleterre europe union européenne ue bruxelles "
  + "paris berlin londres rome madrid washington moscou pékin kiev kyiv tel-aviv jérusalem téhéran riyad doha abou dhabi dubaï koweït mascate "
  + "manama ankara le caire beyrouth damas bagdad alger rabat tunis états-unis amérique chine russie ukraine israël iran arabie saoudite qatar "
  + "émirats oman bahreïn turquie égypte liban syrie irak yémen inde pakistan japon otan onu fmi bce banque mondiale g7 g20 brics "
  + "élysée matignon bercy sénat assemblée nationale conseil constitutionnel conseil d'état cour des comptes gouvernement président ministre "
  + "occident occidentaux kremlin maison blanche pentagone golfe moyen-orient afrique asie méditerranée cac nasdaq wall street "
  + "macron trump poutine zelensky netanyahou erdogan biden").split(/\s+/));   // chefs d'État dont on analyse les DÉCISIONS (jamais une accusation : voir ACCUSATION)
// faux équilibre de plateau télé, renvois au « sommaire » : refusés (essai du 23/12 : « D'un côté… De l'autre côté… », « dossier numéro trois »)
const TIEDE = /\b(d'un côté|de l'autre côté|d'un autre côté|les observateurs|des observateurs|de nombreux analystes|pour de nombreux analystes|certains commentateurs|des commentateurs|sur le plan juridique et stratégique|cette (controverse|divergence) (met en lumière|montre|illustre)|suscite des réactions (vives et )?divergentes|dossier (numéro|n°)\s*\S+|du sommaire|de ce sommaire)\b/i;
const ACCUSATION = /\b(coupables?|corrompus?|criminels?|escrocs?|menteurs?|voleurs?|assassins?|mafieux|pourris?|traîtres?)\b/i;
async function analyseStrategique(dossiers) {
  if (String(process.env.WARROOM_ANALYSE || "oui").toLowerCase() === "non" || dossiers.length === 0) return;
  const jour = dossiers.map((d) => `${d.titre} ${d.texte} ${d._src || ""}`).join(" ");
  const srcN = new Set(chiffres(jour)), srcMots = new Set(plat(jour).split(" "));
  const an = new Date().getFullYear();
  const sommaire = dossiers.map((d, i) => `[${i + 1}] ${d.titre} — ${phrases(d.texte).slice(0, 3).join(" ").slice(0, 400)}`).join("\n");
  const phraseOk = (p) => {
    if (NOUS.test(p) || QUEMANDE.test(p) || ACCUSATION.test(p) || TIEDE.test(p)) return false;
    if (!chiffres(p).every((n) => srcN.has(n) || (/^(1[5-9]|20)\d\d$/.test(n) && Number(n) < an))) return false;   // années passées : précédents
    // PRÉCÉDENT HISTORIQUE daté (au moins 2 ans) : ses noms propres sont permis (« En 1995, le plan Juppé… ») — c'est l'histoire, pas une accusation
    if ((chiffres(p).some((n) => /^(1[5-9]|20)\d\d$/.test(n) && Number(n) <= an - 2))) return true;
    const noms = (String(p).replace(/^\s*\S+/, "").match(/\b\p{Lu}[\p{L}’'-]{2,}(?:[\s-]\p{Lu}[\p{L}’'-]{2,})*/gu) || []);
    return noms.every((m) => { const k = plat(m); return INSTITUTIONS.has(k) || k.split(" ").every((x) => MAJ_COURANTS.has(x) || srcMots.has(x) || INSTITUTIONS.has(x)); });
  };
  let n = 0;
  for (const [i, d] of dossiers.entries()) {
    if (reste() < 9 * 60e3) { log("  🧠 analyse stratégique : temps écoulé, dossiers suivants laissés tels quels"); break; }
    try {
      const j = await ia(`Tu es analyste stratégique et géopolitique pour « ${ED.chaine} », live YouTube d'actualité CHOC. Réponds en JSON valide.`,
        `Voici le dossier n° ${i + 1} du live de ce soir (faits déjà vérifiés) et le sommaire des AUTRES dossiers.
Écris le BLOC D'ANALYSE que le présentateur dira juste avant sa question finale — c'est LA valeur ajoutée de la chaîne, ce que le public
ne trouve ni au JT ni chez BFM. 160 à 260 mots, À L'ORAL, langage courant (comme quelqu'un qui explique, en colère, à des gens chez lui),
phrases courtes, « vous », du feu : indignation, ton clivant, inquiétude réelle sur ce qui vient.
Contenu (tout ce qui s'applique) :
- À QUI ÇA PROFITE, QUI PAIE : intérêts, argent, pouvoir, ce qu'on ne vous dit pas ;
- LA LECTURE STRATÉGIQUE ou GÉOPOLITIQUE : rapports de force, calculs politiques, effets en chaîne, ce que ça dit de l'État / du système ;
- LES CORRÉLATIONS : relie ce dossier à un ou deux AUTRES dossiers du sommaire quand le lien est réel (même mécanique, mêmes perdants,
  même silence, même argent) — c'est ce qui fait « je relie les points » ;
- UN PRÉCÉDENT HISTORIQUE réel et connu (date, ce qui s'est passé, comment ça a fini) seulement si tu en es CERTAIN ;
- LA PROJECTION qui inquiète : ce qui risque d'arriver, l'échéance, ce que personne ne fera — présentée comme TON analyse (« je pense »,
  « regardez bien », « vous allez voir »), jamais comme un fait.
INTERDIT : le faux équilibre de plateau télé (« d'un côté… de l'autre », « les observateurs », « de nombreux analystes », « les
critiques et les institutions ») — tu PRENDS POSITION, comme la chaîne ; parler d'un « dossier numéro X » ou du « sommaire » (nomme
l'autre affaire par ce qu'elle est : « comme ce condamné libéré parce que la justice a répondu trop tard ») ;
tout chiffre, nom de personne, date récente ou événement qui n'est PAS dans le dossier ou le sommaire ; accuser une personne
(« coupable », « corrompu », « menteur »…) — vise les décisions, les institutions, le système ; « nous / notre / nos » ; le style livresque
ou de présentateur télé ; répéter les faits du dossier ; une question finale (elle existe déjà).${GOLFE ? `
CHAÎNE DU GOLFE : jamais d'attaque contre la personne d'un souverain du Golfe ni de sa famille ; l'islam et les symboles religieux sont
protégés ; critiquer les décisions des gouvernements est permis.` : ""}
Réponds : {"analyse": "…"}

SOMMAIRE DES DOSSIERS DU LIVE :
${sommaire}

DOSSIER N° ${i + 1} — ${d.titre} :
${d.texte}`, { maxTokens: 1800, temperature: 0.75, depart: i % 3 });
      const brut = phrases(String(j?.analyse || "").replace(/\s*\n+\s*/g, " ").trim());
      const gardees = brut.filter(phraseOk);
      if (gardees.join(" ").split(/\s+/).length < 60) { log(`    🧠 ${d.titre} : analyse trop amputée par les garde-fous (${gardees.length}/${brut.length} phrases) → non ajoutée`); continue; }
      const ps = phrases(d.texte), iq = ps.length && /\?\s*$/.test(ps[ps.length - 1]) ? ps.length - 1 : ps.length;
      d.texte = [...ps.slice(0, iq), ...gardees, ...ps.slice(iq)].join(" ");
      n++;
      log(`    🧠 ${d.titre} : analyse stratégique ajoutée (${gardees.join(" ").split(/\s+/).length} mots${gardees.length < brut.length ? `, ${brut.length - gardees.length} phrase(s) retirée(s) par les garde-fous` : ""})`);
    } catch (e) { log(`    🧠 ${d.titre} : analyse impossible (${String(e.message).slice(0, 80)}) → dossier laissé tel quel`); }
  }
  log(`  🧠 analyse stratégique : ${n}/${dossiers.length} dossier(s) enrichi(s) (à qui ça profite, géopolitique, corrélations, projection)`);
}
// phrases de remplissage de présentateur, qui n'apprennent rien (« Pour comprendre…, il faut d'abord… », « Mon indignation est totale »)
const REMPLISSAGE = /^(?:pour (?:comprendre|mesurer|appréhender|saisir)[^.!?]{0,90}, il (?:faut|convient)[^.!?]*[.!?]|mon indignation est totale[^.!?]*[.!?]|vous avez bien entendu\.?)$/i;
function sansRemplissage(t) {
  const ps = phrases(t), out = ps.filter((p, i) => !(REMPLISSAGE.test(p.trim()) && !(i > 0 && /[0-9]/.test(ps[i - 1]) && /^vous avez/i.test(p))));
  return out.length >= ps.length * 0.8 ? out.join(" ") : t;
}
async function enFeu(dossiers) {
  if (String(process.env.WARROOM_FEU || "oui").toLowerCase() === "non") return;
  let n = 0;
  for (const d of dossiers) {
    if (reste() < 8 * 60e3) break;
    const avant = d.texte;
    let retour = "";
    for (let essai = 0; essai < 2; essai++) try {
      const j = await ia(`Tu es le présentateur de « ${ED.chaine} », un live YouTube d'actualité CHOC. Réponds en JSON valide.`,
        `Redis ce dossier À L'ORAL, comme tu le dis face caméra à ton public — PAS comme un article, PAS comme une chronique télé.
LANGAGE COURANT (règle de la chaîne, toutes langues) : parle comme quelqu'un qui raconte l'affaire, en colère, à des gens chez lui — les mots de tous les jours, PAS le phrasé d'un présentateur de JT, d'un éditorialiste ni d'un livre. Interdit : « il convient de », « en effet », « par ailleurs », « d'autre part », « de plus », « en outre », « appréhender », « disséquer », « force est de constater », « mérite d'être souligné », les tournures administratives.
LE STYLE DE LA CHAÎNE : du feu. Phrases COURTES (8 à 18 mots), une idée par phrase. Le choc d'abord, l'explication ensuite. Colère
et indignation qui montent au fil du récit (« Et là, ça devient insupportable. », « Vous avez bien entendu. », « Regardez qui paie. »,
« Personne ne vous le dira au JT. » — exemples de REGISTRE : n'en recopie aucun mot pour mot, invente tes formules, jamais deux fois la même dans le live). Des contrastes qui claquent, des questions qui dérangent, un ton inquiet quand le danger est
réel. Tu parles au public : « vous ». Le NON de la chaîne : refuser, dénoncer, ne rien laisser passer.
INTERDIT : le style livresque (« il convient de », « en effet », « par ailleurs », « d'autre part », « de plus », « en outre »,
« appréhender », « disséquer », « mérite d'être examiné », « en termes de », « sur le plan de l'analyse »), les tournures
administratives, « à mon sens » plus d'une fois, « mon indignation est totale » (montre-la, ne l'annonce pas), « nous / notre / nos »,
« likez / abonnez-vous », « Bienvenue ».
FAITS VERROUILLÉS (protection juridique, NON NÉGOCIABLE) : garde TOUS les faits du texte et n'en ajoute AUCUN — aucun chiffre, nom,
date, lieu, citation ou détail qui n'est pas déjà dans le texte ci-dessous ; les citations « … » restent mot pour mot ; les
attributions (« selon X », « d'après X ») et le conditionnel restent ; une personne non condamnée reste « soupçonnée », « mise en
examen », « accusée » ; une info d'une seule source reste annoncée comme non confirmée. Garde la question finale au public.
Longueur : la même (±10 %) — ne raccourcis pas.${retour}
Réponds : {"texte": "…"}

TEXTE VÉRIFIÉ :
${avant}`, { maxTokens: 3000, temperature: 0.7, depart: n % 3 });
      const t = String(j?.texte || "").replace(/\s*\n+\s*/g, " ").trim();
      const motsA = avant.split(/\s+/).length, motsT = t.split(/\s+/).length;
      const nA = new Set(chiffres(avant)), pA = nomsPropres(avant), avantMin = avant.toLowerCase();
      const raisons = [];
      if (motsT < motsA * 0.7) raisons.push(`trop court (${motsT}/${motsA} mots)`);
      const cN = chiffres(t).filter((x) => !nA.has(x)); if (cN.length) raisons.push(`chiffre(s) ajouté(s) : ${cN.join(", ")}`);
      const pN = [...nomsPropres(t)].filter((w) => !pA.has(w) && !avantMin.includes(w) && !MAJ_COURANTES.has(w)); if (pN.length) raisons.push(`nom(s) ajouté(s) : ${pN.slice(0, 4).join(", ")}`);
      const qN = guillemets(t).filter((q) => !avant.replace(/\s+/g, " ").includes(q)); if (qN.length) raisons.push("citation modifiée");
      const attrib = (x) => (x.match(/\b(selon|d'après|aurait|auraient|soupçonn|mis en examen|mise en examen|présumé|non confirm)/gi) || []).length;
      if (attrib(t) < Math.min(attrib(avant) * 0.6, attrib(avant) - 1)) raisons.push("attributions / conditionnels perdus");
      if (NOUS.test(t) || QUEMANDE.test(t)) raisons.push("« nous » ou appel au like");
      if (raisons.length) {
        log(`    🔥 ${d.titre} : version orale refusée (${raisons.join(" ; ")})${essai ? " → version vérifiée gardée" : " → 2e essai"}`);
        retour = `\nTA VERSION PRÉCÉDENTE A ÉTÉ REFUSÉE : ${raisons.join(" ; ")}. Corrige exactement ça (garde les citations « … » MOT POUR MOT, garde chaque « selon… » et chaque conditionnel, garde la longueur).`;
        continue;
      }
      d.texte = t; n++;
      log(`    🔥 ${d.titre} : redit à l'oral${essai ? " (2e essai)" : ""} (${motsA} → ${motsT} mots, tournures livresques : ${(avant.match(LIVRESQUE) || []).length} → ${(t.match(LIVRESQUE) || []).length})`);
      break;
    } catch (e) { log(`    🔥 ${d.titre} : passe orale impossible (${String(e.message).slice(0, 80)}) → version vérifiée gardée`); break; }
  }
  log(`  🔥 passe orale « feu » : ${n}/${dossiers.length} dossier(s) redit(s) dans le style de la chaîne`);
}

// CITATION D'OUVERTURE GARANTIE (règle de la chaîne : « commencer toujours par une citation choc ») — essai du 23/12 : ouverture
// sans citation, celle des sources ayant été retirée. Si l'ouverture ne commence pas par « … », une citation célèbre VÉRIFIÉE est
// prise dans la banque assets/citations.json (jamais inventée, jamais de mémoire), choisie par l'IA d'après le dossier 1.
async function citationOuverture(ouv, d1) {
  if (/^\s*«/.test(ouv || "") || !d1) return ouv;
  let banque = [];
  try { banque = JSON.parse(readFileSync("assets/citations.json", "utf8")); } catch { return ouv; }
  if (!banque.length) return ouv;
  let k = [...String(d1.titre)].reduce((a, c) => a + c.charCodeAt(0), 0) % banque.length;
  try {
    const j = await ia("Tu choisis une citation d'ouverture pour un live d'actualité choc. Réponds en JSON valide.",
      `Dossier d'ouverture : « ${d1.titre} » — ${phrases(d1.texte).slice(0, 3).join(" ").slice(0, 500)}
Quelle citation de cette liste colle le mieux à la COLÈRE de ce dossier (thème entre crochets) ? Réponds {"n": numéro}.
${banque.map((c, i) => `${i + 1}. [${c.theme}] « ${c.fr[0]} » — ${c.fr[1]}`).join("\n")}`, { maxTokens: 50, temperature: 0.2, tours: 1 });
    if (Number(j?.n) >= 1 && Number(j.n) <= banque.length) k = Number(j.n) - 1;
  } catch {}
  const [texte, auteur] = banque[k].fr;
  log(`  citation d'ouverture (banque vérifiée) : « ${texte} » — ${auteur}`);
  return `« ${texte} » ${auteur}. ${ouv}`.trim();
}

// formules de la chaîne recopiées en boucle par l'IA (essai du 23/12 : « ça devient insupportable » ×6, « Regardez bien » ×11) :
// chacune au plus 1 fois dans le live (2 pour « regardez bien ») ; une phrase courte qui n'est QUE la formule est retirée ensuite ;
// le faux équilibre de plateau (« d'un côté… d'un autre côté », « des commentateurs ») est retiré partout (sauf citation).
const TICS = [[/ça devient insupportable/i, 1], [/personne ne vous le dira/i, 1], [/vous avez bien entendu/i, 1], [/regardez qui paie/i, 1],
  [/vous vous rendez compte/i, 1], [/regardez bien/i, 2], [/et là,/i, 2]];
function sansTics(dossiers) {
  const vus = new Map(); let n = 0, t = 0;
  for (const d of dossiers) {
    const ps = phrases(d.texte), out = [];
    for (const p of ps) {
      if (TIEDE.test(p) && !/«/.test(p)) { t++; continue; }
      const tic = TICS.find(([re]) => re.test(p));
      if (tic) {
        const c = (vus.get(tic[0].source) || 0) + 1; vus.set(tic[0].source, c);
        if (c > tic[1] && p.split(/\s+/).length <= 12) { n++; continue; }
      }
      out.push(p);
    }
    if (out.length >= ps.length * 0.75) d.texte = out.join(" ");
  }
  if (n || t) log(`  finition : ${n} formule(s) répétée(s) et ${t} phrase(s) de faux équilibre retirées`);
}

async function relire(dossiers, { doublons = true } = {}) {
  if (reste() < 6 * 60e3) return;
  const corps = dossiers.map((d, i) => `### ${i + 1}. ${d.titre}\n${d.texte}`).join("\n\n");
  let j;
  try {
    j = await ia("Tu es rédacteur en chef et juriste d'une émission d'actualité française. Réponds en JSON valide.",
      `Relis ce script de live. Signale UNIQUEMENT les phrases à corriger :
- incohérente, mal construite, ou contenant un mot qui n'existe pas en français ;
- humour ou image aux dépens d'une victime (violences sexuelles, enfants, morts, sinistrés), image sexuelle ou gore ;
${GOLFE ? `- toute attaque, ironie, moquerie ou insinuation visant LA PERSONNE d'un souverain du Golfe (roi, émir, sultan, prince héritier) ou
  de sa famille, l'islam ou un symbole religieux : "remplacement" = la même information dite de façon factuelle, ou "" (critiquer
  les décisions d'un gouvernement, d'une armée ou d'une institution du Golfe, avec attribution, est PERMIS : ne le retire pas) ;
` : ""}- insinuation qu'une personne, la police ou une institution serait l'auteur d'un acte alors que les sources ne le disent pas
  (ex. « la violence vient de l'intérieur du dispositif de sécurité » quand l'auteur du tir n'est pas identifié), ou « coupables »
  pour des personnes non condamnées : "remplacement" = la même question posée sans rien affirmer (« qui a tiré ? l'enquête le dira-t-elle ? »), ou "" ;
- reproche à une institution, à la police ou à la justice NON étayé par un fait du dossier, ou contredit par lui (ex. « inertie » alors que des suspects sont interpellés) : "remplacement" = la même charge reformulée sur le fait établi, ou "" ;
- affirmation présentée comme certaine sans source (au lieu de « selon… », « soupçonné », « présumé ») ;
- contradiction avec un autre dossier du script ;
- le MÊME fait raconté dans deux dossiers différents (ex. la même menace, la même frappe) : garde-le dans le dossier dont c'est le
  sujet, et supprime-le ("remplacement": "") dans l'autre.
Pour chacune : "dossier" (numéro), "phrase" (copiée EXACTEMENT, mot pour mot), "remplacement" (phrase corrigée dans le même style,
sans ajouter aucun fait ni chiffre ; "" pour la supprimer).
Signale aussi les DOSSIERS qui racontent la même histoire (même attaque, même affaire, même loi, même mouvement social ou
même journée de mobilisation, même voyage ou sommet d'un dirigeant) : "doublons" = paires de numéros.
Réponds : {"corrections": [{"dossier": 3, "phrase": "…", "remplacement": "…"}], "doublons": [[1, 10]]} ([] si rien).

${corps}`, { maxTokens: 5000 });
  } catch (e) { log(`  relecture d'ensemble impossible (${e.message}) : script gardé tel quel`); return; }
  let n = 0;
  for (const c of j.corrections || []) {
    const d = dossiers[Number(c.dossier) - 1], ph = String(c.phrase || "").trim(), rp = String(c.remplacement || "").trim();
    if (!d || ph.length < 12 || !d.texte.includes(ph) || /^Précision importante/.test(ph)) continue;
    if (rp && (NOUS.test(rp) || QUEMANDE.test(rp) || HORS_DOSSIER.test(rp) || !chiffres(rp).every((x) => chiffres(d.texte).includes(x)))) continue;
    d.texte = LATIN(d.texte.replace(ph, rp)); n++;
  }
  // doublons repérés : on garde le dossier le plus sourcé (puis le plus long), l'autre est retiré du live
  const retirer = new Set();
  for (const p of doublons ? j.doublons || [] : []) {
    const [a, b] = (Array.isArray(p) ? p : []).map((x) => Number(x) - 1);
    if (!dossiers[a] || !dossiers[b] || a === b || retirer.has(a) || retirer.has(b)) continue;
    const poids = (d) => d.sources.length * 1000 + d.texte.length;
    const perdant = poids(dossiers[a]) >= poids(dossiers[b]) ? b : a;
    const gagnant = perdant === a ? b : a;
    dossiers[gagnant].sources = [...new Map([...dossiers[gagnant].sources, ...dossiers[perdant].sources].map((x) => [x.nom, x])).values()].slice(0, 8);
    retirer.add(perdant);
  }
  for (const i of [...retirer].sort((x, y) => y - x)) { log(`  doublon retiré : ${dossiers[i].titre}`); dossiers.splice(i, 1); }
  log(`  relecture d'ensemble : ${n} phrase(s) corrigée(s)`);
}

// PHRASES D'ORAL (mesuré : public qui arrive en plein milieu) : dans les ~300 premiers mots d'un dossier, une phrase de plus de 30 mots
// est coupée à une conjonction sûre (« , et » / « , mais » / « ; ») la plus proche du milieu. Aucun mot n'est changé ni retiré.
export function phrasesCourtes(texte, limite = 300) {
  let vus = 0;
  return String(texte || "").split(/(?<=[.!?…])\s+/).map((p) => {
    const n = p.split(/\s+/).length, avant = vus;
    vus += n;
    if (avant > limite || n <= 30 || /«|"/.test(p) || /\?\s*$/.test(p)) return p;   // jamais une citation ni une question
    const cands = [...p.matchAll(/(, (et|mais) |\s?; )/g)].map((m) => ({ i: m.index, l: m[0].length, mot: m[2] }));
    if (!cands.length) return p;
    const mil = p.length / 2;
    const c = cands.sort((x, y) => Math.abs(x.i - mil) - Math.abs(y.i - mil))[0];
    const g = p.slice(0, c.i), d = p.slice(c.i + c.l);
    if (g.split(/\s+/).length < 8 || d.split(/\s+/).length < 8 || /^\S+ant\b/i.test(d)) return p;   // « , et endommageant… » : on laisse
    const suite = c.mot ? `${c.mot[0].toUpperCase()}${c.mot.slice(1)} ${d}` : `${d[0].toUpperCase()}${d.slice(1)}`;
    return `${g}. ${suite}`;
  }).join(" ");
}

// RELANCES « Vous arrivez ? » : TOUJOURS retirées (12/12 : le bandeau à l'écran dit déjà le sujet, ces phrases font revue de presse).
// Une relance réduite à la question seule disparaît ; sinon seul son début est retiré et la phrase reste.
const RELANCE = /^(vous arrivez( en plein milieu| à l['’]instant)?|vous venez d['’]arriver|pour ceux qui (arrivent|viennent d['’]arriver|nous rejoignent)|je le redis pour ceux qui arrivent)\b[^.?!:]*[?:!.]?\s*/i;
export function relancesEspacees(texte) {
  let mots = 0, derniere = -1e9;
  return String(texte || "").split(/(?<=[.!?…])\s+/).map((p) => {
    const n = p.split(/\s+/).filter(Boolean).length, ici = mots;
    mots += n;
    if (!RELANCE.test(p)) return p;
    const reste = p.replace(RELANCE, "").trim();
    return reste.split(/\s+/).length >= 4 ? reste[0].toUpperCase() + reste.slice(1) : "";
  }).filter(Boolean).join(" ");
}

// PRÉCÉDENTS : le même rappel historique (« Souvenez-vous de Przewodów… ») recopié dans plusieurs dossiers (vu le 03/12 : 3 fois)
// → gardé dans le premier dossier seulement. Un « rappel » = phrase avec une année passée ou « souvenez-vous / parallèle /
// précédent… » ; il est reconnu par un nom propre rare (absent du reste des textes). Jamais un dossier rendu trop court.
export function precedentsUniques(dossiers, an = new Date().getFullYear()) {
  const ph = (t) => String(t || "").split(/(?<=[.!?…])\s+/);
  const rappel = (p) => /souvenez|rappelez|parall[èe]le|pr[ée]c[ée]dent|d[ée]j[àa] vu|comme en \d{4}|jamais eu lieu|a d['’]abord [ée]t[ée]/i.test(p)
    || [...p.matchAll(/\b(1[89]\d\d|20\d\d)\b/g)].some((m) => Number(m[1]) < an);
  const noms = (p) => [...p.matchAll(/(?<=\s)\p{Lu}[\p{L}’'-]{3,}/gu)].map((m) => m[0].toLowerCase());
  // nom COMMUN = présent hors rappels dans au moins 3 dossiers (Russie, France…) : jamais pris pour la marque d'un précédent
  const freq = new Map();
  for (const d of dossiers) for (const w of new Set(ph(d.texte).filter((p) => !rappel(p)).flatMap(noms))) freq.set(w, (freq.get(w) || 0) + 1);
  const commun = (w) => (freq.get(w) || 0) >= 3;
  const vus = new Set();
  for (const d of dossiers) {
    const P = ph(d.texte), garde = [], ajout = new Set();
    let total = P.join(" ").split(/\s+/).length;
    for (const p of P) {
      const cles = noms(p).filter((w) => !commun(w));
      // précédent déjà raconté dans un dossier précédent (rappel ou simple allusion « comme à X ») → retiré ici
      if (cles.some((w) => vus.has(w)) && total - p.split(/\s+/).length >= 100) { total -= p.split(/\s+/).length; continue; }
      if (rappel(p)) cles.forEach((w) => ajout.add(w));
      garde.push(p);
    }
    ajout.forEach((w) => vus.add(w));
    d.texte = garde.join(" ");
  }
  return dossiers;
}

// ---------------------------------------------------------------- 4) ordre, ouverture, transitions, clôture
async function habiller(dossiers) {
  // RÉTENTION (mesurée sur les vrais lives) : la plateforme pousse le plus de spectateurs dans la 1re moitié du live ; les dossiers
  // les plus forts y sont donc placés : le 2e plus explosif en ouverture, la bombe juste après, puis les autres, et le 3e plus fort
  // pour finir encore fort.
  // MESURÉ (tableau de bord) : un dossier qui demande de l'explication (budget, impôts, santé, réforme, procédure…) ne garde que
  // ~6 % du public quand il passe tôt — sauf s'il s'ouvre sur un fait chiffré ou humain qui choque à lui seul. Il recule donc.
  const TECH = /\b(budget|fiscal|imp[ôo]ts?|taxe|cotisation|retraites?|s[ée]curit[ée] sociale|ALD|m[ée]dicament|sant[ée]|r[ée]forme|projet de loi|amendement|d[ée]cret|proc[ée]dure|PLFS?S?|d[ée]ficit|dette)\b/i;
  const accrocheForte = (d) => /\d/.test(String(d.texte || "").split(/(?<=[.!?…])\s+/)[0] || "");
  const force = (d) => d.choc - (TECH.test(`${d.titre} ${String(d.texte || "").slice(0, 300)}`) && !accrocheForte(d) ? 2 : 0);
  const tri = [...dossiers].sort((a, b) => force(b) - force(a) || b.gravite - a.gravite);
  // DEUX VAGUES (19/12/2026) : le plus fort dans les 15 premières minutes, puis une 2e VAGUE de choc (le 3e plus fort) vers les
  // deux tiers du live (~45 min, quand YouTube amène le plus de monde), et un dernier dossier « RÉSERVE », à lire seulement si
  // l'audience monte encore (sinon ⏭ vers la clôture).
  let ordre;
  if (tri.length >= 6 && !GOLFE) {
    const reste = tri.slice(3), k = Math.max(1, Math.round(tri.length * 0.65) - 2);
    ordre = [tri[1], tri[0], ...reste.slice(0, k), tri[2], ...reste.slice(k)];
  } else ordre = tri.length > 3 ? [tri[1], tri[0], ...tri.slice(3), tri[2]] : tri.length > 1 ? [tri[1], tri[0], ...tri.slice(2)] : tri;
  const iReserve = tri.length >= 6 && !GOLFE && ordre[ordre.length - 1] !== tri[2] ? ordre.length - 1 : -1;
  const iVague = tri.length >= 6 && !GOLFE ? ordre.indexOf(tri[2]) : -1;
  let hab = { ouverture: "", transitions: [], cloture: "" };
  try {
    hab = await ia(`Tu écris pour un live YouTube d'actualité choc (« ${ED.chaine} »). Réponds en JSON valide.`,
      `Voici les dossiers du live, dans l'ordre. Écris :
TON : du feu, comme la chaîne — on pose les questions que personne ne pose ; jamais tiède, jamais de formule toute faite.
${REGLE_90S}
- "ouverture" (90 à 140 mots) : la 1re phrase est une CITATION INDIGNÉE — reprise MOT POUR MOT, entre « », d'une des CITATIONS
  DISPONIBLES ci-dessous, avec son auteur (« « … », a lancé le père de la victime. ») — puis le FAIT le plus choquant du dossier 1,
  concret (un chiffre, un nom, un lieu) ; s'il n'y a aucune citation disponible, ouvre sur une CITATION CÉLÈBRE AUTHENTIQUE (auteur connu, phrase
  très connue, mot pour mot — seulement si tu en es CERTAIN) en rapport avec la colère du dossier 1, puis ce fait — jamais un slogan,
  une généralité ou « voilà ce qu'on vous raconte » ; puis le teaser du dossier 2 (la bombe de la soirée, « dans quelques
  minutes ») par un détail précis, sans la dévoiler, puis le hook construit sur le dossier 1 : un fait de plus par phrase ; AUCUN accueil, AUCUN
  sommaire (ajoutés plus loin automatiquement) ;
- "transitions" : pour chaque dossier à partir du 2e, UNE phrase (10 à 25 mots) qui annonce le dossier suivant par SON fait le plus
  choquant (jamais par du contexte ou une explication ; jamais « pour ceux qui arrivent » : le bandeau à l'écran dit déjà le sujet),
  chaque fois formulée autrement, en le RELIANT si possible au dossier précédent (même mécanisme, mêmes perdants, même silence) ;
- "cloture" (220 à 330 mots) : le dernier dossier vient d'être lu. D'ABORD « JE RELIE LES POINTS » — le passage où l'analyste montre
  ce que personne d'autre ne montre : annonce-le (« Et maintenant, je relie les points. »), puis 2 ou 3 LIENS entre des dossiers
  DIFFÉRENTS de la soirée (le même mécanisme, les mêmes perdants, le même silence des responsables, la même promesse non tenue, une
  cause commune), chacun en 2 phrases qui citent les deux dossiers par leur fait concret — uniquement avec les faits ci-dessous, aucun
  fait nouveau ; ENSUITE la synthèse percutante du fil rouge de la soirée ; puis « ${ED.signature.toUpperCase()} », le
  moment fort de la chaîne, UN SEUL pour tout le live : choisis le fait le plus révoltant de la soirée, RAPPELLE-le en une phrase
  (le dossier d'où il vient), explique en deux phrases pourquoi il est inacceptable, puis la phrase qui commence EXACTEMENT par
  « ${GOLFE ? "La position du jour :" : "Le NON du jour : NON à"} » — une charge qui découle de ce qui précède, jamais un slogan de plateau télé, jamais contre une victime
  ni contre une personne non condamnée ; enfin une question ouverte au public et le rendez-vous au prochain live SANS date.
Règles : jamais « nous / notre / nos », jamais « likez / partagez / abonnez-vous », jamais « écrivez X si… », jamais « dans les
commentaires ». Ne parle de ${ED.France} que si un dossier le concerne. Rien d'inventé.${GOLFE ? `
${ED.contexte}` : ""}
Réponds : {"ouverture": "…", "transitions": ["…", …], "cloture": "…"}

Les accroches et transitions ne s'appuient QUE sur les faits ci-dessous (déjà vérifiés) ; aucune exagération (« votre argent est en
danger », « la ligne rouge est franchie ») qui ne figure pas dans ces faits. Français impeccable.

${ordre.map((d, i) => `${i + 1}. [${d.categorie}] ${d.titre} — ${phrases(d.texte).slice(0, 3).join(" ")}${(d.faits || []).length ? `\n   Faits clés : ${d.faits.join(" ; ")}` : ""}`).join("\n")}

CITATIONS DISPONIBLES (déjà vérifiées dans les sources ; n'en invente aucune autre) :
${ordre.flatMap((d) => phrases(d.texte).filter((p) => /«[^»]{12,160}»/.test(p)).slice(0, 2)).slice(0, 8).map((p) => `• ${p}`).join("\n") || "(aucune)"}`, { maxTokens: 3000 });
  } catch (e) { log(`  ouverture/transitions impossibles (${e.message}) : repli sobre`); }
  const propre = (s, accueil = false) => String(s || "").split(/(?<=[.!?…])\s+/)
    .filter((p) => !NOUS.test(p) && !QUEMANDE.test(p) && !/dans les commentaires|en commentaire/i.test(p) && (accueil || !/\bbienvenue\b/i.test(p))).map(LATIN).filter(Boolean);
  const parts = [propre(hab.ouverture, true), ...ordre.map((_, i) => (i ? propre((hab.transitions || [])[i - 1]) : [])), propre(hab.cloture)];
  // L'HABILLAGE AUSSI EST VÉRIFIÉ : une accroche ou une transition qui affirme un fait (« votre argent est en danger », « l'OTAN
  // forcée à répondre ») doit être prouvée par les dossiers déjà vérifiés ; sinon elle est retirée. La phrase d'accueil est gardée.
  const ACCUEIL = new RegExp(`^${ED.accueil.split(/[,.]/)[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i");
  const aVerif = [];
  parts.forEach((ps, k) => ps.forEach((p, m) => { if (!ACCUEIL.test(p)) aVerif.push([k, m, p]); }));
  const base = ordre.map((d, i) => `### ${i + 1}. ${d.titre}\n${d.faits.join(". ")}\n${d.texte}`).join("\n\n");
  const st = aVerif.length ? await verifierPhrases(aVerif.map((x) => x[2]), base, 1, ordre.some((d) => d._victimes)) : { sorties: [] };
  if (st) aVerif.forEach(([k, m], i) => { parts[k][m] = st.sorties[i]; });
  else { alerte("ouverture et clôture non vérifiables (IA indisponible) : réduites"); aVerif.forEach(([k, m, p]) => { if (!/\?\s*$/.test(p)) parts[k][m] = null; }); }      // vérification impossible : seules les questions restent
  if (st?.retirees) log(`  habillage : ${st.retirees} phrase(s) d'accroche ou de transition retirée(s) (fait non prouvé)`);
  const recoller = (ps) => ps.filter(Boolean).join(" ").trim();
  let ouverture = recoller(parts[0]);
  return {
    ordre,
    // 2e VAGUE et RÉSERVE : rendus avec l'ordre (23/12/2026 : calculés ici mais lus dans main() où ils n'existaient pas →
    // « iVague is not defined », le run plantait à la toute fin après 40 min). Ce sont les DOSSIERS eux-mêmes (pas des
    // positions) : un dossier retiré entre-temps ne décale rien.
    vague: iVague >= 0 ? ordre[iVague] : null,
    reserve: iReserve >= 0 ? ordre[iReserve] : null,
    // ouverture amputée par la vérification : reconstruite sur les titres vérifiés (le 1er dossier, puis l'annonce de la fin)
    ouverture: ouverture.split(/\s+/).length >= 40 ? ouverture
      : `Ce soir : ${[...new Set(ordre.map((d) => d.titre.replace(/[.…]+$/, "")))].slice(0, 4).join(" ; ")}. Et un dernier dossier, gardé pour la fin. ${ouverture}`.replace(/\s{2,}/g, " ").trim(),
    transitions: ordre.map((_, i) => (i ? recoller(parts[1 + i]) : "")),
    cloture: recoller(parts[parts.length - 1]) || "Voilà pour ce tour de la War Room. Et vous, quel dossier vous inquiète le plus ce soir ?",
  };
}

// ---------------------------------------------------------------- 5) titre, description et tags YouTube
// Titre COURT et CHOC (≤ 70 caractères), bâti uniquement sur les dossiers vérifiés ; description avec le programme, la mention des
// sources et de la présomption d'innocence, une question ouverte, puis les tags (dans la description ET à part) et les hashtags.
let COMMU = null;   // rempli par youtube() : matière du post Communauté
async function youtube(ordre) {
  const liste = ordre.map((d) => d.titre);
  const ref = ordre.map((d) => `${d.titre} ${d.texte || ""}`).join(" ");
  let j = {};
  try {
    j = await ia(`Tu es responsable YouTube d'une chaîne d'actualité ${GOLFE ? "du Golfe" : "française"} indépendante (« ${ED.chaine} »). Réponds en JSON valide.`,
      `Voici les dossiers du live de ce soir (dans l'ordre ; le DERNIER est la surprise de fin, ne le dévoile pas dans le titre).
Écris :
- "titres" : 3 titres YouTube COURTS (35 à 60 caractères), PROVOCANTS, dans le ton de la chaîne (indignation, question qui dérange,
  contraste, mystère) — jamais un titre plat de type « le point », « l'actu », « les faits marquants ». Exemples de TON (pas de contenu) :
  « On vous ment encore sur l'Iran ? », « Ce que le 20h ne vous dira pas », « Ils ont voté ça pendant que vous dormiez ».
  Seulement des faits présents dans la liste ; aucune accusation contre une personne présentée comme prouvée ; pas d'émoji ;
- "accroche" : 2 phrases d'ouverture de description, percutantes, sans « nous » ni « on » ;
- "question" : une question ouverte au public (jamais « écrivez X si… ») ;
- "tags" : 25 à 35 tags (personnes, lieux, affaires, thèmes) tirés des dossiers ;
- "choc" : pour le POST COMMUNAUTÉ publié 1 h avant le live, UNE question choc qui dérange (8 à 16 mots), tirée des dossiers
  (jamais « écrivez X si… », jamais « nous »/« on ») ;
- "teaser" : UN fait marquant et peu connu tiré des dossiers (1 phrase, 25 mots max, avec un chiffre ou une date s'il y en a un) —
  la valeur ajoutée qui donne envie de venir ; uniquement des faits présents dans les dossiers ;
- "humour" : pour le POST COMMUNAUTÉ d'APRÈS-LIVE (replay), UNE phrase indignée avec une pointe d'HUMOUR NOIR (10 à 22 mots),
  dans le ton de la chaîne (ironie mordante sur les puissants, jamais sur des victimes, jamais vulgaire, aucun fait inventé).
Réponds : {"titres": ["…","…","…"], "accroche": "…", "question": "…", "tags": ["…"], "choc": "…", "teaser": "…", "humour": "…"}

${liste.map((x, i) => `${i + 1}. ${x}`).join("\n")}`, { maxTokens: 2000, temperature: 0.7 });
  } catch (e) { log(`  titre YouTube : IA indisponible (${String(e.message).slice(0, 80)}) → titre de secours`); }
  const ok = (s) => s && !NOUS.test(s) && !QUEMANDE.test(s) && nomsConnus(s, ref) && chiffresSurs(s, ref);
  const titres = (j.titres || []).map((x) => LATIN(String(x)).trim()).filter((x) => x.length >= 20 && x.length <= 80 && ok(x));
  const secours = `${liste[0]} : ${liste.length} dossiers décryptés`.slice(0, 90);
  const tags = [...new Set([...(j.tags || []).map((x) => LATIN(String(x)).replace(/[#,]/g, "").trim()).filter((x) => x && x.length <= 40),
    ...(GOLFE ? ["Arabie saoudite", "Oman", "Koweït", "Émirats", "Golfe", "Qatar", "Bahreïn", "analyse géopolitique", "Gulf Think-Tank"]
      : ["actualité", "actu France", "décryptage", "analyse indépendante", "Le Journal du NON"])])].slice(0, 40);
  const hashtags = GOLFE ? ["#السعودية", "#سلطنة_عمان", "#الكويت", "#الإمارات", "#الخليج", "#عاجل", "#GulfThinkTank"] : ["#Actualité", "#France", "#Décryptage", "#LeJournalDuNON"];
  const acc = ok(j.accroche) ? LATIN(j.accroche) : `${liste.length} dossiers. Des faits sourcés, des avis assumés : à vous de juger.`;
  const q = ok(j.question) && /\?\s*$/.test(j.question) ? LATIN(j.question) : "Et vous, quel dossier de cette semaine vous a le plus marqué ?";
  // post Communauté (1 h avant le live) : mêmes garde-fous que le titre (noms et chiffres présents dans les dossiers)
  COMMU = { titre: (titres[0] || secours), accroche: acc, question: q,
    choc: ok(j.choc) && /\?\s*$/.test(String(j.choc)) && String(j.choc).length <= 140 ? LATIN(j.choc) : "",
    teaser: ok(j.teaser) && String(j.teaser).length <= 220 ? LATIN(j.teaser) : "",
    humour: ok(j.humour) && String(j.humour).length <= 180 ? LATIN(j.humour) : "" };
  const desc = [acc, "", "Au programme :", ...liste.slice(0, -1).map((x) => `▶ ${x}`), "… et un dernier dossier, gardé pour la fin.", "",
    "Toutes les sources sont citées à l'antenne. Les personnes mises en cause sont présumées innocentes tant qu'elles n'ont pas été condamnées.",
    "", q, "", tags.join(", "), "", hashtags.join(" ")].join("\n");   // tags dans la description, sans le mot « tags »
  // référencement commun (scripts/lib/seo.py, règle du 23/12/2026) : mots internes (« war room »…) retirés, 3 villes du ou des
  // pays des dossiers en tags + hashtags, limites YouTube. Jamais bloquant.
  let descF = desc, tagsF = tags;
  try {
    const r = JSON.parse(execFileSync("python3", ["scripts/lib/seo.py", "json"], { input: JSON.stringify({
      titre: `${titres[0] || secours} ${ref.slice(0, 1500)}`, description: desc, tags, chaine: GOLFE ? "ar" : "fr" }) }).toString());
    if (r.description) { descF = r.description; tagsF = r.tags; log(`  référencement : ${(r.notes || []).join(" · ") || "rien à changer"}`); }
  } catch (e) { log(`  référencement ignoré (${String(e.message).slice(0, 60)})`); }
  // 📋 UN SEUL BLOC à copier (règle du 09/12/2026) : le meilleur titre puis la description (tags et hashtags inclus), sans
  //    étiquette ni liste de titres au choix ; 📑 chapitres horodatés (règle du 23/12/2026) tirés des repères du prompteur
  let chap = [];
  try {
    const pr = readFileSync(`${OUT}/prompteur.txt`, "utf8");
    const vus = new Set();
    for (const m of pr.matchAll(/▶ (?:\(écran après le passage\) Dossier n°|DOSSIER )\d+ · (\d+)\/\d+ · [^·\n]+ · (\d+:\d\d)/g)) {
      const k = Number(m[1]); if (vus.has(k) || !ordre[k - 1]) continue; vus.add(k);
      chap.push(`${m[2]} ${String(ordre[k - 1].titre || "").replace(/[«»"]/g, "").trim().slice(0, 80)}`);
    }
    chap = chap.length >= 2 ? [`00:00 ${String(titres[0] || secours).slice(0, 80)}`, ...chap] : [];
  } catch { chap = []; }
  const L = descF.split("\n");
  const iTags = L.findIndex((l) => (l.match(/,/g) || []).length >= 3 && !/^#/.test(l.trim()));
  if (chap.length) L.splice(iTags > 0 ? iTags : L.length, 0, ...chap, "");
  void tagsF;
  return [(titres[0] || secours), "", L.join("\n").replace(/\n{3,}/g, "\n\n"), ""].join("\n");
}

// GOLFE : juge final de chaque dossier écrit (texte français vérifié). Tout est permis — mauvaises nouvelles, critique des décisions
// des gouvernements, armées et institutions du Golfe, rumeurs attribuées (« selon X », « une seule source affirme ») — SAUF attaquer la
// personne d'un souverain (roi, émir, sultan, prince héritier) ou de sa famille, ou l'islam. IA indisponible → dossier écarté (prudence).
async function tabouGolfe(d) {
  try {
    const j = await ia(`Tu es le rédacteur en chef de « Gulf Think-Tank », chaîne d'analyse pour le public des pays du Golfe (Arabie saoudite, Émirats, Qatar, Koweït, Oman, Bahreïn). Réponds en JSON valide.`,
      `Ce texte peut-il passer à l'antenne ?
PERMIS : les mauvaises nouvelles qui touchent un pays du Golfe ; la critique des DÉCISIONS, politiques et opérations des gouvernements,
ministères, armées et institutions du Golfe ; les rumeurs et accusations ATTRIBUÉES (« selon X », « une seule source affirme ») ; critiquer
l'Iran, Israël, les milices, les puissances occidentales, les médias.
INTERDIT seulement : attaquer, moquer, insulter ou insinuer contre LA PERSONNE d'un souverain du Golfe (roi, émir, sultan, prince
héritier) ou de sa famille ; attaquer l'islam ou un symbole religieux ; une accusation grave NON attribuée présentée comme un fait.
Réponds : {"interdit": true|false, "raison": "…"}

TITRE : ${d.titre}
TEXTE : ${d.texte}`, { maxTokens: 600, temperature: 0 });
    return j.interdit === true ? `attaque d'un souverain, de sa famille ou de l'islam (${String(j.raison || "").slice(0, 100)})` : "";
  } catch (e) { return `contrôle Golfe impossible (${String(e.message).slice(0, 60)})`; }
}

// ---------------------------------------------------------------- 6) ÉDITION GOLFE : traduction en ARABE STANDARD (fusha)
// Le script est écrit et vérifié en français (garde-fous juridiques rodés), puis traduit. Contrôles : chaque nombre du français se
// retrouve dans l'arabe (chiffres occidentaux), aucun reste en lettres latines (sauf sigles et « Gulf Think-Tank »). Un texte qui
// échoue est retraduit seul, plus strictement ; s'il échoue encore, il est gardé et signalé dans le journal.
const ARABE_SYS = `Tu es le traducteur et rédacteur en chef arabe de la chaîne « Gulf Think-Tank » (public des pays du Golfe). Tu traduis
en ARABE PARLÉ TRÈS SIMPLE (عربية محكية بسيطة — 24/12/2026 : « pas d'arabe littéraire, de la langue courante ») : comme dans un podcast
ou un talk-show, compris dans tout le monde arabe, ni arabe littéraire ni dialecte régional marqué ; comme quelqu'un qui raconte l'affaire,
en colère, à des proches ; tournures parlées (« يعني », « شوفوا », « تخيّلوا », « خلّيني أقول لكم », « الحقيقة ») ; INTERDIT : « إنّ » en tête de
phrase, « لقد », « قد » + passé, « حيث إنّ », « إذ », « ثمّة », « بيد أنّ », « وعليه », « وفي سياق متصل », « تجدر الإشارة إلى », « من جهة أخرى »,
« وعلى صعيد آخر », « في هذا الإطار », la langue d'un bulletin d'informations ; phrases courtes, rythme oral, choc, colère et indignation ; tu gardes l'ironie mordante
et l'humour noir là où ils sont, et EXACTEMENT les faits, noms, dates et attributions (« selon… », conditionnel = صيغة الاحتمال/« بحسب »).
Les noms propres sont écrits en arabe (translittération usuelle). Tous les nombres en CHIFFRES OCCIDENTAUX (0-9). Aucun mot en lettres
latines : les noms de médias, de sites web et les sigles s'écrivent en lettres arabes tels qu'ils se prononcent (UAE News → يو إيه إي نيوز,
thenationalnews.com → ذا ناشيونال نيوز, BBC → بي بي سي ; jamais l'adresse du site ; OTAN → الناتو) ; seule exception : « Gulf Think-Tank ». « La position du jour » se traduit EXACTEMENT « خلاصة القول اليوم », et SEULEMENT là où « La position du jour » figure : n'emploie JAMAIS
« خلاصة القول اليوم » pour autre chose (« Précision importante » = « توضيح هام »). Traduis TOUT le texte, sans rien résumer ni couper. Réponds en JSON valide.`;
const nombresDe = (t) => chiffres(t).filter((n) => n.length >= 2);
const versOccidental = (t) => String(t).replace(/[٠-٩]/g, (c) => "٠١٢٣٤٥٦٧٨٩".indexOf(c)).replace(/[۰-۹]/g, (c) => "۰۱۲۳۴۵۶۷۸۹".indexOf(c));
const LATIN_RESTE = (t) => (String(t).replace(/Gulf Think-Tank|#\S+/g, "").match(/\b[A-Za-zÀ-ÿ]{3,}\b/g) || []).filter((w) => w !== w.toUpperCase());
function arabeOk(fr, ar) {
  if (!ar || !/[\u0600-\u06FF]/.test(ar)) return false;
  const nAr = new Set(chiffres(versOccidental(ar)));
  const mFr = String(fr).split(/\s+/).filter(Boolean).length, mAr = String(ar).split(/\s+/).filter(Boolean).length;
  if (mFr >= 25 && mAr < 0.55 * mFr) return false;            // traduction tronquée ou résumée
  return nombresDe(fr).every((n) => nAr.has(n) || /^(19|20)\d\d$/.test(n) && nAr.has(n)) && LATIN_RESTE(ar).length <= 1;
}
// LECTURE AU PROMPTEUR : un mot en lettres latines au milieu de l'arabe inverse l'ordre de lecture de la ligne (il faut lire un bout,
// revenir en arrière…). Tout ce qui reste en latin (sites, médias, sigles, « Gulf Think-Tank », mot à moitié traduit comme
// « البallisticية », caractère chinois égaré) est réécrit en lettres arabes, tel qu'il se prononce. Repli sans IA : sigle épelé
// (UAE → يو إيه إي) ; sinon le mot est isolé (marques Unicode) pour que la ligne garde son ordre de lecture.
const ETRANGER = /[A-Za-zÀ-ÿ\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;
const RUN_ETRANGER = /[^\s«»"“”()\[\]،؛,;:!?؟]*[A-Za-zÀ-ÿ\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF][^\s«»"“”()\[\]،؛,;:!?؟]*(?:\s+[^\s«»"“”()\[\]،؛,;:!?؟]*[A-Za-zÀ-ÿ][^\s«»"“”()\[\]،؛,;:!?؟]*)*/g;
const LETTRES_AR = { A: "إيه", B: "بي", C: "سي", D: "دي", E: "إي", F: "إف", G: "جي", H: "إتش", I: "آي", J: "جيه", K: "كيه", L: "إل", M: "إم",
  N: "إن", O: "أو", P: "بي", Q: "كيو", R: "آر", S: "إس", T: "تي", U: "يو", V: "في", W: "دبليو", X: "إكس", Y: "واي", Z: "زد" };
const nettoieRun = (r) => r.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
function arabiseSecours(r) {
  const x = r.replace(/^(https?:\/\/)?(www\.)?/i, "").replace(/\.(com|net|org|info|news|ae|sa|qa|kw|om|bh|uk|fr|co)(\.[a-z]{2})?(\/\S*)?$/i, "");
  if (/^[A-Z]{2,3}$/.test(x.replace(/\./g, "")))      // sigle court (CNN, BBC, UAE) : épelé ; un sigle long (OPEC, NATO) se prononce, il reste isolé
    return x.replace(/\./g, "").split("").map((c) => LETTRES_AR[c]).join(" ");
  return `\u2068${r}\u2069`;
}
async function arabiser(textes) {
  const runs = [...new Set(textes.flatMap((t) => String(t || "").match(RUN_ETRANGER) || []).map(nettoieRun).filter((r) => ETRANGER.test(r)))];
  if (!runs.length) return textes;
  const map = {};
  try {
    const j = await ia(ARABE_SYS, `Ces mots restés en lettres latines (ou mal traduits) sont au milieu d'un texte arabe lu au prompteur. Écris chacun
EN LETTRES ARABES, tel qu'il se prononce (translittération usuelle : UAE News → يو إيه إي نيوز, thenationalnews.com → ذا ناشيونال نيوز,
UA.NEWS → يو إيه نيوز, Gulf Think-Tank → غلف ثينك تانك, BBC → بي بي سي). Pour un site web : le nom du média, jamais l'adresse.
Un mot à moitié arabe (« البallisticية ») ou avec un caractère étranger : le mot arabe correct (« الباليستية »).
Un mot ORDINAIRE resté en français ou en anglais (populations, cargo, drone…) se TRADUIT par le mot arabe juste (السكان, سفينة شحن,
طائرة مسيّرة) ; seuls les NOMS (médias, sites, sigles, marques, personnes) se translittèrent. Aucune lettre latine.
Réponds : {"ar": {"<mot>": "<en arabe>", …}}\n\n${runs.slice(0, 120).map((r) => `- ${r}`).join("\n")}`, { maxTokens: 3000, temperature: 0.1 });
    for (const [k, v] of Object.entries(j?.ar || {})) { const w = String(v || "").trim(); if (runs.includes(k) && /[\u0600-\u06FF]/.test(w) && !ETRANGER.test(w) && w.length <= 4 * k.length + 20) map[k] = w; }
  } catch (e) { log(`  lettres latines : réécriture en arabe impossible (${String(e.message).slice(0, 60)}) → repli`); }
  let ia_ = 0, secours = 0;
  for (const r of runs) if (map[r]) ia_++; else { map[r] = arabiseSecours(r); secours++; }
  const out = textes.map((t) => String(t || "").replace(RUN_ETRANGER, (m) => { const c = nettoieRun(m); return map[c] ? m.replace(c, map[c]) : m; }));
  log(`  lettres latines dans l'arabe : ${ia_} mot(s) réécrit(s) en arabe${secours ? `, ${secours} en repli (sigle épelé ou mot isolé)` : ""} — ex. ${runs.slice(0, 3).map((r) => `${r} → ${map[r].replace(/[\u2068\u2069]/g, "")}`).join(" ; ")}`);
  return out;
}
async function traduireAr(textes) {
  const out = new Array(textes.length).fill("");
  const lots = [];
  let cur = [], taille = 0;
  textes.forEach((t, i) => { const n = String(t || "").length; if (cur.length && (taille + n > 6000 || cur.length >= 8)) { lots.push(cur); cur = []; taille = 0; } cur.push(i); taille += n; });
  if (cur.length) lots.push(cur);
  for (const lot of lots) {
    const vides = lot.filter((i) => !String(textes[i] || "").trim());
    const a = lot.filter((i) => !vides.includes(i));
    if (!a.length) continue;
    try {
      const j = await ia(ARABE_SYS, `Traduis chaque texte. Réponds : {"ar": ["…", …]} (même nombre, même ordre).\n\n${a.map((i, k) => `[${k + 1}] ${textes[i]}`).join("\n\n")}`,
        { maxTokens: 8000, temperature: 0.3, depart: 0 });
      (j.ar || []).forEach((x, k) => { if (a[k] !== undefined) out[a[k]] = String(x || "").trim(); });
    } catch (e) { log(`  traduction arabe : lot impossible (${String(e.message).slice(0, 80)}) → texte par texte`); }
  }
  for (let i = 0; i < textes.length; i++) {
    if (!String(textes[i] || "").trim() || arabeOk(textes[i], out[i])) continue;
    try {
      const j = await ia(ARABE_SYS, `Traduis ce texte. ATTENTION : chaque nombre doit apparaître en chiffres occidentaux (${nombresDe(textes[i]).join(", ") || "aucun"}) et aucun mot latin ne doit rester.
Réponds : {"ar": "…"}\n\n${textes[i]}`, { maxTokens: 6000, temperature: 0.2, depart: 1 });
      const ar = String(j.ar || "").trim();
      if (arabeOk(textes[i], ar) || !out[i]) out[i] = ar || out[i];
    } catch {}
    if (!arabeOk(textes[i], out[i])) TR_RATES++;
    if (!arabeOk(textes[i], out[i])) log(`  ⚠ traduction arabe à relire (texte ${i + 1} : nombres, mots latins ou longueur) : « ${String(textes[i]).slice(0, 60)}… »`);
  }
  return out.map((x, i) => x || String(textes[i] || ""));
}
// relecture ORTHOGRAPHIQUE de l'arabe des dossiers (fautes des modèles de secours : « نفت » pour « نفط »…). Acceptée seulement si
// le sens reste identique au contrôle (mêmes nombres que le français, pas de latin) et la longueur à ±15 % ; sinon l'original reste.
async function relireAr(ordre) {
  if (reste() < 6 * 60e3) { log("  relecture arabe : pas le temps → texte gardé tel quel"); alerte("relecture orthographique de l'arabe sautée (temps épuisé)"); return; }
  let n = 0;
  for (const d of ordre) {
    if (reste() < 4 * 60e3) break;
    try {
      const j = await ia(ARABE_SYS, `Corrige SEULEMENT l'orthographe, la grammaire et les mots tronqués de ce texte arabe (ex. « نفت » → « نفط »). Ne change ni le sens,
ni l'ordre, ni les noms, ni les nombres ; ne résume rien, n'ajoute rien. Une phrase incomplète (un nom seul, sans verbe) est supprimée.
Corrige aussi le TITRE de la même façon.
Réponds : {"titre": "…", "ar": "…"}\n\nTITRE : ${d.titre}\n\nTEXTE : ${d.texte}`, { maxTokens: 6000, temperature: 0.1 });
      const ar = String(j.ar || "").trim(), m0 = d.texte.split(/\s+/).length, m1 = ar.split(/\s+/).length;
      if (ar && m1 >= 0.85 * m0 && m1 <= 1.15 * m0 && arabeOk(d.texte_fr || "", ar)) { if (ar !== d.texte) n++; d.texte = ar; }
      const ti = String(j.titre || "").trim();
      if (/[\u0600-\u06FF]/.test(ti) && !LATIN_RESTE(ti).length && ti.length <= 1.5 * d.titre.length + 5) d.titre = ti;
    } catch {}
  }
  log(`  relecture arabe : ${n} dossier(s) corrigé(s)`);
}
// POST COMMUNAUTÉ (l'API YouTube ne permet pas de le publier) : post-communaute.txt (+ image carrée faite à l'étape des écrans,
// via communaute.json) à poster ~1 h avant le live ; question + fait marquant ajoutés à decoupe.json pour le post d'après-live.
async function postCommunaute(ordre) {
  const { postAvant } = await import("../communaute/post.mjs");
  const C = COMMU || {};
  const d0 = ordre[0] || {};
  let texte, question = C.choc || C.question || "", teaser = C.teaser || "", humour = C.humour || "", ligne = C.choc || C.titre || d0.titre || "";
  if (GOLFE) {
    // traduit ligne par ligne (comme youtube.txt) ; une ligne restée en français → version arabe sans IA (titres arabes des dossiers)
    const src = [question, C.accroche || "", teaser, C.question || "", C.humour || ""];
    const tr = src.some(Boolean) ? await traduireAr(src.map((x) => x || "")).catch(() => []) : [];
    const arOk = (x, i) => !src[i] || (x && /[\u0600-\u06FF]/.test(x) && LATIN_RESTE(x).length <= 1);
    const T = src.map((x, i) => (arOk(tr[i], i) ? (tr[i] || "") : null));
    if (T.some((x) => x === null)) { log("  post Communauté : traduction incomplète → version arabe simple"); T.splice(0, 5, "", "", "", "", ""); }
    humour = T[4] || "";
    question = T[0] || ""; teaser = T[2] || ""; ligne = T[0] || d0.titre || "";
    texte = postAvant({ lang: "ar", titre: d0.titre, accroche: T[1], question: T[0], teaser: T[2], chiffre: d0.chiffre, dossiers: ordre.map((d) => d.titre) });
    if (T[3]) question = T[3] || question;
  } else {
    texte = postAvant({ lang: "fr", titre: C.titre, accroche: C.accroche, question: C.choc || C.titre, teaser, chiffre: d0.chiffre, dossiers: ordre.map((d) => d.titre) });
    question = C.question || question;
  }
  writeFileSync(`${OUT}/post-communaute.txt`, texte + "\n");
  writeFileSync(`${OUT}/communaute.json`, JSON.stringify({ lang: GOLFE ? "ar" : "fr", chaine: ED.chaine, ligne, chiffre: d0.chiffre || null }, null, 1));
  try {   // pour le post d'après-live (Video to Shorts « depuis le script »)
    const f = `${OUT}/decoupe.json`;
    if (existsSync(f)) { const j = JSON.parse(readFileSync(f, "utf8")); j.communaute = { question, teaser, humour }; writeFileSync(f, JSON.stringify(j, null, 1)); }
  } catch {}
  log("  post Communauté prêt : post-communaute.txt (à poster ~1 h avant le live)");
}

function youtubeSecoursAr(ordre) {
  const t = ordre.map((d) => String(d.titre || "").replace(/[«»]/g, "").trim()).filter((x) => /[\u0600-\u06FF]/.test(x));
  const tags = [...new Set([...t.filter((x) => !/[,،:]/.test(x) && x.length <= 30),
    ...ordre.flatMap((d) => String(d.lieu || "").split(/[,،]/)).map((x) => x.trim()).filter((x) => /[\u0600-\u06FF]/.test(x)),
    "الخليج", "السعودية", "الإمارات", "قطر", "الكويت", "عُمان", "البحرين", "تحليل جيوسياسي", "Gulf Think-Tank"])].slice(0, 40);
  const desc = [`${ordre.length} ملفات الليلة. وقائع موثّقة وآراء صريحة: والحكم لكم.`, "", "البرنامج:", ...t.slice(0, -1).map((x) => `▶ ${x}`),
    "… وملف أخير محفوظ للنهاية.", "", "جميع المصادر مذكورة على الهواء. كل شخص متهم بريء حتى تثبت إدانته.", "",
    "برأيكم، أي ملف من ملفات الليلة يطرح السؤال الأخطر؟", "", tags.join(", "), "", "#الخليج #السعودية #الإمارات #قطر #تحليل #GulfThinkTank"];   // tags : virgule latine « , » (YouTube refuse « ، »), sans le mot « الوسوم »
  return ["العنوان (اختر واحداً):", ...t.slice(0, 2).map((x) => `- ${x}… والسؤال الذي لا يطرحه أحد`), "", "الوصف:", ...desc, "",
    "الوسوم (للصق في خانة Tags في YouTube Studio):", tags.join(", "), ""].join("\n");
}
const CAT_AR = { CATASTROPHE: "كارثة", ACCIDENT: "حادث", SCANDALE: "فضيحة", CORRUPTION: "فساد", POLITIQUE: "سياسة", "GÉOPOLITIQUE": "جيوسياسة",
  GUERRE: "حرب", "RÉVÉLATION": "كشف", CYBER: "سيبراني", "FAIT DIVERS": "حوادث", INSOLITE: "غرائب", RUMEUR: "شائعة" };

// mmss : voir hygiene.mjs (jamais « 08:60 »)
const duree = (t) => (String(t).split(/\s+/).filter(Boolean).length / WPM) * 60;

// ---------------------------------------------------------------- SUJETS IMPOSÉS (champ « sujets » du workflow, vide par défaut)
// Un sujet que tu veux absolument dans le live (ex. « Trump piratage FBI ») : cherché dans tout ce qui a été collecté ET en direct
// (GDELT, 48 h), puis ajouté en tête du live sans passer par le filtre de choc. Rien trouvé = dit clairement dans le journal.
async function sujetsImposes(items) {
  const liste = String(process.env.WARROOM_SUJETS || "").split(/[\n;]+/).map((x) => x.trim()).filter(Boolean).slice(0, 5);
  const out = [];
  for (const [i, q] of liste.entries()) {
    const m = [...new Set(mots(q))];
    if (!m.length) continue;
    const need = Math.max(1, Math.ceil(m.length * 0.67));
    const hit = (x) => { const t = new Set(mots(`${x.titre} ${x.resume || ""}`)); return m.filter((w) => t.has(w)).length >= need; };
    const trouves = items.filter(hit);
    try {
      const r = await fetch(`https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(m.join(" "))}&mode=artlist&maxrecords=25&timespan=48h&format=json`, { signal: AbortSignal.timeout(30000) });
      const j = r.ok ? await r.json() : null;
      for (const a of j?.articles || []) if (a.url && !trouves.some((x) => x.url === a.url)) trouves.push({ titre: deshtml(a.title || ""), url: a.url, source: a.domain, date: new Date().toISOString(), origine: "gdelt" });
    } catch {}
    await dormir(5.5);
    if (!trouves.length) {     // sujet formulé comme un THÈME (« Soumission du RN au système ») : recherche élargie à 7 jours, puis Bing Actualités
      try {
        const r = await fetch(`https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(m.slice(0, 4).join(" "))}&mode=artlist&maxrecords=25&timespan=7d&sourcelang=french&format=json`, { signal: AbortSignal.timeout(30000) });
        const j = r.ok ? await r.json() : null;
        for (const a of j?.articles || []) if (a.url) trouves.push({ titre: deshtml(a.title || ""), url: a.url, source: a.domain, date: new Date().toISOString(), origine: "gdelt" });
      } catch {}
      if (!trouves.length) for (const a of await bingNews(q, 10)) trouves.push({ titre: a.titre, url: a.url, source: a.source, resume: a.resume, date: new Date().toISOString(), origine: "bing-actualites" });
      if (trouves.length) log(`  sujet imposé « ${q} » : rien sur 48 h → ${trouves.length} article(s) trouvés en élargissant (7 jours / Bing)`);
    }
    if (!trouves.length) { console.log(`::warning::sujet imposé « ${q} » : aucun article trouvé, même sur 7 jours`); continue; }
    const g = { id: 9000 + i, items: trouves.slice(0, 12), mots: new Set(m), impose: true, officiel: false, revendication: false };
    g.nb_sources = new Set(g.items.map((x) => (x.source || "").toLowerCase().replace(/^www\./, "")).filter(Boolean)).size;
    let n = {};
    try { n = await ia("Tu es rédacteur en chef. Réponds en JSON valide.", `Sujet demandé : « ${q} ». Articles :\n${g.items.slice(0, 6).map((x) => `• ${x.titre}`).join("\n")}\nRéponds : {"categorie": "CATASTROPHE|ACCIDENT|SCANDALE|CORRUPTION|POLITIQUE|GÉOPOLITIQUE|GUERRE|RÉVÉLATION|CYBER|FAIT DIVERS|INSOLITE|RUMEUR", "evenement": "3 à 8 mots", "pays": "pays principal", "ville": ""}`, { maxTokens: 300, temperature: 0.1, tours: 2 }); } catch {}
    g.note = { choc: 10, interet_fr: 10, actuel: true, categorie: n.categorie || "POLITIQUE", evenement: n.evenement || q, pays: n.pays || "", ville: n.ville || "" };
    log(`  sujet imposé « ${q} » : ${g.items.length} article(s), ${g.nb_sources} source(s), catégorie ${g.note.categorie}`);
    out.push(g);
  }
  return out;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const { items, etat, contre } = existsSync(process.env.WARROOM_BRUT || "") ? { items: JSON.parse(readFileSync(process.env.WARROOM_BRUT, "utf8")), etat: {}, contre: existsSync(`${OUT}/autres.json`) ? JSON.parse(readFileSync(`${OUT}/autres.json`, "utf8")) : [] } : await collecter();
  POOL_AUTRES = contre || [];
  const groupes = regrouper(items);
  log(`${groupes.length} événements distincts`);
  const notes = await trier(groupes);
  // les articles « fourre-tout » (« Ce qu'il faut retenir », « L'essentiel », « En direct »…) ne font pas un sujet
  const FOURRE_TOUT = /ce qu.il faut (savoir|retenir)|l.essentiel de l.actu|les infos? (du jour|à retenir)|^\s*(en )?direct\b|le point sur l.actu|what we know|live updates|news (wrap|roundup)/i;
  // une info d'UNE SEULE source n'est pas supprimée si elle est vraiment chaude (choc ≥ 8) : elle passe, annoncée comme telle
  // (« seule X le rapporte »), au conditionnel, avec le tampon « SOURCE UNIQUE · NON CONFIRMÉ » à l'écran
  // une émission « hors système » (📻 Radios = oui) passe dès 7/10 : c'est une parole publique enregistrée, toujours attribuée
  // (« selon X, dans son émission du… »), annoncée NON CONFIRMÉE, et au plus 3 par édition (WARROOM_MAX_RADIO)
  const radioSeule = (g) => g.items.length > 0 && g.items.every((x) => x.origine === "radio");
  // QUALITÉ : une SEULE source ne fait un dossier que si c'est un média (ou une émission) ; jamais un site sans rapport avec l'info
  // (ex. le 29/11 : un site d'horticulture, seule source de deux dossiers)
  // Telegram seul : gardé seulement si c'est vraiment lourd (choc ≥ 8 par défaut), et toujours annoncé « non vérifié »
  const telegramSeul = (g) => g.items.length > 0 && g.items.every((x) => x.origine === "telegram");
  // flux de PRESSE choisis (presse fr / Golfe) et Google Actualités (qui ne référence que des éditeurs de presse) : un média par
  // définition (vu le 03/12 : Valeurs actuelles, 01net, Clubic, ABC News, The National écartés à tort comme « pas un média »)
  const fluxPresse = (g) => ["presse-fr", "presse-golfe", "googlenews"].includes(g.items[0]?.origine);
  const credibleSeule = (g) => radioSeule(g) || telegramSeul(g) || fluxPresse(g) || sourceCredible(g.items[0]?.source || "", estReconnu);
  const chaudeUnique = (g) => g.nb_sources === 1 && Number(g.note?.choc) >= Number(radioSeule(g) ? (process.env.WARROOM_SEUIL_RADIO || 7) : telegramSeul(g) ? (process.env.WARROOM_SEUIL_TELEGRAM || 8) : (process.env.WARROOM_SEUIL_UNIQUE || 8)) && credibleSeule(g);
  for (const g of notes.filter((g) => g.nb_sources === 1 && !g.officiel && !g.revendication && !credibleSeule(g) && Number(g.note?.choc) >= 7).slice(0, 8))
    log(`  ✗ « ${String(g.items[0]?.titre || "").slice(0, 80)} » : seule source « ${nomLisible(g.items[0]?.source)} », pas un média → écarté`);
  const solides = notes.filter((g) => !(GOLFE && g.note?.tabou_golfe === true) && (g.nb_sources >= 2 || g.officiel || g.revendication || chaudeUnique(g)) && !FOURRE_TOUT.test(g.items[0]?.titre || ""));
  if (solides.some(chaudeUnique)) log(`  ${solides.filter(chaudeUnique).length} info(s) très chaude(s) d'une seule source gardée(s), annoncée(s) comme non confirmée(s)`);
  // AUDIENCE FRANÇAISE : la France d'abord ; l'international seulement s'il mérite vraiment l'attention des Français (≥ 7/10),
  // et jamais plus de 40 % des dossiers
  const enFrance = (g) => ED.paysPublic.test(String(g.note.pays || "").trim());      // « chez le public » (France ou Golfe)
  const interet = (g) => (enFrance(g) ? 10 : Number(g.note.interet_fr) || 0);
  // PRIORITÉ AU PUBLIC : à choc égal, un sujet qui se passe chez lui passe devant (+1,5) — demande du 06/12/2026 (« priorité France »)
  // LE CHOC PRIME (demande du 09/12/2026 : « ce qui prime, c'est le choc ») : la note de choc pèse le plus lourd ; la France reste
  // favorisée à choc égal, mais un sujet tiède ne passe plus devant un sujet explosif parce qu'il est relayé partout.
  const score = (g) => 1.5 * Number(g.note.choc) + 0.4 * interet(g) + (enFrance(g) ? 1 : 0) + (g.officiel ? 0.3 : 0) + Math.min(0.75, g.nb_sources * 0.15);
  // VIEILLE AFFAIRE RÉCHAUFFÉE (vu le 05/12 : « affaire Arnault », vieille de dix mois, présentée comme une info du jour) : une
  // affaire commencée il y a plus de 30 jours n'entre que si elle a un FAIT NOUVEAU des dernières 48 h, et ce fait ouvrira le dossier.
  const perime = (g) => affairePerimee(g.note);
  const rechauffees = solides.filter((g) => perime(g) && Number(g.note.choc) >= Number(process.env.WARROOM_SEUIL || 7));
  if (rechauffees.length) log(`  ${rechauffees.length} vieille(s) affaire(s) écartée(s) : ${rechauffees.slice(0, 6).map((g) => `« ${String(g.note.evenement || g.items[0]?.titre || "").slice(0, 60)} » (${perime(g)})`).join(" ; ")}`);
  const candidats = solides.filter((g) => g.note.actuel !== false && !perime(g) && Number(g.note.choc) >= Number(process.env.WARROOM_SEUIL || 7) && interet(g) >= 7)
    .sort((a, b) => score(b) - score(a))
    .slice(0, MAX_DOSSIERS + 25);
  const imposes = await sujetsImposes(items);
  const memeSujet = (a, b) => { const u = new Set(a.items.map((x) => x.url).filter(Boolean)); if (b.items.some((x) => u.has(x.url))) return true;
    const ma = new Set(mots(a.note.evenement || a.items[0].titre)), mb = new Set(mots(b.note.evenement || b.items[0].titre)); let k = 0; for (const w of ma) if (mb.has(w)) k++; return k / Math.max(3, Math.min(ma.size, mb.size)) >= 0.6; };
  const uniques = [...imposes, ...(await fusionner(candidats)).filter((g) => !imposes.some((i) => memeSujet(i, g)))];
  const maxMonde = Math.max(2, Math.floor((MAX_DOSSIERS + 6) * (GOLFE ? 0.4 : 0.3)));      // France d'abord : 30 % d'international au plus
  let nMonde = 0;
  const maxRadio = Math.max(0, Number(process.env.WARROOM_MAX_RADIO ?? 3));
  // 📻 RÉSERVE ÉMISSIONS : sans elle, une info dite dans une seule émission perd toujours contre la presse (bonus
  // « nombre de sources ») et n'arrive jamais à l'antenne. Jusqu'à 3 places lui sont gardées : les plus chaudes
  // (≥ 7/10) qui concernent le public, toujours attribuées et annoncées NON CONFIRMÉES.
  const enRadio = notes.filter(radioSeule);
  let chaudesRadio = [];
  if (enRadio.length) {
    const ok = chaudesRadio = enRadio.filter((g) => g.note.actuel !== false && !perime(g) && Number(g.note.choc) >= Number(process.env.WARROOM_SEUIL_RADIO || 7) && interet(g) >= 7);
    log(`  📻 émissions : ${enRadio.length} sujet(s) venu(s) seulement d'elles, ${ok.length} assez chaud(s) (≥ 7/10) et qui concernent le public`
      + ` — notes : ${enRadio.slice(0, 12).map((g) => `${g.note.choc}/${interet(g)}`).join(" ")}`);
  }
  // une émission seule ne fait un dossier que pour un FAIT d'actualité : pas pour une théorie de l'invité, un livre, un récit
  // historique (catégorie RUMEUR ou « actuel » faux) ; et jamais deux dossiers tirés du même épisode
  const radioOk = (g) => g.note?.actuel !== false && !perime(g) && g.note?.categorie !== "RUMEUR";
  const epVus = new Set(), episode = (g) => g.items[0]?.url || g.items[0]?.source || "";
  const prendreRadio = (g) => { if (!radioOk(g) || epVus.has(episode(g))) return false; epVus.add(episode(g)); return true; };
  const resCands = solides.filter((g) => radioSeule(g) && radioOk(g)
    && Number(g.note.choc) >= Number(process.env.WARROOM_SEUIL_RADIO || 7) && interet(g) >= 7).sort((a, b) => score(b) - score(a)).slice(0, 8);
  const reserve = (resCands.length > 1 ? await fusionner(resCands) : resCands)
    .filter((g) => !uniques.some((u) => memeSujet(u, g) && !radioSeule(u))).slice(0, maxRadio);
  let nRadio = 0;
  const pris = uniques.filter((g) => g.impose || !radioSeule(g) || (nRadio < maxRadio && prendreRadio(g) && ++nRadio)).filter((g) => g.impose || enFrance(g) || nMonde++ < maxMonde);
  const radioDeja = pris.filter(radioSeule);
  const ajout = reserve.filter((g) => !radioDeja.some((r) => memeSujet(r, g))).slice(0, Math.max(0, maxRadio - radioDeja.length) * 3)
    .filter(prendreRadio).slice(0, Math.max(0, maxRadio - radioDeja.length));
  const base = pris.filter((g) => !radioSeule(g)).slice(0, Math.max(0, MAX_DOSSIERS + 6 - radioDeja.length - ajout.length));
  const tries = [...base, ...radioDeja, ...ajout].sort((a, b) => (b.impose ? 1 : 0) - (a.impose ? 1 : 0) || score(b) - score(a)).slice(0, MAX_DOSSIERS + 6);
  // les places gardées aux émissions sont ESSAYÉES pour de vrai : placées avant les sujets de secours (sinon, classées en fin de liste
  // à cause du bonus de sources, elles n'étaient jamais écrites dès que les premiers dossiers suffisaient)
  const rad = tries.filter(radioSeule), autres = tries.filter((g) => !radioSeule(g)), avant = Math.max(0, MAX_DOSSIERS - rad.length);
  // QUALITÉ : au plus WARROOM_MAX_FAITS_DIVERS (3) faits divers / insolites parmi les dossiers écrits — le public vient pour la
  // politique, l'argent, le pouvoir ; les autres passent en toute dernière réserve (écrits seulement s'il manque des dossiers)
  const { gardes: fdGardes, ecartes: fdEcartes } = plafonnerFaitsDivers([...autres.slice(0, avant), ...rad, ...autres.slice(avant)],
    Math.max(0, Number(process.env.WARROOM_MAX_FAITS_DIVERS ?? 2)));
  const retenus = [...fdGardes, ...fdEcartes];
  if (fdEcartes.length) log(`  ${fdEcartes.length} fait(s) divers au-delà du plafond → dernière réserve : ${fdEcartes.slice(0, 5).map((g) => String(g.note?.evenement || g.items[0]?.titre || "").slice(0, 50)).join(" ; ")}`);
  const nR = retenus.filter(radioSeule).length;
  if (nR) log(`  📻 ${nR} sujet(s) venu(s) uniquement des radios / émissions retenu(s), annoncé(s) comme non confirmé(s)`);
  // diagnostic : ce que devient chaque passage d'émission assez chaud (pour comprendre une édition sans dossier radio)
  const urls = (g) => new Set(g.items.map((x) => x.url || x.titre));
  const dedans = (liste, g) => { const u = urls(g); return liste.some((r) => r.items.some((x) => u.has(x.url || x.titre))); };
  for (const g of chaudesRadio.slice(0, 6)) {
    const pourquoi = dedans(retenus.filter(radioSeule), g) ? "retenu"
      : g.note?.categorie === "RUMEUR" ? "écarté : classé RUMEUR (théorie, récit, info invérifiable)"
      : !solides.includes(g) ? "écarté : titre fourre-tout ou sujet tabou"
      : uniques.some((u) => !radioSeule(u) && memeSujet(u, g)) || dedans(retenus.filter((r) => !radioSeule(r)), g) ? "déjà traité par la presse (le dossier presse le couvre)"
      : "écarté : même émission qu'un autre sujet retenu, ou places émissions déjà prises";
    log(`    📻 « ${String(g.note?.evenement || g.items[0]?.titre || "").slice(0, 90)} » (${g.items[0]?.source || "?"}, ${g.note?.choc}/10) → ${pourquoi}`);
  }   // quelques réserves si un dossier ne tient pas
  log(GOLFE ? `  ${retenus.filter(enFrance).length} sujets dans les pays du Golfe, ${retenus.filter((g) => !enFrance(g)).length} internationaux qui touchent le Golfe`
    : `  ${retenus.filter(enFrance).length} sujets France, ${retenus.filter((g) => !enFrance(g)).length} internationaux qui concernent la France`);
  log(`${solides.length} sujets solides (≥ 2 sources ou source officielle), ${retenus.length} assez choc retenus`);
  // ÉCRITURE EN PARALLÈLE : WARROOM_VOIES dossiers à la fois (3 par défaut), répartis entre fournisseurs (Gemini / Groq) ;
  // un modèle saturé est mis en pause pour toutes les voies, qui passent alors au modèle suivant. L'ordre des dossiers est conservé.
  const VOIES = Math.max(1, Number(process.env.WARROOM_VOIES || 3));
  const ecrits = new Map();
  let suivant = 0, ok = 0, nUnique = 0;
  // plafond facultatif de dossiers d'une seule source (WARROOM_MAX_UNIQUE) ; par défaut aucun, comme l'édition française
  const MAX_UNIQUE = Number(process.env.WARROOM_MAX_UNIQUE || (SUJETS ? 1e9 : 2));
  async function voie(v) {
    while (suivant < retenus.length && ok < MAX_DOSSIERS && reste() > (GOLFE ? 20 : 8) * 60e3) {   // Golfe : 20 min gardées pour habillage + traduction + YouTube
      const i = suivant++, g = retenus[i];
      await enrichir(g);
      if (!SUICIDE_OK && sujetAutolyse(g)) { log(`  ✗ ${g.items[0].titre.slice(0, 80)} : suicide ou automutilation → jamais dans le live`); continue; }
      if (g.nb_sources === 1 && !g.officiel && nUnique >= MAX_UNIQUE) { log(`  ✗ ${g.items[0].titre.slice(0, 80)} : déjà ${MAX_UNIQUE} dossiers d'une seule source → réserve suivante`); continue; }
      try {
        const d = await ecrireDossier(g, i, v);
        // suicide : le fait vérifié reste ; une phrase ou un fait clé qui en décrit le MOYEN est retiré (voir d) plus haut)
        { const sans = (x) => !detailAutolyse(x); const av = d.texte;
          d.texte = phrases(d.texte).filter(sans).join(" "); d.faits = (d.faits || []).filter(sans);
          if (d.texte !== av) log(`    phrase(s) décrivant le moyen d'un suicide retirée(s) : ${d.titre}`); }
        if (GOLFE) { const tb = await tabouGolfe(d); if (tb) { log(`  ✗ ${d.titre} : ${tb} → écarté (jamais contre le Golfe)`); continue; } }
        if (ok >= MAX_DOSSIERS) break;
        // sujet à lire pour une vidéo (4 à 7 min) : un texte d'une minute n'en fait pas une → sujet suivant
        if (SUJETS && d.texte.split(/\s+/).length < Number(process.env.WARROOM_SUJET_MIN_MOTS || 300)) {
          log(`  ✗ ${d.titre} : trop court pour une vidéo (${d.texte.split(/\s+/).length} mots, sources trop maigres) → sujet suivant`); continue; }
        if (d.unique) nUnique++;
        ok++; ecrits.set(i, d); log(`  ✓ [${d.categorie}] ${d.titre} (${d.texte.split(/\s+/).length} mots, ${g.nb_sources} sources)`);
      } catch (e) {
        log(`  ✗ ${g.items[0].titre.slice(0, 80)} : ${e.message}`);
        // pas de petit modèle de repli : un dossier non écrit faute de GRAND modèle disponible est signalé (relance plus tard)
        if (/grand modèle|IA indisponible|surcharg|quota|épuis|503|429|aucun .*modèle/i.test(String(e.message))) alerte("IA de qualité saturée ou quotas épuisés : des dossiers n'ont pas pu être écrits — relance plus tard (pas de texte médiocre livré)");
      }
    }
  }
  await Promise.all(Array.from({ length: VOIES }, (_, v) => voie(v)));
  let dossiers = [...ecrits.entries()].sort((a, b) => a[0] - b[0]).map(([, d]) => d);
  // vérification des faits manquée (IA saturée) : nouvel essai, un par un ; toujours impossible → dossier retiré (jamais de texte non vérifié)
  for (const d of dossiers.filter((x) => x.aVerifier)) {
    const v = await verifierFaits(d.texte, d._src, 0, d._victimes);
    if (!v.ok) log(`  ✗ ${d.titre} : faits non vérifiables (IA indisponible) → dossier retiré`);
    else if (maigre(v)) log(`  ✗ ${d.titre} : trop peu de faits prouvés → dossier retiré`);
    else { d.texte = d._seule ? `Précision importante : cette information n'est rapportée que par ${listeNoms(d._seule)}, aucune autre rédaction ne la confirme à ce stade. ${v.texte}` : v.texte; d.aVerifier = false; }
  }
  dossiers = dossiers.filter((d) => !d.aVerifier && d.texte.split(/\s+/).length >= 100);
  if (!dossiers.length) throw new Error("aucun dossier assez solide aujourd'hui (sources ou IA indisponibles) : relance plus tard");
  await relire(dossiers);
  await analyseStrategique(dossiers);
  await enFeu(dossiers);
  for (const d of dossiers) d.texte = sansRemplissage(d.texte);
  sansTics(dossiers);
  const hab = await habiller(dossiers);
  // relecture de la langue de l'habillage (ouverture, transitions, clôture) : mêmes règles, sans recherche de doublons
  const pseudo = [{ titre: "OUVERTURE", texte: hab.ouverture, sources: [] }, ...hab.transitions.map((x, i) => ({ titre: `TRANSITION ${i}`, texte: x, sources: [] })), { titre: "CLÔTURE", texte: hab.cloture, sources: [] }];
  await relire(pseudo.filter((x) => x.texte), { doublons: false });
  hab.ouverture = pseudo[0].texte; hab.transitions = pseudo.slice(1, -1).map((x) => x.texte); hab.cloture = pseudo[pseudo.length - 1].texte;
  // un seul « Le NON du jour » (le premier) : un second est retiré avec la phrase qui le porte
  // la signature collée à la phrase d'avant (point manquant) n'était pas reconnue → un 2e « NON du jour » de repli : point remis
  hab.cloture = reparerSignature(hab.cloture || "", [ED.signature]).texte;
  { let vu = false; hab.cloture = phrases(hab.cloture || "").filter((p) => { if (!SIGN.test(p)) return true; if (vu) return false; vu = true; return true; }).join(" "); }
  // la relecture peut avoir vidé ou raccourci l'ouverture / la clôture : jamais de partie vide au prompteur
  // ⏱ LES 90 PREMIÈRES SECONDES (01/01/2027) : l'accueil et la feuille de route passent APRÈS le dossier 1 (avant : ils tombaient vers
  // 0:40, là où les deux tiers du public partent). Un seul dossier : accueil à la fin de l'ouverture, comme avant.
  hab.ouverture = sansInstallation(hab.ouverture);
  hab.accueilApres = hab.ordre.length >= 2;
  if (!hab.accueilApres) hab.ouverture = `${hab.ouverture} ${ED.accueil}`.trim();
  else hab.transitions[hab.ordre.length] = ED.accueil;      // case en plus : traduite comme le reste (Golfe), posée avant le dossier 2 plus bas
  hab.ouverture = await citationOuverture(hab.ouverture, dossiers[0]);
  if (hab.ouverture.split(/\s+/).length < 40) hab.ouverture = `Ce soir : ${[...new Set(hab.ordre.map((d) => d.titre.replace(/[.…]+$/, "")))].slice(0, 4).join(" ; ")}. Et un dernier dossier, gardé pour la fin. ${hab.ouverture}`.replace(/\s{2,}/g, " ").trim();
  if (String(hab.cloture || "").split(/\s+/).filter(Boolean).length < 12) hab.cloture = `${hab.cloture || ""} Voilà pour ce tour de la War Room. Les faits sont sourcés, les avis sont assumés : à vous de juger. Et vous, quel dossier de ce soir vous a le plus révolté ? À très vite pour le prochain live.`.replace(/\s{2,}/g, " ").trim();
  // la vérification (IA surchargée) peut avoir retiré la phrase signature : jamais de clôture sans elle
  if (!phrases(hab.cloture || "").some((p) => SIGN.test(p))) {
    const bombe = String(hab.ordre[hab.ordre.length - 1]?.titre || "").replace(/[.…]+$/, "");
    const sig = GOLFE ? `La position du jour : sur « ${bombe} », les faits sont sourcés, les versions officielles se contredisent, et le public a droit à la vérité entière, pas à un communiqué.`
      : `Le NON du jour : NON à l'opacité sur « ${bombe} » : les faits sont sourcés, les versions officielles se contredisent, et vous avez droit à la vérité entière.`;
    const ps = phrases(hab.cloture || ""), q = ps.length && /\?\s*$/.test(ps[ps.length - 1]) ? ps.pop() : "";
    hab.cloture = [...ps, sig, q].filter(Boolean).join(" ");
    log(`  clôture : « ${ED.signature} » retirée par la vérification → phrase de repli sur le dernier dossier`);
    alerte(`« ${ED.signature} » de repli (la vraie a été retirée par la vérification)`);
  }
  if (GOLFE) {
    log("Traduction en arabe standard (fusha)…");
    const T = [hab.ouverture, hab.cloture, ...hab.transitions, ...hab.ordre.flatMap((d) => [d.texte, d.titre, d.lieu || "", d.chiffre?.libelle || "", ...(d.faits || [])])];
    const A = await traduireAr(T);
    if (TR_RATES) alerte(`${TR_RATES} texte(s) de la traduction arabe à relire (voir le journal)`);
    let k = 0;
    const SIG_AR = /\s*خلاصة القول اليوم\s*[:：،,]?\s*/g;
    const sansSig = (x) => String(x || "").replace(SIG_AR, " ").replace(/\s{2,}/g, " ").trim();
    hab.ouverture = sansSig(A[k++]); hab.cloture = A[k++]; hab.transitions = hab.transitions.map(() => sansSig(A[k++]));
    if (!/خلاصة القول اليوم/.test(hab.cloture || "")) log("  ⚠ clôture : « خلاصة القول اليوم » absent de la traduction (à dire à l'antenne)");
    const finSig = (hab.cloture || "").search(/خلاصة القول اليوم/);
    if (finSig >= 0) hab.cloture = hab.cloture.slice(0, finSig) + "خلاصة القول اليوم:" + sansSig(hab.cloture.slice(finSig)).replace(/^/, " ");
    for (const d of hab.ordre) {
      d.texte_fr = d.texte; d.texte = sansSig(A[k++]); d.titre_fr = d.titre; d.titre = A[k++]; d.lieu = A[k++] || d.lieu;
      const lib = A[k++]; if (d.chiffre) d.chiffre = { ...d.chiffre, libelle: lib || d.chiffre.libelle };
      d.faits = (d.faits || []).map(() => A[k++]);
      d.categorie_ar = CAT_AR[d.categorie] || d.categorie;
    }
    await relireAr(hab.ordre);
    // plus aucune lettre latine dans ce qui est lu ou affiché à l'antenne (le youtube.txt garde « Gulf Think-Tank » et les mots-clés)
    { const champs = [hab.ouverture, hab.cloture, ...hab.transitions, ...hab.ordre.flatMap((d) => [d.texte, d.titre, d.lieu || "", d.chiffre?.libelle || "", ...(d.faits || [])])];
      const R = await arabiser(champs); let q = 0;
      hab.ouverture = R[q++]; hab.cloture = R[q++]; hab.transitions = hab.transitions.map(() => R[q++]);
      for (const d of hab.ordre) { d.texte = R[q++]; d.titre = R[q++]; const l = R[q++]; if (d.lieu) d.lieu = l; const c = R[q++]; if (d.chiffre) d.chiffre = { ...d.chiffre, libelle: c }; d.faits = (d.faits || []).map(() => R[q++]); } }
  }
  if (!GOLFE && !SUJETS) {
    const T = hab.ordre.filter((d) => d !== hab.reserve).map((d) => d.titre);
    if (!hab.accueilApres) hab.ouverture = feuilleDeRoute(hab.ouverture, T);
    else hab.transitions[hab.ordre.length] = feuilleDeRoute(hab.transitions[hab.ordre.length] || ED.accueil, T.slice(1));   // route des dossiers QUI RESTENT
  }
  { const ko = defauts90s(`${hab.ouverture} ${hab.ordre[0]?.texte || ""}`, GOLFE ? "ar" : "fr", WPM);
    log(`  ⏱ 90 premières secondes : ${ko.length ? ko.join(" · ") : "conformes ✅"}`); }
  const { ordre, ouverture, transitions, cloture, vague: dVague = null, reserve: dReserve = null } = hab;
  if (ordre.length < Math.min(5, MAX_DOSSIERS)) alerte(`seulement ${ordre.length} dossier(s)`);
  // minutage (débit de lecture) + prompteur avec repères
  let t = 0;
  const P = [`WAR ROOM${GOLFE ? " GOLFE" : ""} — ${new Date().toLocaleDateString(GOLFE ? "ar" : "fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}`, "", GOLFE ? "▶ OUVERTURE" : MARQUE_DEBUT_CAMERA, "", ouverture, ""];
  const segs = [{ type: "ouverture", t0: 0, t1: (t += duree(ouverture)) }];
  // l'ouverture reprend souvent MOT POUR MOT la 1re phrase du dossier 1 : elle n'est pas lue deux fois d'affilée
  if (ordre[0]?.texte) {
    const mts = (x) => plat(x).split(" ").filter((w) => w.length > 3);
    const [p1, ...rest] = ordre[0].texte.split(/(?<=[.!?…])\s+/);
    const o = new Set(mts(ouverture)), m1 = mts(p1);
    if (rest.length >= 3 && m1.length >= 6 && m1.filter((w) => o.has(w)).length >= m1.length * 0.75) { ordre[0].texte = rest.join(" "); log("  ouverture : 1re phrase du dossier 1 identique → pas lue deux fois"); }
  }
  // le choc d'abord, l'avertissement « source unique » juste après, jamais deux fois le même fait (voir qualite.mjs) ;
  // la transition est mise à part : le texte du dossier seul sert aux Shorts et aux reportages (decoupe.mjs)
  try { precedentsUniques(ordre); } catch (e) { console.log(`   ! précédents : ${String(e.message).slice(0, 80)}`); }
  const transIntro = ordre.map((d, i) => {
    const base = assemblerDossier("", d.texte), full = assemblerDossier(transitions[i], d.texte);
    d.texte = base;
    const tr = full.endsWith(base) ? full.slice(0, full.length - base.length).trim() : "";
    return i === 1 && hab.accueilApres ? `${transitions[ordre.length] || ""} ${tr}`.trim() : tr;    // accueil + route après le dossier 1
  });
  // LE LIVE PENSÉ POUR ÊTRE RECOUPÉ : passages 🎬 SHORT et 📼 VIDÉO marqués au prompteur (à lire mot pour mot) + decoupe.json
  let DECOUPE = { shorts: [], videos: [] };
  // 🔥 Shorts, débuts de vidéos et ouvertures de dossiers : notés, réécrits s'ils sont mous, jugés fidèles ; échec → textes d'avant remis
  const passagesForts = async (choixD) => {
    const sauve = ordre.map((d) => d.texte), c0 = JSON.stringify(choixD);
    try { await renforcerPassages(ordre, choixD, { ia, golfe: GOLFE, sujets: SUJETS, log }); }
    catch (e) { log(`  passages forts ignorés (${String(e.message).slice(0, 80)})`); ordre.forEach((d, i) => { d.texte = sauve[i]; }); if (choixD) Object.assign(choixD, JSON.parse(c0)); }
  };
  if (SUJETS && reste() > 4 * 60e3) await passagesForts(null);
  if (!SUJETS) try {
    // une info d'une SEULE source n'est jamais découpée (un Short qui dit « personne ne le confirme » ne marche pas, et circule seul)
    const choixD = await choisirDecoupe(ordre.map((d) => ({ titre: d.titre, texte: d.unique ? "" : d.texte })), { ia, golfe: GOLFE, chaine: ED.chaine, log });
    if (reste() > 4 * 60e3) await passagesForts(choixD);
    DECOUPE = marquerDecoupe(ordre, choixD);
    log(`Découpage préparé : ${DECOUPE.shorts.length} short(s), ${DECOUPE.videos.length} vidéo(s) marqués au prompteur`);
  } catch (e) { log(`  découpage Shorts/vidéos impossible (${String(e.message).slice(0, 80)}) → live sans passages marqués`); }
  // 📊 SONDAGES (26/12/2026) : une ligne « ▶ 📊 » au début de chaque dossier → l'appli Prompteur publie le vrai sondage YouTube
  // dans le chat pendant tout le dossier (voir sondages.mjs). Le Journal du NON seulement ; jamais bloquant.
  let SONDAGES = ordre.map(() => null);
  if (!SUJETS && !GOLFE) try { SONDAGES = await preparerSondages(ordre.map((d) => ({ titre: d.titre, texte: sansMarques(d.texte) })), ia, { log }); }
  catch (e) { log(`  sondages impossibles (${String(e.message).slice(0, 80)}) → live sans sondage`); }
  // RÉTENTION : plusieurs écrans par dossier (un changement toutes les 60 à 90 s) — voir ecrans-dossier.mjs
  let ecranLibre = 1;
  ordre.forEach((d, i) => {
    const tx = transIntro[i] ? `${transIntro[i]} ${d.texte}` : d.texte;
    const t0 = t; t += duree(sansMarques(tx));
    const bloc = blocDossier({ i: i + 1, total: ordre.length, categorie: GOLFE ? d.categorie_ar : d.categorie, titre: d.titre, texte: tx,
      faits: d.faits, t0, wpm: WPM, ecran0: ecranLibre, golfe: GOLFE, mmss });
    ecranLibre = bloc.prochain;
    if (!SUJETS && dVague && d === dVague) P.push(GOLFE ? "▶ 🌊 الموجة الثانية : أقوى ملف في النصف الثاني — ارفع النبرة" : "▶ 🌊 2e VAGUE : le gros dossier de la 2e partie — monte le ton, c'est là que YouTube amène le plus de monde", "");
    if (!SUJETS && dReserve && d === dReserve) P.push(GOLFE ? "▶ 🔋 ملف احتياطي : اقرأه فقط إذا كان عدد المشاهدين ما زال يرتفع، وإلا اضغط ⏭ للختام" : "▶ 🔋 RÉSERVE : lis ce dossier SEULEMENT si le nombre de spectateurs monte encore — sinon ⏭ vers la clôture", "");
    t = t0 + duree(sansMarques(bloc.texteLu));                   // minutage avec les relances d'écran
    segs.push({ type: "dossier", n: i + 1, t0, t1: t, ...d, ecrans: bloc.ecrans, texte: undefined, _src: undefined, _victimes: undefined, _seule: undefined, aVerifier: undefined });
    const lignes = bloc.lignes.map((l) => lignesPrompteur(l, GOLFE));
    P.push(...lignes);
  });
  const sondage = SONDAGES.find(Boolean);   // un seul pour tout le live, sous le tout premier repère du script
  if (sondage) P.splice(P.findIndex((l) => String(l).startsWith("▶")) + 1, 0, ligneSondage(sondage));
  if (SUJETS) {   // un fichier par sujet, à lire tel quel (texte arabe seul en haut ; la version française en bas, pour toi)
    mkdirSync(`${OUT}/sujets`, { recursive: true });
    ordre.forEach((d, i) => {
      const lu = sansMarques(d.texte);
      writeFileSync(`${OUT}/sujets/sujet-${i + 1}.txt`, [d.titre, "", lu, "", "", "────────── NE PAS LIRE — pour toi ──────────",
        `≈ ${Math.max(1, Math.round(lu.split(/\s+/).length / WPM))} min de lecture · ${d.lieu || ""}`, "", d.titre_fr || "", "", sansMarques(d.texte_fr || ""), "",
        "Sources :", ...d.sources.map((x) => `- ${x.nom}${x.url ? ` — ${x.url}` : ""}`)].join("\n"));
    });
    log(`Sujets du jour : ${ordre.length} texte(s) à lire → ${OUT}/sujets/`);
  }
  segs.push({ type: "cloture", t0: t, t1: (t += duree(cloture)) });
  P.push(`▶ CLÔTURE · ${mmss(segs[segs.length - 1].t0)}`, "", cloture, "");
  const spec = { version: 1, lang: GOLFE ? "ar" : "fr", edition: GOLFE ? "golfe" : "france", date: new Date().toISOString(), wpm: WPM, duree: t, segments: segs, ticker: ordre.map((d) => d.titre) };
  const tete = () => ALERTES.length ? [`⚠ ÉDITION INCOMPLÈTE (IA surchargée ou temps épuisé) — relance conseillée plus tard :`, ...ALERTES.map((x) => `  • ${x}`), "(ces lignes ne sont pas à lire à l'antenne)", ""] : [];
  // ✅ CONFORMITÉ FINALE (27/12/2026, sans IA) : invitations « d'ado » et rappels « pour ceux qui arrivent » retirés phrase par
  //    phrase — dans le prompteur ET dans la découpe (Shorts / vidéos identiques à ce que tu lis)
  { let nConf = 0;
    for (let i = 1; i < P.length; i++) { const [x, c] = conforme(P[i]); P[i] = x; nConf += c; }
    for (const x of DECOUPE.shorts || []) { const [t, c] = conforme(x.texte); x.texte = t; nConf += c; }
    for (const x of DECOUPE.videos || []) for (const k of ["texte", "debut", "fin"]) { const [t, c] = conforme(x[k]); if (t) x[k] = t; nConf += c; }
    if (nConf) log(`  conformité : ${nConf} phrase(s) retirée(s) ou raccourcie(s) (invitation d'ado / « ceux qui arrivent »)`); }
  writeFileSync(`${OUT}/prompteur.txt`, [P[0], "", ...tete(), ...P.slice(2)].join("\n"));
  writeFileSync(`${OUT}/decoupe.json`, JSON.stringify({ version: 1, edition: GOLFE ? "golfe" : "france", lang: GOLFE ? "ar" : "fr",
    run: { depot: process.env.GITHUB_REPOSITORY || "", id: process.env.GITHUB_RUN_ID || "" },      // coût du script → ce live
    date: new Date().toISOString(), chaine: ED.chaine, ...DECOUPE,
    // 📑 CHAPITRES DU REPLAY (23/12/2026) : le début lu de chaque dossier, retrouvé dans ta voix après le live (depuis-script.mjs)
    // → chapitres horodatés ajoutés à la description du replay (liveYOUTUBE-AUTO). Titre = titre du dossier (mots-clés de recherche).
    chapitres: SUJETS ? [] : ordre.map((d) => ({ titre: String(d.titre || "").replace(/[«»"]/g, "").trim().slice(0, 80),
      debut: sansMarques(d.texte || "").split(/\s+/).slice(0, 45).join(" ") })).filter((c) => c.titre && c.debut) }, null, 1));
  if (DECOUPE.shorts.length || DECOUPE.videos.length) writeFileSync(`${OUT}/decoupe.md`, [
    "# Ce qui sera découpé dans l'enregistrement du live", "",
    "Les passages ci-dessous sont marqués 🎬 / 📼 au prompteur : les lire MOT POUR MOT pour que le découpage automatique les retrouve.", "",
    ...DECOUPE.shorts.flatMap((x) => [`## 🎬 ${x.id} — ${x.titre}`, x.description, x.hashtags.join(" "), "", `> ${x.texte}`, ""]),
    ...DECOUPE.videos.flatMap((x) => [`## 📼 ${x.id} — ${x.titre}`, x.description, x.hashtags.join(" "), "", `Début : ${x.debut}`, "", `Fin : ${x.fin}`, ""]),
  ].join("\n"));
  if (!SUJETS) { let yt = await youtube((GOLFE ? ordre.map((d) => ({ ...d, titre: d.titre_fr || d.titre, texte: d.texte_fr || d.texte })) : ordre).map((d) => ({ ...d, texte: sansMarques(d.texte) })));
    if (GOLFE) {   // ligne par ligne : un seul gros texte revenait réduit au titre
      const L = yt.split("\n");
      const idx = L.map((x, i) => (x.trim() && !/^#/.test(x.trim()) ? i : -1)).filter((i) => i >= 0);
      const tr = await traduireAr(idx.map((i) => L[i]));
      idx.forEach((i, k) => { L[i] = tr[k] || L[i]; });
      yt = L.join("\n");
      // une ligne restée en français (IA épuisée) : jamais de youtube.txt à moitié français → version arabe de secours
      if (idx.some((i) => !/[\u0600-\u06FF]/.test(L[i]) && LATIN_RESTE(L[i]).length > 1)) {
        log("  ⚠ youtube.txt : traduction incomplète → version arabe de secours (titres arabes des dossiers)");
        yt = youtubeSecoursAr(ordre);
        alerte("youtube.txt : version arabe de secours (titres simples, à retoucher)");
      }
    }
    writeFileSync(`${OUT}/youtube.txt`, yt);
    try { await postCommunaute(ordre); } catch (e) { log(`  post Communauté non préparé (${String(e.message).slice(0, 100)}) — le reste continue`); } }
  writeFileSync(`${OUT}/warroom.json`, JSON.stringify(spec, null, 1));
  if (!GOLFE && !SUJETS) try { controleCharte(readFileSync(`${OUT}/prompteur.txt`, "utf8"), OUT); } catch (e) { log(`  contrôle charte ignoré (${String(e.message).slice(0, 80)})`); }
  writeFileSync(`${OUT}/sources.md`, ["# Sources — War Room du jour", "", ...ordre.flatMap((d, i) => [`## ${i + 1}. ${d.titre}`, ...d.sources.map((s) => `- ${s.nom}${s.url ? ` — ${s.url}` : ""}`), ""])].join("\n"));
  if (ALERTES.length) {   // youtube.txt peut ajouter une alerte : le prompteur est réécrit avec la liste complète
    writeFileSync(`${OUT}/prompteur.txt`, [P[0], "", ...tete(), ...P.slice(2)].join("\n"));
    console.log(`::warning::ÉDITION INCOMPLÈTE — relance conseillée plus tard : ${ALERTES.join(" ; ")}`);
    if (process.env.GITHUB_STEP_SUMMARY) try { appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## ⚠ Édition incomplète — relance conseillée plus tard\n\n${ALERTES.map((x) => `- ${x}`).join("\n")}\n`); } catch {}
  }
  log(`\nWar Room prête : ${ordre.length} dossiers, ≈ ${Math.round(t / 60)} min de lecture (${WPM} mots/min). Sources : ${JSON.stringify(etat)}`);
  // ÉDITION REFUSÉE (12/12/2026 : « pas de résultat médiocre fait avec des modèles de repli ; dis-le-moi et je relance demain ») :
  // une édition dégradée n'est PAS publiée — sinon elle devient la « dernière War Room » et l'après-live découperait le live
  // d'après elle. Le job s'arrête en erreur avec la raison ; WARROOM_PUBLIER_INCOMPLET=1 pour publier quand même.
  const DUREE_MIN = Number(process.env.WARROOM_DUREE_MIN || (GOLFE ? 20 : 40));
  const graves = [
    // (23/12/2026) « Le NON du jour de repli » n'est PAS une édition dégradée (phrase de clôture recalée sur le dernier dossier) :
    // seul un MODÈLE de repli l'est — un run de 40 min avait été jeté pour cette seule phrase
    ...ALERTES.filter((x) => /non vérifiables|saturée|quotas|modèle de repli|seulement \d+ dossier/.test(x)),
    // 23/12/2026 : un run à 6 dossiers DEMANDÉS (≈ 23 min) a été jeté après 30 min et 1,66 $ — la durée suit le nombre de
    // dossiers que TU choisis : elle ne refuse l'édition que s'il manque des dossiers (IA ou sources), jamais si tu en as eu autant
    // que demandé (simple avertissement, avec le nombre conseillé pour ~60 min)
    ...(!SUJETS && t < DUREE_MIN * 60 && ordre.length < MAX_DOSSIERS ? [`live trop court : ≈ ${Math.round(t / 60)} min (minimum ${DUREE_MIN} min) — seulement ${ordre.length} dossier(s) écrit(s) sur ${MAX_DOSSIERS} demandés`] : []),
    ...(SUJETS && !ordre.length ? ["aucun sujet assez solide"] : []),
  ];
  if (!SUJETS && !graves.length && t < DUREE_MIN * 60) {
    const conseil = Math.min(15, Math.ceil(ordre.length * (60 * 60) / Math.max(t, 1)));
    const m = `Live de ≈ ${Math.round(t / 60)} min avec les ${ordre.length} dossiers demandés — publié quand même ; pour ≈ 60 min, mets « Nombre de dossiers » à ${conseil}.`;
    console.log(`::warning::${m}`);
    if (process.env.GITHUB_STEP_SUMMARY) try { appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## ⚠ ${m}\n`); } catch {}
  }
  if (graves.length && String(process.env.WARROOM_PUBLIER_INCOMPLET || "").trim() !== "1") {
    // la cause dite telle qu'elle est : « quotas » seulement si l'IA a vraiment saturé pendant CE run
    const cause = ALERTES.some((x) => /saturée|quotas/.test(x)) ? "IA saturée ou quotas épuisés pendant ce run → relance plus tard"
      : "sources trop maigres aujourd'hui ou contrôle des faits trop sévère sur ces sujets → relance avec plus de dossiers ou un sujet imposé";
    const msg = `War Room NON PUBLIÉE (qualité insuffisante) : ${graves.join(" ; ")}. Cause : ${cause}. Le script refusé est gardé dans l'artefact « warroom-refusee » du run.`;
    writeFileSync(`${OUT}/REFUSEE.md`, `# ${msg}\n`);
    if (process.env.GITHUB_STEP_SUMMARY) try { appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## ⛔ ${msg}\n`); } catch {}
    console.log(`::error::${msg}`);
    process.exit(1);
  }
}

if (process.argv[1] && process.argv[1].endsWith("ecrire.mjs")) await main().catch((e) => { console.log(`::error::${e.message}`); process.exit(1); });
