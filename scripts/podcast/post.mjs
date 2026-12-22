// 🎙️ Podcast — post Communauté (image carrée 1:1 faceless, texte dedans) + Short 🐑 « moutons », à partir du post écrit par
// OSINT-teleprompter- (post-communaute.txt). Rien n'est inventé : sans post écrit, pas de post (le podcast part quand même).
// Usage : node scripts/podcast/post.mjs <dossier de sortie> <langue>
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
const dir = process.argv[2] || "output/podcast";
const lg = (process.argv[3] || "fr").slice(0, 2);
mkdirSync(dir, { recursive: true });
let txt = "";
try { txt = readFileSync("input/script/post-communaute.txt", "utf8").trim(); } catch {}
if (!txt) { console.log("  pas de post écrit avec le script : pas de post Communauté"); process.exit(0); }
// l'épisode sort quand le montage est fini (date inconnue ici) : jamais de « dans 1 heure » qui pourrait mentir
txt = txt.replace(/\s*(?:—|-|:)?\s*(?:DANS|IN|TRA|FRA)\s+(?:1|UNE|ONE|UN'?)\s+(?:HEURE|HOUR|ORA)\b/giu, "").replace(/خلال ساعة|بعد ساعة/gu, "").trim();
const paras = txt.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
const corps = paras.filter((p) => !/^🎙/u.test(p));
const ligne = (corps.find((p) => /[?؟]\s*$/u.test(p)) || corps[0] || "").replace(/\s+/g, " ").slice(0, 160);
const BANDE = { fr: "🎙️ NOUVEL ÉPISODE", en: "🎙️ NEW EPISODE", it: "🎙️ NUOVO EPISODIO", ar: "🎙️ حلقة جديدة" };
const TAGS = { fr: ["Le Journal du NON", "podcast", "grand dossier"], en: ["podcast", "deep dive"], it: ["podcast", "inchiesta"], ar: ["بودكاست", "الخليج", "تحليل"] };
let chaine = "";
try { const { channelFor } = await import("../lib/channel.mjs"); chaine = channelFor(lg)?.nom || ""; } catch {}
writeFileSync(`${dir}/communaute.json`, JSON.stringify({ lang: lg, chaine, ligne, haut: BANDE[lg] || BANDE.en, tags: TAGS[lg] || TAGS.en }, null, 1));
writeFileSync(`${dir}/post-communaute.txt`, txt + "\n");
console.log(`  post du podcast : « ${ligne.slice(0, 80)} »`);
if (!existsSync(`${dir}/communaute.json`)) process.exit(0);
