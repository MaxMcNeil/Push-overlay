// LES 90 PREMIÈRES SECONDES (01/01/2027) — même règle que OSINT-teleprompter- src/ouverture.py (mesuré : deux spectateurs sur trois
// partent avant 1 min 35, ensuite la courbe est presque plate). Jamais bloquant.
export const REGLE = `LES 90 PREMIÈRES SECONDES (règle PRIORITAIRE de la chaîne ; mesuré : deux spectateurs sur trois partent avant 1 min 30, ensuite
presque plus personne ne part) :
- TA PREMIÈRE PHRASE tient la promesse du titre et de la miniature : LE fait le plus dur, concret (qui, quoi, combien), tout de suite.
- AVANT 20 SECONDES, une promesse PRÉCISE de ce qui vient plus tard et qui est VRAIMENT dans ce texte (« et le pire, c'est ce que le
  ministère a répondu ») ; jamais une promesse vide (« restez jusqu'au bout ») ni une révélation qui n'arrivera pas.
- JUSQU'À 1 MIN 30 : un fait NOUVEAU toutes les 2 ou 3 phrases, chacun plus grave que le précédent. Qui parle, où, quand : glissé DANS le
  fait, en trois mots. Pas de fait nouveau disponible ? La conséquence concrète pour celui qui regarde. Jamais un fait inventé ou gonflé.
- INTERDIT avant 1 min 30 : bonjour, bienvenue, présenter la chaîne ou la vidéo, sommaire, « aujourd'hui je vais vous parler de »,
  « dans cette vidéo », « pour comprendre », « commençons par », une définition, un rappel historique, une explication de contexte.`;
const INSTALLE = {
  fr: /(?<![\p{L}\p{N}])(?:bonjour|bonsoir|bienvenue|salut à tous|chers? (?:amis|abonnés))(?![\p{L}\p{N}])|(?:(?<=[\p{L}\p{N}])(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?=[\p{L}\p{N}]))aujourd'hui,? (?:je|on) (?:vais|va) (?:vous )?(?:parler|voir|revenir|commenter)|(?<![\p{L}\p{N}])(?:dans cette vidéo|dans ce live),? (?:je|on|vous|nous) (?:vais|va|allez|allons)(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?:je|on) (?:vais|va) (?:vous )?(?:présenter|parler de|commenter une vidéo)|^pour (?:bien )?comprendre(?:(?<=[\p{L}\p{N}])(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?=[\p{L}\p{N}]))|(?:(?<=[\p{L}\p{N}])(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?=[\p{L}\p{N}]))il faut (?:d'abord )?(?:remonter|revenir)(?![\p{L}\p{N}])|^commençons(?:(?<=[\p{L}\p{N}])(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?=[\p{L}\p{N}]))|^avant de (?:commencer|continuer)(?![\p{L}\p{N}])|(?:(?<=[\p{L}\p{N}])(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?=[\p{L}\p{N}]))au programme(?:(?<=[\p{L}\p{N}])(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?=[\p{L}\p{N}]))|^(?:petit )?rappel(?:ons|ez-vous)?(?:(?<=[\p{L}\p{N}])(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?=[\p{L}\p{N}]))|^(?:un peu de|remettons|d'abord,? (?:un peu de |le )?)(?: ?le | ?les )?(?:contexte|choses en contexte)|(?:(?<=[\p{L}\p{N}])(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?=[\p{L}\p{N}]))la route de ce soir(?:(?<=[\p{L}\p{N}])(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?=[\p{L}\p{N}]))/iu,
  ar: /السلام عليكم|مرحبا|أهلا|صباح الخير|مساء الخير|في هذا (?:الفيديو|البث)|(?:اليوم|سوف|راح) (?:سنتحدث|نتكلم|أتكلم|أحدثكم|نتحدث)|لكي نفهم|لنبدأ|حتى نفهم|برنامج (?:اليوم|الليلة)/iu,
};
const PROMESSE = {
  fr: /(?:(?<=[\p{L}\p{N}])(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?=[\p{L}\p{N}]))pire(?:(?<=[\p{L}\p{N}])(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?=[\p{L}\p{N}]))|à la fin|tout à l'heure|dans (?:un instant|quelques (?:minutes|secondes))|vous allez (?:voir|entendre|comprendre|découvrir|tomber)|attendez|gardez (?:ça|bien|ce)|pas (?:encore )?(?:fini|tout)(?![\p{L}\p{N}])|plus loin|(?:(?<=[\p{L}\p{N}])(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?=[\p{L}\p{N}]))la suite(?:(?<=[\p{L}\p{N}])(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?=[\p{L}\p{N}]))|ce (?:que|qu')[^.!?]{3,60}(?:arrive|vient)|et là,? vous|c'est (?:que )?le début|le plus grave/iu,
  ar: /الأسوأ|الأخطر|في النهاية|بعد قليل|بعد شوي|سترون|ستسمعون|راح (?:تسمع|تشوف)|انتظروا|استنوا|ليس كل شيء|مو كل شي|لم ينته|ما خلص|تذكروا|احفظوا|هذه (?:فقط |مجرد )?البداية|والقادم/iu,
};
const phr = (t) => String(t || "").split(/(?<=[.!?…؟])\s+/);
const nu = (p) => p.replace(/[«“][^»”]*[»”]/g, "«»").replace(/’/g, "'").replace(/^[\s«»"—-]+|[\s«»"—-]+$/g, "");

/** Ce qui fait partir le public avant 1 min 30 ([] = conforme). */
export function defauts(texte, lang = "fr", wpm = 150) {
  const t = String(texte || "").split(/\s+/).filter(Boolean).slice(0, Math.round(wpm * 1.5)).join(" ");
  if (t.split(" ").length < 20) return [];
  const ko = phr(t).filter((p) => INSTALLE[lang].test(nu(p))).map((p) => `phrase d'installation avant 1 min 30 (« ${p.split(/\s+/).slice(0, 9).join(" ")}… »)`);
  if (!PROMESSE[lang].test(t.replace(/’/g, "'"))) ko.push("aucune promesse précise de ce qui vient plus tard");
  return ko;
}

/** Filet sans IA : phrases d'installation retirées, sans jamais vider le texte. */
export function sansInstallation(texte, lang = "fr") {
  const r = phr(texte).filter((p) => !INSTALLE[lang].test(nu(p))).join(" ").trim();
  return r.split(/\s+/).length >= Math.max(8, String(texte || "").split(/\s+/).length * 0.5) ? r : texte;
}
