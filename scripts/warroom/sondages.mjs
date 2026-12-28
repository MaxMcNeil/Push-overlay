// 📊 SONDAGES DU LIVE (26/12/2026) — une ligne « ▶ 📊 Question ? | Réponse A | Réponse B » au début de chaque dossier.
// L'appli Prompteur publie toute seule le VRAI sondage YouTube dans le chat quand tu commences à lire le dossier ; il dure tout
// le dossier et se ferme au suivant (workflow « sondage-live » de liveYOUTUBE-AUTO). Rien sur la vidéo.
// Jamais bloquant : IA indisponible ou réponse douteuse → le dossier part sans sondage, le live n'est jamais retardé.
// Le Journal du NON seulement pour l'instant (pas l'édition Golfe).

// mots que le Prompteur et la découpe des écrans lisent comme des repères : jamais dans une question de sondage
const INTERDITS = /dossier|ouverture|cl[ôo]ture|commentaire|cam[ée]ra seule|war ?room/i;
// invitations « d'ado » bannies de la chaîne
const ADO = /\b(likez?|abonnez|partagez|écrivez|tapez|commentez)\b/i;

const plat = (s) => String(s ?? "").replace(/\|/g, "/").replace(/\s+/g, " ").trim();

/** Question et réponses propres, ou null si le sondage ne doit pas partir (trop long, mal écrit, risqué). */
export function nettoyerSondage(question, reponses) {
  let q = plat(question).replace(/^[-–—•\s]+|[-–—\s]+$/g, "");
  if (!q) return null;
  q = q.replace(/\s*[?？]*\s*$/, "") + " ?";                 // une vraie question, ponctuation française
  const r = (Array.isArray(reponses) ? reponses : []).map((x) => plat(x).replace(/^[-–—•\s]+|[-–—.\s]+$/g, "")).filter(Boolean).slice(0, 4);
  if (q.length > 60 || r.length < 2 || r.some((x) => x.length > 30)) return null;
  if (INTERDITS.test(q) || ADO.test(q) || r.some((x) => INTERDITS.test(x) || ADO.test(x))) return null;
  if (new Set(r.map((x) => x.toLowerCase())).size < r.length) return null;
  return { question: q, reponses: r };
}

export const ligneSondage = (s) => `▶ 📊 ${s.question} | ${s.reponses.join(" | ")}`;

const SYS = `Tu écris les SONDAGES YouTube d'un live de la chaîne « Le Journal du NON » (public français adulte, 40 ans et plus, en colère contre le système).
Un seul sondage pour tout le live. Réponds en JSON valide uniquement.`;

/**
 * dossiers = [{ titre, texte }] → tableau de même longueur : { question, reponses } ou null pour chaque dossier.
 * ia(sys, user, options) = l'appel IA du script War Room (renvoie le JSON déjà lu).
 */
export async function preparerSondages(dossiers, ia, { log = console.log } = {}) {
  const res = dossiers.map(() => null);
  if (!dossiers.length) return res;
  const blocs = dossiers.map((d, i) => `[${i + 1}] « ${plat(d.titre)} »\n${plat(d.texte).split(" ").slice(0, 110).join(" ")}`).join("\n\n");
  const user = `Voici les sujets du live (titre puis début du texte lu à l'antenne) :

${blocs}

Écris UN SEUL sondage pour TOUT le live (il reste affiché du début à la fin), sur le sujet LE PLUS CHAUD de la liste
(celui qui choque et divise le plus) :
- la question oblige le public à PRENDRE POSITION sur ce sujet : tranchée, choc, indignée, en français parlé simple (pas de jargon) ;
- 45 caractères MAXIMUM pour la question (espaces compris), elle finit par « ? » ; exemple de ton : « Dettes, pourquoi aucun politique jugé ? » ;
- 2 à 4 réponses de 25 caractères MAXIMUM chacune, de vraies positions différentes (dont au moins une qui accuse le système, les élites ou les responsables) ; jamais « je ne sais pas », jamais deux réponses qui disent la même chose ;
- parler de « la France », « les Français », jamais « nous » ni « on » pour la France ;
- aucune invitation du type « likez », « abonnez-vous », « écrivez » ;
- ne jamais affirmer qu'une personne nommée a commis un délit qui n'est pas jugé : la question porte sur les responsabilités, le système, ce que les Français acceptent ou refusent ;
- ne jamais utiliser les mots « dossier », « ouverture », « clôture », « commentaire » ;
- rester strictement sur ce que dit ce sujet (aucun fait inventé).

Réponds : {"sondages": [{"n": numéro du sujet choisi, "question": "…", "reponses": ["…", "…", "…"]}]}`;
  let j = null;
  try { j = await ia(SYS, user, { maxTokens: 1800, temperature: 0.7, tours: 2 }); }
  catch (e) { log(`  sondages : IA indisponible (${String(e.message).slice(0, 80)}) → live sans sondage`); return res; }
  for (const x of Array.isArray(j?.sondages) ? j.sondages : []) {
    const k = Number(x?.n) - 1;
    if (!(k >= 0 && k < dossiers.length) || res[k]) continue;
    res[k] = nettoyerSondage(x.question, x.reponses);
    if (res[k]) break;                               // un seul sondage par live
  }
  log(`  sondage du live : ${res.some(Boolean) ? "1 📊 (au début du script)" : "aucun (réponse IA trop longue ou douteuse)"}`);
  return res;
}
