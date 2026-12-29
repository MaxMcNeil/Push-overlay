// scripts/shorts/render-ar.mjs — rendu des SHORTS de la chaîne ARABE, style « éditorial premium » (25/12/2026).
// Remplace, pour la langue arabe seulement, le rendu ffmpeg + sous-titres ASS (jugé « Atari ») par un rendu image par
// image dans Chrome (gabarit templates/short-ar/index.html, moteur de scripts/explainer/render.mjs).
//   • vidéo et voix d'origine INTACTES ; vidéo dans une carte cadrée sur fond flou (jamais 100 % de l'écran : protection
//     « contenu réutilisé »), badge « extrait », valeur ajoutée (titres des moments, chiffres, drapeau, contexte) ;
//   • caméra : zoom / dézoom / panoramique / montée / plan serré — un mouvement DIFFÉRENT à chaque idée ;
//   • transitions variées, jamais deux fois la même d'affilée : flash, balayage de lumière, projecteur (lampe torche sur le
//     visage), filé, coup de zoom, dézoom, secousse, reflet, voile de lumière aux couleurs du drapeau, fondu au noir ;
//   • drapeau du pays traité (grand voile pendant l'accroche, puis pastille animée sur la carte) ;
//   • sous-titres 1 à 3 mots, mot actif / mot-clé doré souligné ; cartes de chiffres en verre ; HUD fin ; grain pellicule ;
//   • sons secs et bas (souffle, impact grave, montée) calés sur les effets.
// Entrées : input/<vidéo>, content/plan.json, content/transcript.json, content/face.json (facultatif). Sortie : output/final.mp4
// En cas d'échec, le workflow reprend l'ancien rendu (render-short.mjs) : jamais de short manquant.
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, readdirSync } from "fs";
import { execFileSync, spawnSync } from "child_process";
import path from "path";
import { pathToFileURL } from "url";
import { findVideo, probeVideo } from "../lib/util.mjs";
import { detectTheme, countryChip, COUNTRIES } from "../lib/gulf-themes.mjs";

process.env.EXPLAINER_TEMPLATE = path.resolve("templates/short-ar/index.html");
process.env.EXPLAINER_PRESET ||= "veryfast";
const { render } = await import("../explainer/render.mjs");

const plan = JSON.parse(readFileSync("content/plan.json", "utf8"));
const tr = JSON.parse(readFileSync("content/transcript.json", "utf8"));
const video = findVideo();
if (!video) throw new Error("Aucune vidéo dans input/.");
const info = probeVideo(video);
const FPS = 30, W = 1080, H = 1920;
const D = Math.max(1, Math.min(info.duration || 1e9, (plan.duration || tr.duration || 1e9) + 0.5));
let face = null, caps = null;
try { const f = JSON.parse(readFileSync("content/face.json", "utf8")); if (f.found) face = f; caps = f.captions || null; } catch {}

// ---------- carte vidéo : vidéo entière (contain), ~85 % de la largeur ----------
const vw = info.width || 720, vh = info.height || 1280, vert = vh > vw;
let card;
if (vert) { const h = Math.min(1440, Math.round(900 * vh / vw)), w = Math.round(h * vw / vh); card = { x: Math.round((W - w) / 2), y: 385, w, h }; }
else { const w = 1000, h = Math.round(w * vh / vw); card = { x: 40, y: Math.max(385, Math.round(700 - h / 2)), w, h }; }
console.log(`Short arabe premium : ${D.toFixed(1)} s, source ${vw}x${vh} → carte ${card.w}x${card.h} (${Math.round(100 * card.w / W)} % de la largeur)`);

