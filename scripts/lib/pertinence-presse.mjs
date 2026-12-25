// scripts/lib/pertinence-presse.mjs — un article de presse n'entre dans un montage QUE s'il parle du sujet.
// Règle (25/12/2026) : un article sur le Koweït posé sur un sujet saoudien = refusé. Deux contrôles, sans IA :
//   1) PAYS : si le titre nomme un pays qui n'est pas celui du sujet, et aucun pays du sujet → refusé ;
//   2) MOTS : le titre doit partager au moins un mot important avec ce que tu dis à ce moment (mots-clés du moment).
const PAYS = {
  sa: /سعود|السعودي|الرياض|جدة|saoudi|saudi|riyad|riyadh|djeddah|jeddah/i,
  kw: /كويت|kowe[iï]t|kuwait/i,
  ae: /إمارات|الإمارات|اماراتي|إماراتي|دبي|أبوظبي|أبو ظبي|émirat|emirat|emirates|dubai|dubaï|abu dhabi|abou dhabi/i,
  om: /عمان|عُمان|العماني|مسقط|oman|mascate|muscat/i,
  qa: /قطر|قطري|الدوحة|qatar|doha/i,
  bh: /بحرين|البحرين|المنامة|bahre[iï]n|bahrain|manama/i,
  eg: /مصر|مصري|القاهرة|[ée]gypt|cairo|le caire/i,
  ir: /إيران|ايران|طهران|iran|t[ée]h[ée]ran/i,
  ye: /اليمن|يمني|صنعاء|y[ée]men|sanaa/i,
  iq: /العراق|عراقي|بغداد|irak|iraq|bagdad|baghdad/i,
  il: /إسرائيل|اسرائيل|isra[eë]l/i,
  us: /أمريكا|الأمريكي|واشنطن|[ée]tats-unis|usa|washington|am[ée]ricain/i,
  fr: /فرنسا|فرنسي|france|fran[cç]ais|paris|macron/i,
};
export const paysDe = (t) => new Set(Object.entries(PAYS).filter(([, r]) => r.test(String(t || ""))).map(([k]) => k));
const norm = (t) => String(t || "").toLowerCase().normalize("NFKD").replace(/[\u064B-\u065F\u0670]/g, "").replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
const VIDES = new Set("dans pour avec plus mais tous cette sont leur elle elles ils nous vous comme apres avant entre sans chez that this with from have will عن على في من الى إلى التي الذي هذا هذه ذلك تلك بين بعد قبل حتى كان كانت يكون مع".split(" ").map(norm));
const mots = (t) => new Set(norm(t).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4 && !VIDES.has(w)).map((w) => w.replace(/^(ال|وال|بال|لل)/, "").slice(0, 7)));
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
