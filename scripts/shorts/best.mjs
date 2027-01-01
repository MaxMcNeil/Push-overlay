// scripts/shorts/best.mjs — formule « BEST » (défaut) : UN ou DEUX shorts PAR SUJET.
//   Chaque short raconte UN SEUL sujet de la vidéo, compréhensible sans avoir vu la vidéo : accroche choc (la phrase la
//   plus forte du sujet), contexte (de qui / de quoi on parle), les moments forts DE CE SUJET dans l'ordre, la chute.
//   2e short seulement si un AUTRE sujet est lui aussi très fort (sinon un seul short). Rien n'est pioché ailleurs.
// Ancienne formule (BEST_MODE=melange) : DEUX shorts, chacun un enchaînement des moments LES PLUS INTENSES
// de toute la vidéo (choquants, controversés, révélations, chiffres, colère, ironie, punchlines).
//   short 01 « best-of »  : 45-55 s, 5 à 8 moments ;
//   short 02 « nerveux »  : 30-35 s, moments courts (≤ 8 s), autre ouverture et autre sommet que le 1er.
// Construction (pensée rétention) :
//   1. OUVERTURE CHOC : le moment le plus explosif en premier (aucune intro) ;
//   2. MONTÉE : les autres du fort au très fort ;
//   3. POINT CULMINANT (la punchline la plus forte), puis ÉCRAN DE FIN (s'abonner, j'aime, cloche, vidéo complète).
// Sélection : 1 demande à l'IA (Gemini ENTEND l'audio : ton, colère, ironie) qui note des « moments » de 1 à 3
// phrases ; puis 1 demande de « rédacteur en chef » qui relit les deux montages, écarte ce qui ne se comprend pas seul,
// et écrit titre provocateur, description, hashtags et tags. Sans IA : intensité mesurée (volume, débit, ! ? chiffres).
// Coupes TOUJOURS entre deux phrases. Écrit shorts/selection.json (clips avec « segments »).
import { readFileSync, writeFileSync, mkdirSync, statSync } from "fs";
import { execFileSync } from "child_process";
import { providers, parseJson } from "../lib/llm.mjs";
import { findVideo } from "../lib/util.mjs";

const ERRORS = [];
const DEADLINE = Date.now() + Number(process.env.SELECT_BUDGET_MIN || 14) * 60 * 1000;
const leftMs = () => DEADLINE - Date.now();
const tr = JSON.parse(readFileSync("content/transcript.json", "utf8"));
const lang = tr.lang || "fr";
const LANG_NAME = { fr: "français", ar: "arabe", en: "anglais", it: "italien" }[lang] || "français";
// Hashtags : seulement le pays et le sujet RÉELS. Les tendances sans rapport (#تيك_توك, #دويتو, #شعب_الصيني_ماله_حل…) attirent un public
// qui ne cherche pas ce contenu (désabonnements mesurés sur Gulf Think-Tank) et YouTube sanctionne les métadonnées trompeuses.
const HASHTAG_REGLE = "- hashtags : seulement le(s) pays et le sujet RÉELS du short, jamais de hashtag de tendance sans rapport (TikTok, duo, défis, « explore », blagues virales)"
  + (lang === "ar" ? " ; public du Golfe : pays dans l'ordre Arabie saoudite (#السعودية), Oman (#سلطنة_عمان), Koweït (#الكويت), Émirats (#الإمارات), seulement s'ils sont concernés." : ".");
