// scripts/render-video.mjs
// Rend la vidéo finale (output/final.mp4) : la vidéo d'origine n'occupe JAMAIS
// 100 % de l'écran. Elle vit dans une fenêtre arrondie, sur un fond animé
// (copie floutée + dérive de teinte), avec : hook d'ouverture, bandeau de
// headline, cartes d'analyse en split-screen, zooms punch, sous-titres mot à
// mot, emojis, flèches, ticker de disclaimers permanent, barre de progression,
// effets sonores synthétiques et transitions flash.
// Tout est généré par ffmpeg + libass : aucun service externe.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
import { paysDe } from "./lib/drapeaux.mjs";
import { CODES } from "./lib/gulf-themes.mjs";
import { cadrerPaysage } from "./lib/paysage.mjs";
import { execFileSync, spawnSync } from "child_process";
import { CONTENT_DIR, OUTPUT_DIR, findVideo, probeVideo, listFontFiles } from "./lib/util.mjs";
import { channelFor } from "./lib/channel.mjs";
import { Ass, PALETTE, c1, c3, c4, rrect, esc } from "./lib/ass.mjs";
import { measureTokens, measureLine } from "./lib/measure.mjs";
import { outroText, legalKicker, legalSequence, tickerLabel, LEGAL } from "./lib/legal.mjs";

const plan = JSON.parse(readFileSync(`${CONTENT_DIR}/plan.json`, "utf8"));
const tr = JSON.parse(readFileSync(`${CONTENT_DIR}/transcript.json`, "utf8"));
const videoPath = findVideo();
if (!videoPath) throw new Error("Aucune vidéo dans input/.");
const info = probeVideo(videoPath);
// Durées RÉELLEMENT décodables : une vidéo téléchargée (TikTok…) peut annoncer 3:58 dans l'en-tête
// alors que sa piste image est plus courte ou à fréquence variable. On mesure, on ne suppose pas.
function measureDecoded(file, kind) {
  const map = kind === "v" ? ["-map", "0:v:0", "-an"] : ["-map", "0:a:0", "-vn"];
  const r = spawnSync("ffmpeg", ["-v", "error", "-nostats", "-progress", "pipe:1", "-i", file, ...map, "-f", "null", "-"], { maxBuffer: 1 << 26 });
  const m = [...(r.stdout?.toString() || "").matchAll(/out_time_us=(\d+)/g)].pop();
  return m ? Number(m[1]) / 1e6 : 0;
}
const decV = measureDecoded(videoPath, "v");
const decA = info.hasAudio ? measureDecoded(videoPath, "a") : 0;
console.log(`Durées : conteneur ${info.duration.toFixed(1)} s | image décodée ${decV.toFixed(1)} s | audio décodé ${decA.toFixed(1)} s`);
const D = Math.min(Math.max(decV, decA, 1), info.duration || 1e9, plan.duration + 1);
// si l'image s'arrête avant le son, on fige la dernière image au lieu de couper la vidéo
const padSec = Math.max(0, D - decV);
if (padSec > 0.5) console.log(`⚠ La piste image s'arrête ${padSec.toFixed(1)} s avant la fin : dernière image figée pour ne pas couper le son.`);
const lang = plan.lang;
const rtl = lang === "ar";
// logo = chaîne de la LANGUE de la vidéo (dossier chaines/) ; aucune chaîne dans cette langue → aucun logo
const CH = channelFor(lang);
const logoFile = CH.logo;
console.log(`Logo : ${CH.why}`);
if (CH.why.startsWith("⚠")) console.log(`::warning::${CH.why}`);

// ---------- thème visuel (voir lib/styles.mjs) : absent = rendu d'origine ----------
const theme = (() => {
  try { return existsSync(`${CONTENT_DIR}/theme.json`) ? JSON.parse(readFileSync(`${CONTENT_DIR}/theme.json`, "utf8")) : {}; } catch { return {}; }
})();
const T = { radius: 26, transition: "bands", subAnim: "pop", bullet: "dot", flip: false, progress: "bottom", subsDy: 0, sfx: 0, energy: "high", frame: "white", pill: "round", hueSpeed: 24, sat: 1.6, tilt: true, ...theme };
const MV = { hueOffset: 0, subsScale: 1, flareScale: 1, bgDark: -0.2, gradSpeed: 0.03, ...(theme.micro || {}) };
const P = { ...PALETTE, ...(theme.palette || {}) };
const GRAD = theme.gradient || ["FF2E63", "08D9D6", "7B2FF7"];
const layoutRTL = rtl !== !!T.flip; // côté de la carte d'analyse (le logo et la headline ne bougent pas : identité de chaîne)
console.log(`Thème : ${theme.id || "neon-night (défaut)"}`);

// ---------- FORMAT DE SORTIE ----------
// FORMAT = auto (suit la vidéo) | vertical (1080x1920) | horizontal (1920x1080) — choisi au lancement (voir le workflow).
// Plus aucun réglage caché dans le dépôt (l'ancien content/orientation.txt est ignoré).
const srcPortrait = info.height > info.width * 1.05, srcLandscape = info.width > info.height * 1.05;
const srcKind = srcPortrait ? "verticale" : srcLandscape ? "horizontale" : "carrée";
const FORMAT = String(process.env.FORMAT || "auto").toLowerCase().trim();
let vertical = FORMAT === "vertical" ? true : FORMAT === "horizontal" ? false : info.height > info.width;
if (!["auto", "vertical", "horizontal"].includes(FORMAT)) console.log(`⚠ FORMAT « ${FORMAT} » inconnu : format automatique.`);
// cas croisés (mise en page artistique dédiée, voir plus bas)
let PORTRAIT_IN_LANDSCAPE = !vertical && srcPortrait && process.env.LAYOUT !== "shorts";
const LANDSCAPE_IN_PORTRAIT = vertical && srcLandscape && process.env.LAYOUT !== "shorts";
const W = vertical ? 1080 : 1920;
const H = vertical ? 1920 : 1080;
const FPS = info.fps;
let srcAspect = info.width / info.height;
// Vidéo horizontale en sortie verticale : si un visage est bien visible (content/face.json), recadrage 4:5 centré sur
// lui → la personne remplit l'écran ; sinon (écran, diapos, paysage) l'image entière est gardée, carte en dessous.
let REFRAME = null; // { w, h, x, y } en pixels de la source
if (LANDSCAPE_IN_PORTRAIT) {
  let face = null;
  try { const f = JSON.parse(readFileSync(`${CONTENT_DIR}/face.json`, "utf8")); if (f.found && (f.ratio ?? 1) >= 0.4 && f.cx > 0 && f.cx < 1) face = f; } catch {}
  if (face && process.env.REFRAME !== "off") {
    const ch = Math.floor(info.height / 2) * 2, cw = Math.floor((info.height * 4) / 5 / 2) * 2;
    const x = Math.round(Math.max(0, Math.min(info.width - cw, face.cx * info.width - cw / 2)) / 2) * 2;
    REFRAME = { w: cw, h: ch, x, y: 0 };
    srcAspect = cw / ch;
  }
}
// Vidéo verticale en sortie horizontale (02/01/2027) : la personne paraît FILMÉE À L'HORIZONTALE — plan large sur elle, décor
// étendu en douceur sur les côtés, net, sans bord visible (jamais une vidéo verticale collée au milieu). Aucun visage = ancienne mise en page.
const PAYSAGE = PORTRAIT_IN_LANDSCAPE && process.env.PAYSAGE !== "non" ? cadrerPaysage(videoPath, info, D) : null;
if (PAYSAGE) { PORTRAIT_IN_LANDSCAPE = false; srcAspect = 16 / 9; }
console.log(`Format : vidéo ${srcKind} ${info.width}x${info.height} → sortie ${vertical ? "VERTICALE 1080x1920" : "HORIZONTALE 1920x1080"} (${FORMAT === "auto" ? "automatique : suit la vidéo" : `choisi au lancement : ${FORMAT}`})${PORTRAIT_IN_LANDSCAPE ? " — mise en page « portrait dans paysage »" : ""}${LANDSCAPE_IN_PORTRAIT ? (REFRAME ? ` — recadrage 4:5 centré sur le visage (x=${REFRAME.x})` : " — mise en page « paysage dans portrait » (image entière, cartes en dessous)") : ""}, ${D.toFixed(1)} s, langue ${lang}`);

// ---------- polices ----------
const files = listFontFiles();
function familyOf(file, want) {
  const r = spawnSync("fc-scan", ["--format", "%{family}\\n", file]);
  const fams = (r.stdout?.toString() || "").trim().split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
  return fams.find((x) => x.includes(want)) || fams[0] || null;
}
function pickFont() {
  const local = rtl ? ["Tajawal-ExtraBold.ttf", "ExtraBold"] : ["Poppins-ExtraBold.ttf", "ExtraBold"];
  if (files.includes(local[0])) {
    const fam = familyOf(`fonts/${local[0]}`, local[1]);
    if (fam) return { name: fam, bold: false };
  }
  if (rtl) return { name: "DejaVu Sans", bold: true };
  const fc = spawnSync("fc-list", [":family=Poppins"]).stdout?.toString() || "";
  if (fc.trim()) return { name: "Poppins", bold: true };
  return { name: "DejaVu Sans", bold: true };
}
const font = pickFont();

// ---------- mesure EXACTE du texte (libass + bbox) ----------
// \fs d'ASS = hauteur de ligne complète : LF convertit une taille "visuelle" (em) en \fs.
function fontFile() {
  const local = rtl ? "Tajawal-ExtraBold.ttf" : "Poppins-ExtraBold.ttf";
  if (files.includes(local)) return `fonts/${local}`;
  const q = font.name.replace(" ExtraBold", "") + ":bold";
  const r = spawnSync("fc-match", ["-f", "%{file}", q]);
  return r.stdout?.toString().trim();
}
let LF = 1.4;
try {
  writeFileSync(`${CONTENT_DIR}/lf.txt`, "Mg");
  const r = spawnSync("python3", ["scripts/font-metrics.py", fontFile(), `${CONTENT_DIR}/lf.txt`], { maxBuffer: 1 << 24 });
  if (r.status === 0) LF = JSON.parse(r.stdout.toString()).lf || 1.4;
} catch {}
const nb = (t) => t.replace(/ +([?!:;»؟])/g, "\u00A0$1").replace(/(«) +/g, "$1\u00A0");
const tokensOf = (text) => nb(esc(text)).split(/ +/).filter(Boolean);
const allTokens = new Set(["●"]);
[plan.hook, ...plan.disclaimers, ...plan.beats.flatMap((b) => [b.headline, b.title, b.text, b.kicker, ...(b.points || [])]), ...tr.words.map((w) => w.w),
  ...Object.values(outroText(lang)), legalKicker(lang), tickerLabel(lang), CH.nom, ...(LEGAL[lang] || LEGAL.en)]
  .filter(Boolean).forEach((t) => tokensOf(t).forEach((k) => allTokens.add(k)));
