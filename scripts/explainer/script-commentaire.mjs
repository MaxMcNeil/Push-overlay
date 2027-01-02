// scripts/explainer/script-commentaire.mjs — retrouve le SCRIPT que tu as lu (commentaire d'une vidéo, sans visage).
// 1) joint par le téléphone (input/script/ : script-prompteur.txt) ; 2) sinon, repris dans le dépôt du prompteur : parmi les
// derniers commentaires écrits, celui dont les passages ont EXACTEMENT les durées des extraits déposés (impossible de se
// tromper de script). Rien trouvé → null : le montage se fait comme avant, à l'oreille.
import { execFileSync } from "child_process";
import { existsSync, readFileSync, readdirSync } from "fs";
import path from "path";
import { lireScript, numeroExtrait } from "./annonces.mjs";

const DEPOT = process.env.DEPOT_PROMPTEUR || "MaxMcNeil/OSINT-teleprompter-";
const duree = (f) => { try { return Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { encoding: "utf8" })) || 0; } catch { return 0; } };
/** passages (start, end, n) ↔ durées réelles des extraits { n: secondes } */
export function memesDurees(passages, D) {
  const n = Object.keys(D); if (!n.length || (passages || []).length < n.length) return false;
  return n.every((k) => { const p = passages.find((x) => Number(x.n) === Number(k)); return p && Math.abs(Number(p.end) - Number(p.start) - D[k]) < 0.35; });
}
async function gh(url, brut) {
  const h = { "user-agent": "faceless", accept: brut ? "application/vnd.github.raw" : "application/vnd.github+json" };
  for (const t of [process.env.GH_TOKEN || process.env.GITHUB_TOKEN, ""]) {          // dépôt public : lisible aussi sans jeton
    const r = await fetch(url, { headers: t ? { ...h, authorization: `Bearer ${t}` } : h, signal: AbortSignal.timeout(25000) }).catch(() => null);
    if (r?.ok) return brut ? r.text() : r.json();
  }
  return null;
}
export async function scriptDuCommentaire({ clips = "input/clips", joint = "input/script", lire = gh } = {}) {
  const D = {}; for (const f of existsSync(clips) ? readdirSync(clips) : []) { const n = numeroExtrait(f); if (n) D[n] = duree(path.join(clips, f)); }
  if (!Object.keys(D).length) return null;
  const fini = (txt, nom) => { const s = lireScript(txt); return s.reperes.length && s.mots.length > 20 ? { ...s, nom } : null; };
  const fj = path.join(joint, "script-prompteur.txt");
  if (existsSync(fj)) { const s = fini(readFileSync(fj, "utf8"), "joint par le téléphone"); if (s) return s; }
  const A = `https://api.github.com/repos/${DEPOT}`, arbre = await lire(`${A}/git/trees/main:prompter`);
  const dos = (arbre?.tree || []).filter((x) => x.type === "tree" && /_commentaire/.test(x.path)).map((x) => x.path).sort().reverse().slice(0, 15);
  for (const d of dos) {
    const u = (f) => `${A}/contents/prompter/${encodeURIComponent(d)}/${f}`;
    let j = null; try { j = JSON.parse(await lire(u("passages.json"), true)); } catch { continue; }
    if (!j || !memesDurees(j.passages, D)) continue;
    return fini(await lire(u("script_teleprompter.txt"), true), d);
  }
  return null;
}
