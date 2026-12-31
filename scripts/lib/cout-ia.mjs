// scripts/lib/cout-ia.mjs — COMPTEUR DE JETONS ET DE COÛT de chaque run (aucun appel en plus, rien ne change au fonctionnement).
// Chaque réponse des IA (Gemini, Groq, Cerebras, NVIDIA, Cohere, OVHcloud, Cloudflare, OpenRouter, Claude) est comptée :
// jetons lus / écrits par fournisseur et par modèle. À la fin du script, un tableau est ajouté au résumé du run :
//   - ce que le run a COÛTÉ (0 € tant que tout est gratuit ; Gemini compté au tarif payant seulement si GEMINI_PAYANT=1) ;
//   - ce qu'il AURAIT coûté si tout passait par Gemini payant (2.5 Flash et 3.5 Flash) → pour décider de la facturation.
// Fichier facultatif : COUT_IA_JSON=chemin → le détail en JSON (pour le futur tableau de bord coûts / revenus).
import { appendFileSync, writeFileSync, existsSync, readFileSync } from "fs";

// tarifs Gemini payants, $ par million de jetons (ai.google.dev/gemini-api/docs/pricing, 04/12/2026) — sortie = réflexion comprise
export const TARIFS = {
  "gemini-3.5-flash": [1.5, 9], "gemini-3-flash": [0.5, 3], "gemini-3.1-flash-lite": [0.25, 1.5],
  // tarifs Google (API Gemini) relevés le 23/12/2026 : 3.6 / 3.7 / 3.8 Flash 0,75 $ / 3,75 $ (prix d'introduction jusqu'au
  // 31/12/2026, ensuite HAUSSES ci-dessous)
  "gemini-3.6-flash": [0.75, 3.75], "gemini-3.7-flash": [0.75, 3.75], "gemini-3.8-flash": [0.75, 3.75],
  "gemini-3.5-flash-lite": [0.3, 2.5], "gemini-3.8-flash-tts": [0.5, 9], "gemini-3.8-flash-lite-tts": [0.5, 6],
  "gemini-2.5-flash-lite": [0.1, 0.4], "gemini-2.5-flash": [0.3, 2.5],
  // images (miniatures) : ~1 300 jetons de sortie par image → ~0,04 $ (Flash image), ~0,13 $ (3 Pro image)
  "gemini-2.5-flash-image": [0.3, 30], "gemini-3-pro-image": [2, 120], "gemini-3.1-flash-image": [0.5, 60],
};
// Fin des prix de lancement (page des prix Google, relevée le 31/12/2026) : ces modèles DOUBLENT le 1er janvier 2027, tout seuls ici aussi.
// Un run garde le prix du jour où il a tourné (le tableau de bord additionne les coûts enregistrés : décembre n'est pas recalculé).
export const HAUSSES = [["2027-01-01", { "gemini-3.6-flash": [1.5, 7.5], "gemini-3.7-flash": [1.5, 7.5], "gemini-3.8-flash": [1.5, 7.5],
  "gemini-3.8-flash-tts": [1, 18], "gemini-3.8-flash-lite-tts": [1, 12] }]];
// jour de facturation de Google : heure du Pacifique
export const tarifs = (jour = new Date(Date.now() - 8 * 3600e3).toISOString().slice(0, 10)) =>
  Object.assign({}, TARIFS, ...HAUSSES.filter(([d]) => jour >= d).map(([, p]) => p));
export const tarif = (m, jour) => { const t = tarifs(jour); const k = Object.keys(t).sort((a, b) => b.length - a.length).find((k) => String(m).startsWith(k)); return k ? t[k] : t["gemini-3.5-flash"]; };
const HOTES = [["generativelanguage.googleapis.com", "Gemini"], ["api.groq.com", "Groq"], ["api.cerebras.ai", "Cerebras"],
  ["integrate.api.nvidia.com", "NVIDIA"], ["api.cohere.ai", "Cohere"], ["kepler.ai.cloud.ovh.net", "OVHcloud"], ["api.cloudflare.com", "Cloudflare"],
  ["openrouter.ai", "OpenRouter"], ["api.anthropic.com", "Claude"], ["api.mistral.ai", "Mistral"], ["ollama.com", "Ollama"]];
export const USAGE = new Map();          // "Fournisseur|modèle" → { appels, lus, ecrits }
const enCours = new Set();

function noter(fourn, modele, lus, ecrits, pensees = 0) {
  if (!lus && !ecrits) return;
  const k = `${fourn}|${modele || "?"}`;
  const u = USAGE.get(k) || { appels: 0, lus: 0, ecrits: 0, pensees: 0 };
  u.appels++; u.lus += Number(lus) || 0; u.ecrits += Number(ecrits) || 0; u.pensees += Number(pensees) || 0;
  USAGE.set(k, u);
}

