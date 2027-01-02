// scripts/explainer/research.mjs — « download search pour montages.txt » : de quoi illustrer ce que tu dis.
// Entrée : content/transcript.json (ta voix transcrite). Sortie : output/research/ :
//   - « download search pour montages.txt » : pour chaque moment fort de ta voix (avec son minutage) :
//       vidéos YouTube + passage précis (lien qui démarre au bon endroit) à filmer en enregistrement d'écran,
//       articles de presse (titre, média, date, lien), photos libres de droits téléchargées ;
//   - photos/NN-site-sujet.jpg : PHOTOS DE PRESSE (jamais Wikipédia), le site source dans le nom, prêtes à monter.
// Les photos de presse ne sont PAS téléchargées (droits d'auteur : risque de réclamation YouTube) : leurs articles sont en lien.
// IA : clé Gemini PAYANTE si elle est en place (sinon Groq, puis Claude). Rien ici ne peut faire échouer le montage.
import { existsSync, readFileSync, writeFileSync, mkdirSync, rmSync } from "fs";
import { execFileSync } from "child_process";
import path from "path";
import { pathToFileURL } from "url";
import { callGroq, callClaude, callGemini, geminiKeys, groqKeys, keysOf, parseJson, modePayant } from "../lib/llm.mjs";
import { sentencesOf } from "./plan.mjs";
import { paysDe, paysOk, paysSujet, nomPays } from "../lib/pertinence-presse.mjs";

