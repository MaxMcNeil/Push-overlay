// scripts/explainer/auto-medias.mjs — la RECHERCHE va directement DANS LE MONTAGE (option « recherche = oui »).
// Entrée : output/research/recherche.json + output/research/photos/ (écrits par research.mjs).
//   • photos de presse DÉJÀ VÉRIFIÉES par research.mjs (personne reconnue avec certitude et bon nom ; sinon aucun visage)
//     → input/photos/ : le plan les pose sur la phrase où tu en parles, comme tes propres captures ;
//   • passages YouTube retrouvés dans les sous-titres (le moment exact où la personne dit ce dont tu parles) : seul ce
//     passage est téléchargé (≤ AUTO_CLIP_MAX s) → input/clips/ : extrait avec le son, comme tes vidéos jointes.
// YouTube bloque souvent les serveurs GitHub : plusieurs façons de se présenter (clients tv / mweb, Cloudflare WARP si
// le workflow l'a préparé). Un passage refusé reste dans la liste « 🔎 RECHERCHE » pour une capture à la main.
// Jamais bloquant : quoi qu'il arrive ici, la vidéo se fait.
import { existsSync, readFileSync, readdirSync, mkdirSync, copyFileSync, statSync, rmSync, appendFileSync, writeFileSync } from "fs";
import { spawnSync } from "child_process";
import path from "path";