const TM = measureTokens({ tokens: [...allTokens], font, dir: CONTENT_DIR });
console.log(`Mesure du texte : ${TM.w.size} mots mesurés${TM.ok ? "" : " (⚠ mesure partielle, estimation utilisée)"}, espace = ${TM.space}px`);
const fs = (em) => Math.round(em * LF);
const tw = (str, em) => {
  const toks = tokensOf(str);
  const w = toks.reduce((n, t) => n + (TM.w.get(t) ?? t.length * TM.avg), 0) + Math.max(0, toks.length - 1) * TM.space;
  return (w * fs(em)) / 100;
};
function wrapPx(text, maxPx, em, maxLines = 99) {
  const words = tokensOf(text);
  const lines = [];
  let cur = "";
  for (const w of words) {
    if (!cur) cur = w;
    else if (tw(cur + " " + w, em) <= maxPx * 0.97) cur += " " + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.length > maxLines ? null : lines;
}
// coupe proprement (dernier mot entier) pour tenir dans maxLines
function wrapClamp(text, maxPx, em, maxLines) {
  let words = tokensOf(text);
  for (;;) {
    const l = wrapPx(words.join(" "), maxPx, em, maxLines);
    if (l) return l;
    words = words.slice(0, -1);
    if (words.length < 3) return [words.join(" ")];
  }
}
const lh = (em) => em * LF; // pas de ligne en px
// mots les plus "forts" d'une phrase (les plus longs) : mis en couleur
const strip = (t) => t.replace(/[\p{P}\p{S}\u00A0]/gu, "");
const keyWords = (text, n) => {
  const seen = new Set();
  return tokensOf(text).map((t) => strip(t)).filter((t) => t.length >= 4 && !seen.has(t) && seen.add(t)).sort((a, b) => b.length - a.length).slice(0, n);
};
const colorize = (line, keys, hi, base) =>
  line.split(" ").map((t) => (keys.includes(strip(t)) && strip(t) ? `{${c1(hi)}}${t}{${c1(base)}}` : t)).join(" ");

// ---------- géométrie ----------
const even = (n) => Math.round(n / 2) * 2;
const mirror = (r) => (rtl ? { ...r, x: W - r.x - r.w } : r);
const mirrorW = (r) => (layoutRTL ? { ...r, x: W - r.x - r.w } : r);
function fit(box, a) {
  let w, h;
  if (box.w / box.h > a) { h = box.h; w = h * a; } else { w = box.w; h = w / a; }
  return { x: even(box.x + (box.w - w) / 2), y: even(box.y + (box.h - h) / 2), w: even(w), h: even(h) };
}
const L = vertical
  ? {
      logo: { x: 40, y: 190, w: 120, h: 120 }, banner: { x: 180, y: 170, w: 860, h: 200 },
      normalBox: { x: 40, y: 400, w: 1000, h: 1150 }, splitBox: { x: 30, y: 400, w: 440, h: 900 },
      panel: { x: 490, y: 400, w: 560, h: 900 }, subsY: 1520, subsSize: 74, subsPx: 940, subsWords: 4,
      ticker: { y: 1590, h: 92, size: 50 }, bannerMaxLines: 3, bannerSizes: [74, 66, 58, 52, 46, 40, 34], titleSize: 44, bodySize: 31, hookSize: 80,
    }
  : {
      logo: { x: 44, y: 30, w: 120, h: 120 }, banner: { x: 190, y: 22, w: 1686, h: 146 },
      normalBox: { x: 320, y: 185, w: 1280, h: 720 }, splitBox: { x: 50, y: 185, w: 1130, h: 640 },
      panel: { x: 1210, y: 185, w: 660, h: 640 }, subsY: 984, subsSize: 84, subsPx: 1560, subsWords: 5,
      ticker: { y: 984, h: 96, size: 54 }, bannerMaxLines: 2, bannerSizes: [92, 84, 76, 66, 58, 52, 46, 40, 34], titleSize: 50, bodySize: 33, hookSize: 88,
    };
// --- cas croisés : mises en page dédiées (jamais une petite vignette perdue au milieu de l'écran) ---
let STACKED = false; // carte d'analyse SOUS la vidéo (au lieu d'à côté)
if (PORTRAIT_IN_LANDSCAPE) {
  // vidéo verticale dans un écran 16:9 : grande colonne au centre ; aux idées, elle glisse à gauche et la carte
  // d'analyse occupe toute la droite (format « plateau télé »)
  Object.assign(L, {
    normalBox: { x: 735, y: 185, w: 450, h: 800 }, splitBox: { x: 150, y: 185, w: 450, h: 800 },
    panel: { x: 650, y: 190, w: 1210, h: 690 },
  });
}
if (PAYSAGE) Object.assign(L, {
  normalBox: { x: 260, y: 180, w: 1400, h: 788 }, splitBox: { x: 50, y: 185, w: 790, h: 690 }, panel: { x: 890, y: 185, w: 980, h: 690 },
});
if (LANDSCAPE_IN_PORTRAIT && !REFRAME) {
  // vidéo horizontale dans un écran 9:16, sans visage à suivre : image entière en largeur, la carte se loge dessous
  STACKED = true;
  Object.assign(L, {
    // hors idées : vidéo au centre ; à chaque idée elle remonte et la carte apparaît dessous (sous-titres libres en bas)
    normalBox: { x: 40, y: 620, w: 1000, h: 562 }, splitBox: { x: 40, y: 400, w: 1000, h: 562 },
    panel: { x: 40, y: 990, w: 1000, h: 380 },
  });
}
// Mise en page "shorts" (LAYOUT=shorts, vertical) : la vidéo occupe ≈ 90 % de l'écran et AUCUN texte ne passe sur
// le visage. La position du visage vient de content/face.json (scripts/face-box.py) ; les textes se rangent dans les
// bandes libres au-dessus / au-dessous du visage, sans descendre dans la zone couverte par l'interface des applis
// (titre + description en bas ≈ 420 px, en-tête en haut ≈ 140 px).
const SHORTS = vertical && process.env.LAYOUT === "shorts";
let NO_CARD = false, HOOK_ZONE = null, STICKER_AT = null, AUTO_SUBS_OFF = false;
if (SHORTS) {
  const SAFE_TOP = 140, SAFE_BOT = 1500;
  const box = { x: 40, y: 60, w: 1000, h: 1800 };
  const win = fit(box, srcAspect);
  let face = { found: false, y0: 0.08, y1: 0.56 }, caps = null; // défaut : visage d'un selfie (haut/milieu)
  try {
    if (existsSync(`${CONTENT_DIR}/face.json`)) {
      const f = JSON.parse(readFileSync(`${CONTENT_DIR}/face.json`, "utf8"));
      if (f.found) face = f;
      caps = f.captions || null;
    }
  } catch {}
  // zoom permanent (×1.12) et zooms "punch" (×1.34) : ce qui est loin du centre s'en éloigne encore → marges
  const fy = (v, z = 1.34) => win.y + win.h * (0.5 + (v - 0.5) * z);
  const band = (b, z) => ({ y0: Math.min(fy(b.y0, z), fy(b.y0, 1)) - 14, y1: Math.max(fy(b.y1, z), fy(b.y1, 1)) + 14 });
  const prot = [{ what: "visage", ...band(face, 1.2) }];
  if (caps) prot.push({ what: "sous-titres incrustés", ...band(caps, 1.2) });
  prot.forEach((p) => console.log(`Zone protégée (${p.what}${p.what === "visage" && !face.found ? ", position par défaut" : ""}) : y ${Math.round(p.y0)}→${Math.round(p.y1)} px — aucun texte dessus`));
  if (caps && !process.env.SUBTITLES) { AUTO_SUBS_OFF = true; console.log("La vidéo a déjà des sous-titres incrustés : nos sous-titres sont désactivés (SUBTITLES=full pour forcer)."); }
  // bandes libres = zone sûre moins les zones protégées
  let gaps = [{ y0: SAFE_TOP, y1: SAFE_BOT }];
  for (const p of prot) gaps = gaps.flatMap((g) => [{ y0: g.y0, y1: Math.min(g.y1, p.y0) }, { y0: Math.max(g.y0, p.y1), y1: g.y1 }]).filter((g) => g.y1 - g.y0 > 40);
  const faceMid = (prot[0].y0 + prot[0].y1) / 2;
  const room = (g) => g.y1 - g.y0;
  const take = (g, h, fromBottom) => { const y = fromBottom ? g.y1 - h : g.y0; if (fromBottom) g.y1 -= h + 10; else g.y0 += h + 10; return y; };
  const lowest = (min) => gaps.filter((g) => room(g) >= min).sort((x, y) => y.y1 - x.y1)[0];
  // 1) ticker des disclaimers (toujours visible) : en bas de la bande libre la plus basse
  const gT = lowest(54);
  const tick = { y: gT ? take(gT, 46, true) : SAFE_BOT - 50, h: 46, size: 24 };
  if (!gT) console.log("⚠ Pas de place libre pour le ticker : placé en bas de la zone sûre.");
  // 2) sous-titres (≈ 125 px) : la bande libre la plus basse
  const subsOn = !AUTO_SUBS_OFF && String(process.env.SUBTITLES || "full") !== "off";
  let subsY = tick.y - 10;
  if (subsOn) { const gS = lowest(125); if (gS) subsY = take(gS, 125, true) + 119; }
  // 3) bandeau de headline (logo à sa gauche) : au-dessus du visage si la place existe, sinon la plus grande bande libre
  const above = gaps.filter((g) => g.y1 <= faceMid && room(g) >= 120).sort((x, y) => room(y) - room(x))[0];
  const gB = above || gaps.filter((g) => room(g) >= 100).sort((x, y) => room(y) - room(x))[0];
  let ban;
  if (gB) { const h = Math.min(170, room(gB)); ban = { y: take(gB, h, gB !== above), h }; }
  else { ban = { y: SAFE_TOP, h: 100 }; console.log("⚠ Visage très grand : bandeau réduit en haut de l'écran."); }
  const logo = Math.min(110, ban.h - 10);
  // 4) carte d'analyse : seulement s'il reste une vraie place libre (sinon pas de carte : la vidéo reste dégagée)
  const gC = gaps.filter((g) => room(g) >= 250).sort((x, y) => room(y) - room(x))[0];
  NO_CARD = !gC;
  const panel = gC ? { x: 60, y: gC.y0, w: 960, h: Math.min(520, room(gC)) } : { x: 60, y: 0, w: 960, h: 300 };
  // 5) hook (3 premières s, le bandeau n'est pas encore là) : zone du bandeau, + la carte si elles se touchent
  const touch = gC && Math.abs(panel.y - (ban.y + ban.h)) < 30;
  HOOK_ZONE = touch ? { y0: ban.y, y1: panel.y + panel.h } : { y0: ban.y, y1: ban.y + ban.h };
  STICKER_AT = { x: 1040 - 120, y: ban.y + ban.h - 70 };
  Object.assign(L, {
    logo: { x: 50, y: Math.round(ban.y + (ban.h - logo) / 2), w: logo, h: logo },
    banner: { x: 50 + logo + 14, y: Math.round(ban.y), w: 1030 - (50 + logo + 14), h: Math.round(ban.h) },
    normalBox: box, splitBox: box, panel, subsY: Math.round(subsY), ticker: tick,
    bannerMaxLines: ban.h >= 150 ? 3 : 2, subsSize: 66,
  });
  console.log(`Mise en page : shorts — vidéo ${win.w}x${win.h} (${Math.round((win.w * win.h * 100) / (W * H))} % de l'écran), bandeau y=${Math.round(ban.y)}, ${subsOn ? `sous-titres y=${Math.round(subsY)}` : "sans sous-titres"}, ticker y=${Math.round(tick.y)}, carte ${NO_CARD ? "désactivée (pas de place hors visage)" : `y=${Math.round(panel.y)} h=${Math.round(panel.h)}`}`);
}
// ---------- SOUS-TITRES (Build Video, toutes langues, tous formats) ----------
// 1) La vidéo a déjà des sous-titres incrustés (détectés par face-box.py : texte qui CHANGE d'une image à l'autre ;
//    un titre fixe ne compte pas) → on n'ajoute pas les nôtres. SUBTITLES=full (variable) pour forcer.
// 2) Nos sous-titres ont leur propre BANDE, entre le bas de la vidéo et le bandeau des disclaimers : ils ne touchent
//    jamais l'image (ni le menton) ; si besoin la fenêtre vidéo est légèrement réduite pour libérer cette bande.
let BURNED = null;
try { const f = JSON.parse(readFileSync(`${CONTENT_DIR}/face.json`, "utf8")); BURNED = f.captions || null; } catch {}
const STYLE0 = (() => { try { return existsSync(`${CONTENT_DIR}/style.json`) ? JSON.parse(readFileSync(`${CONTENT_DIR}/style.json`, "utf8")) : {}; } catch { return {}; } })();
if (!SHORTS && BURNED && !process.env.SUBTITLES) {
  AUTO_SUBS_OFF = true;
  console.log(`La vidéo a déjà des sous-titres incrustés (hauteur ${Math.round(BURNED.y0 * 100)}–${Math.round(BURNED.y1 * 100)} %) : nos sous-titres sont désactivés.`);
}
const SUBS_ON = !AUTO_SUBS_OFF && String(process.env.SUBTITLES || STYLE0.subtitles || "full").toLowerCase() !== "off";
let SUBS_BAND = null;
if (!SHORTS && SUBS_ON) {
  const subsLH = lh(Math.round(L.subsSize * MV.subsScale)) * 1.08;
  const bandBottom = L.ticker.y - 10;
  const limit = Math.round(bandBottom - subsLH - 12); // le bas de la vidéo ne descend jamais sous cette ligne
  for (const k of ["normalBox", "splitBox"]) { const b = L[k]; if (b.y + b.h > limit) b.h = Math.max(240, limit - b.y); }
  L.subsY = bandBottom;
  SUBS_BAND = { y0: limit, y1: bandBottom };
}
const logoR = mirror(L.logo);
const bannerR = (() => {
  // la bannière occupe la place restante à côté du logo
  const b = L.banner;
  return rtl ? { ...b, x: W - b.x - b.w } : b;
})();
const winNormal = fit(mirror(L.normalBox), srcAspect);
const panelR = mirrorW(L.panel);
const winSplitFinal = PAYSAGE ? mirrorW(L.splitBox) : fit(mirrorW(L.splitBox), srcAspect);
// carte affichée : fenêtre resserrée sur la personne (le décor prolongé ne sert plus à rien)
const SPLIT_CROP = PAYSAGE ? (() => { const w = even(1080 * L.splitBox.w / L.splitBox.h); return { w, x: even(Math.max(0, Math.min(1920 - w, PAYSAGE.face.cx * 1920 - w / 2))) }; })() : null;
// ---------- VISAGE PROTÉGÉ (Build Video, tous formats ; les Shorts ont déjà leurs zones) ----------
// Rien de ce que le montage ajoute (question d'ouverture, emojis, carte de protection juridique) ne passe sur le
// visage. Zone = content/face.json (cheveux → cou, déplacements compris), reportée dans la fenêtre vidéo, élargie pour
// le zoom lent et les « coups » de zoom. Visage non trouvé dans une vidéo verticale : zone d'un selfie par défaut.
// Visage non trouvé ailleurs (diapos, paysage) : pas de zone, mise en page d'origine.
let FACE_SRC = null;
if (!SHORTS) {
  try {
    const f = JSON.parse(readFileSync(`${CONTENT_DIR}/face.json`, "utf8"));
    if (f.found && [f.x0, f.y0, f.x1, f.y1].every((v) => Number.isFinite(v)) && f.x1 > f.x0 && f.y1 > f.y0) FACE_SRC = { x0: f.x0, y0: f.y0, x1: f.x1, y1: f.y1 };
  } catch {}
  if (PAYSAGE) FACE_SRC = { ...PAYSAGE.face };
  if (!FACE_SRC && srcPortrait) FACE_SRC = { x0: 0.12, y0: 0.08, x1: 0.88, y1: 0.56, def: true };
  if (FACE_SRC && REFRAME) {
    const mx = (v) => Math.max(0, Math.min(1, (v * info.width - REFRAME.x) / REFRAME.w));
    FACE_SRC = { ...FACE_SRC, x0: mx(FACE_SRC.x0), x1: mx(FACE_SRC.x1) };
    if (FACE_SRC.x1 - FACE_SRC.x0 < 0.05) FACE_SRC = null;
  }
}
const faceIn = (w, z = 1.2, F = FACE_SRC) => {
  if (!F) return null;
  // un point u de la source s'affiche entre z·u − 0,95(z−1) et z·u − 0,05(z−1) selon le travelling
  const lo = (u) => Math.max(0, Math.min(u, z * u - 0.95 * (z - 1)));
  const hi = (u) => Math.min(1, Math.max(u, z * u - 0.05 * (z - 1)));
  return { x0: w.x + w.w * lo(F.x0) - 12, x1: w.x + w.w * hi(F.x1) + 12, y0: w.y + w.h * lo(F.y0) - 12, y1: w.y + w.h * hi(F.y1) + 12 };
};
const FACE_N = faceIn(winNormal), FACE_S = faceIn(winSplitFinal, 1.2, SPLIT_CROP && FACE_SRC ? { ...FACE_SRC, x0: Math.max(0, (FACE_SRC.x0 * 1920 - SPLIT_CROP.x) / SPLIT_CROP.w), x1: Math.min(1, (FACE_SRC.x1 * 1920 - SPLIT_CROP.x) / SPLIT_CROP.w) } : FACE_SRC), FACE_P = faceIn(winNormal, 1.42);
const faceOf = (state) => (state === "split" ? FACE_S : state === "punch" ? FACE_P : FACE_N);
const hitsFace = (r, F) => !!F && r.x < F.x1 && r.x + r.w > F.x0 && r.y < F.y1 && r.y + r.h > F.y0;
if (FACE_N) console.log(`Visage protégé${FACE_SRC.def ? " (position par défaut)" : ""} : x ${Math.round(FACE_N.x0)}→${Math.round(FACE_N.x1)}, y ${Math.round(FACE_N.y0)}→${Math.round(FACE_N.y1)} px — question d'ouverture, emojis et carte juridique placés ailleurs`);
// variations propres à la vidéo / au thème
L.subsSize = Math.round(L.subsSize * MV.subsScale);
if (!SUBS_BAND) L.subsY += Math.min(T.subsDy || 0, vertical ? 30 : 0); // (bande fixe : pas de décalage de thème)
if (SUBS_BAND) console.log(`Sous-titres : bande réservée y ${SUBS_BAND.y0}→${SUBS_BAND.y1} (vidéo au-dessus, disclaimers en dessous)`);

// ---------- timeline des états : normal / split / punch ----------
const beats = plan.beats.filter((b) => b.t0 < D).map((b) => ({ ...b, t1: Math.min(b.t1, D) }));
const segs = [];
beats.forEach((b, i) => {
  const len = b.t1 - b.t0;
  const canSplit = !NO_CARD && len >= 7 && ((b.points && b.points.length) || (b.text && b.text.length > 10));
  const punch = i > 0 && i % 2 === 1 && len >= 4;
  let t = b.t0;
  if (punch) { segs.push({ t0: t, t1: t + 1.9, state: "punch", beat: i }); t += 1.9; }
  const splitStart = canSplit ? b.t0 + len * 0.42 : b.t1;
  if (splitStart > t) segs.push({ t0: t, t1: splitStart, state: "normal", beat: i });
  if (canSplit) segs.push({ t0: Math.max(splitStart, t), t1: b.t1, state: "split", beat: i });
});
if (segs.length) { segs[0].t0 = 0; segs[segs.length - 1].t1 = D; }
const merged = [];
for (const s of segs) {
  const last = merged[merged.length - 1];
  if (last && last.state === s.state && last.beat === s.beat) last.t1 = s.t1; else merged.push({ ...s });
}
const enableFor = (state) => {
  const parts = merged.filter((s) => s.state === state).map((s) => `between(t,${s.t0.toFixed(3)},${(s.t1 - 0.001).toFixed(3)})`);
  return parts.length ? parts.join("+") : "0";
};

// ---------- ASS ----------
const ass = new Ass(W, H, font.name, font.bold);

// ---- arabe : un événement PAR MOT ----
// libass range les blocs de couleur de gauche à droite et déplace donc les mots colorés en bout de ligne dans un
// texte arabe (testé : même avec des marques de direction Unicode). On place chaque mot nous-mêmes, avec les
// largeurs réelles mesurées, ce qui garde l'ordre de lecture exact.
const wordPx = (t, em) => ((TM.w.get(t) ?? t.length * TM.avg) * fs(em)) / 100;
const gapPx = (em) => (TM.space * fs(em)) / 100;
const lineW = (line, em) => {
  const toks = line.split(" ").filter(Boolean);
  return toks.reduce((n, t) => n + wordPx(t, em), 0) + Math.max(0, toks.length - 1) * gapPx(em);
};
function placeWords({ layer, t0, t1, line, em, edge, yc, keys, hi, base, tags, move, stagger = 0, fadeOut = 140 }) {
  // edge = bord droit de la ligne (arabe) ou bord gauche (autres langues)
  const toks = line.split(" ").filter(Boolean);
  let x = edge;
  toks.forEach((t, k) => {
    const w = wordPx(t, em);
    const xc = Math.round(rtl ? x - w / 2 : x + w / 2);
    const key = strip(t) !== "" && keys.includes(strip(t));
    const ts = Math.min(t1 - 0.1, t0 + k * stagger);
    const pos = move
      ? `\\move(${xc + move.dx},${Math.round(yc + move.dy)},${xc},${Math.round(yc)},0,${move.ms})`
      : `\\pos(${xc},${Math.round(yc)})`;
    const pop = stagger ? `\\fscx55\\fscy55\\t(0,140,\\fscx110\\fscy110)\\t(140,240,\\fscx100\\fscy100)` : "";
    ass.add(layer, ts, t1, `{\\an5${pos}${tags}${pop}${c1(key ? hi : base)}\\fad(${stagger ? 80 : 0},${fadeOut})}${t}`);
    x += (rtl ? -1 : 1) * (w + gapPx(em));
  });
}
const HOOK_END = plan.hook ? Math.min(3.3, D * 0.4) : 0.4;
// ---------- écran de fin (ajouté APRÈS la vidéo : aucune parole n'est coupée ni masquée) ----------
const OUTRO_D = !SHORTS && D >= 8 && !/^(0|non|no|off|false)$/i.test(String(process.env.OUTRO ?? "")) ? 4.5 : 0;
const DT = D + OUTRO_D; // durée du fichier final
if (OUTRO_D) console.log(`Écran de fin : ${OUTRO_D} s après la vidéo (${CH.logo ? "logo de la chaîne" : "sans logo"}, langue ${lang})`);
// ---------- protection juridique : mention de 3 s chaque minute, texte différent à chaque fois ----------
const LEGAL_ON = /^(1|oui|yes|true|on|si|sì|نعم)$/i.test(String(process.env.LEGAL_GUARD || "").trim());
const LEGAL_LEN = 3;
const legalSlots = [];
if (LEGAL_ON && !SHORTS) {
  // 1re mention dès la 1re seconde, puis une par minute (1:01, 2:01…)
  // (la 1re mention attend la fin de la question d'ouverture : les deux cartes ne se superposent jamais)
  const first = plan.hook ? HOOK_END + 0.25 : 1;
  for (let t = 1; t + LEGAL_LEN <= D - 0.3; t += 60) legalSlots.push(t === 1 ? Math.max(1, first) : t);
}
const LEGAL_SEQ = legalSequence(lang, legalSlots.length, `${videoPath}|${plan.beats.map((b) => b.headline || "").join("|")}|${D.toFixed(1)}`);
const legalAt = legalSlots.map((t, k) => ({ t0: t, t1: t + LEGAL_LEN, text: LEGAL_SEQ.list[k] }));
if (LEGAL_ON) console.log(`Protection juridique : ${legalAt.length} mention(s) de ${LEGAL_LEN} s${legalAt.length ? ` à ${legalAt.map((x) => `${Math.floor(x.t0 / 60)}:${String(Math.round(x.t0 % 60)).padStart(2, "0")}`).join(", ")}` : " (vidéo trop courte)"} — ${LEGAL_SEQ.cycled ? `⚠ plus de ${LEGAL_SEQ.size} passages : la liste recommence (jamais deux fois de suite la même)` : "toutes différentes"}`);
const inLegal = (a, b) => legalAt.some((x) => a < x.t1 + 0.2 && b > x.t0 - 0.2);
// GRANDE CARTE (≈ demi-écran) : à côté du visage — sur la carte d'analyse quand elle est affichée, sinon sur le côté
// libre le plus grand (ou sous le visage). Jamais sur le visage, les sous-titres, le bandeau de titre. Pas de place
// (visage en très gros plan) : ancienne carte, sur le bandeau de titre.
const CONTENT_TOP = Math.min(L.normalBox.y, L.splitBox.y, L.panel.y);
const CONTENT_BOT = (SUBS_BAND ? SUBS_BAND.y0 : L.ticker.y) - 12;
const cut = (r) => { const y1 = Math.min(r.y + r.h, CONTENT_BOT); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(y1 - r.y) }; };
function legalRect(g) {
  if (SHORTS) return null;
  const st = [...new Set(merged.filter((m) => m.t0 < g.t1 && m.t1 > g.t0).map((m) => m.state))];
  const Fs = st.map(faceOf).filter(Boolean);
  if (st.length && st.every((x) => x === "split") && !STACKED && !hitsFace(panelR, FACE_S)) return cut(panelR);
  const top = CONTENT_TOP, bot = CONTENT_BOT, x0 = 50, x1 = W - 50;
  const half = Math.round(W * 0.5);
  if (!Fs.length) { // aucun visage connu : moitié de l'écran, du côté de la carte d'analyse
    const side = vertical ? { x: x0, y: Math.round((top + bot) / 2), w: x1 - x0, h: Math.round((bot - top) / 2) }
      : { x: panelR.x + panelR.w / 2 < W / 2 ? x0 : x1 - (half - 50), y: top, w: half - 50, h: bot - top };
    return side;
  }
  const U = { x0: Math.min(...Fs.map((f) => f.x0)), x1: Math.max(...Fs.map((f) => f.x1)), y0: Math.min(...Fs.map((f) => f.y0)), y1: Math.max(...Fs.map((f) => f.y1)) };
  const cands = [];
  const wr = Math.min(half, x1 - U.x1), wl = Math.min(half, U.x0 - x0);
  const panelLeft = panelR.x + panelR.w / 2 < W / 2;
  if (wr >= 440) cands.push({ x: x1 - wr, y: top, w: wr, h: bot - top, pref: panelLeft ? 0 : 1 });
  if (wl >= 440) cands.push({ x: x0, y: top, w: wl, h: bot - top, pref: panelLeft ? 1 : 0 });
  const hb = Math.min(Math.round((bot - top) * 0.5), bot - U.y1);
  if (hb >= 200) cands.push({ x: x0, y: bot - hb, w: x1 - x0, h: hb, pref: 0 });
  const ok = cands.filter((r) => r.h >= 200 && !hitsFace(r, U)).sort((p, q) => q.w * q.h * (1 + q.pref * 0.05) - p.w * p.h * (1 + p.pref * 0.05))[0];
  return ok ? cut(ok) : null;
}
legalAt.forEach((g, k) => {
  g.rect = legalRect(g);
  if (g.rect || SHORTS) return;
  // pas de place à cet instant (visage en gros plan) : on attend, jusqu'à 25 s, le moment où la carte d'analyse est
  // affichée à côté de la vidéo — la mention y prend sa place en grand
  const next = legalAt[k + 1] ? legalAt[k + 1].t0 : D;
  for (let t = g.t0 + 0.5; t <= g.t0 + 25 && t + LEGAL_LEN <= Math.min(D - 0.3, next - 5); t += 0.5) {
    const r = legalRect({ t0: t + 0.3, t1: t + LEGAL_LEN });
    const r2 = r && legalRect({ t0: t, t1: t + LEGAL_LEN });
    if (r && r2 && r2.w === r.w && r2.h === r.h) { g.t0 = t; g.t1 = t + LEGAL_LEN; g.rect = r2; break; }
  }
});
if (LEGAL_ON && legalAt.length) console.log(`Protection juridique, horaires définitifs : ${legalAt.map((x) => `${Math.floor(x.t0 / 60)}:${String(Math.floor(x.t0 % 60)).padStart(2, "0")}`).join(", ")}`);
const inRect = (e, r) => !!r && e.x < r.x + r.w && e.x + e.w > r.x && e.y < r.y + r.h && e.y + e.h > r.y;
if (LEGAL_ON && legalAt.length) console.log(`Protection juridique : ${legalAt.filter((g) => g.rect).length} grande(s) carte(s) à côté du visage${legalAt.some((g) => !g.rect) ? `, ${legalAt.filter((g) => !g.rect).length} sur le bandeau de titre (pas de place hors du visage)` : ""}`);
const FULL = `m 0 0 l ${W} 0 l ${W} ${H} l 0 ${H}`;
const dirX = rtl ? -1 : 1; // sens de lecture / des balayages
const SUB_COLORS = [P.gold, P.cyan, "#FF7AB6", "#9DFF5C"];

