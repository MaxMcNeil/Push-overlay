// scripts/lib/llm.mjs — appels aux IA en ligne avec PLUSIEURS clés et repli automatique.
//
// Clés acceptées (secrets GitHub) — une ou plusieurs, séparées par virgule, espace ou retour à la ligne :
//   GEMINI_API_KEYS ou GEMINI_API_KEY   (Google AI Studio, gratuit ; 1 clé = 1 projet Google pour avoir 1 quota par clé)
//   GROQ_API_KEYS   ou GROQ_API_KEY     (console.groq.com, gratuit)
//   CEREBRAS_API_KEY                    (cloud.cerebras.ai : ESSAI seulement, ~5 $ de crédit pour 30 jours, sans carte) — facultatif
//   NVIDIA_API_KEY                      (build.nvidia.com, gratuit : grands modèles — Kimi Pro, Nemotron Ultra… — 40 req/min ; clé valable 12 mois)
//   ANTHROPIC_API_KEY                   (payant, optionnel)
// Stratégie : pour chaque modèle Gemini (du meilleur au plus léger), on essaie chaque clé ; une clé saturée (429)
// ou refusée (400/403, et confirmée invalide par une vérification chez Google) est mise de côté et on passe à la suivante, sans longues pauses inutiles.
// Les clés n'apparaissent jamais dans les logs (seulement « clé 2/5 »).

import { SANS_TABOU, SANS_FILTRE } from "./sans-tabou.mjs";
import { appendFileSync } from "fs";
import { installerCompteur } from "./cout-ia.mjs";
import { avecMemoire } from "./memoire-ia.mjs";
installerCompteur();     // jetons et coût de chaque run, dans le résumé (rien ne change au fonctionnement)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// pause « avec jitter » : +0 à 25 % au hasard, pour que des appels en parallèle ne réessaient pas tous à la même seconde
const jitter = (ms) => sleep(ms + Math.random() * ms * 0.25);
const GEMINI_BASE = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";
const GROQ_BASE = process.env.GROQ_BASE_URL || "https://api.groq.com";

// RÉPONSE COUPÉE (limite de longueur atteinte) : on ne redemande JAMAIS tout. On renvoie au modèle ce qu'il a déjà écrit
// et on lui demande UNIQUEMENT LA SUITE, puis on recolle (sans doublon au point de jonction). Vaut pour tous les modèles.
const SUITE = "Ta réponse précédente a été coupée par la limite de longueur. Écris UNIQUEMENT la suite, en reprenant exactement au caractère où elle s'arrête : ne répète rien, n'ajoute ni introduction, ni explication, ni balise de code.";
export function jonction(a, b) {
  b = String(b || "").replace(/^\s*```(?:json)?\s*/i, "");
  const max = Math.min(400, a.length, b.length);
  for (let k = max; k >= 6; k--) if (a.endsWith(b.slice(0, k))) return a + b.slice(k);   // le modèle a répété la fin : retirée
  return a + b;
}
const MAX_SUITES = 4;

export function keysOf(...names) {
  const all = names.flatMap((n) => String(process.env[n] || "").split(/[\s,;]+/)).map((k) => k.trim()).filter(Boolean);
  return [...new Set(all)];
}
// MODE CLÉ PAYANTE : si le secret GEMINI_PAYANTE existe, TOUS les appels IA passent par cette seule clé Gemini (facturée).
// Les clés gratuites (Gemini, Groq, Mistral, NVIDIA, Cohere, Cloudflare, OpenRouter, OVH…) ne sont PAS utilisées, mais restent
// configurées : pour revenir au gratuit, supprime le secret GEMINI_PAYANTE ou mets la variable IA_MODE = gratuit.
// Si Google REFUSE la clé payante (facturation coupée, clé supprimée…), le run repasse tout seul sur les API gratuites et le dit.
const payanteKeys = () => keysOf("GEMINI_PAYANTE");
let payanteMorte = false;
export const modePayant = () => payanteKeys().length > 0 && !payanteMorte && String(process.env.IA_MODE || "").toLowerCase() !== "gratuit";
if (modePayant()) {
  process.env.GEMINI_PAYANT = "1";                     // compteur de coût : Gemini compté au tarif payant
  console.log("IA : clé Gemini PAYANTE uniquement (API gratuites en réserve, non utilisées)");
}
function gratuitBloque(nom) {
  if (modePayant()) throw new Error(`${nom} : non utilisé (mode clé Gemini payante uniquement)`);
}
function payanteRefusee(detail) {
  // 🛑 règle : jamais de résultat de repli médiocre publié. Crédits épuisés / clé refusée → arrêt net du workflow.
  // Repli gratuit volontaire : variable REPLI_GRATUIT = oui (ou FACELESS_SANS_IA = oui pour le faceless).
  if (!/^oui$/i.test(process.env.REPLI_GRATUIT || process.env.FACELESS_SANS_IA || "")) {
    const msg = "IA payante indisponible (crédits Gemini épuisés ou clé refusée) : workflow ARRÊTÉ, rien n'est publié. Recharge https://aistudio.google.com/projects puis relance.";
    try { if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n### 🛑 ${msg}\n`); } catch {}
    console.log(`::error::${msg} (${String(detail).slice(0, 160)})`);
    process.exit(1);
  }
  if (payanteMorte) return;
  payanteMorte = true; process.env.GEMINI_PAYANT = "0";
  modelCache.clear(); health.good = null; health.cool.clear();
  try { if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, "\n### ⚠️ Clé Gemini PAYANTE refusée par Google : ce lancement a tourné sur les API GRATUITES. Vérifie la facturation (console Google Cloud) ou le secret GEMINI_PAYANTE.\n"); } catch {}
  console.log(`::warning::Clé Gemini PAYANTE refusée par Google (${String(detail).slice(0, 160)}) → ce run repasse sur les API GRATUITES. Vérifie la facturation ou le secret GEMINI_PAYANTE.`);
}
export const geminiKeys = () => (modePayant() ? payanteKeys() : keysOf("GEMINI_API_KEYS", "GEMINI_API_KEY", "GEMINI_API_KEYS_PLUS"));
export const groqKeys = () => keysOf("GROQ_API_KEYS", "GROQ_API_KEY", "GROQ_API_KEYS_PLUS");
const cfOk = () => !!(process.env.CLOUDFLARE_AI_TOKEN && process.env.CLOUDFLARE_ACCOUNT_ID);
const orOk = () => !!process.env.OPENROUTER_API_KEY;
// MÊME MODÈLE que Groq (gpt-oss-120b) chez d'autres hébergeurs gratuits : même qualité, quota en plus. Jamais de repli
// vers un modèle plus faible ici. Absent / épuisé / en panne → simplement sauté (le relais passe au suivant).
const COMPAT = {
  cerebras: { cle: "CEREBRAS_API_KEY", base: "https://api.cerebras.ai/v1", model: process.env.CEREBRAS_MODEL || "gpt-oss-120b", nom: "Cerebras" },
  // NVIDIA retire / ajoute des modèles souvent (gpt-oss-120b retiré fin 2026) : la liste de GRANDS modèles est essayée dans l'ordre,
  // seuls ceux que NVIDIA propose encore sont gardés (lu une fois par run sur /v1/models)
  nvidia: { cle: "NVIDIA_API_KEY", base: "https://integrate.api.nvidia.com/v1", nom: "NVIDIA",
    models: (process.env.NVIDIA_MODEL ? [process.env.NVIDIA_MODEL] : []).concat(["openai/gpt-oss-120b", "moonshotai/kimi-k3.1-pro",
      "nvidia/nemotron-3-ultra-550b-a55b", "mistralai/mistral-large-4-1t-a52b"]),
    famille: /gpt-oss-120b|kimi-k\d.*pro|nemotron-\d+(\.\d+)?-ultra|mistral-large|deepseek-v\d|qwen3.*235b/i },
  // MISTRAL (offre gratuite « Experiment », sans carte) : Large puis Medium, très bons en français
  mistral: { cle: "MISTRAL_API_KEY", base: "https://api.mistral.ai/v1", nom: "Mistral",
    models: ["mistral-large-latest", "mistral-medium-latest"], famille: /^mistral-(large|medium)-(latest|\d{4})$/ },
  // COHERE (clé gratuite « Trial », ~1000 appels / mois) : Command A, très bon en arabe
  cohere: { cle: "COHERE_API_KEY", base: "https://api.cohere.ai/compatibility/v1", nom: "Cohere",
    models: ["command-a-plus-05-2026", "command-a-03-2025"], famille: /^command-a(-plus)?-\d{2}-\d{4}$/, sansJson: true },
  // OVHCLOUD AI Endpoints : SANS AUCUN COMPTE (2 requêtes / min par modèle) → roue de secours ; clé facultative OVH_AI_TOKEN
  ovh: { cle: "OVH_AI_TOKEN", anonyme: true, base: "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1", nom: "OVHcloud",
    models: ["gpt-oss-120b", "Qwen3.5-397B-A17B", "Meta-Llama-3_3-70B-Instruct"], famille: /gpt-oss-120b|qwen3.*(235|397)b|llama-3_3-70b/i },
};
const compatOk = (k) => !!(process.env[COMPAT[k].cle] || COMPAT[k].anonyme);
const authCompat = (P) => (process.env[P.cle] ? { authorization: `Bearer ${process.env[P.cle]}` } : {});
// QUALITÉ : ctx.fort = true (écriture des scripts) → seulement des GRANDS modèles. Jamais de petit modèle de repli (lite, 7-30 B…) :
// s'ils sont tous saturés, l'appel échoue et le workflow le DIT (relance plus tard) au lieu de livrer un texte médiocre.
const FAIBLE = /lite|nano|gemma|flash-8b|allam|-[1-9]b\b|-[1-3]\db\b|gpt-oss-20b|scout|instant|(?:^|[-/_])mini\b|small|tiny|guard/i;
export const modeleFort = (m) => !FAIBLE.test(String(m));
export const hasAnyLLM = () => geminiKeys().length + groqKeys().length + (cfOk() ? 1 : 0) + (orOk() ? 1 : 0) + ["cerebras", "nvidia", "mistral", "cohere", "ovh"].filter(compatOk).length + (process.env.ANTHROPIC_API_KEY ? 1 : 0) > 0;

