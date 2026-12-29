// scripts/shorts/optimiser.mjs — formule « depuis le script » : titres, descriptions, mots-clés, hashtags et texte de
// miniature OPTIMISÉS avant publication, d'après ce qui marche sur TA chaîne (tableau de bord : titres qui ont le plus de
// vues, titres qui ont fait perdre des abonnés). UN appel IA (modèle fort) ; s'il échoue, les textes écrits avec le script
// sont gardés tels quels (déjà prêts à publier).
// Entrées : shorts/selection.json, shorts/reportages.json, STATS (JSON envoyé par « Après le live », facultatif).
// Sorties : les mêmes fichiers, textes remplacés ; reportages[].miniature = 2 à 4 mots choc pour la miniature.
import { readFileSync, writeFileSync, existsSync } from "fs";
import { providers, parseJson } from "../lib/llm.mjs";

const sel = JSON.parse(readFileSync("shorts/selection.json", "utf8"));
const R = existsSync("shorts/reportages.json") ? JSON.parse(readFileSync("shorts/reportages.json", "utf8")) : { reportages: [] };
const lang = sel.lang || R.lang || "fr";
const ar = lang === "ar";
let S = {};
try { S = JSON.parse(process.env.STATS || "{}") || {}; } catch {}
const items = [
  ...sel.clips.map((c) => ({ id: `short-${c.id}`, type: "short", titre: c.title, description: c.description, texte: (c.text || "").slice(0, 900) })),
  ...R.reportages.map((x) => ({ id: `reportage-${x.id}`, type: "reportage", titre: x.titre, description: x.description, texte: (x.dossier || "").slice(0, 200) })),
];
const langue = ar ? "en ARABE standard (fusha)" : "en français";
const sys = `Tu es le responsable de la croissance de la chaîne YouTube « ${R.chaine || (ar ? "Gulf Think-Tank" : "Le Journal du NON")} ». Tu réécris titres,
descriptions et mots-clés pour maximiser le taux de clic ET la rétention, sans jamais trahir le contenu. Réponds en JSON valide.`;
const user = `Ce qui marche sur la chaîne (vues, % moyen regardé) :
${(S.meilleurs || []).map((v) => `- « ${v.titre} » — ${v.vues ?? "?"} vues, ${v.pct ?? "?"} %`).join("\n") || "(pas encore de statistiques)"}
Titres qui ont fait PERDRE des abonnés (à ne pas imiter) :
${(S.a_eviter || []).map((t) => `- « ${t} »`).join("\n") || "(aucun)"}

Vidéos à publier :
${items.map((x) => `[${x.id}] ${x.type === "short" ? "SHORT vertical (30-55 s)" : "REPORTAGE horizontal (plusieurs minutes)"} — titre actuel « ${x.titre} »
   description actuelle : ${x.description}
   ${x.texte ? `contenu : ${x.texte}` : ""}`).join("\n")}

Pour chaque vidéo, ${langue} :
- "titre" : provocateur, original, le fait le plus choc en premier, inspiré de la FORME des titres qui marchent (pas de leur sujet),
  ${ar ? "60" : "70"} caractères max, aucun fait absent du contenu, aucune accusation non attribuée, jamais « nous ». Pas de titre en
  MAJUSCULES entières, pas d'emoji en début de titre.
- "description" : 2 à 3 phrases ; la 1re reprend l'accroche (visible avant « plus ») ; termine par une question ouverte au public.
- SHORT : titre en question ou en analyse (« Pourquoi… ? », « Quel impact… ? »), jamais d'appel à s'abonner.
- "hashtags" : 4 à 6, pays et sujet RÉELS de cette vidéo seulement${ar ? " ; un pays du Golfe uniquement s'il est concerné (ordre : السعودية, عمان, الكويت, الإمارات)" : ""} ; jamais de tendance hors sujet.
- "mots_cles" : 10 à 15 expressions de recherche (ce que le public tape sur YouTube), sans #.
${R.reportages.length ? `- reportages seulement : "miniature" = 2 à 4 mots CHOC pour la miniature, qui COMPLÈTENT le titre (ne le répètent pas).` : ""}
Règles de la chaîne : ${ar ? "jamais d'attaque contre la personne des souverains, l'islam est protégé, critiques toujours attribuées (selon…)" : "jamais « nous / on » pour la France ; critiques attribuées (selon…)"}.
Réponds : {"videos": [{"id": "…", "titre": "…", "description": "…", "hashtags": ["#…"], "mots_cles": ["…"], "miniature": "…"}]}`;

