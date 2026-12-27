// 🖥️ ÉCRANS WAR ROOM POUR UN SCRIPT OSINT (23/12/2026) — le live OSINT (chaîne FR ou Gulf Think-Tank sans visage) a ses
// écrans OBS synchronisés au prompteur, comme une War Room, SANS toucher au texte lu ni à l'après-live :
//   • prompteur-ecrans.txt = le script OSINT MOT POUR MOT, avec seulement des lignes « ▶ OUVERTURE / ▶ DOSSIER n / ▶ CLÔTURE »
//     (l'appli Prompteur ne les lit pas : elles changent l'écran OBS) — un écran par chapitre (+ un « suite » toutes les ~5 min dans un long chapitre) ;
//   • output/warroom/warroom.json → rendu par scripts/warroom/clips.mjs (wr-00 … wr-NN, wr-fin) ;
//   • le découpage après le live reste celui d'OSINT (decoupe.json) : ce paquet n'en contient AUCUN (jamais de doublon).
// Le contenu des écrans (titre court, chiffre clé, faits, lieu, sources) est extrait par l'IA du texte de chaque chapitre,
// dans la langue du script, sans rien inventer. Usage : node scripts/osint-ecrans/preparer.mjs <dossier OSINT>
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import path from "path";
import { focusPour } from "../warroom/ecrans-dossier.mjs";
import { providers, parseJson } from "../lib/llm.mjs";

const DIR = process.argv[2];
if (!DIR || !existsSync(path.join(DIR, "script_teleprompter.txt"))) { console.log("::error::dossier OSINT introuvable (script_teleprompter.txt)"); process.exit(1); }
const brut = readFileSync(path.join(DIR, "script_teleprompter.txt"), "utf8");
const SEP = "————————————";
const lu = brut.split(SEP)[0], sources = brut.includes(SEP) ? SEP + brut.split(SEP).slice(1).join(SEP) : "";
const dec = existsSync(path.join(DIR, "decoupe.json")) ? JSON.parse(readFileSync(path.join(DIR, "decoupe.json"), "utf8")) : {};
const AR = String(dec.lang || "").startsWith("ar") || (lu.match(/[\u0600-\u06FF]/g) || []).length > lu.length * 0.3;
const L = lu.split("\n");
const mots = (t) => String(t).split(/\s+/).filter(Boolean).length;
// (27/12/2026) MOINS D'ÉCRANS : un écran par chapitre, et un écran « (suite) » seulement toutes les ~5 min dans un long chapitre
// (avant : toutes les ~80 s → plus de 40 écrans pour un live de 55 min, longs à fabriquer, sans valeur ajoutée). Réglable :
// OSINT_ECRAN_S (secondes, 120 à 900).
const ECRAN_S = Math.min(900, Math.max(120, Number(process.env.OSINT_ECRAN_S) || 300));
const WPM = AR ? 120 : 140, CIBLE = Math.round(WPM * ECRAN_S / 60);
const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const norm = (s) => String(s).replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();

// 1) chapitres → ligne de début (premiers mots du chapitre retrouvés ; on remonte sur un « ▶ 🎬 / 📼 » juste avant)
const FIXES = { "je relie les points": AR ? "ربط النقاط" : "Je relie les points", conclusion: AR ? "الخلاصة" : "Conclusion", "le mot de la fin": AR ? "الكلمة الأخيرة" : "Le mot de la fin" };
const chap = [];
for (const c of dec.chapitres || []) {
  const cle = norm(c.debut).split(" ").slice(0, 6).join(" ");
  if (!cle) continue;
  let i = L.findIndex((l, k) => k > (chap.at(-1)?.ligne ?? -1) && norm(l).includes(cle));
  if (i < 0) continue;
  while (i > 0 && /^▶ (🎬|📼)/.test(L[i - 1])) i--;
  const titre = AR && !/[\u0600-\u06FF]/.test(c.titre) ? FIXES[String(c.titre).toLowerCase().trim()] || "" : c.titre;
  if (titre) chap.push({ titre, ligne: i });
}
if (chap.length < 2) { console.log("::error::chapitres du script introuvables (decoupe.json sans « chapitres » ?) : écrans non préparés"); process.exit(1); }
for (let k = 0; k < chap.length; k++) chap[k].texte = L.slice(chap[k].ligne, k + 1 < chap.length ? chap[k + 1].ligne : L.length)
  .filter((l) => !l.startsWith("▶")).join(" ").replace(/\s+/g, " ").trim();
console.log(`Chapitres : ${chap.length} — ${chap.map((c) => c.titre).join(" | ")}`);

// 2) contenu des écrans, par l'IA (un seul appel), dans la langue du script, sans rien inventer
const CATS = ["GUERRE", "POLITIQUE", "SCANDALE", "GÉOPOLITIQUE", "RÉVÉLATION", "CORRUPTION", "CATASTROPHE", "ACCIDENT", "FAIT DIVERS", "CYBER"];
const CAT_AR = { GUERRE: "حرب", POLITIQUE: "سياسة", SCANDALE: "فضيحة", "GÉOPOLITIQUE": "جيوسياسة", "RÉVÉLATION": "كشف", CORRUPTION: "فساد",
  CATASTROPHE: "كارثة", ACCIDENT: "حادث", "FAIT DIVERS": "حوادث", CYBER: "سيبراني" };
