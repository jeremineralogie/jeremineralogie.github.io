-- Promotions de la boutique : un pourcentage de réduction (1 à 90 %) enregistré sur la pièce.
-- Le site calcule lui-même le prix réduit (prix × (100 − réduction) %, arrondi au centime) et affiche le bandeau « Promotion » ;
-- une pièce vendue n'affiche jamais de promotion. NULL = aucune promotion.
-- La colonne est lisible par les visiteurs comme le reste de la table (droit de lecture sur toute la table) ; l'écriture reste réservée à l'administrateur.
alter table public.shop_items add column if not exists discount_percent smallint;
alter table public.shop_items drop constraint if exists shop_items_discount_percent_check;
alter table public.shop_items add constraint shop_items_discount_percent_check
  check (discount_percent is null or (discount_percent between 1 and 90));
