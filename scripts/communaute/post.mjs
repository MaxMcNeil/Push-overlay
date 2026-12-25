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
  fr: { haut: "🔴 EN DIRECT DANS 1 HEURE — préparez vos nerfs", fait: "Ce que personne ne vous dit : ", soir: "Ce soir :", fin: "… et un dernier dossier, gardé pour la fin.",
    cloche: "Activez la cloche 🔔 pour être prévenu dès le lancement.", replay: "📺 Ils comptaient sur votre distraction. Raté : le replay est en ligne.",
    forts: "Ce qu'ils auraient préféré que vous ne voyiez pas :", prog: "Au programme :", q: "Lequel de ces dossiers vous a fait rire… jaune ? Et pourquoi ?",
    lien: "▶ Le replay complet : " },
  en: { haut: "🔴 LIVE IN 1 HOUR", fait: "What nobody tells you: ", soir: "Tonight:", fin: "… and one last story, kept for the end.",
    cloche: "Turn on the bell 🔔 to be notified when we go live.", replay: "📺 They were counting on you looking away. Too bad: the replay is online.",
    forts: "What they'd rather you didn't see:", prog: "On the agenda:", q: "Which of these stories made you laugh… bitterly? Why?",
    lien: "▶ Full replay: " },
  it: { haut: "🔴 IN DIRETTA TRA 1 ORA", fait: "Quello che nessuno vi dice: ", soir: "Stasera:", fin: "… e un ultimo dossier, tenuto per la fine.",
    cloche: "Attivate la campanella 🔔 per essere avvisati all'inizio.", replay: "📺 Contavano sulla vostra distrazione. Peccato: il replay è online.",
    forts: "Quello che avrebbero preferito non vedeste:", prog: "In programma:", q: "Quale di questi dossier vi ha fatto ridere… amaro? E perché?",
    lien: "▶ Il replay completo: " },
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
export function postApres({ lang = "fr", moments = [], dossiers = [], question = "", teaser = "", humour = "", lien = "" } = {}) {
  const m = [...new Set(moments.map(net).filter(Boolean))].slice(0, 3);
  const d = [...new Set(dossiers.map(net).filter(Boolean))].slice(0, 6);
  if (AR(lang)) {
    return [
      net(humour) || "📺 كانوا يراهنون على أنكم لن تنتبهوا... إعادة البث متاحة الآن.",
      ...(lien ? [`▶ البث كاملاً: ${lien}`] : []),
      "",
      ...(net(teaser) ? [`ما لا يقوله لكم أحد: ${net(teaser)}`, ""] : []),
      ...(m.length ? ["ما كانوا يفضلون ألا تروه:", ...m.map(puce), ""] : d.length ? ["ملفات البث:", ...d.map(puce), ""] : []),
      net(question) || "برأيكم، أي ملف من ملفات البث يطرح السؤال الأخطر، ولماذا؟",
    ].join("\n");
  }
  const T = LIB[lang] || LIB.fr;
  return [
    net(humour) ? `📺 ${net(humour).replace(/^📺\s*/, "")}` : T.replay,
    ...(lien ? [`${T.lien}${lien}`] : []),
    "",
    ...(net(teaser) ? [`${T.fait}${net(teaser)}`, ""] : []),
    ...(m.length ? [T.forts, ...m.map(puce), ""] : d.length ? [T.prog, ...d.map(puce), ""] : []),
    net(question) || T.q,
  ].join("\n");
}

