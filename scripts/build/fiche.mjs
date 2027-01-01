// FICHE YOUTUBE DE « BUILD VIDEO » (23/12/2026) : la vidéo montée part toute seule sur la bonne chaîne (langue de la voix :
// fr → Le Journal du NON, ar → Gulf Think-Tank) au meilleur créneau (liveYOUTUBE-AUTO, Publication automatique).
// Écrit « <vidéo>.fiche.txt » (Titre / Langue / Tags / Description) à côté de la vidéo dans la release « renders » :
//   • titre PROVOCANT et original (≤ 70 caractères, jamais « première »), description à valeur ajoutée + question ouverte,
//     tags dans la description (virgule latine) + hashtags ;
//   • CHAPITRES horodatés pour une vidéo longue (≥ 3 min) : les temps des cartes du montage (plan.json, même minutage que la
//     vidéo finale), titres réécrits pour la recherche YouTube ; jamais pour un Short (YouTube ne les affiche pas).
// Le référencement commun (villes, mots internes retirés, limites YouTube) est appliqué à l'envoi par liveYOUTUBE-AUTO.
// Usage : node scripts/build/fiche.mjs <video.mp4> <sortie.fiche.txt>
import { readFileSync, writeFileSync, existsSync } from "fs";
import { execFileSync } from "child_process";
import { providers, parseJson } from "../lib/llm.mjs";

const [video, sortie] = process.argv.slice(2);
const plan = existsSync("content/plan.json") ? JSON.parse(readFileSync("content/plan.json", "utf8")) : {};
const tr = existsSync("content/transcript.json") ? JSON.parse(readFileSync("content/transcript.json", "utf8")) : {};
const lang = String(tr.lang || plan.lang || "fr").startsWith("ar") ? "ar" : "fr";
let duree = 0, vertical = false;
try {
  const [w, h, d] = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration",
    "-of", "csv=p=0:s=,", video]).toString().split(/[\n,]/).filter(Boolean).map(Number);
  vertical = h > w; duree = d || 0;
} catch {}
const short = vertical && duree <= 180;
const texte = (tr.words || []).map((x) => x.w).join(" ").slice(0, 12000);
// 💥 collage choc ajouté au tout début : les cartes du montage commencent d'autant plus tard
const avance = existsSync("content/collage-duree.txt") ? Number(readFileSync("content/collage-duree.txt", "utf8")) || 0 : 0;
for (const b of plan.beats || []) if (Number.isFinite(b.t0) && b.t0 > 0.5) b.t0 += avance;
const beats = (plan.beats || []).filter((b) => Number.isFinite(b.t0) && (b.headline || b.title));
const mmss = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, "0")}` : String(Math.floor(s / 60)).padStart(2, "0"))
  + `:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const L = lang === "ar" ? "arabe (فصحى سهلة)" : "français";

const sys = `Tu es responsable YouTube d'une chaîne d'actualité ${lang === "ar" ? "du Golfe (« Gulf Think-Tank »)" : "française indépendante (« Le Journal du NON »)"}. Réponds en JSON valide, en ${L} uniquement.`;
const user = `Voici la transcription d'une vidéo ${short ? "COURTE verticale (Short)" : `de ${Math.round(duree / 60)} min`} et le résumé du montage.
Écris sa fiche YouTube, OPTIMISÉE POUR LA RECHERCHE YouTube sur ce sujet précis :
- "titre" : PROVOCANT et ORIGINAL (35 à 70 caractères), indignation / question qui dérange / contraste ; seulement des faits présents ;
  aucune accusation présentée comme prouvée ; jamais le mot « première » ni « live maintenant » ; pas d'émoji ;
- "description" : 2 à 3 courts paragraphes à VALEUR AJOUTÉE (ce que le spectateur va apprendre, le contexte, le pourquoi), les
  mots-clés que les gens tapent sur ce sujet placés naturellement dès la 1re phrase ; jamais « nous » / « on » pour un pays ;
- "question" : une question ouverte au public (jamais « écrivez X si… », jamais « likez / partagez ») ;
- "tags" : 20 à 30 tags de recherche (personnes, lieux, affaire, thème, requêtes probables), jamais de nom d'outil ;
- "hashtags" : 4 à 8 hashtags ;
${beats.length && !short ? `- "chapitres" : pour CHAQUE repère ci-dessous (même ordre, même nombre), un titre de chapitre de 3 à 7 mots, riche en
  mots-clés de recherche, compréhensible seul (pas « Partie 2 ») :
