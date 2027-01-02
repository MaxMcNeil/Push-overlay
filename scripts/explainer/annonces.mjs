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
// 02/01/2027 : le dépôt des fichiers ajoute son propre numéro devant (« 01-01-extrait.mp4 ») → l'ordre du script n'était JAMAIS
// reconnu et les extraits partaient mélangés (6, 8, 1, 10, 2…). Le numéro du script est celui collé à « -extrait ».
export const numeroExtrait = (f) => { const m = String(f || "").match(/(?:^|[\\/])(?:\d+[-_])*(\d+)-extrait\.[a-z0-9]+$/i); return m ? Number(m[1]) : null; };
export const estExtraitScript = (f) => numeroExtrait(f) !== null;

// ---------- LE SCRIPT EN MAIN (02/01/2027) ----------
// À 07:44 tu as dit « اسمعوا هذا » mais la transcription ne l'a pas entendu → extrait oublié. Pour un commentaire, le script est
// connu : on cale ta voix dessus mot à mot, et chaque 🎬 du script a sa place, même si « اسمعوا هذا » est mal entendu, dit
// autrement ou oublié. Un passage que tu n'as pas lu du tout n'est pas inventé.
const nu = (t) => t.replace(/^(?:وال|بال|فال|لل|ال)/u, "").replace(/^[وفبل](?=\p{L}{4})/u, "");
function proche(a, b) {
  if (a === b) return 1; const x = nu(a), y = nu(b); if (x === y) return 1;
  if (Math.min(x.length, y.length) < 4 || Math.abs(x.length - y.length) > 1) return 0;
  let i = 0; while (i < x.length && i < y.length && x[i] === y[i]) i++;
  let j = 0; while (j < x.length - i && j < y.length - i && x[x.length - 1 - j] === y[y.length - 1 - j]) j++;
  return Math.max(x.length, y.length) - i - j <= 1 ? 0.8 : 0;                                   // une lettre d'écart
}
/** texte du prompteur → { mots:[…], reperes:[{ p: position dans mots, n: numéro du passage }] } */
export function lireScript(txt) {
  const mots = [], reperes = []; let bloc = false;
  for (const l0 of String(txt || "").split(/\r?\n/)) {
    const l = l0.trim(); if (!l) continue;
    if (bloc || l.startsWith("[")) { bloc = !l.includes("]"); continue; }                        // « [ ne pas lire … ] »
    if (/^[▶📊📼#=]/u.test(l)) continue;
    if (/^🎬/u.test(l)) { reperes.push({ p: mots.length, n: reperes.length + 1 }); continue; }   // ligne « 🎬 اسمعوا هذا ! »
    mots.push(...uni(l).split(" ").filter(Boolean));
  }
  return { mots, reperes };
}
/** place de chaque 🎬 dans la voix → [{ n, a, b }] : a = dernier mot reconnu avant, b = premier mot reconnu après (indices de words) */
export function calerScript(words, script) {
  const S = script.mots, V = []; words.forEach((w, k) => uni(w.w).split(" ").filter(Boolean).forEach((t) => V.push({ t, k })));
  const n = S.length, m = V.length; if (!n || !m || n * m > 4e7) return [];
  const M = Array.from({ length: n + 1 }, () => new Float32Array(m + 1)), val = (i, j) => { const q = proche(S[i], V[j].t); return q ? q * (S[i].length <= 2 ? 0.35 : 1) : 0; };
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) { const q = val(i, j); M[i][j] = Math.max(q ? q + M[i + 1][j + 1] : 0, M[i + 1][j], M[i][j + 1]); }
  const lien = new Int32Array(n).fill(-1);
  for (let i = 0, j = 0; i < n && j < m;) { const q = val(i, j); if (q && Math.abs(M[i][j] - (q + M[i + 1][j + 1])) < 1e-3) lien[i++] = j++; else if (M[i + 1][j] >= M[i][j + 1]) i++; else j++; }
  const out = [], N = 16;
  for (const r of script.reperes) {
    const av = [], ap = [];
    for (let i = r.p - 1; i >= Math.max(0, r.p - N); i--) if (lien[i] >= 0) av.push(lien[i]);
    for (let i = r.p; i < Math.min(n, r.p + N); i++) if (lien[i] >= 0) ap.push(lien[i]);
    // mots reconnus vraiment groupés (un mot courant retrouvé trois minutes plus tôt ne compte pas)
    const A = av.filter((j) => av[0] - j < N * 2), B = ap.filter((j) => j - ap[0] < N * 2);
    const pres = (x, y) => { let q = 0; for (let i = Math.max(0, x); i < Math.min(n, y); i++) if (lien[i] >= 0) q++; return q >= 2; };   // la phrase COLLÉE au repère a été lue
    const okA = A.length >= 3 && pres(r.p - 7, r.p), okB = B.length >= 4 && pres(r.p, r.p + 8);
    if (!okA && !okB) continue;                                                                  // passage pas lu
    let a = okA ? A[0] : B[0] - 1, b = okB ? B[0] : A[0] + 1;
    if (okA && okB && b - a > 40) { if (A.length >= B.length) b = a + 1; else a = b - 1; }       // longue improvisation entre les deux
    out.push({ n: r.n, a: V[Math.max(0, a)].k, b: V[Math.min(m - 1, b)].k, libre: !(okA && okB), parApres: !okA });
  }
  return out;
}
/** annonces entendues + places du script → annonces numérotées (passage = n° de l'extrait) ; celles non entendues sont ajoutées */
export function ancrerScript(words, script, annonces, voice = null) {
  const C = calerScript(words, script), pris = new Set(), out = annonces.map((a) => ({ ...a }));
  let avant = -1;
  for (const c of C) {
    const t0 = words[c.a].t1 - 2.5, t1 = words[c.b].t0 + (c.libre ? 6 : 1.5);
    const e = out.map((a, k) => ({ a, k })).filter(({ a, k }) => !pris.has(k) && a.force && a.point.t >= t0 && a.point.t <= t1).filter(({ a }) => a.point.t > avant).sort((x, y) => y.a.force - x.a.force || (c.parApres ? y.a.point.t - x.a.point.t : x.a.point.t - y.a.point.t))[0];
    if (e) { pris.add(e.k); e.a.passage = c.n; e.a.force = 3; avant = e.a.point.t; continue; }
    // pas entendue : la plus longue respiration entre la phrase d'avant et la phrase d'après
    const g = words[c.a].t1, d = words[c.b].t0, L = creux(voice, g - 0.1, Math.max(g, d) + 0.1).filter(([l, r]) => (l + r) / 2 >= g - 0.05 && (l + r) / 2 <= Math.max(g, d) + 0.05).sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))[0];
    let p = L ? point(L) : { t: Number(Math.max(g, d - 0.05).toFixed(3)), fo: 0.03, fi: 0.03, strong: true };
    let w1 = c.a; while (words[w1 + 1] && w1 + 1 < c.b && (words[w1 + 1].t0 + words[w1 + 1].t1) / 2 < p.t) w1++;
    out.push({ w0: w1, w1, force: 3, point: p, sur: !!L, texte: "اسمعوا هذا", passage: c.n, devinee: true }); pris.add(out.length - 1);
  }
  return { annonces: out.sort((a, b) => a.point.t - b.point.t), cales: C.length };
}
/** annonces (dont certaines numérotées) ↔ extraits (numéros) → [[annonce, extrait]…]. Une annonce improvisée prend un extrait
 *  encore libre du même endroit du script, s'il y en a un. */
export function associerScript(ann, numeros) {
  const libre = new Set(numeros), out = [];
  ann.forEach((a, k) => { if (a.passage && libre.delete(a.passage)) out.push([k, numeros.indexOf(a.passage)]); });
  ann.forEach((a, k) => {
    if (out.some(([x]) => x === k)) return;
    const av = Math.max(0, ...out.filter(([x]) => x < k).map(([, v]) => numeros[v])), ap = Math.min(Infinity, ...out.filter(([x]) => x > k).map(([, v]) => numeros[v]));
    const n = [...libre].sort((x, y) => x - y).find((q) => q > av && q < ap);
    if (n !== undefined) { libre.delete(n); out.push([k, numeros.indexOf(n)]); }
  });
  return out.sort((x, y) => x[0] - y[0]);
}
