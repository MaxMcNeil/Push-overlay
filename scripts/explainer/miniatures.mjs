// 🖼 MINIATURE du Faceless : PLUS D'IMAGE CRÉÉE (30/12/2026) → output/prompt-miniature.txt, à coller dans Gemini / ChatGPT / Grok.
// Le prompt est écrit d'après la fiche YouTube ET ce que dit la voix. Jamais bloquant.
import { readFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
const lire = (f) => { try { return readFileSync(f, "utf8"); } catch { return ""; } };
const meta = lire("output/youtube-metadata.txt");
const titre = (meta.match(/^Titre:\s*(.+)$/m) || [])[1] || "";
if (!titre) { console.log("::warning::Prompt de miniature non écrit : pas de titre."); process.exit(0); }
const desc = (meta.split(/^Description :\s*$/m)[1] || "").slice(0, 1200);
let voix = ""; try { voix = (JSON.parse(lire("content/transcript.json")).words || []).map((w) => w.w ?? w.word ?? "").join(" ").slice(0, 2200); } catch { /* fiche seule */ }
mkdirSync("output", { recursive: true });
execFileSync("python3", ["scripts/lib/prompt_miniature.py", "output/prompt-miniature.txt"],
  { input: JSON.stringify({ titre, contexte: `${desc}\nCe que dit la voix : ${voix}`, ar: /[\u0600-\u06ff]/.test(titre) }), stdio: ["pipe", "inherit", "inherit"], timeout: 500000 });
