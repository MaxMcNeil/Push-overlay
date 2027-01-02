// node scripts/lib/demander-image.mjs <consigne.txt> [image.jpg] → la réponse JSON de Gemini sur la dernière ligne (coût compté).
import { readFileSync, writeSync } from "node:fs";
import { callGemini, parseJson } from "./llm.mjs";
const [, , q, img] = process.argv;
try {
  const parts = img ? [{ inlineData: { mimeType: "image/jpeg", data: readFileSync(img).toString("base64") } }] : [];   // sans image : demande de texte
  const j = parseJson(await callGemini(img ? "Tu contrôles des images de presse. Réponds uniquement en JSON valide." : "Réponds uniquement en JSON valide.", readFileSync(q, "utf8"),
    { parts, temperature: img ? 0 : 0.9, maxTokens: img ? 3000 : 6000, timeoutMs: 90000, deadline: Date.now() + 200000 }));
  // le tableau des coûts s'imprime à la sortie du programme : la réponse doit venir APRÈS lui (02/01/2027 : sinon l'appelant lisait
  // le tableau au lieu de la réponse → contrôle final et prompt de miniature « IA indisponible » alors que l'IA avait répondu)
  process.on("exit", () => writeSync(1, "\n" + JSON.stringify(j) + "\n"));
  process.exit(0);
} catch (e) { console.error(String(e.message).slice(0, 200)); process.exit(1); }
