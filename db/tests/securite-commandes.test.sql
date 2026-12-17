-- Tests du Lot 0 sur le Postgres jetable (lancés par db/tests/run.sh).
-- Chaque test lève une exception en cas d'échec ; psql s'arrête à la première erreur.
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

-- Aide : exécute sql sous le rôle donné et vérifie qu'une erreur dont le message contient attendu survient.
create or replace function pg_temp.doit_echouer(role_ text, sql text, attendu text, titre text)
returns void language plpgsql as $$
declare msg text;
begin
  begin
    execute format('set local role %I', role_);
    execute sql;
    reset role;
  exception when others then
    reset role;
    msg := sqlerrm;
    if position(attendu in msg) = 0 then
      raise exception 'ÉCHEC % : erreur « % » au lieu de « % »', titre, msg, attendu;
    end if;
    raise notice 'ok  %', titre;
    return;
  end;
  raise exception 'ÉCHEC % : aucune erreur', titre;
end $$;

create or replace function pg_temp.egal(obtenu anyelement, attendu anyelement, titre text)
returns void language plpgsql as $$
begin
  if obtenu is distinct from attendu then
    raise exception 'ÉCHEC % : obtenu %, attendu %', titre, obtenu, attendu;
  end if;
  raise notice 'ok  %', titre;
end $$;

\echo '── Phase :' :phase
select (:'phase' = 'creation') as phase_creation \gset

\if :phase_creation
-- ═══ Étape 1 : create_order ═══
begin;

select pg_temp.doit_echouer('anon',
  $q$select public.create_order('{"items":[{"product_id":"11111111-1111-1111-1111-111111111111","quantity":1}],"shipping_address":{"name":"A","phone":"770000000","address":"Dakar"}}')$q$,
  'permission denied', 'anon ne peut pas appeler create_order');
select pg_temp.doit_echouer('authenticated',
  $q$select public.create_order('{"items":[{"product_id":"11111111-1111-1111-1111-111111111111","quantity":1}],"shipping_address":{"name":"A","phone":"770000000","address":"Dakar"}}')$q$,
  'permission denied', 'authenticated ne peut pas appeler create_order');

set local role service_role;
create temp table r on commit drop as
select public.create_order($j${
  "items": [
    {"product_id": "11111111-1111-1111-1111-111111111111", "quantity": 1, "price": 1},
    {"product_id": "22222222-2222-2222-2222-222222222222", "quantity": 1, "price": 1},
    {"product_id": "11111111-1111-1111-1111-111111111111", "quantity": 1, "price": 1}
  ],
  "total": 3,
  "shipping_address": {"name": "  Test Khalidou ", "phone": "77 000 00 00", "address": "Dakar", "email": ""},
  "geo": {"latitude": 14.7, "longitude": -17.4}
}$j$) as res;
reset role;

select pg_temp.egal((select (res->>'total')::numeric from r), 55000::numeric,
  'faux prix ignoré : total = 2 × 15 000 + 25 000');
select pg_temp.egal((select total from public.orders where id = (select (res->>'id')::uuid from r)), 55000::numeric,
  'total enregistré au prix réel');
select pg_temp.egal((select count(*) from public.order_items where order_id = (select (res->>'id')::uuid from r)), 2::bigint,
  'lignes en double regroupées');
select pg_temp.egal((select quantity from public.order_items
  where order_id = (select (res->>'id')::uuid from r) and product_id = '11111111-1111-1111-1111-111111111111'), 2,
  'quantité regroupée = 2');
select pg_temp.egal((select sum(price * quantity) from public.order_items where order_id = (select (res->>'id')::uuid from r)), 55000::numeric,
  'prix des lignes = prix réels');
select pg_temp.egal((select shipping_address from public.orders where id = (select (res->>'id')::uuid from r)),
  '{"name":"Test Khalidou","phone":"77 000 00 00","address":"Dakar"}'::jsonb,
  'coordonnées nettoyées, e-mail vide retiré');
