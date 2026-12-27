// ÉCRAN COUPÉ PENDANT LES PASSAGES À RECOUPER (live VISIBLE : écrans transparents par-dessus la caméra).
// Un Short ou une vidéo horizontale coupés dans le replay ne doivent JAMAIS contenir l'écran du live (double habillage,
// « À suivre : … », et pour les Premières le fond vert ne se détoure plus). Dans la feuille du prompteur :
//   • « ▶ DOSSIER 90 » (écran vide wr-90, transparent) est posé ~AVANCE mots AVANT chaque « ▶ 🎬 » / « ▶ 📼 … DÉBUT » :
//     l'appli suit ta voix avec un peu de retard, et le flash ALERTE du changement d'écran tombe ainsi hors du passage ;
//   • pendant une vidéo 📼 (début → fin), les changements d'écran internes sont neutralisés (aucun écran ne revient) ;
//   • après la fin du passage, l'écran du dossier en cours revient — sauf si un nouveau dossier commence juste après.
// Mesuré sur le live du 10/12/2026 : avec une seule phrase d'avance, 2 Shorts sur 7 gardaient l'écran 3 à 25 s.
const MOTS = (l) => (l.trim() && !l.trim().startsWith("▶") ? l.trim().split(/\s+/).length : 0);
const ECRAN = (l) => { const m = l.trim().startsWith("▶") && l.toUpperCase().match(/DOSSIER\s+(\d+)/); return m ? Number(m[1]) : null; };

export function couperEcrans(texte, { avance = Number(process.env.ECRAN_COUPE_AVANCE_MOTS || 40) } = {}) {
  const L = texte.split("\n");
  const debutPassage = (l) => l.startsWith("▶ 🎬") || (l.startsWith("▶ 📼") && /DÉBUT/.test(l));
  // 1) pendant chaque vidéo 📼 : neutraliser les repères d'écran internes
  let dans = false;
  for (let i = 0; i < L.length; i++) {
    const l = L[i].trim();
    if (l.startsWith("▶ 📼") && /DÉBUT/.test(l)) { dans = true; continue; }
    if (dans && l.startsWith("▶ ⏹ fin de la vidéo")) { dans = false; continue; }
    if (dans && ECRAN(l) !== null) L[i] = L[i].replace(/▶\s*/, "▶ (écran coupé) ").replace(/DOSSIER\s+(\d+)/i, "Dossier n°$1");
  }
  // 2) écran vide AVANT chaque passage (≈ avance mots plus tôt, sans remonter au-delà du dossier en cours)
  const out = [];
  let dansVideo = false, ecranCourant = null, ouverture = false;
  for (let i = 0; i < L.length; i++) {
    const l = L[i], s = l.trim();
    const e = ECRAN(s);
    if (s.startsWith("▶") && /OUVERTURE|CAMÉRA SEULE AU DÉBUT/.test(s.toUpperCase())) { ouverture = /CAMÉRA SEULE AU DÉBUT/.test(s.toUpperCase()) ? "camera" : true; ecranCourant = null; }
    else if (e !== null && e !== 90) { ecranCourant = e; ouverture = false; }
    else if (/^▶ \(écran coupé\) Dossier n°(\d+)/.test(s)) { ecranCourant = Number(s.match(/n°(\d+)/)[1]); ouverture = false; }   // écran du dossier commencé PENDANT la vidéo : c'est lui qui revient après
    if (debutPassage(s) && !dansVideo) {
      const etiquette = s.startsWith("▶ 📼") ? "la vidéo horizontale (écran retiré jusqu'à la fin de la vidéo)" : "le Short (écran retiré : le Short sera propre)";
      // remonter dans out jusqu'à ~avance mots, sans franchir un repère ▶ (dossier, passage précédent)
      let j = out.length, mots = 0;
      while (j > 0 && mots < avance) {
        const p = out[j - 1].trim();
        if (p.startsWith("▶")) {
          if (p.includes("📊")) { j--; continue; }        // ligne de sondage : n'est pas un écran, on la traverse
          // un début d'écran de dossier trop proche du passage : on le saute (son écran n'apparaîtra qu'après le passage)
          if (ECRAN(p) !== null && ECRAN(p) !== 90 && !/retour/i.test(p)) {
            out[j - 1] = out[j - 1].replace(/▶\s*/, "▶ (écran après le passage) ").replace(/DOSSIER\s+(\d+)/i, "Dossier n°$1");
            j--; continue;
          }
          break;
        }
        const n = MOTS(out[j - 1]);
        if (mots + n > avance && n > 0) {
          // couper ce paragraphe : garder la fin (~avance - mots mots) après l'écran vide
          const ph = out[j - 1].trim().split(/(?<=[.!?…»])\s+/);
          let k = ph.length, m = 0;
          while (k > 1 && m < avance - mots) { k--; m += ph[k].split(/\s+/).length; }
          if (k > 0 && k < ph.length) { out.splice(j - 1, 1, ph.slice(0, k).join(" "), ph.slice(k).join(" ")); j = j; mots += m; }
          break;
        }
        mots += n; j--;
      }
      out.splice(j, 0, `▶ DOSSIER 90 · caméra seule pendant ${etiquette}`);
      if (s.startsWith("▶ 📼")) dansVideo = true;
      out.push(l);
      continue;
    }
    out.push(l);
    const fin = s.startsWith("▶ ⏹ fin du short") ? !dansVideo : s.startsWith("▶ ⏹ fin de la vidéo");
    if (fin) {
      if (s.startsWith("▶ ⏹ fin de la vidéo")) dansVideo = false;
      // retour de l'écran, seulement s'il reste du texte à lire avant le prochain dossier
      let k = i + 1;
      while (k < L.length && !L[k].trim()) k++;
      const suivant = (L[k] || "").trim();
      const nouveauDossier = suivant.startsWith("▶") && (ECRAN(suivant) !== null || /CLÔTURE|CLOTURE/.test(suivant.toUpperCase()));
      if (!nouveauDossier && (ecranCourant !== null || ouverture))
        out.push(ouverture === "camera" ? "▶ DOSSIER 90 (retour : caméra seule au début)" : ouverture ? "▶ OUVERTURE (retour de l'écran)" : `▶ DOSSIER ${ecranCourant} (retour de l'écran)`);
    }
  }
  return out.join("\n");
}

// usage en ligne de commande : node scripts/warroom/ecran-coupe.mjs output/warroom/prompteur.txt
if (process.argv[1] && process.argv[1].endsWith("ecran-coupe.mjs") && process.argv[2]) {
  const { readFileSync, writeFileSync } = await import("fs");
  const f = process.argv[2];
  const t = readFileSync(f, "utf8");
  if (/▶ DOSSIER 90/.test(t)) console.log("Écrans déjà coupés autour des passages : rien à faire.");
  else { writeFileSync(f, couperEcrans(t)); console.log(`Écran coupé autour de ${(t.match(/^▶ (🎬|📼.*DÉBUT)/gm) || []).length} passage(s) à recouper.`); }
}
