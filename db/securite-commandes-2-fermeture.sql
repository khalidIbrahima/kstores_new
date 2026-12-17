-- Lot 0 — sécurité des commandes, étape 2 sur 2 : fermeture des accès publics.
--
-- À appliquer SEULEMENT APRÈS :
--   1. la mise en ligne du code qui passe par le serveur (/api/orders, /api/orders/track,
--      /api/me/orders, /api/admin/*) ;
--   2. une commande de test réussie en prod, passée par Khalidou avec sa propre adresse,
--      et une connexion réussie (Google) à la boutique et à l'admin.
--
-- Effet : sur les tables ci-dessous, anon et authenticated (la clé publique du site) n'ont
-- plus aucun droit. Seul service_role (les routes Next.js, après leurs contrôles) y accède.
--
-- Ne supprime aucune donnée. Les politiques retirées sont d'abord copiées dans
-- private.politiques_avant_lot0, pour pouvoir les relire ou les remettre.
-- Rejouable : peut être lancé plusieurs fois.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.politiques_avant_lot0 (
  tablename   text not null,
  policyname  text not null,
  permissive  text,
  cmd         text,
  roles       text[],
  qual        text,
  with_check  text,
  saved_at    timestamptz not null default now(),
  primary key (tablename, policyname)
);
revoke all on private.politiques_avant_lot0 from public, anon, authenticated;

do $$
declare
  t   text;
  pol record;
begin
  foreach t in array array[
    'orders', 'order_items', 'newsletter_subscribers',
    'supplier_orders', 'supplier_order_items', 'supplier_product',
    'profiles', 'deliveries', 'shipping_agencies', 'payments'
  ] loop
    if to_regclass(format('public.%I', t)) is null then
      raise notice 'Table public.% absente : ignorée', t;
      continue;
    end if;

    for pol in
      select * from pg_policies where schemaname = 'public' and tablename = t
    loop
      insert into private.politiques_avant_lot0 (tablename, policyname, permissive, cmd, roles, qual, with_check)
      values (pol.tablename, pol.policyname, pol.permissive, pol.cmd, pol.roles::text[], pol.qual, pol.with_check)
      on conflict (tablename, policyname) do nothing;

      execute format('drop policy %I on public.%I', pol.policyname, t);
    end loop;

    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end $$;

-- Fonctions SECURITY DEFINER que la clé publique pouvait appeler, sans contrôle ou avec un
-- contrôle contournable. Aucune n'est appelée par le site (vérifié dans le code le 17 déc.).
-- Elles restent en place ; seul le droit d'exécution est retiré à anon et authenticated.
-- (Les triggers continuent de fonctionner : ce droit n'est vérifié qu'à leur création.)
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prosecdef
      and p.proname in (
        'create_guest_order', 'toggle_admin', 'update_store_settings', 'update_whatsapp_settings',
        'create_abandoned_cart_notification', 'get_abandoned_cart_notification_stats',
        'mark_notification_sent', 'mark_notification_delivered', 'mark_notification_failed',
        'get_daily_visits_stats', 'get_page_visits_count', 'get_product_views_count',
        'test_delivery_items_access', 'orders_payment_telegram_trigger', 'products_stock_telegram_trigger'
      )
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

-- Contrôle : doit renvoyer 0 ligne.
select c.relname as table_encore_ouverte
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('orders', 'order_items', 'newsletter_subscribers',
                    'supplier_orders', 'supplier_order_items', 'supplier_product',
                    'profiles', 'deliveries', 'shipping_agencies', 'payments')
  and (not c.relrowsecurity
       or has_table_privilege('anon', c.oid, 'select,insert,update,delete')
       or has_table_privilege('authenticated', c.oid, 'select,insert,update,delete'));

-- Contrôle : doit renvoyer 0 ligne.
select p.oid::regprocedure as fonction_encore_ouverte
from pg_proc p
where p.pronamespace = 'public'::regnamespace and p.prosecdef
  and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'));
