// scripts/shorts/cut.mjs — découpe chaque passage choisi en un mini-projet prêt à monter :
//   shorts/clip-NN/video.mp4        (passage ré-encodé, recadré en vertical si la source est horizontale)
//   shorts/clip-NN/transcript.json  (mots du passage, horaires recalés à 0)
//   shorts/clip-NN/meta.json        (titre, hook, description, hashtags, horaires dans la source, thème attribué)
// Écrit aussi shorts/matrix.json (liste des NN) pour le rendu en parallèle.
//
// Recadrage (SHORTS_CROP) : auto (défaut : source horizontale → 4:5), none, 4:5, 1:1, 9:16.
// Position du cadre (SHORTS_CROP_POS) : center (défaut), left, right.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { execFileSync } from "child_process";
import { findVideo, probeVideo } from "../lib/util.mjs";
import { channelOf } from "../lib/styles.mjs";
import { SHORT_STYLES, pickShortStyles } from "../lib/short-styles.mjs";

// ---------- garde « à l'oreille » : une coupe ne mange jamais le début (ni la fin) d'un mot ----------
// La transcription place souvent le début d'un mot sur sa voyelle : un « s », « ch », « f » qui le précède (faible en
// volume mais aigu) serait coupé. On mesure le son toutes les 10 ms (volume global + aigus) et chaque morceau gardé
// démarre avant le premier son réel (≤ 0,5 s plus tôt) et va jusqu'au bout du dernier (≤ 0,4 s plus tard).
function soundActivity(src, start, dur) {
  try {
    const buf = execFileSync("ffmpeg", ["-v", "error", "-ss", start.toFixed(3), "-t", dur.toFixed(3), "-i", src, "-vn", "-ac", "1",
      "-ar", "16000", "-f", "s16le", "-"], { maxBuffer: 1 << 28 });
    const x = new Int16Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 2));
    const H = 160, n = Math.floor(x.length / H);
    if (n < 50) return null;
    const bb = new Float64Array(n), hf = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let s1 = 0, s2 = 0;
      for (let k = i * H; k < (i + 1) * H; k++) {
        const v = x[k] / 32768, d2 = k >= 2 ? (x[k] - 2 * x[k - 1] + x[k - 2]) / 32768 : 0;
        s1 += v * v; s2 += d2 * d2;
      }
      bb[i] = 10 * Math.log10(s1 / H + 1e-18); hf[i] = 10 * Math.log10(s2 / H + 1e-18);
    }
    const pct = (a, p) => { const s = Array.from(a).sort((u, v) => u - v); return s[Math.floor(p * (s.length - 1))]; };
    const thr = (a, m) => { const lo = pct(a, 0.1), hi = pct(a, 0.9); return lo + Math.max(m, 0.22 * (hi - lo)); };
    const tb = thr(bb, 6), th = thr(hf, 8);
    const act = Array.from(bb, (v, i) => v > tb || hf[i] > th);
    // pour la chasse aux pauses : un souffle 30 dB sous la voix ne s'entend pas, ce n'est pas une parole
    const bas = pct(bb, 0.9) - 30;
    act.entendu = act.map((x, i) => x && bb[i] > bas);
    return act;
  } catch { return null; }
}
function guardKeep(keep, act, dur) {
  if (!act) return { keep, moved: 0 };
  const fps = 100, n = act.length, fr = (t) => Math.max(0, Math.min(n - 1, Math.floor(t * fps)));
  const out = keep.map((x) => ({ ...x }));
  let moved = 0;
  out.forEach((r, i) => {
    const prevB = i > 0 ? out[i - 1].b : 0;
    let j = fr(r.a) - 1; const lo = fr(Math.max(prevB, r.a - 0.5));
    if (i > 0 && j >= lo && act[j]) {
      while (j >= lo && act[j]) j--;
      const na = Math.max(prevB, j >= lo ? (j + 1) / fps - 0.05 : r.a - 0.12);
      if (na < r.a - 1e-3) { r.a = na; moved++; }
    }
    const nxtA = i + 1 < keep.length ? keep[i + 1].a : dur;
    j = fr(r.b); const hi = fr(Math.min(nxtA, r.b + 0.4));
    if (i + 1 < keep.length && j < hi && act[j]) {
      while (j < hi && act[j]) j++;
      const nb = Math.min(nxtA, j < hi ? j / fps + 0.05 : r.b + 0.12);
      if (nb > r.b + 1e-3) { r.b = nb; moved++; }
    }
  });
  for (let i = 1; i < out.length; i++) if (out[i].a < out[i - 1].b) out[i].a = out[i - 1].b;
  return { keep: out.filter((r) => r.b - r.a > 0.04), moved };
}

