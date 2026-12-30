// 🖼 MINIATURE 16:9 (1280×720) DE LA WAR ROOM — image IA + texte, à partir de ce que le workflow a déjà écrit et vérifié :
//   • grand titre = le 1er titre YouTube de youtube.txt (provocateur, déjà choisi), chiffres en rouge ;
//   • bandeau rouge = les catégories des 3 dossiers les plus choc (ex. « SCANDALE · SANTÉ · FAIT DIVERS ») ;
//   • pastille blanche = le chiffre le plus choc de la soirée (sinon « N DOSSIERS EXPLOSIFS ») ;
//   • FOND : image CRÉÉE par l'IA (Gemini image) qui MONTRE le sujet le plus choc — plus de portrait (règle du 28/12/2026) ;
//     ni personne réelle reconnaissable ni texte dans l'image (le texte est posé par-dessus, sans faute possible) ;
//   • AR (Gulf Think-Tank) : drapeau(x) du pays traité en plus (assets/drapeaux, jamais au hasard).
// Jamais « LIVE MAINTENANT », jamais « première ». Rien ne fait échouer le workflow : en cas de souci, pas de miniature.
// + 🏷 BANDEAU TITRE pour OBS : PNG transparent 1080×1920, bande pleine largeur en haut (ne couvre pas la tête, position réglable
//   dans OBS), gros texte lisible sur téléphone : titre YouTube + catégories → <dossier>/titre.png (même règles, FR comme AR).
// Usage : node scripts/warroom/miniature.mjs <dossier contenant warroom.json + youtube.txt>   → <dossier>/miniature.jpg + titre.png
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { imageIA, imageControlee } from "../lib/image-ia.mjs";
import os from "node:os";
import path from "node:path";

const RACINE = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const net = (s) => String(s || "").replace(/\s+/g, " ").trim();
const esc = (s) => net(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/ ([?!:;»])/g, "\u00a0$1").replace(/« /g, "«\u00a0");
const chromePath = () => [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  "/snap/bin/chromium", "/opt/google/chrome/chrome"].filter(Boolean).find((p) => existsSync(p)) || null;

/** 1er titre proposé dans youtube.txt (1re ligne « - … » ou « • … »), sinon ligne 1. */
export function titreYoutube(txt) {
  const L = String(txt || "").split(/\r?\n/).map((l) => l.trim());
  const t = L.find((l) => /^[-•]\s+\S/.test(l));
  return net((t || L.find(Boolean) || "").replace(/^[-•]\s+/, ""));
}

/** Rouge sur les chiffres ; sans chiffre, rouge sur le dernier mot (hors ponctuation). */
export function surligne(titre) {
  const h = esc(titre).replace(/(\p{L})-(\p{L})/gu, "$1\u2011$2");
  if (/\d/.test(h)) return h.replace(/(\d[\d\s.,]*\d|\d)(\s*(?:%|€|millions?|milliards?|M€|Md€))?/g, (m) => `<b>${m}</b>`);
  return h.replace(/([^\s?!.…]+)([\s\u00a0]*[?!.…]*)$/, "<b>$1</b>$2");
}

export function contenu(dir) {
  const W = JSON.parse(readFileSync(path.join(dir, "warroom.json"), "utf8"));
  const lang = W.lang === "ar" ? "ar" : (W.lang || "fr");
  let yt = ""; try { yt = readFileSync(path.join(dir, "youtube.txt"), "utf8"); } catch {}
  const dossiers = (W.segments || []).filter((s) => s.type === "dossier");
  const forts = [...dossiers].sort((a, b) => (b.choc || 0) - (a.choc || 0));
  const titre = titreYoutube(yt) || net(forts[0]?.titre) || (lang === "ar" ? "ما لا يقولونه لكم" : "Ce qu'on ne vous dit pas");
  const cats = [...new Set(forts.map((d) => net(d.categorie).toUpperCase()).filter(Boolean))].slice(0, 3);
  const c = forts.find((d) => d.chiffre && net(d.chiffre.valeur || d.chiffre));
  const chiffre = c ? net(c.chiffre.valeur || c.chiffre) : "";
  const avecChiffre = chiffre ? `${chiffre} ${net(c.chiffre.libelle || "")}`.trim() : "";
  const pastille = avecChiffre && avecChiffre.length <= 30 ? avecChiffre : (lang === "ar" ? `${dossiers.length} ملفات الليلة` : `${dossiers.length} DOSSIERS EXPLOSIFS`);
  const textes = [titre, ...dossiers.map((d) => `${d.titre || ""} ${d.lieu || ""} ${d.pays || ""}`)];
  const sujet = forts[0] ? [forts[0].titre, forts[0].categorie, forts[0].lieu || forts[0].pays].map(net).filter(Boolean).join(" — ") : "";
  return { lang, sujet, titre, bandeau: lang === "ar" ? "الليلة · عاجل" : (cats.join(" · ") || "CE SOIR"), pastille: pastille.slice(0, 60), textes };
}

