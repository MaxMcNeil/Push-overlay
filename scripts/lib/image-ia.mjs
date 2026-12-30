// 🎨 IMAGE CRÉÉE PAR L'IA (Gemini image / Nano Banana, clé payante) — règle du 28/12/2026 : toute miniature est créée,
// jamais une capture ni une image de la vidéo. Renvoie le chemin du fichier, ou null (avec la raison dans le journal).
import { writeFileSync } from "node:fs";
import path from "node:path";
import { readFileSync } from "node:fs";
import { geminiKeys, modePayant, callGemini, parseJson } from "./llm.mjs";

const API = "https://generativelanguage.googleapis.com/v1beta/models";

export async function imageIA(prompt, dossier) {
  const key = geminiKeys()[0];
  if (!key || !modePayant()) { console.log("  image IA : pas de clé payante → pas d'image créée"); return null; }
  let noms = [];
  try {
    const r = await fetch(`${API}?pageSize=200`, { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(20000) });
    noms = ((await r.json()).models || []).filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
      .map((m) => m.name.replace(/^models\//, "")).filter((n) => /image/.test(n) && !/imagen|tts|audio|live/.test(n));
  } catch {}
  const rang = (n) => (/gemini-3.*pro.*image/.test(n) ? 0 : /flash.*image/.test(n) && !/preview/.test(n) ? 1 : /flash.*image/.test(n) ? 2 : 3);
  noms = [...new Set([...noms.sort((a, b) => rang(a) - rang(b)), "gemini-2.5-flash-image"])].slice(0, 4);
  for (const m of noms) {
    try {
      const r = await fetch(`${API}/${m}:generateContent`, {
        method: "POST", headers: { "x-goog-api-key": key, "content-type": "application/json" }, signal: AbortSignal.timeout(120000),
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "16:9" } } }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { console.log(`  image IA ${m} : refusée (${r.status} ${String(d.error?.message || "").slice(0, 120)})`); continue; }
      const part = (d.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData?.data);
      if (!part) { console.log(`  image IA ${m} : aucune image rendue (${d.candidates?.[0]?.finishReason || "?"})`); continue; }
      const f = path.join(dossier, `fond.${/png/.test(part.inlineData.mimeType) ? "png" : "jpg"}`);
      writeFileSync(f, Buffer.from(part.inlineData.data, "base64"));
      console.log(`  image IA créée pour le sujet (${m})`);
      return f;
    } catch (e) { console.log(`  image IA ${m} : ${e.message}`); }
  }
  return null;
}

/** L'image créée est REGARDÉE avant d'entrer dans la miniature (30/12/2026) : bon sujet, bon pays, pas de texte inventé, pas de
 *  personnalité reconnaissable. Renvoie "" si elle est bonne, sinon la raison. IA muette : bonne (la consigne l'encadre déjà). */
export async function defautImage(fichier, { titre = "", sujet = "", pays = "" } = {}, { ia = callGemini } = {}) {
  try {
    const parts = [{ inlineData: { mimeType: /png$/.test(fichier) ? "image/png" : "image/jpeg", data: readFileSync(fichier).toString("base64") } }];
    const j = parseJson(await ia("Tu contrôles l'image de fond d'une miniature YouTube. Réponds en JSON valide.",
      `Titre : « ${titre} ». Sujet : « ${sujet} ».${pays ? ` Pays : ${pays}.` : ""}
1) "montre_le_sujet" : en voyant l'image, comprend-on à peu près de quoi on parle (objet, lieu, scène du sujet) ? false seulement si elle montre clairement AUTRE CHOSE.
2) "autre_pays" : un drapeau, un texte, un monument ou un uniforme place-t-il clairement la scène dans un AUTRE pays que le sujet ?
3) "texte" : des lettres ou des mots sont-ils écrits en gros dans l'image ?
4) "personnalite" : un visage de personnalité publique réelle est-il clairement reconnaissable ?
JSON : {"montre_le_sujet":true|false,"autre_pays":true|false,"texte":true|false,"personnalite":true|false,"raison":"une phrase"}`,
      { parts, temperature: 0, maxTokens: 1500, timeoutMs: 60000, deadline: Date.now() + 90000 }));
    const quoi = [j?.montre_le_sujet === false && "ne montre pas le sujet", j?.autre_pays === true && "autre pays", j?.texte === true && "texte inventé", j?.personnalite === true && "personnalité reconnaissable"].filter(Boolean);
    return quoi.length ? `${quoi.join(", ")}${j.raison ? ` (${String(j.raison).slice(0, 140)})` : ""}` : "";
  } catch { return ""; }
}
/** creer(remarque) → fichier | null. Défaut trouvé : UNE seule 2e image, avec la correction demandée ; encore mauvaise → la 2e est gardée
 *  sauf si elle montre un autre pays ou une personnalité (null : pas de fond plutôt qu'une fausse image). */
export async function imageControlee(creer, infos, opt) {
  const f = await creer(""); if (!f) return null;
  const d = await defautImage(f, infos, opt); if (!d) return f;
  console.log(`  miniature : 1re image refusée — ${d} → nouvelle image`);
  const g = await creer(`\nCORRECTION: a previous image was rejected: ${d}. Avoid this problem and show the real subject of the story in the right country.`);
  if (!g) return /autre pays|personnalité/.test(d) ? null : f;
  const e = await defautImage(g, infos, opt); if (e) console.log(`  miniature : 2e image — ${e}`);
  return /autre pays|personnalité/.test(e) ? null : g;
}
