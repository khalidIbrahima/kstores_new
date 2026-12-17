-- Tests de db/promotions.sql sur le Postgres jetable (lancés par db/tests/run.sh). Tout se passe dans une transaction annulée.
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null
\ir aides.sql

begin;
insert into public.products (id, name, price, "isActive", slug) values
  ('a0000000-0000-0000-0000-000000000001', 'Chaise', 115000, true, 'chaise'),
  ('a0000000-0000-0000-0000-000000000002', 'Clavier', 7999, true, 'clavier'),
  ('a0000000-0000-0000-0000-000000000003', 'Lampe', 20000, true, 'lampe');

-- Déclencheur : activation, arrondi, prix normal modifiable pendant la promo, désactivation
update public.products set promotion_active = true, promotion_percentage = 20 where id = 'a0000000-0000-0000-0000-000000000001';
select pg_temp.egal((select price from public.products where id = 'a0000000-0000-0000-0000-000000000001'), 92000::numeric, 'activation : prix remisé');
select pg_temp.egal((select old_price from public.products where id = 'a0000000-0000-0000-0000-000000000001'), 115000::numeric, 'activation : prix normal gardé');
update public.products set promotion_active = true, promotion_percentage = 15 where id = 'a0000000-0000-0000-0000-000000000002';
select pg_temp.egal((select price from public.products where id = 'a0000000-0000-0000-0000-000000000002'), 6799::numeric, 'arrondi au franc (7 999 − 15 %)');
-- l'admin envoie le prix normal saisi dans price et old_price
update public.products set price = 120000, old_price = 120000 where id = 'a0000000-0000-0000-0000-000000000001';
select pg_temp.egal((select price from public.products where id = 'a0000000-0000-0000-0000-000000000001'), 96000::numeric, 'prix normal changé pendant la promo');
update public.products set promotion_active = false, price = 120000, old_price = 120000 where id = 'a0000000-0000-0000-0000-000000000001';
select pg_temp.egal((select row(price, old_price, promotion_percentage)::text from public.products where id = 'a0000000-0000-0000-0000-000000000001'),
  '(120000,,)', 'désactivation : prix normal, champs vidés');
select pg_temp.doit_echouer('postgres', $q$update public.products set promotion_active = true, promotion_percentage = 100 where id = 'a0000000-0000-0000-0000-000000000003'$q$,
  'check_promotion_percentage_active', 'promo à 100 % refusée');
select pg_temp.doit_echouer('postgres', $q$update public.products set promotion_active = true where id = 'a0000000-0000-0000-0000-000000000003'$q$,
  'check_promotion', 'promo sans pourcentage refusée');

-- effective_price selon les dates
update public.products set promotion_active = true, promotion_percentage = 10 where id = 'a0000000-0000-0000-0000-000000000003';
select pg_temp.egal((select public.effective_price(p) from public.products p where id = 'a0000000-0000-0000-0000-000000000003'), 18000::numeric, 'en cours sans dates');
update public.products set promotion_start_date = now() + interval '2 days', promotion_end_date = now() + interval '9 days' where id = 'a0000000-0000-0000-0000-000000000003';
select pg_temp.egal((select public.effective_price(p) from public.products p where id = 'a0000000-0000-0000-0000-000000000003'), 20000::numeric, 'programmée : prix normal');
update public.products set promotion_start_date = now() - interval '2 days', promotion_end_date = now() + interval '9 days' where id = 'a0000000-0000-0000-0000-000000000003';
select pg_temp.egal((select public.effective_price(p) from public.products p where id = 'a0000000-0000-0000-0000-000000000003'), 18000::numeric, 'dans ses dates : remisé');
update public.products set promotion_start_date = now() - interval '9 days', promotion_end_date = now() - interval '1 minute' where id = 'a0000000-0000-0000-0000-000000000003';
select pg_temp.egal((select public.effective_price(p) from public.products p where id = 'a0000000-0000-0000-0000-000000000003'), 20000::numeric, 'terminée : prix normal');
select pg_temp.egal((select public.effective_price(p) from public.products p where id = '22222222-2222-2222-2222-222222222222'), 25000::numeric, 'promo coupée avec old_price : price');

-- create_order et paniers facturent le prix payé maintenant (Lampe terminée → 20 000 ; Clavier en cours → 6 799)
set local role service_role;
select pg_temp.egal((public.create_order($j${"items":[{"product_id":"a0000000-0000-0000-0000-000000000003","quantity":2},
  {"product_id":"a0000000-0000-0000-0000-000000000002","quantity":1}],
  "shipping_address":{"name":"Test","phone":"770000000","address":"Dakar"}}$j$::jsonb)->>'total')::numeric, 46799::numeric,
  'create_order : promo terminée au prix normal, promo en cours remisée');
select public.track($j${"kind":"panier","cart":"c0000000-0000-0000-0000-00000000f001","items":[{"product_id":"a0000000-0000-0000-0000-000000000003","qty":1}],
  "ua":"Mozilla/5.0 (iPhone)","ip":"1.2.3.4","path":"/"}$j$::jsonb);
reset role;
select pg_temp.egal((select value from private.carts where id = 'c0000000-0000-0000-0000-00000000f001'), 20000::numeric, 'panier : valeur au prix normal');
rollback;
