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
const desc = (d, h, t, lien) => [String(d || "").trim(), `▶ ${lien} : {LIEN}`, (h || []).join(" "), (t || []).join(", ")].filter(Boolean).join("\n\n");
const videos = [];
for (const r of R.reportages) {
  if (!r.fichier || !existsSync(`out-reportages/${r.fichier}`)) continue;
  videos.push({ type: "reportage", fichier: r.fichier, miniature: r.miniature_fichier || "", titre: r.titre,
    description: desc(r.description, r.hashtags, r.tags, ar ? "البث المباشر الكامل" : "Le direct complet"), tags_yt: r.tags || [] });
}
for (const c of sel.clips) {
  const f = out.find((x) => x.startsWith(`short-${c.id}-`) && x.endsWith(".mp4"));
  if (!f) continue;
  videos.push({ type: "short", fichier: f, titre: c.title || c.hook || "", description: desc(c.description, c.hashtags, c.tags, ar ? "الفيديو الكامل" : "Vidéo complète"), tags_yt: c.tags || [] });
}
writeFileSync("out/publication.json", JSON.stringify({ version: 1, lang: ar ? "ar" : "fr", replay, stats, videos }, null, 1));
console.log(`publication.json : ${videos.length} vidéo(s) (${videos.filter((v) => v.type === "reportage").length} reportage(s))`);
