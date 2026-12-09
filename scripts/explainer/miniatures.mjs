// MINIATURES YouTube du Faceless : HORIZONTALE 1280×720 (première) + VERTICALE 1080×1920 (direct vertical), à chaque fois
// que la vidéo existe dans ce format. Aucune demande d'IA en plus : le texte vient de la même réponse que le titre
// (content/miniature.json, écrit par plan.mjs). Image : la photo la plus forte du plan, sinon une image de la vidéo.
// Jamais de photo de toi (chaîne arabe). Logo : celui de la chaîne de la langue. Jamais bloquant.
import { existsSync, readFileSync, writeFileSync, mkdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Chrome } from "./render.mjs";

const url = (p) => pathToFileURL(path.resolve(p)).href;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const fonts = path.resolve("templates/explainer/fonts");
let m = {};
try { m = JSON.parse(readFileSync("content/miniature.json", "utf8")); } catch { console.log("::warning::miniature.json absent : texte tiré du titre"); }
let texte = String(m.text || "").trim();
if (!texte) {
  const t = (readFileSync("output/youtube-metadata.txt", "utf8").match(/^Titre:\s*(.+)$/m) || [])[1] || "";
  texte = t.split(/\s[|:–—-]\s|[:؟?!]/)[0].split(/\s+/).slice(0, 5).join(" ");
}
if (!texte) { console.log("::warning::Miniatures non faites : pas de texte."); process.exit(0); }
const rtl = /[؀-ۿ]/.test(texte);
const mots = texte.split(/\s+/); const fin = mots.length > 2 ? mots.splice(-Math.ceil(mots.length / 3)).join(" ") : "";
const html = (w, h, img, vertical) => `<!doctype html><html lang="${rtl ? "ar" : "fr"}" dir="${rtl ? "rtl" : "ltr"}"><head><meta charset="utf-8"><style>
@font-face{font-family:"Cairo";font-weight:800;src:url(${url(path.join(fonts, "cairo-arabic-800-normal.woff2"))})}
html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:#071022}
.bg{position:absolute;inset:0;background:#0b1a33 url("${img ? url(img) : ""}") center/cover no-repeat;filter:saturate(1.15) contrast(1.08)}
.sh{position:absolute;inset:0;background:${vertical
    ? "linear-gradient(180deg,rgba(4,8,18,.15) 0%,rgba(4,8,18,.55) 30%,rgba(4,8,18,.88) 55%,rgba(4,8,18,.55) 80%,rgba(4,8,18,.25) 100%)"
    : `linear-gradient(${rtl ? "270deg" : "90deg"},rgba(4,8,18,.92) 0%,rgba(4,8,18,.78) 45%,rgba(4,8,18,.15) 100%)`}}
.t{position:absolute;${vertical ? `left:60px;right:60px;top:${Math.round(h * 0.33)}px;height:${Math.round(h * 0.38)}px;text-align:center`
    : `${rtl ? "right" : "left"}:60px;width:${Math.round(w * 0.6)}px;top:110px;bottom:90px`};display:flex;flex-direction:column;justify-content:center;
  font-family:"Cairo",sans-serif;font-weight:800;color:#fff;line-height:1.12;text-shadow:0 6px 18px rgba(0,0,0,.85);-webkit-text-stroke:3px #000;paint-order:stroke fill}
.t b{color:#ffcc33;display:block}
.logo{position:absolute;top:${vertical ? 50 : 26}px;${rtl ? "right" : "left"}:${vertical ? 40 : 28}px;height:${vertical ? 130 : 100}px}
</style></head><body><div class="bg"></div><div class="sh"></div>${m.logo && existsSync(m.logo) ? `<img class="logo" src="${url(m.logo)}">` : ""}
<div class="t" id="t">${esc(mots.join(" "))}${fin ? `<b>${esc(fin)}</b>` : ""}</div>
<script>window.fit=async()=>{await document.fonts.ready;const t=document.getElementById("t");let s=${vertical ? 150 : 120};
t.style.fontSize=s+"px";while((t.scrollHeight>t.clientHeight||t.scrollWidth>t.clientWidth)&&s>48){s-=4;t.style.fontSize=s+"px";}return s;}</script></body></html>`;

function image(format) {
  if (m.image && existsSync(m.image)) return m.image;
  const v = `output/explainer-${format}.mp4`;
  if (!existsSync(v)) return null;
  try {
    const d = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", v]).toString()) || 20;
    const f = `/tmp/mini-${format}.jpg`;
    execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String((d * 0.22).toFixed(2)), "-i", v, "-frames:v", "1", "-q:v", "2", f]);
    return existsSync(f) ? f : null;
  } catch { return null; }
}

mkdirSync("output", { recursive: true });
for (const [format, w, h] of [["horizontal", 1280, 720], ["vertical", 1080, 1920]]) {
  if (!existsSync(`output/explainer-${format}.mp4`)) continue;      // une miniature par format réellement produit
  const c = new Chrome();
  try {
    await c.start(w, h);
    const page = `/tmp/miniature-${format}.html`;
    writeFileSync(page, html(w, h, image(format), format === "vertical"));
    await c.send("Page.navigate", { url: url(page) });
    for (let i = 0; i < 100; i++) { if (await c.eval("typeof window.fit==='function'&&document.readyState==='complete'")) break; await new Promise((r) => setTimeout(r, 50)); }
    await c.eval("fit()");
    let q = 92, buf;
    do { buf = Buffer.from((await c.send("Page.captureScreenshot", { format: "jpeg", quality: q })).data, "base64"); q -= 8; } while (buf.length > 1_900_000 && q > 50);
    const out = `output/miniature-${format === "vertical" ? "verticale" : "horizontale"}.jpg`;
    writeFileSync(out, buf);
    console.log(`Miniature ${format} ${w}×${h} : ${out} (${Math.round(statSync(out).size / 1024)} Ko) — « ${texte} »`);
  } catch (e) { console.log(`::warning::Miniature ${format} non faite : ${e.message}`); }
  finally { c.stop(); }
}
