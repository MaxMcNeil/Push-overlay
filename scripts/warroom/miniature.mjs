// 🖼 PROMPT DE MINIATURE de la War Room (30/12/2026 : plus aucune image créée ici) → <dossier>/prompt-miniature.txt, à coller dans
//   Gemini / ChatGPT / Grok ; écrit d'après le dossier le plus choc (scripts/lib/prompt_miniature.py). Jamais bloquant.
// + 🏷 BANDEAU TITRE pour OBS : PNG transparent 1080×1920, bande pleine largeur en haut (ne couvre pas la tête, position réglable
//   dans OBS), gros texte lisible sur téléphone : titre YouTube + catégories → <dossier>/titre.png (même règles, FR comme AR).
// Usage : node scripts/warroom/miniature.mjs <dossier contenant warroom.json + youtube.txt>   → <dossier>/prompt-miniature.txt + titre.png
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import os from "node:os";
import path from "node:path";

const RACINE = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const net = (s) => String(s || "").replace(/\s+/g, " ").trim();
const esc = (s) => net(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/ ([?!:;»])/g, "\u00a0$1").replace(/« /g, "«\u00a0");
const chromePath = () => [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  "/snap/bin/chromium", "/opt/google/chrome/chrome"].filter(Boolean).find((p) => existsSync(p)) || null;

/** 1er titre proposé dans youtube.txt (1re ligne « - … » ou « • … »), sinon ligne 1. */
export function titreYoutube(txt) {
  const L = String(txt || "").split(/\r?\n/).map((l) => l.trim());
  const t = L.find((l) => /^[-•]\s+\S/.test(l));
  return net((t || L.find(Boolean) || "").replace(/^[-•]\s+/, ""));
}

/** Rouge sur les chiffres ; sans chiffre, rouge sur le dernier mot (hors ponctuation). */
export function surligne(titre) {
  const h = esc(titre).replace(/(\p{L})-(\p{L})/gu, "$1\u2011$2");
  if (/\d/.test(h)) return h.replace(/(\d[\d\s.,]*\d|\d)(\s*(?:%|€|millions?|milliards?|M€|Md€))?/g, (m) => `<b>${m}</b>`);
  return h.replace(/([^\s?!.…]+)([\s\u00a0]*[?!.…]*)$/, "<b>$1</b>$2");
}

export function contenu(dir) {
  const W = JSON.parse(readFileSync(path.join(dir, "warroom.json"), "utf8"));
  const lang = W.lang === "ar" ? "ar" : (W.lang || "fr");
  let yt = ""; try { yt = readFileSync(path.join(dir, "youtube.txt"), "utf8"); } catch {}
  const dossiers = (W.segments || []).filter((s) => s.type === "dossier");
  const forts = [...dossiers].sort((a, b) => (b.choc || 0) - (a.choc || 0));
  const titre = titreYoutube(yt) || net(forts[0]?.titre) || (lang === "ar" ? "ما لا يقولونه لكم" : "Ce qu'on ne vous dit pas");
  const cats = [...new Set(forts.map((d) => net(d.categorie).toUpperCase()).filter(Boolean))].slice(0, 3);
  const c = forts.find((d) => d.chiffre && net(d.chiffre.valeur || d.chiffre));
  const chiffre = c ? net(c.chiffre.valeur || c.chiffre) : "";
  const avecChiffre = chiffre ? `${chiffre} ${net(c.chiffre.libelle || "")}`.trim() : "";
  const pastille = avecChiffre && avecChiffre.length <= 30 ? avecChiffre : (lang === "ar" ? `${dossiers.length} ملفات الليلة` : `${dossiers.length} DOSSIERS EXPLOSIFS`);
  const textes = [titre, ...dossiers.map((d) => `${d.titre || ""} ${d.lieu || ""} ${d.pays || ""}`)];
  const sujet = forts[0] ? [forts[0].titre, forts[0].categorie, forts[0].lieu || forts[0].pays].map(net).filter(Boolean).join(" — ") : "";
  return { lang, sujet, titre, bandeau: lang === "ar" ? "الليلة · عاجل" : (cats.join(" · ") || "CE SOIR"), pastille: pastille.slice(0, 60), textes };
}