const OUT = process.env.RESEARCH_OUT || "output/research";
const FILE = "download search pour montages.txt";
const MAX_MOMENTS = Number(process.env.RESEARCH_MAX_MOMENTS || 10);
const UA = "Mozilla/5.0 (compatible; Push-overlay-research/1.0; +https://github.com/MaxMcNeil/Push-overlay)";
const mmss = (t) => { t = Math.max(0, Math.round(t)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return (h ? `${h}:${String(m).padStart(2, "0")}` : `${m}`) + `:${String(s).padStart(2, "0")}`; };
const clean = (s, n = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const get = async (url, opt = {}) => { try { const r = await fetch(url, { headers: { "user-agent": UA, ...(opt.headers || {}) }, signal: AbortSignal.timeout(opt.timeout || 25000) }); return r.ok ? r : null; } catch { return null; } };
const LANG = { ar: { hl: "ar", gl: "SA", ceid: "SA:ar" }, fr: { hl: "fr", gl: "FR", ceid: "FR:fr" }, en: { hl: "en-US", gl: "US", ceid: "US:en" }, it: { hl: "it", gl: "IT", ceid: "IT:it" } };

// ---------------------------------------------------------------- 1) moments forts de la voix (IA texte, par blocs)
function blocks(sents, maxChars = 3200) {
  const out = []; let cur = [];
  for (const s of sents) { cur.push(s); if (cur.map((x) => x.text).join(" ").length > maxChars) { out.push(cur); cur = []; } }
  if (cur.length) out.push(cur);
  return out;
}
async function askText(sys, user) {
  // clé Gemini payante : c'est elle qui repère les moments forts (Groq / Claude ne sont pas utilisés dans ce mode)
  const list = modePayant() ? [["gemini", callGemini]]
    : [groqKeys().length ? ["groq", callGroq] : null, process.env.ANTHROPIC_API_KEY ? ["claude", callClaude] : null].filter(Boolean);
  for (const [name, fn] of list) {
    try { const j = parseJson(await fn(sys, user, { temperature: 0.2, maxTokens: 2500, timeoutMs: 120000, deadline: Date.now() + 150000 })); if (j) return j; }
    catch (e) { console.log(`  recherche : IA ${name} indisponible (${String(e.message).slice(0, 90)})`); }
  }
  return null;
}
export async function moments(sents, lang) {
  const bl = blocks(sents);
  const per = Math.max(2, Math.ceil(MAX_MOMENTS / bl.length));
  const sys = `Tu prépares le montage d'une vidéo d'actualité/géopolitique. On te donne la voix off en phrases numérotées. Repère au plus ${per} MOMENTS FORTS qui gagneraient à être illustrés : déclaration d'un dirigeant, événement précis, chiffre, document, personne, lieu. Pour chacun :
- "phrase" : numéro de la phrase ;
- "sujet" : 3 à 8 mots, en français, ce qu'il faut montrer ;
- "youtube" : 2 requêtes YouTube courtes (2 à 6 mots) pour trouver la VIDÉO SOURCE (discours, interview, conférence de presse, reportage) : une dans la langue d'origine de la personne ou du pays concerné, une en anglais ;
- "presse" : 2 requêtes de presse courtes (une en arabe si le sujet concerne le monde arabe, une en anglais), sur l'ACTUALITÉ du sujet principal de la vidéo. Simple rappel historique, comparaison ou exemple cité au passage (ancienne affaire, autre pays) : "presse": [] ;
- "photo" : 1 ou 2 recherches de PHOTO DE PRESSE (jamais Wikipédia) qui montrent exactement ce qui est dit : le nom complet de la personne ; deux personnes citées ensemble : « Nom1 و Nom2 » (photo d'eux ensemble) ; un fait, une décision, un événement : les mots de l'actualité (ex. « مجلس الشورى يصوت على الضريبة » ou « Saudi cabinet approves tax ») — jamais un simple bâtiment ou un logo ;
- "mots" : 6 à 12 mots-clés (noms propres, chiffres, mots rares) en arabe, en anglais ET en français, pour retrouver le passage exact dans la transcription d'une vidéo.
RÈGLE ABSOLUE pour youtube, presse et photo : chaque requête est PRÉCISE et contient le nom du PAYS ou de l'INSTITUTION dont on parle (voix sur Oman, « déclarations des responsables » → « تصريحات مسؤولين عمانيين وزارة العمل سلطنة عمان », jamais « déclarations officielles » tout court : on obtiendrait les responsables d'un autre pays). Sujet trop vague pour une image exacte : "photo": [].
Réponds UNIQUEMENT en JSON : {"moments":[{"phrase":n,"sujet":"…","youtube":["…"],"presse":["…"],"photo":["…"],"mots":["…"]}]}`;
  const out = [];
  for (const b of bl) {
    const j = await askText(sys, b.map((s) => `${s.i} | ${s.text}`).join("\n"));
    for (const m of Array.isArray(j?.moments) ? j.moments : []) {
      const s = sents.find((x) => x.i === Math.round(Number(m?.phrase))) || b[0];
      const arr = (v, n) => (Array.isArray(v) ? v : [v]).map((x) => clean(x, 90)).filter(Boolean).slice(0, n);
      if (!clean(m?.sujet)) continue;
      out.push({ t: s.t0, phrase: clean(s.text, 160), sujet: clean(m.sujet, 90), youtube: arr(m.youtube, 2), presse: arr(m.presse, 2), photo: arr(m.photo, 2), mots: arr(m.mots, 14) });
    }
  }
  if (!out.length) {          // sans IA : les mots les plus porteurs de la voix (noms propres, mots longs répétés)
    const freq = new Map();
    for (const s of sents) for (const w of s.text.split(/\s+/)) { const k = w.replace(/[^\p{L}\p{N}]/gu, ""); if (k.length > 4 && !/^(?:[وف]?[اأ]?ستمع|[وف]?[اأ]سمع|شوف|écout|ecout|listen|ascolt)/iu.test(k)) freq.set(k, (freq.get(k) || 0) + 1); }
    const top = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([w]) => w);
    if (top.length) out.push({ t: 0, phrase: clean(sents[0]?.text, 160), sujet: top.join(" "), youtube: [top.slice(0, 3).join(" ")], presse: [top.slice(0, 3).join(" ")], photo: [], mots: top, sansIA: true });
  }
  // dédoublonnage (même sujet) et ordre chronologique
  const seen = new Set();
  return out.filter((m) => { const k = m.sujet.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => a.t - b.t).slice(0, MAX_MOMENTS);
}

// ---------------------------------------------------------------- 2) YouTube : vidéos + passage précis
const ytKeys = () => keysOf("YOUTUBE_API_KEYS", "YOUTUBE_API_KEY", "YOUTUBE_API_KEYS_PLUS", "YT_API_KEYS", "YT_API_KEY");
const isoDur = (d) => { const m = String(d || "").match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; };
let ytDead = false;
const ytKeyDead = new Set();
async function ytApi(pathq) {
  let reseau = false;
  for (const k of ytKeys()) {
    if (ytDead) return null;
    if (ytKeyDead.has(k)) continue;
    const r = await fetch(`https://www.googleapis.com/youtube/v3/${pathq}&key=${k}`, { signal: AbortSignal.timeout(20000) }).catch(() => null);
    if (r && r.ok) return r.json();
    if (!r || r.status >= 500) { reseau = true; continue; }   // réseau / panne passagère : jamais retenu contre la clé
    if (r.status === 403 || r.status === 400) ytKeyDead.add(k); // quota du jour ou clé refusée : clé suivante
  }
  // YouTube coupé pour le run seulement si TOUTES les clés sont refusées ; un souci réseau ne coupe que cette requête
  if (!reseau && ytKeys().every((k) => ytKeyDead.has(k))) ytDead = true;
  return null;
}
export async function youtube(m, lang) {
  if (!ytKeys().length) return [];
  const ids = new Map();
  for (const q of m.youtube) {
    const j = await ytApi(`search?part=snippet&type=video&maxResults=4&q=${encodeURIComponent(q)}&relevanceLanguage=${lang === "ar" ? "ar" : "en"}`);
    for (const it of j?.items || []) if (it.id?.videoId && !ids.has(it.id.videoId)) ids.set(it.id.videoId, { id: it.id.videoId, titre: clean(it.snippet?.title, 110), chaine: clean(it.snippet?.channelTitle, 60), date: String(it.snippet?.publishedAt || "").slice(0, 10) });
  }
  if (!ids.size) return [];
  const d = await ytApi(`videos?part=contentDetails,statistics,snippet&id=${[...ids.keys()].join(",")}`);
  for (const it of d?.items || []) { const v = ids.get(it.id); if (!v) continue; v.duree = isoDur(it.contentDetails?.duration); v.vues = Number(it.statistics?.viewCount || 0); v.description = String(it.snippet?.description || ""); }
  const list = [...ids.values()].filter((v) => !v.duree || v.duree >= 20).sort((a, b) => (b.vues || 0) - (a.vues || 0)).slice(0, 3);
  for (const v of list) v.passage = passage(v, m.mots);
  return list;
}
// passage précis : 1) sous-titres de la vidéo (script Python, si YouTube les donne) ; 2) chapitres de la description
const norm = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ًͯ-ٟـ]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي");
function passage(v, mots) {
  const keys = mots.map(norm).filter((w) => w.length > 2);
  try {
    const out = execFileSync("python3", [path.resolve("scripts/explainer/yt_passage.py"), v.id, JSON.stringify(keys)], { timeout: 45000, stdio: ["ignore", "pipe", "ignore"] }).toString();
    const j = JSON.parse(out);
    if (j && isFinite(j.start)) return { t0: j.start, t1: j.end, how: "sous-titres", extrait: clean(j.text, 140) };
  } catch { /* sous-titres indisponibles (bloqués, absents) : chapitres */ }
  const ch = [...String(v.description || "").matchAll(/(?:^|\n)\s*((?:\d+:)?\d{1,2}:\d{2})\s*[-–—:]?\s*(.+)/g)].map((x) => ({ t: x[1].split(":").reduce((a, b) => a * 60 + Number(b), 0), titre: x[2] }));
  let best = null;
  for (const [i, c] of ch.entries()) { const n = keys.filter((k) => norm(c.titre).includes(k)).length; if (n && (!best || n > best.n)) best = { n, t0: c.t, t1: ch[i + 1]?.t ?? c.t + 90, titre: c.titre }; }
  return best ? { t0: best.t0, t1: best.t1, how: "chapitre", extrait: clean(best.titre, 100) } : null;
}

// ---------------------------------------------------------------- 3) presse : Google News (gratuit, sans clé)
const decode = (s) => String(s).replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
export async function presse(m, lang) {
  const out = [], seen = new Set();
  for (const q0 of m.presse) for (const q of [`${q0} when:1y`, q0]) {          // l'actualité d'abord ; sans limite seulement si rien
    if (q === q0 && out.length) continue;
    const ar = /[؀-ۿ]/.test(q), L = LANG[lang] || (ar ? LANG.ar : LANG.en);   // presse dans la langue de la vidéo, quelle que soit la langue de la requête
    const r = await get(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=${L.hl}&gl=${L.gl}&ceid=${L.ceid}`);
    const xml = r ? await r.text() : "";
    for (const it of xml.split("<item>").slice(1, 4)) {
      const titre = decode((it.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || ""), lien = decode((it.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || "");
      const media = decode((it.match(/<source[^>]*>([\s\S]*?)<\/source>/) || [])[1] || ""), date = new Date((it.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || "");
      const k = titre.toLowerCase().slice(0, 60);
      if (!titre || !lien || seen.has(k)) continue; seen.add(k);
      out.push({ titre: clean(titre.replace(new RegExp(`\\s*-\\s*${media.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`), ""), 140), media: clean(media, 50), date: isNaN(date) ? "" : date.toISOString().slice(0, 10), lien });
    }
  }
  return out.slice(0, 4);
}

// ---------------------------------------------------------------- 4) PHOTOS DE PRESSE (jamais Wikipédia / Wikimedia)
// La photo la plus proche de ce que tu dis : la personne (deux personnes : « A و B » → ensemble), ou l'image principale des
// articles qui parlent du fait. Jamais Wikipédia/Wikimedia, ni banques d'images à filigrane, ni réseaux sociaux.
const NAV = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const EXCLUS = /wikipedia\.|wikimedia\.|wikidata\.|wikiwand\.|shutterstock\.|alamy\.|gettyimages\.|istockphoto\.|dreamstime\.|depositphotos\.|123rf\.|stock\.adobe\.|pinterest\.|pinimg\.|facebook\.|fbcdn\.|instagram\.|tiktok\.|twimg\.|freepik\.|vectorstock\.|bigstockphoto\.|bing\.com|gstatic\./i;
const nav = (url, t = 20000) => get(url, { timeout: t, headers: { "user-agent": NAV, "accept-language": "ar,en;q=0.8,fr;q=0.6" } });
const unesc = (x) => String(x || "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
const hote = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const dejaPris = new Set();
async function bingImages(q) {
  const r = await nav(`https://www.bing.com/images/search?q=${encodeURIComponent(q)}&form=HDRSC2&first=1&qft=+filterui:imagesize-large+filterui:photo-photo`);
  const t = r ? await r.text().catch(() => "") : "";
  const out = [];
  for (const m of t.matchAll(/\sm="(\{[^"]+\})"/g)) {
    try { const j = JSON.parse(unesc(m[1])); if (j.murl && !EXCLUS.test(j.murl) && !EXCLUS.test(j.purl || "")) out.push({ img: j.murl, page: j.purl || "", titre: unesc(j.t || "") }); } catch { /* suivante */ }
    if (out.length >= 14) break;
  }
  return out;
}
async function bingNews(q) {
  const r = await nav(`https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss`);
  const t = r ? await r.text().catch(() => "") : "";
  const out = [];
  for (const it of t.split("<item>").slice(1)) {
    let url = unesc((it.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || "").trim();
    if (/bing\.com/.test(url) && /[?&]url=/.test(url)) { try { url = new URL(url).searchParams.get("url") || url; } catch { /* tel quel */ } }
    if (url && !EXCLUS.test(url)) out.push({ page: url, titre: unesc((it.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "").replace(/<[^>]+>/g, "").trim() });
    if (out.length >= 8) break;
  }
  return out;
}
async function ogImage(page) {
  const r = await nav(page, 15000);
  const t = r ? (await r.text().catch(() => "")).slice(0, 400000) : "";
  const m = t.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)(?::src)?["'][^>]+content=["']([^"']+)/i) || t.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)/i);
  if (!m) return "";
  try { return new URL(unesc(m[1]).replace(/^\/\//, "https://"), page).href; } catch { return ""; }
}
async function telecharge(u) {
  if (!u || EXCLUS.test(u) || dejaPris.has(u)) return null;
  const r = await nav(u, 30000);
  if (!r || !/image/.test(r.headers.get("content-type") || "image")) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 15000) return null;
  // taille réelle (JPEG/PNG/WebP) : trop petite, logo ou bannière → refusée
  let w = 0, h = 0;
  if (buf[0] === 0x89 && buf[1] === 0x50) { w = buf.readUInt32BE(16); h = buf.readUInt32BE(20); }
  else if (buf.slice(8, 12).toString() === "WEBP") { const k = buf.slice(12, 16).toString(); if (k === "VP8X") { w = 1 + buf.readUIntLE(24, 3); h = 1 + buf.readUIntLE(27, 3); } else if (k === "VP8 ") { w = buf.readUInt16LE(26) & 0x3fff; h = buf.readUInt16LE(28) & 0x3fff; } else if (k === "VP8L") { const b = buf.readUInt32LE(21); w = (b & 0x3fff) + 1; h = ((b >> 14) & 0x3fff) + 1; } }
  else if (buf[0] === 0xff && buf[1] === 0xd8) { for (let i = 2; i < buf.length - 9;) { if (buf[i] !== 0xff) { i++; continue; } const mk = buf[i + 1]; if (mk >= 0xc0 && mk <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mk)) { h = buf.readUInt16BE(i + 5); w = buf.readUInt16BE(i + 7); break; } i += 2 + buf.readUInt16BE(i + 2); } }
  if (w < 560 || h < 315 || w / h < 0.5 || w / h > 2.4) return null;
  dejaPris.add(u);
  return { buf, ext: buf[0] === 0x89 ? "png" : buf.slice(8, 12).toString() === "WEBP" ? "webp" : "jpg" };
}
// ZÉRO RISQUE (exigence absolue) : une photo n'est gardée que si l'IA de vision la CONTRÔLE — personne : identifiée À
// L'AVEUGLE (on ne lui souffle pas le nom) et c'est bien elle, certitude ≥ 70 ; lieu/fait : aucun visage qui domine.
// Sans IA (quota épuisé, clé absente, erreur) : AUCUNE photo — le montage ne garde que cartes, chiffres, citations, animations.
const plat = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
async function photoSure(buf, ext, q, personne, ctx = {}) {
  if (process.env.ZERO_RISQUE === "oui" || !geminiKeys().length) return false;
  const parts = [{ inlineData: { mimeType: ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg", data: buf.toString("base64") } }];
  try {
    if (personne) {
      const j = parseJson(await callGemini("Tu identifies des personnalités publiques sur des photos de presse. Réponds en JSON valide.",
        'Qui est la personne PRINCIPALE de cette photo (au premier plan) ? Si tu ne la reconnais pas avec certitude, nom = "". "fiche" : son sexe, son métier et son pays. Une autre personnalité domine-t-elle aussi ? Est-ce une vraie photo (pas un dessin, montage, mème) ? JSON : {"nom":"","fiche":"","certitude":0-100,"autre_personnalite":true|false,"vraie_photo":true|false}', { parts, deadline: Date.now() + 60000 }));
      if (!j || !j.nom || Number(j.certitude) < 70 || j.autre_personnalite || j.vraie_photo === false) return false;
      const attendus = plat(q).split(/\s+(?:et|and|و)\s+/)[0].split(/\s+/).filter((w) => w.length > 2);
      const vu = plat(j.nom);
      if (!(attendus.length > 0 && attendus.filter((w) => vu.includes(w)).length >= Math.min(2, attendus.length))) return false;
      // HOMONYMES (31/12/2026 : « Alex Jones » l'animateur américain illustré par la présentatrice britannique du même nom) : le nom ne suffit pas
      const h = parseJson(await callGemini("Tu vérifies des photos de presse avant diffusion. Au moindre doute, tu refuses. Réponds en JSON valide.",
        `La voix off dit : « ${ctx.phrase || ""} ». Sujet : « ${ctx.sujet || q} ». Pays : ${ctx.pays || "voir la voix off"}. Elle parle de « ${q} ». La photo montre « ${j.nom} » (${j.fiche || "sans précision"}) ; page d'origine : « ${ctx.titre || "inconnue"} ».
Plusieurs personnes connues portent souvent le même nom. Est-ce LA MÊME personne ? Compare métier, pays, sexe, époque et affaire : une contradiction ou un doute = false.
JSON : {"de_qui_parle_la_voix":"","qui_est_sur_la_photo":"","meme_personne":true|false,"certitude":0-100}`, { deadline: Date.now() + 60000 }));
      if (h?.meme_personne === true && Number(h.certitude) >= 80) return true;
      console.log(`    photo refusée : homonyme ou doute (voix : ${h?.de_qui_parle_la_voix || q} ; photo : ${h?.qui_est_sur_la_photo || j.nom})`);
      return false;
    }
    // lieu / fait : aucun visage inconnu qui domine ET l'image montre bien CE sujet (30/12/2026 : des responsables indiens
    // étaient passés sur une vidéo d'Oman, parce que seul le visage était contrôlé)
    const j = parseJson(await callGemini("Tu contrôles des photos de presse avant leur diffusion. Tu es sévère : au moindre doute, tu refuses. Réponds en JSON valide.",
      `La voix off dit : « ${ctx.phrase || ""} ». Sujet du moment : « ${ctx.sujet || q} ». Pays du sujet : ${ctx.pays || "voir la voix off"}. Recherche faite : « ${q} ». Titre de la page d'où vient l'image : « ${ctx.titre || "inconnu"} ».
1) "visage" : un ou plusieurs VISAGES de personnes sont-ils bien visibles et reconnaissables (portrait, conférence de presse, personne au premier plan) ? Une silhouette lointaine, de dos ou floue ne compte pas.
2) "lu" : les textes, logos, bandeaux et drapeaux visibles dans l'image (recopie-les, "" si aucun).
3) "meme_sujet" : l'image montre-t-elle EXACTEMENT ce sujet, dans CE pays ? false si le texte, le logo, le drapeau ou le titre de la page parle d'un autre pays, d'autres responsables ou d'une autre affaire, même si le pays du sujet y est cité en passant.
4) "habillage" : est-ce une capture de télévision, un bandeau de chaîne, un logo, une affiche ou un écran de texte plutôt qu'une vraie photo ?
JSON : {"visage":true|false,"lu":"","meme_sujet":true|false,"habillage":true|false}`, { parts, deadline: Date.now() + 60000 }));
    return !!j && j.visage === false && j.meme_sujet === true && j.habillage !== true;
  } catch { return false; }
}

export async function photos(m, idx, dir, budget) {
  const out = [];
  for (const q of m.photo) {
    if (out.length >= 2 || budget.n <= 0) break;
    const personne = /^(?:\p{Lu}[\p{L}'’-]+\s+){1,3}\p{Lu}[\p{L}'’-]+(?:\s+(?:et|and|و)\s+.+)?$/u.test(q.trim()) || /\s+و\s+/.test(q);
    const essais = async (f) => { for (const c of await f()) { if (out.length >= 2) return; if (!personne && !paysOk(c.titre, m)) { console.log(`    photo écartée (autre pays) : ${String(c.titre).slice(0, 80)}`); continue; } for (const u of c.img ? [c.img] : [await ogImage(c.page)]) { const im = await telecharge(u); if (!im) continue; if (!(await photoSure(im.buf, im.ext, q, personne, { phrase: m.phrase, sujet: m.sujet, pays: m.pays, titre: c.titre }))) { console.log(`    photo écartée (non vérifiée) : ${hote(c.page) || hote(u)}`); continue; } const name = `${String(idx).padStart(2, "0")}-${(hote(c.page) || hote(u)).replace(/[^\w.-]/g, "")}-${m.sujet.normalize("NFD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 40) || "photo"}-${out.length + 1}.${im.ext}`; writeFileSync(path.join(dir, name), im.buf); out.push({ fichier: name, auteur: hote(c.page) || hote(u), licence: "photo de presse", page: c.page }); budget.n--; return; } } };
    try {
      for (const f of personne ? [() => bingImages(q), () => bingNews(q)] : [() => bingNews(q), () => bingImages(q)]) { if (out.length >= 2 || budget.n <= 0) break; const n0 = out.length; await essais(f); if (out.length > n0) break; }
    } catch { /* jamais bloquant */ }
  }
  return out;
}

// ---------------------------------------------------------------- fichier final
export function render(list, { lang, yt, duree }) {
  const L = [`DOWNLOAD SEARCH POUR MONTAGES — ce qui illustre ta voix (${mmss(duree)}), moment par moment`, ``,
    `Vidéos : ouvre le lien (il démarre au bon passage), fais un enregistrement d'écran du passage indiqué, puis dépose-le avec ta voix.`,
    `  Enregistrement BRUT du téléphone accepté : le workflow recadre sur le lecteur (barres, titre, commentaires retirés) et coupe le début et la fin hors vidéo.`,
    `Pour la faire écouter avec son son, dis « اسمعوا » / « خلينا نسمع » juste avant dans ta voix : le workflow choisit la bonne vidéo selon son contenu.`,
    `Photos de presse : déjà téléchargées dans la release « out-recherche » (source sous chaque photo). Pour les monter : champ « photos » = out-recherche.`,
    `Autres photos ou captures d'articles : dépose-les avec ta voix :`,
    `  la SOURCE est affichée sous chaque média (« المصدر : … ») — lue sur l'image, ou dans le nom du fichier (ex. « reuters-ministre.jpg »).`, ``];
  if (!yt) L.push(`⚠ Pas de clé YouTube dans ce dépôt : vidéos non cherchées. Ajoute le secret YOUTUBE_API_KEYS (la même clé que dans OSINT-teleprompter).`, ``);
  if (!list.length) L.push("Aucun moment fort trouvé (IA indisponible et voix trop courte).");
  list.forEach((m, k) => {
    L.push(`════════ ${k + 1}. [${mmss(m.t)} dans ta voix] ${m.sujet}${m.sansIA ? " (repéré sans IA)" : ""}`, `Tu dis : « ${m.phrase} »`, ``);
    if (m.videos?.length) {
      L.push(`▶ VIDÉOS`);
      for (const v of m.videos) {
        const p = v.passage;
        L.push(`- ${v.titre} — ${v.chaine}${v.date ? ` (${v.date})` : ""}${v.duree ? ` — ${mmss(v.duree)}` : ""}`,
          `  https://www.youtube.com/watch?v=${v.id}${p ? `&t=${Math.max(0, Math.floor(p.t0 - 2))}s` : ""}`,
          p ? `  ⏱ passage à filmer : ${mmss(p.t0)} → ${mmss(p.t1)} (trouvé dans ${p.how}${p.extrait ? ` : « ${p.extrait} »` : ""})` : `  ⏱ minutage non trouvé : cherche « ${m.mots.slice(0, 3).join(" / ")} » dans la vidéo`);
      }
      L.push(``);
    } else if (yt) L.push(`▶ VIDÉOS : rien trouvé sur YouTube pour « ${m.youtube.join(" / ")} »`, ``);
    if (m.articles?.length) { L.push(`📰 PRESSE`); for (const a of m.articles) L.push(`- ${a.titre} — ${a.media || "?"}${a.date ? ` (${a.date})` : ""}`, `  ${a.lien}`); L.push(``); }
    if (m.photos?.length) { L.push(`🖼 PHOTOS DE PRESSE (release out-recherche)`); for (const p of m.photos) L.push(`- ${p.fichier} — ${p.auteur} — ${p.licence} — ${p.page}`); L.push(``); }
  });
  const cred = list.flatMap((m) => m.photos || []);
  if (cred.length) L.push(`SOURCES DES PHOTOS (à coller dans la description YouTube) :`, ...new Set(cred.map((p) => `${p.auteur}${p.page ? ` — ${p.page}` : ""}`)), ``);
  return L.join("\n");
}

/** Chaque titre relu face à la vidéo (un seul appel) : a.ok = true / false ; IA muette → absent (règle stricte sans IA). */
export async function jugerArticles(list, sents, demander = askText) {
  const A = list.flatMap((m) => (m.articles || []).map((a) => ({ a, m }))); if (!A.length) return;
  const voix = sents.map((s) => s.text).join(" ").slice(0, 7000);
  const j = await demander(`Tu choisis les articles de presse affichés en grand dans une vidéo d'actualité. Un spectateur doit comprendre EN UNE SECONDE le lien entre le titre affiché et le SUJET PRINCIPAL de la vidéo. Réponds UNIQUEMENT en JSON.`,
    `VOIX OFF DE LA VIDÉO :\n${voix}\n\nARTICLES (numéro | date | titre | ce que dit la voix au moment où il s'afficherait) :\n${A.map(({ a, m }, k) => `${k} | ${a.date || "?"} | ${a.titre} | ${m.phrase}`).join("\n")}\n\nGarde un article seulement s'il porte sur le sujet principal de la vidéo (mêmes pays, même crise, mêmes acteurs) ET sur ce qui est dit à ce moment. Refuse : rappel historique ou comparaison (même si la voix cite ce nom en passant), vieille affaire, autre pays, autre sujet, communiqué administratif, titre trop vague. Dans le doute : refuse.\nJSON : {"sujet":"sujet principal en 8 mots","garder":[numéros]}`);
  if (!Array.isArray(j?.garder)) return;
  const G = new Set(j.garder.map(Number)); A.forEach(({ a }, k) => { a.ok = G.has(k); });
  console.log(`  articles relus par l'IA (sujet : ${clean(j.sujet, 80)}) : ${G.size}/${A.length} gardé(s)`);
}

async function main() {
  const IN = process.env.EXPLAINER_TRANSCRIPT || "content/transcript.json";
  rmSync(OUT, { recursive: true, force: true }); mkdirSync(path.join(OUT, "photos"), { recursive: true });
  if (!existsSync(IN)) { writeFileSync(path.join(OUT, FILE), "Transcription absente : recherche impossible.\n"); return; }
  const tr = JSON.parse(readFileSync(IN, "utf8"));
  const lang = String(tr.lang || "ar").slice(0, 2);
  const sents = sentencesOf((tr.words || []).filter((w) => w && w.w));
  const T0 = Date.now(), LIMIT = Number(process.env.RESEARCH_BUDGET_S || 600) * 1000;
  const list = await moments(sents, lang);
  console.log(`Recherche : ${list.length} moment(s) fort(s) — ${list.map((m) => m.sujet).join(" | ")}`);
  const pays = paysSujet(list); for (const m of list) m.pays = [...new Set([...pays, ...paysDe([m.sujet, m.phrase].join(" "))])].map(nomPays).join(", ");
  const budget = { n: Number(process.env.RESEARCH_MAX_PHOTOS || 16) };
  for (const [k, m] of list.entries()) {
    if (Date.now() - T0 > LIMIT) { m.note = "temps écoulé"; continue; }
    m.videos = await youtube(m, lang).catch(() => []);
    m.articles = await presse(m, lang).catch(() => []);
    m.photos = await photos(m, k + 1, path.join(OUT, "photos"), budget).catch(() => []);
    console.log(`  ${k + 1}. ${m.sujet} : ${m.videos.length} vidéo(s) (${m.videos.filter((v) => v.passage).length} avec passage), ${m.articles.length} article(s), ${m.photos.length} photo(s)`);
  }
  await jugerArticles(list, sents).catch((e) => console.log(`  articles non relus par l'IA (${String(e.message).slice(0, 80)})`));
  writeFileSync(path.join(OUT, FILE), render(list, { lang, yt: ytKeys().length > 0, duree: Number(tr.duration) || 0 }) + "\n");
  writeFileSync(path.join(OUT, "recherche.json"), JSON.stringify({ lang, moments: list }, null, 1));   // pour l'ajout automatique au montage
  console.log(`✔ ${path.join(OUT, FILE)}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main().catch((e) => {
  console.error("⚠ recherche interrompue : " + e.message);
  try { mkdirSync(OUT, { recursive: true }); writeFileSync(path.join(OUT, FILE), `Recherche interrompue : ${e.message}\n`); } catch {}
});