// ------------------------------------------------------------------ IMAGE CARRÉE 1080×1080 (1:1) — règle du 22/12/2026, toutes chaînes et langues :
// le carré est le format que YouTube affiche ENTIER, sans recadrage, dans l'onglet Posts. (Dans le flux Shorts il paraît
// plus petit, entre deux bandes : choix assumé, l'image entière d'abord.) Le 9:16 (h = 1920) reste pour le Short « moutons ».
export const COTE = 1080;
// AJUSTE : si le texte déborde (accroche longue, arabe…), tout le texte rétrécit pas à pas jusqu'à tenir dans l'image.
// Pas appliqué au 9:16 (h > 1500), qui a déjà toute la hauteur.
const AJUSTE = (h, boite, sel) => (h > 1500 ? "" : `<script>(function(){var b=document.querySelector(${JSON.stringify(boite)});if(!b)return;
var els=[].slice.call(document.querySelectorAll(${JSON.stringify(sel)}));
for(var i=0;i<24&&b.scrollHeight>b.clientHeight+1;i++)els.forEach(function(e){e.style.fontSize=(parseFloat(getComputedStyle(e).fontSize)*0.94)+"px"});})();</script>`);
// espaces insécables avant ? ! : ; » et après « : jamais un « ? » tout seul en début de ligne
const esc = (s) => net(s).replace(/ ([?!:;»])/g, "\u00a0$1").replace(/« /g, "«\u00a0").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function chromePath() {
  return [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "/snap/bin/chromium", "/opt/google/chrome/chrome"].filter(Boolean).find((p) => existsSync(p)) || null;
}
export function carteHtml({ lang = "fr", chaine = "", ligne = "", chiffre = null, logo = null, h = COTE, haut: bande = "" } = {}) {
  const ar = AR(lang);
  // bandeau : « en direct dans 1 h » par défaut ; un autre format (podcast…) donne le sien
  const haut = net(bande) || (ar ? "🔴 بث مباشر بعد ساعة" : (LIB[lang] || LIB.fr).haut.split(" — ")[0]);
  const L = net(ligne);
  const taille = L.length > 90 ? 66 : L.length > 60 ? 78 : 92;
  const logoTag = logo && existsSync(logo) ? `<img class="logo" src="file://${path.resolve(logo)}">` : "";
  return `<!doctype html><html lang="${ar ? "ar" : lang}" dir="${ar ? "rtl" : "ltr"}"><head><meta charset="utf-8"><style>
*{margin:0;box-sizing:border-box}
html{overflow:hidden}
body{width:1080px;height:${h}px;overflow:hidden;background:radial-gradient(circle at 30% 20%,#3a0a0a 0%,#120303 55%,#050101 100%);
 color:#fff;font-family:${ar ? "'Noto Naskh Arabic','Noto Sans Arabic','DejaVu Sans'," : ""}'Inter','Noto Sans','DejaVu Sans',Arial,sans-serif;padding:${h > 1500 ? (ar ? "250px 70px 620px 200px" : "250px 200px 620px 70px") : "80px"};display:flex;flex-direction:column}
.bande{align-self:flex-start;background:#e10600;font-weight:900;font-size:40px;padding:14px 28px;letter-spacing:${ar ? 0 : 2}px}
.ligne{flex:1;display:flex;align-items:center;font-weight:900;font-size:${taille}px;line-height:1.12;text-shadow:0 6px 30px #000;margin:40px 0}
.chiffre{border-${ar ? "right" : "left"}:10px solid #e10600;padding:${ar ? "0 26px 0 0" : "0 0 0 26px"};margin-bottom:46px}
.chiffre b{display:block;font-size:120px;font-weight:900;color:#ff3b30;line-height:1;text-align:${ar ? "right" : "left"}}
.chiffre span{font-size:42px;color:#f1d4d4}
.pied{display:flex;align-items:center;gap:22px;font-size:38px;font-weight:900;color:#fff;text-shadow:0 2px 10px #000}
.logo{width:92px;height:92px;border-radius:50%;object-fit:cover}
</style></head><body>
<div class="bande">${esc(haut)}</div>
<div class="ligne">${esc(L)}</div>
${chiffre?.valeur ? `<div class="chiffre"><b dir="ltr">${esc(chiffre.valeur)}</b><span>${esc(chiffre.libelle || "")}</span></div>` : ""}
${h > 1500 ? "" : `<div class="pied">${logoTag}<span>${esc(chaine)}</span></div>`}
${AJUSTE(h, "body", ".ligne,.chiffre b,.chiffre span")}
</body></html>`;
}
// carte d'APRÈS-LIVE 1080×1080 (1:1, affichée entière dans l'onglet Posts, sans recadrage) :
// accroche indignée en gros, moments forts, question, badge REPLAY — toujours sans visage (faceless).
export function carteApresHtml({ lang = "fr", chaine = "", humour = "", moments = [], question = "", portrait = null, logo = null, h = COTE } = {}) {
  const ar = AR(lang), T = LIB[lang] || LIB.fr;
  const titre = net(humour).replace(/^📺\s*/, "") || (ar ? "كانوا يراهنون على أنكم لن تنتبهوا" : T.replay.replace(/^📺\s*/, ""));
  const tt = titre.length > 80 ? 66 : titre.length > 55 ? 74 : 84;
  const ph = portrait && existsSync(portrait) ? `<div class="ph" style="background-image:url('file://${path.resolve(portrait)}')"></div>` : "";
  const logoTag = logo && existsSync(logo) ? `<img class="logo" src="file://${path.resolve(logo)}">` : "";
  const larg = ph ? 640 : 920;
  return `<!doctype html><html lang="${ar ? "ar" : lang}" dir="${ar ? "rtl" : "ltr"}"><head><meta charset="utf-8"><style>
*{margin:0;box-sizing:border-box}
html{overflow:hidden}
body{width:1080px;height:${h}px;overflow:hidden;position:relative;background:#0b0202;color:#fff;
 font-family:${ar ? "'Noto Naskh Arabic','Noto Sans Arabic','DejaVu Sans'," : ""}'Inter','Noto Sans','DejaVu Sans',Arial,sans-serif}
.ph{position:absolute;top:0;${ar ? "left" : "right"}:0;width:560px;height:${h}px;background-size:cover;background-position:center top;
 -webkit-mask-image:linear-gradient(${ar ? "to left" : "to right"},transparent 0%,#000 38%);mask-image:linear-gradient(${ar ? "to left" : "to right"},transparent 0%,#000 38%)}
.voile{position:absolute;inset:0;background:radial-gradient(circle at ${ar ? "85%" : "15%"} 20%,rgba(170,12,12,.6),transparent 62%),linear-gradient(160deg,#1a0303 0%,#0b0202 55%,#2a0505 100%)}
.fond{position:absolute;inset:0;overflow:hidden}
.filigrane{position:absolute;${ar ? "left" : "right"}:-140px;bottom:-140px;width:720px;height:720px;border-radius:50%;opacity:.08;object-fit:cover}
.z{position:absolute;inset:0;padding:${h > 1500 ? (ar ? "250px 70px 620px 200px" : "250px 200px 620px 70px") : "70px"};display:flex;flex-direction:column}
.badge{align-self:flex-start;background:#e10600;font-weight:900;font-size:40px;padding:12px 24px;letter-spacing:${ar ? 0 : 2}px}
h1{width:${larg}px;font-size:${tt}px;font-weight:900;line-height:1.1;margin:38px 0 34px;text-shadow:0 6px 28px #000}
ul{list-style:none;width:${larg}px}
li{font-size:40px;font-weight:700;line-height:1.25;margin:0 0 18px;padding-${ar ? "right" : "left"}:40px;position:relative;text-shadow:0 3px 14px #000}
li:before{content:"▶";position:absolute;${ar ? "right" : "left"}:0;color:#ff3b30}
.q{margin-top:auto;width:${larg}px;font-size:44px;font-weight:800;color:#ffd2cc;line-height:1.2;text-shadow:0 3px 14px #000}
.pied{display:flex;align-items:center;gap:18px;margin-top:26px;font-size:34px;font-weight:900;color:#fff;text-shadow:0 2px 10px #000}
.logo{width:72px;height:72px;border-radius:50%;object-fit:cover}
</style></head><body>${ph}<div class="voile"></div><div class="fond">${logo && existsSync(logo) ? `<img class="filigrane" src="file://${path.resolve(logo)}">` : ""}</div><div class="z">
<div class="badge">${ar ? "📺 إعادة البث متاحة" : "📺 REPLAY"}</div>
<h1>${esc(titre)}</h1>
<ul>${moments.slice(0, 3).map((m) => `<li>${esc(m)}</li>`).join("")}</ul>
<div class="q">${esc(net(question) || (ar ? "" : T.q))}</div>
${h > 1500 ? "" : `<div class="pied">${logoTag}<span>${esc(chaine)}</span></div>`}
</div>${AJUSTE(h, ".z", "h1,li,.q")}</body></html>`;
}
function capture(html, sortie, h = COTE) {
  const chrome = chromePath();
  if (!chrome) { console.log("  post Communauté : Chrome introuvable → pas d'image (le texte reste prêt)"); return false; }
  const dir = mkdtempSync(path.join(os.tmpdir(), "post-"));
  try {
    const f = path.join(dir, "carte.html"), png = path.join(dir, "carte.png");
    writeFileSync(f, html);
    execFileSync(chrome, ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars",
      "--allow-file-access-from-files", "--force-device-scale-factor=1", `--window-size=1080,${h}`, `--user-data-dir=${dir}/u`,
      `--screenshot=${png}`, `file://${f}`], { stdio: "ignore", timeout: 90000 });
    if (!existsSync(png)) throw new Error("capture absente");
    try { execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", png, "-q:v", "2", sortie], { stdio: "ignore", timeout: 60000 }); }
    catch { writeFileSync(sortie.replace(/\.jpe?g$/i, ".png"), readFileSync(png)); }
    return true;
  } catch (e) { console.log(`  post Communauté : image non créée (${String(e.message).slice(0, 100)}) — le texte reste prêt`); return false; }
  finally { try { rmSync(dir, { recursive: true, force: true }); } catch {} }
}
export const carteApres = (opts, sortie) => capture(carteApresHtml(opts), sortie, opts.h || COTE);

