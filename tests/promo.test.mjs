// Promotions de la boutique : calcul du prix, bornes de la réduction, pièces vendues, textes affichés.
import test from "node:test";
import assert from "node:assert/strict";
import { discountOf, salePriceCents, basePriceCents, promoLabel, priceText, formatMoney, MAX_DISCOUNT } from "../assets/js/promo.js";

const piece = extra => ({ price_cents: 4500, currency: "EUR", sale_status: "available", ...extra });
const norm = text => text.replace(/[\u00a0\u202f]/g, " ");

test("réduction : seulement un entier de 1 à 90 %, sinon aucune", () => {
  assert.equal(discountOf(piece({ discount_percent: 12 })), 12);
  assert.equal(discountOf(piece({ discount_percent: 1 })), 1);
  assert.equal(discountOf(piece({ discount_percent: MAX_DISCOUNT })), 90);
  for (const bad of [null, undefined, 0, -5, 91, 100, 12.5, "abc", NaN]) assert.equal(discountOf(piece({ discount_percent: bad })), 0, String(bad));
  assert.equal(discountOf(piece({ discount_percent: "12" })), 12, "valeur reçue en texte");
  assert.equal(discountOf(null), 0);
});

test("une pièce vendue n'a jamais de promotion", () => {
  const sold = piece({ discount_percent: 20, sale_status: "sold" });
  assert.equal(discountOf(sold), 0); assert.equal(salePriceCents(sold), 4500); assert.equal(promoLabel(sold), "");
});

test("prix : 12 % de réduction sur 45 € font 39,60 €", () => {
  const item = piece({ discount_percent: 12 });
  assert.equal(salePriceCents(item), 3960);
  assert.equal(norm(formatMoney(salePriceCents(item))), "39,60 €");
  assert.equal(norm(priceText(item)), "39,60 € (−12 %)");
  assert.equal(norm(promoLabel(item)), "Promotion −12 %");
});

test("arrondi au centime et sans promotion le prix ne change pas", () => {
  assert.equal(salePriceCents({ price_cents: 999, discount_percent: 33 }), 669);   // 669,33 → 669
  assert.equal(salePriceCents({ price_cents: 1050, discount_percent: 15 }), 893);  // 892,5 → 893
  assert.equal(salePriceCents({ price_cents: 1000 }), 1000);
  assert.equal(basePriceCents({}), 0); assert.equal(salePriceCents({}), 0);
  assert.equal(norm(priceText(piece({}))), "45,00 €");
});

test("la réduction ne peut jamais rendre le prix négatif ni nul à 90 %", () => {
  for (let discount = 1; discount <= 90; discount += 1) {
    const price = salePriceCents({ price_cents: 5000, discount_percent: discount });
    assert.ok(price > 0 && price < 5000, `${discount} %`);
  }
});

test("le site et la page admin utilisent le même module", async () => {
  const { readFileSync } = await import("node:fs");
  for (const file of ["assets/js/boutique-page.js", "assets/js/home-page.js", "assets/js/piece-page.js", "assets/js/entity-page.js", "assets/js/admin-content.js", "tools/seo/build.mjs"]) {
    assert.match(readFileSync(new URL(`../${file}`, import.meta.url), "utf8"), /promo\.js/, file);
  }
});

test("la colonne de la base, le formulaire de l'admin et la sécurité de la table vont ensemble", async () => {
  const { readFileSync, readdirSync } = await import("node:fs");
  const migration = readdirSync(new URL("../supabase/migrations/", import.meta.url)).filter(name => name.includes("shop_promotions"));
  assert.equal(migration.length, 1, "une migration pour les promotions");
  const sql = readFileSync(new URL(`../supabase/migrations/${migration[0]}`, import.meta.url), "utf8");
  assert.match(sql, /add column if not exists discount_percent smallint/);
  assert.match(sql, /between 1 and 90/, "mêmes bornes que MIN_DISCOUNT / MAX_DISCOUNT");
  assert.ok(!/create policy|drop policy|grant |revoke /i.test(sql), "la migration ne change ni les droits ni les politiques");
  const admin = readFileSync(new URL("../assets/js/admin-content.js", import.meta.url), "utf8");
  assert.match(admin, /key: "discount_percent"[^}]*min: MIN_DISCOUNT, max: MAX_DISCOUNT/);
  for (const file of ["assets/js/home-page.js", "assets/js/entity-page.js", "tools/seo/build.mjs"]) assert.match(readFileSync(new URL(`../${file}`, import.meta.url), "utf8"), /discount_percent/, `${file} lit la colonne`);
});
