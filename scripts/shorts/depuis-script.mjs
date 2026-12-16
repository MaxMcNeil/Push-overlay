// scripts/shorts/depuis-script.mjs — formule « 📜 depuis le script » : le live a été ÉCRIT pour être recoupé.
//
// Entrées : content/transcript.json (l'enregistrement du live, transcrit) + shorts/decoupe-candidats/*.json (les decoupe.json
// des derniers scripts : War Room FR / Golfe, OSINT). AUCUNE règle de nom : le bon script est celui dont les passages
// 🎬 / 📼 se retrouvent le mieux dans ce que tu as dit (alignement mot à mot, tolérant aux erreurs de transcription et à tes
// ajouts). Aucun appel IA ici : titres, descriptions et hashtags ont été écrits avec le script.
//
// Sorties :
//   shorts/selection.json  — les Shorts (même format que best.mjs / select.mjs → cut.mjs et le rendu habituel)
//   shorts/reportages.json — les reportages (début → fin dans l'enregistrement), coupés par reportages.mjs
//   shorts/decoupe-rapport.md — ce qui a été retrouvé, avec un score de fidélité au script
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from "fs";

const tr = JSON.parse(readFileSync("content/transcript.json", "utf8"));
const W = tr.words || [];
const DUR = tr.duration || W.at(-1)?.t1 || 0;
const SEUIL = Number(process.env.DECOUPE_SEUIL || 0.4);        // part des mots du script retrouvés pour accepter un passage