// départ décalé (jobs parallèles : chaque job commence par une clé différente)
function rotate(arr, offset = Number(process.env.KEY_OFFSET || 0)) {
  if (!arr.length) return arr;
  const o = ((offset % arr.length) + arr.length) % arr.length;
  return [...arr.slice(o), ...arr.slice(0, o)];
}

const modelCache = new Map();
// MÉMOIRE DE SANTÉ des modèles Gemini pendant TOUT le processus : le dernier modèle qui a répondu est essayé en premier
// aux appels suivants ; un modèle surchargé (503) ou au quota (429) est mis de côté quelques minutes au lieu d'être
// re-sollicité à chaque appel (chaque essai raté consomme du quota par minute et du temps).
const health = { good: null, cool: new Map() };
const cooled = (m) => (health.cool.get(m) || 0) > Date.now();
const coolDown = (m, ms) => health.cool.set(m, Math.max(health.cool.get(m) || 0, Date.now() + ms));
const geminiMort = new Set();   // modèle introuvable, retiré ou inutilisable : plus jamais réessayé pendant ce run
async function geminiModels(key) {
  if (process.env.GEMINI_MODEL) return [process.env.GEMINI_MODEL];
  if (modelCache.has("list")) return modelCache.get("list");
  // "gemini-flash-latest" suit le dernier Flash ; on ajoute les Flash listés par l'API (aucun nom ancien codé en dur),
  // puis les "flash-lite" (quota gratuit plus large) en dernier recours.
  const out = ["gemini-flash-latest"];
  const lite = [];
  try {
    const r = await fetch(`${GEMINI_BASE}/v1beta/models?pageSize=200`, { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(20000) });
    if (r.ok) {
      const ver = (n) => parseFloat((n.match(/(\d+(?:\.\d+)?)/) || [0])[0]);
      const names = ((await r.json()).models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
        .map((m) => m.name.replace(/^models\//, ""))
        .filter((n) => /flash/.test(n) && !/(image|tts|live|audio|embedding|robotics|computer|thinking-exp)/.test(n))
        .sort((x, y) => ver(y) - ver(x) || (/preview/.test(x) ? 1 : 0) - (/preview/.test(y) ? 1 : 0));
      out.push(...names.filter((n) => !/lite/.test(n)).slice(0, 4));
      lite.push(...names.filter((n) => /lite/.test(n)).slice(0, 2));
    }
  } catch {}
  const list = [...new Set([...out, "gemini-flash-lite-latest", ...lite])];
  modelCache.set("list", list);
  return list;
}

// Une clé n'est déclarée morte qu'après VÉRIFICATION auprès de Google (liste des modèles avec cette clé) :
// un 400/403 peut viser UN modèle (préversion, région, option refusée) alors que la clé est bonne.
const keyCheck = new Map();
export async function geminiKeyOk(key) {
  if (!keyCheck.has(key)) {
    keyCheck.set(key, (async () => {
      try {
        const r = await fetch(`${GEMINI_BASE}/v1beta/models?pageSize=1`, { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(20000) });
        return ![400, 401, 403].includes(r.status);
      } catch { return true; } // vérification impossible : on ne condamne pas la clé sur un doute
    })());
  }
  return keyCheck.get(key);
}

/** Gemini : renvoie le texte. ctx.audio = part inlineData facultative ; ctx.parts = autres parts (images) facultatives. */
export async function callGemini(sys, user, ctx = {}) {
  return avecMemoire(sys, user, ctx, () => callGeminiDirect(sys, user, ctx));      // question déjà payée → même réponse, 0 $
}
async function callGeminiDirect(sys, user, ctx = {}) {
  const etaitPayant = modePayant();
  try { return await callGemini0(sys, user, ctx); }
  catch (e) {
    if (etaitPayant && payanteMorte) {                  // clé payante refusée → même appel avec les clés gratuites
      if (!geminiKeys().length) throw e;
      return callGeminiDirect(sys, user, ctx);
    }
    // TOUS les modèles surchargés ou trop lents chez Google (passager) : une pause, puis un dernier tour — au lieu de
    // basculer tout de suite sur une IA moins bonne ou sur le repli sans IA. Jamais pour un quota du jour ni une clé morte.
    const left = ctx.deadline ? ctx.deadline - Date.now() : Infinity;
    if (ctx._patience || left < 150000 || !/surcharg|trop lent|délai|timeout|aborted|aucun modèle Gemini disponible|50[03]/i.test(e.message)) throw e;
    console.log("  Gemini : tous les modèles surchargés pour l'instant → pause 60 s, puis nouvel essai");
    await jitter(60000);
    for (const [m, t] of health.cool) if (t - Date.now() < 6 * 60 * 1000) health.cool.delete(m);   // seulement les pauses courtes
    return callGemini0(sys, user, { ...ctx, _patience: true });
  }
}

async function callGemini0(sys, user, ctx = {}) {
  const keys = rotate(geminiKeys());
  if (!keys.length) throw new Error("aucune clé Gemini");
  const models = (await geminiModels(keys[0])).filter((m) => !ctx.fort || modeleFort(m));
  if (!models.length) throw new Error("aucun grand modèle Gemini disponible");
  const dead = new Set(); // clés refusées (400/403) : inutile de les réessayer
  let lastErr = new Error("aucun modèle Gemini disponible");
  let timeouts = 0;
  // BUDGET DE TEMPS : ctx.deadline (horodatage ms). Jamais d'appel qui dépasse le budget global de l'étape :
  // au-delà, on rend la main (fournisseur suivant ou repli) au lieu de bloquer le workflow jusqu'à son délai maximal.
  const left = () => (ctx.deadline ? ctx.deadline - Date.now() : Infinity);
  let bigOut = false;          // nouvel essai avec la sortie maximale (jamais en coupant la réflexion)
  let thinking = ctx.thinking; // budget de « réflexion » limité = réponses bien plus rapides
  let preferLite = false; // après un délai dépassé : seulement les modèles « lite », bien plus rapides
  const avail = models.filter((m) => !cooled(m) && !geminiMort.has(m));
  const order = [...new Set([...(health.good && avail.includes(health.good) ? [health.good] : []), ...avail, ...models.filter((m) => cooled(m) && !geminiMort.has(m))])];
  modelLoop: for (const m of order) {
    if (preferLite && !/lite/.test(m)) continue;
    if (cooled(m) && order.some((x) => !cooled(x) && x !== m && (!preferLite || /lite/.test(x)))) continue;
    let over = 0;
    for (let round = 0; round < 2; round++) {
      let saturated = 0;
      for (let ki = 0; ki < keys.length; ki++) {
        if (dead.has(ki)) continue;
        const tag = `Gemini ${m} (clé ${ki + 1}/${keys.length})`;
        if (left() < 25000) throw new Error(`budget de temps épuisé (dernière erreur : ${lastErr.message})`);
        const tmo = Math.max(15000, Math.min(ctx.timeoutMs || 4 * 60 * 1000, left() - 5000));
        try {
          const res = await fetch(`${GEMINI_BASE}/v1beta/models/${m}:generateContent`, {
            method: "POST",
            headers: { "content-type": "application/json", "x-goog-api-key": keys[ki] },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: sys }] },
              safetySettings: SANS_FILTRE,
              contents: [{ role: "user", parts: [...(ctx.audio ? [ctx.audio] : []), ...(Array.isArray(ctx.parts) ? ctx.parts : []), { text: user }] }],
              generationConfig: { temperature: ctx.temperature ?? 0.7, responseMimeType: ctx.json === false ? "text/plain" : "application/json", maxOutputTokens: bigOut ? 65536 : Math.max(ctx.maxTokens || 8192, Number(process.env.GEMINI_MIN_OUT || 32768)),
                ...(thinking !== undefined ? { thinkingConfig: { thinkingBudget: thinking } } : {}) },
            }),
            signal: AbortSignal.timeout(tmo),
          });
          if (res.status === 503 || res.status === 500) {
            // 503/500 = MODÈLE surchargé chez Google (pas la clé) : 2 de suite → modèle suivant, sans attendre
            over++;
            console.log(`  ${tag} : modèle surchargé (${res.status})${over >= 2 ? " → modèle suivant" : " → nouvel essai"}`);
            if (over >= 2) { over = 0; coolDown(m, 4 * 60 * 1000); continue modelLoop; }
            await jitter(2500);          // courte pause avant le 2e essai (laisser respirer le modèle)
            continue;
          }
          if (res.status === 429) {
            saturated++;
            const body = (await res.text().catch(() => "")).replace(/\s+/g, " ");
            const perDay = /PerDay|per day|daily/i.test(body), retry = Number((body.match(/retryDelay"?\s*:\s*"?(\d+)/) || [])[1]) || 60;
            console.log(`  ${tag} : quota atteint (429, ${perDay ? "quota du JOUR de ce modèle" : `quota par minute, ${retry} s`})${(body.match(/quotaId"?\s*:\s*"([^"]+)/) || [])[1] ? ` [${body.match(/quotaId"?\s*:\s*"([^"]+)/)[1]}]` : ""} → ${ki + 1 < keys.length ? "clé suivante" : "modèle suivant"}`);
            if (saturated >= keys.length - dead.size) { coolDown(m, perDay ? 12 * 3600 * 1000 : (retry + 5) * 1000); continue modelLoop; }
            continue;
          }
          if (res.status === 404 || res.status === 410) { lastErr = new Error(`${tag} : modèle introuvable ou retiré`); geminiMort.add(m); console.log(`  ${tag} : modèle introuvable → écarté pour ce run`); continue modelLoop; }
          if (!res.ok) {
            const body = (await res.text()).replace(/\s+/g, " ").slice(0, 300);
            if (res.status === 400 && /thinking/i.test(body) && thinking !== undefined) { // modèle sans réglage de réflexion
              console.log(`  ${tag} : réglage « thinking » refusé → sans`); thinking = undefined; ki--; continue;
            }
            if (modePayant() && (res.status === 402 || /credits? (are )?depleted|prepayment/i.test(body))) payanteRefusee(`HTTP ${res.status} ${body}`);
            if (res.status === 400 && /audio|inline|payload|size|token/i.test(body) && ctx.audio) {
              // requête trop lourde avec l'audio : on retente sans audio
              console.log(`  ${tag} : audio refusé (${body.slice(0, 120)}) → sans audio`);
              ctx = { ...ctx, audio: null }; ki--; continue;
            }
            // 400 qui n'est PAS un problème de clé (requête refusée par CE modèle : image, réglage…) : la clé reste bonne,
            // on essaie le modèle suivant au lieu de déclarer la clé morte pour tout le run
            if (res.status === 400 && !/API.?key|API_KEY|expired|invalid.{0,20}key|PERMISSION|billing/i.test(body)) {
              console.log(`  ${tag} : requête refusée par ce modèle (HTTP 400 : ${body.replace(/^\{ ?"error": ?\{ ?"code": ?400, ?"message": ?/, "").slice(0, 220)}) → modèle suivant`);
              lastErr = new Error(`${tag} : HTTP 400 ${body}`);
              if (thinking !== undefined) { thinking = undefined; ki--; continue; }
              if (/not supported|not found|deprecat|no longer available|is not available/i.test(body)) { geminiMort.add(m); console.log(`  ${tag} : modèle écarté pour ce run`); }
              continue modelLoop;
            }
            if ((res.status === 400 || res.status === 403) && (await geminiKeyOk(keys[ki]))) {
              // la clé est valide (vérifié chez Google) : c'est CE modèle qui la refuse → modèle suivant
              console.log(`  ${tag} : modèle refusé à cette clé (HTTP ${res.status} : ${body.slice(0, 160)}) — la clé est valide → modèle suivant`);
              lastErr = new Error(`${tag} : HTTP ${res.status} ${body}`);
              continue modelLoop;
            }
            if (res.status === 400 || res.status === 403) {
              dead.add(ki);
              if (modePayant()) payanteRefusee(`HTTP ${res.status} ${body}`);
              console.log(`  ${tag} : CLÉ REFUSÉE (HTTP ${res.status}, vérifiée chez Google). Recrée-la sur https://aistudio.google.com/apikey (« Create API key in new project »).`);
              lastErr = new Error(`${tag} : HTTP ${res.status} ${body}`);
              continue;
            }
            throw new Error(`${tag} : HTTP ${res.status} ${body}`);
          }
          const d = await res.json();
          const fin = d.candidates?.[0]?.finishReason;
          const txt = (d.candidates?.[0]?.content?.parts || []).filter((x) => !x.thought).map((x) => x.text || "").join("");
          if (fin === "MAX_TOKENS" && txt) {
            // réponse coupée : on demande SEULEMENT LA SUITE au même modèle (même clé), jamais tout le texte à nouveau
            let acc = txt, n = 0, f = fin;
            while (f === "MAX_TOKENS" && n++ < MAX_SUITES && left() > 30000) {
              console.log(`  ${tag} : réponse coupée → demande de la suite seulement (${n}/${MAX_SUITES})`);
              const r2 = await fetch(`${GEMINI_BASE}/v1beta/models/${m}:generateContent`, {
                method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": keys[ki] },
                body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, safetySettings: SANS_FILTRE,
                  contents: [{ role: "user", parts: [...(ctx.audio ? [ctx.audio] : []), ...(Array.isArray(ctx.parts) ? ctx.parts : []), { text: user }] }, { role: "model", parts: [{ text: acc }] }, { role: "user", parts: [{ text: SUITE }] }],
                  generationConfig: { temperature: ctx.temperature ?? 0.7, responseMimeType: "text/plain", maxOutputTokens: 65536,
                    ...(thinking !== undefined ? { thinkingConfig: { thinkingBudget: thinking } } : {}) } }),
                signal: AbortSignal.timeout(Math.max(15000, Math.min(4 * 60 * 1000, left() - 5000))),
              }).catch(() => null);
              if (!r2?.ok) break;
              const d2 = await r2.json().catch(() => ({}));
              const t2 = (d2.candidates?.[0]?.content?.parts || []).filter((x) => !x.thought).map((x) => x.text || "").join("");
              if (!t2) break;
              acc = jonction(acc, t2); f = d2.candidates?.[0]?.finishReason;
            }
            health.good = m;
            console.log(`  Gemini : modèle utilisé = ${m} (clé ${ki + 1}/${keys.length}), réponse complétée par la suite`);
            return acc;
          }
          if (fin === "MAX_TOKENS" && !txt && !bigOut) {
            // tout le budget est parti en « réflexion », rien d'écrit : on garde TOUTE la réflexion (qualité d'abord)
            // et on redonne simplement plus de place pour écrire (65 536 jetons) — jamais de réflexion raccourcie
            console.log(`  ${tag} : réflexion longue, plus de place pour écrire → nouvel essai avec sortie 65 536 jetons (réflexion intacte)`); bigOut = true; ki--; continue;
          }
          if (!txt) { lastErr = new Error(`${tag} : réponse vide (${d.candidates?.[0]?.finishReason || d.promptFeedback?.blockReason || "?"})`); console.log(`  ${lastErr.message}`); continue; }
          health.good = m;
          console.log(`  Gemini : modèle utilisé = ${m} (clé ${ki + 1}/${keys.length})`);
          return txt;
        } catch (e) {
          lastErr = e;
          if (/budget de temps/.test(e.message)) throw e;
          if (e.name === "TimeoutError" || /aborted|timeout/i.test(e.message)) {
            // une requête trop longue ne dépend pas de la clé : inutile de la rejouer sur les 5 clés
            timeouts++;
            console.log(`  ${tag} : pas de réponse en ${Math.round(tmo / 1000)} s${ctx.audio ? " → on retire l'audio" : ""}${timeouts >= 2 ? " → abandon de Gemini" : " → modèle suivant"}`);
            if (timeouts >= 2) throw new Error(`Gemini trop lent (${timeouts} délais dépassés)`);
            if (ctx.audio) ctx = { ...ctx, audio: null };
            preferLite = true; coolDown(m, 3 * 60 * 1000);
            continue modelLoop;
          }
          console.log(`  ${tag} : ${e.message}`);
        }
      }
      if (dead.size >= keys.length) throw lastErr;
      // toutes les clés saturées sur ce modèle : une seule courte pause (limite par minute), puis modèle suivant
      if (saturated && round === 0) { console.log(`  ${m} : toutes les clés saturées, pause 25 s...`); await jitter(25000); continue; }
      break;
    }
  }
  throw lastErr;
}

// Groq retire régulièrement des modèles (ex. llama-3.3-70b-versatile → 404) : on lit la liste des modèles disponibles
// et on prend le meilleur modèle de texte selon un ordre de préférence, jamais un nom figé.
let groqModelCache = null;
const GROQ_PREF = [/gpt-oss-120b/, /llama-4-maverick/, /kimi-k2/, /llama-3\.3-70b/, /qwen3-32b/, /llama-4-scout/, /gpt-oss-20b/, /deepseek-r1-distill-llama-70b/, /gemma2-9b/, /llama-3\.1-8b/];
let groqModelsP = null;                       // appels en parallèle : la liste des modèles n'est demandée qu'UNE fois
const groqModels = (key) => (groqModelsP ||= groqModels0(key));
async function groqModels0(key) {
  if (process.env.GROQ_MODEL) return [process.env.GROQ_MODEL];
  if (groqModelCache) return groqModelCache;
  let ids = [];
  try {
    const r = await fetch(`${GROQ_BASE}/openai/v1/models`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15000) });
    if (r.ok) ids = ((await r.json()).data || []).filter((m) => m.active !== false).map((m) => m.id)
      .filter((id) => !/whisper|tts|guard|prompt-guard|playai|orpheus|distil-whisper|vision|compound|embed|moderation/i.test(id));   // seulement des modèles de TEXTE
  } catch {}
  const ranked = [];
  for (const re of GROQ_PREF) for (const id of ids) if (re.test(id) && !ranked.includes(id)) ranked.push(id);
  // préférés d'abord, puis TOUS les autres modèles de texte (chaque modèle a SON quota : plus de modèles = plus de capacité)
  groqModelCache = [...ranked, ...ids.filter((id) => !ranked.includes(id) && !/embed|moderation|safeguard|tts|whisper/i.test(id))].slice(0, 10);
  // un modèle qui accepte les GROS textes (offre gratuite, jetons/minute élevés) est toujours gardé en réserve
  for (const id of ids) if (/llama-4-scout|llama-3\.3-70b/.test(id) && !groqModelCache.includes(id)) groqModelCache.push(id);
  if (!groqModelCache.length) groqModelCache = ["openai/gpt-oss-120b", "llama-3.3-70b-versatile"];
  console.log(`  Groq : modèles disponibles retenus = ${groqModelCache.join(", ")}`);
  return groqModelCache;
}

