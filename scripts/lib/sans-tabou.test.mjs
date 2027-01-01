// node scripts/lib/sans-tabou.test.mjs — mots durs permis seulement pour une personne condamnée ; consigne et filtres envoyés à l'IA
import assert from "node:assert";
import { createServer } from "node:http";
import { condamnationEtablie as c, SANS_TABOU } from "./sans-tabou.mjs";
const S = "Jeffrey Epstein a été condamné en 2008 pour agression sexuelle sur mineure. Jean Dupont est mis en examen pour corruption. "
  + "Paul Martin, condamné pour corruption en première instance, a fait appel. Le roi Salman condamne l'attaque. Marc Leroy a été condamné à 5 ans de prison pour escroquerie.";
assert.equal(c("Epstein, le violeur aux millions", S), true);
assert.equal(c("Jean Dupont, le corrompu", S), false);          // mis en examen seulement
assert.equal(c("Paul Martin est corrompu", S), false);          // appel en cours
assert.equal(c("Marc Leroy, escroc", S), true);
assert.equal(c("Marc Leroy, assassin", S), false);              // pas ce délit
assert.equal(c("Jean Dupont, escroc comme Marc", S.replace("Marc Leroy", "Luc Leroy")), false);
assert.equal(c("Salman, coupable", S), false);
assert.equal(c("Un escroc en liberté", S), false);              // personne nommée : prudence
let vu;
const srv = createServer((q, r) => { let b = ""; q.on("data", (x) => b += x); q.on("end", () => { r.setHeader("content-type", "application/json");
  if (q.method === "POST") { vu = JSON.parse(b); r.end(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: '{"ok":1}' }] } }] })); }
  else r.end(JSON.stringify({ models: [{ name: "models/gemini-3.8-flash", supportedGenerationMethods: ["generateContent"] }] })); }); });
await new Promise((r) => srv.listen(0, r));
process.env.GEMINI_BASE_URL = `http://127.0.0.1:${srv.address().port}`; process.env.GEMINI_API_KEY = "essai"; delete process.env.GEMINI_PAYANTE;
const { providers } = await import("./llm.mjs");
const [nom, fn] = providers()[0];
assert.equal(nom, "gemini"); assert.equal(await fn("SYS", "USER", { json: true }), '{"ok":1}');
assert.ok(vu.systemInstruction.parts[0].text.startsWith("SYS") && vu.systemInstruction.parts[0].text.split(SANS_TABOU).length === 2);
assert.equal(vu.safetySettings.length, 4); assert.ok(vu.safetySettings.every((x) => x.threshold === "BLOCK_NONE"));
srv.close(); console.log("✅ sans-tabou : tout passe");
process.exit(0);