// ---------- impulsions synchronisées avec la parole et les idées ----------
// À chaque nouvelle idée (début de séquence), mot-clé prononcé ou reprise de phrase après une pause : petit "coup"
// de zoom dans la fenêtre, flash de lumière sur le cadre et éclat sur le fond. Espacées d'au moins 1,4 s.
const ntok = (t) => String(t).replace(/[\p{P}\p{S}\u00A0]/gu, "").replace(/[\u064B-\u065F\u0670\u0640]/g, "").trim();
// niveau d'énergie : "high" (par défaut, nerveux), "normal" ou "low" — réglable via content/style.json {"energy":"normal"}
const energy = (() => {
  try {
    const st = existsSync(`${CONTENT_DIR}/style.json`) ? JSON.parse(readFileSync(`${CONTENT_DIR}/style.json`, "utf8")) : {};
    return String(process.env.ENERGY || st.energy || T.energy || "high").toLowerCase();
  } catch { return "high"; }
})();
const EN = {
  low: { gap: 1.4, idea: 0.1, kw: 0.055, sent: 0.035, long: 0, fill: 0, sweepEvery: 3, tick: false },
  normal: { gap: 1.0, idea: 0.12, kw: 0.065, sent: 0.045, long: 0, fill: 0, sweepEvery: 3, tick: false },
  high: { gap: 0.75, idea: 0.14, kw: 0.08, sent: 0.055, long: 0.045, fill: 0.032, sweepEvery: 2, tick: true },
}[energy] || null;
const E = EN || { gap: 0.75, idea: 0.14, kw: 0.08, sent: 0.055, long: 0.045, fill: 0.032, sweepEvery: 2, tick: true };
const pulses = (() => {
  const ev = [];
  beats.forEach((b) => { if (b.t0 > 0.3) ev.push({ t: b.t0, a: E.idea, b: E.idea * 1.6, idea: true }); });
  const kset = new Set(plan.keywords || []);
  const ws = tr.words.filter((w) => w.t0 < D - 0.3);
  ws.forEach((w, i) => {
    const gap = i ? w.t0 - ws[i - 1].t1 : 1;
    const tok = ntok(w.w);
    if (kset.has(tok)) ev.push({ t: w.t0, a: E.kw, b: E.kw * 1.45, kw: true });
    else if (i && gap >= 0.45) ev.push({ t: w.t0, a: E.sent, b: E.sent * 1.3 });
    else if (E.long && tok.length >= 7) ev.push({ t: w.t0, a: E.long, b: E.long * 1.3 });
  });
  ev.sort((x, y) => x.t - y.t);
  const out = [];
  for (const e of ev) {
    const last = out[out.length - 1];
    if (last && e.t - last.t < E.gap) { if ((e.idea && !last.idea) || (e.a > last.a * 1.4 && e.t - last.t > E.gap * 0.5)) out[out.length - 1] = e; continue; }
    out.push(e);
  }
  // remplissage : jamais plus de 2 s sans mouvement (mode nerveux)
  if (E.fill) {
    const filled = [];
    for (let i = 0; i < out.length; i++) {
      filled.push(out[i]);
      const next = out[i + 1] ? out[i + 1].t : D;
      for (let t = out[i].t + 2.0; t < next - 0.9; t += 2.0) filled.push({ t, a: E.fill, b: E.fill * 1.3 });
    }
    out.length = 0; out.push(...filled);
  }
  return out.slice(0, process.env.SAFE_MODE ? 80 : 320);
})();
const pulseExpr = (T, key, k) => pulses.map((e) => `if(gte(${T},${e.t.toFixed(3)}),${e[key].toFixed(3)}*exp(-${k}*(${T}-${e.t.toFixed(3)})),0)`).join("+") || "0";
console.log(`Impulsions synchronisées : ${pulses.length} (zoom + lumière, énergie « ${energy} »)`);
// 1) barre de progression
const pbY = T.progress === "top" ? 0 : H - 8;
ass.shape(2, 0, D, 0, pbY, `m 0 0 l ${W} 0 l ${W} 8 l 0 8`, c1(P.white, 0.3));
ass.shape(3, 0, D, rtl ? W : 0, pbY, `m 0 0 l ${W} 0 l ${W} 8 l 0 8`,
  `${c1(P.gold)}${rtl ? "\\an9" : ""}\\fscx1\\t(0,${Math.round(D * 1000)},\\fscx100)`);

