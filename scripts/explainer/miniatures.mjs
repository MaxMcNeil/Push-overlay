// MINIATURES YouTube du Faceless, TOUJOURS 1280×720 (une miniature YouTube n'est jamais verticale) :
//   - « premiere » : quand la vidéo horizontale existe (première YouTube) ;
//   - « direct »   : quand la vidéo verticale existe (direct vertical) — autre photo, texte de l'autre côté, bandeau « مباشر ».
// Texte : même réponse IA que le titre (content/miniature.json, écrit par plan.mjs).
// IMAGE (refait le 22/12/2026 : les miniatures montraient un logo d'agence ou une image de la vidéo elle-même → « aucun sens ») :
//   1. une image CRÉÉE pour le sujet par Gemini image (clé payante, ~0,04 $ l'image) : scène photoréaliste de ce que raconte
//      la vidéo, sans texte, sans logo, sans personne réelle reconnaissable (zéro risque juridique), sujet du côté opposé au texte ;
//   2. sinon une photo du plan, SEULEMENT si c'est une vraie photo (photo_ok.py refuse logos, captures, écrans animés) ;
//   3. sinon un fond graphique au drapeau du pays — JAMAIS une image de la vidéo (texte sur texte).
// Jamais de photo de toi (chaîne arabe). Logo : celui de la chaîne de la langue. Jamais bloquant.
import { imageControlee } from "../lib/image-ia.mjs";
import { existsSync, readFileSync, writeFileSync, mkdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Chrome } from "./render.mjs";
import { paysDe, htmlDrapeaux } from "../lib/drapeaux.mjs";
import { geminiKeys, modePayant } from "../lib/llm.mjs";

const url = (p) => pathToFileURL(path.resolve(p)).href;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const fonts = path.resolve("templates/explainer/fonts");
let m = {};
try { m = JSON.parse(readFileSync("content/miniature.json", "utf8")); } catch { console.log("::warning::miniature.json absent : texte tiré du titre"); }
// mots bannis de TOUTES les miniatures (consigne du 15/12/2026) : « LIVE MAINTENANT », « EN DIRECT », « مباشر »…
const SANS_LIVE = /\b(?:live|lives|maintenant|now|en\s+direct|direct|in\s+diretta|diretta)\b|(?:مباشرة?|الآن|لايف)|[●🔴]/giu;
const propre = (t) => String(t || "").replace(SANS_LIVE, " ").replace(/\s+/g, " ").trim().replace(/^[\s:–—|·,-]+|[\s:–—|·,-]+$/g, "");
let texte = propre(m.text);
if (!texte) {
  const t = (readFileSync("output/youtube-metadata.txt", "utf8").match(/^Titre:\s*(.+)$/m) || [])[1] || "";
  texte = propre(t.split(/\s[|:–—-]\s|[:؟?!]/)[0]).split(/\s+/).slice(0, 5).join(" ");
}
if (!texte) { console.log("::warning::Miniatures non faites : pas de texte."); process.exit(0); }
const rtl = /[؀-ۿ]/.test(texte);
// chaîne arabe : le drapeau du pays dont parle la vidéo, toujours (règle du 20/12/2026) — pays décidé par plan.mjs, sinon lu dans le titre
const pays = (rtl || m.lang === "ar") ? (Array.isArray(m.pays) && m.pays.length ? m.pays : paysDe([texte, m.text,
  (() => { try { return readFileSync("output/youtube-metadata.txt", "utf8"); } catch { return ""; } })()])) : [];
