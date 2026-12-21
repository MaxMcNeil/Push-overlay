// scripts/warroom/clips.mjs — WAR ROOM DU JOUR, étape 5 : les ÉCRANS pour OBS.
//   wr-00.mp4 (ouverture), wr-01.mp4 … wr-NN.mp4 (un par PARTIE de dossier, ~60-90 s chacune), wr-fin.mp4 (clôture) : boucles PARFAITES de P secondes
//   (OBS les répète tant que tu parles) ; alerte.webm : transition « ALERTE » à fond transparent (jouée par-dessus à
//   chaque changement de dossier). Rendu par Chrome (même moteur que Faceless), encodage H.264 (léger pour un vieux PC).
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync } from "fs";
import { execFileSync } from "child_process";
import path from "path";
process.env.EXPLAINER_TEMPLATE = "templates/warroom/index.html";        // AVANT de charger le moteur de rendu
const { render, Chrome } = await import("../explainer/render.mjs");
import { channelFor } from "../lib/channel.mjs";

const OUT = "output/warroom";
const P = Number(process.env.WARROOM_BOUCLE_S || 20);
const spec = JSON.parse(readFileSync(`${OUT}/warroom.json`, "utf8"));
const dossiers = spec.segments.filter((s) => s.type === "dossier");
const total = dossiers.length;
let logo = null;
const AR = spec.lang === "ar";                                    // édition Golfe : écrans en arabe, logo Gulf Think-Tank
try { const ch = channelFor(AR ? "ar" : "fr"); if (ch.logo && existsSync(ch.logo)) logo = path.resolve(ch.logo); } catch {}
const base = { w: 1080, h: 1920, fps: 30, duration: P, scenes: [], crf: 20, maxrateK: 6000, lang: AR ? "ar" : "fr", ...(logo ? { logo } : {}) };
const cats = {}; for (const d of dossiers) cats[d.categorie] = (cats[d.categorie] || 0) + 1;
const CAT_AR = { CATASTROPHE: "كارثة", ACCIDENT: "حادث", SCANDALE: "فضيحة", CORRUPTION: "فساد", POLITIQUE: "سياسة", "GÉOPOLITIQUE": "جيوسياسة",
  GUERRE: "حرب", "RÉVÉLATION": "كشف", CYBER: "سيبراني", "FAIT DIVERS": "حوادث", INSOLITE: "غرائب", RUMEUR: "شائعة" };
const resume = AR ? `${total} ملفات · ` + Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([c, n]) => `${n} ${CAT_AR[c] || c}`).join(" · ")
  : `${total} DOSSIERS · ` + Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([c, n]) => `${n} ${c}`).join(" · ");
