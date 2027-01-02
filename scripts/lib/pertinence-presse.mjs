// scripts/lib/pertinence-presse.mjs — un article de presse n'entre dans un montage QUE s'il parle du sujet.
// Règle (25/12/2026) : un article sur le Koweït posé sur un sujet saoudien = refusé. Deux contrôles, sans IA :
//   1) PAYS : si le titre nomme un pays qui n'est pas celui du sujet, et aucun pays du sujet → refusé ;
//   2) MOTS : le titre doit partager au moins un mot important avec ce que tu dis à ce moment (mots-clés du moment).
const PAYS = {
  sa: /سعود|السعودي|الرياض(?!ة|ي)|(?<!\p{L})جدة|saoudi|saudi|riyad|riyadh|djeddah|jeddah/iu,
  kw: /كويت|kowe[iï]t|kuwait/iu,
  ae: /إمارات|الإمارات|اماراتي|إماراتي|دبي|أبوظبي|أبو ظبي|émirat|emirat|emirates|dubai|dubaï|abu dhabi|abou dhabi/iu,
  om: /عمان|عُمان|العماني|مسقط|\boman|mascate|muscat/iu,
  qa: /قطر|قطري|الدوحة|qatar|doha/iu,
  bh: /بحرين|البحرين|المنامة|bahre[iï]n|bahrain|manama/iu,
  eg: /مصر(?!ف)|القاهرة|[ée]gypt|cairo|le caire/iu,
  ir: /إيران|ايران|طهران|iran|t[ée]h[ée]ran/iu,
  ye: /اليمن|يمني|صنعاء|y[ée]men|sanaa/iu,
  iq: /العراق|عراقي|بغداد|irak|iraq|bagdad|baghdad/iu,
  il: /إسرائيل|اسرائيل|isra[eë]l/iu,
  us: /أمريكا|الأمريكي|واشنطن|[ée]tats-unis|\busa\b|washington|am[ée]ricain/iu,
  in: /الهند|هندي|(?<!\p{L})مودي|\bindia|\binde\b|indien|modi\b|new delhi/iu,
  pk: /باكستان|pakistan/iu,
  jo: /الأردن|الاردن|أردني|عمّان|jordan|amman/iu,
  tr: /تركيا|التركي|أنقرة|أردوغان|turqu|turkey|türkiye|ankara|erdogan/iu,
  sy: /سوريا|سوري|دمشق|syri/iu,
  lb: /لبنان|لبناني|بيروت|liban|lebanon|beirut/iu,
  ps: /فلسطين|غزة|palestin|\bgaza/iu,
  sd: /السودان|سوداني|sudan|soudan/iu,
  ma: /المغرب|مغربي|\bmaroc|morocc/iu,
  dz: /الجزائر|جزائري|alg[ée]ri/iu,
  tn: /تونس|tunisi/iu,
  ly: /ليبيا|ليبي|libya|libye/iu,
  et: /إثيوبيا|اثيوبيا|ethiop|éthiop/iu,
  ru: /روسيا|روسي|موسكو|russi|moscow|moscou|poutine|putin/iu,
  ua: /أوكرانيا|اوكرانيا|ukrain/iu,
  cn: /الصين|صيني|بكين|\bchin(?:a|e|ois|ese)\b|beijing|pékin/iu,
  uk: /بريطانيا|بريطاني|لندن|royaume-uni|\buk\b|britain|british|londres|london/iu,
  de: /ألمانيا|المانيا|allemagne|germany|berlin/iu,
  fr: /فرنسا|فرنسي|france|fran[cç]ais|\bparis\b|macron/iu,
};
export const paysDe = (t) => new Set(Object.entries(PAYS).filter(([, r]) => r.test(String(t || ""))).map(([k]) => k));
const norm = (t) => String(t || "").toLowerCase().normalize("NFKD").replace(/[\u064B-\u065F\u0670]/g, "").replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
const VIDES = new Set("dans pour avec plus mais tous cette sont leur elle elles ils nous vous comme apres avant entre sans chez that this with from have will عن على في من الى إلى التي الذي هذا هذه ذلك تلك بين بعد قبل حتى كان كانت يكون مع".split(" ").map(norm));
const mots = (t) => new Set(norm(t).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4 && !VIDES.has(w)).map((w) => w.replace(/^(ال|وال|بال|لل)/, "").slice(0, 7)));
const NOMS = { sa: "Arabie saoudite", kw: "Koweït", ae: "Émirats", om: "Oman", qa: "Qatar", bh: "Bahreïn", eg: "Égypte", ir: "Iran", ye: "Yémen", iq: "Irak", il: "Israël", us: "États-Unis", in: "Inde", pk: "Pakistan", jo: "Jordanie", tr: "Turquie", sy: "Syrie", lb: "Liban", ps: "Palestine", sd: "Soudan", ma: "Maroc", dz: "Algérie", tn: "Tunisie", ly: "Libye", et: "Éthiopie", ru: "Russie", ua: "Ukraine", cn: "Chine", uk: "Royaume-Uni", de: "Allemagne", fr: "France" };
export const nomPays = (k) => NOMS[k] || k;
/** Photo : le titre de sa page nomme un ou des pays, et aucun n'est celui du moment → autre sujet. (Titre vide : l'IA tranche.) */
export function paysOk(titre, m = {}) {
  const pa = paysDe(titre), voulus = new Set([m.sujet, m.phrase, ...(m.photo || []), m.pays].flatMap((x) => [...paysDe(x)]));
  return !pa.size || !voulus.size || [...pa].some((p) => voulus.has(p));
}
/** true si l'article peut être posé sur ce moment. sujetGlobal = pays du sujet principal de la vidéo (Set). */
export function articlePertinent(titre, moment = {}, sujetGlobal = new Set()) {
  const ctx = [moment.sujet, moment.phrase, ...(moment.mots || [])].join(" ");
  const pa = paysDe(titre), pm = new Set([...paysDe(ctx), ...sujetGlobal]);
  if (pa.size && pm.size && ![...pa].some((p) => pm.has(p))) return false;                 // autre pays que le sujet
  const ma = mots(titre), mm = mots(ctx);
  if (mm.size && ![...ma].some((w) => mm.has(w))) return false;                             // aucun mot en commun
  return true;
}
/** Pays principal(aux) d'une liste de moments : ceux qui reviennent le plus. */
export function paysSujet(moments = []) {
  const n = {};
  for (const m of moments) for (const p of paysDe([m.sujet, m.phrase, ...(m.mots || [])].join(" "))) n[p] = (n[p] || 0) + 1;
  const max = Math.max(0, ...Object.values(n));
  return new Set(Object.keys(n).filter((k) => n[k] === max && max > 0));
}
/** article de moins d'un an (date inconnue = refusé : on ne peut pas garantir que c'est l'actualité) */
export const recent = (date, jours = 366, maintenant = Date.now()) => { const t = Date.parse(date || ""); return Number.isFinite(t) && maintenant - t < jours * 864e5; };
