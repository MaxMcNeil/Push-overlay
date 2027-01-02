// scripts/lib/memoire-ia.mjs — NE JAMAIS REPAYER LA MÊME QUESTION (02/01/2027).
// Relancer la même voix (panne, correction du montage…) reposait à Gemini les mêmes questions, au même prix. Ici chaque réponse
// payée est gardée (dossier IA_MEMOIRE_DIR, conservé d'un lancement à l'autre par GitHub) et resservie à l'identique si la question
// est EXACTEMENT la même : texte, images, son, réglages. Un mot change → nouvelle question, nouvelle réponse.
// Même question posée 2 fois dans un run (1re réponse illisible) : la 2e réponse est gardée à part, l'ordre est respecté.
// Sans IA_MEMOIRE_DIR (tous les autres workflows) : rien ne change. « IA_MEMOIRE=non » : tout redemander.
import { createHash } from "crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "fs";
import path from "path";

const vu = new Map(); let servies = 0, neuves = 0, dit = false;
const actif = () => process.env.IA_MEMOIRE_DIR && !/^non$/i.test(process.env.IA_MEMOIRE || "");
export function cle(sys, user, ctx = {}) {
  const h = createHash("sha256");
  for (const x of [sys, user, ctx.temperature ?? "", ctx.maxTokens ?? "", ctx.json ?? "", ctx.fort ?? "", ctx.thinking ?? "", JSON.stringify(ctx.audio ?? null), JSON.stringify(ctx.parts ?? null)]) h.update(String(x)).update("\0");
  return h.digest("hex").slice(0, 40);
}
export async function avecMemoire(sys, user, ctx, demander) {
  if (!actif()) return demander();
  let f = null;
  try {
    const k = cle(sys, user, ctx), n = (vu.get(k) || 0) + 1; vu.set(k, n);
    f = path.join(process.env.IA_MEMOIRE_DIR, `${k}-${n}.json`);
    if (existsSync(f)) {
      const t = JSON.parse(readFileSync(f, "utf8")).texte;
      if (typeof t === "string" && t) { servies++; bilan(); return t; }
    }
  } catch { /* mémoire illisible : on demande normalement */ }
  const t = await demander();
  if (f && typeof t === "string" && t) try {
    mkdirSync(path.dirname(f), { recursive: true });
    const tmp = `${f}.${process.pid}.tmp`; writeFileSync(tmp, JSON.stringify({ texte: t })); renameSync(tmp, f); neuves++; bilan();
  } catch { /* jamais bloquant */ }
  return t;
}
function bilan() {
  if (dit) return; dit = true;
  process.on("exit", () => console.error(`💾 Mémoire IA : ${servies} réponse(s) déjà payée(s) réutilisée(s), ${neuves} nouvelle(s)`));
}