// Capacité d'une requête (offre gratuite = jetons PAR MINUTE, réponse comprise). Valeurs de départ prudentes, puis APPRISES :
// un refus 413 dit « Limit 8000, Requested 9500 » → la vraie limite est retenue pour la suite du run.
const GROQ_CAP0 = [[/llama-4-scout/, 30000], [/llama-3\.3-70b/, 12000], [/kimi-k2/, 10000], [/gpt-oss/, 8000], [/./, 6000]];
const groqCap = new Map();
const capOf = (m) => groqCap.get(m) || GROQ_CAP0.find(([re]) => re.test(m))[1];
// estimation des jetons : ~3,5 caractères par jeton en écriture latine, ~2 en arabe
const jetons = (t) => { const s = String(t || ""), ar = (s.match(/[\u0600-\u06FF]/g) || []).length; return Math.ceil((s.length - ar) / 3.5 + ar / 2); };

// MUTUALISATION des modèles Groq : chaque modèle a ses PROPRES limites (jetons par minute, requêtes et jetons par jour).
// Le programme tient le compte des jetons envoyés à chaque modèle sur la dernière minute et n'envoie à un modèle que ce
// qu'il peut accepter ; un modèle qui refuse (429) est mis de côté le temps indiqué (une minute ou la journée) et la
// requête part AUSSITÔT vers un autre modèle libre. On n'attend que si TOUS les modèles sont occupés.
const groqCool = new Map(), groqUse = new Map(), groqMort = new Set();   // groqMort : modèle inutilisable pour tout le run
const groqUsed = (m) => { const a = (groqUse.get(m) || []).filter(([t]) => Date.now() - t < 60000); groqUse.set(m, a); return a.reduce((x, [, k]) => x + k, 0); };
const groqLibre = (m, need) => (groqCool.get(m) || 0) <= Date.now() && groqUsed(m) + need <= capOf(m);
const groqAttente = (m, need) => {           // ms avant que ce modèle puisse accepter « need » jetons
  const c = Math.max(0, (groqCool.get(m) || 0) - Date.now());
  const a = groqUse.get(m) || []; let tot = groqUsed(m), w = 0;
  for (const [t, k] of a) { if (tot + need <= capOf(m)) break; tot -= k; w = t + 60000 - Date.now(); }
  return Math.max(c, w);
};

