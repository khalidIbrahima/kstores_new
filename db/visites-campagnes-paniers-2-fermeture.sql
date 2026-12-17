-- Lots 1 et 2, étape 2 : fermeture des anciennes tables de suivi (page_visits, product_views).
--
-- À appliquer SEULEMENT APRÈS la mise en ligne du nouveau suivi (/api/track) et la vérification d'une visite en prod.
-- Aujourd'hui, la clé publique du site peut écrire de fausses visites dans ces tables et LIRE toutes les lignes
-- (politique SELECT « user_id IS NULL ») : adresses IP (6 448 lignes au 17 déc. 2026), villes et user-agents.
--
-- Ne supprime aucune donnée : les lignes restent, l'historique a été copié dans private.events.
-- Les politiques retirées sont copiées dans private.politiques_avant_lot0. Rejouable.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.politiques_avant_lot0 (
  tablename text not null, policyname text not null, permissive text, cmd text, roles text[], qual text, with_check text,
  saved_at timestamptz not null default now(), primary key (tablename, policyname)
);
revoke all on private.politiques_avant_lot0 from public, anon, authenticated;

do $$
declare t text; pol record;
begin
  foreach t in array array['page_visits', 'product_views'] loop
    if to_regclass(format('public.%I', t)) is null then continue; end if;
    for pol in select * from pg_policies where schemaname = 'public' and tablename = t loop
      insert into private.politiques_avant_lot0 (tablename, policyname, permissive, cmd, roles, qual, with_check)
      values (pol.tablename, pol.policyname, pol.permissive, pol.cmd, pol.roles::text[], pol.qual, pol.with_check)
      on conflict (tablename, policyname) do nothing;
      execute format('drop policy %I on public.%I', pol.policyname, t);
    end loop;
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end $$;

-- Contrôle : doit renvoyer 0 ligne.
select c.relname as table_encore_ouverte
from pg_class c
where c.relnamespace = 'public'::regnamespace and c.relname in ('page_visits', 'product_views')
  and (has_table_privilege('anon', c.oid, 'select,insert,update,delete')
       or has_table_privilege('authenticated', c.oid, 'select,insert,update,delete'));