// Passages YouTube DANS la vidéo : désactivés par défaut (chaîne monétisée : un extrait d'une autre chaîne peut être
// revendiqué par Content ID et ses revenus partir ailleurs). Les activer : variable du dépôt FACELESS_EXTRAITS_YOUTUBE = oui.
const EXTRAITS = String(process.env.FACELESS_EXTRAITS_YOUTUBE || "").toLowerCase() === "oui";
const R = "output/research", MAX_CLIPS = EXTRAITS ? Number(process.env.AUTO_CLIPS || 4) : 0, CLIP_MAX = Number(process.env.AUTO_CLIP_MAX || 14);
const BUDGET = Date.now() + Number(process.env.AUTO_BUDGET_S || 420) * 1000;
const slug = (s) => String(s || "").normalize("NFD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 40) || "source";
const resume = [];

// 1) photos vérifiées
let nPh = 0;
const PH = path.join(R, "photos");
if (existsSync(PH)) {
  mkdirSync("input/photos", { recursive: true });
  for (const f of readdirSync(PH).filter((x) => /\.(jpe?g|png|webp)$/i.test(x)).sort()) { copyFileSync(path.join(PH, f), path.join("input/photos", `recherche-${f}`)); nPh++; }
}
resume.push(`- 📷 ${nPh} photo(s) de presse vérifiée(s) ajoutée(s) au montage`);

// 2) passages YouTube
let J = null;
try { J = JSON.parse(readFileSync(path.join(R, "recherche.json"), "utf8")); } catch { /* pas de recherche */ }
const cands = [];
for (const m of J?.moments || []) {
  const v = (m.videos || []).filter((x) => x.passage && isFinite(x.passage.t0)).sort((a, b) => (a.passage.how === "sous-titres" ? 0 : 1) - (b.passage.how === "sous-titres" ? 0 : 1))[0];
  if (v) cands.push({ m, v });
}
cands.sort((a, b) => (a.v.passage.how === "sous-titres" ? 0 : 1) - (b.v.passage.how === "sous-titres" ? 0 : 1));
const ytdlp = (args) => spawnSync("python3", ["-m", "yt_dlp", ...args], { encoding: "utf8", timeout: 240000 });
function telecharge(id, a, b, dest) {
  const base = ["--no-warnings", "--no-playlist", "--download-sections", `*${a.toFixed(2)}-${b.toFixed(2)}`, "--force-keyframes-at-cuts",
    "-f", "bv*[height<=1080]+ba/b[height<=1080]/b", "--merge-output-format", "mp4", "-o", `${dest}.%(ext)s`];
  const W = process.env.WARP_PROXY;
  const variantes = [[], ["--extractor-args", "youtube:player_client=tv"], ["--extractor-args", "youtube:player_client=mweb"],
    ...(W ? [["--proxy", W], ["--proxy", W, "--extractor-args", "youtube:player_client=tv"]] : [])];
  let dernier = "?";
  for (const v of variantes) {
    if (Date.now() > BUDGET) return { ok: false, why: "temps écoulé" };
    const r = ytdlp([...base, ...v, `https://www.youtube.com/watch?v=${id}`]);
    dernier = ((r.stderr || "").trim().split("\n").pop() || "?").slice(0, 140);
    const f = readdirSync(path.dirname(dest)).map((x) => path.join(path.dirname(dest), x)).find((x) => x.startsWith(dest + ".") && !x.endsWith(".part"));
    if (f && statSync(f).size > 20000) return { ok: true, f };
    if (f) rmSync(f, { force: true });
    if (!/not a bot|sign in|403|429/i.test(dernier)) break;    // vidéo supprimée, privée… : inutile d'insister
  }
  return { ok: false, why: /not a bot|sign in/i.test(dernier) ? "YouTube bloque le serveur" : dernier };
}
let nV = 0;
const refuses = [];
if (!EXTRAITS) resume.push(`- 🎬 passages YouTube : ${cands.length} trouvé(s), laissés dans la liste 🔎 RECHERCHE (pas dans la vidéo : risque Content ID sur une chaîne monétisée — variable FACELESS_EXTRAITS_YOUTUBE = oui pour les ajouter)`);
else if (cands.length && spawnSync("python3", ["-m", "yt_dlp", "--version"]).status === 0) {
  mkdirSync("input/clips", { recursive: true });
  for (const { m, v } of cands) {
    if (nV >= MAX_CLIPS || Date.now() > BUDGET) break;
    const a = Math.max(0, v.passage.t0 - 0.5), b = Math.min(v.passage.t1 > v.passage.t0 + 4 ? v.passage.t1 : v.passage.t0 + 10, a + CLIP_MAX);
    const dest = path.join("input/clips", `recherche-${String(nV + 1).padStart(2, "0")}-${slug(v.chaine)}-${slug(m.sujet)}`);
    const r = telecharge(v.id, a, b, dest);
    if (r.ok) { nV++; resume.push(`- 🎬 « ${m.sujet} » : passage de ${v.chaine || "YouTube"} (${Math.round(b - a)} s) ajouté au montage`); }
    else { refuses.push({ id: v.id, a: +a.toFixed(2), b: +b.toFixed(2), chaine: v.chaine || "", sujet: m.sujet });
      resume.push(`- ⚠️ « ${m.sujet} » : passage refusé par YouTube (${r.why}) → récupérable avec ton téléphone (ligne Termux ci-dessous)`); }
  }
} else if (cands.length) resume.push("- ⚠️ yt-dlp indisponible : passages vidéo laissés dans la liste 🔎 RECHERCHE");
else resume.push("- 🎬 aucun passage vidéo précis retrouvé (sous-titres ou chapitres)");

// passages refusés : liste pour le téléphone (YouTube ne bloque pas ton téléphone) — déposée dans la release « out-recherche »
if (refuses.length) {
  writeFileSync(path.join(R, "passages-telephone.json"), JSON.stringify({ voix: process.env.VOIX_TAG || "", passages: refuses }, null, 1));
  if (process.env.GITHUB_REPOSITORY) spawnSync("gh", ["release", "upload", "out-recherche", path.join(R, "passages-telephone.json"), "--clobber", "--repo", process.env.GITHUB_REPOSITORY], { stdio: "inherit" });
  resume.push("", `**${refuses.length} passage(s) refusé(s) par YouTube.** Facultatif : ton téléphone peut les télécharger (YouTube ne le bloque pas) et refaire la vidéo avec, en UNE ligne Termux :`,
    "```", "bash <(curl -fsSL https://raw.githubusercontent.com/MaxMcNeil/Push-overlay/main/scripts/termux/passages-recherche.sh)", "```",
    "Sinon, rien à faire : la vidéo est déjà faite sans ces passages.");
}
const txt = [`### 🔎 Recherche ajoutée automatiquement au montage`, ...resume, ""].join("\n");
console.log(txt);
try { if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, txt + "\n"); } catch {}