// mêmes normalisations que l'appli Prompteur : accents / voyelles arabes retirés, ى→ي, ة→ه, chiffres gardés
export const norm = (s) => String(s).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/[أإآٱ]/g, "ا").replace(/ـ/g, "").replace(/[^\p{L}\p{N}]/gu, "");
const toks = (t) => String(t).split(/[\s'’\-–—]+/).map(norm).filter(Boolean);
const TT = W.map((w) => norm(w.w));
// index des bigrammes de la transcription
const IDX = new Map();
for (let i = 0; i + 1 < TT.length; i++) { const k = TT[i] + " " + TT[i + 1]; (IDX.get(k) || IDX.set(k, []).get(k)).push(i); }

/** Où le passage a-t-il été dit ? → { i0, i1 (indices de mots), score (0..1) } ou null. */
export function aligner(texte, apres = 0) {
  const P = toks(texte);
  if (P.length < 4 || !TT.length) return null;
  // 1) vote : chaque bigramme du passage retrouvé dans la transcription propose un point de départ
  const votes = new Map();
  for (let j = 0; j + 1 < P.length; j++) {
    for (const i of IDX.get(P[j] + " " + P[j + 1]) || []) {
      if (i < apres) continue;
      const d = Math.round((i - j) / 4);                       // tolérance : mots ajoutés / sautés
      votes.set(d, (votes.get(d) || 0) + 1);
    }
  }
  if (!votes.size) return null;
  const vote = (d) => (votes.get(d - 1) || 0) + (votes.get(d) || 0) * 2 + (votes.get(d + 1) || 0);
  let best = null, bv = 0;
  for (const d of votes.keys()) { const v = vote(d); if (v > bv) { bv = v; best = d; } }
  const s0 = Math.max(0, best * 4 - Math.round(P.length * 0.5) - 8), s1 = Math.min(TT.length, best * 4 + Math.round(P.length * 1.8) + 8);
  // 2) appariement dans l'ordre (plus longue sous-suite commune) sur cette fenêtre
  const T = TT.slice(s0, s1), n = P.length, m = T.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let a = n - 1; a >= 0; a--) for (let b = m - 1; b >= 0; b--)
    L[a][b] = P[a] === T[b] ? L[a + 1][b + 1] + 1 : Math.max(L[a + 1][b], L[a][b + 1]);
  const pris = [];
  for (let a = 0, b = 0; a < n && b < m; ) {
    if (P[a] === T[b]) { pris.push([a, b]); a++; b++; } else if (L[a + 1][b] >= L[a][b + 1]) a++; else b++;
  }
  if (pris.length < 3) return null;
  // on écarte les correspondances isolées aux extrémités (un « le » trouvé 20 mots trop tôt)
  const dense = (k, sens) => { const [, b] = pris[k], v = pris[k + sens]; return v && Math.abs(v[1] - b) <= 4; };
  let g = 0, h = pris.length - 1;
  while (g < h && !dense(g, 1)) g++;
  while (h > g && !dense(h, -1)) h--;
  const score = pris.length / n;
  // début / fin du passage : on prolonge jusqu'aux mots du script qui manquent aux extrémités (mal transcrits)
  const i0 = Math.max(0, s0 + pris[g][1] - Math.min(3, pris[g][0]));
  // fin : TOUS les mots du script qui restent après le dernier mot reconnu (jusqu'à 15 : une fin de phrase mal transcrite
  // ou dite un peu autrement n'est plus coupée), la suite (jusqu'à la vraie pause) est ajoutée par bornes()
  const i1 = Math.min(TT.length - 1, s0 + pris[h][1] + Math.min(15, n - 1 - pris[h][0]));
  return { i0, i1, score: +score.toFixed(3) };
}

// bornes de coupe : petite marge sans jamais mordre sur le mot voisin (même règle que best.mjs)
function bornes(i0, i1) {
  // jamais couper une phrase avant sa fin : on va jusqu'à ta prochaine vraie pause (≥ 0,45 s), au plus 4 s plus loin
  const tFin = W[i1].t1;
  while (i1 + 1 < W.length && W[i1 + 1].t0 - W[i1].t1 < 0.45 && W[i1 + 1].t1 - tFin <= 4) i1++;
  const t0 = W[i0].t0, t1 = W[i1].t1, prev = W[i0 - 1], next = W[i1 + 1];
  const start = Math.max(0, t0 - 0.15, prev ? prev.t1 + 0.04 : 0);
  let end = Math.min(DUR, t1 + 0.35);
  if (next) end = Math.min(end, Math.max(t1 + 0.04, next.t0 - 0.08));
  return { start: +Math.min(start, t0).toFixed(3), end: +Math.max(end, t1).toFixed(3) };
}

// ---------------------------------------------------------------- quel script ?
const DIR = "shorts/decoupe-candidats";
const cands = [];
for (const f of existsSync(DIR) ? readdirSync(DIR).filter((x) => x.endsWith(".json")) : []) {
  try {
    const j = JSON.parse(readFileSync(`${DIR}/${f}`, "utf8"));
    if ((j.shorts?.length || 0) + (j.videos?.length || 0)) cands.push({ f, j });
  } catch {}
}
if (!cands.length) {
  console.log("::error::Aucun script « découpé » trouvé (decoupe.json) : lance d'abord un War Room / un script OSINT (version qui marque 🎬 / 📼), puis enregistre le live.");
  process.exit(1);
}
function evaluer(j) {
  const res = { shorts: [], videos: [] };
  for (const s of j.shorts || []) res.shorts.push({ s, a: aligner(s.texte) });
  for (const v of j.videos || []) {
    const a = aligner(v.debut), b = a ? aligner(v.fin, a.i1) : null;
    res.videos.push({ v, a, b });
  }
  const sc = [...res.shorts.map((x) => x.a?.score || 0), ...res.videos.flatMap((x) => [x.a?.score || 0, x.b?.score || 0])];
  res.moyenne = sc.length ? sc.reduce((p, q) => p + q, 0) / sc.length : 0;
  return res;
}
// date d'écriture du script : champ « date », sinon celle du nom de la release (out-warroom-AAAAMMJJ-HHMM)
const quand = (c) => {
  const d = Date.parse(c.j.date || "");
  if (Number.isFinite(d)) return d;
  const m = c.f.match(/(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})/);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : 0;
};
let choix = null;
for (const c of cands) {
  c.r = evaluer(c.j);
  c.t = quand(c);
  console.log(`  ${c.f} (${c.j.edition || c.j.source || "?"}, ${c.j.date || "?"}) : fidélité moyenne ${(c.r.moyenne * 100).toFixed(0)} %`);
  // plusieurs VERSIONS du même script (refaites avant le live : écrans coupés pendant les Premières, textes corrigés…)
  // ont presque la même fidélité : à 3 points près, la PLUS RÉCENTE gagne (c'est celle qui a été lue en direct)
  if (!choix || c.r.moyenne > choix.r.moyenne + 0.03 || (Math.abs(c.r.moyenne - choix.r.moyenne) <= 0.03 && c.t > choix.t)) choix = c;
}
if (choix.r.moyenne < SEUIL * 0.6) {
  console.log(`::error::Aucun des ${cands.length} script(s) récent(s) ne correspond à cette vidéo (meilleur : ${(choix.r.moyenne * 100).toFixed(0)} %). Est-ce bien l'enregistrement d'un live lu depuis un script marqué 🎬 / 📼 ?`);
  process.exit(1);
}
console.log(`Script retenu : ${choix.f} — fidélité ${(choix.r.moyenne * 100).toFixed(0)} %`);