// 2) fenêtre vidéo : halo qui "respire" + cadre fin, par segment
const winFor = (state) => (state === "split" ? winSplitFinal : winNormal);
pulses.forEach((e, k) => {
  const seg = merged.find((m) => e.t >= m.t0 && e.t < m.t1);
  if (!seg) return;
  const w = winFor(seg.state);
  ass.shape(5, e.t, e.t + 0.45, w.x, w.y, rrect(w.w, w.h, T.radius), `\\1a&HFF&${c3(e.idea ? P.gold : P.white, 0.7)}\\bord${Math.round((e.idea ? 30 : 18) * MV.flareScale)}\\blur14\\fad(0,380)`);
  if (k % E.sweepEvery === 0 && e.t + 0.9 < D) {
    // balayage de lumière douce sur toute l'image
    const x0 = rtl ? W + 220 : -220, x1 = rtl ? -220 : W + 220;
    ass.add(0, e.t, e.t + 0.9, `{\\an7\\move(${x0},0,${x1},0,0,850)\\bord0\\shad0\\blur30${c1(P.white, e.idea ? 0.16 : 0.1)}\\p1}m 0 0 l ${dirX * 170} 0 l ${dirX * 110} ${H} l ${dirX * -60} ${H}{\\p0}`);
  }
});

for (const s of merged) {
  const w = winFor(s.state);
  const glow = s.state === "punch" ? P.gold : P.cyan;
  const pulse = `\\t(0,500,\\bord24\\blur20)\\t(500,1000,\\bord14\\blur12)\\t(1000,1500,\\bord24\\blur20)\\t(1500,2000,\\bord14\\blur12)`;
  ass.shape(1, s.t0, s.t1, w.x, w.y, rrect(w.w, w.h, T.radius), `\\1a&HFF&${c3(glow, 0.6)}\\bord14\\blur12\\fad(120,0)${pulse}`);
  ass.shape(4, s.t0, s.t1, w.x, w.y, rrect(w.w, w.h, T.radius), `\\1a&HFF&${c3(T.frame === "accent" ? P.accent : T.frame === "gold" ? P.gold : P.white, 0.95)}\\bord4\\blur0.6\\fad(120,0)`);
}

// 3) transitions (type selon le thème) : "bands" = flash + bandes ; "wipe" = rideau de couleur ; "flash2" = double flash
merged.forEach((s, i) => {
  if (i === 0) return;
  const x0 = rtl ? W + 320 : -320, x1 = rtl ? -320 : W + 320;
  const band = (wd, sk) => `m 0 0 l ${dirX * wd} 0 l ${dirX * (wd - sk)} ${H} l ${dirX * -sk} ${H}`;
  if (T.transition === "wipe") {
    // le rideau couvre l'écran pile à l'instant du changement de plan
    const a = Math.max(0, s.t0 - 0.23);
    const cw = W + 260;
    const xs = rtl ? W + 60 : -cw - 60, xe = rtl ? -cw - 60 : W + 60;
    ass.add(9, a, a + 0.5, `{\\an7\\move(${xs},0,${xe},0,0,460)\\bord0\\shad0${c1(P.accent, 0.96)}\\p1}m 0 0 l ${cw} 0 l ${cw} ${H} l 0 ${H}{\\p0}`);
    ass.add(9, a + 0.06, a + 0.54, `{\\an7\\move(${xs},0,${xe},0,0,460)\\bord0\\shad0${c1(P.cyan, 0.9)}\\p1}m 0 0 l ${cw - 90} 0 l ${cw - 90} ${H} l 0 ${H}{\\p0}`);
  } else if (T.transition === "flash2") {
    ass.shape(9, s.t0, s.t0 + 0.26, 0, 0, FULL, `${c1(P.white, 0.45)}\\t(0,240,\\1a&HFF&)`);
    ass.shape(9, s.t0 + 0.14, s.t0 + 0.42, 0, 0, FULL, `${c1(P.accent, 0.4)}\\t(0,260,\\1a&HFF&)`);
  } else {
    ass.shape(9, s.t0, s.t0 + 0.28, 0, 0, FULL, `${c1(P.white, 0.4)}\\t(0,260,\\1a&HFF&)`);
    ass.add(9, s.t0, s.t0 + 0.46, `{\\an7\\move(${x0},0,${x1},0,0,440)\\bord0\\shad0${c1(P.accent, 0.9)}\\p1}${band(240, 220)}{\\p0}`);
    ass.add(9, s.t0 + 0.07, s.t0 + 0.5, `{\\an7\\move(${x0},0,${x1},0,0,440)\\bord0\\shad0${c1(P.cyan, 0.85)}\\p1}${band(110, 220)}{\\p0}`);
  }
});

// 4) logo (cadre accent)
if (logoFile) ass.shape(5, 0, D, logoR.x, logoR.y, rrect(L.logo.w, L.logo.h, 26), `\\1a&HFF&${c3(P.accent)}\\bord6\\blur0.4`);

// DRAPEAU DU PAYS TRAITÉ (chaîne arabe, 02/01/2027) : serti d'or, dans le bandeau du titre à l'opposé du logo, du début à la
// fin ; en plus, grand à côté de la vidéo quand elle est seule au milieu d'un écran large. Jamais flouté, coupé ni déformé ;
// seulement les 6 pays du CCG, jamais un autre. Jamais sur le visage ni sur la vidéo.
const PAYS = lang === "ar" && !SHORTS && process.env.DRAPEAU !== "non"
  ? paysDe([plan.hook, ...plan.beats.flatMap((b) => [b.headline, b.title, b.text, ...(b.points || [])]), plan.resume, plan.summary, tr.words.map((w) => w.w).join(" ")]).filter((c) => CODES.includes(c) && existsSync(`assets/drapeaux/cadre/${c}.png`)) : [];
if (lang === "ar" && !SHORTS) console.log(`Drapeau : ${PAYS.join(", ") || "aucun pays du Golfe reconnu"}`);
const FL = PAYS.length ? (vertical ? { w: PAYS.length > 1 ? 112 : 170, h: PAYS.length > 1 ? 85 : 129, gap: 8 } : { w: 158, h: 120, gap: 10 }) : null;
const flagRoom = FL ? PAYS.length * (FL.w + FL.gap) + 16 : 0;      // place prise dans le bandeau

// 5) bandeau de headline : révélation par balayage + reflet + mot-clé en couleur
function fitBanner(text) {
  const maxW = bannerR.w - 80 - flagRoom;
  for (const em of L.bannerSizes) {
    const lines = wrapPx(text, maxW, em, L.bannerMaxLines);
    if (lines && lines.length * lh(em) <= bannerR.h - 16) return { lines, em };
  }
  const em = L.bannerSizes[L.bannerSizes.length - 1];
  return { lines: wrapClamp(text, maxW, em, L.bannerMaxLines), em };
}
beats.forEach((b, i) => {
  if (!b.headline) return;
  const start = i === 0 ? HOOK_END - 0.2 : b.t0;
  const end = b.t1;
  if (end - start < 0.4) return;
  const { lines, em } = fitBanner(b.headline);
  const bx = bannerR.x, by = bannerR.y, bw = bannerR.w, bh = bannerR.h;
  const clipFrom = rtl ? `\\clip(${bx + bw},${by},${bx + bw},${by + bh})` : `\\clip(${bx},${by},${bx},${by + bh})`;
  const wipe = (d0, d1) => `${clipFrom}\\t(${d0},${d1},\\clip(${bx},${by},${bx + bw},${by + bh}))`;
  ass.add(2, start, end, `{\\an7\\pos(${bx},${by})\\bord0\\shad0${c1(P.dark, 0.93)}${wipe(0, 380)}\\fad(0,140)\\p1}${rrect(bw, bh, 22)}{\\p0}`);
  const barX = rtl ? bx + bw - 14 : bx;
  ass.add(3, start, end, `{\\an7\\pos(${barX},${by})\\bord0\\shad0${c1(P.accent)}${wipe(60, 440)}\\fad(0,140)\\p1}${rrect(14, bh, 7)}{\\p0}`);
  const tx = rtl ? bx + bw - 40 : bx + 40;
  const ty = by + bh / 2;
  const keys = keyWords(b.headline, 1);
  lines.forEach((ln, k) => placeWords({ layer: 6, t0: start + 0.12, t1: end, line: ln, em, edge: tx, yc: ty + (k - (lines.length - 1) / 2) * lh(em), keys, hi: P.gold, base: P.white, tags: `\\fs${fs(em)}\\bord0\\shad2${c4(P.black, 0.6)}`, stagger: 0.07 }));
  // reflet blanc qui traverse le bandeau
  const sx0 = rtl ? bx + bw + 80 : bx - 80, sx1 = rtl ? bx - 80 : bx + bw + 80;
  ass.add(7, start + 0.3, start + 0.95,
    `{\\an7\\move(${sx0},${by - 6},${sx1},${by - 6})\\clip(${bx},${by},${bx + bw},${by + bh})\\bord0\\shad0${c1(P.white, 0.2)}\\p1}m 0 0 l ${dirX * 70} 0 l ${dirX * 20} ${bh + 12} l ${dirX * -50} ${bh + 12}{\\p0}`);
});

