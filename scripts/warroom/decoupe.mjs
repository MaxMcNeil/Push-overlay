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

import { ameliorer, actif as passagesActifs, REGLE as REGLE_PASSAGES } from "../lib/passages.mjs";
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
  const langue = golfe ? "en ARABE parlé très simple, comme dans un podcast (jamais littéraire), sans aucune lettre latine" : "en français";
  const sys = `Tu es le monteur d'une chaîne YouTube d'actualité (« ${chaine} ») : tu prépares les SHORTS et les REPORTAGES qui seront
découpés dans l'enregistrement de ce live. Réponds en JSON valide.`;
  const user = `Voici le texte du live, dossier par dossier, phrase par phrase (numéros entre crochets).
${liste}

1) SHORTS : c'est le CONTENU qui décide, jamais un nombre fixe — seulement les passages VRAIMENT choc (au plus un par dossier,
   0 si rien n'est assez fort, jamais un passage moyen pour faire du nombre), chacun = phrases CONSÉCUTIVES d'un même
   dossier, 60 à 130 mots au total (20 à 50 s). UNE seule idée, aucun bonjour ni introduction, jamais d'appel à s'abonner. Le passage doit se comprendre SEUL (sans le reste du live), ouvrir sur le fait le
   plus choc et finir sur une chute forte (chiffre, question, accusation attribuée). Si sa 1re phrase dépend du contexte (« il »,
   « ce pays », « cette affaire »), donne "debut_autonome" : la même phrase réécrite pour être comprise seule, SANS AUCUN fait nouveau.
2) VIDÉOS (reportages 📼 publiés en Première) : le CONTENU décide, jamais un nombre fixe — pense à en proposer dès qu'un dossier
   fait un vrai reportage autonome et fort (souvent 1, parfois 2, 0 si rien ne tient seul). En live, pendant une vidéo 📼
   l'écran disparaît (caméra seule) : préfère un dossier de 3 à 4 minutes de lecture (environ 400 à 560 mots), jamais un dossier
   de plus de 5 minutes (≈ 700 mots), et jamais deux vidéos dans des dossiers voisins.
   "fin" : 1 ou 2 phrases ${langue} qui referment le sujet comme une fin de reportage (bilan + question ouverte au public), SANS fait
   nouveau, sans « likez / abonnez-vous », sans « ce live », sans « nous ».
${REGLE_PASSAGES}
3) Pour chaque Short et chaque vidéo : "titre" (strictement vrai d'après le script : « imposable en totalité » n'est pas « taxé à 100 % » ; provocateur et original, 70 caractères max, ${langue}), "description" (2 phrases,
   ${langue}), "hashtags" (4 à 6, et pour un Short le titre est une question ou une analyse : pays et sujet RÉELS DU PASSAGE seulement, jamais de tendance hors sujet${golfe ? " ; un pays du Golfe UNIQUEMENT s'il est concerné par ce passage (jamais pour un sujet européen, ukrainien…), et alors dans l'ordre Arabie saoudite, Oman, Koweït, Émirats" : ""}),
   "tags" (8 à 12 mots-clés de recherche, sans #).
Réponds : {"shorts": [{"dossier": n, "de": k, "a": k, "debut_autonome": "" , "titre": "…", "description": "…", "hashtags": ["#…"], "tags": ["…"]}],
           "videos": [{"dossier": n, "fin": "…", "titre": "…", "description": "…", "hashtags": ["#…"], "tags": ["…"]}]}`;
  let j;
  try { j = await ia(sys, user, { maxTokens: 6000, temperature: 0.5, tours: 1 }); }   // un seul tour : jamais de longue attente
  catch (e) { log(`  découpage Shorts/vidéos : IA indisponible (${String(e.message).slice(0, 80)}) → live sans passages marqués`); return null; }
  const refus = [];
  let choix = valider(j, dossiers, log, refus);
  if (refus.length) {   // passages hors cahier des charges : un seul nouvel essai, gardé seulement s'il est meilleur
    try {
      const j2 = await ia(sys, `${user}\n\nTA RÉPONSE PRÉCÉDENTE A DES SHORTS REFUSÉS, choisis d'autres bornes de phrases : ${refus.join(" ; ")}`, { maxTokens: 6000, temperature: 0.4, tours: 1 });
      const c2 = valider(j2, dossiers, log);
      if ((c2?.shorts.length || 0) > (choix?.shorts.length || 0)) choix = { shorts: c2.shorts, videos: choix?.videos?.length ? choix.videos : c2.videos };
    } catch (e) { log(`  2e essai de découpage impossible (${String(e.message).slice(0, 60)}) → 1re réponse gardée`); }
  }
  return choix;
}

