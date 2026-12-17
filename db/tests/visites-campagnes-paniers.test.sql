-- Tests des Lots 1 et 2 sur le Postgres jetable (lancés par db/tests/run.sh).
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null
\ir aides.sql
\echo '── Lots 1-2, phase :' :phase
select (:'phase' = 'creation') as phase_creation \gset

\if :phase_creation
begin;
-- ═══ Droits ═══
select pg_temp.doit_echouer('anon', $q$select public.track('{"kind":"view","path":"/","ua":"Mozilla/5.0","ip":"1.1.1.1"}')$q$,
  'permission denied', 'anon ne peut pas appeler track');
select pg_temp.doit_echouer('authenticated', $q$select public.admin_stats(current_date - 6, current_date)$q$,
  'permission denied', 'authenticated ne peut pas lire les statistiques');
select pg_temp.doit_echouer('anon', $q$select public.admin_carts(current_date - 6, current_date)$q$,
  'permission denied', 'anon ne peut pas lire les paniers');
select pg_temp.doit_echouer('anon', 'select count(*) from private.events', 'permission denied',
  'anon ne lit pas private.events');
select pg_temp.doit_echouer('authenticated', 'select count(*) from private.carts', 'permission denied',
  'authenticated ne lit pas private.carts');

-- ═══ Historique copié ═══
select pg_temp.egal((select count(*) from private.events where legacy_id is not null), 5::bigint,
  'historique : 5 visites copiées (robot, localhost et doublon product_views écartés)');
select pg_temp.egal((select count(*) from public.page_visits), 6::bigint, 'page_visits intacte');
select pg_temp.egal((select count(*) from public.product_views), 2::bigint, 'product_views intacte');
select pg_temp.egal((select source from private.events where legacy_id = 'a0000000-0000-0000-0000-000000000001'), 'instagram',
  'historique : référent l.instagram.com → instagram');
select pg_temp.egal((select source from private.events where legacy_id = 'a0000000-0000-0000-0000-000000000002'), 'direct',
  'historique : référent du site → direct');
select pg_temp.egal((select source from private.events where legacy_id = 'a0000000-0000-0000-0000-000000000006'), 'whatsapp',
  'historique : l.wl.co → whatsapp');
select pg_temp.egal((select source from private.events where legacy_id = 'b0000000-0000-0000-0000-000000000002'), 'whatsapp',
  'historique : vue produit → provenance de sa session');
select pg_temp.egal((select product_id::text from private.events where legacy_id = 'a0000000-0000-0000-0000-000000000002'),
  '22222222-2222-2222-2222-222222222222', 'historique : fiche /products/montre → id du produit');
select pg_temp.egal((select country || '|' || city from private.events where legacy_id = 'a0000000-0000-0000-0000-000000000001'), 'SN|Dakar',
  'historique : Dakar → Sénégal');
select pg_temp.egal((select country from private.events where legacy_id = 'a0000000-0000-0000-0000-000000000005'), 'US',
  'historique : The Dalles → centre de données');
select pg_temp.egal((select coalesce(country, '-') || coalesce(city, '-') from private.events where legacy_id = 'a0000000-0000-0000-0000-000000000006'), '--',
  'historique : ville sans pays sûr (Madrid) → pas de lieu');
select pg_temp.egal((select count(*) from private.events e where e.visitor in ('41.82.0.1', 's1') or e.visitor like '%41.82%'), 0::bigint,
  'historique : ni IP ni numéro de session en clair');

set local role service_role;
select pg_temp.egal((select (public.admin_stats('2025-08-01', '2025-08-03') -> 'totals' ->> 'visitors')::int), 2,
  'stats historiques : 2 visiteurs (centre de données exclu)');
select pg_temp.egal((select (public.admin_stats('2025-08-01', '2025-08-03') ->> 'datacenters')::int), 1,
  'stats historiques : 1 visiteur de centre de données compté à part');
select pg_temp.egal((select public.admin_stats('2025-08-01', '2025-08-03') -> 'regions' -> 0 ->> 'name'), 'Dakar',
  'stats historiques : région Dakar');
reset role;

