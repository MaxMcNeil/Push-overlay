// scripts/explainer/annonces.mjs — « ÉCOUTEZ ÇA / اسمعوا هذا » : OÙ exactement jouer l'extrait (30/12/2026).
// Avant : l'extrait partait à la FIN DE LA PHRASE qui contient le mot. Or tes silences sont raccourcis avant la transcription :
// les « phrases » font alors jusqu'à 27 mots, et l'extrait tombait plusieurs phrases après ton annonce. Et n'importe quel
// « اسمعوا كيف… » (tu continues à parler) pouvait prendre la place d'un vrai « اسمعوا هذا ».
// Maintenant : au MOT près. L'extrait part dans la première respiration juste après l'annonce, mesurée sur le son.
//   forte  = « écoutez ça », « اسمعوا هذا » : passe toujours, dans l'ordre ;
//   souple = « écoutez ce qu'il dit… », « اسمعوا كيف… », « اسمعوا » seul : sert seulement s'il reste un extrait sans annonce forte.
const uni = (s) => String(s).toLowerCase().normalize("NFC").replace(/[ً-ٰٟـ]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const VERBE = /^[وف]?(?:اسمع|اسمعو|اسمعوا|استمع|استمعو|استمعوا|لنسمع|لنستمع|ecoutez|ecoute|ecoutons|listen|ascolta|ascoltate|ascoltiamo|sentite|sentiamo|escuchen|escuchad)$/u;
const VERBE2 = /^(?:نسمع|نستمع)$/u, INVITE = /^[وف]?(?:خلينا|خلونا|خليكم|دعونا|دعنا|تعالوا|يلا|هيا)$/u;     // « خلينا نسمع » — « نسمع » seul : non
const LIEN = /^(?:الي|ل|to|a|moi|nous|bien|plutot|un|peu|bene|معي|معنا|جيدا|زين|كويس|منيح|بس|الان|لي)$/u;
const CA = /^(?:ل?هذا|ل?هذه|هذي|هاذا|هاذي|هاد|هادا|هيدا|ca|ceci|cela|this|questo|qua|qui|esto)$/u;
const APRES_CA = /^(?:الكلام|المقطع|الفيديو|التصريح|الجزء|الصوت|جيدا|زين|كويس|bien|carefully|bene|extrait|passage)$/u;
const DIT = /^(?:ماذا|ما|ايش|وش|شو|شنو|كيف|ce|cosa|what|quello|comment|comme|هو|هي)$/u;
const FIN = /[.!?؟…]["»”)]*$/;

/** creux de la voix (≥ 0,12 s) entre a et b secondes : [[début, fin]…] */
function creux(voice, a, b) {
  if (!voice || !voice.env?.length) return [];
  if (voice.creuxMax === undefined) { const s = Float32Array.from(voice.env).sort(), fond = s[Math.floor(s.length * 0.05)] || 0; voice.creuxMax = Math.max(voice.speech * 0.15, Math.min(voice.speech * 0.4, fond * 2)); }   // vent : seuil au-dessus du fond
  const lim = voice.creuxMax, i0 = Math.max(0, Math.floor(a * 100)), i1 = Math.min(voice.env.length - 1, Math.ceil(b * 100)), out = [];
  for (let k = i0; k <= i1; k++) { if (voice.env[k] > lim) continue; let r = k; while (r + 1 < voice.env.length && voice.env[r + 1] <= lim && r - k < 200) r++; if (r - k + 1 >= 12) out.push([k / 100, (r + 1) / 100]); k = r; }
  return out;
}
const point = ([l, r]) => { const t = (l + r) / 2; return { t: Number(t.toFixed(3)), fo: Math.max(0.01, Math.min(0.15, t - l - 0.015)), fi: Math.max(0.01, Math.min(0.08, r - t - 0.015)), strong: true }; };

/** Toutes les annonces de la voix : [{ w0, w1, force: 3|2|1, point:{t,fo,fi}, texte }] dans l'ordre. */
export function trouverAnnonces(words, voice = null) {
  const T = []; words.forEach((w, k) => uni(w.w).split(" ").filter(Boolean).forEach((t) => T.push({ t, k })));
  const out = [];
  for (let i = 0; i < T.length; i++) {
    if (!(VERBE.test(T[i].t) || (VERBE2.test(T[i].t) && i && INVITE.test(T[i - 1].t)))) continue;
    if (/^(?:ne|n|me|m|vous|j)$/.test(T[i - 1]?.t || "") && /^[a-z]/.test(T[i].t)) continue;       // « vous écoutez », « n'écoutez pas »
    let j = i + 1; while (T[j] && LIEN.test(T[j].t)) j++;
    let force = 1, fin = j - 1;
    if (T[j] && CA.test(T[j].t)) { force = 3; fin = j; while (T[fin + 1] && APRES_CA.test(T[fin + 1].t) && T[fin + 1].k - T[j].k <= 2 && !FIN.test(words[T[fin].k].w)) fin++; }
    else if (T[j] && APRES_CA.test(T[j].t) && T[j].k > T[i].k) { force = 3; fin = j; }
    else if (T[j] && DIT.test(T[j].t)) { force = 2; fin = Math.min(T.length - 1, j + 1); }
    const w1 = T[fin].k, e = words[w1].t1, nx = words[w1 + 1], borne = nx ? (e + nx.t0) / 2 : e + 0.2;
    // la respiration qui suit : tout de suite pour « ça / هذا » ; pour « ce qu'il dit, le ministre… », au plus 3 s (le nom peut suivre)
    const max = force === 2 ? 3 : 1.2;
    let c = creux(voice, e - 0.35, e + max).filter(([l, r]) => (l + r) / 2 > (words[w1].t0 + e) / 2 && l <= e + max);
    // une respiration franche (≥ 0,25 s) l'emporte sur une simple occlusion entre deux syllabes
    c = c.find(([l, r]) => r - l >= 0.25) || (force === 3 ? c.sort((x, y) => Math.abs((x[0] + x[1]) / 2 - borne) - Math.abs((y[0] + y[1]) / 2 - borne))[0] : null);
    let p = c ? point(c) : null, sur = !!c;
    if (!p && !voice) {
      for (let k = w1; k < words.length - 1 && words[k].t1 - e <= max; k++) if (words[k + 1].t0 - words[k].t1 >= 0.25 || FIN.test(words[k].w)) { p = point([words[k].t1, Math.max(words[k].t1 + 0.02, words[k + 1].t0)]); sur = true; break; }
    }
    if (!p) p = { t: Number(borne.toFixed(3)), fo: 0.03, fi: 0.03, strong: true };         // tu enchaînes : pile entre les deux mots
    if (force < 3 && !sur) force = 0;                                                       // « écoutez, moi je dis… » : pas une annonce
    // dernier mot dit avant l'extrait
    let wf = w1; while (words[wf + 1] && (words[wf + 1].t0 + words[wf + 1].t1) / 2 < p.t) wf++;
    if (force) out.push({ w0: T[i].k, w1: wf, force, point: p, sur, texte: words.slice(T[i].k, w1 + 1).map((w) => w.w).join(" ") });
    i = fin;
  }
  return out;
}
/** Celles qui jouent vraiment un extrait : les fortes ; puis, s'il reste des extraits, les souples — jamais une souple suivie
 *  d'une forte dans les 40 s (« اسمعوا كيف يحدد… اسمعوا هذا » = UNE seule annonce, la deuxième). */
export function choisirAnnonces(ann, nExtraits) {
  const fortes = ann.filter((a) => a.force === 3), manque = nExtraits - fortes.length;
  if (manque <= 0) return fortes;
  const libres = ann.filter((a) => a.force < 3 && !fortes.some((f) => f.point.t > a.point.t && f.point.t - a.point.t < 40));
  const plus = libres.sort((a, b) => b.force - a.force || a.point.t - b.point.t).slice(0, manque);
  return [...fortes, ...plus].sort((a, b) => a.point.t - b.point.t);
}
/** Extraits du script (« 01-extrait », « 02-extrait »…) : toujours DANS L'ORDRE. Même nombre : 1 pour 1. Sinon : la meilleure
 *  suite croissante, guidée par le contenu (affin(t, v) ≥ 0) — tu as sauté ou répété une annonce, le reste reste calé. */
export function dansLOrdre(nT, nV, affin = () => 0) {
  if (nT === nV) return Array.from({ length: nT }, (_, k) => [k, k]);
  const M = Array.from({ length: nT + 1 }, () => new Array(nV + 1).fill(0));
  for (let t = nT - 1; t >= 0; t--) for (let v = nV - 1; v >= 0; v--) M[t][v] = Math.max(100 + affin(t, v) + M[t + 1][v + 1], M[t + 1][v], M[t][v + 1]);
  const out = []; let t = 0, v = 0;
  while (t < nT && v < nV) { if (M[t][v] === 100 + affin(t, v) + M[t + 1][v + 1]) out.push([t++, v++]); else if (M[t][v] === M[t + 1][v]) t++; else v++; }
  return out;
}
export const estExtraitScript = (f) => /(?:^|[\\/])\d+-extrait\.[a-z0-9]+$/i.test(String(f || ""));
