// MINIATURES YouTube du Faceless, TOUJOURS 1280×720 (une miniature YouTube n'est jamais verticale) :
//   - « premiere » : quand la vidéo horizontale existe (première YouTube) ;
//   - « direct »   : quand la vidéo verticale existe (direct vertical) — autre photo, texte de l'autre côté, bandeau « مباشر ».
// Aucune demande d'IA en plus : le texte vient de la même réponse que le titre
// (content/miniature.json, écrit par plan.mjs). Image : la photo la plus forte du plan, sinon une image de la vidéo.
// Jamais de photo de toi (chaîne arabe). Logo : celui de la chaîne de la langue. Jamais bloquant.
import { existsSync, readFileSync, writeFileSync, mkdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Chrome } from "./render.mjs";
import { paysDe, htmlDrapeaux } from "../lib/drapeaux.mjs";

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
const html = (img, live) => {
  const side = (rtl !== live) ? "right" : "left";              // direct : texte du côté opposé à la première
  const deg = side === "right" ? "270deg" : "90deg";
  return `<!doctype html><html lang="${rtl ? "ar" : "fr"}" dir="${rtl ? "rtl" : "ltr"}"><head><meta charset="utf-8"><style>
@font-face{font-family:"Cairo";font-weight:800;src:url(${url(path.join(fonts, "cairo-arabic-800-normal.woff2"))})}
html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:#071022}
.bg{position:absolute;inset:0;background:#0b1a33 url("${img ? url(img) : ""}") center/cover no-repeat;filter:saturate(1.15) contrast(1.08)}
.sh{position:absolute;inset:0;background:linear-gradient(${deg},rgba(4,8,18,.92) 0%,rgba(4,8,18,.78) 45%,rgba(4,8,18,.15) 100%)}
.t{position:absolute;${side}:60px;width:${Math.round(W * 0.6)}px;top:${live ? 150 : 110}px;bottom:90px;display:flex;flex-direction:column;justify-content:center;
  font-family:"Cairo",sans-serif;font-weight:800;color:#fff;line-height:1.12;text-shadow:0 6px 18px rgba(0,0,0,.85);-webkit-text-stroke:3px #000;paint-order:stroke fill;text-align:${side}}
.t b{color:#ffcc33;display:block}
.logo{position:absolute;top:26px;${side}:28px;height:100px}
.live{position:absolute;top:${m.logo && existsSync(m.logo) ? 140 : 30}px;${side}:28px;background:#d61420;color:#fff;font-family:"Cairo",sans-serif;font-weight:800;
  font-size:40px;line-height:1;padding:12px 24px;border-radius:12px;display:flex;align-items:center;gap:14px}
.live i{width:18px;height:18px;border-radius:50%;background:#fff;display:inline-block}
</style></head><body><div class="bg"></div><div class="sh"></div>${m.logo && existsSync(m.logo) ? `<img class="logo" src="${url(m.logo)}">` : ""}

${htmlDrapeaux(pays, { cote: side === "right" ? "left" : "right", largeur: 190 })}
<div class="t" id="t">${esc(mots.join(" "))}${fin ? `<b>${esc(fin)}</b>` : ""}</div>
<script>window.fit=async()=>{await document.fonts.ready;const t=document.getElementById("t");let s=120;
t.style.fontSize=s+"px";while((t.scrollHeight>t.clientHeight||t.scrollWidth>t.clientWidth)&&s>48){s-=4;t.style.fontSize=s+"px";}return s;}</script></body></html>`;
};

function image(live) {
  const pic = live ? (m.image2 && existsSync(m.image2) ? m.image2 : null) : (m.image && existsSync(m.image) ? m.image : null);
  if (pic) return pic;
  // pas de 2e photo : une image de la vidéo (horizontale de préférence : elle remplit le 16:9), à un autre moment
  const v = ["horizontal", "vertical"].map((f) => `output/explainer-${f}.mp4`).find(existsSync);
  if (!v) return live && m.image && existsSync(m.image) ? m.image : null;
  try {
    const d = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", v]).toString()) || 20;
    const f = `/tmp/mini-${live ? "direct" : "premiere"}.jpg`;
    execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String((d * (live ? 0.55 : 0.22)).toFixed(2)), "-i", v, "-frames:v", "1", "-q:v", "2", f]);
    return existsSync(f) ? f : null;
  } catch { return null; }
}

mkdirSync("output", { recursive: true });
for (const [format, nom] of [["horizontal", "premiere"], ["vertical", "direct"]]) {
  if (!existsSync(`output/explainer-${format}.mp4`)) continue;      // une miniature par vidéo réellement produite
  const live = nom === "direct";
  const c = new Chrome();
  try {
    await c.start(W, H);
    const page = `/tmp/miniature-${format}.html`;
    writeFileSync(page, html(image(live), live));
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
