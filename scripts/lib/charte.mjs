// CONTRÔLE CHARTE (28/12/2026) — même contrôle que OSINT-teleprompter- src/charte.py, sans IA : répare la feuille de route,
// signale le reste en gros dans le run et dans controle-charte.md. Jamais bloquant. Ne juge pas le ton.
import { writeFileSync, appendFileSync } from "node:fs";
import { defauts as defauts90s } from "./ouverture.mjs";
const CIT = /«[^»]*»|“[^”]*”|"[^"\n]*"/g;
export const ROUTE = /(voilà la route|feuille de route|au programme|voilà le programme|voilà ce qui vous attend)/i;
const b = (re) => new RegExp(`(?<![\\p{L}])(?:${re})(?![\\p{L}])`, "giu");
const JT = b("par ailleurs|en effet|toutefois|néanmoins|cependant|force est de constater|il convient de|tandis que|selon");
const NOUS = b("nous|notre|nos");
const NE = /(?<![\p{L}])(?:ne\s|n['’](?!importe|empêche|est-ce))(?=[a-zàâéèêîôû])/gu;

/** Ouverture avec la feuille de route (5 titres max) si elle n'est pas déjà annoncée. */
export function feuilleDeRoute(ouverture, titres) {
  const T = titres.map((t) => String(t || "").replace(/[\s.…?!]+$/, "")).filter(Boolean);
  if (T.length < 3 || ROUTE.test(ouverture)) return ouverture;
  const rangs = ["D'abord", "Ensuite", "Après ça", "Puis", "Et là"];
  return `${ouverture.trim()} Voilà la route de ce soir. ${T.slice(0, 5).map((t, i) => `${rangs[i]} : ${t}.`).join(" ")}${T.length > 5 ? " Et c'est pas fini." : ""}`;
}

/** Liste des manquements d'un prompteur FR. */
export function verifier(prompteur, dossier = "") {
  const corps = String(prompteur).split("————————————")[0];
  const lignes = corps.split("\n");
  const debut = Math.max(0, lignes.findIndex((l) => l.startsWith("▶")));      // le titre daté au-dessus n'est pas lu
  const lu = lignes.slice(debut).filter((l) => l.trim() && !l.trimStart().startsWith("▶")).join("\n");
  const hors = lu.replace(CIT, " ");
  const n = (re) => (hors.match(re) || []).length;
  const ko = [];
  if (n(NOUS)) ko.push(`« nous / notre / nos » : ${n(NOUS)} fois`);
  if (n(NE)) ko.push(`négation avec « ne » : ${n(NE)} fois`);
  const jt = [...new Set((hors.match(JT) || []).map((x) => x.toLowerCase()))];
  if (jt.length) ko.push(`phrases de journal télé : ${jt.join(", ")}`);
  if (!new RegExp(CIT.source).test(lu.slice(0, 600))) ko.push("pas de citation choc à l'ouverture");
  ko.push(...defauts90s(lu).map((x) => `90 premières secondes : ${x}`));
  if (!ROUTE.test(lu.slice(0, 12000)))      // la route vient après le dossier 1 (règle des 90 premières secondes)
    ko.push("feuille de route pas annoncée");
  const s = corps.split("▶ 📊").length - 1;
  if (s !== 1) ko.push(`${s} sondage(s) au lieu d'un seul`);
  if (!corps.includes("▶ 🎬")) ko.push("aucun passage 🎬 Short marqué");
  const titre = `CONTRÔLE CHARTE : ${ko.length ? `${ko.length} point(s) à corriger ❌` : "tout est conforme ✅"}`;
  console.log(`  ${titre}`);
  for (const k of ko) console.log(`::warning title=CHARTE::${k}`);
  const bloc = `### ${titre}\n${ko.map((k) => `- ${k}\n`).join("")}`;
  try {
    if (dossier) writeFileSync(`${dossier}/controle-charte.md`, bloc);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n${bloc}`);
  } catch {}
  return ko;
}
