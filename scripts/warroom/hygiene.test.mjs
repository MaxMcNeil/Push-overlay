// node scripts/warroom/hygiene.test.mjs — cas RÉELS de la War Room du 05/12/2026 + cas limites. Échec = code de sortie 1.
import assert from "node:assert/strict";
import { regrouperSemaine } from "./collect.mjs";
import { titreCourt, titreValide, sansMiseEnForme, accrocheDepuisTitre, accrochePerdue, affairePerimee, finitionOrale, mmss } from "./hygiene.mjs";

let n = 0;
const t = (nom, f) => { try { f(); n++; } catch (e) { console.error(`✗ ${nom}\n  ${e.message}`); process.exitCode = 1; } };

// ---- titres (constat : « Un homme de 55 ans condamné à 19… », « au moins huit morts dont trois étrangers et… »)
t("titre long sans articulation : coupé sur un mot plein", () => {
  const r = titreCourt("Un homme de 55 ans condamné à 19 ans de réclusion en Charente pour avoir violé neuf victimes");
  assert.ok(titreValide(r), r); assert.ok(!/…/.test(r)); assert.ok(r.split(" ").length <= 9, r);
});
t("titre qui finirait par un nombre ou « et » : recule", () => {
  const r = titreCourt("au moins huit morts dont trois étrangers et douze blessés à Kiev après des frappes russes massives");
  assert.equal(r, "Au moins huit morts dont trois étrangers"); assert.ok(titreValide(r));
});
t("articulation « : » préférée", () => {
  const r = titreCourt("Clichy-la-Garenne : une élue socialiste enceinte violemment agressée devant son domicile hier soir");
  assert.ok(titreValide(r), r); assert.ok(r.split(" ").length <= 9, r);
});
t("titre court inchangé (sauf majuscule)", () => assert.equal(titreCourt("explosion mortelle à La Plaine"), "Explosion mortelle à La Plaine"));
t("« … » final retiré", () => assert.ok(titreValide(titreCourt("Un homme de 55 ans condamné à 19…"))));
t("titreValide refuse les titres coupés", () => {
  for (const x of ["Un homme de 55 ans condamné à 19…", "au moins huit morts dont trois étrangers et", "Explosion à", "Seul"]) assert.ok(!titreValide(x), x);
  for (const x of ["Sarov : explosion sur un site nucléaire", "CHU de Bordeaux : 4 millions de dossiers volés"]) assert.ok(titreValide(x), x);
});
t("jamais de titre vide ni d'un seul mot creux", () => { assert.equal(titreCourt(""), ""); assert.ok(titreCourt("de la").length <= 5); });
t("élision finale (« d'») jamais en fin", () => assert.ok(!/['’]$/.test(titreCourt("Le maire annonce la fermeture immédiate de toutes les écoles d'"))));

// ---- mise en forme (constat : « **Déroulement** Dans la nuit… », « (source 6) »)
t("titre de section en gras retiré, phrase gardée", () => {
  const r = sansMiseEnForme("Un événement mortel s'est produit. **Déroulement** Dans la nuit, des jeunes ont allumé un feu. **Analyse** À mon sens, c'est grave.");
  assert.ok(!/\*\*|Déroulement|Analyse/.test(r), r); assert.ok(/Dans la nuit/.test(r) && /À mon sens/.test(r));
});
t("renvois de source retirés", () => {
  const r = sansMiseEnForme("Un étudiant de 21 ans (source 6). Le maire a réagi (source 4). Voir aussi [source 3] et (sources 2 et 5).");
  assert.ok(!/source/i.test(r), r); assert.ok(/21 ans\./.test(r), r);
});
t("gras ordinaire : contenu gardé", () => assert.equal(sansMiseEnForme("C'est **inacceptable** pour les familles."), "C'est inacceptable pour les familles."));
t("titre markdown en début de ligne retiré", () => assert.equal(sansMiseEnForme("## Contexte\nLe CHU a été piraté."), "Le CHU a été piraté."));
t("texte propre inchangé", () => { const s = "Selon Le Monde, 5 morts. Pourquoi ? Personne ne le dit."; assert.equal(sansMiseEnForme(s), s); });
t("nombres entre parenthèses non touchés", () => assert.equal(sansMiseEnForme("Une hausse (6 %) en un an."), "Une hausse (6 %) en un an."));

t("renvoi de source en arabe retiré", () => assert.equal(sansMiseEnForme("قتل خمسة أشخاص (المصدر 3)."), "قتل خمسة أشخاص."));
t("titre arabe court inchangé", () => assert.equal(titreCourt("انفجار في ساروف"), "انفجار في ساروف"));

// ---- accroche perdue (constat : Clichy commençait par « L'agresseur a été interpellé… »)
t("accroche retirée détectée", () => assert.ok(accrochePerdue("Une élue enceinte a été agressée à Clichy. L'agresseur a été interpellé.", "L'agresseur a été interpellé.")));
t("accroche seulement reformulée (recadrée) : pas de doublon", () => assert.ok(!accrochePerdue(
  "Une violente explosion a tué un jeune homme de 21 ans et blessé quatre personnes à La Plaine, à Marseille.",
  "À La Plaine, à Marseille, une violente explosion a tué un jeune homme de 21 ans et blessé quatre personnes, selon Actu. Suite.")));
t("accroche gardée : rien à faire", () => assert.ok(!accrochePerdue("Une élue enceinte a été agressée. Suite.", "Une élue enceinte a été agressée. Suite modifiée.")));
t("accroche depuis le titre de l'article", () => {
  assert.equal(accrocheDepuisTitre("Clichy : une élue PS enceinte agressée devant chez elle - Le Parisien", "Le Parisien"),
    "Clichy : une élue PS enceinte agressée devant chez elle, selon Le Parisien.");
  assert.equal(accrocheDepuisTitre("VIDÉO. Trop court", "X"), "");
});

// ---- vieille affaire réchauffée (constat : « affaire Arnault » du 05/12)
const AUJ = Date.parse("2026-12-06T09:00:00Z");
t("affaire ancienne sans fait nouveau → écartée", () => assert.ok(affairePerimee({ affaire_ancienne: true, fait_nouveau: "" }, AUJ)));
t("affaire ancienne AVEC fait nouveau du jour → gardée", () => assert.equal(affairePerimee({ affaire_ancienne: true, fait_nouveau: "deux nouvelles mises en examen samedi", date_fait: "2026-12-05" }, AUJ), ""));
t("fait daté de février → écarté même si l'IA dit fait nouveau", () => assert.ok(affairePerimee({ affaire_ancienne: true, fait_nouveau: "mise en examen", date_fait: "2026-02-14" }, AUJ)));
t("info du jour ordinaire → gardée", () => { assert.equal(affairePerimee({ affaire_ancienne: false, date_fait: "2026-12-06" }, AUJ), ""); assert.equal(affairePerimee({}, AUJ), ""); });
t("date illisible → pas de faux rejet", () => assert.equal(affairePerimee({ date_fait: "hier" }, AUJ), ""));

// ---- finition orale (constat de la War Room du 12/12/2026)
t("étiquettes « Contexte. / Mécanisme. / Projection. » jamais lues", () => {
  const r = finitionOrale("Deux agents sont suspendus. Contexte. Selon la Ville, 184 écoles sont concernées. Mécanisme. Le système repose sur la sous-traitance. Projection. L'enquête va remonter.");
  assert.ok(!/Contexte|Mécanisme|Projection/.test(r), r); assert.ok(r.includes("184 écoles"), r); assert.ok(r.startsWith("Deux agents"), r);
});
t("« À mon sens / Je pense » : une seule fois par dossier", () => {
  const r = finitionOrale("À mon sens, la mairie a failli. Je pense que l'enquête ira loin. Je pense également que d'autres écoles sont touchées.");
  assert.equal((r.match(/à mon sens|je pense/gi) || []).length, 1, r); assert.ok(r.includes("L'enquête ira loin"), r); assert.ok(r.includes("D'autres écoles"), r);
});
t("attribution orpheline (« Selon Democracy Now! ») retirée, le fait reste", () => {
  const r = finitionOrale("Selon Democracy Now! Des tempêtes ont inondé 120 000 tentes à Gaza.");
  assert.equal(r, "Des tempêtes ont inondé 120 000 tentes à Gaza.");
});
t("une vraie phrase « Selon X, … » est gardée", () => assert.equal(finitionOrale("Selon l'AFP, deux suspects ont été mis en examen."), "Selon l'AFP, deux suspects ont été mis en examen."));
t("minutage : jamais 08:60", () => { assert.equal(mmss(539.6), "09:00"); assert.equal(mmss(659.7), "11:00"); assert.equal(mmss(61.2), "01:01"); });

// ---- affaires chaudes de la semaine (audit 12/12/2026)
t("affaire suivie par 5 médias dans la semaine avec un fait nouveau < 36 h → gardée ; vieille affaire sans fait nouveau → non", () => {
  const h = (n) => new Date(Date.now() - n * 3600e3).toISOString();
  const A = ["Le Figaro", "Mediapart", "BFMTV", "Le Monde", "CNews"].map((src, i) => ({ titre: `Mort de Quentin Deranque : le député Raphaël Arnault sous pression ${i}`, source: src, date: h(i ? 70 + i : 10) }));
  const B = ["Libération", "TF1", "France 2", "RTL", "Europe 1", "LCI"].map((src, i) => ({ titre: `Billets des JO : la Région Île-de-France épinglée par la chambre régionale ${i}`, source: src, date: h(80 + i) }));
  const r = regrouperSemaine([...A, ...B]);
  assert.equal(r.length, 1); assert.match(r[0].items[0].titre, /Quentin/);
});

console.log(process.exitCode ? "ÉCHECS ci-dessus" : `✓ ${n} tests réussis`);