select pg_temp.egal((select status from public.orders where id = (select (res->>'id')::uuid from r)), 'pending',
  'statut pending');
select pg_temp.egal((select "userGeolocation"::jsonb from public.orders where id = (select (res->>'id')::uuid from r)),
  '{"latitude": 14.7, "longitude": -17.4}'::jsonb, 'position rangée en texte JSON');

create temp table avant on commit drop as select count(*) as n from public.orders;

select pg_temp.doit_echouer('service_role',
  $q$select public.create_order('{"items":[{"product_id":"33333333-3333-3333-3333-333333333333","quantity":1}],"shipping_address":{"name":"A","phone":"770000000","address":"Dakar"}}')$q$,
  'PRODUCT_UNAVAILABLE', 'produit désactivé refusé');
select pg_temp.doit_echouer('service_role',
  $q$select public.create_order('{"items":[{"product_id":"44444444-4444-4444-4444-444444444444","quantity":1}],"shipping_address":{"name":"A","phone":"770000000","address":"Dakar"}}')$q$,
  'PRODUCT_UNAVAILABLE', 'produit sans statut (isActive null) refusé');
select pg_temp.doit_echouer('service_role',
  $q$select public.create_order('{"items":[{"product_id":"55555555-5555-5555-5555-555555555555","quantity":1}],"shipping_address":{"name":"A","phone":"770000000","address":"Dakar"}}')$q$,
  'PRODUCT_UNAVAILABLE', 'produit inconnu refusé');
select pg_temp.doit_echouer('service_role',
  $q$select public.create_order('{"items":[{"product_id":"11111111-1111-1111-1111-111111111111","quantity":1},{"product_id":"33333333-3333-3333-3333-333333333333","quantity":1}],"shipping_address":{"name":"A","phone":"770000000","address":"Dakar"}}')$q$,
  'PRODUCT_UNAVAILABLE', 'panier avec un seul produit désactivé refusé en entier');
select pg_temp.doit_echouer('service_role',
  $q$select public.create_order('{"items":[{"product_id":"11111111-1111-1111-1111-111111111111","quantity":0}],"shipping_address":{"name":"A","phone":"770000000","address":"Dakar"}}')$q$,
  'INVALID_QUANTITY', 'quantité 0 refusée');
select pg_temp.doit_echouer('service_role',
  $q$select public.create_order('{"items":[{"product_id":"11111111-1111-1111-1111-111111111111","quantity":51}],"shipping_address":{"name":"A","phone":"770000000","address":"Dakar"}}')$q$,
  'INVALID_QUANTITY', 'quantité 51 refusée');
select pg_temp.doit_echouer('service_role',
  $q$select public.create_order('{"items":[{"product_id":"11111111-1111-1111-1111-111111111111","quantity":1.5}],"shipping_address":{"name":"A","phone":"770000000","address":"Dakar"}}')$q$,
  'INVALID_QUANTITY', 'quantité 1,5 refusée');
select pg_temp.doit_echouer('service_role',
  $q$select public.create_order('{"items":[{"product_id":"11111111-1111-1111-1111-111111111111","quantity":"2"}],"shipping_address":{"name":"A","phone":"770000000","address":"Dakar"}}')$q$,
  'INVALID_QUANTITY', 'quantité en texte refusée');
select pg_temp.doit_echouer('service_role',
  $q$select public.create_order('{"items":[{"product_id":"11111111-1111-1111-1111-111111111111","quantity":-3},{"product_id":"11111111-1111-1111-1111-111111111111","quantity":4}],"shipping_address":{"name":"A","phone":"770000000","address":"Dakar"}}')$q$,
  'INVALID_QUANTITY', 'quantité négative refusée même si la somme est positive');