const HASHTAGS_HORS_SUJET = /^#(تيك_?توك|دويتو|اكسبلور|explore|explorepage|ترند|trend|fyp|foryou|viral|شعب_?الصيني_?ماله_?حل|الشعب_?الصيني_?ماله_?حل|مالي_?خلق|ضحك|مقاطع_?مضحكة|tiktok)$/i;
const DUR = tr.duration || tr.words.at(-1)?.t1 || 0;
const FOCUS = String(process.env.SHORTS_FOCUS || "").trim().slice(0, 400);
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const str = (v, n) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
const ENDS = /[.!?؟…]["»”]?$/;
const MOM_MIN = 2.5, MOM_MAX = 15;
const MODE = /^(melange|mélangé|melange-ancien|ancien)$/i.test(String(process.env.BEST_MODE || "").trim()) ? "melange" : "sujet";
const OUTRO_TAIL = 0;     // 29/12 : plus d'écran de fin (ni abonnement) : coupe nette sur la conclusion   // durée de l'écran de fin (abonnement, j'aime, cloche, vidéo complète)
export const VARIANTS = [
  { id: "01", label: "best-of", lo: 45, hi: 55, target: 50, maxMoments: 8, momentMax: 12 },
  { id: "02", label: "nerveux", lo: 30, hi: 35, target: 32, maxMoments: 5, momentMax: 8 },
];

// ---------- phrases ----------
export function sentencesOf(words) {
  const out = [];
  let cur = [];
  const flush = () => {
    if (!cur.length) return;
    out.push({ t0: cur[0].t0, t1: cur.at(-1).t1, text: cur.map((w) => w.w).join(" ").replace(/\s+([,.;:!?؟،])/g, "$1"), n: cur.length });
    cur = [];
  };
  for (const w of words) {
    const gap = cur.length ? w.t0 - cur.at(-1).t1 : 0;
    if (cur.length && (gap > 1.0 || w.t1 - cur[0].t0 > 14)) flush();
    cur.push(w);
    if (ENDS.test(w.w) && cur.length >= 3) flush();
  }
  flush();
  return out.map((s, i) => ({ ...s, i }));
}
const S = sentencesOf(tr.words || []);
if (!S.length) { console.error("Aucune phrase dans la transcription."); process.exit(1); }
const textOf = (a, b) => S.slice(a, b + 1).map((s) => s.text).join(" ");

// ---------- intensité mesurée (sans IA, et pour départager) : volume + débit + ponctuation ----------
function loudness() {
  try {
    const v = findVideo();
    const buf = execFileSync("ffmpeg", ["-v", "error", "-i", v, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], { maxBuffer: 1 << 30 });
    const x = new Int16Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 2));
    return S.map((s) => {
      const a = Math.floor(s.t0 * 8000), b = Math.min(x.length, Math.ceil(s.t1 * 8000));
      let e = 0; for (let k = a; k < b; k++) e += (x[k] / 32768) ** 2;
      return 10 * Math.log10(e / Math.max(1, b - a) + 1e-12);
    });
  } catch { return S.map(() => 0); }
}
const LOUD = loudness();
const loudSorted = [...LOUD].sort((a, b) => a - b);
const pctOf = (v) => loudSorted.findIndex((x) => x >= v) / Math.max(1, loudSorted.length - 1);
function heurScore(a, b) {
  let sc = 0;
  for (let k = a; k <= b; k++) {
    const s = S[k];
    const rate = s.n / Math.max(0.5, s.t1 - s.t0);
    sc += pctOf(LOUD[k]) * 4 + Math.min(1.5, rate / 2.5) + (/!/.test(s.text) ? 1.2 : 0) + (/[?؟]/.test(s.text) ? 0.8 : 0) + (/\d/.test(s.text) ? 1 : 0);
  }
  return sc / (b - a + 1);
}

// ---------- IA : moments ----------
function audioPart() {
  try {
    const v = findVideo();
    if (!v || DUR > 40 * 60) return null;
    const out = "content/audio-select.mp3";
    execFileSync("ffmpeg", ["-y", "-v", "error", "-i", v, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "16k", out], { stdio: ["ignore", "ignore", "inherit"] });
    if (statSync(out).size > 13 * 1024 * 1024) return null;
    return { inlineData: { mimeType: "audio/mp3", data: readFileSync(out).toString("base64") } };
  } catch { return null; }
}
const lines = (arr) => arr.map((s) => `[${s.i}] ${fmt(s.t0)} (${Math.max(1, Math.round(s.t1 - s.t0))}s) ${s.text.slice(0, 400)}`).join("\n");
function momentsSys() {
  return [
    `Tu es le meilleur monteur de YouTube Shorts / TikTok du monde, spécialiste de la RÉTENTION. Tu écris en ${LANG_NAME}.`,
    "Tu reçois la transcription d'une vidéo longue en phrases numérotées : [numéro] horaire (durée) texte. Si l'AUDIO est joint, ÉCOUTE-LE : le ton, la colère, l'ironie, l'insistance comptent autant que les mots.",
    "Trouve les 16 à 22 MOMENTS LES PLUS INTENSES de toute la vidéo, pour en faire un best-of explosif : révélation, accusation, chiffre choquant, injustice, scandale, phrase-choc, prise de position tranchée, colère, ironie mordante, question qui dérange, moment controversé.",
    `Un MOMENT = 1 à 3 phrases CONSÉCUTIVES, de ${MOM_MIN} à ${MOM_MAX} secondes (additionne les durées), qui frappe SEUL : on comprend de qui/de quoi on parle sans le reste (pas de « il », « ça », « cette affaire » sans antécédent ; jamais « et / mais / donc » en tête).`,
    "Préfère les moments COURTS et denses (4 à 9 s). Pas de transitions, de répétitions, de « bonjour », de remerciements, de phrases molles.",
    "Pour chaque moment : intensite (1-10, sois exigeant : 9-10 = on arrête de scroller), ouverture (1-10 : ferait-il une PREMIÈRE seconde de short irrésistible ?), type (choc, chiffre, accusation, révélation, colère, ironie, punchline, question).",
    "Coupe nette : aucun bonjour, aucune introduction, une seule idée comprise sans la vidéo longue, démarrage sur la tension / le chiffre / la question, fin sur la conclusion (idéalement elle reboucle sur la 1re phrase), aucun appel à s'abonner. ",
    "N'invente rien. Toute accusation est celle du locuteur (le résumé dit « il accuse », « selon lui »).",
    FOCUS ? `Consigne de l'utilisateur : ${FOCUS}` : "",
    'Réponds UNIQUEMENT en JSON : {"moments":[{"start":<n° 1re phrase>,"end":<n° dernière phrase>,"intensite":0,"ouverture":0,"type":"...","resume":"8-15 mots"}]}',
  ].filter(Boolean).join("\n");
}
async function aiMoments(name, fn) {
  const audio = name === "gemini" ? audioPart() : null;
  let src = S;
  if (name === "groq" && lines(S).length / 3.2 > 7000) {   // offre gratuite Groq : texte limité → phrases les plus fortes
    const keep = new Set(S.map((s, k) => [heurScore(k, k), k]).sort((a, b) => b[0] - a[0]).slice(0, 220).map((x) => x[1]));
    src = S.filter((s) => keep.has(s.i) || keep.has(s.i - 1) || keep.has(s.i + 1));
  }
  console.log(`Moments les plus intenses via ${name}${audio ? " (texte + audio)" : ""} — ${src.length} phrases…`);
  const txt = await fn(momentsSys(), (audio ? "L'AUDIO est joint : écoute l'intensité.\n\n" : "") + lines(src),
    { audio, maxTokens: 16000, temperature: 0.35, timeoutMs: 150 * 1000, thinking: 4096, deadline: DEADLINE - 4 * 60 * 1000 });
  const j = parseJson(txt);
  if (!j?.moments?.length) throw new Error(`réponse illisible (${String(txt).replace(/\s+/g, " ").slice(0, 140)})`);
  return j.moments;
}
function toMoments(raw, src) {
  const out = [];
  for (const m of raw) {
    let a = Number(m.start), b = Number(m.end);
    if (!Number.isInteger(a) || !Number.isInteger(b)) continue;
    if (a > b) [a, b] = [b, a];
    a = Math.max(0, a); b = Math.min(S.length - 1, b);
    while (b > a && S[b].t1 - S[a].t0 > MOM_MAX) b--;                  // trop long : on finit plus tôt (fin de phrase)
    const d = S[b].t1 - S[a].t0;
    if (d < MOM_MIN || d > MOM_MAX) continue;
    if (/^(et|mais|donc|alors|du coup|parce|and|but|so|e|ma|quindi|و|ثم|لكن)\b/i.test(S[a].text)) continue;
    const ia = Math.max(0, Math.min(10, Number(m.intensite) || 0)), op = Math.max(0, Math.min(10, Number(m.ouverture) || 0));
    out.push({ a, b, t0: S[a].t0, t1: S[b].t1, d, intensity: src === "ia" ? ia + heurScore(a, b) * 0.15 : heurScore(a, b),
      opening: src === "ia" ? op : heurScore(a, a), type: str(m.type, 30), resume: str(m.resume, 140), src });
  }
  return out;
}
function heuristicMoments() {
  const out = [];
  for (let a = 0; a < S.length; a++) for (let b = a; b < Math.min(S.length, a + 3); b++) {
    const d = S[b].t1 - S[a].t0;
    if (d >= 3.5 && d <= 10 && ENDS.test(S[b].text)) out.push({ start: a, end: b });
  }
  return toMoments(out, "mesure").sort((x, y) => y.intensity - x.intensity).slice(0, 60);
}