export async function callGroq(sys, user, ctx = {}) {
  gratuitBloque("Groq");
  const keys = rotate(groqKeys());
  if (!keys.length) throw new Error("aucune clé Groq");
  const models = (await groqModels(rotate(groqKeys())[0] || "")).filter((m) => !ctx.fort || modeleFort(m));
  if (!models.length) throw new Error("Groq : aucun grand modèle disponible");
  let noEffort = false, jsonOff = ctx.json === false;
  const besoin = jetons(sys) + jetons(user) + 300;
  const veut = Math.min(ctx.maxTokens || 4096, Number(process.env.GROQ_MAX_TOKENS || 4096));
  // choix INTELLIGENT : le meilleur modèle dont la capacité contient la demande (au moins 1 000 jetons de réponse)
  const tient = (m) => capOf(m) - besoin >= Math.min(veut, 1000);
  const large = (m) => capOf(m) - besoin >= veut;             // assez de place pour une réponse COMPLÈTE
  const ordre = [...new Set([...models.filter(large), ...models.filter(tient), ...models])];
  const left = () => (ctx.deadline ? ctx.deadline - Date.now() : Infinity);
  const exclus = new Set();                                    // modèles refusés pour CETTE requête (404, trop long…)
  let lastErr = new Error("Groq indisponible");
  for (let tour = 0; tour < 8; tour++) {
    const possibles = ordre.filter((m) => !exclus.has(m) && !groqMort.has(m) && tient(m));
    if (!possibles.length) throw new Error(`Groq : texte trop long pour tous les modèles gratuits (${besoin} jetons) — à découper`);
    const demande = (m) => besoin + Math.max(512, Math.min(veut, capOf(m) - besoin));
    let model = possibles.find((m) => groqLibre(m, demande(m)));
    if (!model) {
      const w = Math.min(...possibles.map((m) => groqAttente(m, demande(m))));
      if (w > 65000 || left() < w + 30000) throw new Error("Groq : tous les modèles au quota pour l'instant");
      console.log(`  Groq : tous les modèles occupés, pause ${Math.ceil(w / 1000)} s...`);
      await jitter(Math.max(1000, w));
      continue;
    }
    const maxTok = Math.max(512, Math.min(veut, capOf(model) - besoin));
    let limitees = 0;
    for (let ki = 0; ki < keys.length; ki++) {
      groqUse.get(model)?.push([Date.now(), besoin + maxTok]) ?? groqUse.set(model, [[Date.now(), besoin + maxTok]]);
      const res = await fetch(`${GROQ_BASE}/openai/v1/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${keys[ki]}` },
        body: JSON.stringify({
          // l'offre gratuite compte max_tokens dans la limite par minute : on plafonne la réponse
          model, temperature: ctx.temperature ?? 0.6, max_tokens: maxTok,
          ...(/gpt-oss/.test(model) && !noEffort ? { reasoning_effort: "low" } : {}), // réflexion courte : la réponse garde sa place
          ...(jsonOff ? {} : { response_format: { type: "json_object" } }),
          messages: [{ role: "system", content: sys }, { role: "user", content: user }],
        }),
        signal: AbortSignal.timeout(Math.max(15000, Math.min(ctx.timeoutMs || 3 * 60 * 1000, left() - 5000))),
      }).catch((e) => ({ ok: false, status: 0, text: async () => e.message, headers: new Map() }));
      if (res.status === 429) {
        const t = await res.text().catch(() => "");
        const jour = /per day|\bTPD\b|\bRPD\b|daily/i.test(t);
        const ra = Number(res.headers.get?.("retry-after")) || Number((t.match(/try again in (?:(\d+)m)?([\d.]+)s/i) || [])[2]) || 20;
        lastErr = new Error(`Groq ${model} : limite ${jour ? "du jour" : "par minute"} (429)`);
        if (++limitees < keys.length) { console.log(`  Groq ${model} (clé ${ki + 1}/${keys.length}) : limite atteinte → clé suivante`); continue; }
        groqCool.set(model, Date.now() + (jour ? 6 * 3600e3 : (ra + 2) * 1000));
        console.log(`  Groq ${model} : limite ${jour ? "du JOUR" : "par minute"} atteinte → autre modèle Groq`);
        break;
      }
      if (res.status === 413) {
        // trop gros pour CE modèle : on retient sa vraie limite et on passe au modèle suivant qui peut le contenir
        const t = await res.text().catch(() => "");
        const lim = Number((t.match(/Limit\s*(\d+)/i) || [])[1]);
        if (lim) groqCap.set(model, lim);
        exclus.add(model);
        lastErr = new Error(`Groq ${model} : texte trop long pour l'offre gratuite (413)`);
        console.log(`  Groq ${model} : texte trop long → modèle plus large`);
        break;
      }
      if (!res.ok) {
        const full = await res.text(), body = full.slice(0, 180);
        // mode JSON strict de Groq : réponse un peu hors format refusée. Le texte produit est dans « failed_generation » :
        // on le rend (il sera réparé/validé) ; sinon on redemande sans le mode strict.
        if (res.status === 400 && /json_validate_failed/.test(full)) {
          let fg = ""; try { fg = JSON.parse(full)?.error?.failed_generation || ""; } catch {}
          if (fg.length > 20) { console.log(`  Groq ${model} : JSON imparfait récupéré (sera vérifié)`); return fg; }
          if (!jsonOff) { jsonOff = true; console.log(`  Groq ${model} : JSON strict refusé → nouvel essai sans le mode strict`); ki--; continue; }
        }
        lastErr = new Error(`Groq ${model} : HTTP ${res.status} ${body}`); console.log(`  ${lastErr.message}`);
        if (res.status === 400 && /reasoning_effort/i.test(body) && !noEffort) { noEffort = true; ki--; continue; }
        // modèle réservé (conditions à accepter), retiré ou qui ne fait pas de texte : écarté pour TOUT le run (plus jamais réessayé)
        if ((res.status === 404 || res.status === 410 || res.status === 400 || res.status === 403) && /terms acceptance|decommission|gone|not exist|not found|does not support|not supported/i.test(full)) { groqMort.add(model); console.log(`  Groq : ${model} écarté pour ce run`); break; }
        // fenêtre de texte trop petite pour cette demande : sa vraie capacité est retenue (il reste utilisable pour les petites demandes)
        if (res.status === 400 && /reduce the length|context_length|context length|maximum context/i.test(full)) { groqCap.set(model, Math.max(1000, besoin - 500)); exclus.add(model); break; }
        if (res.status === 410 || ((res.status === 404 || res.status === 400) && /model/i.test(body))) { exclus.add(model); break; }
        continue;
      }
      const d = await res.json();
      let acc = d.choices?.[0]?.message?.content || "", f = d.choices?.[0]?.finish_reason, n = 0;
      // réponse coupée : SEULEMENT LA SUITE, sur le même modèle et la même clé
      while (f === "length" && acc && n++ < MAX_SUITES && left() > 30000) {
        console.log(`  Groq ${model} : réponse coupée → demande de la suite seulement (${n}/${MAX_SUITES})`);
        const msgs = [{ role: "system", content: sys }, { role: "user", content: user }, { role: "assistant", content: acc }, { role: "user", content: SUITE }];
        const need2 = jetons(sys) + jetons(user) + jetons(acc) + 400, mt2 = Math.max(512, Math.min(veut, capOf(model) - need2));
        if (capOf(model) - need2 < 512) break;
        groqUse.get(model)?.push([Date.now(), need2 + mt2]);
        const r2 = await fetch(`${GROQ_BASE}/openai/v1/chat/completions`, {
          method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${keys[ki]}` },
          body: JSON.stringify({ model, temperature: ctx.temperature ?? 0.6, max_tokens: mt2, ...(/gpt-oss/.test(model) && !noEffort ? { reasoning_effort: "low" } : {}), messages: msgs }),
          signal: AbortSignal.timeout(Math.max(15000, Math.min(3 * 60 * 1000, left() - 5000))),
        }).catch(() => null);
        if (!r2?.ok) break;
        const d2 = await r2.json().catch(() => ({}));
        const t2 = d2.choices?.[0]?.message?.content || "";
        if (!t2) break;
        acc = jonction(acc, t2); f = d2.choices?.[0]?.finish_reason;
      }
      console.log(`  Groq : modèle utilisé = ${model} (clé ${ki + 1}/${keys.length})${n ? ", réponse complétée par la suite" : ""}`);
      return acc;
    }
    if (!limitees && !exclus.has(model)) exclus.add(model);       // erreur non liée au quota sur toutes les clés : autre modèle
  }
  throw lastErr;
}

export async function callClaude(sys, user, ctx = {}) {
  gratuitBloque("Claude");
  const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
  const res = await fetch(process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: ctx.maxTokens || 6000, system: sys, messages: [{ role: "user", content: user }] }),
    signal: AbortSignal.timeout(ctx.timeoutMs || 4 * 60 * 1000),
  });
  if (!res.ok) throw new Error(`Claude : HTTP ${res.status} ${(await res.text()).slice(0, 180)}`);
  const data = await res.json();
  let acc = (data.content || []).map((c) => c.text || "").join(""), stop = data.stop_reason, n = 0;
  // réponse coupée : Claude reprend exactement où il s'est arrêté (son propre texte lui est rendu en début de réponse)
  while (stop === "max_tokens" && acc && n++ < MAX_SUITES) {
    const r2 = await fetch(process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model, max_tokens: ctx.maxTokens || 6000, system: sys, messages: [{ role: "user", content: user }, { role: "assistant", content: acc.replace(/\s+$/, "") }] }),
      signal: AbortSignal.timeout(ctx.timeoutMs || 4 * 60 * 1000),
    }).catch(() => null);
    if (!r2?.ok) break;
    const d2 = await r2.json().catch(() => ({}));
    const t2 = (d2.content || []).map((c) => c.text || "").join("");
    if (!t2) break;
    acc = acc.replace(/\s+$/, "") + t2; stop = d2.stop_reason;
  }
  return acc;
}

// CLOUDFLARE WORKERS AI (secrets CLOUDFLARE_AI_TOKEN + CLOUDFLARE_ACCOUNT_ID, gratuit : 10 000 « neurones » par jour, soit
// environ 50 appels moyens ; les textes ne servent pas à entraîner l'IA). 3e fournisseur, derrière Gemini et Groq. Allocation du
// jour épuisée → Cloudflare est mis de côté jusqu'à la fin du run. Réponse coupée → seulement LA SUITE est demandée.
const CF_MODELS = (process.env.CLOUDFLARE_AI_MODELS || "@cf/openai/gpt-oss-120b,@cf/meta/llama-3.3-70b-instruct-fp8-fast").split(",").map((x) => x.trim()).filter(Boolean);
let cfFini = 0;                                   // horodatage jusqu'auquel Cloudflare est hors service (quota du jour)
const cfBad = new Set();                          // modèles refusés par l'API (introuvables, format) pour ce run
let cfDecouverts = null;
export async function callCloudflare(sys, user, ctx = {}) {
  gratuitBloque("Cloudflare");
  if (!cfOk()) throw new Error("aucune clé Cloudflare");
  if (cfFini > Date.now()) throw new Error("Cloudflare : allocation gratuite du jour épuisée");
  const base = `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/v1`;
  const H = { "content-type": "application/json", authorization: `Bearer ${process.env.CLOUDFLARE_AI_TOKEN}` };
  const left = () => (ctx.deadline ? ctx.deadline - Date.now() : Infinity);
  const tmo = () => AbortSignal.timeout(Math.max(15000, Math.min(ctx.timeoutMs || 3 * 60 * 1000, left() - 5000)));
  const maxTok = Math.min(ctx.maxTokens || 4096, 8192);
  let lastErr = new Error("Cloudflare indisponible");
  const quota = (st, t) => st === 429 || /neuron|allocation|daily|quota|4006/i.test(t);
  // une requête (chat/completions ; si ce modèle ne l'accepte pas et que c'est gpt-oss : API « responses »)
  const une = async (model, msgs, json) => {
    let r = await fetch(`${base}/chat/completions`, { method: "POST", headers: H, signal: tmo(),
      body: JSON.stringify({ model, messages: msgs, max_tokens: maxTok, temperature: ctx.temperature ?? 0.6, ...(json ? { response_format: { type: "json_object" } } : {}) }) })
      .catch((e) => ({ ok: false, status: 0, text: async () => e.message }));
    if (r.ok) { const d = await r.json(); const c = d.choices?.[0]; return { txt: c?.message?.content || "", coupe: c?.finish_reason === "length" }; }
    let t = await r.text().catch(() => "");
    if (quota(r.status, t)) return { quota: true, err: t };
    if (r.status === 400 && json && /response_format|json/i.test(t)) return une(model, msgs, false);      // JSON strict refusé : sans
    if (/gpt-oss/.test(model) && r.status >= 400 && r.status < 500) {
      r = await fetch(`${base}/responses`, { method: "POST", headers: H, signal: tmo(),
        body: JSON.stringify({ model, instructions: msgs[0].content, input: msgs.slice(1).map((m) => ({ role: m.role, content: m.content })), max_output_tokens: maxTok, reasoning: { effort: "low" } }) })
        .catch((e) => ({ ok: false, status: 0, text: async () => e.message }));
      if (r.ok) { const d = await r.json();
        const txt = d.output_text || (d.output || []).filter((o) => o.type === "message").flatMap((o) => o.content || []).map((c) => c.text || "").join("");
        return { txt, coupe: d.status === "incomplete" }; }
      t = await r.text().catch(() => "");
      if (quota(r.status, t)) return { quota: true, err: t };
    }
    return { err: `HTTP ${r.status} ${t.slice(0, 160)}`, mauvais: r.status === 400 || r.status === 404 || r.status === 410 };
  };
  // Cloudflare retire aussi des modèles : en plus de la liste, les GRANDS modèles de texte qu'il propose (lus une fois par run)
  if (!cfDecouverts) {
    cfDecouverts = [];
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/models/search?task=Text%20Generation&per_page=200`,
      { headers: H, signal: AbortSignal.timeout(20000) }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    cfDecouverts = (r?.result || []).map((m) => m.name).filter((n) => n && !CF_MODELS.includes(n) && modeleFort(n)
      && /gpt-oss-120b|llama-3\.3-70b|llama-4|qwen.*(235|72)b|deepseek|kimi|mistral-large|nemotron/i.test(n));
  }
  for (const model of [...CF_MODELS, ...cfDecouverts].filter((m) => !cfBad.has(m) && (!ctx.fort || modeleFort(m)))) {
    const msgs = [{ role: "system", content: sys }, { role: "user", content: user }];
    const r = await une(model, msgs, ctx.json !== false);
    if (r.quota) { cfFini = Date.now() + 12 * 3600e3; console.log("  Cloudflare : allocation gratuite du jour épuisée → mis de côté pour ce run"); throw new Error("Cloudflare : allocation du jour épuisée"); }
    if (r.err) { lastErr = new Error(`Cloudflare ${model} : ${r.err}`); console.log(`  ${lastErr.message}`); if (r.mauvais) cfBad.add(model); continue; }
    let acc = r.txt, coupe = r.coupe, n = 0;
    while (coupe && acc && n++ < MAX_SUITES && left() > 30000) {
      console.log(`  Cloudflare ${model} : réponse coupée → demande de la suite seulement (${n}/${MAX_SUITES})`);
      const r2 = await une(model, [...msgs, { role: "assistant", content: acc }, { role: "user", content: SUITE }], false);
      if (!r2.txt) break;
      acc = jonction(acc, r2.txt); coupe = r2.coupe;
    }
    if (!acc) { lastErr = new Error(`Cloudflare ${model} : réponse vide`); continue; }
    console.log(`  Cloudflare : modèle utilisé = ${model}${n ? ", réponse complétée par la suite" : ""}`);
    return acc;
  }
  throw lastErr;
}

// OPENROUTER, modèles GRATUITS seulement (« :free », secret OPENROUTER_API_KEY) : ~50 requêtes par jour, en dernière réserve.
// La liste des modèles gratuits change souvent : elle est lue en direct (jamais un nom figé), les plus gros d'abord.
// Jamais de modèle payant : seul un identifiant finissant par « :free » ET au prix 0 est utilisé.
let orModelsP = null, orFini = 0;
const orMort = new Set();   // modèle retiré ou refusé : plus réessayé pendant ce run
const orModels = () => (orModelsP ||= (async () => {
  try {
    const r = await fetch("https://openrouter.ai/api/v1/models", { signal: AbortSignal.timeout(20000) });
    const ids = ((await r.json()).data || []).filter((m) => /:free$/.test(m.id) && Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0
      && (m.context_length || 0) >= 32000 && !/vision|vl\b|image|audio|embed/i.test(m.id))
      .map((m) => ({ id: m.id, taille: Number((m.id.match(/(\d+)b\b/i) || [])[1]) || 0 })).sort((x, y) => y.taille - x.taille).map((m) => m.id);
    const pref = [/gpt-oss-120b/, /deepseek/, /llama-3\.3-70b/, /qwen/];
    const out = [...pref.flatMap((re) => ids.filter((i) => re.test(i))), ...ids];
    return [...new Set(out)].slice(0, 5);
  } catch { return []; }
})());
export async function callOpenRouter(sys, user, ctx = {}) {
  gratuitBloque("OpenRouter");
  if (!orOk()) throw new Error("aucune clé OpenRouter");
  if (orFini > Date.now()) throw new Error("OpenRouter : quota gratuit du jour épuisé");
  const models = (await orModels()).filter((m) => !ctx.fort || (modeleFort(m) && (Number((m.match(/(\d+)b\b/i) || [])[1]) >= 70 || /gpt-oss-120b|deepseek|kimi|nemotron.*ultra|qwen3-235|maverick/i.test(m))));
  if (!models.length) throw new Error(`OpenRouter : aucun ${ctx.fort ? "grand " : ""}modèle gratuit disponible`);
  const left = () => (ctx.deadline ? ctx.deadline - Date.now() : Infinity);
  let lastErr = new Error("OpenRouter indisponible");
  const une = async (model, msgs) => {
    const r = await fetch("https://openrouter.ai/api/v1/chat/completions", { method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, "x-title": "Push-overlay" },
      body: JSON.stringify({ model, messages: msgs, max_tokens: Math.min(Math.max(ctx.maxTokens || 4096, 3000), 8192), temperature: ctx.temperature ?? 0.6 }),
      signal: AbortSignal.timeout(Math.max(15000, Math.min(ctx.timeoutMs || 3 * 60 * 1000, left() - 5000))) }).catch((e) => ({ ok: false, status: 0, text: async () => e.message }));
    if (!r.ok) return { status: r.status, err: (await r.text().catch(() => "")).slice(0, 200) };
    const c = (await r.json()).choices?.[0];
    return { txt: c?.message?.content || "", coupe: c?.finish_reason === "length" };
  };
  for (const model of models.filter((m) => !orMort.has(m))) {
    const msgs = [{ role: "system", content: sys }, { role: "user", content: user }];
    const r = await une(model, msgs);
    if (r.status === 429 && /per.day|daily|free-models-per-day/i.test(r.err)) { orFini = Date.now() + 12 * 3600e3; console.log("  OpenRouter : quota gratuit du jour épuisé → mis de côté pour ce run"); throw new Error("OpenRouter : quota du jour épuisé"); }
    if (r.err !== undefined) { lastErr = new Error(`OpenRouter ${model} : HTTP ${r.status} ${r.err}`); console.log(`  ${lastErr.message.slice(0, 200)}`);
      if ([400, 403, 404, 410].includes(r.status) && !/rate|limit/i.test(r.err)) orMort.add(model);
      continue; }
    let acc = r.txt, coupe = r.coupe, n = 0;
    while (coupe && acc && n++ < MAX_SUITES && left() > 30000) {
      console.log(`  OpenRouter ${model} : réponse coupée → demande de la suite seulement (${n}/${MAX_SUITES})`);
      const r2 = await une(model, [...msgs, { role: "assistant", content: acc }, { role: "user", content: SUITE }]);
      if (!r2.txt) break;
      acc = jonction(acc, r2.txt); coupe = r2.coupe;
    }
    if (!acc) { lastErr = new Error(`OpenRouter ${model} : réponse vide`); continue; }
    console.log(`  OpenRouter : modèle utilisé = ${model}${n ? ", réponse complétée par la suite" : ""}`);
    return acc;
  }
  throw lastErr;
}

// CEREBRAS / NVIDIA (API au format OpenAI) : gpt-oss-120b gratuit. Quota du jour épuisé → mis de côté pour le run ;
// limite à la minute → une seule courte attente ; requête trop grosse ou refusée → on passe au fournisseur suivant.
const compatFini = {};
function callCompat(k) {
  let dispo = null;   // modèles réellement proposés par l'hébergeur (lu une fois)
  const modeles = async (P) => {
    if (!P.models) return [P.model];
    if (!dispo) {
      const r = await fetch(`${P.base}/models`, { headers: authCompat(P), signal: AbortSignal.timeout(20000) })
        .then((x) => (x.ok ? x.json() : null)).catch(() => null);
      const ids = (r?.data || []).map((m) => m.id);
      const voulus = P.models.filter((m) => ids.includes(m));
      // nouveaux grands modèles de la même famille (ex. kimi-k3.2-pro) : ajoutés après la liste, jamais un petit modèle
      dispo = ids.length ? [...new Set([...voulus, ...ids.filter((m) => P.famille.test(m) && modeleFort(m))])] : P.models;
    }
    return dispo;
  };
  return async (sys, user, ctx = {}) => {
    const P0 = COMPAT[k];
    gratuitBloque(P0.nom);
    if (!compatOk(k)) throw new Error(`aucune clé ${P0.nom}`);
    // Command A (Cohere) part en boucle en JSON jusqu'à la limite (vu le 04/12) : utilisé seulement pour du texte
    if (P0.sansJson && ctx.json !== false) throw new Error(`${P0.nom} : réservé aux réponses en texte`);
    const liste = await modeles(P0);
    if (!liste.length) throw new Error(`${P0.nom} : aucun grand modèle disponible`);
    let derniere;
    for (const model of liste) {
      try { return await uneFois({ ...P0, model }, sys, user, ctx); }
      catch (e) {
        derniere = e;
        const retire = /HTTP (404|410)|not found|Gone|does not exist/i.test(e.message);
        const sature = /HTTP (500|502|503|504)|overload|temporarily|HTTP 0 /i.test(e.message);
        if (!retire && !sature && !/réponse vide/.test(e.message)) throw e;   // modèle retiré, saturé ou muet → le suivant
        console.log(`  ${P0.nom} : ${model} ${retire ? "n'est plus proposé" : sature ? "est saturé" : "a rendu une réponse vide"} → modèle suivant`);
        if (retire && dispo) dispo = dispo.filter((m) => m !== model);
      }
    }
    throw derniere;
  };
  async function uneFois(P, sys, user, ctx) {
    if (!compatOk(k)) throw new Error(`aucune clé ${P.nom}`);
    if ((compatFini[k] || 0) > Date.now()) throw new Error(`${P.nom} : quota gratuit du jour épuisé`);
    const left = () => (ctx.deadline ? ctx.deadline - Date.now() : Infinity);
    const une = async (msgs, essai = 0) => {
      const r = await fetch(`${P.base}/chat/completions`, { method: "POST",
        headers: { "content-type": "application/json", ...authCompat(P) },
        body: JSON.stringify({ model: P.model, messages: msgs, max_tokens: Math.min(Math.max(ctx.maxTokens || 4096, 3000), 8192), temperature: ctx.temperature ?? 0.6 }),
        signal: AbortSignal.timeout(Math.max(15000, Math.min(ctx.timeoutMs || 3 * 60 * 1000, left() - 5000))) })
        .catch((e) => ({ ok: false, status: 0, text: async () => e.message, headers: new Headers() }));
      if (r.ok) { const c = (await r.json().catch(() => ({}))).choices?.[0]; return { txt: c?.message?.content || "", coupe: c?.finish_reason === "length" }; }
      const t = (await r.text().catch(() => "")).slice(0, 300);
      if (r.status === 429 && /day|daily|jour|tokens per day|TPD|quota|month|trial/i.test(t)) return { jour: true, err: t };
      // clé expirée / révoquée (NVIDIA : 12 mois) ou crédit d'essai épuisé (Cerebras) : mis de côté pour tout le run, message clair
      if ([401, 402, 403].includes(r.status) || /expired|invalid api key|insufficient|credit|billing|payment/i.test(t)) return { morte: true, err: `HTTP ${r.status} ${t.slice(0, 120)}` };
      if (r.status === 429 && essai === 0) {
        const ra = Math.min(65, Number(r.headers.get("retry-after")) || 30);
        if (left() > (ra + 60) * 1000) { console.log(`  ${P.nom} : limite à la minute → pause ${ra} s`); await jitter(ra * 1000); return une(msgs, 1); }
      }
      return { err: `HTTP ${r.status} ${t.slice(0, 160)}` };
    };
    const msgs = [{ role: "system", content: sys }, { role: "user", content: user }];
    const r = await une(msgs);
    if (r.jour) { compatFini[k] = Date.now() + 12 * 3600e3; console.log(`  ${P.nom} : quota gratuit du jour épuisé → mis de côté pour ce run`); throw new Error(`${P.nom} : quota du jour épuisé`); }
    if (r.morte) { compatFini[k] = Date.now() + 24 * 3600e3; console.log(`::warning::${P.nom} : clé expirée, refusée ou crédit épuisé (${r.err}) → fournisseur sauté ; renouvelle la clé (secret ${P.cle}) si tu veux le garder`); throw new Error(`${P.nom} : clé expirée ou crédit épuisé`); }
    if (r.err) throw new Error(`${P.nom} ${P.model} : ${r.err}`);
    let acc = r.txt, coupe = r.coupe, n = 0;
    while (coupe && acc && n++ < MAX_SUITES && left() > 30000) {
      console.log(`  ${P.nom} : réponse coupée → demande de la suite seulement (${n}/${MAX_SUITES})`);
      const r2 = await une([...msgs, { role: "assistant", content: acc }, { role: "user", content: SUITE }]);
      if (!r2.txt) break;
      acc = jonction(acc, r2.txt); coupe = r2.coupe;
    }
    if (!acc) throw new Error(`${P.nom} ${P.model} : réponse vide`);
    console.log(`  ${P.nom} : modèle utilisé = ${P.model}${n ? ", réponse complétée par la suite" : ""}`);
    return acc;
  }
}
export const callCerebras = callCompat("cerebras");
export const callNvidia = callCompat("nvidia");
export const callMistral = callCompat("mistral");
export const callCohere = callCompat("cohere");
export const callOvh = callCompat("ovh");

/** Liste des fournisseurs configurés, dans l'ordre d'essai. */
// toute écriture passe par ici : la consigne « zéro tabou » part avec chaque demande, chez tous les fournisseurs
export function providers() {
  return fournisseurs().map(([nom, fn]) => [nom, (sys, user, ctx = {}) => fn(`${sys}\n\n${SANS_TABOU}`, user, ctx)]);
}
function fournisseurs() {
  if (modePayant()) {
    // une seule « voie » : la clé payante ; si Google la refuse pendant l'appel, les fournisseurs gratuits prennent le relais
    return [["gemini", async (sys, user, ctx = {}) => {
      try { return await callGemini(sys, user, ctx); }
      catch (e) {
        if (!payanteMorte) throw e;
        let last = e;
        for (const [, fn] of fournisseurs()) { try { return await fn(sys, user, ctx); } catch (e2) { last = e2; } }
        throw last;
      }
    }]];
  }
  return [
    ["gemini", geminiKeys().length, callGemini],
    ["groq", groqKeys().length, callGroq],
    ["mistral", compatOk("mistral") ? 1 : 0, callMistral],
    ["cerebras", compatOk("cerebras") ? 1 : 0, callCerebras],
    ["nvidia", compatOk("nvidia") ? 1 : 0, callNvidia],
    ["cohere", compatOk("cohere") ? 1 : 0, callCohere],
    ["cloudflare", cfOk() ? 1 : 0, callCloudflare],
    ["openrouter", orOk() ? 1 : 0, callOpenRouter],
    ["ovh", process.env.OVH_DESACTIVE === "1" ? 0 : 1, callOvh],      // sans compte : toujours en dernière réserve
    ["claude", process.env.ANTHROPIC_API_KEY ? 1 : 0, callClaude],
  ].filter((x) => x[1]).map(([name, , fn]) => [name, fn]);
}

export function parseJson(raw) {
  if (!raw) return null;
  const s = String(raw).replace(/```json|```/g, "");
  const m = s.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch {} }
  // 23/12/2026 — avant, toute réponse un peu imparfaite était jetée en silence (« IA indisponible » trompeur, 3 essais et
  // 5 min perdus). Les réponses qui passaient déjà passent exactement pareil (ci-dessus) ; seulement EN PLUS :
  //  réparations sûres (toujours un OBJET {…} rendu, jamais une liste, comme avant) : virgules en trop avant } ou ], guillemets typographiques autour des clés, retours à la ligne
  //     bruts à l'intérieur des textes.
  const essais = [];
  const rep = (t) => {
    let out = "", dans = false, esc = false;
    for (const c of t) {
      if (dans) {
        if (esc) { esc = false; out += c; continue; }
        if (c === "\\") { esc = true; out += c; continue; }
        if (c === '"') { dans = false; out += c; continue; }
        if (c === "\n") { out += "\\n"; continue; }
        if (c === "\r") continue;
        if (c === "\t") { out += "\\t"; continue; }
        out += c;
      } else { if (c === '"') dans = true; out += c; }
    }
    return out.replace(/,\s*([}\]])/g, "$1");
  };
  if (m) essais.push(rep(m[0].replace(/[“”](\w+)[“”]\s*:/g, '"$1":')));
  // premier objet ÉQUILIBRÉ (texte ou 2e objet après le JSON : la recherche « du 1er { au dernier } » prenait tout)
  const i0 = s.indexOf("{");
  if (i0 >= 0) {
    let prof = 0, dans = false, esc = false;
    for (let i = i0; i < s.length; i++) {
      const c = s[i];
      if (dans) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') dans = false; continue; }
      if (c === '"') dans = true; else if (c === "{") prof++; else if (c === "}" && --prof === 0) { const o = s.slice(i0, i + 1); essais.push(o, rep(o)); break; }
    }
  }
  for (const e of essais) { try { const j = JSON.parse(e); if (j && typeof j === "object" && !Array.isArray(j)) return j; } catch {} }
  return null;
}
