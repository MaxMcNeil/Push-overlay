// node --test scripts/communaute/post.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { postAvant, postApres, carteHtml, carteApresHtml } from "./post.mjs";

const D = ["Dossier A", "Dossier B", "Dossier C", "Dossier surprise"];
test("avant FR : question choc en tête, dernier dossier caché, fait marquant", () => {
  const t = postAvant({ lang: "fr", question: "Pourquoi personne ne dit rien ?", teaser: "Fait 2025.", dossiers: D });
  assert.match(t, /^🔴 EN DIRECT DANS 1 HEURE[^\n]*\n\nPourquoi personne ne dit rien \?/);
  assert.match(t, /Ce que personne ne vous dit : Fait 2025\./);
  assert.ok(!t.includes("Dossier surprise") && t.includes("gardé pour la fin"));
});
test("avant FR sans IA : titre et chiffre de secours, jamais de ligne vide en double", () => {
  const t = postAvant({ lang: "fr", titre: "Titre", chiffre: { valeur: "5 ans", libelle: "de prison" }, dossiers: ["X", "Y"] });
  assert.match(t, /\n\nTitre\n/); assert.match(t, /5 ans de prison/); assert.ok(!/\n\n\n/.test(t));
  assert.ok(!t.includes("gardé pour la fin"));
});
test("avant AR : tout en arabe, aucun texte français", () => {
  const t = postAvant({ lang: "ar", question: "لماذا؟", dossiers: ["أ", "ب", "ج"] });
  assert.ok(!/[A-Za-z]{3,}/.test(t)); assert.match(t, /بث مباشر بعد ساعة/);
});
test("après : moments forts dédoublonnés, question par défaut", () => {
  const t = postApres({ lang: "fr", moments: ["S1", "S1", "S2"] });
  assert.equal((t.match(/▶ S1/g) || []).length, 1); assert.match(t, /\?$/);
  const a = postApres({ lang: "ar", dossiers: ["ملف"] }); assert.ok(!/[A-Za-z]{3,}/.test(a));
});
test("carte : échappe le HTML, RTL en arabe", () => {
  assert.ok(carteHtml({ ligne: "<b>x</b>" }).includes("&lt;b&gt;x&lt;/b&gt;"));
  assert.ok(carteHtml({ lang: "ar", ligne: "س" }).includes('dir="rtl"'));
});
test("avant EN / IT : bonne langue", () => {
  assert.match(postAvant({ lang: "en", titre: "T", dossiers: ["a"] }), /^🔴 LIVE IN 1 HOUR/);
  assert.match(postApres({ lang: "it" }), /il replay è online/);
});
test("après : lien du replay toujours présent, accroche humour", () => {
  const t = postApres({ lang: "fr", humour: "La loi est solide… pour les autres.", lien: "https://youtu.be/abcdefghijk" });
  assert.match(t, /^📺 La loi est solide/); assert.match(t, /▶ Le replay complet : https:\/\/youtu\.be\/abcdefghijk/);
});
test("carte : carrée 1080×1080 par défaut, 9:16 conservé pour le Short moutons", () => {
  const c = carteHtml({ ligne: "x" });
  assert.match(c, /height:1080px/); assert.ok(c.includes("<script>"));          // carré + ajustement du texte
  const v = carteHtml({ ligne: "x", h: 1920 });
  assert.match(v, /height:1920px/); assert.ok(!v.includes("<script>"));         // 9:16 : pas d'ajustement
  assert.match(carteApresHtml({ moments: ["a"] }), /height:1080px/);
  assert.match(carteHtml({ lang: "ar", ligne: "س", chiffre: { valeur: "5", libelle: "س" } }), /text-align:right/);
});
