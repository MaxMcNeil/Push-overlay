// DRAPEAUX des miniatures de la chaîne ARABE (règle du 20/12/2026, pour tous les workflows) :
// toute miniature arabe affiche quelque part le drapeau du pays dont parle la vidéo.
// Drapeaux : assets/drapeaux/<code>.svg (flag-icons, licence MIT, dessins officiels : jamais redessinés à la main).
// Pays : d'abord ceux du Golfe (détection commune avec la palette du Faceless), sinon les grands voisins.
// Aucun pays reconnu → aucun drapeau (jamais un drapeau au hasard). Deux pays nettement cités → deux drapeaux.
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { COUNTRIES, CODES } from "./gulf-themes.mjs";

const AUTRES = {
  ye: ["اليمن", "اليمني", "اليمنية", "صنعاء", "عدن", "الحوثي", "الحوثيين", "الحوثيون", "yemen", "yémen", "houthi", "houthis", "sanaa", "aden"],
  ir: ["إيران", "ايران", "الإيراني", "الإيرانية", "طهران", "iran", "téhéran", "tehran", "iranien", "iranienne"],
  iq: ["العراق", "العراقي", "العراقية", "بغداد", "irak", "iraq", "bagdad", "baghdad"],
  eg: ["مصر", "المصري", "المصرية", "القاهرة", "égypte", "egypte", "egypt", "le caire", "cairo"],
  sy: ["سوريا", "سورية", "السوري", "دمشق", "syrie", "syria", "damas", "damascus"],
  lb: ["لبنان", "اللبناني", "بيروت", "liban", "lebanon", "beyrouth", "beirut"],
  ps: ["فلسطين", "الفلسطيني", "الفلسطينية", "غزة", "palestine", "palestinien", "gaza"],
  jo: ["الأردن", "الاردن", "الأردني", "jordanie", "jordan"],
  tr: ["تركيا", "التركي", "التركية", "أنقرة", "turquie", "turkey", "türkiye", "ankara"],
  pk: ["باكستان", "الباكستاني", "الباكستانية", "إسلام آباد", "pakistan", "islamabad"],
  us: ["أمريكا", "امريكا", "الأمريكي", "الأمريكية", "واشنطن", "الولايات المتحدة", "ترامب", "états-unis", "etats-unis", "américain", "washington", "trump", "usa"],
};
const norm = (s) => " " + String(s || "").toLowerCase().replace(/[ً-ٰٟـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/[^\p{L}\p{N}]+/gu, " ") + " ";
const DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../assets/drapeaux");

/** Codes pays (1 ou 2) à afficher pour ces textes (titre, texte de miniature, description…). force : code imposé. */
export function paysDe(textes, force = "") {
  const f = String(force || "").toLowerCase();
  if (f && f !== "gcc" && existsSync(path.join(DIR, `${f}.svg`))) return [f];
  const n = norm([].concat(textes).filter(Boolean).join(" \n "));
  const compte = (kws) => [...new Set(kws.map((k) => norm(k).trim()))].reduce((s, kk) =>
    s + (n.match(new RegExp(`(?<= )(?:[وبلفك]?(?:ال)?)?${kk.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?= )`, "gu")) || []).length, 0);
  // pays du Golfe d'abord (« عمان » seul peut être Amman : il ne compte que confirmé par un autre mot omanais)
  let hits = CODES.map((c) => [c, compte(COUNTRIES[c].kw.filter((k) => c !== "om" || norm(k).trim() !== "عمان"))]).filter((x) => x[1]);
  const om = hits.find((x) => x[0] === "om");
  if (om) om[1] += compte(["عمان"]);
  else if (compte(["عمان"]) && !compte(AUTRES.jo)) hits.push(["om", compte(["عمان"])]);   // chaîne du Golfe : « عمان » = Oman sauf contexte jordanien
  if (!hits.length) hits = Object.entries(AUTRES).map(([c, kw]) => [c, compte(kw)]).filter((x) => x[1]);   // sinon les voisins
  hits.sort((a, b) => b[1] - a[1]);
  if (!hits.length) return [];
  // deuxième drapeau seulement si le second pays pèse presque autant que le premier (vidéo sur deux pays)
  return hits[1] && hits[1][1] >= hits[0][1] * 0.6 ? [hits[0][0], hits[1][0]] : [hits[0][0]];
}

/** Bloc HTML des drapeaux (coin haut, côté donné). Vide si aucun pays. */
export function htmlDrapeaux(codes, { cote = "left", haut = 28, largeur = 200 } = {}) {
  const ok = (codes || []).filter((c) => existsSync(path.join(DIR, `${c}.svg`)));
  if (!ok.length) return "";
  const h = Math.round(largeur * 0.75);
  return `<div style="position:absolute;top:${haut}px;${cote}:28px;display:flex;gap:16px;z-index:20">${ok.map((c) =>
    `<img src="${pathToFileURL(path.join(DIR, `${c}.svg`)).href}" style="width:${largeur}px;height:${h}px;border-radius:10px;` +
    `box-shadow:0 8px 24px rgba(0,0,0,.75),0 0 0 4px rgba(255,255,255,.9)">`).join("")}</div>`;
}