select pg_temp.doit_echouer('service_role',
  $q$select public.create_order('{"items":[],"shipping_address":{"name":"A","phone":"770000000","address":"Dakar"}}')$q$,
  'INVALID_ITEMS', 'panier vide refusé');
select pg_temp.doit_echouer('service_role',
  format($q$select public.create_order('{"items":%s,"shipping_address":{"name":"A","phone":"770000000","address":"Dakar"}}')$q$,
    (select jsonb_agg(jsonb_build_object('product_id', '11111111-1111-1111-1111-111111111111', 'quantity', 1)) from generate_series(1, 31))),
  'INVALID_ITEMS', '31 lignes refusées');
select pg_temp.doit_echouer('service_role',
  $q$select public.create_order('{"items":[{"product_id":"11111111-1111-1111-1111-111111111111","quantity":1}],"shipping_address":{"name":"","phone":"770000000","address":"Dakar"}}')$q$,
  'INVALID_CUSTOMER', 'nom vide refusé');
select pg_temp.doit_echouer('service_role',
  $q$select public.create_order('{"items":[{"product_id":"11111111-1111-1111-1111-111111111111","quantity":1}],"shipping_address":{"name":"A","address":"Dakar"}}')$q$,
  'INVALID_CUSTOMER', 'téléphone manquant refusé');

select pg_temp.egal((select count(*) from public.orders), (select n from avant),
  'aucune commande orpheline après les refus');

-- find_orders
select pg_temp.doit_echouer('anon', $q$select * from public.find_orders('aaaaaaaa', '770000000')$q$,
  'permission denied', 'anon ne peut pas appeler find_orders');
set local role service_role;
select pg_temp.egal((select count(*) from public.find_orders('#AAAAAAAA', '+221 77 000 00 00')), 1::bigint,
  'suivi : numéro court + téléphone dans un autre format');
