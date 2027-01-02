// node scripts/lib/memoire-ia.test.mjs — la même question n'est payée qu'une fois ; une question différente est bien reposée
import http from "http"; import { mkdtempSync, rmSync } from "fs"; import os from "os"; import path from "path"; import { execFileSync } from "child_process"; import assert from "assert";
if (process.argv[2] === "enfant") {
  const { callGemini, parseJson } = await import("./llm.mjs"); const out = [];
  for (const q of JSON.parse(process.argv[3])) out.push(await callGemini("sys", q.u, { temperature: 0.3, maxTokens: 100, parts: q.p }));
  console.log("SORTIE" + JSON.stringify(out)); process.exit(0);
}
let n = 0;
const srv = http.createServer((q, r) => { if (q.method === "GET") { r.setHeader("content-type", "application/json"); return r.end('{"models":[]}'); } q.resume(); q.on("end", () => { n++; r.setHeader("content-type", "application/json"); r.end(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: `{"r":${n}}` }] } }] })); }); });
await new Promise((ok) => srv.listen(0, ok));
const dir = mkdtempSync(path.join(os.tmpdir(), "mem-"));
const { execFile } = await import("child_process");
const run = (qs, env = {}) => new Promise((ok, ko) => execFile(process.execPath, [new URL(import.meta.url).pathname, "enfant", JSON.stringify(qs)], { env: { ...process.env, GEMINI_BASE_URL: `http://127.0.0.1:${srv.address().port}`, GEMINI_API_KEY: "x", GEMINI_MODEL: "gemini-flash-latest", IA_MEMOIRE_DIR: dir, ...env } }, (e, so) => (e ? ko(e) : ok(JSON.parse(so.split("SORTIE")[1].split("\n")[0])))));
const img = (d) => [{ inlineData: { mimeType: "image/jpeg", data: d } }];
const Q = [{ u: "a" }, { u: "b" }, { u: "a" }, { u: "c", p: img("AAA") }];
const r1 = await run(Q); assert.equal(n, 4); assert.notEqual(r1[0], r1[2]);
const r2 = await run(Q); assert.equal(n, 4, "relance : rien n'est repayé"); assert.deepEqual(r1, r2);
await run([{ u: "c", p: img("BBB") }]); assert.equal(n, 5, "autre image : nouvelle question");
await run(Q, { IA_MEMOIRE: "non" }); assert.equal(n, 9, "tout redemander");
await run([{ u: "a" }], { IA_MEMOIRE_DIR: "" }); assert.equal(n, 10, "autres workflows : rien ne change");
srv.close(); rmSync(dir, { recursive: true, force: true }); console.log("✅ mémoire IA : tout passe");