if (rtl || m.lang === "ar") console.log(pays.length ? `Drapeau(x) sur les miniatures : ${pays.join(", ")}` : "::warning::Aucun pays reconnu : miniatures sans drapeau.");
const mots = texte.split(/\s+/); const fin = mots.length > 2 ? mots.splice(-Math.ceil(mots.length / 3)).join(" ") : "";
const W = 1280, H = 720;
// DRAPEAU INTÉGRÉ (demande du 22/12/2026 : « pas un drapeau parachuté ») : le vrai drapeau (dessin officiel, jamais redessiné),
// qui flotte comme un tissu (ondulation + plis d'ombre et de lumière) et se fond dans l'image côté texte — comme sur les
// habillages des chaînes d'info. Deux pays : deux drapeaux qui se rejoignent.
const DIR_DRAP = path.resolve("assets/drapeaux");
function drapeauIntegre(codes, side) {
  const ok = (codes || []).filter((c) => existsSync(path.join(DIR_DRAP, `${c}.svg`))).slice(0, 2);
  if (!ok.length) return "";
  const w = ok.length === 2 ? 400 : 560, h = Math.round(w * 0.75);   // drapeaux 4:3 : jamais rognés (épée saoudienne entière)
  const fondu = side === "right" ? "to left" : "to right";
  const imgs = ok.map((c, i) => `<div class="dw" style="${side}:${i * (w - 60)}px;width:${w}px">
<img src="${url(path.join(DIR_DRAP, `${c}.svg`))}" style="width:100%;height:100%;object-fit:fill;filter:url(#onde)">
<div class="plis"></div></div>`).join("");
  return `<svg width="0" height="0" style="position:absolute"><filter id="onde" x="-5%" y="-5%" width="110%" height="110%">
<feTurbulence type="fractalNoise" baseFrequency="0.006 0.003" numOctaves="1" seed="4"/><feDisplacementMap in="SourceGraphic" scale="26" xChannelSelector="R" yChannelSelector="G"/></filter></svg>
<style>.drap{position:absolute;top:0;${side}:0;width:${ok.length === 2 ? 2 * w - 60 : w}px;height:${h + 20}px;z-index:1;opacity:.95;
  -webkit-mask-image:linear-gradient(${fondu},#000 0%,#000 78%,transparent 100%),linear-gradient(to bottom,#000 70%,transparent 100%);-webkit-mask-composite:source-in}
.dw{position:absolute;top:-6px;height:${h}px;transform:perspective(900px) rotateY(${side === "right" ? "-" : ""}14deg) skewY(${side === "right" ? "" : "-"}3deg)}
.plis{position:absolute;inset:0;mix-blend-mode:soft-light;background:repeating-linear-gradient(${side === "right" ? "100deg" : "80deg"},
  rgba(255,255,255,.55) 0px,rgba(0,0,0,.0) 70px,rgba(0,0,0,.7) 140px,rgba(0,0,0,0) 210px,rgba(255,255,255,.55) 280px)}</style>
<div class="drap">${imgs}</div>`;
}
const html = (img, live) => {
  const side = (rtl !== live) ? "right" : "left";              // direct : texte du côté opposé à la première
  const deg = side === "right" ? "270deg" : "90deg";
  return `<!doctype html><html lang="${rtl ? "ar" : "fr"}" dir="${rtl ? "rtl" : "ltr"}"><head><meta charset="utf-8"><style>
@font-face{font-family:"Cairo";font-weight:800;src:url(${url(path.join(fonts, "cairo-arabic-800-normal.woff2"))})}
html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:#071022}
.bg{position:absolute;inset:0;background:#0b1a33 url("${img ? url(img) : ""}") center/cover no-repeat;filter:saturate(1.2) contrast(1.1)}
${!img ? `.bg{background:radial-gradient(ellipse at ${side === "right" ? "25%" : "75%"} 50%,${fondCouleur} 0%,#081226 62%,#03060d 100%)}` : ""}
.sh{position:absolute;inset:0;z-index:0;background:linear-gradient(${deg},rgba(4,8,18,.88) 0%,rgba(4,8,18,.62) 42%,rgba(4,8,18,0) 70%)}
.vg{position:absolute;inset:0;box-shadow:inset 0 0 140px rgba(0,0,0,.55)}
.t{z-index:5;position:absolute;${side}:46px;width:${Math.round(W * 0.58)}px;top:${pays.length ? 300 : 70}px;bottom:${m.logo && existsSync(m.logo) ? 120 : 50}px;display:flex;flex-direction:column;justify-content:center;
  font-family:"Cairo",sans-serif;font-weight:800;color:#fff;line-height:1.12;text-shadow:0 6px 18px rgba(0,0,0,.85);-webkit-text-stroke:5px #000;paint-order:stroke fill;text-align:${side}}
.t b{color:#ffcc33;display:block}
.logo{position:absolute;bottom:24px;${side}:28px;height:84px;filter:drop-shadow(0 4px 10px rgba(0,0,0,.8))}
.live{position:absolute;top:${m.logo && existsSync(m.logo) ? 140 : 30}px;${side}:28px;background:#d61420;color:#fff;font-family:"Cairo",sans-serif;font-weight:800;
  font-size:40px;line-height:1;padding:12px 24px;border-radius:12px;display:flex;align-items:center;gap:14px}
.live i{width:18px;height:18px;border-radius:50%;background:#fff;display:inline-block}
</style></head><body><div class="bg"></div><div class="sh"></div><div class="vg"></div>${m.logo && existsSync(m.logo) ? `<img class="logo" src="${url(m.logo)}">` : ""}

${drapeauIntegre(pays, side)}
<div class="t" id="t">${esc(mots.join(" "))}${fin ? `<b>${esc(fin)}</b>` : ""}</div>
<script>window.fit=async()=>{await document.fonts.ready;const t=document.getElementById("t");let s=150;
t.style.fontSize=s+"px";while((t.scrollHeight>t.clientHeight||t.scrollWidth>t.clientWidth)&&s>48){s-=4;t.style.fontSize=s+"px";}return s;}</script></body></html>`;
};

const NOMS = { sa: "Saudi Arabia", om: "Oman", kw: "Kuwait", ae: "the United Arab Emirates", qa: "Qatar", bh: "Bahrain", ye: "Yemen",
  ir: "Iran", iq: "Iraq", eg: "Egypt", sy: "Syria", lb: "Lebanon", ps: "Palestine", jo: "Jordan", tr: "Turkey", pk: "Pakistan", us: "the United States", il: "Israel" };
const meta = (() => { try { return readFileSync("output/youtube-metadata.txt", "utf8"); } catch { return ""; } })();
// repli sans image : un fond aux couleurs du pays (jamais le drapeau flouté : celui de l'Arabie porte la chahada)
const COULEURS = { sa: "#0a7a3e", om: "#b3121f", kw: "#0f7a3c", ae: "#0f7a3c", qa: "#8a1538", bh: "#b3121f", ye: "#b3121f", iq: "#b3121f", eg: "#b3121f" };
const fondCouleur = COULEURS[pays[0]] || "#1d3d73";

// vraie photo ? (refuse logos, captures d'écran, écrans de la vidéo)
function vraiePhoto(p) {
  if (!p || !existsSync(p)) return false;
  try { const r = execFileSync("python3", ["scripts/explainer/photo_ok.py", p]).toString().trim(); console.log(`  photo « ${path.basename(p)} » : ${r}`); return r.startsWith("oui"); }
  catch { return false; }
}

// image créée pour le sujet par Gemini image. sujetCote : côté où placer la scène (l'autre moitié reste sombre pour le texte)
async function imageIA(sujetCote, variante, plus = "") {
  const key = geminiKeys()[0];
  if (!key) return null;
  if (!modePayant()) { console.log("  image IA : pas de clé payante → pas d'image créée (les clés gratuites ne font pas d'images)"); return null; }
  const titre = (meta.match(/^Titre:\s*(.+)$/m) || [])[1] || "";
  const desc = (meta.split(/^Description :\s*$/m)[1] || "").split(/\n\s*\n/)[0].slice(0, 700);
  const lieu = pays.map((c) => NOMS[c]).filter(Boolean).join(" and ");
  const prompt = `Create an image that looks like a REAL PHOTOGRAPH taken by a press photojournalist (Reuters / AFP style) for a YouTube thumbnail (16:9).
It must NOT look AI-generated: real camera, natural light, real textures, natural skin, slight film grain, imperfect real-world details, no plastic or glossy look, no over-saturated colors, no fantasy.
It must clearly SHOW the core event of this story, so that a viewer understands the subject at first sight:
TITLE: ${titre}
HOOK: ${texte}
STORY: ${desc}
${lieu ? `The country must be recognizable at first sight: ${lieu}. Integrate a real, recognizable visual cue of this country that fits the story (its typical landscape, its famous skyline or landmark seen in the background, local clothing such as thobe and shemagh, local architecture, local license plates without readable text).` : ""}
${variante ? "Use a different camera angle and moment of the story than a typical first shot (closer, more intense)." : ""}
Composition: the main subject fills the ${sujetCote} half of the frame, sharp and well lit; the other half is darker and simpler (out-of-focus background) because large text will be added there later.
STRICT RULES: no text, no letters, no numbers, no logos, no watermark, no flags. No real or recognizable person, no king, ruler, prince or politician: people, if any, are anonymous (seen from behind, in shadow, or faces not identifiable). No religious symbols, no mosque, no holy book. Not gory: suggest shock without blood or wounds. Strong but natural contrast, emotional, eye-catching.${plus}`;
  let noms = [];
  try {
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(20000) });
    noms = ((await r.json()).models || []).filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
      .map((m) => m.name.replace(/^models\//, "")).filter((n) => /image/.test(n) && !/imagen|tts|audio|live/.test(n));
  } catch {}
  const rang = (n) => (/gemini-3.*pro.*image/.test(n) ? 0 : /flash.*image/.test(n) && !/preview/.test(n) ? 1 : /flash.*image/.test(n) ? 2 : 3);
  noms = [...new Set([...noms.sort((a, b) => rang(a) - rang(b)), "gemini-2.5-flash-image"])].slice(0, 4);
  for (const m of noms) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: "POST", headers: { "x-goog-api-key": key, "content-type": "application/json" }, signal: AbortSignal.timeout(120000),
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "16:9" } } }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { console.log(`  image IA ${m} : refusée (${r.status} ${String(d.error?.message || "").slice(0, 120)})`); continue; }
      const part = (d.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData?.data);
      if (!part) { console.log(`  image IA ${m} : aucune image rendue (${d.candidates?.[0]?.finishReason || "?"})`); continue; }
      const f = `/tmp/mini-ia-${variante ? 2 : 1}.${/png/.test(part.inlineData.mimeType) ? "png" : "jpg"}`;
      writeFileSync(f, Buffer.from(part.inlineData.data, "base64"));
      console.log(`  image IA créée pour le sujet (${m}) : ${f}`);
      return f;
    } catch (e) { console.log(`  image IA ${m} : ${e.message}`); }
  }
  return null;
}

async function image(live, side) {
  const sujetCote = side === "right" ? "left" : "right";
  const ia = await imageControlee((plus) => imageIA(sujetCote, live, plus), { titre: (meta.match(/^Titre:\s*(.+)$/m) || [])[1] || texte, sujet: texte, pays: pays.map((c) => NOMS[c]).filter(Boolean).join(", ") });
  if (ia) return ia;
  // photo du plan : seulement une vraie photo, jamais un logo, une capture ni une image de la vidéo
  for (const p of live ? [m.image2, m.image] : [m.image, m.image2]) if (vraiePhoto(p)) return p;
  console.log(`  miniature ${live ? "direct" : "première"} : aucune image valable → fond aux couleurs du pays`);
  return null;
}

mkdirSync("output", { recursive: true });
for (const [format, nom] of [["horizontal", "premiere"], ["vertical", "direct"]]) {
  if (!existsSync(`output/explainer-${format}.mp4`)) continue;      // une miniature par vidéo réellement produite
  const live = nom === "direct";
  const c = new Chrome();
  try {
    await c.start(W, H);
    const page = `/tmp/miniature-${format}.html`;
    writeFileSync(page, html(await image(live, (rtl !== live) ? "right" : "left"), live));
    await c.send("Page.navigate", { url: url(page) });
    for (let i = 0; i < 100; i++) { if (await c.eval("typeof window.fit==='function'&&document.readyState==='complete'")) break; await new Promise((r) => setTimeout(r, 50)); }
    await c.eval("fit()");
    let q = 92, buf;
    do { buf = Buffer.from((await c.send("Page.captureScreenshot", { format: "jpeg", quality: q })).data, "base64"); q -= 8; } while (buf.length > 1_900_000 && q > 50);
    const out = `output/miniature-${nom}.jpg`;
    writeFileSync(out, buf);
    console.log(`Miniature ${nom} 1280×720 : ${out} (${Math.round(statSync(out).size / 1024)} Ko) — « ${texte} »`);
  } catch (e) { console.log(`::warning::Miniature ${nom} non faite : ${e.message}`); }
  finally { c.stop(); }
}