// ---------------------------------------------------------------- Shorts → selection.json
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const rapport = [`# Découpe depuis le script`, "", `Script : ${choix.f} (${choix.j.titre || choix.j.edition || ""}) — fidélité moyenne ${(choix.r.moyenne * 100).toFixed(0)} %`, ""];
const clips = [];
for (const { s, a } of choix.r.shorts) {
  if (!a || a.score < SEUIL) { rapport.push(`- 🎬 ${s.id} « ${s.titre} » : NON retrouvé (${((a?.score || 0) * 100).toFixed(0)} % des mots) — passage sauté ou trop modifié`); continue; }
  const b = bornes(a.i0, a.i1), d = b.end - b.start;
  if (d < 12 || d > 175) { rapport.push(`- 🎬 ${s.id} : durée ${d.toFixed(0)} s incohérente, écarté`); continue; }
  const id = String(clips.length + 1).padStart(2, "0");
  clips.push({ id, label: s.id, formule: "script", loop: false, start: b.start, end: b.end, duration: +d.toFixed(2),
    title: s.titre || "", hook: "", description: s.description || "", hashtags: s.hashtags || [], tags: s.tags || [],
    why: `passage 🎬 ${s.id} écrit pour un Short (lu à ${Math.round(a.score * 100)} % mot pour mot)`, score: Math.round(a.score * 100),
    source: "script", text: s.texte.slice(0, 3000) });
  rapport.push(`- 🎬 ${s.id} « ${s.titre} » : ${fmt(b.start)} → ${fmt(b.end)} (${d.toFixed(0)} s), lu à ${Math.round(a.score * 100)} % mot pour mot`);
}
// ---------------------------------------------------------------- reportages → reportages.json
const reps = [];
for (const { v, a, b } of choix.r.videos) {
  if (!a || !b || a.score < SEUIL || b.score < SEUIL) {
    rapport.push(`- 📼 ${v.id} « ${v.titre} » : ${!a || a.score < SEUIL ? "DÉBUT" : "FIN"} non retrouvé(e) — reportage non coupé`); continue;
  }
  const x = bornes(a.i0, b.i1), d = x.end - x.start;
  if (d < 90 || d > 25 * 60) { rapport.push(`- 📼 ${v.id} : durée ${fmt(d)} incohérente, écarté`); continue; }
  reps.push({ id: v.id, start: x.start, end: x.end, duree: +d.toFixed(1), titre: v.titre || "", description: v.description || "",
    hashtags: v.hashtags || [], tags: v.tags || [], dossier: v.titre_dossier || v.titre_section || "" });
  rapport.push(`- 📼 ${v.id} « ${v.titre} » : ${fmt(x.start)} → ${fmt(x.end)} (${fmt(d)}), début lu à ${Math.round(a.score * 100)} %, fin à ${Math.round(b.score * 100)} %`);
}
// Shorts LIÉS à chaque reportage (dits pendant le reportage) : leur description recevra le lien de la vidéo complète
// dès que sa Première existe (liveYOUTUBE-AUTO, Publication automatique)
for (const r of reps) {
  r.shorts = clips.filter((c) => { const m = (c.start + c.end) / 2; return m >= r.start - 5 && m <= r.end + 5; })
    .map((c) => c.title).filter(Boolean);
  if (r.shorts.length) rapport.push(`- 🔗 ${r.id} : vidéo complète liée à ${r.shorts.length} Short(s) (lien ajouté à leur description à la sortie de la Première)`);
}
mkdirSync("shorts", { recursive: true });
const lang = choix.j.lang || tr.lang || "fr";
writeFileSync("shorts/selection.json", JSON.stringify({ lang, source_duration: DUR, engine: "script", formule: "script", errors: [], clips, run_script: choix.j.run || null }, null, 2));
writeFileSync("shorts/reportages.json", JSON.stringify({ lang, chaine: choix.j.chaine || "", run_script: choix.j.run || null, reportages: reps }, null, 2));
writeFileSync("shorts/decoupe-rapport.md", rapport.join("\n") + "\n");
// 📣 post Communauté d'APRÈS-LIVE (l'API YouTube ne peut pas le publier) : « le replay est en ligne » + moments forts (les Shorts
// réellement retrouvés) + question et fait marquant écrits avant le live. Jamais bloquant.
// (épisode de podcast : le workflow « Podcast » a déjà fait son post « nouvel épisode » et son Short 🐑 → pas de doublon)
if (!/^podcast/i.test(process.env.CHAINE_ID || "")) try {
  const { postApres } = await import("../communaute/post.mjs");
  const C = choix.j.communaute || {};
  // lien du replay : TOUJOURS dans le post (lien YouTube du direct, ou retrouvé depuis l'identifiant « live-<id> »)
  const u = process.env.REPLAY_URL || "", cid = process.env.CHAINE_ID || "";
  const vid = (u.match(/(?:youtu\.be\/|v=|\/live\/)([\w-]{11})/) || [])[1] || (cid.match(/^live-([\w-]{11})$/) || [])[1] || "";
  const lien = vid ? `https://youtu.be/${vid}` : "";
  const moments = clips.map((c) => c.title);
  const txt = postApres({ lang, moments, dossiers: (choix.j.shorts || []).map((x) => x.titre_dossier),
    question: C.question || "", teaser: C.teaser || "", humour: C.humour || "", lien });
  mkdirSync("out-reportages", { recursive: true });
  writeFileSync("out-reportages/post-apres-live.txt", txt + "\n");
  writeFileSync("out-reportages/post-apres-live.json", JSON.stringify({ lang, chaine: choix.j.chaine || "", humour: C.humour || "",
    moments, question: C.question || "", plage: clips[0] ? [clips[0].start, clips[0].end] : null }, null, 1));
  console.log("Post Communauté d'après-live prêt : post-apres-live.txt");
} catch (e) { console.log(`post Communauté d'après-live non préparé (${String(e.message).slice(0, 100)})`); }
console.log(rapport.join("\n"));
if (!clips.length) { console.log("::error::Aucun passage 🎬 du script retrouvé dans la vidéo (voir le rapport ci-dessus)."); process.exit(1); }