export function consigneImage({ lang, titre, sujet }) {
  const ar = lang === "ar";
  return `Create an ultra click-worthy YouTube thumbnail background image (16:9), photorealistic press photography, cinematic dramatic light, strong contrast.
It must SHOW the core event or object of this news story so a viewer understands the subject at first sight.
STORY: ${sujet}
TITLE: ${titre}
Composition: the main subject, big and sharp, fills the ${ar ? "left" : "right"} half; the other half is darker and simple, because large text will be added there.
STRICT RULES: no text, no letters, no numbers, no logos, no watermark, no flags. No real or recognizable person (no politician, ruler or public figure): people, if any, are anonymous (from behind, in shadow). No religious symbols. No blood or wounds.`;
}

export async function html({ lang, titre, bandeau, pastille, textes, fond }) {
  const ar = lang === "ar";
  let drap = "";
  if (ar) { try { const { paysDe, htmlDrapeaux } = await import("../lib/drapeaux.mjs"); drap = htmlDrapeaux(paysDe(textes), { cote: "left", haut: 470, largeur: 220 }); } catch {} }
  const police = ar ? "'Noto Naskh Arabic','Noto Sans Arabic','DejaVu Sans',sans-serif" : "'Noto Sans','Inter','DejaVu Sans',Arial,sans-serif";
  const zone = ar ? "right:44px;width:800px" : "left:40px;width:800px";
  return `<!doctype html><html dir="${ar ? "rtl" : "ltr"}"><head><meta charset="utf-8"><style>
body{margin:0;width:1280px;height:720px;overflow:hidden;font-family:${police};
 background:#0a0203}
.fond{position:absolute;inset:0;width:1280px;height:720px;object-fit:cover}
.voile{position:absolute;inset:0;background:linear-gradient(${ar ? "270deg" : "90deg"},rgba(8,2,3,.9) 0%,rgba(8,2,3,.65) 45%,rgba(8,2,3,0) 72%)}
.z{position:absolute;top:36px;bottom:40px;${zone};display:flex;flex-direction:column;gap:22px;align-items:flex-start}
.lab{background:#d0141f;color:#fff;font-weight:900;font-size:38px;padding:8px 20px;letter-spacing:.5px;max-width:100%;box-sizing:border-box}
.t{flex:1;min-height:0;font-weight:900;font-size:128px;line-height:.98;color:#fff;letter-spacing:${ar ? "0" : "-2px"};text-shadow:6px 6px 0 #000;text-transform:${ar ? "none" : "uppercase"};overflow:hidden}
.t b{color:#ff2a37;white-space:nowrap}
.s{font-weight:900;font-size:44px;line-height:1.1}
.s span{background:#fff;color:#111;padding:2px 12px;text-transform:uppercase}
</style></head><body>${fond ? `<img class="fond" src="${pathToFileURL(fond).href}">` : ""}<div class="voile"></div>${drap}
<div class="z"><div class="lab">${esc(bandeau)}</div><div class="t">${surligne(titre)}</div><div class="s"><span>${esc(pastille)}</span></div></div>
<script>(function(){var t=document.querySelector('.t');for(var i=0;i<40&&t.scrollHeight>t.clientHeight+1;i++)t.style.fontSize=(parseFloat(getComputedStyle(t).fontSize)*0.94)+'px';})();</script>
</body></html>`;
}