// ---------- assemblage d'un short ----------
const ov = (x, y) => Math.min(x.t1, y.t1) - Math.max(x.t0, y.t0) > -1.0;     // se touchent ou se chevauchent
export function assemble(moms, V, avoid = []) {
  // 2e short : ses moments viennent de préférence d'AUTRES passages que le 1er (les deux shorts ne se répètent pas)
  const used = (m) => avoid.some((c) => ov(c, m));
  const val = (m) => m.intensity - (used(m) ? 1.5 : 0);
  const pool = moms.filter((m) => m.d <= V.momentMax + 0.5).sort((x, y) => val(y) - val(x));
  const chosen = [];
  let tot = 0;
  // ouverture : le meilleur moment d'ouverture parmi les plus intenses (court de préférence), jamais celle de l'autre short
  const fresh = pool.filter((m) => !used(m));
  const opener = (fresh.length >= 3 ? fresh : pool.filter((m) => !avoid.length || !ov(avoid[0], m))).slice(0, 10).sort((x, y) => (y.opening + y.intensity * 0.5 - y.d * 0.08) - (x.opening + x.intensity * 0.5 - x.d * 0.08))[0];
  if (opener) { chosen.push(opener); tot += opener.d; }
  for (const m of pool) {
    if (chosen.length >= V.maxMoments || tot >= V.target) break;
    if (chosen.some((c) => ov(c, m))) continue;
    if (tot + m.d > V.hi + 1) continue;
    chosen.push(m); tot += m.d;
  }
  if (tot < V.lo) {   // trop court : on complète avec les suivants, même un peu moins intenses
    for (const m of moms.slice().sort((x, y) => y.intensity - x.intensity)) {
      if (tot >= V.lo || chosen.length >= V.maxMoments + 2) break;
      if (chosen.some((c) => ov(c, m)) || tot + m.d > V.hi + 2) continue;
      chosen.push(m); tot += m.d;
    }
  }
  if (!chosen.length) return [];
  // ordre : ouverture, puis montée en intensité, le plus fort en dernier (point culminant)
  const [first, ...rest] = chosen;
  rest.sort((x, y) => x.intensity - y.intensity);
  // jamais le même sommet que l'autre short
  if (avoid.length > 1 && rest.length > 1 && ov(rest.at(-1), avoid.at(-1))) rest.unshift(...rest.splice(-1, 1));
  return [first, ...rest];
}