// 6) cartes d'analyse en split-screen : texte qui entre ligne par ligne, mots clés en or
const emojiHex = (e) => [...(e || "")].map((c) => c.codePointAt(0).toString(16)).join("-");
const emojiFile = (e) => `assets/emoji/${emojiHex(e)}.png`;
const emojiOverlays = []; // {file, kind, t0, t1, x, y, size}
PAYS.forEach((c, k) => {
  const file = `assets/drapeaux/cadre/${c}.png`, t0 = Math.max(0, HOOK_END - 0.2);
  const dx = k * (FL.w + FL.gap), x = rtl ? bannerR.x + 14 + dx : bannerR.x + bannerR.w - 14 - FL.w - dx;
  emojiOverlays.push({ file, kind: "flag", t0, t1: D, x, y: bannerR.y + (bannerR.h - FL.h) / 2, size: FL.w, h: FL.h });
  if (PORTRAIT_IN_LANDSCAPE && k === 0) {                            // grand drapeau dans le vide, du côté opposé au logo
    const gwF = 440, ghF = 334, xF = rtl ? (winNormal.x - gwF) / 2 : winNormal.x + winNormal.w + (W - winNormal.x - winNormal.w - gwF) / 2;
    merged.filter((m) => m.state !== "split" && m.t1 - Math.max(m.t0, HOOK_END) > 1.2).forEach((m) =>
      emojiOverlays.push({ file, kind: "flag", t0: Math.max(m.t0, HOOK_END) + 0.15, t1: m.t1, x: xF, y: winNormal.y + (winNormal.h - ghF) / 2, size: gwF, h: ghF }));
  }
});
merged.filter((s) => s.state === "split").forEach((s) => {
  const b = beats[s.beat];
  const p = panelR;
  const t0 = s.t0 + 0.12, t1 = s.t1;
  const slide = layoutRTL ? -90 : 90;
  const pad = 30;
  ass.add(1, t0, t1, `{\\an7\\move(${p.x + slide},${p.y},${p.x},${p.y},0,300)\\bord5${c3(P.cyan)}${c1(P.card, 0.94)}\\shad0\\fad(220,160)\\p1}${rrect(p.w, p.h, 28)}{\\p0}`);
  // liseré supérieur coloré qui grandit
  ass.add(2, t0 + 0.1, t1, `{\\an${rtl ? 9 : 7}\\pos(${rtl ? p.x + p.w - pad : p.x + pad},${p.y + 14})\\bord0\\shad0${c1(P.accent)}\\fscx2\\t(0,500,\\fscx100)\\fad(100,160)\\p1}${rrect(p.w - pad * 2 - 110, 6, 3)}{\\p0}`);
  const innerW = p.w - pad * 2;
  const tx = rtl ? p.x + p.w - pad : p.x + pad;
  const an = rtl ? 9 : 7;
  let y = p.y + 30;
  const iconSize = vertical ? 84 : 104;
  emojiOverlays.push({ file: emojiFile(b.emoji), kind: "card", t0, t1, x: rtl ? p.x + pad : p.x + p.w - pad - iconSize, y: p.y + 24, size: iconSize });
  // kicker (pastille)
  let kEm = vertical ? 36 : 46;
  const kicker = esc(b.kicker || "");
  while (kEm > 24 && tw(kicker, kEm) + 44 > innerW - iconSize - 12) kEm -= 2;
  const pillH = lh(kEm) * 0.72 + 16;
  const kW = Math.min(innerW - iconSize - 12, tw(kicker, kEm) + 44);
  const kx = rtl ? p.x + p.w - pad - kW : p.x + pad;
  ass.add(2, t0, t1, `{\\an7\\move(${kx + slide},${y},${kx},${y},0,300)\\bord0\\shad0${c1(P.accent)}\\fad(220,160)\\p1}${rrect(kW, pillH, T.pill === "square" ? 8 : pillH / 2)}{\\p0}`);
  ass.add(3, t0, t1, `{\\an5\\move(${kx + kW / 2 + slide},${y + pillH / 2},${kx + kW / 2},${y + pillH / 2},0,300)\\fs${fs(kEm)}\\bord0\\shad0${c1(P.white)}\\fad(220,160)}${kicker}`);
  y += pillH + 26;

  // contenu (titre + corps) : on choisit la plus grande taille qui tient, puis on centre le bloc
  const availBottom = p.y + p.h - 34;
  const titleTxt = (b.title || "").trim();
  const hasTitle = titleTxt && titleTxt !== (b.headline || "").trim();
  // 02/01/2027 : texte AUSSI GRAND QUE LA CARTE LE PERMET (le public lit sur un téléphone, certains voient mal) — avant, une
  // carte aux deux tiers vide gardait une petite écriture. Titre et points grandissent ensemble jusqu'à remplir la carte.
  const sepH = 30;
  const pts = b.points && b.points.length ? b.points : null;
  const BUL = { dot: "m 12 0 b 19 0 24 5 24 12 b 24 19 19 24 12 24 b 5 24 0 19 0 12 b 0 5 5 0 12 0", square: "m 3 3 l 21 3 l 21 21 l 3 21", arrow: "m 2 3 l 22 12 l 2 21" }[T.bullet] || "m 12 0 b 19 0 24 5 24 12 b 24 19 19 24 12 24 b 5 24 0 19 0 12 b 0 5 5 0 12 0";
  const bulletW = 50;
  const layout = (em) => (pts ? pts.map((pt) => wrapPx(pt, innerW - bulletW, em)) : [wrapPx(b.text, innerW, em)]);
  const heightOf = (gs, em) => gs.reduce((n, l) => n + l.length, 0) * lh(em) * 1.06 + (pts ? (gs.length - 1) * lh(em) * 0.4 : 0);
  let bEm = vertical ? 66 : 84, tEm, tLines, titleH, room, groups;
  const poser = () => {
    tEm = Math.max(Math.min(L.titleSize, 44), Math.round(bEm * 1.16)); tLines = [];
    if (hasTitle) while (!(tLines = wrapPx(titleTxt, innerW, tEm, 2)) || tLines.some((l) => tw(l, tEm) > innerW)) { tEm -= 2; if (tEm < 30) { tLines = wrapClamp(titleTxt, innerW, tEm, 3); break; } }
    titleH = tLines.length ? tLines.length * lh(tEm) + 14 : 0;
    room = availBottom - y - titleH - sepH;
    groups = layout(bEm);
  };
  const deborde = () => heightOf(groups, bEm) > room || groups.flat().some((l) => tw(l, bEm) > (pts ? innerW - bulletW : innerW));
  for (poser(); deborde() && bEm > 26; poser()) bEm -= 1;
  if (heightOf(groups, bEm) > room) {
    if (pts) { while (groups.length > 2 && heightOf(groups, bEm) > room) groups.pop(); }
    else groups = [wrapClamp(b.text, innerW, bEm, Math.max(2, Math.floor(room / (lh(bEm) * 1.06))))];
  }
  y += Math.max(0, (room - heightOf(groups, bEm)) * 0.45);

  if (tLines.length) {
    ass.add(3, t0 + 0.1, t1, `{\\an${an}\\move(${tx + slide},${y},${tx},${y},0,320)\\fs${fs(tEm)}\\bord0\\shad2${c4(P.black, 0.6)}${c1(P.gold)}\\fad(260,160)}${tLines.join("\\N")}`);
    y += titleH;
  }
  ass.add(2, t0 + 0.2, t1, `{\\an7\\pos(${rtl ? tx - 90 : tx},${y})\\bord0\\shad0${c1(P.accent)}\\fscx2\\t(0,420,\\fscx100)\\fad(100,160)\\p1}${rrect(90, 6, 3)}{\\p0}`);
  y += sepH;
  const keys = keyWords(pts ? pts.join(" ") : b.text, 4);
  const lineH = lh(bEm) * 1.06;
  const step = Math.min(0.24, Math.max(0.08, (t1 - t0 - 1.2) / Math.max(1, groups[0].length)));
  const textX = pts ? (rtl ? tx - bulletW : tx + bulletW) : tx;
  let ly = y;
  groups.forEach((lines, gi) => {
    const gStart = t0 + 0.45 + gi * Math.min(0.6, Math.max(0.2, (t1 - t0 - 1.4) / groups.length));
    if (pts && gStart < t1 - 0.2) {
      const cx = rtl ? tx - 13 : tx + 13, cy = ly + lh(bEm) * 0.5;
      ass.add(3, gStart, t1, `{\\an7\\pos(${cx - 12},${cy - 12})\\bord0\\shad0${c1(P.gold)}\\fscx0\\fscy0\\t(0,220,\\fscx100\\fscy100)\\fad(0,160)\\p1}${BUL}{\\p0}`);
    }
    lines.forEach((ln, k) => {
      const yy = ly + k * lineH;
      const ls = pts ? gStart + k * 0.07 : t0 + 0.45 + k * step;
      if (ls >= t1 - 0.2) return;
      placeWords({ layer: 3, t0: ls, t1, line: ln, em: bEm, edge: textX, yc: yy + lh(bEm) / 2, keys, hi: P.gold, base: P.white, tags: `\\fs${fs(bEm)}\\bord0\\shad1${c4(P.black, 0.5)}`, move: { dx: rtl ? -40 : 40, dy: 12, ms: 240 }, stagger: 0.045, fadeOut: 160 });
    });
    ly += lines.length * lineH + (pts ? lh(bEm) * 0.4 : 0);
  });

  // flèche pulsante qui relie la carte à la vidéo (inutile en shorts : la carte est posée sur la vidéo)
  if (SHORTS || STACKED) return; // (carte sous la vidéo : pas de flèche latérale)
  const w = winSplitFinal;
  const ax = layoutRTL ? w.x - 4 : w.x + w.w + 4;
  const ay = w.y + w.h / 2;
  const dir = layoutRTL ? 1 : -1; // pointe vers la vidéo
  const arrow = `m 0 0 l ${-dir * 24} ${-27} l ${-dir * 24} ${-11} l ${-dir * 40} ${-11} l ${-dir * 40} ${11} l ${-dir * 24} ${11} l ${-dir * 24} ${27}`;
  ass.add(8, t0 + 0.2, t1, `{\\an7\\pos(${ax},${ay})\\bord2${c3(P.dark)}\\shad0${c1(P.accent)}\\fad(200,150)\\t(0,500,\\fscx125\\fscy125)\\t(500,1000,\\fscx100\\fscy100)\\t(1000,1500,\\fscx125\\fscy125)\\t(1500,2000,\\fscx100\\fscy100)\\p1}${arrow}{\\p0}`);
});

// 7) hook d'ouverture (absent si aucune IA n'a pu l'écrire)
if (plan.hook) {
  const t0 = 0.15, t1 = HOOK_END;
  const box = winNormal;
  // (vidéo verticale dans un écran horizontal : le hook prend toute la largeur au lieu de la colonne étroite)
  const hw = PORTRAIT_IN_LANDSCAPE ? 1300 : Math.min(box.w * 0.92, vertical ? 940 : 1200);
  let em = L.hookSize;
  let lines = wrapPx(plan.hook, hw - 90, em, 4);
  if (!lines) { em = Math.round(em * 0.8); lines = wrapClamp(plan.hook, hw - 90, em, 4); }
  let hh = lines.length * lh(em) + 64;
  if (HOOK_ZONE) { // shorts : le hook tient dans la bande libre, jamais sur le visage
    const avail = HOOK_ZONE.y1 - HOOK_ZONE.y0;
    while (hh > avail && em > 34) { em -= 4; lines = wrapClamp(plan.hook, hw - 90, em, 3); hh = lines.length * lh(em) + 40; }
  }
  let cx = box.x + box.w / 2, cy = HOOK_ZONE ? (HOOK_ZONE.y0 + HOOK_ZONE.y1) / 2 : box.y + box.h / 2;
  let hwF = hw, offFace = false;
  if (!HOOK_ZONE && FACE_N) {
    // JAMAIS sur le visage : 1) à côté de la vidéo s'il y a la place (écran horizontal), 2) sous le visage,
    // 3) au-dessus (zone du bandeau de titre, pas encore affiché pendant la question)
    const F = FACE_N, zones = [];
    const sL = { x: 50, w: box.x - 30 - 50 }, sR = { x: box.x + box.w + 30, w: W - 50 - (box.x + box.w + 30) };
    for (const sd of rtl ? [sR, sL] : [sL, sR]) if (sd.w >= 560) zones.push({ cx: sd.x + sd.w / 2, w: Math.min(sd.w, 900), y0: CONTENT_TOP, y1: CONTENT_BOT, mid: box.y + box.h / 2 });
    zones.push({ cx, w: hw, y0: F.y1, y1: CONTENT_BOT });
    zones.push({ cx: bannerR.x + bannerR.w / 2, w: Math.min(hw, bannerR.w), y0: bannerR.y, y1: Math.max(bannerR.y + bannerR.h, Math.min(F.y0, CONTENT_BOT)) });
    let best = null;
    for (const z of zones) {
      const avail = z.y1 - z.y0;
      if (avail < 90) continue;
      let e2 = L.hookSize, l2 = wrapPx(plan.hook, z.w - 90, e2, 4), pad = 64;
      const hOf = () => (l2 ? l2.length * lh(e2) + pad : 1e9);
      while (hOf() > avail && e2 > 34) { e2 -= 4; if (e2 < 56) pad = 40; l2 = wrapPx(plan.hook, z.w - 90, e2, 4) || wrapClamp(plan.hook, z.w - 90, e2, 3); }
      if (hOf() > avail) continue;
      const cand = { z, em: e2, lines: l2, hh: hOf() };
      if (e2 >= 48) { best = cand; break; }
      if (!best || e2 > best.em) best = cand;
    }
    if (best) {
      ({ em, lines, hh } = best);
      hwF = best.z.w; cx = best.z.cx;
      const c0 = best.z.mid ?? (best.z.y0 + best.z.y1) / 2;
      cy = Math.max(best.z.y0 + hh / 2, Math.min(best.z.y1 - hh / 2, c0));
      offFace = true;
      console.log(`Question d'ouverture : placée hors du visage (x ${Math.round(cx - hwF / 2)}→${Math.round(cx + hwF / 2)}, y ${Math.round(cy - hh / 2)}→${Math.round(cy + hh / 2)})`);
    } else console.log("⚠ Question d'ouverture : aucune place hors du visage → non affichée (le visage reste dégagé).");
    if (!best) lines = [];
  }
  if (lines.length) ass.add(7, t0, t1, `{\\an7\\pos(${cx - hwF / 2},${cy - hh / 2})\\bord6${c3(P.gold)}${c1(P.dark, 0.92)}\\shad0\\fad(150,260)\\t(0,300,\\bord10)\\t(300,600,\\bord6)\\p1}${rrect(hwF, hh, 34)}{\\p0}`);
  const keys = keyWords(plan.hook, 1);
  lines.forEach((ln, k) => placeWords({ layer: 8, t0, t1, line: ln, em, edge: rtl ? cx + lineW(ln, em) / 2 : cx - lineW(ln, em) / 2, yc: cy + (k - (lines.length - 1) / 2) * lh(em), keys, hi: P.gold, base: P.white, tags: `\\fs${fs(em)}\\bord0\\shad3${c4(P.black, 0.7)}`, stagger: 0.09, fadeOut: 260 }));
  if (HOOK_ZONE) emojiOverlays.push({ file: emojiFile(plan.hookEmoji), kind: "hook", t0, t1, x: cx + hw / 2 - 70, y: cy + hh / 2 - 70, size: 110 });
  else if (offFace) { // emoji sur un coin de la carte, du côté opposé au visage ; aucun coin libre → pas d'emoji
    const fcx = (FACE_N.x0 + FACE_N.x1) / 2, fcy = (FACE_N.y0 + FACE_N.y1) / 2;
    const corners = [[cx + hwF / 2 - 70, cy + hh / 2 - 70], [cx - hwF / 2 - 40, cy + hh / 2 - 70], [cx + hwF / 2 - 70, cy - hh / 2 - 40], [cx - hwF / 2 - 40, cy - hh / 2 - 40]]
      .map(([x, y]) => ({ x: Math.max(4, Math.min(W - 114, x)), y: Math.max(4, Math.min(H - 114, y)) }))
      .filter((c) => !hitsFace({ x: c.x, y: c.y - 14, w: 110, h: 124 }, FACE_N))
      .sort((p, q) => Math.hypot(q.x - fcx, q.y - fcy) - Math.hypot(p.x - fcx, p.y - fcy));
    if (corners[0]) emojiOverlays.push({ file: emojiFile(plan.hookEmoji), kind: "hook", t0, t1, x: corners[0].x, y: corners[0].y, size: 110 });
  } else if (FACE_N) { /* question non affichée : pas d'emoji non plus */ }
  else emojiOverlays.push({ file: emojiFile(plan.hookEmoji), kind: "hook", t0, t1, x: cx - 80, y: cy - hh / 2 - 150, size: 160 });
}

// stickers emoji (coin de la fenêtre) + petits emojis qui montent
merged.filter((s) => s.state !== "split").forEach((s) => {
  const b = beats[s.beat];
  if (s.t0 < HOOK_END) return;
  const w = winNormal;
  const size = vertical ? 130 : 140;
  const F = SHORTS ? null : faceOf(s.state);
  // sticker : coin haut de la fenêtre ; s'il touche le visage → l'autre coin ; les deux → pas de sticker
  const stA = { x: layoutRTL ? w.x - size * 0.35 : w.x + w.w - size * 0.65, y: w.y - size * 0.45 };
  const stB = { x: layoutRTL ? w.x + w.w - size * 0.65 : w.x - size * 0.35, y: w.y - size * 0.45 };
  const stOk = STICKER_AT ? { x: STICKER_AT.x, y: STICKER_AT.y, size: 110 }
    : [stA, stB, { x: layoutRTL ? w.x - size - 14 : w.x + w.w + 14, y: w.y + 6 }, { x: layoutRTL ? w.x + w.w + 14 : w.x - size - 14, y: w.y + 6 }]
      .map((c) => ({ ...c, size }))
      .find((c) => c.x >= 6 && c.x + size <= W - 6 && !hitsFace({ x: c.x, y: c.y - 14, w: size, h: size + 14 }, F)); // (3e/4e choix : juste à côté de la fenêtre)
  if (stOk) emojiOverlays.push({ file: emojiFile(b.emoji), kind: "sticker", t0: s.t0 + 0.2, t1: Math.min(s.t1, s.t0 + 3.6), ...stOk });
  if (!SHORTS) [0, 1].forEach((k) => { // (shorts : pas d'emojis volants, ils traverseraient les zones protégées)
    let fx = (k ? w.x + w.w * 0.18 : w.x + w.w * 0.78);
    const fy = w.y + w.h - 150, ft0 = s.t0 + 0.5 + k * 0.45;
    let life = 2.2;
    // l'emoji monte de 150 px/s : s'il passerait sur le visage, il s'arrête avant ; pas la place → il monte juste à
    // côté de la fenêtre ; pas la place non plus → pas d'emoji
    const under = (x) => F && x - 22 < F.x1 && x + 78 + 22 > F.x0;
    if (under(fx)) {
      const rise = fy - (F.y1 + 6);
      if (rise >= 90) life = Math.min(life, rise / 150);
      else {
        const out = k ? w.x - 78 - 30 : w.x + w.w + 30;
        if (out < 28 || out + 78 + 28 > W || under(out)) return;
        fx = out;
      }
    }
    emojiOverlays.push({ file: emojiFile(b.emoji), kind: "float", t0: ft0, t1: Math.min(s.t1, ft0 + life), x: fx, y: fy, size: 78 });
  });
});

