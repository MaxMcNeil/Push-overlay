// scripts/warroom/decoupe.mjs — LE LIVE PENSÉ POUR ÊTRE RECOUPÉ (Shorts + reportages), dès l'écriture.
//
// Après l'écriture (et la traduction pour le Golfe), UN appel IA « monteur » choisit dans le texte FINAL :
//   - des SHORTS : un passage d'un seul tenant (70 à 140 mots, ~30 à 55 s) qui se comprend SEUL, ouvre sur le choc et finit sur
//     une chute ; sa 1re phrase peut être réécrite pour être comprise sans le reste (sans aucun fait nouveau) ;
//   - des VIDÉOS (reportages) : un dossier entier, dont les 2 premières phrases servent de DÉBUT de vidéo et une phrase de FIN
//     (écrite par l'IA, sans fait nouveau) referme le sujet — elle sert aussi de conclusion au dossier pendant le live.
// Au prompteur, ces passages sont encadrés de lignes « ▶ » (jamais lues, jamais suivies par la voix) : 🎬 SHORT / 📼 VIDÉO
// = À LIRE MOT POUR MOT, pour que le découpage automatique les retrouve dans l'enregistrement.
// Sortie decoupe.json : textes exacts + titre, description, hashtags de chaque Short et de chaque vidéo, prêts à publier.
//
// Robustesse : IA indisponible / réponse invalide / passage introuvable → rien n'est marqué (le live reste exactement le même).
// WARROOM_DECOUPE=0 : désactivé.

export const ACTIF = String(process.env.WARROOM_DECOUPE ?? "1").trim() !== "0";
const SEP = /(?<=[.!?…؟])\s+/;
const mots = (t) => String(t || "").split(/\s+/).filter(Boolean).length;
export const phrasesDe = (t) => String(t || "").split(SEP).filter(Boolean);

// Sentinelles posées dans le texte du dossier : invisibles pour le découpage en écrans (pas de fin de phrase suivie d'espace
// à l'intérieur d'un passage marqué → le passage n'est jamais coupé par un changement d'écran ni par une relance).
const S0 = (k) => `⟦${k}⟧`, S1 = (k) => `⟦/${k}⟧`;
const COLLE = "​ ";          // « phrase.​ Suite » : affiché pareil, mais plus de coupure de phrase pour les écrans
export const souder = (t) => String(t).replace(/([.!?…؟])\s+/g, `$1${COLLE}`);
export const desouder = (t) => String(t).replace(/​/g, "");