/** 🖼 PLUS D'IMAGE CRÉÉE ICI (30/12/2026) : le paquet contient le PROMPT à coller dans Gemini / ChatGPT / Grok. Jamais bloquant. */
export async function promptMiniature(dir, sortie = path.join(dir, "prompt-miniature.txt")) {
  try {
    const W = JSON.parse(readFileSync(path.join(dir, "warroom.json"), "utf8")), c = contenu(dir);
    const forts = (W.segments || []).filter((s) => s.type === "dossier").sort((a, b) => (b.choc || 0) - (a.choc || 0));
    const un = (d) => [d.titre, d.categorie, d.lieu || d.pays, d.chiffre && `${d.chiffre.valeur || d.chiffre} ${d.chiffre.libelle || ""}`, Object.values(d).filter((v) => typeof v === "string" && v.length > 40 && !/^https?:/.test(v)).join(" ").slice(0, 1200)].map(net).filter(Boolean).join(" — ");
    const contexte = `Live d'actualité. Dossier le plus fort (la miniature montre CELUI-LÀ) : ${forts[0] ? un(forts[0]) : c.sujet}. Autres dossiers : ${forts.slice(1, 5).map((d) => net(d.titre)).join(" ; ")}`;
    execFileSync("python3", [path.join(path.dirname(new URL(import.meta.url).pathname), "../lib/prompt_miniature.py"), sortie],
      { input: JSON.stringify({ titre: c.titre, contexte, ar: c.lang === "ar" }), stdio: ["pipe", "inherit", "inherit"], timeout: 500000 });
    return true;
  } catch (e) { console.log(`::warning::Prompt de miniature non écrit (${String(e.message).slice(0, 120)}) : le reste du paquet est prêt.`); return false; }
}

export function titreHtml({ lang, titre, bandeau }) {
  const ar = lang === "ar";
  const police = ar ? "'Noto Naskh Arabic','Noto Sans Arabic','DejaVu Sans',sans-serif" : "'Noto Sans','Inter','DejaVu Sans',Arial,sans-serif";
  return `<!doctype html><html dir="${ar ? "rtl" : "ltr"}"><head><meta charset="utf-8"><style>
html,body{margin:0;width:1080px;height:1920px;background:transparent;font-family:${police}}
.b{position:absolute;top:0;left:0;right:0;background:linear-gradient(#0b0b0d,#1a1016);border-top:10px solid #d0141f;border-bottom:6px solid #d0141f;text-align:center;padding:10px 20px 14px}
.k{color:#ffcf3a;font-weight:900;font-size:28px;letter-spacing:${ar ? "0" : "3px"};white-space:nowrap}
.t{font-weight:900;color:#f6efe4;font-size:72px;line-height:1.08;text-shadow:3px 3px 0 #000;text-transform:${ar ? "none" : "uppercase"}}
.t b{color:#ff3b45;white-space:nowrap}
</style></head><body><div class="b"><div class="k">${esc(bandeau)}</div><div class="t">${surligne(titre)}</div></div>
<script>(function(){var t=document.querySelector('.t'),k=document.querySelector('.k');
for(var i=0;i<30&&t.offsetHeight>parseFloat(getComputedStyle(t).fontSize)*1.08*2+6;i++)t.style.fontSize=(parseFloat(getComputedStyle(t).fontSize)*0.94)+'px';
for(var j=0;j<30&&k.scrollWidth>k.clientWidth+1;j++)k.style.fontSize=(parseFloat(getComputedStyle(k).fontSize)*0.94)+'px';})();</script></body></html>`;
}

export async function bandeauTitre(dir, sortie = path.join(dir, "titre.png")) {
  const chrome = chromePath();
  if (!chrome) { console.log("  titre : Chrome introuvable → pas de bandeau"); return false; }
  const tmp = mkdtempSync(path.join(os.tmpdir(), "titre-"));
  try {
    const f = path.join(tmp, "t.html");
    writeFileSync(f, titreHtml(contenu(dir)));
    execFileSync(chrome, ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars", "--default-background-color=00000000",
      "--allow-file-access-from-files", "--force-device-scale-factor=1", "--window-size=1080,1920", `--user-data-dir=${tmp}/u`,
      `--screenshot=${sortie}`, pathToFileURL(f).href], { stdio: "ignore", timeout: 90000 });
    if (!existsSync(sortie)) throw new Error("capture absente");
    console.log(`  🏷 bandeau titre OBS : ${sortie}`);
    return true;
  } catch (e) { console.log(`::warning::Bandeau titre non créé (${String(e.message).slice(0, 120)}) : le reste du paquet est prêt.`); return false; }
  finally { try { rmSync(tmp, { recursive: true, force: true }); } catch {} }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const d = process.argv[2] || "output/warroom";
  await promptMiniature(d);
  await bandeauTitre(d);
}