const style = (() => {
  try { return existsSync(`${CONTENT_DIR}/style.json`) ? JSON.parse(readFileSync(`${CONTENT_DIR}/style.json`, "utf8")) : {}; }
  catch (e) { console.log(`⚠ content/style.json illisible (${e.message}) : réglages par défaut.`); return {}; }
})();
const subMode = AUTO_SUBS_OFF ? "off" : String(process.env.SUBTITLES || style.subtitles || "full").toLowerCase(); // full | keywords | off
const normTok = (t) => String(t).replace(/[\p{P}\p{S}\u00A0]/gu, "").replace(/[\u064B-\u065F\u0670\u0640]/g, "").trim();
console.log(`Sous-titres : mode « ${subMode} »`);
// 8) sous-titres dynamiques mot à mot : pop, légère inclinaison, couleur qui change à chaque phrase
if (subMode === "keywords") {
  // mode mots-clés : seuls les mots importants apparaissent, en grand, au moment où le locuteur les prononce
  const kset = new Set(plan.keywords || []);
  const evs = [];
  let ci = 0;
  for (const w of tr.words.filter((x) => x.t0 < D)) {
    if (!kset.has(normTok(w.w))) continue;
    ci++;
    const em = SUBS_BAND ? L.subsSize * 1.1 : L.subsSize * 1.5; // (bande réservée : le mot-clé y tient)
    evs.push({ t0: w.t0, t1: Math.max(w.t1, w.t0 + 1.0), text: `{\\an2\\pos(${W / 2},${L.subsY})\\frz${ci % 2 ? -4 : 4}\\fs${fs(em)}\\fscx60\\fscy60\\t(0,100,\\fscx118\\fscy118)\\t(100,200,\\fscx100\\fscy100)\\bord9${c3(P.black)}\\shad4${c4(P.black, 0.6)}${c1(SUB_COLORS[ci % SUB_COLORS.length])}\\fad(0,120)}${esc(w.w)}` });
  }
  for (let k = 1; k < evs.length; k++) {
    const a = evs[k - 1], b = evs[k];
    if (b.t0 < a.t1) a.t1 = Math.max(a.t0 + 0.08, b.t0);
  }
  evs.forEach((e) => (e.texts || [e.text]).forEach((tx) => ass.add(10, e.t0, e.t1, tx)));
} else if (subMode !== "off") {
  const words = tr.words.filter((w) => w.t0 < D);
  const phrases = [];
  let cur = [];
  const flush = () => { if (cur.length) phrases.push(cur); cur = []; };
  for (const w of words) {
    const gap = cur.length ? w.t0 - cur[cur.length - 1].t1 : 0;
    const wide = tw([...cur, w].map((x) => x.w).join(" "), L.subsSize * 1.14);
    if (cur.length && (cur.length >= L.subsWords || wide > L.subsPx || gap > 0.55)) flush();
    cur.push(w);
    if (/[.!?؟…]$/.test(w.w) && cur.length >= 2) flush();
  }
  flush();
  const cx = W / 2;
  const evs = [];
  phrases.forEach((ph, pi) => {
    const nextStart = pi < phrases.length - 1 ? phrases[pi + 1][0].t0 - 0.05 : Infinity;
    const prevEnd = pi > 0 ? phrases[pi - 1][phrases[pi - 1].length - 1].t1 + 0.02 : 0;
    const hi = SUB_COLORS[pi % SUB_COLORS.length];
    const tilt = T.tilt ? (pi % 2 ? 2 : -2) : 0;
    ph.forEach((w, i) => {
      const t0 = i === 0 ? Math.max(prevEnd, w.t0 - 0.05) : w.t0;
      let t1 = i < ph.length - 1 ? ph[i + 1].t0 : Math.min(w.t1 + 0.18, nextStart);
      if (t1 - t0 < 0.12) t1 = t0 + 0.12;
      let texts;
      if (rtl) {
        // arabe : un événement par mot (voir rtlWords), mot actif en couleur et agrandi
        const toks = ph.map((x) => esc(x.w));
        const em = L.subsSize;
        // 02/01/2027 : le mot coloré grossit de 14 % : sa place est réservée des deux côtés (avant, il se collait aux voisins) ;
        // l'écart ne change pas d'un mot à l'autre : rien ne saute.
        const lw = toks.map((t) => wordPx(t, em)), trou = (j) => (j < toks.length - 1 ? gapPx(em) + 0.075 * Math.max(lw[j], lw[j + 1]) + 6 : 0);
        const total = toks.reduce((n, t, j) => n + lw[j] + trou(j), 0);
        let xr = cx + total / 2;
        const yc = Math.round(L.subsY - lh(em) / 2);
        texts = toks.map((t, j) => {
          const w = wordPx(t, em);
          const xc = Math.round(xr - w / 2);
          xr -= w + trou(j);
          const act = j === i;
          const sc = act ? 114 : 100;
          let popT = i === 0 ? `\\fscx70\\fscy70\\t(0,90,\\fscx118\\fscy118)\\t(90,170,\\fscx${sc}\\fscy${sc})` : `\\fscx${sc}\\fscy${sc}`;
          let posT = `\\pos(${xc},${yc})`;
          if (i === 0 && T.subAnim === "drop") popT = `\\fscx140\\fscy140\\t(0,130,\\fscx${sc}\\fscy${sc})`;
          if (i === 0 && T.subAnim === "slide") { popT = `\\fscx${sc}\\fscy${sc}`; posT = `\\move(${xc},${yc + 34},${xc},${yc},0,130)`; }
          return `{\\an5${posT}\\fs${fs(em)}${popT}\\bord${vertical ? 8 : 7}${c3(P.black)}\\shad3${c4(P.black, 0.6)}${c1(act ? hi : P.white)}}${t}`;
        });
      } else {
        const line = ph.map((x, j) => {
          const wd = esc(x.w);
          return j === i ? `{${c1(hi)}\\fscx114\\fscy114}${wd}{${c1(P.white)}\\fscx100\\fscy100}` : wd;
        }).join(" ");
        let pop = i === 0 ? "\\fscx70\\fscy70\\t(0,90,\\fscx116\\fscy116)\\t(90,170,\\fscx100\\fscy100)" : "";
        let posL = `\\pos(${cx},${L.subsY})`;
        if (i === 0 && T.subAnim === "drop") pop = "\\fscx140\\fscy140\\t(0,130,\\fscx100\\fscy100)";
        if (i === 0 && T.subAnim === "slide") posL = `\\move(${cx},${L.subsY + 34},${cx},${L.subsY},0,130)`;
        texts = [`{\\an2${posL}\\frz${tilt}\\fs${fs(L.subsSize)}${pop}\\bord${vertical ? 8 : 7}${c3(P.black)}\\shad3${c4(P.black, 0.6)}${c1(P.white)}}${line}`];
      }
      evs.push({ t0, t1, texts });
    });
  });
  // jamais deux sous-titres en même temps (les horodatages de la transcription se chevauchent parfois)
  for (let k = 1; k < evs.length; k++) {
    const a = evs[k - 1], b = evs[k];
    if (b.t0 < a.t1) {
      if (b.t0 - a.t0 >= 0.06) a.t1 = b.t0;
      else { b.t0 = a.t0 + 0.06; a.t1 = b.t0; }
      if (b.t1 <= b.t0) b.t1 = b.t0 + 0.1;
    }
  }
  evs.forEach((e) => (e.texts || [e.text]).forEach((tx) => ass.add(10, e.t0, Math.min(e.t1, D), tx)));
}

// 9) ticker de disclaimers permanent : défilement continu SANS trou (largeur mesurée exactement), assez grand et assez
// lent pour être lu sur un téléphone ; étiquette fixe côté début de lecture ; en arabe le texte défile de gauche à droite
// (sens des bandeaux d'info arabes : le début de la phrase entre en premier).
{
  const tk = L.ticker;
  const mid = tk.y + tk.h / 2 + 1;
  ass.shape(11, 0, DT, 0, tk.y, `m 0 0 l ${W} 0 l ${W} ${tk.h} l 0 ${tk.h}`, c1(P.dark, 0.92));
  ass.shape(11, 0, DT, 0, tk.y, `m 0 0 l ${W} 0 l ${W} 3 l 0 3`, c1(P.accent));
  const label = esc(tickerLabel(lang));
  const lEm = Math.round(tk.size * 0.78);
  const labW = Math.round(tw(label, lEm) + 44);
  const labX = rtl ? W - labW : 0;
  ass.shape(13, 0, DT, labX, tk.y + 3, `m 0 0 l ${labW} 0 l ${labW} ${tk.h - 3} l 0 ${tk.h - 3}`, c1(P.accent));
  ass.add(14, 0, DT, `{\\an5\\pos(${labX + labW / 2},${mid + 1})\\fs${fs(lEm)}\\bord0\\shad0${rtl ? "" : "\\fsp2"}${c1(P.white)}}${label}`);
  const full = plan.disclaimers.map((t) => esc(t).replace(/ +/g, " ")).join("   ●   ") + "   ●";
  const exact = measureLine({ text: full, fs: fs(tk.size), font, dir: CONTENT_DIR });
  const textW = Math.round((exact || tw(full, tk.size)) * 1.01) + 8;
  const speed = vertical ? 85 : 100; // px/s (avant : 150 = illisible)
  console.log(`Ticker : texte ${tk.size}px, largeur ${textW}px (${exact ? "mesurée" : "estimée"}), ${speed} px/s, sens ${rtl ? "→" : "←"}`);
  const gap = 160;
  const cycle = (textW + gap) / speed;
  const dur = (W + textW) / speed;
  const clip = rtl ? `\\clip(0,${tk.y},${W - labW},${tk.y + tk.h})` : `\\clip(${labW},${tk.y},${W},${tk.y + tk.h})`;
  for (let start = 0; start < DT; start += cycle) {
    const ms = Math.round(dur * 1000);      // durée explicite : sinon le dernier passage, coupé par la fin de la vidéo, accélère et recouvre le précédent
    const mv = rtl ? `\\move(${-textW},${mid},${W},${mid},0,${ms})` : `\\move(${W},${mid},${-textW},${mid},0,${ms})`;
    ass.add(12, start, Math.min(DT, start + dur), `{\\an4${mv}${clip}\\fs${fs(tk.size)}\\bord0\\shad0${c1(P.white)}}${full}`);
  }
}