/** Garde seulement des choix cohérents (indices valides, longueurs raisonnables, un passage par dossier). */
export function valider(j, dossiers, log = () => {}, refus = null) {
  const shorts = [], videos = [], pris = new Set();
  for (const s of Array.isArray(j?.shorts) ? j.shorts : []) {
    const d = Number(s.dossier) - 1, de = Number(s.de), a = Number(s.a);
    const ph = dossiers[d] ? phrasesDe(dossiers[d].texte) : [];
    if (!ph.length || pris.has(d) || !(de >= 0 && a >= de && a < ph.length)) continue;
    const n = mots(ph.slice(de, a + 1).join(" "));
    const passage = ph.slice(de, a + 1).join(" ");
    // cahier des charges Short : 20 à 55 s, ni salutation ni appel à s'abonner
    if (n < 50 || n > 140) { log(`  short écarté (dossier ${d + 1}) : ${n} mots (50 à 140)`); refus?.push(`dossier ${d + 1}, phrases ${de} à ${a} : ${n} mots, il en faut 50 à 140`); continue; }
    if (/^\W*(bonjour|bonsoir|salut|bienvenue|chers amis|مرحبا|السلام عليكم|صباح الخير|مساء الخير)/i.test(passage) || /abonne[sz]?[- ](toi|vous)|abonnez|likez|clochette|اشتركوا? (في|بال)/i.test(passage)) {
      log(`  short écarté (dossier ${d + 1}) : salutation ou appel à s'abonner`); refus?.push(`dossier ${d + 1}, phrases ${de} à ${a} : ni salutation ni appel à s'abonner`); continue; }
    pris.add(d);
    let debut = String(s.debut_autonome || "").trim();
    if (debut && (/[\u0600-\u06FF]/.test(debut) !== /[\u0600-\u06FF]/.test(ph[de]) || mots(debut) > mots(ph[de]) * 2 + 8)) debut = "";   // autre langue / délire
    shorts.push({ d, de, a, debut, meta: meta(s, dossiers[d]) });
  }
  for (const v of Array.isArray(j?.videos) ? j.videos : []) {
    const d = Number(v.dossier) - 1;
    if (!dossiers[d] || videos.some((x) => x.d === d) || videos.length >= 2) continue;
    if (phrasesDe(dossiers[d].texte).length < 6) continue;            // trop court pour un reportage
    // trop long = trop longtemps sans écran en live (mesuré le 25/12 : 8 min de caméra seule → audience divisée par 2)
    if (mots(dossiers[d].texte) > 700) { log(`  vidéo écartée (dossier ${d + 1}) : ${mots(dossiers[d].texte)} mots, trop longue sans écran en live`); continue; }
    if (videos.some((x) => Math.abs(x.d - d) === 1)) continue;          // deux vidéos voisines = caméra seule trop longue
    let fin = String(v.fin || "").trim();
    if (fin && /[\u0600-\u06FF]/.test(fin) !== /[\u0600-\u06FF]/.test(dossiers[d].texte)) fin = "";                  // autre langue que le live
    videos.push({ d, fin, meta: meta(v, dossiers[d]) });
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

/** PASSAGES FORTS : Shorts, débuts de vidéos et ouvertures de dossiers notés, réécrits s'ils sont mous, jugés fidèles (voir lib/passages.mjs).
 *  Modifie ordre[d].texte et choix sur place ; rien ne change si l'IA manque ou si la réécriture n'est pas fidèle ET meilleure. */
export async function renforcer(ordre, choix, { ia, golfe, sujets = false, log = () => {} }) {
  if (!passagesActifs()) return 0;
  const source = ordre.map((d) => `« ${d.titre} »\n${d.texte}`).join("\n\n");
  const S = new Map((choix?.shorts || []).map((x) => [x.d, x])), V = new Map((choix?.videos || []).map((x) => [x.d, x]));
  const P = new Map(), plan = new Map(), items = [];
  const tete = (ph, m, k0, stop) => { let n = 0, k = 0; while (k < stop && (n < m || k < k0)) n += mots(ph[k++]); return k; };
  const j = (ph, a, b) => ph.slice(a, b).join(" ").trim();
  ordre.forEach((dos, d) => {
    if (dos.unique) return;                                   // info d'une seule source : sa formule de prudence ouvre le dossier, on n'y touche pas
    const ph = phrasesDe(dos.texte), s = S.get(d), v = V.get(d);
    if (ph.length < 3) return;
    P.set(d, ph);
    let stop = ph.length;
    if (s) {
      if (s.debut) { ph[s.de] = s.debut; s.debut = ""; }
      stop = s.de;
      items.push({ id: `SHORT-${d + 1}`, type: "short", texte: j(ph, s.de, s.a + 1), titre: s.meta.titre, avant: j(ph, 0, s.de), apres: j(ph, s.a + 1, ph.length), lieu: dos.titre });
    }
    const long = v || sujets;                                 // « sujets à lire » : chaque sujet est une vidéo à lui seul
    const k = long ? tete(ph, 200, 3, Math.min(stop, ph.length - 3)) : tete(ph, 35, 2, Math.min(stop, ph.length - 2));
    if (k < (long ? 2 : 1) || (!v && s && k < 2)) return;
    plan.set(d, k);
    items.push({ id: `${v ? "VIDEO" : "DOSSIER"}-${d + 1}`, type: long ? "video" : "dossier", texte: j(ph, 0, k), apres: j(ph, k, ph.length), lieu: dos.titre,
      ...(v ? { titre: v.meta.titre, fin: v.fin, phrases: ph.map((p, q) => [q, p]).filter(([q]) => q >= k && !(s && q >= s.de && q <= s.a)) } : { avant: !sujets && d ? ordre[d - 1].texte : "" }) });
  });
  const R = await ameliorer(items, golfe ? "en ARABE parlé très simple, sans lettre latine" : "en français parlé", source,
    (sys, user) => ia(sys, user, { maxTokens: 14000, temperature: 0.5, tours: 1 }), log);
  const unpeu = (t) => String(t).replace(/\s+/g, " ").trim();
  for (const [d, ph0] of P) {
    let ph = ph0; const s = S.get(d), v = V.get(d);
    const xs = R.get(`SHORT-${d + 1}`), xo = R.get(`VIDEO-${d + 1}`) || R.get(`DOSSIER-${d + 1}`);
    if (xo) for (const [k, t] of Object.entries(xo.retouches || {})) ph[k] = t;
    if (s && xs) {
      const n = mots(xs.texte);
      if (n >= 50 && n <= 140) {
        const neuf = phrasesDe(unpeu(xs.texte));
        ph = [...ph.slice(0, s.de), ...neuf, ...ph.slice(s.a + 1)]; s.a = s.de + neuf.length - 1;
        s.meta.titre = (xs.titre || s.meta.titre).slice(0, 100);
      }
    }
    if (xo) {
      const k = plan.get(d), neuf = phrasesDe(unpeu(xo.texte));
      ph = [...neuf, ...ph.slice(k)];
      if (s) { s.de += neuf.length - k; s.a += neuf.length - k; }
      if (v) { v.fin = xo.fin || v.fin; v.meta.titre = (xo.titre || v.meta.titre).slice(0, 100); }
    }
    ordre[d].texte = ph.join(" ");
  }
  return R.size;
}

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