const sel = JSON.parse(readFileSync("shorts/selection.json", "utf8"));
const tr = JSON.parse(readFileSync("content/transcript.json", "utf8"));
const src = findVideo();
if (!src) throw new Error("Aucune vidéo source dans input/.");
const info = probeVideo(src);
const mode = String(process.env.SHORTS_CROP || "auto").toLowerCase();
const pos = String(process.env.SHORTS_CROP_POS || "center").toLowerCase();
// auto : une vidéo horizontale est recadrée en 9:16 (la vidéo remplit alors ≈ 90 % de l'écran du short),
// centrée sur le visage du locuteur s'il a été détecté (shorts/source-face.json), sinon au centre.
const ratio = { "4:5": [4, 5], "1:1": [1, 1], "9:16": [9, 16] }[mode] || (mode === "auto" && info.width > info.height * 1.05 ? [9, 16] : null);
let faceCx = null;
try { const f = JSON.parse(readFileSync("shorts/source-face.json", "utf8")); if (f.found && f.cx > 0 && f.cx < 1) faceCx = f.cx; } catch {}
let vf = "";
if (ratio && mode !== "none") {
  const [rw, rh] = ratio;
  const cw = `trunc(min(iw\\,ih*${rw}/${rh})/2)*2`, ch = `trunc(min(ih\\,iw*${rh}/${rw})/2)*2`;
  const x = pos === "left" ? "0" : pos === "right" ? "iw-ow"
    : faceCx !== null ? `max(0\\,min(iw-ow\\,iw*${faceCx.toFixed(3)}-ow/2))` : "(iw-ow)/2";
  if (pos === "center" && faceCx !== null) console.log(`Recadrage centré sur le visage (x = ${Math.round(faceCx * 100)} % de la largeur)`);
  vf = `crop=${cw}:${ch}:${x}:(ih-oh)/2`;
}
console.log(`Source ${info.width}x${info.height}, ${info.duration.toFixed(0)} s — recadrage : ${vf ? `${ratio.join(":")} (${pos})` : "aucun"}`);
// BANDE TITRE du live (PNG en haut de l'écran, affichée tout le live) : jamais dans un Short, qui a son propre titre.
// Retirée en recadrant légèrement (même format, ~11 % de zoom ; la tête est toujours sous la bande).
if (!vf && process.env.SHORTS_GARDER_BANDE_TITRE !== "1") {
  let T = 0;
  try { T = Number(execFileSync("python3", ["scripts/shorts/ecran_incruste.py", "--titre", src]).toString().trim()) || 0; } catch {}
  if (T < 0) console.log("::warning::Bande titre du live posée trop bas (sous 20 % de la hauteur) : la retirer couperait ta tête → gardée dans les Shorts. Remonte-la dans OBS pour les prochains lives.");
  if (T > 0) {
    vf = `crop=trunc(iw*${(1 - T).toFixed(3)}/2)*2:trunc(ih*${(1 - T).toFixed(3)}/2)*2:(iw-ow)/2:trunc(ih*${T.toFixed(3)}),scale=${info.width}:${info.height}:flags=lanczos`;
    console.log(`Bande titre du live détectée en haut (${Math.round(T * 100)} % de la hauteur) : retirée des Shorts.`);
  }
}