// ---------- PAR SUJET : l'IA découpe la vidéo en sujets et monte, pour chacun, un short qui se comprend seul ----------
const SUJ = { lo: 20, target: 42, hi: 52, passMax: 20, hookMax: 10 };
function sujetsSys() {
  return [
    `Tu es le meilleur monteur de YouTube Shorts / TikTok du monde, spécialiste de la RÉTENTION, et un journaliste rigoureux. Tu écris en ${LANG_NAME}.`,
    "Tu reçois la transcription d'une vidéo longue en phrases numérotées : [numéro] horaire (durée) texte. Si l'AUDIO est joint, ÉCOUTE-LE : le ton, la colère, l'ironie comptent autant que les mots.",
    "1) Découpe la vidéo en SUJETS (3 à 8) : un sujet = un thème précis traité d'un bloc (ex. « le gel du point d'indice », « la voiture de fonction du ministre »). Pour chacun : start / end = numéros de sa première et de sa dernière phrase.",
    "2) Pour CHAQUE sujet, monte un short de 20 à 52 secondes (additionne les durées) sur CE SUJET UNIQUEMENT, qu'un spectateur qui n'a pas vu la vidéo COMPREND du début à la fin et qui le choque :",
    "   - accroche : la phrase la plus choc DE CE SUJET (2 à 8 s), diffusée en premier pour arrêter le scroll ; elle ne figure pas dans le fil ;",
    "   - fil : 3 à 6 passages de phrases CONSÉCUTIVES, tous À L'INTÉRIEUR du sujet, dans l'ORDRE de la vidéo : le 1er pose le CONTEXTE (qui, quoi, combien : on sait de quoi on parle), puis les faits / chiffres / accusations les plus forts, le DERNIER est la chute (conclusion, punchline) ;",
    "   - à chaque raccord, la phrase suivante doit se comprendre : pas de « il », « ça », « cette affaire » sans antécédent dans ce qui précède, jamais « et / mais / donc » en tête de passage ;",
    "   - jamais de moments parachutés d'un autre sujet, pas de « bonjour », de remerciements, d'annonces (« je vais vous montrer », « retenez ce chiffre ») sans la suite qui les explique.",
    "3) force (1-10, sois exigeant) : à quel point ce short arrête le scroll ET se comprend seul. 9-10 = choc et limpide.",
    "N'invente rien. Toute accusation est celle du locuteur (« il accuse », « selon lui »).",
    FOCUS ? `Consigne de l'utilisateur : ${FOCUS}` : "",
    'Réponds UNIQUEMENT en JSON : {"sujets":[{"titre":"...","start":0,"end":0,"force":0,"accroche":[a,b],"fil":[[a,b],[a,b]],"resume":"10-20 mots"}]}',
  ].filter(Boolean).join("\n");
}
async function aiSujets(name, fn) {
  const audio = name === "gemini" ? audioPart() : null;
  let src = S;
  if (name === "groq" && lines(S).length / 3.2 > 7000) {
    const keep = new Set(S.map((x, k) => [heurScore(k, k), k]).sort((a, b) => b[0] - a[0]).slice(0, 220).map((x) => x[1]));
    src = S.filter((x) => keep.has(x.i) || keep.has(x.i - 1) || keep.has(x.i + 1));
  }
  console.log(`Sujets et montage par sujet via ${name}${audio ? " (texte + audio)" : ""} — ${src.length} phrases…`);
  const txt = await fn(sujetsSys(), (audio ? "L'AUDIO est joint : écoute l'intensité.\n\n" : "") + lines(src),
    { audio, maxTokens: 16000, temperature: 0.3, timeoutMs: 150 * 1000, thinking: 6144, deadline: DEADLINE - 4 * 60 * 1000 });
  const j = parseJson(txt);
  if (!j?.sujets?.length) throw new Error(`réponse illisible (${String(txt).replace(/\s+/g, " ").slice(0, 140)})`);
  return j.sujets;
}
const BAD_START = /^(et|mais|donc|alors|du coup|parce|and|but|so|e|ma|quindi|و|ثم|لكن)\b/i;
function rng(x) {
  if (!Array.isArray(x) || x.length < 1) return null;
  let a = Number(x[0]), b = Number(x.length > 1 ? x[1] : x[0]);
  if (!Number.isInteger(a) || !Number.isInteger(b)) return null;
  if (a > b) [a, b] = [b, a];
  a = Math.max(0, a); b = Math.min(S.length - 1, b);
  return a <= b ? [a, b] : null;
}
const mk = (a, b, type, force) => ({ a, b, t0: S[a].t0, t1: S[b].t1, d: S[b].t1 - S[a].t0, intensity: force + heurScore(a, b) * 0.1,
  opening: force, type, resume: "", src: "ia" });
