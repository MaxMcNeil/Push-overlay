// Posts COMMUNAUTÉ YouTube — l'API YouTube ne permet PAS de publier un post Communauté : les workflows préparent le texte
// (et une image carrée) à coller dans l'appli YouTube Studio en 30 s, ou à programmer.
//   • AVANT le live (War Room FR / Golfe) : post-communaute.txt + post-communaute.jpg → à poster ~1 h avant le direct ;
//   • APRÈS le live (Video to Shorts « depuis le script ») : post-apres-live.txt → « le replay est en ligne » + moments forts.
// Aucune IA ici : tout vient de ce que le script a déjà écrit et vérifié (titres, accroche, fait marquant, question).
// Rien ne fait jamais échouer un workflow : en cas de souci, pas de post, le reste continue.
import { writeFileSync, existsSync, mkdtempSync, rmSync, readFileSync } from "fs";
import { execFileSync } from "child_process";
import os from "os";
import path from "path";

const AR = (lang) => lang === "ar";
const net = (s) => String(s || "").replace(/\s+/g, " ").trim();
const puce = (x) => `▶ ${net(x)}`;

const LIB = {
  fr: { haut: "🔴 EN DIRECT DANS 1 HEURE", fait: "Ce que personne ne vous dit : ", soir: "Ce soir :", fin: "… et un dernier dossier, gardé pour la fin.",
    cloche: "Activez la cloche 🔔 pour être prévenu dès le lancement.", replay: "📺 Le replay du live est en ligne sur la chaîne.",
    forts: "Les moments forts :", prog: "Au programme :", q: "Quel dossier vous a le plus révolté, et pourquoi ?" },
  en: { haut: "🔴 LIVE IN 1 HOUR", fait: "What nobody tells you: ", soir: "Tonight:", fin: "… and one last story, kept for the end.",
    cloche: "Turn on the bell 🔔 to be notified when we go live.", replay: "📺 The replay of the live is now on the channel.",
    forts: "Key moments:", prog: "On the agenda:", q: "Which story made you the angriest, and why?" },
  it: { haut: "🔴 IN DIRETTA TRA 1 ORA", fait: "Quello che nessuno vi dice: ", soir: "Stasera:", fin: "… e un ultimo dossier, tenuto per la fine.",
    cloche: "Attivate la campanella 🔔 per essere avvisati all'inizio.", replay: "📺 Il replay della diretta è online sul canale.",
    forts: "I momenti forti:", prog: "In programma:", q: "Quale dossier vi ha indignato di più, e perché?" },
};
// ------------------------------------------------------------------ AVANT le live
export function postAvant({ lang = "fr", titre = "", accroche = "", question = "", teaser = "", chiffre = null, dossiers = [] } = {}) {
  const liste = dossiers.map(net).filter(Boolean);
  const visibles = liste.length > 2 ? liste.slice(0, -1) : liste;          // le dernier dossier reste une surprise
  const fait = net(teaser) || (chiffre?.valeur && chiffre?.libelle ? `${net(chiffre.valeur)} ${net(chiffre.libelle)}` : "");
  if (AR(lang)) {
    return [
      "🔴 بث مباشر بعد ساعة",
      "",
      net(question) || net(titre),
      "",
      ...(net(accroche) ? [net(accroche), ""] : []),
      ...(fait ? [`ما لا يقوله لكم أحد: ${fait}`, ""] : []),
      "الليلة:",
      ...visibles.map(puce),
      ...(liste.length > 2 ? ["… وملف أخير محفوظ للنهاية."] : []),
      "",
      "فعّلوا الجرس 🔔 حتى لا يفوتكم البث.",
    ].join("\n");
  }
  const T = LIB[lang] || LIB.fr;
  return [
    T.haut,
    "",
    net(question) || net(titre),
    "",
    ...(net(accroche) ? [net(accroche), ""] : []),
    ...(fait ? [`${T.fait}${fait}`, ""] : []),
    T.soir,
    ...visibles.map(puce),
    ...(liste.length > 2 ? [T.fin] : []),
    "",
    T.cloche,
  ].join("\n");
}

// ------------------------------------------------------------------ APRÈS le live
export function postApres({ lang = "fr", moments = [], dossiers = [], question = "", teaser = "" } = {}) {
  const m = [...new Set(moments.map(net).filter(Boolean))].slice(0, 3);
  const d = [...new Set(dossiers.map(net).filter(Boolean))].slice(0, 6);
  if (AR(lang)) {
    return [
      "📺 إعادة البث المباشر متاحة الآن على القناة.",
      "",
      ...(net(teaser) ? [`ما لا يقوله لكم أحد: ${net(teaser)}`, ""] : []),
      ...(m.length ? ["أبرز اللحظات:", ...m.map(puce), ""] : d.length ? ["ملفات البث:", ...d.map(puce), ""] : []),
      net(question) || "برأيكم، أي ملف من ملفات البث يطرح السؤال الأخطر، ولماذا؟",
    ].join("\n");
  }
  const T = LIB[lang] || LIB.fr;
  return [
    T.replay,
    "",
    ...(net(teaser) ? [`${T.fait}${net(teaser)}`, ""] : []),
    ...(m.length ? [T.forts, ...m.map(puce), ""] : d.length ? [T.prog, ...d.map(puce), ""] : []),
    net(question) || T.q,
  ].join("\n");
}