// ---------- zones protégées (visage, textes déjà incrustés) → place des textes ----------
// Rien sous ~1400 px (interface YouTube Shorts : nom de chaîne, titre, son) ; visage jusqu'au menton ; bandes de texte
// déjà incrustées (sous-titres sur boîte de couleur, bandeaux) repérées par scripts/shorts/zones-texte.py.
let bands = [];
try { bands = JSON.parse(execFileSync("python3", ["scripts/shorts/zones-texte.py", video], { encoding: "utf8", timeout: 300000 })).bands || []; } catch {}
if (caps) bands.push(caps);
const SAFE_BOT = Number(process.env.SHORT_SAFE_BOT || 1400);
const yOf = (r) => card.y + r * card.h;
const prot = [];
if (face) prot.push({ y0: yOf(Math.max(0, face.y0 - 0.02)), y1: yOf(Math.min(face.y1, (face.chin || face.y1) + 0.04)) });
for (const b of bands) if (b.y0 > 0.12) prot.push({ y0: yOf(b.y0), y1: yOf(b.y1) });    // (haut de l'image : souvent un motif, pas un texte)
// de vrais sous-titres incrustés : ni tout en bas (nappe, table, motif du décor : ils privaient le Short de ses sous-titres) ni sur le visage
const capsOn = !!caps || bands.some((b) => b.y0 > 0.3 && b.y0 < 0.82 && !(face && b.y0 < (face.chin || face.y1)));
const lo = vert ? Math.max(card.y + 14, 290) : card.y + card.h + 20, hi = vert ? Math.min(card.y + card.h - 14, SAFE_BOT) : SAFE_BOT;
let gaps = [{ y0: lo, y1: hi }];
if (vert && card.y + card.h + 150 < SAFE_BOT) gaps.push({ y0: card.y + card.h + 24, y1: SAFE_BOT });   // carte courte : place sous la carte
for (const p of prot) gaps = gaps.flatMap((g) => [{ y0: g.y0, y1: Math.min(g.y1, p.y0 - 10) }, { y0: Math.max(g.y0, p.y1 + 10), y1: g.y1 }]).filter((g) => g.y1 - g.y0 > 40);
const take = (h, prefLow = true, used = []) => {
  let g2 = gaps.map((g) => ({ ...g }));
  for (const u of used) g2 = g2.flatMap((g) => [{ y0: g.y0, y1: Math.min(g.y1, u.y0 - 12) }, { y0: Math.max(g.y0, u.y1 + 12), y1: g.y1 }]).filter((g) => g.y1 - g.y0 >= 40);
  const ok = g2.filter((g) => g.y1 - g.y0 >= h);
  if (!ok.length) return null;
  const g = prefLow ? ok[ok.length - 1] : ok[0];
  const y = prefLow ? g.y1 - h : g.y0;
  return { y0: y, y1: y + h };
};
// sous-titres : inutiles (et illisibles) si la vidéo a déjà ses sous-titres incrustés
const subSlot = !capsOn ? take(140, true) : null;
const callSlot = take(190, true, subSlot ? [subSlot] : []) || take(150, false, subSlot ? [subSlot] : []);
const hookSlot = take(290, true) || take(230, true) || take(180, false);
const hookBox = !hookSlot;                                           // pas de place : l'accroche se pose sur un panneau de verre
const chipSlot = take(80, false, [subSlot, callSlot].filter(Boolean)) || take(80, true);
const subY = subSlot ? subSlot.y0 : -999;
const hookY = hookSlot ? hookSlot.y0 : Math.max(lo, (prot.find((p) => p.y0 > card.y + card.h * 0.3)?.y0 ?? card.y + card.h * 0.6) - 20);
const callY = callSlot ? callSlot.y0 : -999, callSmall = callSlot && callSlot.y1 - callSlot.y0 < 190;
const chipY = chipSlot ? chipSlot.y0 : -999;
console.log(`  zones : visage ${face ? "oui" : "non"}, textes incrustés ${bands.length ? bands.map((b) => `${Math.round(b.y0 * 100)}–${Math.round(b.y1 * 100)} %`).join(", ") : "aucun"} → sous-titres ${subSlot ? "oui" : capsOn ? "non (déjà incrustés)" : "non (pas de place)"}, chiffres ${callSlot ? "oui" : "non"}, accroche ${hookBox ? "sur panneau" : "libre"}`);