function buildSujet(j) {
  const r = rng([j.start, j.end]);
  if (!r) return null;
  const [s0, e0] = [Math.max(0, r[0] - 1), Math.min(S.length - 1, r[1] + 1)];
  const inside = ([a, b]) => a >= s0 && b <= e0;
  const force = Math.max(0, Math.min(10, Number(j.force) || 0));
  let fil = (Array.isArray(j.fil) ? j.fil : []).map(rng).filter((x) => x && inside(x)).sort((x, y) => x[0] - y[0]);
  const clean = [];
  for (let [a, b] of fil) {
    if (clean.length && a <= clean.at(-1)[1]) a = clean.at(-1)[1] + 1;          // chevauchement : on reprend après
    if (a > b) continue;
    while (b > a && S[b].t1 - S[a].t0 > SUJ.passMax) b--;                     // trop long : fin de phrase plus tôt
    if (S[b].t1 - S[a].t0 < 1.5) continue;
    if (clean.length && BAD_START.test(S[a].text) && clean.at(-1)[1] === a - 1) { clean.at(-1)[1] = b; continue; }  // suite directe : on recolle
    clean.push([a, b]);
  }
  if (clean.length < 2) return null;
  let parts = clean.map(([a, b], k) => mk(a, b, k === 0 ? "contexte" : k === clean.length - 1 ? "chute" : "fait", force));
  let hook = rng(j.accroche);
  const hook0 = hook;
  if (hook && (!inside(hook) || S[hook[1]].t1 - S[hook[0]].t0 > SUJ.hookMax || S[hook[1]].t1 - S[hook[0]].t0 < 1.5
    || parts.some((p) => hook[0] <= p.b && hook[1] >= p.a) || BAD_START.test(S[hook[0]].text))) hook = null;
  if (hook0 && !hook) console.log(`    accroche de l'IA refusée pour « ${str(j.titre, 50)} » (hors sujet, trop longue ou déjà dans le fil)`);
  if (!hook) {
    // pas d'accroche valable de l'IA : la phrase la plus forte du sujet (chiffre, exclamation, ton), hors du fil
    const inFil = (k) => parts.some((p) => k >= p.a && k <= p.b);
    const cand = [];
    for (let k = s0; k <= e0; k++) {
      const d = S[k].t1 - S[k].t0;
      if (d < 2 || d > SUJ.hookMax || inFil(k) || BAD_START.test(S[k].text) || !ENDS.test(S[k].text)) continue;
      cand.push([k, heurScore(k, k) + (/\d/.test(S[k].text) ? 1 : 0)]);
    }
    cand.sort((x, y) => y[1] - x[1]);
    if (cand.length) { hook = [cand[0][0], cand[0][0]]; console.log(`    accroche choisie automatiquement pour « ${str(j.titre, 50)} » : « ${S[hook[0]].text.slice(0, 90)} »`); }
  }
  const total = () => parts.reduce((n, p) => n + p.d, 0) + (hook ? S[hook[1]].t1 - S[hook[0]].t0 : 0);
  // trop long : on retire les passages du milieu les moins forts (jamais le contexte ni la chute)
  while (total() > SUJ.hi && parts.length > 2) {
    const mid = parts.slice(1, -1);
    if (!mid.length) break;
    const weakest = mid.reduce((w, p) => (heurScore(p.a, p.b) < heurScore(w.a, w.b) ? p : w));
    parts = parts.filter((p) => p !== weakest);
  }
  if (total() > SUJ.hi + 6 && hook) hook = null;
  if (total() < SUJ.lo || total() > SUJ.hi + 6) return null;
  const moments = hook ? [{ ...mk(hook[0], hook[1], "accroche", force), opening: force + 1 }, ...parts] : parts;
  return { titre: str(j.titre, 80), resume: str(j.resume, 160), force, s0, e0, moments, total: total() };
}
function heuristicSujet() {
  // sans IA : le passage de 2 min 30 le plus intense, ses moments dans l'ordre (un seul sujet, donc cohérent)
  let best = null;
  for (let a = 0; a < S.length; a++) {
    let b = a; while (b + 1 < S.length && S[b + 1].t1 - S[a].t0 <= 150) b++;
    if (S[b].t1 - S[a].t0 < 60) continue;
    const sc = S.slice(a, b + 1).map((x) => heurScore(x.i, x.i)).sort((p, q) => q - p).slice(0, 6).reduce((n, v) => n + v, 0);
    if (!best || sc > best.sc) best = { a, b, sc };
  }
  if (!best) return null;
  const cand = [];
  for (let k = best.a; k <= best.b; k++) if (S[k].t1 - S[k].t0 >= 2 && !BAD_START.test(S[k].text)) cand.push(k);
  const ctx = [best.a, Math.min(best.b, best.a + 1)];
  const ranked = cand.filter((k) => k > ctx[1]).sort((p, q) => heurScore(q, q) - heurScore(p, p));
  const pick = [];
  let tot = S[ctx[1]].t1 - S[ctx[0]].t0;
  for (const k of ranked) {                                   // les phrases les plus fortes du passage, jusqu'à ~45 s
    if (tot >= 45) break;
    const d = S[k].t1 - S[k].t0;
    if (tot + d > SUJ.hi) continue;
    pick.push(k); tot += d;
  }
  const fil = [ctx, ...pick.sort((p, q) => p - q).map((k) => [k, k])];
  return buildSujet({ titre: "", start: best.a, end: best.b, force: 7, fil, accroche: null });
}