-- ═══ track() ═══
set local role service_role;
select public.track('{"kind":"view","path":"/","ua":"Mozilla/5.0 (iPhone)","ip":"41.82.1.1","country":"SN","region":"DK","city":"Pikine","source":"instagram","campaign":"noel-2026","device":"mobile"}');
select public.track('{"kind":"view","path":"/products/montre","product_id":"22222222-2222-2222-2222-222222222222","ua":"Mozilla/5.0 (iPhone)","ip":"41.82.1.1","country":"SN","city":"Pikine","source":"instagram","campaign":"noel-2026"}');
select public.track('{"kind":"cart","path":"/products/montre","product_id":"22222222-2222-2222-2222-222222222222","ua":"Mozilla/5.0 (iPhone)","ip":"41.82.1.1","country":"SN","source":"instagram","campaign":"noel-2026"}');
select public.track('{"kind":"view","path":"/","ua":"Googlebot/2.1","ip":"66.249.1.1"}');
select public.track('{"kind":"view","path":"/","ua":"WhatsApp/2.23","ip":"1.1.1.1"}');
select public.track('{"kind":"hack","path":"/","ua":"Mozilla/5.0","ip":"1.1.1.1"}');
select public.track('{"kind":"view","path":"pas-un-chemin","ua":"Mozilla/5.0","ip":"1.1.1.1"}');
select public.track('{"kind":"view","path":"/","ua":"Mozilla/5.0","ip":"1.1.1.2","source":"Mon Site!!","campaign":"Noël 2026"}');
select public.track('null');
select public.track('{"kind":"view","path":"/","ua":"Mozilla/5.0","ip":"34.1.1.1","country":"US","city":"Council Bluffs"}');
reset role;
select pg_temp.egal((select count(*) from private.events where legacy_id is null), 5::bigint,
  'track : 5 événements gardés (robots, type inconnu et chemin invalide ignorés)');
select pg_temp.egal((select source || '|' || coalesce(campaign, 'null') from private.events where legacy_id is null and visitor =
  (select visitor from private.events where legacy_id is null and source not in ('instagram', 'direct') limit 1) limit 1), 'monsite|null',
  'track : provenance nettoyée, campagne invalide ignorée');
select pg_temp.egal((select region from private.events where legacy_id is null and city = 'Pikine' and kind = 'view' and path = '/'), 'DK',
  'track : région enregistrée');
select pg_temp.egal((select count(*) from private.events where legacy_id is null and (visitor like '%41.82%' or path like '%41.82%')), 0::bigint,
  'track : aucune IP stockée');
select pg_temp.egal((select count(distinct visitor) from private.events where legacy_id is null and city = 'Pikine'), 1::bigint,
  'track : même IP + navigateur = même visiteur du jour');

-- ═══ Paniers ═══
set local role service_role;
-- Faux prix et ligne invalide ignorés ; produit désactivé ignoré ; doublon ignoré.
select public.track('{"kind":"panier","path":"/panier","cart":"c0000000-0000-0000-0000-000000000001","ua":"Mozilla/5.0 (iPhone)","ip":"41.82.1.1","country":"SN","city":"Pikine","source":"instagram","campaign":"noel-2026",
  "items":[{"product_id":"22222222-2222-2222-2222-222222222222","qty":2,"price":1},
           {"product_id":"33333333-3333-3333-3333-333333333333","qty":1},
           {"product_id":"11111111-1111-1111-1111-111111111111","qty":51},
           {"product_id":"22222222-2222-2222-2222-222222222222","qty":5}]}');
reset role;
select pg_temp.egal((select value from private.carts where id = 'c0000000-0000-0000-0000-000000000001'), 50000::numeric,
  'panier : montant au prix réel (2 × 25 000), faux prix et lignes invalides ignorés');
select pg_temp.egal((select jsonb_array_length(items) from private.carts where id = 'c0000000-0000-0000-0000-000000000001'), 1,
  'panier : une seule ligne valide');
select pg_temp.egal((select count(*) from private.events where kind not in ('view', 'cart', 'checkout')), 0::bigint,
  'panier : pas compté comme un événement');
set local role service_role;
select public.track('{"kind":"panier","path":"/panier","cart":"c0000000-0000-0000-0000-000000000002","ua":"Mozilla/5.0 (iPhone)","ip":"41.82.1.1","items":[{"product_id":"11111111-1111-1111-1111-111111111111","qty":1}]}');
select public.track('{"kind":"panier","path":"/panier","cart":"c0000000-0000-0000-0000-000000000002","ua":"Mozilla/5.0 (iPhone)","ip":"41.82.1.1","items":[]}');
reset role;
select pg_temp.egal((select count(*) from private.carts where id = 'c0000000-0000-0000-0000-000000000002'), 0::bigint,
  'panier vidé par le client : supprimé');

