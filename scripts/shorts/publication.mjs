// scripts/shorts/publication.mjs — paquet de publication pour « Après le live » (liveYOUTUBE-AUTO) : publication.json
// liste chaque Short et chaque reportage rendus, avec titre, description finale (lien vers la vidéo complète, hashtags et
// mots-clés compris — sans écrire le mot « tags »), mots-clés YouTube et miniature. La programmation (créneaux) est faite
// là-bas, d'après le tableau de bord et ce qui est déjà programmé sur la chaîne.
import { readFileSync, writeFileSync, readdirSync, existsSync } from "fs";

const sel = JSON.parse(readFileSync("shorts/selection.json", "utf8"));
const R = existsSync("out-reportages/reportages.json") ? JSON.parse(readFileSync("out-reportages/reportages.json", "utf8")) : { reportages: [] };
const ar = (sel.lang || R.lang) === "ar";
let stats = {};
try { stats = JSON.parse(process.env.STATS || "{}") || {}; } catch {}
const replay = (process.env.REPLAY || "").replace(/^https?:\/\/(www\.)?youtube\.com\/watch\?v=([\w-]+).*/, "https://youtu.be/$2");
const out = existsSync("out") ? readdirSync("out") : [];
// MOTS-CLÉS YouTube propres : jamais une phrase entière, un emoji ou un « # » (YouTube les affiche tels quels dans les
// paramètres de la vidéo) ; 2 à 30 caractères, 15 au plus, 450 caractères en tout ; séparés par la virgule latine.
const tagsPropres = (t) => {
  const out = [], vu = new Set();
  for (const x of (t || []).flatMap((y) => String(y).split(/[,،;|]/))) {
    const k = x.replace(/[#«»"“”]/g, "").replace(/\p{Extended_Pictographic}|\uFE0F/gu, "").replace(/\s+/g, " ").trim();
    if (k.length < 2 || k.length > 30 || k.split(" ").length > 4 || /[:!?…]/.test(k) || vu.has(k.toLowerCase())) continue;
    vu.add(k.toLowerCase()); out.push(k);
    if (out.length >= 15 || out.join(", ").length > 450) break;
  }
  return out;
};
const desc = (d, h, t, lien) => [String(d || "").trim(), `▶ ${lien} : {LIEN}`, (h || []).join(" "), tagsPropres(t).join(", ")].filter(Boolean).join("\n\n");   // jamais « ، » entre les tags
const videos = [];
for (const r of R.reportages) {
  if (!r.fichier || !existsSync(`out-reportages/${r.fichier}`)) continue;
  if (r.via_montage) continue;   // part en Montage horizontal (fond vert) puis en Première : jamais publié tel quel
  videos.push({ type: "reportage", fichier: r.fichier, miniature: r.miniature_fichier || "", prompt_miniature: r.prompt_miniature || "", titre: r.titre,
    description: desc(r.description, r.hashtags, r.tags, ar ? "البث المباشر الكامل" : "Le direct complet"), tags_yt: tagsPropres(r.tags) });
}
// 🐑 Short « moutons » (carte du post d'après-live + bêlements) : premier Short programmé, lien du replay dans la description
if (existsSync("out-reportages/post-moutons.mp4") && existsSync("out-reportages/post-moutons.json")) {
  try {
    const m = JSON.parse(readFileSync("out-reportages/post-moutons.json", "utf8"));
    // mots-clés et hashtags du Short moutons = ceux des Shorts du live (les vrais sujets), plus la chaîne
    const tg = tagsPropres([...sel.clips.flatMap((c) => c.tags || []), ...(ar ? ["الخليج", "تحليل"] : ["Le Journal du NON", "actualité France"])]);
    const hs = [...new Set([...sel.clips.flatMap((c) => c.hashtags || []).slice(0, 4), ...(ar ? ["#الخليج"] : ["#LeJournalDuNON"])])].slice(0, 5);
    videos.push({ type: "short", fichier: "post-moutons.mp4", titre: m.titre, description: desc(m.description, hs, tg, ar ? "البث المباشر الكامل" : "Le direct complet"), tags_yt: tg });
  } catch {}
}
for (const c of sel.clips) {
  const f = out.find((x) => x.startsWith(`short-${c.id}-`) && x.endsWith(".mp4"));
  if (!f) continue;
  videos.push({ type: "short", fichier: f, titre: c.title || c.hook || "", description: desc(c.description, c.hashtags, c.tags, ar ? "الفيديو الكامل" : "Vidéo complète"), tags_yt: tagsPropres(c.tags) });
}
// COÛTS DE PRODUCTION (tableau de bord) : runs qui ont fabriqué ces vidéos — ce découpage + le script du live (War Room / OSINT)
const runs = [{ depot: process.env.GITHUB_REPOSITORY || "", id: process.env.GITHUB_RUN_ID || "" }];
const runScript = sel.run_script || R.run_script || null;
// 📑 chapitres du replay (horodatés sur ta voix par depuis-script.mjs) : posés sur la description du replay par liveYOUTUBE-AUTO
let chapitres_replay = [], podcast = false;
try { const c = JSON.parse(readFileSync("shorts/chapitres-replay.json", "utf8")); chapitres_replay = c.chapitres || []; podcast = !!c.podcast; } catch {}
writeFileSync("out/publication.json", JSON.stringify({ version: 1, lang: ar ? "ar" : "fr", replay, stats, runs, run_script: runScript, videos, chapitres_replay, podcast }, null, 1));
console.log(`publication.json : ${videos.length} vidéo(s) (${videos.filter((v) => v.type === "reportage").length} reportage(s))`);
