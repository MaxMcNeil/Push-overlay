// scripts/warroom/complot.mjs — 🕵 LE DOSSIER « CE QUI CIRCULE » (théorie virale du moment), un par War Room française.
//
// Pourquoi : les théories qui circulent (mort « suspecte », dossier « caché », élites…) attirent un public énorme. La War Room
// classique les écarte (sources non crédibles, faits anciens) : ce module les traite À PART, en un dossier encadré.
//
// D'où elles viennent : des sites de VÉRIFICATION (CheckNews, 20 Minutes Fake Off, Les Surligneurs, Snopes, Full Fact, Lead Stories…)
// — flux testés depuis un runner GitHub le 05/12/2026 (AFP Factuel : 403, PolitiFact : 404 → retirés).
// C'est le meilleur radar des rumeurs virales, et leur article contient À LA FOIS la théorie (ce qui circule, qui la diffuse) et la
// vérification. Aucun site complotiste n'est lu ni cité comme source.
//
// À l'antenne (règle « live complot » de la chaîne) : la VOIX raconte la théorie telle qu'elle circule, attribuée (« selon ce qui
// circule », « d'après ces publications »), sans démonter chaque phrase ; une seule phrase d'encadrement au début. Les VÉRIFICATIONS
// sont à l'ÉCRAN (faits clés « FAUX : … / NON PROUVÉ : … ») sous le tampon « CE QUI CIRCULE · VÉRIFIÉ ».
//
// Jamais : une théorie qui désigne un peuple, une religion ou une origine comme coupable ; un « remède » ou un conseil de santé
// dangereux ; une personne privée ; un enfant ; un suicide. Dans le doute : pas de dossier complot ce jour-là (le live n'en souffre pas).
import { sansMiseEnForme, titreCourt, titreValide } from "./hygiene.mjs";

export const FLUX_VERIF = [
  ["https://www.liberation.fr/arc/outboundfeeds/rss/category/checknews/?outputType=xml", "Libération CheckNews", "fr"],
  ["https://observers.france24.com/fr/rss", "Les Observateurs (France 24)", "fr"],
  ["https://www.20minutes.fr/feeds/rss-fake-off.xml", "20 Minutes Fake Off", "fr"],
  ["https://www.lessurligneurs.eu/feed/", "Les Surligneurs", "fr"],
  ["https://www.snopes.com/feed/", "Snopes", "en"],
  ["https://fullfact.org/feed/", "Full Fact", "en"],
  ["https://leadstories.com/atom.xml", "Lead Stories", "en"],
];

// ---------------------------------------------------------------- garde-fous SANS IA (testés : complot.test.mjs)
// une théorie qui accuse un PEUPLE, une RELIGION, une ORIGINE → jamais (même racontée « telle qu'elle circule »)
const GROUPES = /\b(juifs?|juives?|judaïsme|sionistes?|lobby juif|musulmans?|islam(?:istes?)?\b.{0,40}\b(?:complot|derrière|plan)|chrétiens?.{0,40}\b(?:complot|derrière)|franc-?maçons?|illuminati|reptiliens?|noirs|arabes|roms|grand remplacement|rothschild|soros)\b/i;
// santé : un « remède », un traitement à arrêter, un vaccin « mortel » → jamais (danger réel pour qui y croit)
const SANTE = /\b(vaccins?|remède|guéri[rt]|traitement|chimio|cancer|ivermectine|hydroxychloroquine|eau de javel|dioxyde de chlore|mms|jeûne|arrêter (?:son|vos|votre) traitement)\b/i;
const SENSIBLE = /\b(suicid|enfant|fillette|garçonnet|bébé|mineur|pédo)/i;
export function sujetInterdit(texte) {
  const t = String(texte || "");
  if (GROUPES.test(t)) return "désigne un peuple, une religion ou une origine";
  if (SANTE.test(t)) return "santé / remède (danger pour qui y croit)";
  if (SENSIBLE.test(t)) return "suicide ou enfant";
  return "";
}
const VERDICT = /^(FAUX|VRAI|NON PROUVÉ|TROMPEUR|INVÉRIFIABLE|SORTI DE SON CONTEXTE|DÉTOURNÉ)\s*:\s*\S/i;
export function verificationsPropres(liste) {
  return (Array.isArray(liste) ? liste : []).map((x) => String(x || "").replace(/\s+/g, " ").trim())
    .map((x) => x.replace(/^(non prouv[ée]|faux|vrai|trompeur|invérifiable)\s*[:—–-]\s*/i, (m, v) => `${v.toUpperCase().replace("NON PROUVE", "NON PROUVÉ")} : `))
    .filter((x) => VERDICT.test(x) && x.length <= 90).slice(0, 4);
}
export const ENCADREMENT = "Dossier spécial, ce qui circule : ce qui suit se partage massivement sur les réseaux, ce n'est pas un fait établi. Je vous raconte la théorie telle qu'elle circule, les vérifications s'affichent à l'écran.";

