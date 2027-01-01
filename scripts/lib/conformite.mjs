// CONTRÔLE DE CONFORMITÉ FINAL (27/12/2026) — même règle que OSINT-teleprompter- src/conformite.py, sans IA, sur tout texte lu
// à l'antenne : retire phrase par phrase les invitations « d'ado » (tapez 1, écrivez X si…, likez, partagez la vidéo,
// abonnez-vous, activez la cloche, commentez, « dans les commentaires »…) et les rappels « pour ceux qui viennent d'arriver ».
// Une vraie question placée avant l'invitation est gardée. Les lignes « ▶ … » ne sont jamais touchées.
const MAJ = "(?:[A-ZÉ]{2,})";
const INVITE = new RegExp(
  "(?<![\\p{L}])(?:tapez\\s+(?:\\d|«|\"|oui(?![\\p{L}])|non(?![\\p{L}])|" + MAJ + ")|[ée]crivez(?:[- ]moi)?\\s+(?:«|\"|oui(?![\\p{L}])|non(?![\\p{L}])|\\d|" + MAJ + "|le\\s+mot|\\S+\\s+(?:dans\\s+le\\s+chat|si)(?![\\p{L}]))|" +
  "[ée]crivez[- ]moi\\s+dans\\s+le\\s+chat|commentez|likez|liker|lâchez\\s+un\\s+(?:like|pouce)|mettez\\s+(?:un\\s+)?(?:like|pouce)|" +
  "partagez\\s+(?:cette|ce|la|le)\\s+(?:vidéo|live|direct)|abonnez[- ]vous|abonnez|activez\\s+la\\s+cloche|" +
  "dans\\s+les\\s+commentaires|en\\s+commentaire|subscribe|hit\\s+the\\s+bell|comment\\s+below|" +
  "اشتركوا|اشترك\\s+في\\s+القناة|فعّ?لوا\\s+الجرس|اكتبوا\\s+في\\s+التعليقات|ضعوا\\s+(?:لايك|إعجاب)|علّ?قوا)", "u");
const INVITE_I = new RegExp(INVITE.source.replaceAll(MAJ, "(?!)"), "iu");      // insensible à la casse (sauf les mots en MAJUSCULES)
const ARRIVE = /(pour\s+ceux\s+qui\s+(viennent\s+d['’]arriver|arrivent|nous\s+rejoignent|vous\s+rejoignent)|vous\s+arrivez\s*\?|vous\s+venez\s+d['’]arriver|je\s+le\s+redis\s+pour\s+ceux|لمن\s+(وصل|انضم)\s+(للتو|الآن))/iu;
// un point DANS un nombre (49.3), un site (lemonde.fr) ou un sigle (U.S.A) ne finit pas une phrase (01/01/2027 : « 49. 3 » au prompteur)
const PHRASES = /(?:[^.!?…؟]|(?<=\d)\.(?=\d)|(?<=[\p{L}\p{N}])\.(?=\p{Ll})|(?<=(?<!\p{L})\p{Lu})\.(?=\p{Lu}))+(?:[.!?…؟]+[»”"]?|$)/gsu;
const trouve = (p) => { const a = INVITE.exec(p), b = INVITE_I.exec(p); if (!a) return b; if (!b) return a; return a.index <= b.index ? a : b; };

function phrase(p) {
  if (ARRIVE.test(p)) return ["", 1];
  const m = trouve(p);
  if (!m) return [p, 0];
  const avant = p.slice(0, m.index);
  const k = Math.max(avant.lastIndexOf("?"), avant.lastIndexOf("؟"));
  if (k >= 0 && avant.slice(0, k).trim().split(/\s+/).length >= 4) return [avant.slice(0, k + 1).trim(), 1];
  for (const sep of [" : ", " — ", " – ", ": "]) {
    const j = avant.lastIndexOf(sep);
    if (j > 0 && avant.slice(0, j).trim().split(/\s+/).length >= 6 && !trouve(avant.slice(0, j))) return [avant.slice(0, j).replace(/[\s,;]+$/, "") + ".", 1];
  }
  return ["", 1];
}

// (28/12/2026) Français de la rue GARANTI, sans IA : même règle que src/conformite.py d'OSINT (de_rue)
const CITATION = /(«[^»]*»|“[^”]*”|"[^"\n]*")/g;
const francais = (t) => {
  const fr = (t.match(/(?<![\p{L}])(le|les|des|vous|est|une|pas|qui|dans|pour|je|il|ils|et|rien|mais|sont|ça)(?![\p{L}])/giu) || []).length;
  const autre = (t.match(/(?<![\p{L}])(che|gli|della|sono|non|the|and|of|is)(?![\p{L}])/giu) || []).length;
  return fr >= 2 && fr > 2 * autre;
};
const rue = (s) => s
  .replace(/(?<![\p{L}])([Cc])e n['’](?=[a-zàâéèêîôû])/gu, "$1'")
  .replace(/(?<![\p{L}])([Jj])e n(?:e |['’])(?=[aàâeéèêiîouh])/gu, "$1'")
  .replace(/(?<![\p{L}])Il n['’]y a(?![\p{L}])/gu, "Y a")
  .replace(/(?<![\p{L}])il n['’]y a(?![\p{L}])/gu, "y a")
  .replace(/(?<![\p{L}])Ne (\p{L})/gu, (_, c) => c.toUpperCase())
  .replace(/(?<![\p{L}])ne (?=[a-zàâéèêîôûç])/gu, "")
  .replace(/(?<![\p{L}])n['’](?!importe|empêche|est-ce)(?=[a-zàâéèêîôû])/gu, "")
  .replace(/(?<![\p{L}])selon (?!qu)/gu, "d'après ").replace(/(?<![\p{L}])Selon (?!qu)/gu, "D'après ")
  .replace(/(?<![\p{L}])cela(?![\p{L}])/gu, "ça").replace(/(?<![\p{L}])Cela /gu, "Ça ");
export const deRue = (texte, sur = false) => !texte || (!sur && !francais(texte)) ? texte : texte.split("\n")
  .map((l) => l.trimStart().startsWith("▶") ? l : l.split(CITATION).map((p, i) => (i % 2 ? p : rue(p))).join("")).join("\n");

/** [texte conforme, nombre de phrases corrigées ou retirées] */
export function nettoyer(texte) {
  if (!texte) return [texte, 0];
  let n = 0;
  const lignes = [];
  for (const ligne of String(texte).split("\n")) {
    if (ligne.trimStart().startsWith("▶") || !ligne.trim()) { lignes.push(ligne); continue; }
    const out = [];
    for (const ph of ligne.match(PHRASES) || []) { const [q, c] = phrase(ph.trim()); n += c; if (q) out.push(q); }
    const nv = out.join(" ").trim();
    if (nv) lignes.push(nv);
  }
  return [deRue(lignes.join("\n").replace(/\n{3,}/g, "\n\n")), n];
}
