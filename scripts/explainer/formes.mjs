// scripts/explainer/formes.mjs — LES CADRES S'ADAPTENT AUX VISAGES (02/01/2027).
// Avant : un carré pris au milieu de l'image, découpé en losange / étoile… → deux personnes côte à côte = deux visages coupés.
// Maintenant : 1) visages.py mesure chaque tête (cheveux et menton compris) pendant tout l'extrait ; 2) ici on cherche la
// découpe ET les proportions du cadre pour que CHAQUE tête tienne entière DANS la forme ; 3) deux personnes = la même forme,
// étirée en largeur et plus grande à l'écran. Une forme qui couperait une tête laisse sa place à la suivante.
import { execFileSync } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const arc = (n, f) => Array.from({ length: n + 1 }, (_, k) => f(k / n));
const P = (x, y) => [x, y];
/** formes de base dans un carré 0–1 (sens horaire depuis le haut) ; les points en x = 0,5 / y = 0,5 sont les milieux */
const BASE = [
  /* 0 cercle   */ arc(48, (t) => P(0.5 + 0.5 * Math.sin(t * 2 * Math.PI), 0.5 - 0.5 * Math.cos(t * 2 * Math.PI))).slice(0, -1),
  /* 1 arche    */ [...arc(24, (t) => P(0.5 - 0.5 * Math.cos(t * Math.PI), 0.38 - 0.38 * Math.sin(t * Math.PI))), P(1, 0.96), P(0.96, 1), P(0.04, 1), P(0, 0.96)],
  /* 2 étoile 8 */ [[50, 0], [65.7, 12.1], [85.4, 14.6], [87.9, 34.3], [100, 50], [87.9, 65.7], [85.4, 85.4], [65.7, 87.9], [50, 100], [34.3, 87.9], [14.6, 85.4], [12.1, 65.7], [0, 50], [12.1, 34.3], [14.6, 14.6], [34.3, 12.1]].map(([x, y]) => P(x / 100, y / 100)),
  /* 3 hexagone */ [[25, 0], [75, 0], [100, 50], [75, 100], [25, 100], [0, 50]].map(([x, y]) => P(x / 100, y / 100)),
  /* 4 losange  */ [[50, 0], [100, 50], [50, 100], [0, 50]].map(([x, y]) => P(x / 100, y / 100)),
  /* 5 plaque à coins creusés (cartouche ancien) : la plus généreuse, ne coupe que les coins */
  (() => { const r = 0.11, c = (cx, cy, a0) => arc(8, (t) => { const a = a0 - t * Math.PI / 2; return P(cx + r * Math.cos(a), cy + r * Math.sin(a)); });
    return [...c(1, 0, Math.PI), ...c(1, 1, -Math.PI / 2), ...c(0, 1, 0), ...c(0, 0, Math.PI / 2)]; })(),
];
export const NB_FORMES = 5, PLAQUE = 5;
/** La forme k étirée aux proportions A (largeur / hauteur) SANS déformer ses bords : seul le milieu s'allonge. Points en 0–1. */
export function forme(k, A = 1) {
  const out = [], eps = 1e-6, mX = A > 1 ? A - 1 : 0, mY = A < 1 ? 1 / A - 1 : 0, L = 1 + mX, H = 1 + mY;
  const push = (x, y) => out.push(P(x / L, y / H));
  BASE[k].forEach(([x, y]) => {
    const X = Math.abs(x - 0.5) < eps ? null : x > 0.5 ? x + mX : x, Y = Math.abs(y - 0.5) < eps ? null : y > 0.5 ? y + mY : y;
    if (X === null && mX) { const a = [0.5, 0.5 + mX]; (y < 0.5 ? a : a.reverse()).forEach((q) => push(q, y < 0.5 ? y : y + mY)); }
    else if (Y === null && mY) { const a = [0.5, 0.5 + mY]; (x > 0.5 ? a : a.reverse()).forEach((q) => push(x > 0.5 ? x + mX : x, q)); }
    else push(X === null ? 0.5 : X, Y === null ? 0.5 : Y);
  });
  return out;
}
export function dedans(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [d, e] = poly[j]; if ((b > y) !== (e > y) && x < ((d - a) * (y - b)) / (e - b) + a) c = !c; }
  return c;
}
const TOUR = arc(20, (t) => [Math.cos(t * 2 * Math.PI), Math.sin(t * 2 * Math.PI)]).slice(0, -1);
/** toutes les têtes (avec un peu d'air) entièrement dans la forme pour cette découpe ? */
export function tient(poly, c, tetes, air = 1.07) {
  return tetes.every((t) => TOUR.every(([a, b]) => dedans(poly, (t.cx + a * t.rx * air - c.x) / c.w, (t.cy + b * t.ry * air - c.y) / c.h)));
}
const PROPS = [1, 1.15, 1.3, 1.5, 1.7];
const ecran = (A) => { const h = Math.min(760, 920 / A); return { w: h * A, h }; };      // place disponible à l'écran (deux formats)
/** la plus petite découpe (= têtes les plus grandes) où la forme k, aux proportions A, contient toutes les têtes */
function chercher(k, A, v, e) {
  // e > 0 : tête collée au bord de l'image d'origine → le cadre DÉBORDE de l'image (fond flouté derrière) au lieu de couper la tête
  const [a0, b0, a1, b1] = v.zone, mx = e * (b1 - b0), [x0, y0, x1, y1] = [a0 - mx, b0 - mx, a1 + mx, b1 + mx], W = x1 - x0, H = y1 - y0, T = v.tetes, poly = forme(k, A);
  const u = [Math.min(...T.map((t) => t.cx - t.rx)), Math.min(...T.map((t) => t.cy - t.ry)), Math.max(...T.map((t) => t.cx + t.rx)), Math.max(...T.map((t) => t.cy + t.ry))];
  const hm = Math.min(H, W / A), h0 = Math.min(hm, Math.max(u[3] - u[1], (u[2] - u[0]) / A, 2 * Math.max(...T.map((t) => t.ry)) / 0.66));
  const cx = (u[0] + u[2]) / 2, cy = (u[1] + u[3]) / 2;
  for (let h = h0; ; h = Math.min(hm, h * 1.04)) {
    const w = h * A;
    for (const dy of [0.06, 0, 0.12, -0.06, 0.18, -0.12, 0.25]) for (const dx of [0, 0.06, -0.06, 0.12, -0.12]) {
      const c = { x: Math.max(x0, Math.min(x1 - w, cx - w / 2 + dx * w)), y: Math.max(y0, Math.min(y1 - h, cy - h / 2 + dy * h)), w, h };
      if (tient(poly, c, T)) return { c, poly, k, A, note: (ecran(A).h / h) * Math.max(...T.map((t) => t.ry)) * (1 - 1.3 * e) };
    }
    if (h >= hm - 1e-6) return null;
  }
}
/** Choix du cadre. voulue = forme prévue dans la rotation ; deja = forme de l'extrait précédent (jamais deux fois de suite).
 *  → { forme, crop:{x,y,w,h} en fraction de l'image, A, poly:[[x,y]…], visages } */
