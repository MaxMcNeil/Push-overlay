// DIAG TEMPORAIRE : le dossier « ce qui circule » écrit pour de vrai (vraies IA, vrais flux), affiché pour relecture.
import { providers, parseJson } from "../../lib/llm.mjs";
import { dossierComplot } from "../complot.mjs";
const ia = async (sys, user, o = {}) => { let last; for (const [nom, fn] of providers()) { try { const j = parseJson(await fn(sys, user, { json: true, ...o })); if (j) return j; } catch (e) { last = e; console.log(`  ${nom} : ${String(e.message).slice(0, 100)}`); } } throw last || new Error("IA indisponible"); };
const lire = async (url) => { try { const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36" }, signal: AbortSignal.timeout(20000) }); if (!r.ok) return "";
  return [...(await r.text()).matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => m[1].replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/g, " ").replace(/\s+/g, " ").trim()).filter((p) => p.length > 60).join("\n").slice(0, 5000); } catch { return ""; } };
const d = await dossierComplot({ ia, lire });
console.log("=====RESULTAT=====");
console.log(d ? JSON.stringify({ titre: d.titre, lieu: d.lieu, faits: d.faits, sources: d.sources, mots: d.texte.split(/\s+/).length, texte: d.texte }, null, 1) : "AUCUN DOSSIER");
