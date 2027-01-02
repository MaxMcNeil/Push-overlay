// scripts/lib/paysage.mjs — une vidéo VERTICALE d'une personne rendue comme si elle avait été FILMÉE À L'HORIZONTALE (02/01/2027).
// Le travail d'image est dans scripts/paysage.py (suivi du visage, décor étendu). Ici : le fichier prêt + la zone du visage.
// Pas de visage, trop près, erreur → null : l'ancienne mise en page reste.
import { spawnSync } from "child_process";
import { mkdirSync } from "fs";
import { visages } from "../explainer/formes.mjs";

export function cadrerPaysage(video, info, duree) {
  mkdirSync("content", { recursive: true });
  const fichier = "content/paysage.mp4";
  const r = spawnSync("python3", ["scripts/paysage.py", video, fichier, String(info.fps || 30), String(info.width), String(info.height)], { encoding: "utf8", timeout: 45 * 60000 });
  console.log(`Plan horizontal : ${(r.stdout || r.stderr || "sans réponse").trim().split("\n").pop().slice(0, 200)}`);
  if (r.status !== 0) return null;
  const v = visages(fichier, 0, duree), T = v?.tetes || [];
  const g = T.length ? Math.min(...T.map((t) => t.cx - t.rx)) / v.w : 0.3, d = T.length ? Math.max(...T.map((t) => t.cx + t.rx)) / v.w : 0.7;
  const a = T.length ? Math.min(...T.map((t) => t.cy - t.ry)) / v.h : 0.05, b = T.length ? Math.max(...T.map((t) => t.cy + t.ry)) / v.h : 0.85;
  return { fichier, tetes: T.length, face: { x0: g, x1: d, y0: a, y1: b, cx: (g + d) / 2 } };
}