export function cadre(v, voulue = 0, deja = -1) {
  const fin = (r, n) => ({ forme: r.k, A: Number((r.c.w / r.c.h).toFixed(3)), visages: n, poly: r.poly.map(([x, y]) => [Number(x.toFixed(4)), Number(y.toFixed(4))]),
    crop: { x: r.c.x / v.w, y: r.c.y / v.h, w: r.c.w / v.w, h: r.c.h / v.h } });
  const [x0, y0, x1, y1] = v.zone;
  if (v.tetes.length) {
    const R = []; for (let k = 0; k < NB_FORMES + 1; k++) { let b = null; for (const A of PROPS) for (const e of [0, 0.06, 0.12, 0.2, 0.3, 0.45]) { const r = chercher(k, A, v, e); if (!r) continue; if (!b || r.note > b.note) b = r; break; } if (b) R.push(b); }
    if (R.length) {
      const max = Math.max(...R.map((r) => r.note)), ordre = Array.from({ length: NB_FORMES }, (_, i) => (voulue + i) % NB_FORMES).concat(PLAQUE);
      const bon = (q, libre) => ordre.map((k) => R.find((r) => r.k === k)).find((r) => r && r.note >= q * max && (libre || r.k !== deja));
      return fin(bon(0.72) || bon(0) || bon(0, true), v.tetes.length);
    }
  }
  // aucun visage trouvé (paysage, document, dos) ou têtes collées aux bords : TOUTE l'image utile, dans la plaque (coins seuls)
  const W = x1 - x0, H = y1 - y0, A = Math.max(0.8, Math.min(1.78, W / H)), w = Math.min(W, H * A), h = w / A;
  return fin({ k: PLAQUE, poly: forme(PLAQUE, A), c: { x: x0 + (W - w) / 2, y: y0 + (H - h) / 2, w, h } }, v.tetes.length);
}
const ICI = path.dirname(fileURLToPath(import.meta.url)), VU = new Map();
/** mesure d'un extrait (mémorisée) ; null si impossible → le cadre montre toute l'image, jamais un visage coupé */
export function visages(src, ss, dur) {
  const cle = `${src}|${ss}|${dur}`; if (VU.has(cle)) return VU.get(cle);
  let r = null;
  try { r = JSON.parse(execFileSync("python3", [path.join(ICI, "visages.py"), src, String(ss || 0), String(dur)], { encoding: "utf8", timeout: 300000, stdio: ["ignore", "pipe", "ignore"] }).trim().split("\n").pop()); } catch { /* mesure impossible */ }
  VU.set(cle, r); return r;
}
