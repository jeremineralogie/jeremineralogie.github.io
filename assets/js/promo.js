// Promotions de la boutique : un pourcentage de réduction (1 à 90 %) enregistré sur la pièce (colonne discount_percent).
// Le prix affiché est calculé partout de la même façon : prix de base × (100 − réduction) %, arrondi au centime.
// Une pièce vendue n'affiche jamais de promotion.
export const MIN_DISCOUNT = 1;
export const MAX_DISCOUNT = 90;

// Réduction applicable à la pièce, en pourcentage entier ; 0 quand il n'y en a pas.
export function discountOf(item) {
  if (!item || item.sale_status === "sold") return 0;
  const value = Number(item.discount_percent);
  return Number.isInteger(value) && value >= MIN_DISCOUNT && value <= MAX_DISCOUNT ? value : 0;
}

// Prix de base, en centimes.
export const basePriceCents = item => Number(item?.price_cents) || 0;

// Prix à payer, en centimes, promotion comprise.
export function salePriceCents(item) {
  const base = basePriceCents(item), discount = discountOf(item);
  return discount ? Math.round(base * (100 - discount) / 100) : base;
}

export const formatMoney = (cents, currency = "EUR") => new Intl.NumberFormat("fr-FR", { style: "currency", currency: currency || "EUR" }).format((Number(cents) || 0) / 100);

// Texte du bandeau : « Promotion −12 % » (vrai signe moins, espace insécable avant le %).
export const promoLabel = item => discountOf(item) ? `Promotion −${discountOf(item)}\u00a0%` : "";

// Texte du prix en une seule ligne (listes, descriptions) : « 39,60 € (−12 %) » ou le prix de base.
export function priceText(item) {
  const discount = discountOf(item), currency = item?.currency;
  return discount ? `${formatMoney(salePriceCents(item), currency)} (−${discount}\u00a0%)` : formatMoney(basePriceCents(item), currency);
}

// Contenu du bloc prix : « 45,00 € » barré puis « 39,60 € » quand il y a une promotion, sinon le prix seul.
export function fillPrice(node, item) {
  const currency = item?.currency, discount = discountOf(item);
  node.replaceChildren();
  node.classList.toggle("has-promo", Boolean(discount));
  if (!discount) { node.textContent = formatMoney(basePriceCents(item), currency); return node; }
  const hidden = (text) => { const span = document.createElement("span"); span.className = "visually-hidden"; span.textContent = text; return span; };
  const old = document.createElement("s"); old.className = "price-old"; old.textContent = formatMoney(basePriceCents(item), currency);
  const now = document.createElement("span"); now.className = "price-now"; now.textContent = formatMoney(salePriceCents(item), currency);
  // Une seule ligne dans un conteneur : si elle est trop large, elle déborde à droite (et non des deux côtés) pour que l'ajustement du texte de la carte la réduise.
  const line = document.createElement("span"); line.className = "price-line";
  line.append(hidden("Ancien prix : "), old, hidden(" Prix en promotion : "), now);
  node.append(line);
  return node;
}

// Bandeau « Promotion −12 % » (null quand il n'y a pas de promotion).
export function promoBand(item, className = "promo-band") {
  const label = promoLabel(item);
  if (!label) return null;
  // « Promotion » est un mot à part : masqué par la feuille de style sur les cartes étroites, il ne reste alors que « −12 % ».
  const band = document.createElement("div"); band.className = className;
  const word = document.createElement("span"); word.className = "promo-word"; word.textContent = "Promotion ";
  band.append(word, label.replace(/^Promotion\s+/, ""));
  return band;
}