// ---------- mots ----------
const words = (tr.words || []).filter((w) => w.t0 < D - 0.05).map((w) => ({ w: String(w.w).trim(), t0: +w.t0, t1: +w.t1 })).filter((w) => w.w);
const norm = (s) => String(s).replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/[.,!?؟،:;«»"']/g, "");
const kws = new Set((plan.keywords || []).flatMap((k) => String(k).split(/\s+/)).map(norm).filter((k) => k.length >= 3));
const isKw = (w) => kws.has(norm(w)) || [...kws].some((k) => k.length >= 4 && norm(w).includes(k));

// accroche : 3 à 9 mots, mot fort doré
const hookTxt = String(plan.hook || "").replace(/[!！]+$/, "").trim();
const hookWords = hookTxt ? hookTxt.split(/\s+/).slice(0, 9) : [];
let gi = hookWords.findIndex((w) => isKw(w)); if (gi < 0) gi = Math.min(hookWords.length - 1, 1);
const hook = hookWords.map((w, i) => ({ w, g: i === gi }));
const hookEnd = hook.length ? Math.min(3.0, Math.max(2.2, 0.5 + hook.length * 0.3)) : 0;

// sous-titres : groupes de 1 à 3 mots (coupés aux pauses et à la ponctuation)
const subs = []; let cur = [];
const flush = () => { if (cur.length) { subs.push({ i: subs.length, t0: cur[0].t0, t1: cur[cur.length - 1].t1 + 0.12, w: cur.map((w) => ({ ...w, k: isKw(w.w) })) }); cur = []; } };
words.forEach((w, i) => {
  if (w.t0 < hookEnd) return;
  const prev = words[i - 1];
  if (cur.length && (cur.length >= 3 || (prev && w.t0 - prev.t1 > 0.3) || /[.!?؟،,]$/.test(prev?.w || ""))) flush();
  cur.push(w); if (cur.map((x) => x.w).join(" ").length > 16) flush();
});
flush();
for (let i = 0; i < subs.length - 1; i++) subs[i].t1 = Math.min(subs[i].t1, subs[i + 1].t0);

// chiffres (chiffres arabes ou occidentaux, %) → carte en verre (au plus une toutes les 4 s)
const AR = "٠١٢٣٤٥٦٧٨٩";
const toNum = (s) => Number(String(s).replace(/[٠-٩]/g, (d) => AR.indexOf(d)).replace(/[٬,]/g, "").replace(/٫/g, "."));
const nums = []; let lastN = -9;
words.forEach((w, i) => {
  const m = w.w.match(/^([+\-]?)([0-9٠-٩][0-9٠-٩٬,.٫]*)(%|٪)?/);
  if (!m || w.t0 < hookEnd || w.t0 - lastN < 4 || w.t0 > D - 3) return;
  const v = toNum(m[2]); if (!isFinite(v) || v === 0) return;
  const label = words.slice(i + 1, i + 4).map((x) => x.w).join(" ").replace(/[.,!?؟،]$/, "");
  nums.push({ t: w.t0, value: v, pre: m[1] === "+" ? "+" : "", suf: m[3] ? "%" : "", label }); lastN = w.t0;
});

// titres des moments (chapitres) — après l'accroche, pas plus d'un toutes les 6 s
const chips = []; let lastC = -9;
for (const b of plan.beats || []) { const t = Math.max(+b.t0 || 0, hookEnd + 0.4); if (b.headline && t - lastC >= 6 && t < D - 3) { chips.push({ t, text: String(b.headline).slice(0, 60) }); lastC = t; } }

// ---------- effets : un point toutes les 3 à 5 s (pauses, débuts de moments), jamais deux fois le même d'affilée ----------
let seed = [...(hookTxt + D)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) || 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const cands = [...words.filter((w, i) => i > 0 && (w.t0 - words[i - 1].t1 > 0.28 || /[.!?؟،]$/.test(words[i - 1].w))).map((w) => w.t0), ...(plan.beats || []).map((b) => +b.t0)]
  .filter((t) => t > hookEnd - 0.05 && t < D - 1.2).sort((a, b) => a - b);
const pts = [hookEnd || 0.6]; for (const t of cands) if (t - pts[pts.length - 1] >= 2.6) pts.push(t);
{ const add = []; for (let i = 0; i < pts.length; i++) { const nx = pts[i + 1] ?? D - 1.2; for (let t = pts[i] + 3.6; t < nx - 1.4; t += 3.4) add.push(t); } pts.push(...add); }   // un effet toutes les ~3 s, jamais de trou
pts.sort((a, b) => a - b);
const FX = ["punch", "sweep", "spot", "whip", "flash", "leak", "dezoom", "flare", "shake", "iris"];
const fx = []; let lastFx = []; const used = {};
for (const t of pts) {
  let pool = FX.filter((f) => !lastFx.includes(f)); if (face == null) pool = pool.filter((f) => f !== "spot" || rnd() < 0.3);
  pool.sort((a, b) => (used[a] || 0) - (used[b] || 0) || rnd() - 0.5);
  const type = pool[0]; used[type] = (used[type] || 0) + 1; lastFx = [...lastFx, type].slice(-4);
  fx.push({ t: +t.toFixed(3), type });
}
const CAMS = ["push", "panL", "pull", "rise", "tight", "panR"];
const cam = []; { const edges = [0, ...pts, D]; let k = Math.floor(rnd() * CAMS.length);
  for (let i = 0; i < edges.length - 1; i++) { if (edges[i + 1] - edges[i] < 0.05) continue; cam.push({ t0: edges[i], t1: edges[i + 1], type: CAMS[k++ % CAMS.length] }); } }
const endT0 = 0;   // 29/12 : pas de carte de fin : coupe nette

// ---------- pays : drapeau ----------
const allText = [plan.hook, ...(plan.beats || []).map((b) => b.headline), words.map((w) => w.w).join(" ")].join(" ");
const th = detectTheme(allText);
const code = th.code !== "gcc" ? th.code : (th.countries || [])[0];
let flag = null;
if (code && COUNTRIES[code] && existsSync(`assets/drapeaux/${code}.svg`)) {
  const c = countryChip(code, "ar"); flag = { src: pathToFileURL(path.resolve(`assets/drapeaux/${code}.svg`)).href, name: c.name, colors: c.colors };
}
console.log(`  pays : ${flag ? code : "aucun reconnu"} · ${subs.length} sous-titres · ${nums.length} chiffre(s) · ${chips.length} titre(s) · effets : ${fx.map((f) => f.type).join(", ")}`);

// ---------- images de la vidéo (30 i/s) ----------
const dir = path.resolve("content/ar-frames");
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const side = vert ? `scale=-2:${Math.min(1600, Math.max(card.h, 960))}` : `scale=${Math.min(1280, Math.max(card.w, 960))}:-2`;
execFileSync("ffmpeg", ["-y", "-v", "error", "-i", video, "-t", String(D), "-an", "-vf", `fps=${FPS},${side}`, "-q:v", "3", path.join(dir, "%05d.jpg")], { stdio: ["ignore", "ignore", "inherit"] });
const n = readdirSync(dir).filter((f) => f.endsWith(".jpg")).length;
if (!n) throw new Error("aucune image extraite de la vidéo");

const font = ["fonts/Tajawal-ExtraBold.ttf", "fonts/Lalezar-Regular.ttf"].find((f) => existsSync(f));
const spec = {
  w: W, h: H, fps: FPS, duration: D, crf: 19, scenes: [],
  frames: { dir: pathToFileURL(dir).href, n, fps: FPS }, card, face: face ? { cx: face.cx, cy: face.cy } : null,
  font: font ? pathToFileURL(path.resolve(font)).href : null,
  channel: "GULF THINK-TANK · تحليل", badge: "",
  endText: "الفيديو الكامل <b>في الرابط</b> ↓", endY: Math.min(1520, card.y + card.h - 260), endT0,
  kwT: words.filter((w) => w.t0 > hookEnd && isKw(w.w)).map((w) => +w.t0.toFixed(3)),
  hook, hookEnd, hookY, hookBox, subY, chipY, callY, callSmall, subs: subSlot ? subs : [], nums: callSlot ? nums : [], chips: chipSlot ? chips : [], fx, cam, flag,
};
writeFileSync("content/short-ar.json", JSON.stringify(spec));
mkdirSync("output", { recursive: true });
const silent = "output/short-ar-video.mp4";
await render(spec, silent);

// ---------- son : voix d'origine intacte + effets sonores discrets ----------
mkdirSync("assets/sfx", { recursive: true });
const synth = (name, src) => { const f = `assets/sfx/ar-${name}.wav`; if (!existsSync(f)) execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", src, "-ac", "2", "-ar", "48000", f]); return f; };
const S = {
  whoosh: synth("whoosh", "anoisesrc=d=0.4:c=pink:r=48000:a=0.6,bandpass=f=900:width_type=h:w=1200,afade=t=in:d=0.18,afade=t=out:st=0.2:d=0.2"),
  hit: synth("hit", "sine=f=48:d=0.7:r=48000,afade=t=out:st=0.02:d=0.65,volume=2"),
  rise: synth("rise", "aevalsrc='0.3*sin(2*PI*(180+380*t)*t)':d=0.9:s=48000,afade=t=in:d=0.6,afade=t=out:st=0.75:d=0.15"),
  tick: synth("tick", "sine=f=1500:d=0.03:r=48000,afade=t=out:st=0.003:d=0.027,volume=0.6"),
};
const sfxOf = { punch: "hit", dezoom: "whoosh", whip: "whoosh", flash: "hit", sweep: "whoosh", spot: "rise", leak: "whoosh", flare: "whoosh", shake: "hit", iris: "whoosh" };
const ev = [{ f: S.hit, t: 0.05, v: 0.5 }, ...fx.map((e) => ({ f: S[sfxOf[e.type]], t: Math.max(0, e.t - (sfxOf[e.type] === "whoosh" ? 0.18 : 0.01)), v: 0.32 })),
  ...nums.map((x) => ({ f: S.tick, t: x.t, v: 0.35 }))].filter((e) => e.t < D - 0.2);
const ins = [], fl = [];
ev.forEach((e, i) => { ins.push("-i", e.f); fl.push(`[${i + 2}:a]adelay=${Math.round(e.t * 1000)}|${Math.round(e.t * 1000)},volume=${e.v}[s${i}]`); });
const hasA = info.hasAudio !== false && spawnSync("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", video]).stdout.toString().trim();
const voice = hasA ? "[1:a]aresample=48000,aformat=channel_layouts=stereo[v]" : `anullsrc=r=48000:cl=stereo,atrim=0:${D}[v]`;
const filt = [voice, ...fl, `[v]${ev.map((_, i) => `[s${i}]`).join("")}amix=inputs=${ev.length + 1}:normalize=0:duration=first,atrim=0:${D.toFixed(3)},alimiter=limit=0.95[a]`].join(";");
execFileSync("ffmpeg", ["-y", "-v", "error", "-i", silent, "-i", video, ...ins, "-filter_complex", filt, "-map", "0:v:0", "-map", "[a]",
  "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", "output/final.mp4"], { stdio: ["ignore", "ignore", "inherit"] });
spawnSync("python3", ["scripts/shorts/son_short.py", "output/final.mp4"], { stdio: "inherit" });   // voix entre -14 et -12 LUFS
rmSync(silent, { force: true }); rmSync(dir, { recursive: true, force: true });
console.log("✔ output/final.mp4 — short arabe premium");
