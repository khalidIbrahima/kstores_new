-- Adresses des fiches produit (/products/<slug>) : les anciennes adresses mènent à la bonne fiche.
-- Constat du 17 déc. 2026 : enregistrer une fiche dans l'admin recalculait l'adresse depuis le nom (sans le suffixe),
-- et l'ancienne adresse répondait 404 (liens partagés cassés). Le code ne réécrit plus l'adresse ; la base garde
-- seulement son comportement d'origine (nouvelle adresse « nom-suffixe » si le nom change), et l'ancienne est retenue ici.
-- Rejouable. Aucune donnée existante modifiée.

-- 1. Anciennes adresses ------------------------------------------------------------------------------------------------------
create schema if not exists private;
create table if not exists private.product_slugs (
  slug text primary key,
  product_id uuid not null,
  created_at timestamptz not null default now()
);
alter table private.product_slugs enable row level security;
revoke all on table private.product_slugs from public, anon, authenticated;

-- Quand l'adresse d'un produit change, l'ancienne est retenue ; une adresse reprise par un produit sort de l'historique.
create or replace function private.remember_product_slug() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.slug is not null and old.slug is distinct from new.slug then
    insert into private.product_slugs (slug, product_id) values (old.slug, new.id)
      on conflict (slug) do update set product_id = excluded.product_id, created_at = now();
  end if;
  if new.slug is not null then
    delete from private.product_slugs where slug = new.slug;
  end if;
  return null;
end $$;
revoke all on function private.remember_product_slug() from public, anon, authenticated;

create or replace trigger trg_remember_product_slug after update of slug on public.products
  for each row execute function private.remember_product_slug();

-- 2. Adresse actuelle pour une adresse inconnue (appelée par la page produit, clé publique) ------------------------------
--    a) une ancienne adresse retenue ;
--    b) sinon une adresse « …-<8 derniers caractères de l'id> » (format de generate_slug) : le produit qui a cet id,
--       pour les adresses changées avant cet historique (ex. FuryCube G11 le 17 déc.).
--    Renvoie seulement l'adresse publique d'un produit visible, sinon null.
create or replace function public.product_redirect(p_slug text) returns text
language sql stable security definer set search_path = '' as $$
  with h as (
    select p.slug from private.product_slugs s join public.products p on p.id = s.product_id
    where s.slug = p_slug and p.slug is not null and p."isActive" is true
  ),
  sfx as (
    select p.slug from public.products p
    where p_slug ~ '-[0-9a-f]{8}$' and length(p_slug) <= 120
      and right(replace(p.id::text, '-', ''), 8) = right(p_slug, 8)
      and p.slug is not null and p.slug <> p_slug and p."isActive" is true
  )
  select coalesce((select slug from h limit 1), (select case when count(*) = 1 then min(slug) end from sfx))
$$;
revoke all on function public.product_redirect(text) from public;
grant execute on function public.product_redirect(text) to anon, authenticated, service_role;