// styles SHORTS (lib/short-styles.mjs, distincts de Build Video) : un style différent par short, en évitant les
// derniers utilisés (historique "<chaîne>-shorts" dans state/style-history.json)
const channel = channelOf(sel.lang);
let history = {};
try { history = existsSync("state/style-history.json") ? JSON.parse(readFileSync("state/style-history.json", "utf8")) : {}; } catch {}
const forced = process.env.SHORT_STYLE && SHORT_STYLES.some((p) => p.id === process.env.SHORT_STYLE) ? process.env.SHORT_STYLE : null;
const styles = pickShortStyles(sel.clips.length, history[`${channel}-shorts`] || []);

const ids = [];
const HESITATION = /^(e+u+h+|h+e+u+|h+u+m+|u+m+|b+e+u+h+)[.,…!?]*$/i;
const TIGHT = Number(process.env.SHORTS_TIGHTEN ?? 0.45);
function sansParole(file, start, dur) {
  try {
    return JSON.parse(execFileSync("python3", ["scripts/lib/parole.py", file, start.toFixed(3), dur.toFixed(3)],
      { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], timeout: 900000 }).trim().split("\n").pop());
  } catch { return []; }
}
// PAUSES ≤ 0,2 s (cahier des charges Short) : mesurées sur le SON, pas sur les horaires des mots (la transcription étire les mots
// par-dessus les pauses). Chaque pause réelle est ramenée à 0,14 s ; « euh » isolé retiré. Jamais un son de parole coupé.
const PAUSE_MAX = Number(process.env.SHORTS_PAUSE_MAX ?? 0.2);
function sansPauses(keep, act, rel) {
  if (!act || !(PAUSE_MAX > 0)) return keep;
  // déclic isolé (≤ 30 ms) au milieu d'un silence : pas une parole
  act = [...act];
  for (let i = 0; i < act.length;) {
    if (!act[i]) { i++; continue; }
    let j = i; while (j < act.length && act[j]) j++;
    if (j - i <= 3 && i >= 8 && j + 8 <= act.length && !act.slice(i - 8, i).some(Boolean) && !act.slice(j, j + 8).some(Boolean)) for (let k = i; k < j; k++) act[k] = false;
    i = j;
  }
  const trous = [];
  for (let i = 0; i < act.length;) {
    if (act[i]) { i++; continue; }
    let j = i; while (j < act.length && !act[j]) j++;
    const a = i / 100, b = j / 100;
    // tout début et toute fin du passage : on démarre et on finit sur la voix
    if (b - a > PAUSE_MAX) trous.push([i === 0 ? 0 : a + 0.07, j === act.length ? b + 1 : b - 0.07]);
    i = j;
  }
  for (const w of rel) if (HESITATION.test(String(w.w).trim()) && w.t1 - w.t0 >= 0.12 && w.t1 - w.t0 < 1.2) trous.push([w.t0, w.t1]);
  let out = keep;
  for (const [x, y] of trous) out = out.flatMap((k) => (y <= k.a || x >= k.b ? [k] : [{ a: k.a, b: Math.min(k.b, x) }, { a: Math.max(k.a, y), b: k.b }].filter((p) => p.b - p.a >= 0.06)));
  const reste = out.reduce((n, k) => n + k.b - k.a, 0), avant = keep.reduce((n, k) => n + k.b - k.a, 0);
  return out.length && out.length <= 160 && reste >= avant * 0.55 ? out : keep;      // résultat douteux (son atypique) : coupes d'avant
}
// un morceau de la source (un passage, ou un moment d'un best-of) → mots relatifs + morceaux gardés (silences retirés)
function pieceOf(start, end, tight) {
  const dur = end - start;
  const rel = tr.words.filter((w) => w.t0 >= start - 0.05 && w.t1 <= end + 0.12)
    .map((w) => ({ t0: Math.max(0, w.t0 - start), t1: Math.min(dur, Math.max(w.t0 - start + 0.05, w.t1 - start)), w: w.w }));
  let keep = [{ a: 0, b: dur }];
  // bruits sans parole (chaise, souris, porte, moto…) : les mots étirés par-dessus sont recalés, le bruit saute
  const vides = tight > 0 && rel.length
    ? sansParole(src, start, dur).filter(([a, b]) => rel.filter((w) => w.t0 >= a && w.t1 <= b).length < 3) : [];
  for (const [a, b] of vides) for (const w of rel) {
    if (w.t1 <= a || w.t0 >= b) continue;
    if (w.t0 >= a && w.t1 <= b) w.t0 = w.t1 = a;
    else if (w.t0 < a) w.t1 = a;
    else w.t0 = b;
  }
  if (tight > 0 && rel.length) {
    const iv = [];
    for (const w of rel) {
      const a = Math.max(0, w.t0 - 0.12), b = Math.min(dur, w.t1 + 0.14);
      const last = iv[iv.length - 1];
      if (last && a - last.b <= tight) last.b = Math.max(last.b, b); else iv.push({ a, b });
    }
    iv[0].a = 0; iv[iv.length - 1].b = dur;
    const removed = dur - iv.reduce((n, x) => n + (x.b - x.a), 0);
    if (removed >= 0.4 && iv.length <= 60) keep = iv;
  }
  let moved = 0;
  const act = tight > 0 && rel.length ? soundActivity(src, start, dur) : null;
  if (keep.length > 1) { const g = guardKeep(keep, act, dur); keep = g.keep; moved = g.moved; }
  for (const [a, b] of vides) {          // après la protection des mots : elle ne doit pas rallonger sur un bruit
    const x = a + 0.15, y = b - 0.2;
    if (y - x < 0.25) continue;
    keep = keep.flatMap((k) => (y <= k.a || x >= k.b ? [k]
      : [{ a: k.a, b: x }, { a: y, b: k.b }].filter((p) => p.b - p.a >= 0.1)));
  }
  keep = sansPauses(keep, act?.entendu, rel);
  return { start, end, dur, rel, keep, moved };
}
// Recale un passage sur des PHRASES ENTIÈRES grâce aux mots horodatés : la transcription range souvent le dernier mot de la
// phrase précédente (« …votre cerveau ? ») au début d'un passage, ou les premiers mots de la suivante à la fin.
//  • début : 1 à 3 mots qui finissent une phrase (. ? ! …) avant la vraie phrase → on démarre au mot suivant
//  • fin   : 1 à 3 mots d'une phrase qui commence sans finir → on s'arrête après la dernière phrase complète
// Jamais plus de 3 mots retirés de chaque côté, jamais un passage raccourci de plus d'un quart ; écran de fin intact.
const FIN = /[.?!…]["»”')\]]*$/;
export function phraseEntiere(g, words = tr.words) {
  const ws = (words || []).filter((w) => w.t0 >= g.start - 0.05 && w.t1 <= g.end + 0.12);
  let { start, end } = g;
  if (ws.length >= 6) {
    const i = ws.slice(0, 3).findIndex((w) => FIN.test((w.w || "").trim()));
    // bout de phrase = commence en minuscule ou par un guillemet/parenthèse fermant (« Non. » en majuscule reste : accroche)
    const suite = /^[a-zà-ÿ»”)\]]/.test((ws[0].w || "").trim());
    if (i >= 0 && suite && ws[i + 1]) start = Math.max(g.start, ws[i + 1].t0 - 0.08);
    if (!g.outro && !FIN.test((ws.at(-1).w || "").trim())) {
      let j = -1;
      for (let k = ws.length - 2; k >= ws.length - 4 && k >= 0; k--) if (FIN.test((ws[k].w || "").trim())) { j = k; break; }
      if (j >= 0) end = Math.min(g.end, ws[j].t1 + 0.15);
    }
  }
  if (end - start < (g.end - g.start) * 0.75) return { start: g.start, end: g.end };
  if (start !== g.start || end !== g.end) console.log(`    phrase entière : ${g.start.toFixed(2)}–${g.end.toFixed(2)} → ${start.toFixed(2)}–${end.toFixed(2)}`);
  return { start, end };
}