// VIDÉO DÉJÀ COURTE (01/01/2027 : 35 s montées dans YouCut → « aucun sujet exploitable », échec). Elle est déjà un Short : on la garde
// ENTIÈRE, dans l'ordre, sans chercher d'accroche ni de passages à recoller. Un vrai blanc au début ou à la fin est retiré.
const PAROLE = S.at(-1).t1 - S[0].t0;
const COURTE = Math.max(DUR, PAROLE) <= SUJ.hi + 8;
function entiere() {
  const m = mk(0, S.length - 1, "vidéo entière", 8);
  if (S[0].t0 <= 1.5) m.debut = 0;
  if (DUR - S.at(-1).t1 <= 2) m.fin = DUR;
  m.entier = true;
  return { titre: "", resume: "", force: 8, s0: 0, e0: S.length - 1, moments: [m], total: m.d };
}
// DERNIER RECOURS, toutes durées : une suite de phrases d'un seul tenant (donc compréhensible), la plus forte, dans le meilleur sujet vu par l'IA
// s'il y en a un. Une vidéo avec de la parole donne TOUJOURS un Short.
function dUnSeulTenant(a0 = 0, b0 = S.length - 1, infos = {}) {
  let best = null;
  for (let a = a0; a <= b0; a++) {
    if (a > a0 && BAD_START.test(S[a].text)) continue;
    for (let b = a; b <= b0 && S[b].t1 - S[a].t0 <= SUJ.hi; b++) {
      const d = S[b].t1 - S[a].t0;
      const sc = (d >= SUJ.lo ? 100 : d) + heurScore(a, b) + (ENDS.test(S[b].text) ? 1 : 0) + Math.min(d, SUJ.target) / SUJ.target;
      if (!best || sc > best.sc) best = { a, b, sc };
    }
  }
  if (!best) best = { a: a0, b: a0 };                       // une seule phrase interminable : coupée à la durée d'un Short
  const m = mk(best.a, best.b, "passage entier", Number(infos.force) || 7);
  if (m.d > SUJ.hi + 6) { m.t1 = m.t0 + SUJ.hi; m.d = SUJ.hi; }
  return { titre: str(infos.titre, 80), resume: str(infos.resume, 160), force: Number(infos.force) || 7, s0: a0, e0: b0, moments: [m], total: m.d };
}

// ---------- rédacteur en chef : relit les montages, écarte ce qui ne tient pas seul, écrit titre/description/tags ----------
function editorSys() {
  return [
    `Tu es rédacteur en chef YouTube Shorts, obsédé par la rétention et le clic. Tu écris en ${LANG_NAME}.`,
    "Pour chaque short (une suite de moments numérotés, dans l'ordre de diffusion) :",
    MODE === "sujet"
      ? "- chaque short raconte UN sujet : vérifie que l'ensemble se comprend du début à la fin ; liste dans \"retirer\" seulement les moments du MILIEU mous, hors sujet ou qui se répètent (jamais le 1er, le 2e ni le dernier) ;"
      : "- vérifie que CHAQUE moment se comprend SEUL et frappe ; liste dans \"retirer\" les numéros des moments incompréhensibles, mous ou qui se répètent ;",
    "- titre : PROVOCATEUR et ORIGINAL, 40 à 70 caractères, fidèle à ce qui est dit (accusations attribuées : « il accuse… ») ; tout chiffre est recopié EXACTEMENT du texte (jamais « des centaines » pour 862 000) ;",
    "- hook : 3 à 6 mots en surimpression à la 1re seconde ; description : 1 à 2 phrases qui donnent envie de voir la vidéo complète ;",
    "- hashtags : 3 à 5 ; tags : 8 à 15 mots-clés de recherche (sans #).",
    HASHTAG_REGLE,
    'Réponds UNIQUEMENT en JSON : {"shorts":[{"id":"01","retirer":[],"title":"...","hook":"...","description":"...","hashtags":["#..."],"tags":["..."]}]}',
  ].join("\n");
}
async function editor(fn, shorts) {
  const user = shorts.map((s) => `=== short ${s.id} (${s.label}${s.sujet ? ` — sujet : ${s.sujet}` : ""}) ===\n` + s.moments.map((m, k) => `[${k + 1}] (${Math.round(m.d)} s) ${textOf(m.a, m.b).slice(0, 600)}`).join("\n")).join("\n\n");
  const j = parseJson(await fn(editorSys(), user, { maxTokens: 6000, temperature: 0.4, timeoutMs: 120 * 1000, thinking: 1024, deadline: DEADLINE }));
  const map = new Map();
  for (const s of j?.shorts || []) map.set(String(s.id).padStart(2, "0"), s);
  return map;
}