export async function miniature(dir, sortie = path.join(dir, "miniature.jpg")) {
  const chrome = chromePath();
  if (!chrome) { console.log("  miniature : Chrome introuvable → pas de miniature"); return false; }
  const tmp = mkdtempSync(path.join(os.tmpdir(), "mini-"));
  try {
    const c = contenu(dir);
    const f = path.join(tmp, "m.html"), png = path.join(tmp, "m.png");
    const fond = await imageControlee((plus) => imageIA(consigneImage(c) + plus, tmp), { titre: c.titre, sujet: c.sujet });
    // règle du 28/12 : miniature créée par l'IA ou rien — pas de repli « carte de texte »
    if (!fond) { console.log("::warning::Miniature NON créée : l'image IA a échoué (clé payante, quota ou image refusée au contrôle). Relance plus tard."); return false; }
    writeFileSync(f, await html({ ...c, fond }));
    execFileSync(chrome, ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars",
      "--allow-file-access-from-files", "--force-device-scale-factor=1", "--window-size=1280,720", `--user-data-dir=${tmp}/u`,
      `--screenshot=${png}`, pathToFileURL(f).href], { stdio: "ignore", timeout: 90000 });
    if (!existsSync(png)) throw new Error("capture absente");
    execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", png, "-q:v", "2", sortie], { stdio: "ignore", timeout: 60000 });
    console.log(`  🖼 miniature : ${sortie} (« ${c.titre} »${c.lang === "ar" ? ", sans visage" : ""})`);
    return true;
  } catch (e) { console.log(`::warning::Miniature War Room non créée (${String(e.message).slice(0, 120)}) : le reste du paquet est prêt.`); return false; }
  finally { try { rmSync(tmp, { recursive: true, force: true }); } catch {} }
}

export function titreHtml({ lang, titre, bandeau }) {
  const ar = lang === "ar";
  const police = ar ? "'Noto Naskh Arabic','Noto Sans Arabic','DejaVu Sans',sans-serif" : "'Noto Sans','Inter','DejaVu Sans',Arial,sans-serif";
  return `<!doctype html><html dir="${ar ? "rtl" : "ltr"}"><head><meta charset="utf-8"><style>
html,body{margin:0;width:1080px;height:1920px;background:transparent;font-family:${police}}
.b{position:absolute;top:0;left:0;right:0;background:linear-gradient(#0b0b0d,#1a1016);border-top:10px solid #d0141f;border-bottom:6px solid #d0141f;text-align:center;padding:10px 20px 14px}
.k{color:#ffcf3a;font-weight:900;font-size:28px;letter-spacing:${ar ? "0" : "3px"};white-space:nowrap}
.t{font-weight:900;color:#f6efe4;font-size:72px;line-height:1.08;text-shadow:3px 3px 0 #000;text-transform:${ar ? "none" : "uppercase"}}
.t b{color:#ff3b45;white-space:nowrap}
</style></head><body><div class="b"><div class="k">${esc(bandeau)}</div><div class="t">${surligne(titre)}</div></div>
<script>(function(){var t=document.querySelector('.t'),k=document.querySelector('.k');
for(var i=0;i<30&&t.offsetHeight>parseFloat(getComputedStyle(t).fontSize)*1.08*2+6;i++)t.style.fontSize=(parseFloat(getComputedStyle(t).fontSize)*0.94)+'px';
for(var j=0;j<30&&k.scrollWidth>k.clientWidth+1;j++)k.style.fontSize=(parseFloat(getComputedStyle(k).fontSize)*0.94)+'px';})();</script></body></html>`;
}

export async function bandeauTitre(dir, sortie = path.join(dir, "titre.png")) {
  const chrome = chromePath();
  if (!chrome) { console.log("  titre : Chrome introuvable → pas de bandeau"); return false; }
  const tmp = mkdtempSync(path.join(os.tmpdir(), "titre-"));
  try {
    const f = path.join(tmp, "t.html");
    writeFileSync(f, titreHtml(contenu(dir)));
    execFileSync(chrome, ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars", "--default-background-color=00000000",
      "--allow-file-access-from-files", "--force-device-scale-factor=1", "--window-size=1080,1920", `--user-data-dir=${tmp}/u`,
      `--screenshot=${sortie}`, pathToFileURL(f).href], { stdio: "ignore", timeout: 90000 });
    if (!existsSync(sortie)) throw new Error("capture absente");
    console.log(`  🏷 bandeau titre OBS : ${sortie}`);
    return true;
  } catch (e) { console.log(`::warning::Bandeau titre non créé (${String(e.message).slice(0, 120)}) : le reste du paquet est prêt.`); return false; }
  finally { try { rmSync(tmp, { recursive: true, force: true }); } catch {} }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const d = process.argv[2] || "output/warroom";
  await miniature(d);
  await bandeauTitre(d);
}