${beats.map((b, i) => `  ${i}. [${mmss(b.t0)}] ${b.headline || b.title}`).join("\n")}
` : ""}Réponds : {"titre": "…", "description": "…", "question": "…", "tags": ["…"], "hashtags": ["#…"]${beats.length && !short ? ', "chapitres": ["…"]' : ""}}

RÉSUMÉ : ${plan.summary || plan.hook || ""}
MOTS-CLÉS : ${(plan.keywords || []).join(", ")}
TRANSCRIPTION : ${texte}`;

let j = null;
for (const [nom, fn] of providers()) {
  try { j = parseJson(await fn(sys, user, { timeoutMs: 180000 })); if (j?.titre) break; }
  catch (e) { console.log(`  fiche YouTube : ${nom} indisponible (${String(e.message).slice(0, 80)})`); }
}
if (!j?.titre) {
  console.log("::warning::Fiche YouTube non écrite (IA indisponible ou quota) : la vidéo reste dans la release « renders », non publiée.");
  process.exit(0);
}
const propre = (s) => String(s || "").replace(/[\n\r]+/g, " ").trim();
const titre = propre(j.titre).replace(/premi[eè]re|live maintenant/gi, "").replace(/\s{2,}/g, " ").slice(0, 100);
const tags = [...new Set((j.tags || []).map((t) => propre(t).replace(/[#,،]/g, "")).filter((t) => t.length >= 2 && t.length <= 40))].slice(0, 30);
const hashtags = [...new Set((j.hashtags || []).map((h) => "#" + propre(h).replace(/^#+/, "").replace(/[\s#,]/g, "")).filter((h) => h.length > 2))].slice(0, 8);
let chap = [];
if (!short && duree >= 180 && Array.isArray(j.chapitres) && j.chapitres.length === beats.length) {
  for (let i = 0; i < beats.length; i++) {
    const t = i === 0 ? 0 : Math.floor(beats[i].t0);
    const tt = propre(j.chapitres[i]).slice(0, 60);
    if (tt && t < duree - 5 && (!chap.length || t - chap.at(-1).t >= 10)) chap.push({ t, tt });
  }
  if (chap.length && chap[0].t !== 0) chap.unshift({ t: 0, tt: lang === "ar" ? "المقدمة" : "Introduction" });
  if (chap.length < 3) chap = [];
}
const mention = lang === "ar" ? "الاتهامات المذكورة نقلتها وسائل الإعلام ولا تُعدّ إدانة. كل شخص مذكور يتمتع بقرينة البراءة."
  : "Les accusations évoquées sont rapportées par la presse et n'ont pas valeur de condamnation. Toute personne citée bénéficie de la présomption d'innocence.";
const desc = [String(j.description || "").trim(), "", propre(j.question), "",
  ...(chap.length ? [...chap.map((c) => `${mmss(c.t)} ${c.tt}`), ""] : []),
  mention, "", tags.join(", "), "", hashtags.join(" ")].join("\n").replace(/\n{3,}/g, "\n\n").trim();
writeFileSync(sortie, `Titre: ${titre}\nLangue: ${lang}\nTags: ${tags.join(", ")}\nDescription :\n${desc}\n`);
console.log(`Fiche YouTube écrite (${lang}, ${short ? "Short" : `${Math.round(duree / 60)} min`}, ${chap.length} chapitres) : « ${titre} »`);