/** Choix du monteur (un seul appel). dossiers = [{titre, texte}] (texte final, langue du live). */
export async function choisir(dossiers, { ia, golfe, chaine, log = () => {} }) {
  if (!ACTIF || !dossiers.length) return null;
  const liste = dossiers.map((d, i) => `DOSSIER ${i + 1} — « ${d.titre} »\n` +
    phrasesDe(d.texte).map((p, k) => `  [${k}] ${p}`).join("\n")).join("\n\n");
  const langue = golfe ? "en ARABE standard (fusha), sans aucune lettre latine" : "en français";
  const sys = `Tu es le monteur d'une chaîne YouTube d'actualité (« ${chaine} ») : tu prépares les SHORTS et les REPORTAGES qui seront
découpés dans l'enregistrement de ce live. Réponds en JSON valide.`;
  const user = `Voici le texte du live, dossier par dossier, phrase par phrase (numéros entre crochets).
${liste}

1) SHORTS : choisis 2 à 4 passages (au plus un par dossier, dans les dossiers les plus choc), chacun = phrases CONSÉCUTIVES d'un même
   dossier, 70 à 140 mots au total (30 à 55 s). Le passage doit se comprendre SEUL (sans le reste du live), ouvrir sur le fait le
   plus choc et finir sur une chute forte (chiffre, question, accusation attribuée). Si sa 1re phrase dépend du contexte (« il »,
   « ce pays », « cette affaire »), donne "debut_autonome" : la même phrase réécrite pour être comprise seule, SANS AUCUN fait nouveau.
2) VIDÉOS : choisis 1 ou 2 dossiers qui font un reportage autonome de plusieurs minutes (les plus forts, avec un vrai fil).
   "fin" : 1 ou 2 phrases ${langue} qui referment le sujet comme une fin de reportage (bilan + question ouverte au public), SANS fait
   nouveau, sans « likez / abonnez-vous », sans « ce live », sans « nous ».
3) Pour chaque Short et chaque vidéo : "titre" (provocateur et original, 70 caractères max, ${langue}), "description" (2 phrases,
   ${langue}), "hashtags" (3 à 6 : pays et sujet RÉELS DU PASSAGE seulement, jamais de tendance hors sujet${golfe ? " ; un pays du Golfe UNIQUEMENT s'il est concerné par ce passage (jamais pour un sujet européen, ukrainien…), et alors dans l'ordre Arabie saoudite, Oman, Koweït, Émirats" : ""}),
   "tags" (8 à 12 mots-clés de recherche, sans #).
Réponds : {"shorts": [{"dossier": n, "de": k, "a": k, "debut_autonome": "" , "titre": "…", "description": "…", "hashtags": ["#…"], "tags": ["…"]}],
           "videos": [{"dossier": n, "fin": "…", "titre": "…", "description": "…", "hashtags": ["#…"], "tags": ["…"]}]}`;
  let j;
  try { j = await ia(sys, user, { maxTokens: 6000, temperature: 0.5, tours: 1 }); }   // un seul tour : jamais de longue attente
  catch (e) { log(`  découpage Shorts/vidéos : IA indisponible (${String(e.message).slice(0, 80)}) → au moins un reportage 📼 choisi sans IA`); return valider({}, dossiers, log); }
  return valider(j, dossiers, log);
}