// ---------------------------------------------------------------- collecte (flux RSS / Atom des vérificateurs)
const deshtml = (s) => String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
  .replace(/&#0?39;|&apos;|&#8217;/g, "’").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;|&#160;/g, " ").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const champ = (bloc, nom) => (bloc.match(new RegExp(`<${nom}[^>]*>([\\s\\S]*?)</${nom}>`, "i")) || [])[1] || "";
export function lireFlux(xml, nom, langue) {
  const blocs = [...String(xml).matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].map((m) => m[0]);
  return blocs.map((b) => {
    const lien = deshtml(champ(b, "link")) || (b.match(/<link[^>]*href="([^"]+)"/i) || [])[1] || "";
    const date = deshtml(champ(b, "pubDate") || champ(b, "updated") || champ(b, "published") || champ(b, "dc:date"));
    return { titre: deshtml(champ(b, "title")).slice(0, 300), url: lien.trim(), date: isFinite(Date.parse(date)) ? new Date(date).toISOString() : "",
      resume: deshtml(champ(b, "description") || champ(b, "summary") || champ(b, "content")).slice(0, 700), source: nom, langue, origine: "verification" };
  }).filter((x) => x.titre && /^https?:/.test(x.url));
}
export async function collecterRumeurs({ jours = 10, log = console.log, fetchFn = fetch } = {}) {
  const out = [], bilan = [];
  await Promise.all(FLUX_VERIF.map(async ([url, nom, langue]) => {
    try {
      const r = await fetchFn(url, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36" }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) { bilan.push(`${nom} ✗${r.status}`); return; }
      const it = lireFlux(await r.text(), nom, langue).filter((x) => !x.date || Date.now() - Date.parse(x.date) < jours * 86400e3);
      out.push(...it); bilan.push(`${nom} ${it.length}`);
    } catch (e) { bilan.push(`${nom} ✗`); }
  }));
  log(`  🕵 vérificateurs : ${bilan.join(" · ")}`);
  const vus = new Set();
  return out.filter((x) => !vus.has(x.url) && vus.add(x.url)).sort((a, b) => Date.parse(b.date || 0) - Date.parse(a.date || 0));
}

// ---------------------------------------------------------------- choix + écriture
export async function dossierComplot({ ia, lire, log = console.log, items = null }) {
  const pool = (items || await collecterRumeurs({ log })).filter((x) => !sujetInterdit(`${x.titre} ${x.resume}`)).slice(0, 80);
  if (pool.length < 3) { log("  🕵 ce qui circule : trop peu de vérifications récentes lisibles → pas de dossier complot aujourd'hui"); return null; }
  const liste = pool.map((x, i) => `[${i}] (${x.source}, ${String(x.date).slice(0, 10)}) ${x.titre} — ${x.resume.slice(0, 160)}`).join("\n");
  const sel = await ia("Tu es rédacteur en chef d'une chaîne YouTube d'actualité choc française. Réponds en JSON valide.",
    `Voici des articles de sites de VÉRIFICATION. Chacun parle d'une rumeur ou d'une théorie qui circule. Choisis les 5 théories qui
attireraient le plus un public FRANÇAIS / EUROPÉEN fasciné par les « dossiers cachés » : géopolitique, morts jugées suspectes, pouvoir,
élites, services secrets, guerres, argent caché, documents « dissimulés », grandes affaires d'État. Elle doit être VIRALE en ce moment.
INTERDIT (ne choisis jamais) : une théorie qui accuse un peuple, une religion, une origine ou une minorité ; tout ce qui touche à la
santé, aux vaccins, aux remèdes ; une personne privée ; un enfant ; un suicide ; une simple photo truquée sans enjeu ; un sujet hors
d'Europe / d'Amérique du Nord / de Russie / du Moyen-Orient qui n'intéresse pas le public français.
Réponds : {"choix": [{"id": 0, "choc": 9, "theorie": "la théorie en une phrase"}]} (5 au plus, du plus fort au moins fort ; [] si aucune ne convient)

${liste}`, { maxTokens: 1200, fort: false, temperature: 0.2 }).catch((e) => { log(`  🕵 choix impossible (${String(e.message).slice(0, 80)})`); return null; });
  for (const c of (sel?.choix || []).filter((c) => pool[c?.id] && Number(c.choc) >= 7)) {
    const art = pool[c.id];
    if (sujetInterdit(c.theorie)) { log(`  🕵 « ${art.titre.slice(0, 70)} » écarté : ${sujetInterdit(c.theorie)}`); continue; }
    const corps = await lire(art.url);
    const source = `${art.titre}\n${art.resume}\n${corps}`.slice(0, 7000);
    if (corps.length < 500) { log(`  🕵 « ${art.titre.slice(0, 70)} » : article de vérification illisible → suivant`); continue; }
    const j = await ia(`Tu écris pour un live YouTube d'actualité choc (chaîne « Le Journal du NON »). Réponds en JSON valide.`,
      `DOSSIER « CE QUI CIRCULE ». La source ci-dessous est un article de VÉRIFICATION (${art.source}) sur une théorie virale.
TEXTE À LIRE (en français, 330 à 450 mots) : tu RACONTES LA THÉORIE TELLE QU'ELLE CIRCULE, comme un récit captivant : d'où elle part,
qui la partage, ce qu'elle affirme, les « coïncidences » sur lesquelles elle s'appuie, pourquoi elle fascine, et les questions qu'elle
pose. STYLE : la première phrase est le cœur choc de la théorie (qui, quoi) ; phrases courtes ; du CONCRET tiré de la source (dates,
noms, plateformes, nombre de vues ou de partages, extraits de la publication virale) — jamais de remplissage (« une histoire surprenante
se propage… ») ni de redite. Attribution : dis UNE fois par paragraphe d'où ça vient (« selon ce qui circule », « d'après cette
publication virale », « ses partisans affirment »), puis raconte au conditionnel ; jamais présenté comme un fait. Tu ne démontes PAS la théorie phrase par phrase dans la voix (les vérifications
sont à l'écran) ; tu ne dis jamais qu'elle est vraie. N'utilise QUE ce que contient la source : aucun nom, chiffre, date ou détail
inventé. Une personne nommée n'est jamais dite coupable. Pas de « nous / notre / nos », pas de « likez / abonnez-vous », pas de
« Bienvenue ». Termine par UNE question ouverte au public (« et vous, qu'est-ce qui vous dérange dans cette histoire ? »).
ÉCRAN : "verifications" = 3 ou 4 lignes de 12 mots max, chacune commençant par « FAUX : », « VRAI : », « NON PROUVÉ : »,
« TROMPEUR : » ou « SORTI DE SON CONTEXTE : », tirées de la vérification de la source ; "titre_ecran" = 3 à 7 mots qui NOMMENT l'objet
précis de la théorie (ex. « La transcription secrète Macron–Burnham », jamais un thème vague comme « Guerre en Ukraine »), sans accuser
personne ; "origine" = 2 à 4 mots, où elle circule (ex. « X et Telegram », « Facebook »), tel que le dit la source.
Réponds : {"titre_ecran": "…", "texte": "…", "verifications": ["FAUX : …", "…"], "origine": "…", "accroche_teaser": "12 mots max"}

SOURCE :
${source}`, { maxTokens: 3000, temperature: 0.55 }).catch((e) => { log(`  🕵 écriture impossible (${String(e.message).slice(0, 80)})`); return null; });
    if (!j?.texte) continue;
    let texte = sansMiseEnForme(String(j.texte)).replace(/\s+/g, " ").trim();
    const verifs = verificationsPropres(j.verifications);
    const pb = sujetInterdit(texte) || (/\b(nous|notre|nos)\b/i.test(texte) ? "« nous »" : "") || (/\b(likez|abonnez|partagez)\b/i.test(texte) ? "appel au like" : "")
      || (texte.split(/\s+/).length < 220 ? "trop court" : "") || (verifs.length < 2 ? "vérifications absentes" : "");
    if (pb) { log(`  🕵 « ${art.titre.slice(0, 70)} » : texte refusé (${pb}) → suivant`); continue; }
    let titre = String(j.titre_ecran || "").replace(/\s+/g, " ").trim();
    if (!titreValide(titre) || titre.length > 70) titre = titreCourt(titre || c.theorie, 7);
    log(`  🕵 ✓ ce qui circule : ${titre} (vérifié par ${art.source})`);
    return {
      categorie: "RUMEUR", choc: Number(c.choc) || 8, gravite: 3, titre, lieu: (String(j.origine || "").split(/\s+/).length <= 5 && j.origine ? String(j.origine) : "Réseaux sociaux").slice(0, 40), pays: "",
      faits: verifs, chiffre: null, texte: `${ENCADREMENT} ${texte}`, teaser: String(j.accroche_teaser || "").slice(0, 120),
      revendication: false, rumeur: true, unique: 0, complot: true,
      sources: [{ nom: `${art.source} (vérification)`, url: art.url }],
    };
  }
  log("  🕵 ce qui circule : aucune théorie assez forte et sans risque aujourd'hui → pas de dossier complot");
  return null;
}