// ---------- main ----------
let moms = [], engine = "mesure", edFn = null;
let shorts = [];
if (MODE === "sujet" || COURTE) {
  let suj = [], vus = [];
  if (COURTE) {
    console.log(`Vidéo déjà courte (${Math.round(DUR || PAROLE)} s) : gardée ENTIÈRE, un seul Short.`);
    suj = [entiere()];
    const p = providers()[0];                               // l'IA n'écrit que le titre et la description
    if (p) [engine, edFn] = p;
  }
  for (const [name, fn] of COURTE ? [] : providers()) {
    if (leftMs() < 90000) break;
    try {
      const raw = await aiSujets(name, fn);
      suj = raw.map(buildSujet).filter(Boolean);
      if (!vus.length) vus = raw;
      console.log(`  ${raw.length} sujet(s) trouvé(s), ${suj.length} montable(s) en short compréhensible :`);
      for (const x of raw) console.log(`    [${x.force ?? "?"}] ${str(x.titre, 70)} (phrases ${x.start}→${x.end})${suj.some((y) => y.titre === str(x.titre, 80)) ? "" : " — écarté (montage incomplet, trop court ou trop long)"}`);
      if (suj.length) { engine = name; edFn = fn; break; }
      // sujets trouvés mais trop courts pour être remontés : le plus fort, gardé d'un seul tenant
      const v = vus.map((x) => ({ x, r: rng([x.start, x.end]) })).filter((x) => x.r).sort((p, q) => (Number(q.x.force) || 0) - (Number(p.x.force) || 0))[0];
      if (v) { suj = [dUnSeulTenant(v.r[0], v.r[1], v.x)]; if (suj[0].total < SUJ.lo) suj = [dUnSeulTenant(0, S.length - 1, v.x)]; engine = name; edFn = fn;
        console.log(`  → « ${suj[0].titre} » gardé d'un seul tenant (${Math.round(suj[0].total)} s)`); break; }
      throw new Error("aucun sujet montable");
    } catch (e) { console.log(`${name} : ${e.message} — essai suivant.`); ERRORS.push(`${name} : ${e.message}`.slice(0, 300)); }
  }
  if (!suj.length) { console.log("⚠ Aucune IA : un seul short, sur le passage le plus intense de la vidéo (moments dans l'ordre)."); const h = heuristicSujet(); if (h) suj = [h]; }
  if (!suj.length) suj = [dUnSeulTenant()];                 // jamais d'échec : la parole la plus forte, d'un seul tenant
  suj.sort((x, y) => y.force - x.force || y.total - x.total);
  const picked = [suj[0]];
  const second = suj.slice(1).find((x) => x.force >= 8 && x.force >= suj[0].force - 1 && (x.e0 < suj[0].s0 || x.s0 > suj[0].e0));
  if (second) picked.push(second);
  console.log(picked.length > 1 ? "2 sujets assez forts : 2 shorts." : "Un seul sujet vraiment fort : 1 short (pas de short de remplissage).");
  shorts = picked.map((x, k) => ({ id: String(k + 1).padStart(2, "0"), label: "sujet", lo: SUJ.lo, hi: SUJ.hi, target: SUJ.target, momentMax: SUJ.passMax,
    maxMoments: 8, moments: x.moments, sujet: x.titre, hook: "", description: x.resume }));
}
for (const [name, fn] of shorts.length ? [] : providers()) {
  if (leftMs() < 90000) break;
  try {
    moms = toMoments(await aiMoments(name, fn), "ia");
    console.log(`  ${moms.length} moment(s) exploitables.`);
    if (moms.length >= 4) { engine = name; edFn = fn; break; }
    throw new Error("trop peu de moments exploitables");
  } catch (e) { console.log(`${name} : ${e.message} — essai suivant.`); ERRORS.push(`${name} : ${e.message}`.slice(0, 300)); }
}
if (!shorts.length) {
  if (engine === "mesure") { console.log("⚠ Aucune IA : moments choisis par l'intensité mesurée (volume, débit, ponctuation)."); moms = heuristicMoments(); }
  for (const V of VARIANTS) {
    const m = assemble(moms, V, shorts[0]?.moments || []);
    if (m.length) shorts.push({ ...V, moments: m });
  }
  if (!shorts.length) { const s = dUnSeulTenant(); shorts = [{ ...VARIANTS[0], moments: s.moments }]; }   // jamais d'échec
}
if (edFn && leftMs() > 45000) {
  try {
    const ed = await editor(edFn, shorts);
    shorts = shorts.map((s) => {
      const e = ed.get(s.id);
      if (!e) return s;
      const keepIdx = (k) => k <= 1 || (MODE === "sujet" && (k === 2 || k === s.moments.length));   // jamais l'ouverture (ni contexte / chute d'un sujet)
      const drop = new Set((Array.isArray(e.retirer) ? e.retirer : []).map(Number).filter((k) => !keepIdx(k)));
      let mm = s.moments.filter((_, k) => !drop.has(k + 1));
      if (MODE === "sujet" && drop.size) console.log(`  short ${s.id} : ${drop.size} moment(s) mou(s) retiré(s) par le rédacteur en chef`);
      if (drop.size && MODE !== "sujet") {   // on complète avec d'autres moments forts pour rester dans la durée
        const tot = () => mm.reduce((n, x) => n + x.d, 0);
        for (const x of moms.slice().sort((p, q) => q.intensity - p.intensity)) {
          if (tot() >= s.lo) break;
          if (mm.some((c) => ov(c, x)) || s.moments.includes(x) || x.d > s.momentMax + 0.5 || tot() + x.d > s.hi + 1) continue;
          mm.splice(mm.length - 1, 0, x);   // avant le point culminant
        }
        console.log(`  short ${s.id} : ${drop.size} moment(s) retiré(s) par le rédacteur en chef`);
      }
      return { ...s, moments: mm, title: str(e.title, 100), hook: str(e.hook, 60), description: str(e.description, 400) || s.description || "",
        hashtags: (Array.isArray(e.hashtags) ? e.hashtags : []).map((h) => "#" + String(h).replace(/^#+/, "").replace(/\s+/g, "")).filter((h) => !HASHTAGS_HORS_SUJET.test(h)).filter((h) => h.length > 2).slice(0, 5),
        tags: (Array.isArray(e.tags) ? e.tags : []).map((t) => str(String(t).replace(/^#+/, ""), 40)).filter(Boolean).slice(0, 15) };
    });
  } catch (e) { console.log(`rédacteur en chef indisponible (${e.message}) : montages gardés tels quels.`); ERRORS.push(`rédacteur : ${e.message}`.slice(0, 300)); }
}

// bornes de coupe : petite marge sans jamais mordre sur le mot voisin
const W_ = tr.words || [];
function cutBounds(t0, t1) {
  const prev = [...W_].reverse().find((w) => w.t1 <= t0 + 0.01 && w.t0 < t0 - 0.01);
  const next = W_.find((w) => w.t0 >= t1 - 0.01 && w.t1 > t1 + 0.01);
  const start = Math.max(0, t0 - 0.12, prev ? prev.t1 + 0.04 : 0);
  let end = Math.min(DUR, t1 + 0.3);
  if (next) end = Math.min(end, Math.max(t1 + 0.04, next.t0 - 0.08));
  return { start: +Math.min(start, t0).toFixed(3), end: +Math.max(end, t1).toFixed(3) };
}
// suite réelle sous l'écran de fin : jusqu'à la FIN d'une phrase (≈ 4,6 s ou un peu plus), jamais coupée au milieu
function tailEnd(b, end0) {
  let k = b + 1;
  while (k < S.length && S[k].t1 - S[b].t1 < OUTRO_TAIL - 1.5) k++;
  if (k >= S.length) return +Math.min(DUR, end0 + OUTRO_TAIL).toFixed(3);         // fin de la vidéo : rien à couper
  // marge après le dernier mot (le son s'éteint en fondu sur les 0,25 dernières secondes) sans prendre le mot suivant
  const t1 = S[k].t1, nx = W_.find((w) => w.t0 >= t1 - 0.01 && w.t1 > t1 + 0.01);
  const end = Math.min(DUR, t1 + 0.4, nx ? Math.max(t1 + 0.05, nx.t0 - 0.05) : Infinity);
  return +Math.max(end0, end).toFixed(3);
}
const clips = shorts.filter((s) => s.moments.length).map((s) => {
  const segments = s.moments.map((m) => ({ ...cutBounds(m.t0, m.t1), ...(m.debut !== undefined ? { start: m.debut } : {}), ...(m.fin !== undefined ? { end: +m.fin.toFixed(3) } : {}), ...(m.entier ? { entier: true } : {}), type: m.type, resume: m.resume, intensity: +m.intensity.toFixed(1), text: textOf(m.a, m.b).slice(0, 600) }));
  const duration = +segments.reduce((n, g) => n + g.end - g.start, 0).toFixed(2);
  // ÉCRAN DE FIN : la suite réelle de ta dernière phrase (≈ 4,6 s) passe dans une carte pendant l'appel à s'abonner,
  // le point culminant reste donc entier, plein écran
  const last = segments[segments.length - 1];
  // 29/12 : sans écran de fin, on coupe net sur la dernière phrase (surtout pas la phrase suivante)
  if (OUTRO_TAIL > 0) { last.end = tailEnd(s.moments.at(-1).b, last.end); last.outro = true; }
  return { id: s.id, label: s.label, formule: "best", loop: false, outro_tail: OUTRO_TAIL > 0 ? +(last.end - s.moments.at(-1).t1).toFixed(2) : 0, segments, start: segments[0].start, end: segments[0].end, duration,
    title: s.title || "", hook: s.hook || "", description: s.description || "", hashtags: s.hashtags || [], tags: s.tags || [],
    why: s.moments.length === 1 ? `${s.moments[0].type} (${duration.toFixed(0)} s), sans recollage` : s.sujet !== undefined ? `sujet « ${s.sujet} » : accroche, contexte, ${segments.length} passages dans l'ordre, chute` : `best-of ${s.label} : ${segments.length} moments, ouverture choc puis montée`, score: Math.round(10 * s.moments[0].intensity),
    source: engine === "mesure" ? "mesure" : "ia", text: segments.map((g) => g.text).join(" … ").slice(0, 3000) };
});
mkdirSync("shorts", { recursive: true });
writeFileSync("shorts/selection.json", JSON.stringify({ lang, source_duration: DUR, engine, formule: "best", mode: MODE, errors: ERRORS, clips }, null, 2));
console.log(MODE === "sujet" ? `Shorts par sujet (${engine}) :` : `Best-of (${engine}) :`);
for (const c of clips) {
  console.log(`  #${c.id} ${c.label} — ${c.duration.toFixed(0)} s, ${c.segments.length} moments — « ${c.title || c.hook || "(sans titre)"} » — ${c.why}`);
  c.segments.forEach((g, k) => console.log(`      ${k === 0 ? "OUVERTURE" : k === c.segments.length - 1 ? "SOMMET   " : "         "} ${fmt(g.start)} (${(g.end - g.start).toFixed(1)} s) [${g.intensity}] ${g.type} — « ${g.text.slice(0, 110)} »`));
}