-- Commande : provenance, campagne et panier
set local role service_role;
create temp table o on commit drop as select public.create_order('{
  "items":[{"product_id":"22222222-2222-2222-2222-222222222222","quantity":2}],
  "shipping_address":{"name":"Test","phone":"770000000","address":"Dakar"},
  "source":"instagram","campaign":"noel-2026","cart":"c0000000-0000-0000-0000-000000000001"}') as res;
reset role;
select pg_temp.egal((select source || '|' || campaign from public.orders where id = (select (res->>'id')::uuid from o)), 'instagram|noel-2026',
  'commande : provenance et campagne enregistrées');
select pg_temp.egal((select status || '|' || (order_id = (select (res->>'id')::uuid from o))::text from private.carts
  where id = 'c0000000-0000-0000-0000-000000000001'), 'commande|true', 'commande : panier passé à « commandé »');
set local role service_role;
select public.track('{"kind":"panier","path":"/panier","cart":"c0000000-0000-0000-0000-000000000001","ua":"Mozilla/5.0 (iPhone)","ip":"41.82.1.1","items":[]}');
create temp table o2 on commit drop as select public.create_order('{
  "items":[{"product_id":"11111111-1111-1111-1111-111111111111","quantity":1}],
  "shipping_address":{"name":"Test","phone":"770000000","address":"Dakar"},
  "source":"Mon Site!!","campaign":"Noël","cart":"pas-un-uuid"}') as res;
reset role;
select pg_temp.egal((select count(*) from private.carts where id = 'c0000000-0000-0000-0000-000000000001'), 1::bigint,
  'panier commandé : figé (pas supprimé par un envoi tardif)');
select pg_temp.egal((select coalesce(source, 'null') || '|' || coalesce(campaign, 'null') from public.orders where id = (select (res->>'id')::uuid from o2)),
  'monsite|null', 'commande : provenance nettoyée, campagne et panier invalides ignorés');

-- ═══ Lectures admin ═══
set local role service_role;
create temp table st on commit drop as select public.admin_stats(current_date - 6, current_date) as r;
create temp table ca on commit drop as select public.admin_carts(current_date - 6, current_date) as r;
reset role;
select pg_temp.egal((select (r -> 'totals' ->> 'visitors')::int from st), 2, 'stats : 2 visiteurs aujourd''hui (centre de données exclu)');
select pg_temp.egal((select (r ->> 'datacenters')::int from st), 1, 'stats : Council Bluffs compté à part');
select pg_temp.egal((select (r -> 'totals' ->> 'orders')::int from st), 4, 'stats : 4 commandes non annulées aujourd''hui');
select pg_temp.egal((select r -> 'campaigns' -> 0 ->> 'campaign' from st), 'noel-2026', 'stats : campagne noel-2026');
select pg_temp.egal((select (r -> 'campaigns' -> 0 ->> 'orders')::int from st), 1, 'stats : 1 commande pour la campagne');
select pg_temp.egal((select r -> 'regions' -> 0 -> 'cities' -> 0 ->> 'city' from st), 'Pikine', 'stats : Pikine sous Dakar');
select pg_temp.egal((select (r -> 'totals' ->> 'ordered')::int from ca), 1, 'paniers : 1 commandé');
select pg_temp.egal((select r -> 'list' -> 0 -> 'items' -> 0 ->> 'name' from ca), 'Montre', 'paniers : nom du produit dans la liste');
select pg_temp.doit_echouer('service_role', $q$select public.admin_stats(current_date - 92, current_date)$q$, 'INVALID_RANGE',
  'stats : 93 jours refusés');
select pg_temp.doit_echouer('service_role', $q$select public.admin_stats(current_date, current_date + 1)$q$, 'INVALID_RANGE',
  'stats : date future refusée');
select pg_temp.doit_echouer('service_role', $q$select public.admin_stats('2025-06-01', '2025-06-30')$q$, 'INVALID_RANGE',
  'stats : avant l''historique refusé');
commit;
\endif

\if :phase_creation
\else
begin;
select pg_temp.doit_echouer('anon', 'select ip_address from public.page_visits', 'permission denied',
  'anon ne lit plus les IP de page_visits');
select pg_temp.doit_echouer('anon', $q$insert into public.page_visits (page_path) values ('/faux')$q$, 'permission denied',
  'anon ne peut plus écrire de fausses visites');
select pg_temp.doit_echouer('authenticated', 'select count(*) from public.product_views', 'permission denied',
  'authenticated ne lit plus product_views');
select pg_temp.egal((select count(*) from public.page_visits), 6::bigint, 'page_visits : lignes intactes');
select pg_temp.egal((select count(*) from private.events where legacy_id is not null), 5::bigint, 'historique : toujours 5 lignes');
commit;
\endif
