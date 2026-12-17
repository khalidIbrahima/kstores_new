-- Tests de db/adresses-produits.sql (lancés par db/tests/run.sh). Transaction annulée.
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null
\ir aides.sql

begin;
insert into public.products (id, name, price, "isActive", slug) values
  ('b0000000-0000-0000-0000-00004dd38d1b', 'FuryCube G11', 22000, true, 'furycube-g11-tri-mode-4dd38d1b'),
  ('b0000000-0000-0000-0000-0000000000aa', 'Caché', 1000, false, 'cache-000000aa');

-- Adresse changée (comme l'ancien enregistrement de l'admin) : l'ancienne est retenue
update public.products set slug = 'furycube-g11-tri-mode' where id = 'b0000000-0000-0000-0000-00004dd38d1b';
select pg_temp.egal((select product_id::text from private.product_slugs where slug = 'furycube-g11-tri-mode-4dd38d1b'),
  'b0000000-0000-0000-0000-00004dd38d1b', 'ancienne adresse retenue');
set local role anon;
select pg_temp.egal(public.product_redirect('furycube-g11-tri-mode-4dd38d1b'), 'furycube-g11-tri-mode', 'anon : ancienne adresse → actuelle');
select pg_temp.egal(public.product_redirect('nimporte-quoi'), null::text, 'adresse inconnue : rien');
select pg_temp.egal(public.product_redirect('cache-000000aa'), null::text, 'produit masqué : rien');
reset role;
select pg_temp.doit_echouer('anon', 'select * from private.product_slugs', 'permission denied', 'anon ne lit pas l''historique');

-- Sans historique (changement d'avant) : par le suffixe de l'id
delete from private.product_slugs;
set local role anon;
select pg_temp.egal(public.product_redirect('furycube-g11-tri-mode-4dd38d1b'), 'furycube-g11-tri-mode', 'suffixe de l''id → adresse actuelle');
select pg_temp.egal(public.product_redirect('autre-nom-4dd38d1b'), 'furycube-g11-tri-mode', 'suffixe seul suffit');
reset role;

-- Une adresse reprise par un produit sort de l'historique ; retour à l'ancienne adresse
update public.products set slug = 'furycube-g11' where id = 'b0000000-0000-0000-0000-00004dd38d1b';
update public.products set slug = 'furycube-g11-tri-mode' where id = 'b0000000-0000-0000-0000-00004dd38d1b';
select pg_temp.egal((select count(*) from private.product_slugs where slug = 'furycube-g11-tri-mode')::int, 0, 'adresse actuelle hors historique');
select pg_temp.egal((select count(*) from private.product_slugs where slug = 'furycube-g11')::int, 1, 'adresse intermédiaire retenue');
-- Même adresse ré-enregistrée : rien de nouveau
update public.products set name = 'FuryCube G11 bis' where id = 'b0000000-0000-0000-0000-00004dd38d1b';
select pg_temp.egal((select count(*) from private.product_slugs)::int, 1, 'enregistrement sans changement d''adresse : historique inchangé');
rollback;