export const carte = (opts, sortie) => capture(carteHtml(opts), sortie, opts.h || COTE);

// 🐑 SHORT « MOUTONS » (15 s, 9:16) : la carte du post en plein écran vertical, zoom lent, son = un mouton puis le troupeau.
// Contrairement au post, un Short peut être envoyé et programmé par les workflows.
const SON = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../assets/communaute/moutons.m4a");
export function shortMoutons(image, sortie) {
  if (!existsSync(image) || !existsSync(SON)) { console.log("  Short moutons : image ou son absent"); return false; }
  try {
    execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-loop", "1", "-framerate", "30", "-i", image, "-i", SON, "-filter_complex",
      "[0:v]scale=1188:2112,zoompan=z='1+0.0035*on/30':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1080x1920:fps=30,format=yuv420p[v]",
      "-map", "[v]", "-map", "1:a", "-shortest", "-t", "15", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-c:a", "aac", "-b:a", "160k",
      "-movflags", "+faststart", sortie], { stdio: "inherit", timeout: 300000 });
    return existsSync(sortie);
  } catch (e) { console.log(`  Short moutons non créé (${String(e.message).slice(0, 100)})`); return false; }
}

// ------------------------------------------------------------------ ligne de commande (étape « Écrans » des workflows War Room)
//   node scripts/communaute/post.mjs carte output/warroom   → lit communaute.json, écrit post-communaute.jpg
//   node scripts/communaute/post.mjs apres out-reportages → lit post-apres-live.json, écrit post-apres-live.jpg (sans visage)
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname) && process.argv[2] === "apres") {
  const dir = process.argv[3] || "out-reportages";
  try {
    const c = JSON.parse(readFileSync(`${dir}/post-apres-live.json`, "utf8"));
    let logo = null; const portrait = null;   // posts Communauté : toujours SANS visage (faceless)
    try { const { channelFor } = await import("../lib/channel.mjs"); logo = channelFor(c.lang === "ar" ? "ar" : (c.lang || "fr"))?.logo || null; } catch {}
    if (carteApres({ ...c, portrait, logo }, `${dir}/post-apres-live.jpg`)) console.log(`  post d'après-live : image ${dir}/post-apres-live.jpg`);
    // 🐑 Short « moutons » d'après-live : programmé tout seul sur YouTube (publication.json), lien du replay dans la description
    // chaîne ARABE : jamais de Short moutons (25/12/2026) — le post Communauté, lui, reste
    if (c.lang !== "ar" && carteApres({ ...c, portrait, logo, h: 1920 }, `${dir}/post-apres-live-916.jpg`) && shortMoutons(`${dir}/post-apres-live-916.jpg`, `${dir}/post-moutons.mp4`)) {
      const ar = c.lang === "ar";
      const titre = (net(c.humour).replace(/^📺\s*/, "") || (ar ? "كانوا يراهنون على أنكم لن تنتبهوا" : "Ils comptaient sur votre distraction. Raté.")).slice(0, 95);
      writeFileSync(`${dir}/post-moutons.json`, JSON.stringify({ titre,
        description: [net(c.question), ...(c.moments || []).slice(0, 3).map((m) => `▶ ${net(m)}`)].filter(Boolean).join("\n"),
        hashtags: ar ? ["#الخليج", "#السعودية", "#أخبار"] : ["#LeJournalDuNON", "#France", "#Scandale"], tags: [] }, null, 1));   // mots-clés : ceux des Shorts du live (publication.mjs)
      console.log(`  Short moutons d'après-live : ${dir}/post-moutons.mp4`);
    }
    rmSync(`${dir}/post-apres-live-916.jpg`, { force: true });
  } catch (e) { console.log(`  post d'après-live : pas d'image (${String(e.message).slice(0, 100)})`); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname) && process.argv[2] === "carte") {
  const dir = process.argv[3] || "output/warroom";
  try {
    const c = JSON.parse(readFileSync(`${dir}/communaute.json`, "utf8"));
    let logo = null;
    try { const { channelFor } = await import("../lib/channel.mjs"); const ch = channelFor(c.lang === "ar" ? "ar" : "fr"); logo = ch?.logo || null; } catch {}
    if (carte({ ...c, logo }, `${dir}/post-communaute.jpg`)) console.log(`  post Communauté : image ${dir}/post-communaute.jpg`);
    if (c.lang !== "ar" && carte({ ...c, logo, h: 1920 }, `${dir}/post-communaute-916.jpg`) && shortMoutons(`${dir}/post-communaute-916.jpg`, `${dir}/post-communaute-moutons.mp4`)) {
      console.log(`  Short moutons d'avant-live : ${dir}/post-communaute-moutons.mp4`);
      // titre + description du Short (programmé dans l'heure par liveYOUTUBE-AUTO, lien du direct ajouté là-bas)
      let txt = ""; try { txt = readFileSync(`${dir}/post-communaute.txt`, "utf8").trim(); } catch {}
      const ar = c.lang === "ar";
      writeFileSync(`${dir}/post-communaute-moutons.json`, JSON.stringify({ titre: (net(c.ligne) || (ar ? "🔴 بث مباشر بعد ساعة" : "🔴 Ce soir en direct")).slice(0, 95),
        description: [txt, ar ? "#الخليج #السعودية #أخبار" : "#LeJournalDuNON #France #Direct"].filter(Boolean).join("\n\n"),
        tags: c.tags || (ar ? ["الخليج", "السعودية", "أخبار"] : ["Le Journal du NON", "actualité France", "direct"]) }, null, 1));
    }
    rmSync(`${dir}/post-communaute-916.jpg`, { force: true });
  } catch (e) { console.log(`  post Communauté : pas d'image (${String(e.message).slice(0, 100)})`); }
}