const sys = `Tu prépares les ÉCRANS d'un live d'actualité (style salle de commandement). Réponds en JSON valide, en ${AR ? "arabe" : "français"}.`;
const user = `Pour CHAQUE chapitre ci-dessous (même ordre, même nombre), extrais du texte UNIQUEMENT (aucune information ajoutée) :
- "titre" : titre d'écran percutant, 3 à 7 mots (au plus 55 caractères) ;
- "categorie" : une valeur parmi ${CATS.join(", ")} ;
- "lieu" : pays · ville ou région (court) ;
- "chiffre" : {"valeur": "le chiffre le plus choquant du chapitre, tel qu'écrit (court)", "libelle": "ce qu'il mesure, 4 à 9 mots"} ;
- "faits" : 4 à 6 faits courts (au plus 55 caractères chacun), datés quand le texte donne la date, dans l'ordre du récit ;
- "sources" : 0 à 3 médias ou institutions CITÉS dans ce chapitre (noms courts${AR ? ", en lettres arabes" : ""}).
Lisibilité sur téléphone : phrases nominales courtes, jamais de phrase complète longue. Rien de religieux ni d'attaque personnelle.
Réponds : {"chapitres": [{"titre": "…", "categorie": "…", "lieu": "…", "chiffre": {"valeur": "…", "libelle": "…"}, "faits": ["…"], "sources": ["…"]}]}

${chap.map((c, k) => `=== CHAPITRE ${k + 1} : ${c.titre}\n${c.texte.slice(0, 6000)}`).join("\n\n")}`;
let J = null;
for (const [nom, fn] of providers()) {
  try { J = parseJson(await fn(sys, user, { json: true, temperature: 0.2, timeoutMs: 240000 })); if (J?.chapitres?.length) break; }
  catch (e) { console.log(`  ${nom} : ${String(e.message).slice(0, 100)}`); }
}
const court = (s, n = 60) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s; };
const D = chap.map((c, k) => {
  const x = (J?.chapitres || [])[k] || {};
  const cat = CATS.includes(x.categorie) ? x.categorie : "GÉOPOLITIQUE";
  return { titre: court(x.titre || c.titre, 60), categorie: AR ? CAT_AR[cat] : cat, lieu: court(x.lieu, 40),
    chiffre: x.chiffre?.valeur ? { valeur: court(x.chiffre.valeur, 16), libelle: court(x.chiffre.libelle, 60) } : null,
    faits: (x.faits || []).map((f) => court(f, 60)).filter(Boolean).slice(0, 6), sources: (x.sources || []).map((s) => court(s, 30)).slice(0, 3) };
});
if (!J) console.log("::warning::IA indisponible : écrans avec les seuls titres des chapitres (pas de chiffres ni de faits)");

// 3) prompteur : texte OSINT intact + lignes ▶ (un écran par chapitre, « suite » toutes les ~5 min, coupé entre deux phrases si un paragraphe est long)
const debut = new Map(chap.map((c, k) => [c.ligne, k]));
const iFin = (() => { const k = L.findLastIndex((l, i) => i > chap.at(-1).ligne && l.trim() && !l.startsWith("▶")); return k; })();
const out = [AR ? "▶ OUVERTURE · الافتتاح" : "▶ OUVERTURE", ""];
const ecransDe = D.map(() => []);
let t = 0, ecran = 1, depuis = 0, di = -1;
const marque = (suite) => { out.push(`▶ DOSSIER ${ecran} · ${di + 1}/${D.length}${suite ? (AR ? " (تابع)" : " (suite)") : ` · ${D[di].categorie}`} · ${mmss(t)}`); ecransDe[di].push(ecran++); depuis = 0; };
for (let i = 0; i < L.length; i++) {
  if (i === iFin) { out.push("", `▶ CLÔTURE${AR ? " · الختام" : ""} · ${mmss(t)}`, ""); di = -2; }
  if (debut.has(i) && di !== -2) { di = debut.get(i); marque(false); out.push(""); }
  const l = L[i], actif = di >= 0 && !l.startsWith("▶");
  const phr = actif && mots(l) > CIBLE ? l.split(/(?<=[.!?؟…])\s+/) : [l];
  let cur = [];
  for (const p of phr) {
    if (actif && cur.length && depuis + mots(cur.join(" ")) + mots(p) > CIBLE * 1.15) { out.push(cur.join(" ")); depuis += mots(cur.join(" ")); t += mots(cur.join(" ")) / WPM * 60; cur = []; marque(true); }
    cur.push(p);
  }
  const reste = cur.join(" ");
  out.push(reste);
  if (!l.startsWith("▶")) { depuis += mots(reste); t += mots(reste) / WPM * 60; }
  if (actif && depuis >= CIBLE && i + 1 < L.length && !debut.has(i + 1) && i + 1 !== iFin && L[i + 1].trim() && !L[i + 1].startsWith("▶")) marque(true);
}
let prompteur = out.join("\n");
if (AR) prompteur = prompteur.replace(/Gulf think[- ]tank/gi, "غلف ثينك تانك");     // jamais de lettres latines à lire en arabe
writeFileSync(path.join(DIR, "prompteur-ecrans.txt"), prompteur + (sources ? "\n" + sources : ""));

// 4) plan des écrans pour clips.mjs
const segs = [{ type: "ouverture" }, ...D.map((d, k) => ({ type: "dossier", n: k + 1, ...d, chiffre: d.chiffre || undefined,
  sources: d.sources.map((n) => ({ nom: n })), ecrans: ecransDe[k].map((e, p) => ({ ecran: e, focus: focusPour(p, d.faits.length) })) })), { type: "cloture" }];
mkdirSync("output/warroom", { recursive: true });
writeFileSync("output/warroom/warroom.json", JSON.stringify({ lang: AR ? "ar" : "fr", segments: segs }, null, 1));
console.log(`Écrans : ${ecran - 1} (+ ouverture et clôture) · durée lue ≈ ${mmss(t)} · ${AR ? "arabe" : "français"}`);