// bandeau du bas : le titre du dossier SUIVANT (fixe, lisible) ; le dernier annonce la fin sans la dévoiler
const suivant = (i) => (i < dossiers.length ? dossiers[i].titre : AR ? "الكلمة الأخيرة" : "Le mot de la fin");
const ecrans = [
  ["wr-00", { type: "ouverture", total, resume, suivant: suivant(0) }],
  // un écran par PARTIE de dossier (numéro global, comme dans le prompteur) ; ancien plan sans « ecrans » : un écran par dossier
  ...dossiers.flatMap((d, i) => (Array.isArray(d.ecrans) && d.ecrans.length ? d.ecrans : [{ ecran: d.n, focus: null }])
    .map((e) => [`wr-${String(e.ecran).padStart(2, "0")}`, { ...d, ecrans: undefined, focus: e.focus ?? null, total, suivant: suivant(i + 1) }])),
  ["wr-fin", { type: "cloture", total }],
];
mkdirSync(`${OUT}/ecrans`, { recursive: true });
// WAR ROOM VISIBLE (WARROOM_VISIBLE=1) : écrans à fond TRANSPARENT (WebM VP9 + alpha, 720×1280 = la taille de ton OBS),
// posés par-dessus ta caméra plein écran ; + une image fixe PNG de chaque écran (secours si le PC peine à lire les vidéos)
const VISIBLE = process.env.WARROOM_VISIBLE === "1";
async function rendreTransparent(seg, nom) {
  const PV = Number(process.env.WARROOM_BOUCLE_VISIBLE_S || 10), fps = 15, dir = `${OUT}/png-${nom}`;
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const ch = new Chrome();
  try {
    await ch.start(1080, 1920);
    await ch.send("Page.navigate", { url: "file://" + path.resolve("templates/warroom/index.html") });
    for (let i = 0; i < 200; i++) { if (await ch.eval("typeof window.init==='function'&&document.readyState==='complete'")) break; await new Promise((r) => setTimeout(r, 50)); }
    await ch.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
    await ch.eval(`init(${JSON.stringify({ ...base, duration: PV, seg, visible: true })})`);
    const clip = { x: 0, y: 0, width: 1080, height: 1920, scale: 2 / 3 };
    for (let k = 0; k < PV * fps; k++) {
      await ch.eval(`seek(${(k / fps).toFixed(4)})`);
      const r = await ch.send("Page.captureScreenshot", { format: "png", clip, captureBeyondViewport: false });
      writeFileSync(`${dir}/${String(k).padStart(4, "0")}.png`, Buffer.from(r.data, "base64"));
    }
  } finally { ch.stop(); }
  execFileSync("ffmpeg", ["-y", "-v", "error", "-framerate", String(fps), "-i", `${dir}/%04d.png`, "-vf", "scale=720:1280:flags=lanczos",
    "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-b:v", "1500k", "-deadline", "good", "-cpu-used", "4", "-row-mt", "1", "-auto-alt-ref", "0",
    "-metadata:s:v:0", "alpha_mode=1", `${OUT}/ecrans/${nom}.webm`]);
  mkdirSync(`${OUT}/ecrans/secours`, { recursive: true });
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", `${dir}/${String(Math.round(fps * 1.5)).padStart(4, "0")}.png`, "-vf", "scale=720:1280:flags=lanczos", `${OUT}/ecrans/secours/${nom}.png`]);
  rmSync(dir, { recursive: true, force: true });
}
const VOIES = VISIBLE ? Math.max(1, Math.min(4, Number(process.env.EXPLAINER_WORKERS) || 3)) : 1;
const file = [...ecrans];
await Promise.all(Array.from({ length: VOIES }, async () => {
  for (let x; (x = file.shift()); ) {
    const [nom, seg] = x;
    if (VISIBLE) await rendreTransparent(seg, nom); else await render({ ...base, seg }, `${OUT}/ecrans/${nom}.mp4`);
    console.log(`  ✓ ${nom}.${VISIBLE ? "webm" : "mp4"} ${seg.type === "dossier" ? `— ${seg.titre}` : `(${seg.type})`}`);
  }
}));
// ÉCRAN VIDE wr-90 (VISIBLE) : posé par l'appli pendant les Shorts 🎬 et les vidéos 📼 (« ▶ DOSSIER 90 », voir ecran-coupe.mjs) :
// caméra seule, aucun habillage du live incrusté dans ce qui sera recoupé
if (VISIBLE) {
  execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "color=c=black@0.0:s=720x1280:r=15:d=2,format=yuva420p",
    "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0", "-b:v", "0", "-crf", "50", "-metadata:s:v:0", "alpha_mode=1", `${OUT}/ecrans/wr-90.webm`]);
  mkdirSync(`${OUT}/ecrans/secours`, { recursive: true });
  execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "color=c=black@0.0:s=720x1280,format=rgba", "-frames:v", "1", `${OUT}/ecrans/secours/wr-90.png`]);
  console.log("  ✓ wr-90.webm (écran vide : Shorts et vidéos sans habillage du live)");
}
// transition « ALERTE » : images PNG transparentes → WebM VP9 avec transparence (OBS la lit avec son alpha)
{
  const D = 1.2, fps = 30, dir = `${OUT}/alerte-png`;
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const ch = new Chrome();
  try {
    await ch.start(1080, 1920);
    await ch.send("Page.navigate", { url: "file://" + path.resolve("templates/warroom/alerte.html") });
    for (let i = 0; i < 100; i++) { if (await ch.eval("typeof window.init==='function'&&document.readyState==='complete'")) break; await new Promise((r) => setTimeout(r, 50)); }
    await ch.eval(`init(${JSON.stringify({ duration: D, ...(AR && logo ? { logo: "file://" + logo } : {}) })})`);   // édition Golfe : logo de la chaîne, aucun mot
    await ch.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
    for (let k = 0; k < Math.round(D * fps); k++) {
      await ch.eval(`seek(${(k / fps).toFixed(4)})`);
      const r = await ch.send("Page.captureScreenshot", { format: "png" });
      writeFileSync(`${dir}/${String(k).padStart(4, "0")}.png`, Buffer.from(r.data, "base64"));
    }
  } finally { ch.stop(); }
  // son DOUX de la transition, fabriqué ici (aucun droit) : deux notes de carillon qui s'éteignent + léger souffle,
  // volume bas (crête ≈ −18 dB) — style chaîne d'info, jamais « bling bling »
  const SON = "aevalsrc='0.32*sin(2*PI*659.25*t)*exp(-4.5*t)+0.12*sin(2*PI*1318.5*t)*exp(-7*t)+0.30*gte(t,0.16)*sin(2*PI*493.88*t)*exp(-4*(t-0.16))" +
    "+0.10*gte(t,0.16)*sin(2*PI*987.8*t)*exp(-7*(t-0.16))':s=48000:d=" + D + ",afade=t=in:d=0.01[c];anoisesrc=color=pink:d=" + D + ":r=48000:a=0.5," +
    "bandpass=f=900:w=700,afade=t=in:d=0.45,afade=t=out:st=0.45:d=0.7,volume=0.35[n];[c][n]amix=inputs=2:normalize=0,lowpass=f=7000," +
    "aecho=0.6:0.5:90:0.25,afade=t=out:st=" + (D - 0.25) + ":d=0.25,pan=stereo|c0=c0|c1=c0,volume=-2dB[a]";
  execFileSync("ffmpeg", ["-y", "-v", "error", "-framerate", String(fps), "-i", `${dir}/%04d.png`, "-filter_complex", SON, "-map", "0:v", "-map", "[a]",
    "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-b:v", "2M", "-auto-alt-ref", "0", "-c:a", "libopus", "-b:a", "96k", "-t", String(D), `${OUT}/ecrans/alerte.webm`]);
  rmSync(dir, { recursive: true, force: true });
  console.log("  ✓ alerte.webm (transition, fond transparent)");
}
console.log(`Écrans prêts : ${readdirSync(`${OUT}/ecrans`).length} fichiers`);
