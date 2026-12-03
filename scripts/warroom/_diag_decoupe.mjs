// DIAG TEMPORAIRE (branche decoupe-live uniquement) : un appel IA « monteur » sur le dernier prompteur publié
import { readFileSync, writeFileSync } from "fs";
import { providers, parseJson } from "../lib/llm.mjs";
import { choisir, marquer, lignesPrompteur } from "./decoupe.mjs";
import { blocDossier } from "./ecrans-dossier.mjs";
const golfe = process.env.GOLFE === "1";
const L = readFileSync("p.txt", "utf8").split("\n");
const D = []; let cur = null;
for (const l of L) {
  if (/^▶ DOSSIER \d+ · \d+\/\d+ · /.test(l)) { cur = { titre: "", texte: [] }; D.push(cur); continue; }
  if (/^▶ (CLÔTURE|OUVERTURE)/.test(l)) { cur = null; continue; }
  if (!cur || /^▶/.test(l) || !l.trim()) continue;
  if (!cur.titre && /^«/.test(l)) { cur.titre = l.replace(/[«»]/g, "").trim(); continue; }
  if (/^(Vous arrivez|Pour ceux qui|Je le redis|Vous venez|وصلتم|لمن وصل|أعيد لمن|باختصار لمن)/.test(l)) continue;
  cur.texte.push(l.trim());
}
const dossiers = D.map((d) => ({ titre: d.titre, texte: d.texte.join(" ") }));
console.log(`${dossiers.length} dossiers lus`);
async function ia(sys, user, o) {
  for (const [nom, fn] of providers()) {
    try { const j = parseJson(await fn(sys, user, { json: true, fort: true, ...o })); if (j) { console.log("IA :", nom); return j; } }
    catch (e) { console.log(nom, String(e.message).slice(0, 120)); }
  }
  throw new Error("aucune IA");
}
const t0 = Date.now();
const ch = await choisir(dossiers, { ia, golfe, chaine: golfe ? "Gulf Think-Tank" : "Le Journal du NON", log: console.log });
console.log(`choix en ${((Date.now() - t0) / 1000).toFixed(0)} s`);
const out = marquer(dossiers, ch);
console.log(JSON.stringify(out, null, 1));
let e = 1; const P = [];
dossiers.forEach((d, i) => { const b = blocDossier({ i: i + 1, total: dossiers.length, categorie: "X", titre: d.titre, texte: d.texte, faits: [], t0: 0, wpm: 150, ecran0: e, golfe, mmss: () => "0:00" }); e = b.prochain; P.push(...b.lignes.map((l) => lignesPrompteur(l, golfe))); });
writeFileSync("prompteur-marque.txt", P.join("\n"));
console.log(P.join("\n").slice(0, 6000));