select pg_temp.egal((select count(*) from public.find_orders('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '00221770000000')), 1::bigint,
  'suivi : uuid complet + téléphone');
select pg_temp.egal((select count(*) from public.find_orders('aaaaaaaa', '770000001')), 0::bigint,
  'suivi : mauvais téléphone → rien');
select pg_temp.egal((select count(*) from public.find_orders('', '770000000')), 0::bigint,
  'suivi : téléphone seul → rien');
select pg_temp.egal((select count(*) from public.find_orders('aaaa', '770000000')), 0::bigint,
  'suivi : numéro trop court → rien');
select pg_temp.egal((select count(*) from public.find_orders('%', '770000000')), 0::bigint,
  'suivi : joker % refusé');
select pg_temp.egal((select count(*) from public.find_orders('aaaaaaaa', '')), 0::bigint,
  'suivi : numéro seul → rien');
select pg_temp.egal((select count(*) from public.find_orders('aaaaaaaa', 'Client@Example.com')), 1::bigint,
  'suivi : numéro + e-mail (casse ignorée)');
reset role;

commit;
\endif

\if :phase_creation
\else
-- ═══ Étape 2 : fermeture ═══
begin;

select pg_temp.doit_echouer('anon', 'select count(*) from public.orders', 'permission denied',
  'anon ne lit pas orders');
select pg_temp.doit_echouer('anon', $q$update public.orders set total = 1$q$, 'permission denied',
  'anon ne modifie pas orders');
select pg_temp.doit_echouer('anon', $q$insert into public.orders (total) values (1)$q$, 'permission denied',
  'anon ne crée pas de commande directement');
select pg_temp.doit_echouer('anon', 'select count(*) from public.order_items', 'permission denied',
  'anon ne lit pas order_items');
select pg_temp.doit_echouer('anon', 'delete from public.order_items', 'permission denied',
  'anon ne supprime pas order_items');
select pg_temp.doit_echouer('anon', 'select count(*) from public.newsletter_subscribers', 'permission denied',
  'anon ne lit pas la newsletter');
select pg_temp.doit_echouer('anon', 'delete from public.newsletter_subscribers', 'permission denied',
  'anon ne vide pas la newsletter');
select pg_temp.doit_echouer('anon', 'select count(*) from public.supplier_orders', 'permission denied',
  'anon ne lit pas supplier_orders');
select pg_temp.doit_echouer('anon', $q$update public.supplier_product set name = 'x'$q$, 'permission denied',
  'anon ne modifie pas supplier_product');
select pg_temp.doit_echouer('authenticated', 'select count(*) from public.orders', 'permission denied',
  'authenticated ne lit pas orders');
select pg_temp.doit_echouer('authenticated', $q$update public.orders set status = 'delivered'$q$, 'permission denied',
  'authenticated ne modifie pas orders');
select pg_temp.doit_echouer('anon', 'select count(*) from private.politiques_avant_lot0', 'permission denied',
  'anon ne lit pas la copie des politiques');
select pg_temp.doit_echouer('anon', $q$update public.profiles set is_admin = true$q$, 'permission denied',
  'anon ne peut plus se donner is_admin');
select pg_temp.doit_echouer('authenticated', $q$update public.profiles set is_admin = true$q$, 'permission denied',
  'authenticated ne peut plus se donner is_admin');
select pg_temp.doit_echouer('anon', 'select count(*) from public.profiles', 'permission denied',
  'anon ne lit plus les profils (e-mails)');
select pg_temp.doit_echouer('anon', 'delete from public.deliveries', 'permission denied',
  'anon ne vide plus les livraisons');
select pg_temp.doit_echouer('anon', 'select count(*) from public.shipping_agencies', 'permission denied',
  'anon ne lit plus les transitaires');
select pg_temp.doit_echouer('anon', $q$update public.payments set amount = 0$q$, 'permission denied',
  'anon ne modifie plus les paiements');
select pg_temp.doit_echouer('anon', 'select public.create_guest_order(1)', 'permission denied',
  'anon ne peut plus appeler create_guest_order');
select pg_temp.doit_echouer('authenticated', $q$select public.toggle_admin('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', true)$q$,
  'permission denied', 'authenticated ne peut plus appeler toggle_admin');

set local role service_role;
select pg_temp.egal((select count(*) from public.orders where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 1::bigint,
  'la commande existante est intacte');
select pg_temp.egal((select count(*) from public.order_items where order_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 1::bigint,
  'ses lignes sont intactes');
select pg_temp.egal((select count(*) from public.newsletter_subscribers), 1::bigint,
  'les abonnés sont intacts');
select pg_temp.egal((select count(*) from public.supplier_orders), 1::bigint,
  'les commandes fournisseur sont intactes');
select pg_temp.egal((select count(*) from public.profiles where is_admin is false), 1::bigint,
  'les profils sont intacts');
select pg_temp.egal((select count(*) from public.deliveries), 1::bigint,
  'les livraisons sont intactes');
select pg_temp.egal((select (public.create_order('{"items":[{"product_id":"22222222-2222-2222-2222-222222222222","quantity":1}],"shipping_address":{"name":"A","phone":"770000000","address":"Dakar"}}')->>'total')::numeric),
  25000::numeric, 'create_order marche toujours pour le serveur');
reset role;

select pg_temp.egal((select count(*) from private.politiques_avant_lot0 where tablename not in ('page_visits', 'product_views')), 18::bigint,
  'les 18 politiques retirées sont copiées (une seule fois)');
select pg_temp.egal((select count(*) from pg_policies where schemaname = 'public'
  and tablename in ('orders','order_items','newsletter_subscribers','profiles','deliveries','shipping_agencies','payments')), 0::bigint,
  'plus aucune politique ouverte');
select pg_temp.egal((select bool_and(relrowsecurity) from pg_class
  where relnamespace = 'public'::regnamespace and relkind = 'r' and relname like 'supplier%'), true,
  'RLS activé sur supplier_*');

commit;
\endif