// 10) mentions de protection juridique : carte sobre posée sur le bandeau de titre (jamais sur la vidéo ni le visage)
const LEGAL_COL = (() => {
  const kEm = vertical ? 24 : 20;
  const kick = esc(legalKicker(lang));
  return { kEm, kick, w: Math.round(Math.max(vertical ? 150 : 170, tw(kick, kEm) + 36)) };
})();
// grande carte (≈ demi-écran, à côté du visage) : bouclier + « mention légale » en tête, texte centré en grand
function legalBig(g) {
  const { x: bx, y: by, w: bw, h: bh } = g.rect;
  const t0 = g.t0, t1 = g.t1;
  const fad = `\\fad(260,320)`;
  const mvy = 26; // légère montée à l'apparition
  const mv = (x, y) => `\\move(${Math.round(x)},${Math.round(y + mvy)},${Math.round(x)},${Math.round(y)},0,280)`;
  ass.add(13, t0, t1, `{\\an7${mv(bx, by)}\\bord4${c3(P.gold, 0.35)}${c1(P.dark, 0.97)}\\shad0${fad}\\p1}${rrect(bw, bh, 30)}{\\p0}`);
  const headH = Math.round(Math.min(150, Math.max(96, bh * 0.24)));
  ass.add(14, t0, t1, `{\\an7${mv(bx, by)}\\bord0\\shad0${c1(P.gold, 0.12)}${fad}\\p1}${rrect(bw, headH, 30)}{\\p0}`);
  const kEm = Math.round(Math.min(40, Math.max(26, headH * 0.3)));
  const kick = esc(legalKicker(lang));
  const sh = Math.round(headH * 0.56), sw = Math.round(sh * 0.84);
  const kW = tw(kick, kEm), gap = 18, rowW = sw + gap + kW;
  const rowX = bx + bw / 2 - rowW / 2, cyH = by + headH / 2;
  const sx = Math.round(rtl ? rowX + kW + gap : rowX), sy = Math.round(cyH - sh / 2);
  const shield = `m ${sw / 2} 0 l ${sw} ${sh * 0.17} l ${sw} ${sh * 0.48} b ${sw} ${sh * 0.76} ${sw * 0.74} ${sh * 0.92} ${sw / 2} ${sh} b ${sw * 0.26} ${sh * 0.92} 0 ${sh * 0.76} 0 ${sh * 0.48} l 0 ${sh * 0.17}`;
  ass.add(15, t0, t1, `{\\an7${mv(sx, sy)}\\bord0\\shad0${c1(P.gold)}${fad}\\p1}${shield}{\\p0}`);
  const ck = `m ${sw * 0.27} ${sh * 0.5} l ${sw * 0.43} ${sh * 0.66} l ${sw * 0.75} ${sh * 0.33}`;
  ass.add(16, t0, t1, `{\\an7${mv(sx, sy)}\\1a&HFF&\\bord${Math.max(2, Math.round(sh / 16))}${c3(P.dark)}\\shad0${fad}\\p1}${ck}{\\p0}`);
  const kx = rtl ? rowX + kW / 2 : rowX + sw + gap + kW / 2;
  ass.add(15, t0, t1, `{\\an5${mv(kx, cyH)}\\fs${fs(kEm)}\\bord0\\shad0${c1(P.gold)}${fad}}${kick}`);
  // texte : le plus grand qui tient
  const tW = bw - 90, tH = bh - headH - 70;
  const sizes = [72, 66, 60, 54, 48, 44, 40, 36, 32, 28, 24];
  let em = sizes[sizes.length - 1], lines = null;
  for (const e of sizes) {
    const l = wrapPx(g.text, tW, e, 8);
    if (l && l.length * lh(e) <= tH && l.every((ln) => tw(ln, e) <= tW)) { em = e; lines = l; break; }
  }
  if (!lines) lines = wrapClamp(g.text, tW, em, Math.max(1, Math.floor(tH / lh(em))));
  const cyT = by + headH + 14 + tH / 2;
  lines.forEach((ln, k) => {
    const yc = cyT + (k - (lines.length - 1) / 2) * lh(em);
    ass.add(15, t0 + 0.12, t1, `{\\an5${mv(bx + bw / 2, yc)}\\fs${fs(em)}\\bord0\\shad0${c1(P.white)}\\fad(300,320)}${ln}`);
  });
  // fine jauge de temps restant (bas de la carte)
  const gx = bx + 40, gw = bw - 80;
  ass.add(15, t0, t1, `{\\an${rtl ? 9 : 7}\\pos(${rtl ? gx + gw : gx},${by + bh - 22})\\bord0\\shad0${c1(P.gold, 0.6)}\\fscx100\\t(0,${LEGAL_LEN * 1000},\\fscx0)${fad}\\p1}m 0 0 l ${gw} 0 l ${gw} 5 l 0 5{\\p0}`);
}
legalAt.forEach((g) => {
  if (g.rect) { legalBig(g); return; }
  const { x: bx, y: by, w: bw, h: bh } = bannerR;
  const t0 = g.t0, t1 = g.t1;
  const col = LEGAL_COL;
  const fad = `\\fad(260,320)`;
  ass.add(13, t0, t1, `{\\an7\\pos(${bx},${by})\\bord2${c3(P.gold, 0.55)}${c1(P.dark, 0.97)}\\shad0${fad}\\p1}${rrect(bw, bh, 22)}{\\p0}`);
  // colonne : bouclier + « mention légale »
  const colX = rtl ? bx + bw - col.w : bx;
  ass.add(14, t0, t1, `{\\an7\\pos(${colX},${by})\\bord0\\shad0${c1(P.gold, 0.12)}${fad}\\p1}${rrect(col.w, bh, 22)}{\\p0}`);
  const sh = Math.round(Math.min(bh * 0.42, 64)), sw = Math.round(sh * 0.84);
  const kH = lh(col.kEm);
  const blockH = sh + 8 + kH;
  const sx = Math.round(colX + col.w / 2 - sw / 2), sy = Math.round(by + bh / 2 - blockH / 2);
  const shield = `m ${sw / 2} 0 l ${sw} ${sh * 0.17} l ${sw} ${sh * 0.48} b ${sw} ${sh * 0.76} ${sw * 0.74} ${sh * 0.92} ${sw / 2} ${sh} b ${sw * 0.26} ${sh * 0.92} 0 ${sh * 0.76} 0 ${sh * 0.48} l 0 ${sh * 0.17}`;
  ass.add(15, t0, t1, `{\\an7\\pos(${sx},${sy})\\bord0\\shad0${c1(P.gold)}${fad}\\p1}${shield}{\\p0}`);
  const ck = `m ${sw * 0.27} ${sh * 0.5} l ${sw * 0.43} ${sh * 0.66} l ${sw * 0.75} ${sh * 0.33}`;
  ass.add(16, t0, t1, `{\\an7\\pos(${sx},${sy})\\1a&HFF&\\bord${Math.max(2, Math.round(sh / 16))}${c3(P.dark)}\\shad0${fad}\\p1}${ck}{\\p0}`);
  ass.add(15, t0, t1, `{\\an8\\pos(${colX + col.w / 2},${sy + sh + 8})\\fs${fs(col.kEm)}\\bord0\\shad0${rtl ? "" : "\\fsp2"}${c1(P.gold)}${fad}}${col.kick}`);
  // texte de la mention
  const tx0 = rtl ? bx + 30 : colX + col.w + 30;
  const tW = bw - col.w - 60;
  const sizes = vertical ? [44, 40, 37, 34, 31, 28] : [44, 40, 36, 32, 29, 26];
  let em = sizes[sizes.length - 1], lines = null;
  for (const e of sizes) {
    const l = wrapPx(g.text, tW, e, vertical ? 3 : 2);
    if (l && l.length * lh(e) <= bh - 24) { em = e; lines = l; break; }
  }
  if (!lines) lines = wrapClamp(g.text, tW, em, vertical ? 3 : 2);
  const edge = rtl ? tx0 + tW : tx0;
  lines.forEach((ln, k) => {
    const yc = Math.round(by + bh / 2 + (k - (lines.length - 1) / 2) * lh(em));
    ass.add(15, t0 + 0.12, t1, `{\\an${rtl ? 6 : 4}\\pos(${Math.round(edge)},${yc})\\fs${fs(em)}\\bord0\\shad0${c1(P.white)}\\fad(300,320)}${ln}`);
  });
  // fine jauge de temps restant (bas de la carte)
  const gx = rtl ? bx + 22 : bx + col.w + 22, gw = bw - col.w - 44;
  ass.add(15, t0, t1, `{\\an${rtl ? 9 : 7}\\pos(${rtl ? gx + gw : gx},${by + bh - 9})\\bord0\\shad0${c1(P.gold, 0.6)}\\fscx100\\t(0,${LEGAL_LEN * 1000},\\fscx0)${fad}\\p1}m 0 0 l ${gw} 0 l ${gw} 3 l 0 3{\\p0}`);
});

// 11) écran de fin sobre : fond flouté de la dernière image, voile sombre, logo rond, nom de la chaîne, merci + abonnement
let OUTRO_LOGO = null;
if (OUTRO_D) {
  const t0 = D, t1 = DT;
  const O = outroText(lang);
  ass.shape(10, t0, t1, 0, 0, FULL, `${c1(P.dark, 0.66)}\\fad(700,0)`);
  // vignettage doux (bords plus sombres)
  ass.add(10, t0, t1, `{\\an7\\pos(0,0)\\1a&HFF&\\bord${Math.round(Math.min(W, H) * 0.16)}${c3(P.black, 0.55)}\\blur${Math.round(Math.min(W, H) * 0.12)}\\shad0\\fad(900,0)\\p1}${FULL}{\\p0}`);
  const lg = CH.logo ? (vertical ? 230 : 170) : 0;
  const name = CH.nom ? esc(CH.nom) : "";
  const nEm = vertical ? 32 : 30;
  const maxW = W - (vertical ? 140 : 400);
  let tEm = vertical ? 70 : 68; while (tEm > 40 && tw(O.title, tEm) > maxW) tEm -= 2;
  let sEm = vertical ? 42 : 38; while (sEm > 26 && tw(O.sub, sEm) > maxW) sEm -= 2;
  const oEm = vertical ? 30 : 28;
  const parts = [lg ? lg + 44 : 0, name ? lh(nEm) + 18 : 0, lh(tEm), 30 + 3 + 30, lh(sEm), 12 + lh(oEm)];
  const total = parts.reduce((a, b) => a + b, 0);
  let y = Math.round(H * (vertical ? 0.44 : 0.46) - total / 2);
  if (lg) { OUTRO_LOGO = { x: even(W / 2 - lg / 2), y: even(y), s: even(lg), t0 }; y += lg + 44;
    ass.add(10, t0 + 0.2, t1, `{\\an7\\pos(${OUTRO_LOGO.x},${OUTRO_LOGO.y})\\1a&HFF&\\bord3${c3(P.white, 0.45)}\\blur1\\shad0\\fad(700,0)\\p1}${rrect(OUTRO_LOGO.s, OUTRO_LOGO.s, Math.round(OUTRO_LOGO.s * 0.22))}{\\p0}`); }
  const txt = (layer, d, yy, em, col, text, extra = "") =>
    ass.add(layer, t0 + d, t1, `{\\an8\\move(${W / 2},${Math.round(yy + 16)},${W / 2},${Math.round(yy)},0,700)\\fs${fs(em)}\\bord0\\shad2${c4(P.black, 0.5)}${c1(col.c, col.a)}${extra}\\fad(650,0)}${text}`);
  if (name) { txt(14, 0.45, y, nEm, { c: P.gold, a: 1 }, name, rtl ? "" : "\\fsp4"); y += lh(nEm) + 18; }
  txt(14, 0.6, y, tEm, { c: P.white, a: 1 }, esc(O.title)); y += lh(tEm) + 30;
  const lw = Math.round(Math.min(420, W * 0.3));
  ass.add(14, t0 + 0.9, t1, `{\\an8\\pos(${W / 2},${y})\\bord0\\shad0${c1(P.accent)}\\fscx0\\t(0,700,\\fscx100)\\p1}m 0 0 l ${lw} 0 l ${lw} 3 l 0 3{\\p0}`); y += 3 + 30;
  txt(14, 1.1, y, sEm, { c: P.white, a: 0.92 }, esc(O.sub)); y += lh(sEm) + 12;
  txt(14, 1.35, y, oEm, { c: P.white, a: 0.55 }, esc(O.note));
}

// ---------- effets sonores synthétiques ----------
mkdirSync("assets/sfx", { recursive: true });
mkdirSync(OUTPUT_DIR, { recursive: true });
function synth(name, src) {
  const out = `assets/sfx/${name}.wav`;
  if (existsSync(out)) return out;
  execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", src, "-ar", "48000", "-ac", "2", out]);
  return out;
}
const SV = [
  { w: [500, 7000, 9], p: 880, d: 1320, i: 62 },
  { w: [300, 5000, 6], p: 660, d: 988, i: 55 },
  { w: [800, 9000, 14], p: 1046, d: 1568, i: 70 },
  { w: [400, 4000, 4], p: 740, d: 1174, i: 48 },
][Math.abs(T.sfx || 0) % 4];
const vn = `v${Math.abs(T.sfx || 0) % 4}`;
const SFX = {
  whoosh: synth(`whoosh-${vn}`, `anoisesrc=d=0.55:c=pink:r=48000:a=0.9,highpass=f=${SV.w[0]},lowpass=f=${SV.w[1]},afade=t=in:d=0.22,afade=t=out:st=0.2:d=0.35,tremolo=f=${SV.w[2]}:d=0.5`),
  pop: synth(`pop-${vn}`, `sine=f=${SV.p}:d=0.16:r=48000,afade=t=out:st=0.02:d=0.14,volume=1.2`),
  ding: synth(`ding-${vn}`, `sine=f=${SV.d}:d=0.55:r=48000,aecho=0.7:0.6:60:0.4,afade=t=out:st=0.05:d=0.5`),
  impact: synth(`impact-${vn}`, `sine=f=${SV.i}:d=0.7:r=48000,afade=t=out:st=0.05:d=0.65,volume=2.2`),
};
if (OUTRO_D) SFX.outro = synth("outro-chime", `aevalsrc=0.55*sin(2*PI*523.25*t)*exp(-1.8*t)+0.35*sin(2*PI*783.99*t)*exp(-2.4*t)+0.2*sin(2*PI*1046.5*t)*exp(-3*t):d=2.6:s=48000,aecho=0.8:0.5:140:0.25,afade=t=out:st=1.8:d=0.8`);
const sfxEvents = [{ type: "impact", t: 0.1, v: 0.9 }];
if (OUTRO_D) sfxEvents.push({ type: "outro", t: D + 0.35, v: 0.32 });
beats.forEach((b, i) => { if (i > 0 || b.t0 + 0.2 >= HOOK_END) sfxEvents.push({ type: "ding", t: Math.max(b.t0, HOOK_END - 0.2), v: 0.35 }); });
merged.forEach((s, i) => { if (i > 0) sfxEvents.push({ type: "whoosh", t: s.t0, v: 0.55 }); });
emojiOverlays.filter((e) => e.kind === "sticker").forEach((e) => sfxEvents.push({ type: "pop", t: e.t0, v: 0.5 }));
if (E.tick) pulses.filter((e) => e.kw).slice(0, 120).forEach((e) => sfxEvents.push({ type: "pop", t: e.t, v: 0.16 }));

// ---------- masques arrondis (une image fixe, générée par ffmpeg) ----------
function mask(name, w, h, r) {
  const out = `assets/mask-${name}-${w}x${h}-r${r}.png`;
  if (existsSync(out)) return out;
  const ix = `max(max(${r}-X,X-(${w - 1}-${r})),0)`;
  const iy = `max(max(${r}-Y,Y-(${h - 1}-${r})),0)`;
  const expr = `clip(255*(${r}-sqrt(pow(${ix},2)+pow(${iy},2)))+128,0,255)`;
  execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", `color=c=white:s=${w}x${h}:d=1,format=gray,geq=lum='${expr}'`, "-frames:v", "1", out]);
  return out;
}
const mNormal = mask("n", winNormal.w, winNormal.h, T.radius);
const mSplit = mask("s", winSplitFinal.w, winSplitFinal.h, T.radius);
const mLogo = mask("l", L.logo.w, L.logo.h, 26);
const mOutro = OUTRO_LOGO ? mask("o", OUTRO_LOGO.s, OUTRO_LOGO.s, Math.round(OUTRO_LOGO.s * 0.22)) : null;

// ---------- emojis disponibles ----------
// SAFE_MODE (2e essai après un échec) : pas d'emojis incrustés, moins d'impulsions → graphe ffmpeg minimal
const emojiBox = (e) => (e.kind === "float" ? { x: e.x - 22, y: e.y - 150 * Math.max(0.2, e.t1 - e.t0), w: e.size + 44, h: e.size + 150 * Math.max(0.2, e.t1 - e.t0) } : { x: e.x, y: e.y - 14, w: e.size, h: (e.h || e.size) + 14 });
const underLegal = (e) => legalAt.filter((g) => g.rect && e.t0 < g.t1 + 0.2 && e.t1 > g.t0 - 0.2 && inRect(emojiBox(e), g.rect));
// DERNIER CONTRÔLE : quel que soit le cas de figure, un emoji dont la trajectoire touche le visage est retiré
const onFace = (e) => {
  if (SHORTS || e.kind === "card" || e.kind === "flag") return false;
  const sts = [...new Set(merged.filter((m) => m.t0 < e.t1 && m.t1 > e.t0).map((m) => m.state))];
  return sts.some((st) => hitsFace(emojiBox(e), faceOf(st)));
};
const faceDropped = emojiOverlays.filter(onFace);
if (faceDropped.length) console.log(`Visage protégé : ${faceDropped.length} emoji(s) retiré(s) (ils auraient touché le visage)`);
const surDrapeau = (e) => ["float", "sticker"].includes(e.kind) && emojiOverlays.some((g) => g.kind === "flag" && g.t0 < e.t1 && g.t1 > e.t0 && (e.kind === "float" ? [-1, 1].some(() => inRect(emojiBox(e), emojiBox(g))) : inRect(emojiBox(e), emojiBox(g))));
const usableEmoji = process.env.SAFE_MODE ? [] : emojiOverlays
  .filter((e) => !onFace(e))
  .filter((e) => !surDrapeau(e))
  .filter((e) => existsSync(e.file) && e.t0 < D && !(e.kind === "sticker" && inLegal(e.t0, e.t1)) && !((e.kind === "float" || e.kind === "sticker") && underLegal(e).length))
  .map((e) => ({ ...e, t1: Math.min(e.t1, D), hide: underLegal(e).map((g) => [g.t0 - 0.05, g.t1 + 0.05]) }));