const enc = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart"];
for (const c of sel.clips) {
  const dir = `shorts/clip-${c.id}`;
  mkdirSync(dir, { recursive: true });
  const best = Array.isArray(c.segments) && c.segments.length > 0;
  // BEST-OF : plusieurs moments de la vidéo ; silences resserrés plus fort (0,3 s) : rythme maximal
  // jamais un bout de la phrase d'avant au début (« cerveau ? 1947, Washington… ») ni le début de la suivante à la fin
  const segs = (best ? c.segments : [{ start: c.start, end: c.end }]).map((g) => (g.entier ? g : { ...g, ...phraseEntiere(g) }));   // vidéo déjà montée : jamais raccourcie
  if (!best) { c.start = segs[0].start; c.end = segs[0].end; }
  // (la suite réelle qui passe sous l'écran de fin n'est pas resserrée : rien à couper sous une carte)
  const pieces = segs.map((g) => pieceOf(g.start, g.end, best ? (g.outro ? 0 : Math.min(TIGHT, 0.3)) : TIGHT));
  const moved = pieces.reduce((n, p) => n + p.moved, 0);
  if (moved) console.log(`  #${c.id} : ${moved} coupe(s) décalée(s) pour ne manger aucun début ni fin de mot`);
  const dur = pieces.reduce((n, p) => n + p.dur, 0);
  const newDur = pieces.reduce((n, p) => n + p.keep.reduce((m, x) => m + (x.b - x.a), 0), 0);
  const fadeOut = `afade=t=out:st=${Math.max(0, newDur - 0.22).toFixed(3)}:d=0.22`;
  const nParts = pieces.reduce((n, p) => n + p.keep.length, 0);
  if (!best && nParts === 1) {
    // -ss avant -i + ré-encodage = coupe précise et rapide même sur une vidéo de plusieurs heures
    execFileSync("ffmpeg", ["-y", "-v", "error", "-ss", c.start.toFixed(3), "-i", src, "-t", dur.toFixed(3),
      ...(vf ? ["-vf", vf] : []), "-map", "0:v:0", "-map", "0:a:0?", "-af", `afade=t=in:d=0.08,${fadeOut}`, ...enc, `${dir}/video.mp4`], { stdio: "inherit" });
  } else {
    // coupes exactes image et son (trim/atrim + concat), micro-fondus de 12 ms pour éviter les « clics » ;
    // une entrée par morceau de la source (les moments d'un best-of peuvent être très éloignés dans la vidéo)
    const ins = [], g = [], lab = [];
    pieces.forEach((p, k) => {
      ins.push("-ss", p.start.toFixed(3), "-t", p.dur.toFixed(3), "-i", src);
      p.keep.forEach((x, j) => {
        const n = `${k}_${j}`;
        g.push(`[${k}:v]trim=start=${x.a.toFixed(3)}:end=${x.b.toFixed(3)},setpts=PTS-STARTPTS${vf ? "," + vf : ""},fps=${info.fps},setsar=1[v${n}]`);
        g.push(`[${k}:a]atrim=start=${x.a.toFixed(3)}:end=${x.b.toFixed(3)},asetpts=PTS-STARTPTS,aresample=48000,afade=t=in:d=0.012,afade=t=out:st=${Math.max(0, x.b - x.a - 0.012).toFixed(3)}:d=0.012[a${n}]`);
        lab.push(`[v${n}][a${n}]`);
      });
    });
    let fc = `${g.join(";")};${lab.join("")}concat=n=${lab.length}:v=1:a=1[cv0][ca0];[ca0]afade=t=in:d=0.06,${fadeOut}[ca]`;
    if (c.loop && newDur > 6) {
      // BOUCLE : les 0,35 dernières secondes se fondent dans la toute 1re image → au replay, aucune coupure visible
      const X = 0.35;
      fc += `;[cv0]split[cm][cf];[cf]trim=end_frame=1,loop=loop=-1:size=1,trim=duration=${(X + 0.05).toFixed(3)},setpts=PTS-STARTPTS[first];` +
        `[cm][first]xfade=transition=fade:duration=${X}:offset=${(newDur - X).toFixed(3)},trim=duration=${newDur.toFixed(3)}[cv]`;
    } else fc += ";[cv0]null[cv]";
    execFileSync("ffmpeg", ["-y", "-v", "error", ...ins, "-filter_complex", fc, "-map", "[cv]", "-map", "[ca]", ...enc, `${dir}/video.mp4`], { stdio: "inherit" });
  }
  // horaires des mots recalés sur la vidéo resserrée (morceau après morceau)
  const words = [], cutsAt = [], moments = [];
  let base = 0;
  pieces.forEach((p, k) => {
    const offs = []; { let o = 0; for (const x of p.keep) { offs.push(o); o += x.b - x.a; } }
    const len = p.keep.reduce((m, x) => m + (x.b - x.a), 0);
    const remap = (t) => { for (let j = p.keep.length - 1; j >= 0; j--) if (t >= p.keep[j].a - 1e-6) return offs[j] + Math.min(t, p.keep[j].b) - p.keep[j].a; return 0; };
    p.rel.forEach((w) => words.push({ t0: +(base + remap(w.t0)).toFixed(3), t1: +(base + Math.max(remap(w.t0) + 0.05, remap(w.t1))).toFixed(3), w: w.w }));
    if (k > 0) cutsAt.push(+base.toFixed(3));
    offs.slice(1).forEach((o) => cutsAt.push(+(base + o).toFixed(3)));
    moments.push({ t0: +base.toFixed(3), t1: +(base + len).toFixed(3), type: segs[k].type || "", resume: segs[k].resume || "" });
    base += len;
  });
  if (nParts > 1) console.log(`  #${c.id} : ${(dur - newDur).toFixed(1)} s de silences retirés${best ? `, ${pieces.length} moments enchaînés` : ""} (${nParts - 1} coupes)`);
  if (!words.length) { console.log(`  #${c.id} : aucun mot dans le passage, ignoré.`); continue; }
  // écran de fin : au plus 6,5 s (si la phrase qui suit est longue, son début passe normalement, l'écran arrive ensuite)
  const outroTail = best && c.outro_tail ? +Math.min(c.outro_tail, pieces.at(-1).dur * 0.6, 6.5).toFixed(2) : 0;
  writeFileSync(`${dir}/transcript.json`, JSON.stringify({ lang: tr.lang, duration: +newDur.toFixed(3), words, cuts: cutsAt, ...(best ? { moments } : {}), ...(outroTail ? { outro_tail: outroTail } : {}) }, null, 1));
  const theme = forced || styles[sel.clips.indexOf(c)];
  // CONTRÔLE : écran du live encore incrusté au début du Short ? (live sur fond vert : bande du haut non verte)
  // jamais coupé ici (ce serait couper tes premiers mots) : signalé dans le résumé du run pour que tu le voies
  let ecranIncruste = 0;
  try {
    const o = execFileSync("python3", ["scripts/shorts/ecran_incruste.py", `${dir}/video.mp4`, "0", String(newDur), "30"]).toString().trim();
    ecranIncruste = /^[\d.]+$/.test(o) ? Number(o) : 0;
    if (ecranIncruste >= 1) {
      const msg = `Short ${c.id} « ${(c.title || c.titre || "").slice(0, 60)} » : l'écran du live est encore incrusté pendant ${ecranIncruste.toFixed(0)} s au début`;
      console.log(`::warning::${msg}`);
      if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, `- ⚠️ ${msg} (à vérifier avant sa sortie)\n`, { flag: "a" });
    }
  } catch { /* contrôle facultatif */ }
  writeFileSync(`${dir}/meta.json`, JSON.stringify({ ...c, final_duration: +newDur.toFixed(2), silences_removed: +(dur - newDur).toFixed(2), theme, channel, crop: vf ? (ratio ? ratio.join(":") : "bande-titre-retiree") : "none", ecran_incruste_s: ecranIncruste }, null, 2));
  console.log(`  #${c.id} : ${newDur.toFixed(1)} s (${best ? `${pieces.length} moments` : `passage ${dur.toFixed(1)} s`}), ${words.length} mots, thème ${theme}`);
  ids.push(c.id);
}
if (!ids.length) throw new Error("Aucun short n'a pu être découpé.");
writeFileSync("shorts/matrix.json", JSON.stringify(ids));
console.log(`${ids.length} passage(s) prêt(s) : ${ids.join(", ")}`);
