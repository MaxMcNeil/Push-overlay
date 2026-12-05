// DIAG TEMPORAIRE (branche de test) : les flux des vérificateurs répondent-ils depuis un runner GitHub ? les articles sont-ils lisibles ?
import { collecterRumeurs, FLUX_VERIF, sujetInterdit } from "../complot.mjs";
const items = await collecterRumeurs({ jours: 10 });
console.log(`TOTAL ${items.length} articles récents`);
for (const [, nom] of FLUX_VERIF) {
  const x = items.find((i) => i.source === nom);
  if (!x) { console.log(`- ${nom} : aucun article`); continue; }
  const r = await fetch(x.url, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36" }, signal: AbortSignal.timeout(20000) }).catch(() => null);
  const html = r?.ok ? await r.text() : "";
  const p = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => m[1].replace(/<[^>]+>/g, " ")).filter((t) => t.length > 60).join(" ");
  console.log(`- ${nom} : ${items.filter((i) => i.source === nom).length} récents ; « ${x.titre.slice(0, 70)} » → HTTP ${r?.status ?? "✗"}, ${p.length} car. lisibles`);
}
console.log("Exemples (interdits marqués ⛔) :");
for (const x of items.slice(0, 25)) console.log(`  ${sujetInterdit(x.titre + " " + x.resume) ? "⛔" : "  "} [${x.source}] ${x.titre.slice(0, 100)}`);
