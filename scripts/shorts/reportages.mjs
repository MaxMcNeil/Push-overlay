// scripts/shorts/reportages.mjs — coupe les REPORTAGES (📼) retrouvés par depuis-script.mjs dans l'enregistrement du live.
// Pour chacun : out-reportages/reportage-<id>-<titre>.mp4 (HORIZONTAL 1920×1080, coupe précise), et un .txt prêt à
// coller : titre, description, hashtags, tags, + le PROMPT de miniature pour Gemini (aucune image créée ici).
// Un reportage qui échoue n'empêche jamais les autres ni les Shorts.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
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
    x.fichier = path.basename(`${base}.mp4`);
    // 🖼 plus d'image créée ici (30/12/2026) : le PROMPT à coller dans Gemini, à la fin du texte du reportage
    let prompt = "";
    try {
      execFileSync("python3", ["scripts/lib/prompt_miniature.py", `${base}.prompt-miniature.txt`], { input: JSON.stringify({ titre: x.titre, ar,
        contexte: [x.description, x.texte].filter(Boolean).join("\n").slice(0, 3300) }), stdio: ["pipe", "inherit", "inherit"], timeout: 500000 });
      prompt = readFileSync(`${base}.prompt-miniature.txt`, "utf8"); x.prompt_miniature = path.basename(`${base}.prompt-miniature.txt`);
    } catch (e) { console.log(`::warning::Prompt de miniature du reportage ${x.id} non écrit (${String(e.message).slice(0, 120)})`); }
    writeFileSync(`${base}.txt`, [
      `TITRE : ${x.titre}`, "", "DESCRIPTION :", x.description, "", (x.hashtags || []).join(" "), "",
      (x.tags || []).join(", "), "", `(coupé de ${fmt(x.start)} à ${fmt(x.end)} dans l'enregistrement du live — ${fmt(d)})`,
      "", prompt,
    ].join("\n") + "\n");
    console.log(`  ✓ reportage ${x.id} « ${x.titre} » — ${fmt(d)}`);
    ok++;
  } catch (e) { console.log(`::warning::Reportage ${x.id} non coupé (${String(e.message).slice(0, 160)})`); }
}
writeFileSync(`${OUT}/reportages.json`, JSON.stringify(R, null, 2));      // noms des fichiers pour la publication
console.log(`${ok}/${R.reportages.length} reportage(s) prêt(s).`);
