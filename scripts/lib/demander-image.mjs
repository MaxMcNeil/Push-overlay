// node scripts/lib/demander-image.mjs <consigne.txt> <image.jpg> → la réponse JSON de Gemini sur la dernière ligne (coût compté).
import { readFileSync } from "node:fs";
import { callGemini, parseJson } from "./llm.mjs";
const [, , q, img] = process.argv;
try {
  const parts = [{ inlineData: { mimeType: "image/jpeg", data: readFileSync(img).toString("base64") } }];
  const j = parseJson(await callGemini("Tu contrôles des images de presse. Réponds uniquement en JSON valide.", readFileSync(q, "utf8"),
    { parts, temperature: 0, maxTokens: 3000, timeoutMs: 90000, deadline: Date.now() + 200000 }));
  process.stdout.write("\n" + JSON.stringify(j) + "\n");
  process.exit(0);
} catch (e) { console.error(String(e.message).slice(0, 200)); process.exit(1); }