if (process.env.SAFE_MODE) console.log("Mode sûr : emojis désactivés, impulsions limitées.");

// ---------- fichiers de sortie intermédiaires ----------
writeFileSync(`${CONTENT_DIR}/video.ass`, ass.toString());


// ---------- graphe de filtres ----------
const hasAudio = info.hasAudio;
const inputs = [];
const addInput = (args) => { inputs.push(...args); return inputs.filter((a) => a === "-i").length - 1; };
const iSrc = addInput(["-i", videoPath]);
const iLogo = logoFile ? addInput(["-loop", "1", "-framerate", String(FPS), "-i", logoFile]) : -1;
const iMN = addInput(["-loop", "1", "-framerate", String(FPS), "-i", mNormal]);
const iMS = addInput(["-loop", "1", "-framerate", String(FPS), "-i", mSplit]);
const iML = addInput(["-loop", "1", "-framerate", String(FPS), "-i", mLogo]);
const iOL = OUTRO_LOGO ? addInput(["-loop", "1", "-framerate", String(FPS), "-t", OUTRO_D.toFixed(3), "-i", logoFile]) : -1;
const iOM = OUTRO_LOGO ? addInput(["-loop", "1", "-framerate", String(FPS), "-t", OUTRO_D.toFixed(3), "-i", mOutro]) : -1;
const sfxIdx = {};
for (const [k, f] of Object.entries(SFX)) sfxIdx[k] = addInput(["-i", f]);
// chaque emoji n'est décodé QUE pendant sa fenêtre d'affichage (-t + décalage des timestamps) : bien plus rapide
// que des images en boucle sur toute la durée de la vidéo.
const emojiIdx = usableEmoji.map((e) => addInput(["-loop", "1", "-framerate", String(FPS), "-t", Math.max(0.2, e.t1 - e.t0 + 0.1).toFixed(3), "-i", e.file]));

const f = [];
const bw = even(W / 8), bh = even(H / 8);
const gw = even(W / 6), gh = even(H / 6);
const hasPunch = merged.some((s) => s.state === "punch");
const iImg = PAYSAGE ? addInput(["-i", PAYSAGE.fichier]) : iSrc;      // image en plan large ; le son reste celui de la vidéo d'origine
f.push(`[${iImg}:v]setpts=PTS-STARTPTS,fps=${FPS},${PAYSAGE ? "scale=1920:1080:flags=lanczos," : ""}setsar=1${REFRAME ? `,crop=${REFRAME.w}:${REFRAME.h}:${REFRAME.x}:${REFRAME.y}` : ""}${padSec > 0.5 || OUTRO_D ? `,tpad=stop_mode=clone:stop_duration=${((padSec > 0.5 ? padSec + 1 : 0) + (OUTRO_D ? OUTRO_D + 1 : 0)).toFixed(2)}` : ""},split=${hasPunch ? 4 : 3}[bgs][nv0][sv0]${hasPunch ? "[pv0]" : ""}`);
// fond : copie floutée + dérive de teinte + dégradé animé (basse résolution = rapide)
f.push(`[bgs]scale=${bw}:${bh}:force_original_aspect_ratio=increase,crop=${bw}:${bh},gblur=sigma=5,eq=brightness='${MV.bgDark}+${pulseExpr("t", "b", 6)}':saturation=${T.sat}:eval=frame,hue=h='${T.hueSpeed}*t+${MV.hueOffset % 50}':s=1.15,scale=${W}:${H}:flags=bicubic,format=yuv420p[bg0]`);
f.push(`gradients=size=${gw}x${gh}:rate=${FPS}:duration=${DT.toFixed(3)}:${GRAD.map((c, i) => `c${i}=0x${c}`).join(":")}:nb_colors=${GRAD.length}:speed=${MV.gradSpeed},scale=${W}:${H}:flags=bicubic,format=yuv420p[grad]`);
f.push(`[bg0][grad]blend=all_mode=overlay:all_opacity=0.5[bg]`);
f.push(`[${iMN}:v]format=gray,split=${hasPunch ? 2 : 1}${hasPunch ? "[mn1][mn2]" : "[mn1]"}`);
// travelling lent dans la fenêtre : la vidéo "vit" même quand le plan est fixe
// zoompan : travelling lent + "coups" de zoom synchronisés (T = temps de la sortie, d=1 : une image en entrée = une en sortie)
const ZP = pulseExpr(`on/${FPS}`, "a", 7);
const kb = (w, h, base) =>
  `scale=${even(w * 1.5)}:${even(h * 1.5)},zoompan=z='${base}+${ZP}':x='(iw-iw/zoom)/2*(1+0.9*sin(on/${FPS}*0.55))':y='(ih-ih/zoom)/2*(1+0.9*cos(on/${FPS}*0.42))':d=1:s=${w}x${h}:fps=${FPS},format=yuva420p`;
f.push(`[nv0]${kb(winNormal.w, winNormal.h, 1.12)}[nv1]`);
f.push(`[nv1][mn1]alphamerge[nv]`);
f.push(`[sv0]${SPLIT_CROP ? `crop=${SPLIT_CROP.w}:1080:${SPLIT_CROP.x}:0,` : ""}${kb(winSplitFinal.w, winSplitFinal.h, 1.12)}[sv1]`);
f.push(`[${iMS}:v]format=gray[ms]`);
f.push(`[sv1][ms]alphamerge[sv]`);
let last = "bg";
f.push(`[${last}][nv]overlay=${winNormal.x}:${winNormal.y}:enable='${enableFor("normal")}'[o1]`); last = "o1";
f.push(`[${last}][sv]overlay=${winSplitFinal.x}:${winSplitFinal.y}:enable='${enableFor("split")}'[o2]`); last = "o2";
if (hasPunch) {
  f.push(`[pv0]${kb(winNormal.w, winNormal.h, 1.34)}[pv1]`);
  f.push(`[pv1][mn2]alphamerge[pv]`);
  // tremblement court à l'entrée de chaque zoom "punch"
  const shake = merged.filter((s) => s.state === "punch")
    .map((s) => `between(t,${s.t0.toFixed(3)},${(s.t0 + 0.45).toFixed(3)})*8*sin(70*t)*(1-(t-${s.t0.toFixed(3)})/0.45)`).join("+") || "0";
  f.push(`[${last}][pv]overlay=x='${winNormal.x}+(${shake})':y='${winNormal.y}+(${shake})*0.6':enable='${enableFor("punch")}'[o3]`); last = "o3";
}
if (logoFile) {
  f.push(`[${iLogo}:v]format=rgba,scale=${L.logo.w}:${L.logo.h}:force_original_aspect_ratio=decrease,format=rgba,pad=${L.logo.w}:${L.logo.h}:(ow-iw)/2:(oh-ih)/2:color=black@0,format=yuva420p[lg0]`);
  f.push(`[${iML}:v]format=gray[ml]`);
  f.push(`[lg0][ml]alphamerge[lg]`);
  f.push(`[${last}][lg]overlay=${logoR.x}:${logoR.y}${OUTRO_D ? `:enable='lt(t,${D.toFixed(3)})'` : ""}[o4]`); last = "o4";
}
f.push(`[${last}]ass=${CONTENT_DIR}/video.ass:fontsdir=fonts[oass]`); last = "oass";
usableEmoji.forEach((e, k) => {
  const ix = emojiIdx[k];
  const len = Math.max(0.2, e.t1 - e.t0);
  const fade = `fade=in:st=0:d=0.18:alpha=1,fade=out:st=${Math.max(0, len - 0.2).toFixed(3)}:d=0.2:alpha=1`;
  f.push(`[${ix}:v]scale=${e.size}:${e.h || e.size},format=rgba,${fade},setpts=PTS-STARTPTS+${e.t0.toFixed(3)}/TB[e${k}]`);
  const T0 = e.t0.toFixed(3);
  let ex = `${Math.round(e.x)}`, ey = `${Math.round(e.y)}`;
  if (e.kind === "sticker" || e.kind === "hook") ey = `${Math.round(e.y)}-14*abs(sin(5*(t-${T0})))`;
  if (e.kind === "float") { ey = `${Math.round(e.y)}-150*(t-${T0})`; ex = `${Math.round(e.x)}+22*sin(4*(t-${T0}))`; }
  f.push(`[${last}][e${k}]overlay=x='${ex}':y='${ey}':eof_action=pass:enable='between(t,${T0},${e.t1.toFixed(3)})${(e.hide || []).map(([h0, h1]) => `*not(between(t,${h0.toFixed(3)},${h1.toFixed(3)}))`).join("")}'[oe${k}]`);
  last = `oe${k}`;
});
if (OUTRO_LOGO) {
  const o = OUTRO_LOGO;
  f.push(`[${iOL}:v]format=rgba,scale=${o.s}:${o.s}:force_original_aspect_ratio=decrease,format=rgba,pad=${o.s}:${o.s}:(ow-iw)/2:(oh-ih)/2:color=black@0,format=yuva420p[olg0]`);
  f.push(`[${iOM}:v]format=gray[olm]`);
  f.push(`[olg0][olm]alphamerge,fade=in:st=0.25:d=0.7:alpha=1,setpts=PTS-STARTPTS+${o.t0.toFixed(3)}/TB[olg]`);
  f.push(`[${last}][olg]overlay=${o.x}:${o.y}:eof_action=pass:enable='gte(t,${o.t0.toFixed(3)})'[oout]`); last = "oout";
}
f.push(`[${last}]${OUTRO_D ? `fade=t=out:st=${(DT - 0.7).toFixed(3)}:d=0.7,` : ""}format=yuv420p[vout]`);

// audio : voix d'origine + effets sonores calés sur le montage
const byType = {};
sfxEvents.forEach((e, n) => { (byType[e.type] ||= []).push({ ...e, n }); });
const sfxLabels = [];
for (const [type, evs] of Object.entries(byType)) {
  const labels = evs.map((e) => `[x${e.n}]`);
  f.push(evs.length === 1 ? `[${sfxIdx[type]}:a]anull${labels[0]}` : `[${sfxIdx[type]}:a]asplit=${evs.length}${labels.join("")}`);
  evs.forEach((e) => {
    const ms = Math.max(0, Math.round(e.t * 1000));
    f.push(`[x${e.n}]adelay=${ms}|${ms},volume=${e.v}[y${e.n}]`);
    sfxLabels.push(`[y${e.n}]`);
  });
}
f.push(`${sfxLabels.join("")}amix=inputs=${sfxLabels.length}:normalize=0:duration=longest,aresample=48000,aformat=channel_layouts=stereo[sfx]`);
if (hasAudio) {
  f.push(`[${iSrc}:a]asetpts=PTS-STARTPTS,aresample=48000:async=1:first_pts=0,aformat=channel_layouts=stereo[voice]`);
  f.push(`[voice][sfx]amix=inputs=2:normalize=0:duration=first,apad=whole_dur=${DT.toFixed(3)}${OUTRO_D ? `,afade=t=out:st=${(DT - 0.7).toFixed(3)}:d=0.7` : ""},alimiter=limit=0.96[aout]`);
} else {
  f.push(`[sfx]apad,alimiter=limit=0.96[aout]`);
}

const scriptPath = `${CONTENT_DIR}/filter.txt`;
writeFileSync(scriptPath, f.join(";\n"));
const out = `${OUTPUT_DIR}/final.mp4`;
const args = [
  "-y", "-hide_banner", "-loglevel", "error", "-nostats",
  ...inputs,
  "-filter_complex_script", scriptPath,
  "-map", "[vout]", "-map", "[aout]",
  "-c:v", "libx264", "-preset", process.env.X264_PRESET || "veryfast", "-crf", "19", "-pix_fmt", "yuv420p",
  "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
  "-t", DT.toFixed(3), out,
];
function outDur(file) {
  const j = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,duration", "-of", "json", file]).toString());
  const get = (t) => Number(j.streams.find((x) => x.codec_type === t)?.duration) || 0;
  return { v: get("video"), a: get("audio") };
}
function runFfmpeg(srcFile) {
  const a = [...args];
  a[a.indexOf(videoPath)] = srcFile;
  execFileSync("ffmpeg", a, { stdio: "inherit" });
}
console.log("Rendu ffmpeg en cours...");
runFfmpeg(videoPath);
let od = outDur(out);
console.log(`Vérification : vidéo ${od.v.toFixed(1)} s / audio ${od.a.toFixed(1)} s (attendu ${DT.toFixed(1)} s${OUTRO_D ? `, dont ${OUTRO_D} s d'écran de fin` : ""})`);
if (od.v < DT - 1.0) {
  // le rendu est trop court : on normalise la source (image à cadence constante, timestamps réparés) et on recommence
  console.log("⚠ Vidéo trop courte : nouvelle tentative sur une copie normalisée de la source...");
  const norm = `${CONTENT_DIR}/source-cfr.mp4`;
  execFileSync("ffmpeg", ["-y", "-v", "error", "-err_detect", "ignore_err", "-i", videoPath, "-vf", `fps=${FPS},format=yuv420p`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-af", "aresample=async=1:first_pts=0", "-c:a", "aac", "-b:a", "192k", norm], { stdio: "inherit" });
  runFfmpeg(norm);
  od = outDur(out);
  console.log(`Vérification (2e essai) : vidéo ${od.v.toFixed(1)} s / audio ${od.a.toFixed(1)} s`);
  if (od.v < DT - 1.0) throw new Error(`Vidéo finale trop courte (${od.v.toFixed(1)} s au lieu de ${DT.toFixed(1)} s). Voir les durées affichées plus haut.`);
}
console.log(`✔ ${out}`);
