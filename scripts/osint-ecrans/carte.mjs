// 🗺️ Carte du pays du live, pour la FENÊTRE CAMÉRA des écrans d'un live SANS VISAGE (Gulf Think-Tank) : au lieu d'un cadre
// noir vide, le pays réel (frontières vraies, voisins, mer), sa capitale qui pulse. Image 646×636, aucune lettre, aucun drapeau
// « parachuté ». Usage : node carte.mjs <code pays ISO2> <sortie.png>   (dépendances : world-atlas, topojson-client, d3-geo)
// MINIATURE (même carte, 1280×720) : node carte.mjs <code> <sortie.jpg> miniature "<texte choc>" "<sous-titre>" <logo.png>
//   → carte réelle à droite, vrai drapeau qui flotte en haut à gauche (jamais rogné, jamais flouté), texte jaune + sous-titre blanc.
import { writeFileSync } from "fs";
import { createRequire } from "module";
import path from "path";
import { existsSync } from "fs";
import { pathToFileURL } from "url";
import { Chrome } from "../explainer/render.mjs";
const req = createRequire(process.cwd() + "/");
const world = req("world-atlas/countries-50m.json");
const { feature } = req("topojson-client");
const { geoMercator, geoPath } = req("d3-geo");

const [code = "", sortie = "carte.png", mode = "camera", texte = "", sous = "", logo = ""] = process.argv.slice(2);
const MINI = mode === "miniature";
const url = (p) => pathToFileURL(path.resolve(p)).href;
const esc = (s) => String(s).replace(/[&<>"]/g, (x) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[x]);
const RACINE = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
// code ISO2 → id numérique world-atlas + capitale [lon, lat]
const P = { sa: ["682", [46.72, 24.69]], ae: ["784", [54.37, 24.45]], kw: ["414", [47.98, 29.37]], om: ["512", [58.41, 23.59]],
  qa: ["634", [51.53, 25.29]], bh: ["048", [50.59, 26.23]], ye: ["887", [44.21, 15.35]], ir: ["364", [51.39, 35.69]],
  iq: ["368", [44.36, 33.31]], il: ["376", [35.21, 31.77]], ps: ["275", [35.2, 31.9]], jo: ["400", [35.93, 31.95]],
  sy: ["760", [36.29, 33.51]], lb: ["422", [35.5, 33.89]], eg: ["818", [31.24, 30.04]], tr: ["792", [32.85, 39.93]],
  us: ["840", [-77.04, 38.9]], ru: ["643", [37.62, 55.75]], ua: ["804", [30.52, 50.45]], cn: ["156", [116.4, 39.9]],
  fr: ["250", [2.35, 48.86]], sd: ["729", [32.53, 15.5]], ly: ["434", [13.19, 32.89]] };
const c = P[code.toLowerCase()];
if (!c) { console.log(`Pays « ${code} » sans carte : fenêtre caméra laissée telle quelle.`); process.exit(2); }
const W = MINI ? 1280 : 646, H = MINI ? 720 : 636;
const pays = feature(world, world.objects.countries).features;
const cible = pays.find((f) => f.id === c[0]);
// grands pays (USA, Russie, Chine) : cadrage sur la partie principale (pas l'Alaska ni les îles lointaines)
const zone = cible.geometry.type === "MultiPolygon" && ["840", "643", "250"].includes(c[0])
  ? { ...cible, geometry: { type: "Polygon", coordinates: cible.geometry.coordinates.sort((a, b) => b[0].length - a[0].length)[0] } } : cible;
const proj = geoMercator().fitExtent(MINI ? [[600, 50], [W - 40, H - 50]] : [[60, 60], [W - 60, H - 60]], zone);
const chemin = geoPath(proj);
const [cx, cy] = proj(c[1]);
const voisins = pays.filter((f) => f !== cible).map((f) => chemin(f)).filter(Boolean);
const html = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:#071318}
.bg{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 50%,#123a3f 0%,#081418 55%,#030507 100%)}
.vg{position:absolute;inset:0;box-shadow:inset 0 0 120px rgba(0,0,0,.85)}</style></head><body><div class="bg"></div>
<svg width="${W}" height="${H}" style="position:absolute;inset:0"><defs>
<radialGradient id="terre" cx="55%" cy="45%" r="70%"><stop offset="0" stop-color="#2f6b4a"/><stop offset=".6" stop-color="#173a29"/><stop offset="1" stop-color="#0b1f16"/></radialGradient>
<filter id="relief"><feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="4" seed="9"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .35 0"/><feComposite in2="SourceGraphic" operator="in"/><feBlend in2="SourceGraphic" mode="multiply"/></filter>
<radialGradient id="feu" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffcf4a" stop-opacity=".95"/><stop offset=".35" stop-color="#ff3b1f" stop-opacity=".7"/><stop offset="1" stop-color="#ff3b1f" stop-opacity="0"/></radialGradient></defs>
${voisins.map((v) => `<path d="${v}" fill="#141c20" stroke="#2a3a40" stroke-width="1.2"/>`).join("")}
<path d="${chemin(cible)}" fill="url(#terre)" stroke="#9fd6b0" stroke-width="2.5" filter="url(#relief)"/>
<circle cx="${cx}" cy="${cy}" r="70" fill="none" stroke="#ff3b1f" stroke-opacity=".35" stroke-width="2"/>
<circle cx="${cx}" cy="${cy}" r="120" fill="none" stroke="#ff3b1f" stroke-opacity=".18" stroke-width="2"/>
<circle cx="${cx}" cy="${cy}" r="80" fill="url(#feu)"/><circle cx="${cx}" cy="${cy}" r="8" fill="#fff6c8"/></svg>
${MINI ? miniHtml() : ""}<div class="vg"></div></body></html>`;
function miniHtml() {
  const F = path.join(RACINE, "templates/explainer/fonts"), drap = path.join(RACINE, `assets/drapeaux/${code.toLowerCase()}.svg`);
  return `<style>@font-face{font-family:T;font-weight:900;src:url(${url(path.join(F, "cairo-arabic-900-normal.woff2"))})}
@font-face{font-family:T;font-weight:900;src:url(${url(path.join(F, "cairo-latin-900-normal.woff2"))});unicode-range:U+0000-024F}
.sh{position:absolute;inset:0;background:linear-gradient(to left,rgba(3,5,7,0) 40%,rgba(3,5,7,.88) 70%)}
.t{position:absolute;left:40px;top:250px;width:720px;bottom:105px;display:flex;flex-direction:column;justify-content:center;direction:rtl;
  font:900 132px/1.05 T,sans-serif;color:#FFE500;-webkit-text-stroke:7px #000;paint-order:stroke fill;text-shadow:0 10px 40px rgba(0,0,0,.9);text-align:left}
.t b{display:block;color:#fff;font-size:50px;-webkit-text-stroke:5px #000;margin-top:10px}
.drap{position:absolute;top:0;left:0;width:400px;height:250px;opacity:.95;
  -webkit-mask-image:linear-gradient(to right,#000 0%,#000 60%,transparent 100%),linear-gradient(to bottom,#000 60%,transparent 100%);-webkit-mask-composite:source-in}
.drap img{width:100%;height:100%;object-fit:fill;filter:url(#onde);transform:perspective(900px) rotateY(12deg) skewY(-3deg)}
.plis{position:absolute;inset:0;mix-blend-mode:soft-light;background:repeating-linear-gradient(80deg,rgba(255,255,255,.55) 0,rgba(0,0,0,0) 70px,rgba(0,0,0,.7) 140px,rgba(0,0,0,0) 210px,rgba(255,255,255,.55) 280px)}
.logo{position:absolute;bottom:22px;left:30px;height:78px;filter:drop-shadow(0 4px 10px #000);z-index:3}</style>
<svg width="0" height="0" style="position:absolute"><filter id="onde"><feTurbulence type="fractalNoise" baseFrequency="0.006 0.003" numOctaves="1" seed="4"/><feDisplacementMap in="SourceGraphic" scale="26" xChannelSelector="R" yChannelSelector="G"/></filter></svg>
<div class="sh"></div>${existsSync(drap) ? `<div class="drap"><img src="${url(drap)}"><div class="plis"></div></div>` : ""}
<div class="t" id="t"><span>${esc(texte)}</span>${sous ? `<b>${esc(sous)}</b>` : ""}</div>${logo && existsSync(logo) ? `<img class="logo" src="${url(logo)}">` : ""}
<script>window.fit=async()=>{await document.fonts.ready;const t=document.getElementById("t");let s=132;
while((t.scrollHeight>t.clientHeight||t.scrollWidth>t.clientWidth)&&s>56){s-=4;t.firstChild.style.fontSize=s+"px";t.style.fontSize=s+"px";}return s;}</script>`;
}
writeFileSync("/tmp/carte-ecrans.html", html);
const ch = new Chrome();
try {
  await ch.start(W, H);
  await ch.send("Page.navigate", { url: "file:///tmp/carte-ecrans.html" });
  for (let i = 0; i < 100; i++) { if (await ch.eval("document.readyState==='complete'")) break; await new Promise((r) => setTimeout(r, 50)); }
  if (MINI) await ch.eval("window.fit && window.fit()");
  await new Promise((r) => setTimeout(r, 600));
  const fmt = /\.jpe?g$/i.test(sortie) ? { format: "jpeg", quality: 92 } : { format: "png" };
  writeFileSync(sortie, Buffer.from((await ch.send("Page.captureScreenshot", fmt)).data, "base64"));
} finally { ch.stop(); }
console.log(`Carte ${code} → ${sortie}`);