function lire(fourn, url, corps, d) {
  let modele = "";
  try { modele = JSON.parse(corps || "{}").model || ""; } catch {}
  if (fourn === "Gemini") {
    modele = (String(url).match(/models\/([^:/?]+)/) || [])[1] || modele;
    // alias « gemini-flash-latest » : Google renvoie le VRAI modèle (modelVersion) → coût au bon tarif (23/12/2026 :
    // l'alias était compté au tarif 3.5 Flash, le plus cher, alors qu'il pointe vers un autre Flash)
    if (/latest/.test(modele) && d.modelVersion) modele = String(d.modelVersion).replace(/^models\//, "");
    const m = d.usageMetadata || {};
    // « écrits » = tout ce que Google facture en sortie (texte + réflexion) ; « pensées » = la part réflexion, affichée à part
    return noter(fourn, modele, m.promptTokenCount, (m.candidatesTokenCount || 0) + (m.thoughtsTokenCount || 0), m.thoughtsTokenCount || 0);
  }
  if (fourn === "Cloudflare") modele = (String(url).match(/\/ai\/run\/(.+)$/) || [])[1] || modele;
  const u = d.usage || d.result?.usage || {};
  noter(fourn, modele, u.prompt_tokens ?? u.input_tokens, u.completion_tokens ?? u.output_tokens);
}

let installe = false;
export function installerCompteur() {
  if (installe || typeof globalThis.fetch !== "function") return;
  installe = true;
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    const res = await orig(url, opts);
    try {
      const u = String(url?.url || url);
      const h = HOTES.find(([x]) => u.includes(x));
      if (h && res.ok && String(opts.method || "GET").toUpperCase() === "POST" && typeof opts.body === "string"
          && /json/.test(res.headers.get("content-type") || "")) {
        const p = res.clone().json().then((d) => lire(h[1], u, opts.body, d)).catch(() => {}).finally(() => enCours.delete(p));
        enCours.add(p);
      }
    } catch {}
    return res;
  };
  process.on("exit", rapport);
}

const usd = (x) => (x < 0.01 ? x.toFixed(4) : x.toFixed(2));
export function bilan() {
  const lignes = [...USAGE].map(([k, u]) => { const [fourn, modele] = k.split("|"); return { fourn, modele, ...u }; }).sort((a, b) => b.lus - a.lus);
  const tot = lignes.reduce((s, x) => ({ appels: s.appels + x.appels, lus: s.lus + x.lus, ecrits: s.ecrits + x.ecrits, pensees: s.pensees + (x.pensees || 0) }), { appels: 0, lus: 0, ecrits: 0, pensees: 0 });
  const payant = process.env.GEMINI_PAYANT === "1";
  const reel = lignes.filter((x) => x.fourn === "Gemini" && payant).reduce((s, x) => { const [a, b] = tarif(x.modele); return s + (x.lus * a + x.ecrits * b) / 1e6; }, 0)
    + lignes.filter((x) => x.fourn === "Claude").reduce((s, x) => s + (x.lus * 3 + x.ecrits * 15) / 1e6, 0);
  const si = (m) => { const [a, b] = TARIFS[m]; return (tot.lus * a + tot.ecrits * b) / 1e6; };
  return { lignes, tot, reel, si25: si("gemini-2.5-flash"), si35: si("gemini-3.5-flash"), payant };
}

function rapport() {
  if (!USAGE.size) return;
  const b = bilan(), script = (process.argv[1] || "").split("/").slice(-2).join("/");
  const nb = (v) => (v || 0).toLocaleString("fr-FR");
  const seuil = Number(process.env.COUT_ALERTE_USD || 1);
  const alerte = b.payant && b.reel > seuil;
  const md = [`### 💶 Coût IA — ${script}`, "", "| Fournisseur | Modèle | Appels | Jetons lus | Jetons écrits (facturés) | dont réflexion |", "|---|---|---:|---:|---:|---:|",
    ...b.lignes.map((x) => `| ${x.fourn} | ${x.modele} | ${x.appels} | ${nb(x.lus)} | ${nb(x.ecrits)} | ${nb(x.pensees)} |`),
    `| **Total** | | **${b.tot.appels}** | **${nb(b.tot.lus)}** | **${nb(b.tot.ecrits)}** | **${nb(b.tot.pensees)}** |`, "",
    ...(alerte ? [`> ⚠️ **Run coûteux : ${usd(b.reel)} $ (seuil ${seuil} $).** Le run continue (qualité d'abord) ; regarde la colonne « réflexion » pour voir où part l'argent.`, ""] : []),
    `- **Coût réel de ce run : ${usd(b.reel)} $**${b.payant ? " (Gemini au tarif payant)" : " (tout gratuit)"}`,
    `- Si tout passait par Gemini payant : **${usd(b.si25)} $** en 2.5 Flash, ${usd(b.si35)} $ en 3.5 Flash`, ""].join("\n");
  if (alerte) console.log(`::warning::Run coûteux : ${usd(b.reel)} $ d'IA (seuil ${seuil} $) — le run continue`);
  console.log(md.replace(/\*\*/g, ""));
  try { if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n"); } catch {}
  try {
    const f = process.env.COUT_IA_JSON;
    if (f) {
      const avant = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : { runs: [] };
      avant.runs.push({ script, date: new Date().toISOString(), ...b });
      writeFileSync(f, JSON.stringify(avant, null, 1));
    }
  } catch {}
}
