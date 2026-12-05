// node scripts/warroom/complot.test.mjs — garde-fous du dossier « ce qui circule » (sans réseau : IA et flux simulés).
import assert from "node:assert/strict";
import { sujetInterdit, verificationsPropres, lireFlux, dossierComplot, ENCADREMENT } from "./complot.mjs";

let n = 0;
const t = async (nom, f) => { try { await f(); n++; } catch (e) { console.error(`✗ ${nom}\n  ${e.stack || e.message}`); process.exitCode = 1; } };

await t("théories qui accusent un peuple ou une religion : interdites", () => {
  for (const x of ["Les Juifs derrière la mort de JFK", "le lobby juif contrôle", "les musulmans derrière un complot", "le grand remplacement organisé", "Soros finance tout"])
    assert.ok(sujetInterdit(x), x);
});
await t("santé / remèdes : interdits", () => { for (const x of ["le vaccin tue", "un remède miracle contre le cancer", "ivermectine cachée"]) assert.ok(sujetInterdit(x), x); });
await t("géopolitique autorisée", () => {
  for (const x of ["L'ambassadeur russe retrouvé mort après avoir remis un dossier JFK", "Un document caché sur la guerre en Ukraine", "Mort suspecte d'un banquier à Londres"])
    assert.equal(sujetInterdit(x), "", x);
});
await t("vérifications : format imposé, longueur bornée", () => {
  const v = verificationsPropres(["FAUX : il est mort à Moscou, pas à Washington", "non prouvé - aucun lien avec Israël dans le dossier", "blabla sans verdict", "x".repeat(120)]);
  assert.deepEqual(v, ["FAUX : il est mort à Moscou, pas à Washington", "NON PROUVÉ : aucun lien avec Israël dans le dossier"]);
});
await t("flux RSS et Atom lus", () => {
  const rss = `<rss><channel><item><title><![CDATA[Non, l'ambassadeur n'est pas mort à Washington]]></title><link>https://ex.fr/a</link><pubDate>Fri, 04 Dec 2026 10:00:00 GMT</pubDate><description>&lt;p&gt;La rumeur&lt;/p&gt;</description></item></channel></rss>`;
  const atom = `<feed><entry><title>Viral claim about JFK files</title><link href="https://ex.com/b"/><updated>2026-12-03T10:00:00Z</updated><summary>Claim</summary></entry></feed>`;
  const a = lireFlux(rss, "X", "fr"), b = lireFlux(atom, "Y", "en");
  assert.equal(a[0].url, "https://ex.fr/a"); assert.equal(a[0].resume, "La rumeur"); assert.equal(b[0].url, "https://ex.com/b"); assert.ok(b[0].date.startsWith("2026-12-03"));
});

// ---- bout en bout avec une IA simulée
const items = [0, 1, 2, 3].map((i) => ({ titre: `Rumeur ${i} : un ambassadeur retrouvé mort après un dossier secret`, url: `https://verif.fr/${i}`, date: new Date().toISOString(), resume: "ce qui circule", source: "CheckNews", langue: "fr" }));
const long = (k) => Array.from({ length: k }, (_, i) => `Selon ce qui circule, détail numéro ${i} de la théorie.`).join(" ");
const iaSim = (texte, verifs = ["FAUX : mort à Moscou, pas à Washington", "NON PROUVÉ : aucun lien établi"]) => async (sys, user) =>
  (/Choisis les 3/.test(user) ? { choix: [{ id: 1, choc: 9, theorie: "un ambassadeur mort après un dossier JFK" }] }
    : { titre_ecran: "L'ambassadeur et le dossier JFK", texte, verifications: verifs, origine: "Substack, X", accroche_teaser: "Un ambassadeur, un dossier, une mort" });
const lireSim = async () => "Article de vérification. ".repeat(40);
await t("dossier complot complet : encadrement, vérifications à l'écran, tampon rumeur", async () => {
  const d = await dossierComplot({ ia: iaSim(long(45)), lire: lireSim, log: () => {}, items });
  assert.ok(d && d.rumeur && d.complot && d.categorie === "RUMEUR");
  assert.ok(d.texte.startsWith(ENCADREMENT)); assert.equal(d.faits.length, 2); assert.ok(/vérification/.test(d.sources[0].nom));
});
await t("texte qui accuse une religion → refusé", async () => {
  const d = await dossierComplot({ ia: iaSim(long(45) + " Les juifs seraient derrière."), lire: lireSim, log: () => {}, items });
  assert.equal(d, null);
});
await t("texte avec « nous » → refusé", async () => assert.equal(await dossierComplot({ ia: iaSim(long(45) + " Nous savons tout."), lire: lireSim, log: () => {}, items }), null));
await t("texte trop court → refusé", async () => assert.equal(await dossierComplot({ ia: iaSim(long(5)), lire: lireSim, log: () => {}, items }), null));
await t("sans vérifications → refusé", async () => assert.equal(await dossierComplot({ ia: iaSim(long(45), ["blabla"]), lire: lireSim, log: () => {}, items }), null));
await t("article illisible → refusé", async () => assert.equal(await dossierComplot({ ia: iaSim(long(45)), lire: async () => "", log: () => {}, items }), null));
await t("IA en panne → pas de dossier, pas de plantage", async () => assert.equal(await dossierComplot({ ia: async () => { throw new Error("503"); }, lire: lireSim, log: () => {}, items }), null));
await t("markdown retiré du texte", async () => {
  const d = await dossierComplot({ ia: iaSim("**Contexte** " + long(45) + " (source 2)"), lire: lireSim, log: () => {}, items });
  assert.ok(d && !/\*\*|source 2/.test(d.texte));
});

console.log(process.exitCode ? "ÉCHECS ci-dessus" : `✓ ${n} tests réussis`);