const LAT = /[A-Za-z]{3,}/;
function ok(x, avant) {
  if (!x || typeof x.titre !== "string" || x.titre.trim().length < 12) return false;
  if (ar && !/[؀-ۿ]/.test(x.titre)) return false;
  if (!ar && /[؀-ۿ]/.test(x.titre)) return false;
  if (!ar && /\b(nous|notre|nos)\b/i.test(`${x.titre} ${x.description}`)) return false;
  return !!avant;
}
const HORS = /^#(تيك_?توك|دويتو|اكسبلور|explore|ترند|trend|fyp|foryou|viral|tiktok|shorts?)$/i;
const tags = (a) => (Array.isArray(a) ? a : []).map((t) => String(t).replace(/^#+/, "").trim()).filter(Boolean).slice(0, 15);
const hs = (a) => (Array.isArray(a) ? a : []).map((h) => "#" + String(h).replace(/^#+/, "").replace(/\s+/g, "_")).filter((h) => h.length > 2 && !HORS.test(h)).slice(0, 5);

let j = null;
for (const [nom, fn] of providers()) {
  try { j = parseJson(await fn(sys, user, { json: true, fort: true, temperature: 0.6, maxTokens: 6000 })); if (j?.videos?.length) { console.log(`Optimisation : ${nom}`); break; } }
  catch (e) { console.log(`  ${nom} : ${String(e.message).slice(0, 140)}`); }
  j = null;
}
let n = 0;
if (j) {
  const par = new Map(j.videos.map((x) => [String(x.id), x]));
  for (const c of sel.clips) {
    const x = par.get(`short-${c.id}`);
    if (!ok(x, c)) continue;
    c.title_script = c.title; c.title = x.titre.trim().slice(0, 100);
    if (x.description) c.description = String(x.description).trim();
    const h = hs(x.hashtags).filter((h) => !ar || !/^#(السعودية|عمان|الكويت|الإمارات)$/.test(h) || c.hashtags?.includes(h) || (c.text || "").includes(h.slice(1)));
    if (h.length) c.hashtags = h;
    if (tags(x.mots_cles).length) c.tags = tags(x.mots_cles);
    n++;
  }
  for (const r of R.reportages) {
    const x = par.get(`reportage-${r.id}`);
    if (!ok(x, r)) continue;
    r.titre_script = r.titre; r.titre = x.titre.trim().slice(0, 100);
    if (x.description) r.description = String(x.description).trim();
    if (hs(x.hashtags).length) r.hashtags = hs(x.hashtags);
    if (tags(x.mots_cles).length) r.tags = tags(x.mots_cles);
    const m = String(x.miniature || "").trim();
    if (m && m.split(/\s+/).length <= 6 && (!ar || !LAT.test(m))) r.miniature = m;
    n++;
  }
} else console.log("::warning::Optimisation des titres indisponible (IA) : les textes écrits avec le script sont gardés.");
for (const r of R.reportages) r.miniature ||= r.titre;
writeFileSync("shorts/selection.json", JSON.stringify(sel, null, 2));
writeFileSync("shorts/reportages.json", JSON.stringify(R, null, 2));
console.log(`${n}/${items.length} vidéo(s) optimisée(s).`);
for (const c of sel.clips) console.log(`  🎬 ${c.title}`);
for (const r of R.reportages) console.log(`  📼 ${r.titre} — miniature « ${r.miniature} »`);
