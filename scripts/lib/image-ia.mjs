// 🎨 IMAGE CRÉÉE PAR L'IA (Gemini image / Nano Banana, clé payante) — règle du 28/12/2026 : toute miniature est créée,
// jamais une capture ni une image de la vidéo. Renvoie le chemin du fichier, ou null (avec la raison dans le journal).
import { writeFileSync } from "node:fs";
import path from "node:path";
import { geminiKeys, modePayant } from "./llm.mjs";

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