// ------------------------------------------------------------------ IMAGE carrée 1080×1080 (Chrome headless → JPG)
const esc = (s) => net(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function chromePath() {
  return [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "/snap/bin/chromium", "/opt/google/chrome/chrome"].filter(Boolean).find((p) => existsSync(p)) || null;
}
export function carteHtml({ lang = "fr", chaine = "", ligne = "", chiffre = null, logo = null } = {}) {
  const ar = AR(lang);
  const haut = ar ? "🔴 بث مباشر بعد ساعة" : (LIB[lang] || LIB.fr).haut;
  const L = net(ligne);
  const taille = L.length > 90 ? 54 : L.length > 60 ? 64 : 76;
  const logoTag = logo && existsSync(logo) ? `<img class="logo" src="file://${path.resolve(logo)}">` : "";
  return `<!doctype html><html lang="${ar ? "ar" : lang}" dir="${ar ? "rtl" : "ltr"}"><head><meta charset="utf-8"><style>
*{margin:0;box-sizing:border-box}
body{width:1080px;height:1080px;overflow:hidden;background:radial-gradient(circle at 30% 20%,#3a0a0a 0%,#120303 55%,#050101 100%);
 color:#fff;font-family:${ar ? "'Noto Naskh Arabic','Noto Sans Arabic','DejaVu Sans'," : ""}'Inter','Noto Sans','DejaVu Sans',Arial,sans-serif;padding:80px;display:flex;flex-direction:column}
.bande{align-self:flex-start;background:#e10600;font-weight:900;font-size:40px;padding:14px 28px;letter-spacing:${ar ? 0 : 2}px}
.ligne{flex:1;display:flex;align-items:center;font-weight:900;font-size:${taille}px;line-height:1.12;text-shadow:0 6px 30px #000;margin:40px 0}
.chiffre{border-${ar ? "right" : "left"}:10px solid #e10600;padding:${ar ? "0 26px 0 0" : "0 0 0 26px"};margin-bottom:46px}
.chiffre b{display:block;font-size:92px;font-weight:900;color:#ff3b30;line-height:1}
.chiffre span{font-size:32px;color:#f1d4d4}
.pied{display:flex;align-items:center;gap:22px;font-size:34px;font-weight:800;color:#ff6b61}
.logo{width:92px;height:92px;border-radius:50%;object-fit:cover}
</style></head><body>
<div class="bande">${esc(haut)}</div>
<div class="ligne">${esc(L)}</div>
${chiffre?.valeur ? `<div class="chiffre"><b dir="ltr">${esc(chiffre.valeur)}</b><span>${esc(chiffre.libelle || "")}</span></div>` : ""}
<div class="pied">${logoTag}<span>${esc(chaine)}</span></div>
</body></html>`;
}
export function carte(opts, sortie) {
  const chrome = chromePath();
  if (!chrome) { console.log("  post Communauté : Chrome introuvable → pas d'image (le texte reste prêt)"); return false; }
  const dir = mkdtempSync(path.join(os.tmpdir(), "post-"));
  try {
    const html = path.join(dir, "carte.html"), png = path.join(dir, "carte.png");
    writeFileSync(html, carteHtml(opts));
    execFileSync(chrome, ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars",
      "--allow-file-access-from-files", "--force-device-scale-factor=1", "--window-size=1080,1080", `--user-data-dir=${dir}/u`,
      `--screenshot=${png}`, `file://${html}`], { stdio: "ignore", timeout: 90000 });
    if (!existsSync(png)) throw new Error("capture absente");
    try { execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", png, "-q:v", "3", sortie], { stdio: "ignore", timeout: 60000 }); }
    catch { writeFileSync(sortie.replace(/\.jpe?g$/i, ".png"), readFileSync(png)); }
    return true;
  } catch (e) { console.log(`  post Communauté : image non créée (${String(e.message).slice(0, 100)}) — le texte reste prêt`); return false; }
  finally { try { rmSync(dir, { recursive: true, force: true }); } catch {} }
}

// ------------------------------------------------------------------ ligne de commande (étape « Écrans » des workflows War Room)
//   node scripts/communaute/post.mjs carte output/warroom   → lit communaute.json, écrit post-communaute.jpg
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname) && process.argv[2] === "carte") {
  const dir = process.argv[3] || "output/warroom";
  try {
    const c = JSON.parse(readFileSync(`${dir}/communaute.json`, "utf8"));
    let logo = null;
    try { const { channelFor } = await import("../lib/channel.mjs"); const ch = channelFor(c.lang === "ar" ? "ar" : "fr"); logo = ch?.logo || null; } catch {}
    if (carte({ ...c, logo }, `${dir}/post-communaute.jpg`)) console.log(`  post Communauté : image ${dir}/post-communaute.jpg`);
  } catch (e) { console.log(`  post Communauté : pas d'image (${String(e.message).slice(0, 100)})`); }
}
