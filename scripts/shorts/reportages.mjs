// scripts/shorts/reportages.mjs — coupe les REPORTAGES (📼) retrouvés par depuis-script.mjs dans l'enregistrement du live.
// Pour chacun : out-reportages/reportage-<id>-<titre>.mp4 (HORIZONTAL 1920×1080, coupe précise), une miniature 1280×720 SANS
// photo (titre choc sur fond sombre, aux couleurs de la chaîne) et un .txt prêt à coller : titre, description, hashtags, tags.
// Un reportage qui échoue n'empêche jamais les autres ni les Shorts.
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from "fs";
import { execFileSync } from "child_process";
import path from "path";
import { findVideo } from "../lib/util.mjs";

const R = existsSync("shorts/reportages.json") ? JSON.parse(readFileSync("shorts/reportages.json", "utf8")) : { reportages: [] };
const src = findVideo();
const OUT = "out-reportages";
mkdirSync(OUT, { recursive: true });
if (!R.reportages.length || !src) { console.log("Aucun reportage à couper."); process.exit(0); }
const ar = R.lang === "ar";
const slug = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "reportage";
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

async function miniature(titre, fichier, portrait, pays = []) {
  const { htmlDrapeaux } = await import("../lib/drapeaux.mjs");
  const { Chrome } = await import("../explainer/render.mjs");
  const F = path.resolve("templates/explainer/fonts");
  const marque = R.chaine || (ar ? "" : "Le Journal du NON");
  const html = `<!doctype html><html dir="${ar ? "rtl" : "ltr"}"><head><meta charset="utf-8"><style>
@font-face{font-family:T;font-weight:900;src:url(file://${F}/${ar ? "cairo-arabic-900-normal.woff2" : "inter-tight-latin-900-normal.woff2"}),url(file://${F}/inter-tight-latin-ext-900-normal.woff2)}
html,body{margin:0;width:1280px;height:720px;overflow:hidden;background:#07080b}
.f{position:absolute;inset:0;background:radial-gradient(ellipse at ${ar ? "80%" : "20%"} 30%,#5a0a0a 0%,#1a0405 45%,#07080b 80%)}
.b{position:absolute;top:0;${ar ? "right" : "left"}:0;width:22px;height:100%;background:#e10600}
.k{position:absolute;top:48px;${ar ? "right" : "left"}:70px;font:900 34px T,sans-serif;color:#fff;background:#e10600;padding:6px 20px;letter-spacing:${ar ? 0 : 2}px}
.t{position:absolute;${ar ? "right" : "left"}:70px;${ar ? "left" : "right"}:60px;top:140px;bottom:90px;display:flex;align-items:center;
  font:900 ${ar ? 92 : 86}px/1.12 T,sans-serif;color:#fff;text-transform:${ar ? "none" : "uppercase"};text-shadow:0 6px 30px #000}
.t span{display:block}
.m{position:absolute;bottom:34px;${ar ? "right" : "left"}:70px;font:900 28px T,sans-serif;color:#ff4b3e}
.p{position:absolute;top:0;right:0;height:720px;width:560px;background:url(file://${portrait || ""}) center 30%/cover no-repeat;
  -webkit-mask-image:linear-gradient(to right,transparent 0,#000 110px)}
${portrait ? ".t{right:540px!important;font-size:104px}" : ""}${pays.length ? `.t{top:${ar ? 220 : 140}px}` : ""}
</style></head><body><div class="f"></div><div class="b"></div>${portrait ? '<div class="p"></div>' : ""}<div class="k">${ar ? "عاجل · تقرير" : "ENQUÊTE"}</div>
${htmlDrapeaux(pays, { cote: ar ? "left" : "right", haut: 40, largeur: 200 })}<div class="t"><span id="t">${esc(titre)}</span></div><div class="m">${esc(marque)}</div>
<script>const t=document.getElementById("t"),b=t.parentElement;let s=parseFloat(getComputedStyle(t).fontSize);
while((t.scrollHeight>b.clientHeight||t.scrollWidth>b.clientWidth)&&s>40){s-=4;t.style.fontSize=s+"px"}</script></body></html>`;
  const f = path.resolve(`${OUT}/_mini.html`);
  writeFileSync(f, html);
  const ch = new Chrome();
  try {
    await ch.start(1280, 720);
    await ch.send("Page.navigate", { url: "file://" + f });
    for (let i = 0; i < 100; i++) { if (await ch.eval("document.readyState==='complete'&&document.fonts.status==='loaded'")) break; await new Promise((r) => setTimeout(r, 50)); }
    await new Promise((r) => setTimeout(r, 300));
    const r = await ch.send("Page.captureScreenshot", { format: "jpeg", quality: 92, clip: { x: 0, y: 0, width: 1280, height: 720, scale: 1 } });
    writeFileSync(fichier, Buffer.from(r.data, "base64"));
  } finally { ch.stop(); }
}

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
// LIVE VERTICAL en français (fond vert derrière toi) : le reportage n'est JAMAIS publié « vertical au centre sur fond flou ».
// Il est coupé tel quel (vertical, propre, écran du live coupé pendant le passage) sous le nom moi-reportage-… et part dans
// la chaîne fond vert → Montage LV final HORIZONTAL (toi détouré sur ton décor 16:9, titres, chiffres, animations, miniature
// avec ton visage) → Première programmée. Il n'entre donc pas dans la publication directe de l'après-live.
let vertical = false;
try {
  const [w, h] = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", src]).toString().trim().split(",").map(Number);
  vertical = h > w * 1.05;
} catch { /* format inconnu : comportement habituel */ }
const viaMontage = vertical && !ar && (process.env.REPORTAGES_VIA_MONTAGE || "oui") !== "non";
if (viaMontage) console.log("Live vertical (fr) : reportages coupés tels quels pour la chaîne fond vert → Montage horizontal → Première.");
// passages HORS DOSSIER (réponses aux commentaires, bloc relu) repérés par depuis-script.mjs : retirés de la vidéo
// (coupe nette sur une pause, son et image ensemble). Rien à retirer → exactement la coupe habituelle.
function selecteurs(x) {
  const c = (x.coupes || []).map(([p, q]) => [Math.max(0, p - x.start), q - x.start]).filter(([p, q]) => q > p && q > 0 && p < x.end - x.start);
  if (!c.length) return null;
  const e = c.map(([p, q]) => `between(t,${p.toFixed(3)},${q.toFixed(3)})`).join("+");
  return { v: `select='not(${e})',setpts=N/FRAME_RATE/TB`, a: `aselect='not(${e})',asetpts=N/SR/TB`, retire: c.reduce((t, [p, q]) => t + q - p, 0), n: c.length };
}
// BANDE TITRE du live (PNG en haut, affichée tout le live) : jamais dans une Première (fond vert → Montage : elle se
// retrouverait dans ton cadre). Retirée par un léger recadrage, même format.
let titreH = 0;
try { titreH = Number(execFileSync("python3", ["scripts/shorts/ecran_incruste.py", "--titre", src]).toString().trim()) || 0; } catch {}
const CROP_TITRE = titreH > 0 ? (() => { const { w, h } = (() => { try { const o = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", src]).toString().trim().split(","); return { w: +o[0], h: +o[1] }; } catch { return { w: 1080, h: 1920 }; } })();
  return `crop=trunc(iw*${(1 - titreH).toFixed(3)}/2)*2:trunc(ih*${(1 - titreH).toFixed(3)}/2)*2:(iw-ow)/2:trunc(ih*${titreH.toFixed(3)}),scale=${w}:${h}:flags=lanczos`; })() : "";
if (titreH < 0) console.log("::warning::Bande titre du live posée trop bas (sous 20 % de la hauteur) : la retirer couperait ta tête → gardée dans les Premières. Remonte-la dans OBS pour les prochains lives.");
if (CROP_TITRE) console.log(`Bande titre du live détectée en haut (${Math.round(titreH * 100)} % de la hauteur) : retirée des Premières.`);
let ok = 0;
for (const x of R.reportages) {
  if (viaMontage) {
    const base = `${OUT}/moi-reportage-${x.id}-${slug(x.titre)}`;
    try {
      // écran du live encore incrusté au début ? (le fond vert ne se détourerait pas) → on démarre juste après (8 s max)
      try {
        const o = execFileSync("python3", ["scripts/shorts/ecran_incruste.py", src, String(x.start), String(x.end), "8"]).toString().trim();
        if (/^[\d.]+$/.test(o) && Number(o) > 0) {
          if (Number(o) >= 8) console.log(`::warning::Reportage ${x.id} : l'écran du live reste incrusté plus de 8 s au début — à vérifier`);
          else { x.start += Number(o) + 0.3; console.log(`  (reportage ${x.id} : ${o} s d'écran du live retirées au début)`); }
        }
      } catch { /* contrôle facultatif */ }
      // écran du live affiché PENDANT le passage (script relu sans « caméra seule », mauvaise version du script…) : une
      // Première avec des bouts de bandeau coupés dans le cadre est pire que pas de Première → pas de Première
      try {
        const c = execFileSync("python3", ["scripts/shorts/ecran_incruste.py", "--couverture", src, String(x.start), String(x.end)]).toString().trim();
        if (/^[\d.]+$/.test(c) && Number(c) > 0.12) {
          console.log(`::warning::Reportage ${x.id} « ${x.titre} » : l'écran du live est affiché sur ${Math.round(Number(c) * 100)} % du passage — PAS de Première (texte du bandeau coupé dans le cadre). Les Shorts restent faits.`);
          continue;
        }
      } catch { /* contrôle facultatif */ }
      const S = selecteurs(x), d = x.end - x.start - (S?.retire || 0);   // -t après -i = durée de SORTIE (après retraits)
      if (S) console.log(`  (reportage ${x.id} : ${S.n} passage(s) hors dossier retiré(s), ${Math.round(S.retire)} s)`);
      execFileSync("ffmpeg", ["-y", "-v", "error", "-ss", x.start.toFixed(3), "-i", src, "-t", d.toFixed(3), "-map", "0:v:0", "-map", "0:a:0?",
        ...(S || CROP_TITRE ? ["-vf", [S?.v, CROP_TITRE].filter(Boolean).join(",")] : []),
        "-af", `${S ? S.a + "," : ""}afade=t=in:d=0.3,afade=t=out:st=${Math.max(0, d - 0.4).toFixed(3)}:d=0.4`,
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", `${base}.mp4`], { stdio: "inherit" });
      x.fichier = path.basename(`${base}.mp4`);
      x.via_montage = true;
      writeFileSync(`${base}.txt`, [`TITRE : ${x.titre}`, "", "DESCRIPTION :", x.description, "", (x.hashtags || []).join(" "), "", (x.tags || []).join(", "), "",
        `(coupé de ${fmt(x.start)} à ${fmt(x.end)} dans l'enregistrement du live — ${fmt(d)}) — part en Montage LV final horizontal, puis en Première.`].join("\n") + "\n");
      console.log(`  ✓ reportage ${x.id} « ${x.titre} » — ${fmt(d)} (pour Montage horizontal)`);
      ok++;
    } catch (e) { console.log(`::warning::Reportage ${x.id} non coupé (${String(e.message).slice(0, 160)})`); }
    continue;
  }
  const base = `${OUT}/reportage-${x.id}-${slug(x.titre)}`;
  try {
    // -ss avant -i + ré-encodage : coupe précise et rapide même dans un live de plusieurs heures ; fondus son 0,3 s
    const S = selecteurs(x), d = x.end - x.start - (S?.retire || 0);   // -t après -i = durée de SORTIE (après retraits)
    if (S) console.log(`  (reportage ${x.id} : ${S.n} passage(s) hors dossier retiré(s), ${Math.round(S.retire)} s)`);
    // reportage toujours HORIZONTAL 1920×1080 : live vertical → image entière au centre, côtés remplis par la même image floutée
    const fc = `[0:v]${S ? S.v + "," : ""}${CROP_TITRE ? CROP_TITRE + "," : ""}split[a][b];[a]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,boxblur=40:6,eq=brightness=-0.18:saturation=0.8[bg];` +
      `[b]scale=1920:1080:force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p[v]`;
    execFileSync("ffmpeg", ["-y", "-v", "error", "-ss", x.start.toFixed(3), "-i", src, "-t", d.toFixed(3), "-filter_complex", fc, "-map", "[v]", "-map", "0:a:0?",
      "-af", `${S ? S.a + "," : ""}afade=t=in:d=0.3,afade=t=out:st=${Math.max(0, d - 0.4).toFixed(3)}:d=0.4`,
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", `${base}.mp4`], { stdio: "inherit" });
    // fr : TON portrait (pris pendant un silence, de face, regard caméra) ; ar : jamais ta photo
    let portrait = null;
    if (!ar && existsSync("content/transcript.json")) {
      try {
        execFileSync("python3", ["scripts/shorts/portrait.py", src, String(x.start), String(x.end), "content/transcript.json", `${base}.portrait.jpg`], { stdio: "inherit" });
        portrait = path.resolve(`${base}.portrait.jpg`);
      } catch { console.log(`  (reportage ${x.id} : aucun portrait net de face trouvé → miniature sans photo)`); }
    }
    x.fichier = path.basename(`${base}.mp4`);
    // chaîne arabe : le drapeau du pays dont parle le reportage, toujours (règle du 20/12/2026)
    let pays = [];
    if (ar) { const { paysDe } = await import("../lib/drapeaux.mjs"); pays = paysDe([x.miniature, x.titre, x.description, (x.tags || []).join(" "), x.texte, R.titre]);
      console.log(pays.length ? `  drapeau(x) : ${pays.join(", ")}` : `::warning::Reportage ${x.id} : aucun pays reconnu, miniature sans drapeau.`); }
    try { await miniature(x.miniature || x.titre, `${base}.jpg`, portrait, pays); x.miniature_fichier = path.basename(`${base}.jpg`); if (portrait) rmSync(portrait, { force: true }); } catch (e) { console.log(`::warning::Miniature du reportage ${x.id} impossible (${String(e.message).slice(0, 100)}) : la vidéo reste publiée.`); }
    writeFileSync(`${base}.txt`, [
      `TITRE : ${x.titre}`, "", "DESCRIPTION :", x.description, "", (x.hashtags || []).join(" "), "",
      (x.tags || []).join(", "), "", `(coupé de ${fmt(x.start)} à ${fmt(x.end)} dans l'enregistrement du live — ${fmt(d)})`,
      ar ? "Miniature : sans photo, avec le drapeau du pays (règles de la chaîne du Golfe)." : "",
    ].join("\n") + "\n");
    console.log(`  ✓ reportage ${x.id} « ${x.titre} » — ${fmt(d)}`);
    ok++;
  } catch (e) { console.log(`::warning::Reportage ${x.id} non coupé (${String(e.message).slice(0, 160)})`); }
}
writeFileSync(`${OUT}/reportages.json`, JSON.stringify(R, null, 2));      // noms des fichiers pour la publication
console.log(`${ok}/${R.reportages.length} reportage(s) prêt(s).`);