/** Garde seulement des choix cohérents (indices valides, longueurs raisonnables, un passage par dossier). */
export function valider(j, dossiers, log = () => {}) {
  const shorts = [], videos = [], pris = new Set();
  for (const s of Array.isArray(j?.shorts) ? j.shorts : []) {
    const d = Number(s.dossier) - 1, de = Number(s.de), a = Number(s.a);
    const ph = dossiers[d] ? phrasesDe(dossiers[d].texte) : [];
    if (!ph.length || pris.has(d) || !(de >= 0 && a >= de && a < ph.length)) continue;
    const n = mots(ph.slice(de, a + 1).join(" "));
    if (n < 45 || n > 190) { log(`  short écarté (dossier ${d + 1}) : ${n} mots`); continue; }
    pris.add(d);
    let debut = String(s.debut_autonome || "").trim();
    if (debut && (/[\u0600-\u06FF]/.test(debut) !== /[\u0600-\u06FF]/.test(ph[de]) || mots(debut) > mots(ph[de]) * 2 + 8)) debut = "";   // autre langue / délire
    shorts.push({ d, de, a, debut, meta: meta(s, dossiers[d]) });
  }
  for (const v of Array.isArray(j?.videos) ? j.videos : []) {
    const d = Number(v.dossier) - 1;
    if (!dossiers[d] || videos.some((x) => x.d === d) || videos.length >= 2) continue;
    if (phrasesDe(dossiers[d].texte).length < 6) continue;            // trop court pour un reportage
    let fin = String(v.fin || "").trim();
    if (fin && /[\u0600-\u06FF]/.test(fin) !== /[\u0600-\u06FF]/.test(dossiers[d].texte)) fin = "";                  // autre langue que le live
    videos.push({ d, fin, meta: meta(v, dossiers[d]) });
  }
  if (!videos.length) {
    // RÈGLE (25/12/2026) : jamais un live sans reportage 📼 (Première). Aucun choix valable de l'IA → le dossier le plus long
    // (de préférence sans Short) est marqué ; sa dernière phrase sert de fin de vidéo (rien n'est ajouté au texte).
    const c = dossiers.map((x, d) => ({ d, n: mots(x.texte || ""), ok: phrasesDe(x.texte || "").length >= 6, libre: !pris.has(d) }))
      .filter((x) => x.ok).sort((a, b) => (b.libre - a.libre) || (b.n - a.n));
    if (c.length) {
      const d = c[0].d, ph = phrasesDe(dossiers[d].texte);
      videos.push({ d, fin: "", meta: meta({ titre: dossiers[d].titre || ph[0].slice(0, 90), description: ph.slice(0, 2).join(" ").slice(0, 300) }, dossiers[d]) });
      log(`  reportage 📼 garanti → dossier ${d + 1} « ${String(dossiers[d].titre || "").slice(0, 60)} »`);
    }
  }
  return shorts.length || videos.length ? { shorts, videos } : null;
}
// hashtag d'un pays du Golfe sur un sujet qui ne le concerne pas = désabonnements (mesuré) → retiré
const PAYS = [[/^#(السعودية|السعوديه|المملكة|saudi|arabiesaoudite)/i, /سعود|الرياض|جدة|المملكة|saoudi|saudi|riyad/i],
  [/^#(عمان|سلطنة_?عمان|oman)$/i, /عُ?مان|مسقط|oman|mascate/i], [/^#(الكويت|koweit|kuwait)$/i, /كويت|koweït|koweit|kuwait/i],
  [/^#(الإمارات|الامارات|emirats|uae)/i, /إمارات|امارات|دبي|أبو ?ظبي|émirats|emirats|dubai|dubaï|abou ?dhabi/i]];
const pertinent = (h, d) => { const t = d ? `${d.titre} ${d.texte}` : ""; const p = PAYS.find(([r]) => r.test(h)); return !p || !d || p[1].test(t); };
const meta = (x, d) => ({
  titre: String(x.titre || "").trim().slice(0, 100), description: String(x.description || "").trim(),
  hashtags: (Array.isArray(x.hashtags) ? x.hashtags : []).map((h) => "#" + String(h).replace(/^#+/, "").replace(/\s+/g, "_")).filter((h) => h.length > 2)
    .filter((h) => pertinent(h, d)).filter((h) => !/^#(تيك_?توك|دويتو|اكسبلور|explore|ترند|trend|fyp|foryou|viral|tiktok|ال?شعب_?الصيني_?ماله_?حل)$/i.test(h)).slice(0, 6),
  tags: (Array.isArray(x.tags) ? x.tags : []).map((t) => String(t).replace(/^#/, "").trim()).filter(Boolean).slice(0, 12),
});

/** Pose les sentinelles dans les textes des dossiers (avant le découpage en écrans). Renvoie la liste à écrire dans decoupe.json. */
export function marquer(ordre, choix) {
  if (!choix) return { shorts: [], videos: [] };
  const sortie = { shorts: [], videos: [] };
  const parD = new Map();
  for (const s of choix.shorts) (parD.get(s.d) || parD.set(s.d, []).get(s.d)).push({ type: "S", ...s });
  for (const v of choix.videos) (parD.get(v.d) || parD.set(v.d, []).get(v.d)).push({ type: "V", ...v });
  let ns = 0, nv = 0;
  const lettres = "ABCD";
  for (const [d, items] of parD) {
    const dos = ordre[d];
    let ph = phrasesDe(dos.texte);
    const v = items.find((x) => x.type === "V"), s = items.find((x) => x.type === "S");
    if (s && s.debut) ph[s.de] = s.debut;                            // 1re phrase rendue compréhensible seule
    const K = v ? lettres[nv++] : null, idS = s ? ++ns : null;
    const out = ph.map((p, k) => {
      let x = p;
      if (s && k === s.de) x = `${S0("S" + idS)} ${x}`;
      if (s && k >= s.de && k < s.a) x = souder(x + " ").trimEnd();  // pas de coupure d'écran DANS le Short
      if (s && k === s.a) x = `${x} ${S1("S" + idS)}`;
      return x;
    });
    if (v) {
      // début de vidéo = les 2 premières phrases (soudées), fin = phrase(s) de conclusion ajoutée(s) au dossier.
      // Si le Short du même dossier commence dès la phrase 0 ou 1, ces phrases sont DÉJÀ à lire mot pour mot (dans le Short) :
      // le repère 📼 ne couvre que ce qui précède le Short (jamais de repères imbriqués au prompteur).
      const der = s && s.de < 2 ? s.de - 1 : Math.min(1, out.length - 1);
      if (der >= 0) {
        out[0] = `${S0("VD" + K)} ${der > 0 ? souder(out[0] + " ").trimEnd() : out[0]}`;
        out[der] = `${out[der]} ${S1("VD" + K)}`;
      }
      if (v.fin) out.push(`${S0("VF" + K)} ${souder(v.fin)} ${S1("VF" + K)}`);
    }
    dos.texte = out.join(" ");
    const brut = (x) => desouder(String(x)).replace(/⟦\/?[A-Z]+\d*[A-D]?⟧\s?/g, "").replace(/\s{2,}/g, " ").trim();
    if (s) sortie.shorts.push({ id: `S${idS}`, dossier: d + 1, titre_dossier: dos.titre, texte: brut(ph.slice(s.de, s.a + 1).join(" ")), ...s.meta });
    if (v) sortie.videos.push({ id: `V${K}`, dossier: d + 1, titre_dossier: dos.titre, debut: brut(ph.slice(0, 2).join(" ")),
      fin: brut(v.fin || ph[ph.length - 1]), texte: brut(dos.texte), ...v.meta });
  }
  return sortie;
}

/** Remplace les sentinelles par des lignes « ▶ » du prompteur (jamais lues) et retire les liaisons invisibles. */
export function lignesPrompteur(texte, golfe) {
  const AR = { A: "أ", B: "ب", C: "ج", D: "د" };   // aucune lettre latine à l'écran du Golfe
  const L = golfe
    ? { S: (n) => `▶ 🎬 مقطع قصير ${n} · اقرأ حرفيًا ⬇`, Sf: (n) => `▶ ⏹ نهاية المقطع القصير ${n}`,
        VD: (k) => `▶ 📼 فيديو ${AR[k]} · البداية · اقرأ حرفيًا ⬇`, VDf: () => "▶ ⏹ نهاية بداية الفيديو",
        VF: (k) => `▶ 📼 فيديو ${AR[k]} · الخاتمة · اقرأ حرفيًا ⬇`, VFf: (k) => `▶ ⏹ نهاية الفيديو ${AR[k]}` }
    : { S: (n) => `▶ 🎬 SHORT ${n} · À LIRE MOT POUR MOT ⬇`, Sf: (n) => `▶ ⏹ fin du short ${n}`,
        VD: (k) => `▶ 📼 VIDÉO ${k} · DÉBUT · À LIRE MOT POUR MOT ⬇`, VDf: () => "▶ ⏹ fin du début de vidéo",
        VF: (k) => `▶ 📼 VIDÉO ${k} · FIN · À LIRE MOT POUR MOT ⬇`, VFf: (k) => `▶ ⏹ fin de la vidéo ${k}` };
  return desouder(String(texte))
    .replace(/\s*⟦S(\d+)⟧\s*/g, (_, n) => `\n${L.S(n)}\n`).replace(/\s*⟦\/S(\d+)⟧\s*/g, (_, n) => `\n${L.Sf(n)}\n`)
    .replace(/\s*⟦VD([A-D])⟧\s*/g, (_, k) => `\n${L.VD(k)}\n`).replace(/\s*⟦\/VD([A-D])⟧\s*/g, () => `\n${L.VDf()}\n`)
    .replace(/\s*⟦VF([A-D])⟧\s*/g, (_, k) => `\n${L.VF(k)}\n`).replace(/\s*⟦\/VF([A-D])⟧\s*/g, (_, k) => `\n${L.VFf(k)}\n`)
    .replace(/\n{3,}/g, "\n\n").trim();
}
/** Texte sans aucune marque (pour l'écran, le minutage, le JSON). */
export const sansMarques = (t) => desouder(String(t || "")).replace(/\s*⟦\/?[A-Z]+\d*[A-D]?⟧\s*/g, " ").replace(/\s{2,}/g, " ").trim();
