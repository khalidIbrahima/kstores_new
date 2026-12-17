-- Lots 1 et 2 — visites, provenance, campagnes UTM, régions et suivi des paniers (docs/plans/visites-utm-paniers-video.md).
-- Reprise du système de Maison Kodda (migrations 20261210200000_analytics, 20261211090000_analytics_geo,
-- 20261216090000_visites_regions, 20261219090000_campagnes_paniers), adaptée à KapitalStores :
--   - pas de secret TRACK_SECRET : track(), admin_stats(), admin_carts() et create_order() ne sont exécutables que par
--     service_role, c'est-à-dire par les routes Next.js (/api/track, /api/admin/stats, /api/admin/carts, /api/orders),
--     qui vérifient elles-mêmes l'origine ou la session admin. La clé publique ne peut rien appeler ni rien lire ici ;
--   - produits : "isActive" et products.price (pas de tailles ni de coloris dans le panier) ;
--   - commandes : statut annulé = 'cancelled'.
-- PRÉREQUIS : db/securite-commandes-1-create-order.sql (Lot 0) déjà appliqué. Ce fichier remplace create_order par la même
-- fonction, plus la provenance, la campagne et le numéro de panier.
-- Rejouable : if not exists, create or replace, contraintes ajoutées seulement si absentes, copie de l'historique sans doublon.
-- Aucune donnée existante supprimée ni modifiée (page_visits et product_views sont seulement lues).

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;

-- 1. Événements ------------------------------------------------------------------------------------------------------------
create table if not exists private.events (
  id bigserial primary key,
  ts timestamptz not null default now(),
  day date not null default current_date,
  kind text not null check (kind in ('view', 'cart', 'checkout')),
  path text not null default '/',
  product_id uuid,
  source text not null default 'direct',
  device text not null default 'mobile',
  visitor text not null,
  country text,
  city text,
  region text,
  campaign text,
  legacy_id uuid unique -- ligne d'origine (page_visits / product_views) pour l'historique ; null pour les nouvelles visites
);
create index if not exists events_day on private.events (day);
create index if not exists events_kind_day on private.events (kind, day);
create index if not exists events_visitor_ts on private.events (visitor, ts);
create index if not exists events_day_campaign on private.events (day, campaign) where campaign is not null;
alter table private.events enable row level security;
revoke all on table private.events from public, anon, authenticated;
revoke all on sequence private.events_id_seq from public, anon, authenticated;

-- Sel du jour : visiteur = SHA-256(sel + IP + user-agent). Le sel est aléatoire et supprimé après 2 jours.
create table if not exists private.daily_salt (
  day date primary key,
  salt text not null
);
alter table private.daily_salt enable row level security;
revoke all on table private.daily_salt from public, anon, authenticated;

-- 2. Régions et centres de données (copie de Kodda, 20261216090000_visites_regions.sql) ------------------------------------
-- Nom de ville normalisé pour les correspondances : minuscules, sans accents, tirets et apostrophes en espaces.
-- Accents retirés avant lower() : le résultat ne dépend pas de la collation de la base.
create or replace function private.norm_city(c text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select nullif(trim(regexp_replace(lower(translate(coalesce(c, ''),
    'àáâäãåçèéêëìíîïñòóôöõùúûüýÿœÀÁÂÄÃÅÇÈÉÊËÌÍÎÏÑÒÓÔÖÕÙÚÛÜÝŒ''’-',
    'aaaaaaceeeeiiiinooooouuuuyyoAAAAAACEEEEIIIINOOOOOUUUUYO   ')), '\s+', ' ', 'g')), '')
$$;

-- Sénégal : ville (telle que donnée par Vercel) → code de région. Communes et quartiers courants ; à compléter ici au besoin.
create or replace function private.sn_region(c text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select case private.norm_city(c)
    when 'dakar' then 'DK' when 'pikine' then 'DK' when 'guediawaye' then 'DK' when 'rufisque' then 'DK' when 'sangalkam' then 'DK'
    when 'bargny' then 'DK' when 'diamniadio' then 'DK' when 'keur massar' then 'DK' when 'sebikotane' then 'DK' when 'yoff' then 'DK'
    when 'ngor' then 'DK' when 'ouakam' then 'DK' when 'parcelles assainies' then 'DK' when 'grand yoff' then 'DK' when 'almadies' then 'DK'
    when 'thiaroye' then 'DK' when 'thiaroye sur mer' then 'DK' when 'mbao' then 'DK' when 'yeumbeul' then 'DK' when 'malika' then 'DK'
    when 'jaxaay' then 'DK' when 'bambilor' then 'DK' when 'sendou' then 'DK' when 'tivaouane peulh' then 'DK' when 'niague' then 'DK'
    when 'medina' then 'DK' when 'hann' then 'DK' when 'camberene' then 'DK' when 'dalifort' then 'DK'
    when 'mermoz' then 'DK' when 'sicap' then 'DK' when 'goree' then 'DK' when 'keur mbaye fall' then 'DK'
    when 'thies' then 'TH' when 'thies nones' then 'TH' when 'mbour' then 'TH' when 'tivaouane' then 'TH' when 'saly' then 'TH'
    when 'saly portudal' then 'TH' when 'joal' then 'TH' when 'joal fadiouth' then 'TH' when 'khombole' then 'TH' when 'pout' then 'TH'
    when 'kayar' then 'TH' when 'cayar' then 'TH' when 'mboro' then 'TH' when 'mekhe' then 'TH' when 'ngaparou' then 'TH'
    when 'somone' then 'TH' when 'nguekhokh' then 'TH' when 'popenguine' then 'TH' when 'nianing' then 'TH' when 'fandene' then 'TH'
    when 'notto' then 'TH' when 'pambal' then 'TH'
    when 'diourbel' then 'DB' when 'touba' then 'DB' when 'touba mosquee' then 'DB' when 'mbacke' then 'DB' when 'bambey' then 'DB'
    when 'fatick' then 'FK' when 'foundiougne' then 'FK' when 'gossas' then 'FK' when 'sokone' then 'FK' when 'diofior' then 'FK' when 'passy' then 'FK'
    when 'kaffrine' then 'KA' when 'koungheul' then 'KA' when 'malem hodar' then 'KA' when 'birkelane' then 'KA'
    when 'kaolack' then 'KL' when 'nioro du rip' then 'KL' when 'guinguineo' then 'KL' when 'ndoffane' then 'KL'
    when 'kedougou' then 'KE' when 'saraya' then 'KE' when 'salemata' then 'KE'
    when 'kolda' then 'KD' when 'velingara' then 'KD' when 'medina yoro foulah' then 'KD'
    when 'louga' then 'LG' when 'kebemer' then 'LG' when 'linguere' then 'LG' when 'dahra' then 'LG'
    when 'matam' then 'MT' when 'ourossogui' then 'MT' when 'kanel' then 'MT' when 'ranerou' then 'MT' when 'thilogne' then 'MT'
    when 'saint louis' then 'SL' when 'dagana' then 'SL' when 'podor' then 'SL' when 'richard toll' then 'SL' when 'ndioum' then 'SL'
    when 'sedhiou' then 'SE' when 'goudomp' then 'SE' when 'bounkiling' then 'SE'
    when 'tambacounda' then 'TC' when 'bakel' then 'TC' when 'goudiry' then 'TC' when 'koumpentoum' then 'TC'
    when 'ziguinchor' then 'ZG' when 'bignona' then 'ZG' when 'oussouye' then 'ZG' when 'cap skirring' then 'ZG' when 'kafountine' then 'ZG'
  end
$$;

-- Nom affiché d'une région (pays ISO2, code de région). Null : région sans nom connu (la carte regroupe alors par pays).
create or replace function private.region_name(cc text, code text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select case upper(coalesce(cc, '')) || '-' || upper(coalesce(code, ''))
    when 'SN-DK' then 'Dakar' when 'SN-TH' then 'Thiès' when 'SN-DB' then 'Diourbel' when 'SN-FK' then 'Fatick'
    when 'SN-KA' then 'Kaffrine' when 'SN-KL' then 'Kaolack' when 'SN-KE' then 'Kédougou' when 'SN-KD' then 'Kolda'
    when 'SN-LG' then 'Louga' when 'SN-MT' then 'Matam' when 'SN-SL' then 'Saint-Louis' when 'SN-SE' then 'Sédhiou'
    when 'SN-TC' then 'Tambacounda' when 'SN-ZG' then 'Ziguinchor'
    when 'FR-IDF' then 'Île-de-France' when 'FR-ARA' then 'Auvergne-Rhône-Alpes' when 'FR-BFC' then 'Bourgogne-Franche-Comté'
    when 'FR-BRE' then 'Bretagne' when 'FR-CVL' then 'Centre-Val de Loire' when 'FR-20R' then 'Corse' when 'FR-COR' then 'Corse'
    when 'FR-GES' then 'Grand Est' when 'FR-HDF' then 'Hauts-de-France' when 'FR-NOR' then 'Normandie'
    when 'FR-NAQ' then 'Nouvelle-Aquitaine' when 'FR-OCC' then 'Occitanie' when 'FR-PDL' then 'Pays de la Loire'
    when 'FR-PAC' then 'Provence-Alpes-Côte d''Azur'
  end
$$;

-- Région retenue pour une visite : celle de Vercel si elle a un nom, sinon (Sénégal) celle de la ville. Null : pays seul.
create or replace function private.visit_region(cc text, rg text, c text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select case
    when private.region_name(cc, rg) is not null then upper(rg)
    when upper(coalesce(cc, '')) = 'SN' then private.sn_region(c)
  end
$$;

-- Villes de centres de données connus (pays, ville) : visites de robots probables. Liste prudente, à compléter ici.
create or replace function private.dc_city(cc text, c text) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select coalesce(upper(cc) || '|' || private.norm_city(c) in (
    'US|council bluffs', 'US|the dalles', 'US|boardman', 'US|ashburn', 'US|lenoir', 'US|moncks corner', 'US|pryor', 'US|mayes county',
    'US|quincy', 'US|prineville', 'US|forest city', 'US|altoona', 'US|papillion', 'US|midlothian', 'US|new albany', 'US|henrico',
    'BE|saint ghislain', 'NL|eemshaven', 'FI|hamina', 'DK|fredericia'), false)
$$;

revoke all on function private.norm_city(text), private.sn_region(text), private.region_name(text, text),
  private.visit_region(text, text, text), private.dc_city(text, text) from public, anon, authenticated;


-- 3. Paniers ----------------------------------------------------------------------------------------------------------------
-- Un numéro anonyme par panier (uuid aléatoire gardé dans le navigateur, localStorage « ks-panier »). Aucun nom, téléphone
-- ni IP. items : [{product_id, qty}] (lignes valides seulement) ; value : F CFA au prix réel du moment (products.price,
-- promotion comprise), jamais le prix du navigateur ; visitor : empreinte du jour, seulement pour limiter les créations.
create table if not exists private.carts (
  id uuid primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 30),
  value numeric not null default 0 check (value >= 0),
  region text, source text, campaign text, country text, city text, device text,
  status text not null default 'ouvert' check (status in ('ouvert', 'commande')),
  order_id uuid,
  visitor text,
  hits integer not null default 1,
  hits_at timestamptz not null default now()
);
create index if not exists carts_created on private.carts (created_at);
create index if not exists carts_updated on private.carts (updated_at);
create index if not exists carts_visitor on private.carts (visitor, created_at);
alter table private.carts enable row level security;
revoke all on table private.carts from public, anon, authenticated;

-- État complet d'un panier (appelée par track(), jamais directement). Lignes invalides ignorées (produit inconnu ou
-- désactivé, quantité hors 1..50). Panier vidé par le client : supprimé (ne compte pas comme abandonné). Panier commandé : figé.
-- Limites : 60 mises à jour par heure et par panier, 10 nouveaux paniers par heure et par visiteur.
create or replace function private.cart_save(p jsonb, p_visitor text, p_source text, p_campaign text, p_country text,
  p_city text, p_region text, p_device text) returns void
language plpgsql security definer set search_path = '' as $$
declare cid uuid; it jsonb; q int; pr record; lines jsonb := '[]'; val numeric := 0; cur private.carts; n int; seen uuid[] := '{}';
begin
  if jsonb_typeof(p->'cart') is distinct from 'string'
     or (p->>'cart') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return; end if;
  cid := (p->>'cart')::uuid;
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') > 30 then return; end if;
  for it in select value from jsonb_array_elements(p->'items') loop
    continue when jsonb_typeof(it) is distinct from 'object'
      or coalesce(it->>'product_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or jsonb_typeof(it->'qty') is distinct from 'number' or coalesce(it->>'qty', '') !~ '^[0-9]{1,2}$';
    q := (it->>'qty')::int;
    continue when q not between 1 and 50;
    continue when (it->>'product_id')::uuid = any(seen);
    select id, price into pr from public.products
      where id = (it->>'product_id')::uuid and "isActive" is true and price > 0;
    continue when not found;
    seen := seen || pr.id;
    val := val + pr.price * q;
    lines := lines || jsonb_build_object('product_id', pr.id, 'qty', q);
  end loop;
  select * into cur from private.carts where id = cid for update;
  if found then
    if cur.status <> 'ouvert' then return; end if;
    if cur.hits_at > now() - interval '1 hour' and cur.hits >= 60 then return; end if;
    if jsonb_array_length(p->'items') = 0 then delete from private.carts where id = cid; return; end if;
    if lines = '[]'::jsonb then return; end if;
    update private.carts set items = lines, value = val, updated_at = now(),
      hits = case when hits_at > now() - interval '1 hour' then hits + 1 else 1 end,
      hits_at = case when hits_at > now() - interval '1 hour' then hits_at else now() end
    where id = cid;
  else
    if lines = '[]'::jsonb then return; end if;
    select count(*) into n from private.carts where visitor = p_visitor and created_at > now() - interval '1 hour';
    if n >= 10 then return; end if;
    insert into private.carts (id, items, value, region, source, campaign, country, city, device, visitor)
    values (cid, lines, val, p_region, p_source, p_campaign, p_country, p_city, p_device, p_visitor)
    on conflict (id) do nothing;
  end if;
end $$;
revoke all on function private.cart_save(jsonb, text, text, text, text, text, text, text) from public, anon, authenticated;

-- 4. track() ----------------------------------------------------------------------------------------------------------------
-- Appelée seulement par /api/track (service_role), qui fournit l'IP, le pays, la région et la ville lus par Vercel.
-- Valide tout et n'échoue jamais : une entrée invalide est ignorée. L'IP sert à l'empreinte du jour et n'est jamais stockée.
create or replace function public.track(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ip text; ua text; k text; pa text; pid uuid; src text; dev text; s text; v text; n int; cc text; ci text; rg text; cmp text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return; end if;
  k := p->>'kind';
  if k is null or k not in ('view', 'cart', 'checkout', 'panier') then return; end if; -- « panier » : état du panier, pas un événement
  pa := coalesce(p->>'path', '/');
  if length(pa) > 200 or left(pa, 1) <> '/' then return; end if;
  if p ? 'product_id' and jsonb_typeof(p->'product_id') = 'string' then
    if (p->>'product_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return; end if;
    pid := (p->>'product_id')::uuid;
  end if;
  src := lower(coalesce(p->>'source', 'direct'));
  src := left(regexp_replace(src, '[^a-z0-9_-]', '', 'g'), 30);
  if src = '' then src := 'other'; end if;
  dev := case when p->>'device' = 'desktop' then 'desktop' else 'mobile' end;
  cmp := lower(p->>'campaign');
  if cmp is null or cmp !~ '^[a-z0-9_-]{1,40}$' then cmp := null; end if;

  ua := left(coalesce(p->>'ua', ''), 400);
  -- Robots, aperçus de liens (WhatsApp, Facebook…) et navigateurs automatisés : ignorés.
  if ua = '' or ua ~* '(bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|whatsapp)' then return; end if;
  ip := left(coalesce(p->>'ip', ''), 64);
  cc := upper(coalesce(p->>'country', ''));
  if cc !~ '^[A-Z]{2}$' or cc = 'XX' then cc := null; end if;
  ci := nullif(left(trim(regexp_replace(coalesce(p->>'city', ''), '[[:cntrl:]]', '', 'g')), 80), '');
  rg := upper(coalesce(p->>'region', ''));
  if rg !~ '^[A-Z0-9]{1,3}$' or cc is null then rg := null; end if;

  select salt into s from private.daily_salt where day = current_date;
  if s is null then
    insert into private.daily_salt (day, salt) values (current_date, encode(extensions.gen_random_bytes(32), 'hex'))
      on conflict (day) do nothing;
    select salt into s from private.daily_salt where day = current_date;
    -- Rétention, exécutée à l'usage (jamais par ce fichier) : nouvelles visites de plus de 90 jours, sels de plus de 2 jours,
    -- paniers non touchés depuis 90 jours. L'historique copié de page_visits (legacy_id) est gardé.
    delete from private.events where day < current_date - 90 and legacy_id is null;
    delete from private.daily_salt where day < current_date - 2;
    delete from private.carts where updated_at < now() - interval '90 days';
  end if;
  v := encode(extensions.digest(s || ip || ua, 'sha256'), 'hex');

  select count(*) into n from private.events where visitor = v and ts > now() - interval '1 hour';
  if n >= 120 then return; end if;
  if k = 'panier' then perform private.cart_save(p, v, src, cmp, cc, ci, rg, dev); return; end if;

  insert into private.events (kind, path, product_id, source, device, visitor, country, city, region, campaign)
    values (k, pa, pid, src, dev, v, cc, ci, rg, cmp);
exception when others then
  return; -- jamais d'erreur visible côté boutique
end $$;

-- 5. Commandes : provenance et campagne -------------------------------------------------------------------------------------
alter table public.orders add column if not exists source text;
alter table public.orders add column if not exists campaign text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_source_check' and conrelid = 'public.orders'::regclass) then
    alter table public.orders add constraint orders_source_check check (source is null or source ~ '^[a-z0-9_-]{1,30}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'orders_campaign_check' and conrelid = 'public.orders'::regclass) then
    alter table public.orders add constraint orders_campaign_check check (campaign is null or campaign ~ '^[a-z0-9_-]{1,40}$');
  end if;
end $$;

-- 6. create_order() : copie de db/securite-commandes-1-create-order.sql (Lot 0, prix toujours lus dans products),
--    plus la provenance, la campagne et le numéro de panier.
create or replace function public.create_order(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_items    jsonb := p -> 'items';
  v_addr     jsonb := p -> 'shipping_address';
  v_lines    jsonb;
  v_total    numeric;
  v_bad      text;
  v_bad_qty  boolean;
  v_order_id uuid;
  v_src      text; -- Lots 1-2 : provenance, campagne et numéro de panier de la session (facultatifs)
  v_cmp      text;
  v_cart     uuid;
begin
  -- Lignes : 1 à 30, produits distincts après regroupement.
  if v_items is null or jsonb_typeof(v_items) <> 'array'
     or jsonb_array_length(v_items) not between 1 and 30 then
    raise exception 'INVALID_ITEMS';
  end if;

  -- Client : nom, téléphone et adresse obligatoires, longueurs bornées.
  if v_addr is null or jsonb_typeof(v_addr) <> 'object'
     or length(btrim(coalesce(v_addr ->> 'name', ''))) not between 1 and 120
     or length(btrim(coalesce(v_addr ->> 'phone', ''))) not between 6 and 30
     or length(btrim(coalesce(v_addr ->> 'address', ''))) not between 1 and 300
     or length(coalesce(v_addr ->> 'email', '')) > 200 then
    raise exception 'INVALID_CUSTOMER';
  end if;

  with req as (
    select (e ->> 'product_id')::uuid as product_id,
           sum((e ->> 'quantity')::numeric) as quantity,
           -- Chaque ligne est contrôlée avant regroupement (sinon -3 puis 4 donnerait 1).
           bool_and(jsonb_typeof(e -> 'quantity') = 'number'
                    and (e ->> 'quantity')::numeric = trunc((e ->> 'quantity')::numeric)
                    and (e ->> 'quantity')::numeric between 1 and 50) as lines_ok
    from jsonb_array_elements(v_items) as e
    group by 1
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'product_id', r.product_id,
      'name',       pr.name,
      'image_url',  pr.image_url,
      'quantity',   r.quantity,
      'price',      pr.price
    ) order by r.product_id), '[]'::jsonb),
    sum(pr.price * r.quantity),
    string_agg(r.product_id::text, ',') filter (
      where pr.id is null or pr."isActive" is not true or pr.price is null or pr.price <= 0
    ),
    bool_or(not r.lines_ok or r.quantity > 50)
  into v_lines, v_total, v_bad, v_bad_qty
  from req as r
  left join public.products as pr on pr.id = r.product_id;

  if v_bad_qty then
    raise exception 'INVALID_QUANTITY';
  end if;
  if v_bad is not null then
    raise exception 'PRODUCT_UNAVAILABLE' using detail = v_bad;
  end if;

  -- Provenance, campagne, panier : valeur invalide ignorée, jamais d'échec.
  v_src := nullif(left(regexp_replace(lower(coalesce(p ->> 'source', '')), '[^a-z0-9_-]', '', 'g'), 30), '');
  v_cmp := lower(p ->> 'campaign');
  if v_cmp is null or v_cmp !~ '^[a-z0-9_-]{1,40}$' then v_cmp := null; end if;
  if jsonb_typeof(p -> 'cart') = 'string'
     and (p ->> 'cart') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_cart := (p ->> 'cart')::uuid;
  end if;

  insert into public.orders (status, total, user_id, shipping_address, "userGeolocation", source, campaign)
  values (
    'pending',
    v_total,
    nullif(p ->> 'user_id', '')::uuid,
    jsonb_strip_nulls(jsonb_build_object(
      'name',    btrim(v_addr ->> 'name'),
      'phone',   btrim(v_addr ->> 'phone'),
      'email',   nullif(btrim(coalesce(v_addr ->> 'email', '')), ''),
      'address', btrim(v_addr ->> 'address')
    )),
    -- La colonne est de type text : on y range le JSON, comme le faisait le navigateur.
    case when jsonb_typeof(p -> 'geo') = 'object' then (p -> 'geo')::text end,
    v_src,
    v_cmp
  )
  returning id into v_order_id;

  insert into public.order_items (order_id, product_id, quantity, price)
  select v_order_id,
         (l ->> 'product_id')::uuid,
         (l ->> 'quantity')::int,
         (l ->> 'price')::numeric
  from jsonb_array_elements(v_lines) as l;

  -- Panier passé à « commandé » avec l'id de la commande (contenu et montant de la commande). Créé s'il n'était pas encore
  -- arrivé (envoi du navigateur perdu) ; un panier déjà commandé ne change plus.
  if v_cart is not null then
    insert into private.carts (id, items, value, source, campaign, status, order_id)
    values (v_cart,
            (select coalesce(jsonb_agg(jsonb_build_object('product_id', l -> 'product_id', 'qty', l -> 'quantity')), '[]'::jsonb)
             from jsonb_array_elements(v_lines) as l),
            v_total, v_src, v_cmp, 'commande', v_order_id)
    on conflict (id) do update
      set status = 'commande', order_id = excluded.order_id, items = excluded.items, value = excluded.value, updated_at = now()
      where private.carts.status = 'ouvert';
  end if;

  return jsonb_build_object('id', v_order_id, 'total', v_total, 'items', v_lines);
end;
$$;

revoke all on function public.create_order(jsonb) from public, anon, authenticated;
grant execute on function public.create_order(jsonb) to service_role;

-- 7. Statistiques (lecture admin) -------------------------------------------------------------------------------------------
-- Appelée seulement par /api/admin/stats (service_role) après contrôle de la session admin.
-- Période p_from → p_to incluse (dates UTC = heure de Dakar), au plus 92 jours, pas dans le futur, pas avant le
-- 1er juillet 2025 (début de l'historique). Un seul jour : série par heure ; sinon par jour.
-- Un visiteur compte une fois par jour (le sel change chaque jour) : sur plusieurs jours, « visiteurs » = cumul jour par jour.
-- Les visites venues de villes de centres de données sont exclues de tout et comptées dans 'datacenters'.
create or replace function public.admin_stats(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d_from date := p_from; d_to date := p_to;
  hourly boolean := p_from = p_to;
  r jsonb; vis int; ord int; dc int;
begin
  if d_from is null or d_to is null or d_from > d_to or d_to > current_date or d_to - d_from > 91
     or d_from < date '2025-07-01' then
    raise exception 'INVALID_RANGE' using errcode = '22023';
  end if;
  select count(distinct visitor) filter (where not private.dc_city(country, city)),
         count(distinct visitor) filter (where private.dc_city(country, city))
    into vis, dc from private.events where day between d_from and d_to;
  select count(*) into ord from public.orders
    where created_at >= d_from::timestamptz and created_at < (d_to + 1)::timestamptz and status <> 'cancelled';
  with e as materialized (
    select ts, day, kind, path, product_id, source, device, visitor, country, city, campaign,
      private.visit_region(country, region, city) as rg
    from private.events where day between d_from and d_to and not private.dc_city(country, city)
  )
  select jsonb_build_object(
    'from', d_from, 'to', d_to, 'hourly', hourly,
    'totals', jsonb_build_object(
      'visitors', vis,
      'views', (select count(*) from e where kind = 'view'),
      'carts', (select count(*) from e where kind = 'cart'),
      'checkouts', (select count(*) from e where kind = 'checkout'),
      'orders', ord,
      'conversion', case when vis > 0 then round(ord::numeric / vis, 4) else 0 end),
    'datacenters', dc,
    'series', case when hourly then
      (select coalesce(jsonb_agg(jsonb_build_object('hour', g.h, 'visitors', coalesce(x.visitors, 0), 'views', coalesce(x.views, 0)) order by g.h), '[]')
        from generate_series(0, 23) g(h)
        left join (select extract(hour from ts at time zone 'UTC')::int as h, count(distinct visitor) as visitors,
                          count(*) filter (where kind = 'view') as views
                   from e group by 1) x on x.h = g.h)
    else
      (select coalesce(jsonb_agg(jsonb_build_object('day', g.day, 'visitors', coalesce(x.visitors, 0), 'views', coalesce(x.views, 0)) order by g.day), '[]')
        from (select (d_from + i)::date as day from generate_series(0, d_to - d_from) i) g
        left join (select day, count(distinct visitor) as visitors, count(*) filter (where kind = 'view') as views
                   from e group by day) x on x.day = g.day)
    end,
    'sources', (select coalesce(jsonb_agg(jsonb_build_object('source', source, 'visitors', c) order by c desc, source), '[]')
      from (select source, count(distinct visitor) as c from e group by source) s),
    'devices', (select coalesce(jsonb_agg(jsonb_build_object('device', device, 'visitors', c) order by c desc), '[]')
      from (select device, count(distinct visitor) as c from e group by device) s),
    'countries', (select coalesce(jsonb_agg(jsonb_build_object('code', country, 'n', c) order by c desc), '[]')
      from (select country, count(distinct visitor) as c from e group by country order by c desc limit 20) s),
    'regions', (select coalesce(jsonb_agg(jsonb_build_object('country', g.country, 'region', g.rg,
        'name', private.region_name(g.country, g.rg), 'n', g.n,
        'cities', (select coalesce(jsonb_agg(jsonb_build_object('city', t.city, 'n', t.c) order by t.c desc, t.city), '[]')
          from (select city, count(distinct visitor) as c from e
                where e.country is not distinct from g.country and e.rg is not distinct from g.rg
                group by city order by c desc, city limit 10) t)) order by g.n desc, g.country, g.rg), '[]')
      from (select country, rg, count(distinct visitor) as n from e group by country, rg order by n desc, country, rg limit 20) g),
    'products', (select coalesce(jsonb_agg(jsonb_build_object('id', t.product_id, 'name', p.name, 'slug', p.slug,
        'image_url', p.image_url, 'views', t.c) order by t.c desc), '[]')
      from (select product_id, count(*) as c from e where kind = 'view' and product_id is not null
            group by product_id order by c desc limit 10) t join public.products p on p.id = t.product_id),
    'pages', (select coalesce(jsonb_agg(jsonb_build_object('path', path, 'views', c) order by c desc), '[]')
      from (select path, count(*) as c from e where kind = 'view' group by path order by c desc limit 10) s),
    'campaigns', (select coalesce(jsonb_agg(jsonb_build_object('campaign', g.campaign, 'source', g.source, 'visitors', g.visitors,
        'carts', g.carts, 'checkouts', g.checkouts, 'orders', g.orders) order by g.visitors desc, g.orders desc, g.campaign, g.source), '[]')
      from (select k.campaign, k.source,
          (select count(distinct x.visitor) from e x where x.campaign = k.campaign and x.source = k.source) as visitors,
          (select count(*) from private.carts c where c.campaign = k.campaign and c.source = k.source and jsonb_array_length(c.items) > 0
             and c.created_at >= d_from::timestamptz and c.created_at < (d_to + 1)::timestamptz
             and not private.dc_city(c.country, c.city)) as carts,
          (select count(*) from e x where x.kind = 'checkout' and x.campaign = k.campaign and x.source = k.source) as checkouts,
          (select count(*) from public.orders o where o.campaign = k.campaign and coalesce(o.source, 'direct') = k.source
             and o.created_at >= d_from::timestamptz and o.created_at < (d_to + 1)::timestamptz and o.status <> 'cancelled') as orders
        from (select distinct x.campaign, x.source from e x where x.campaign is not null
              union select o.campaign, coalesce(o.source, 'direct') from public.orders o where o.campaign is not null
                and o.created_at >= d_from::timestamptz and o.created_at < (d_to + 1)::timestamptz and o.status <> 'cancelled') k
        order by visitors desc, orders desc, k.campaign, k.source limit 20) g),
    'order_sources', (select coalesce(jsonb_agg(jsonb_build_object('source', s.source, 'orders', s.c) order by s.c desc, s.source), '[]')
      from (select o.source, count(*) as c from public.orders o where o.created_at >= d_from::timestamptz
            and o.created_at < (d_to + 1)::timestamptz and o.status <> 'cancelled' group by o.source) s)
  ) into r;
  return r;
end $$;

-- 8. Paniers (lecture admin) ------------------------------------------------------------------------------------------------
-- Appelée seulement par /api/admin/carts (service_role) après contrôle de la session admin. Paniers créés du jour p_from au
-- jour p_to inclus ; villes de centres de données écartées. Statut : 'commande', 'en_cours' (touché il y a moins de 24 h),
-- 'abandonne' (24 h ou plus). Taux d'abandon = abandonnés / (abandonnés + commandés).
create or replace function public.admin_carts(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if p_from is null or p_to is null or p_from > p_to or p_to > current_date or p_to - p_from > 91 then
    raise exception 'INVALID_RANGE' using errcode = '22023';
  end if;
  with c as materialized (
    select x.*, case when x.status = 'commande' then 'commande'
                     when x.updated_at > now() - interval '24 hours' then 'en_cours' else 'abandonne' end as st
    from private.carts x
    where x.created_at >= p_from::timestamptz and x.created_at < (p_to + 1)::timestamptz
      and jsonb_array_length(x.items) > 0 and not private.dc_city(x.country, x.city)
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to,
    'totals', (select jsonb_build_object('carts', count(*), 'ordered', count(*) filter (where st = 'commande'),
        'abandoned', count(*) filter (where st = 'abandonne'), 'open', count(*) filter (where st = 'en_cours'),
        'abandon_rate', case when count(*) filter (where st <> 'en_cours') > 0
          then round((count(*) filter (where st = 'abandonne'))::numeric / count(*) filter (where st <> 'en_cours'), 4) end,
        'value_abandoned', coalesce(sum(value) filter (where st = 'abandonne'), 0),
        'value_ordered', coalesce(sum(value) filter (where st = 'commande'), 0)) from c),
    'campaigns', (select coalesce(jsonb_agg(jsonb_build_object('campaign', g.campaign, 'source', g.source, 'carts', g.n,
        'ordered', g.o, 'abandoned', g.a, 'value_abandoned', g.va) order by g.n desc, g.campaign nulls last, g.source), '[]')
      from (select campaign, coalesce(source, 'direct') as source, count(*) as n, count(*) filter (where st = 'commande') as o,
              count(*) filter (where st = 'abandonne') as a, coalesce(sum(value) filter (where st = 'abandonne'), 0) as va
            from c group by campaign, coalesce(source, 'direct') order by n desc, campaign nulls last limit 20) g),
    'products', (select coalesce(jsonb_agg(jsonb_build_object('id', t.pid, 'name', p.name, 'slug', p.slug, 'image_url', p.image_url,
        'carts', t.n, 'qty', t.q) order by t.n desc, t.q desc, p.name), '[]')
      from (select (i->>'product_id')::uuid as pid, count(distinct c.id) as n, sum((i->>'qty')::int) as q
            from c cross join lateral jsonb_array_elements(c.items) i where c.st = 'abandonne'
            group by 1 order by n desc, q desc limit 10) t
      join public.products p on p.id = t.pid),
    'list', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'created_at', l.created_at, 'updated_at', l.updated_at,
        'status', l.st, 'order_id', l.order_id, 'value', l.value, 'source', l.source, 'campaign', l.campaign, 'device', l.device,
        'country', l.country, 'city', l.city,
        'region', private.region_name(l.country, private.visit_region(l.country, l.region, l.city)),
        'items', (select coalesce(jsonb_agg(i || jsonb_build_object('name', p.name, 'slug', p.slug, 'image_url', p.image_url) order by k), '[]')
                  from jsonb_array_elements(l.items) with ordinality y(i, k)
                  left join public.products p on p.id = (i->>'product_id')::uuid))
        order by l.updated_at desc), '[]')
      from (select * from c order by updated_at desc limit 300) l)
  ) into r;
  return r;
end $$;

-- 9. Historique : copie unique de page_visits et product_views ----------------------------------------------------------------
-- Les tables d'origine sont seulement lues. Rejouable sans doublon (legacy_id). Pas d'IP copiée : visiteur = empreinte du
-- numéro de session. Provenance déduite du référent (même règle que src/lib/source.ts). Robots et visites de développement
-- (référent localhost) écartés. Lieu : la colonne location donne une ville ; on la garde seulement quand le pays est sûr
-- (ville du Sénégal connue, ou ville de centre de données), sinon pas de lieu.
create or replace function private.legacy_source(ref text) returns text
language sql immutable parallel safe set search_path = '' as $$
  with h as (select lower(substring(coalesce(ref, '') from '^[a-zA-Z]+://([^/?#:]+)')) as host)
  select case
    when host is null or host = '' then 'direct'
    when host in ('kapitalstores.com', 'www.kapitalstores.com', 'kapital-stores.shop', 'www.kapital-stores.shop')
      or host ~ '\.vercel\.app$' then 'direct'
    when host ~ '(^|\.)instagram\.com$' then 'instagram'
    when host = 'wa.me' or host = 'l.wl.co' or host ~ '(^|\.)whatsapp\.(com|net)$' then 'whatsapp'
    when host ~ '(^|\.)(facebook\.com|fb\.com|fb\.me)$' then 'facebook'
    when host ~ '(^|\.)tiktok\.com$' then 'tiktok'
    when host ~ '(^|\.)google\.[a-z.]+$' then 'google'
    when host ~ '(^|\.)pinterest\.[a-z.]+$' or host = 'pin.it' then 'pinterest'
    when host = 't.me' or host ~ '(^|\.)telegram\.(org|me)$' then 'telegram'
    when host = 't.co' or host ~ '(^|\.)(x|twitter)\.com$' then 'x'
    else 'other'
  end from h
$$;

create or replace function private.legacy_country(loc text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select case
    when private.sn_region(loc) is not null then 'SN'
    else (select c from unnest(array['US', 'BE', 'NL', 'FI', 'DK']) c where private.dc_city(c, loc) limit 1)
  end
$$;
revoke all on function private.legacy_source(text), private.legacy_country(text) from public, anon, authenticated;

insert into private.events (ts, day, kind, path, product_id, source, device, visitor, country, city, legacy_id)
select pv.created_at, (pv.created_at at time zone 'UTC')::date, 'view',
  left(coalesce(nullif(split_part(pv.page_path, '?', 1), ''), '/'), 200),
  pr.id,
  private.legacy_source(pv.referrer),
  case when pv.user_agent ~* '(Mobi|Android|iPhone|iPad|iPod)' then 'mobile' else 'desktop' end,
  encode(extensions.digest('hist:' || coalesce(nullif(pv.session_id, ''), pv.id::text), 'sha256'), 'hex'),
  private.legacy_country(pv.location),
  case when private.legacy_country(pv.location) is not null then left(pv.location, 80) end,
  pv.id
from public.page_visits pv
left join public.products pr on pr.slug is not null and '/products/' || pr.slug = split_part(pv.page_path, '?', 1)
where pv.created_at is not null
  and left(coalesce(pv.page_path, ''), 1) = '/' and pv.page_path not like '/admin%'
  and coalesce(pv.user_agent, '') <> ''
  and pv.user_agent !~* '(bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|whatsapp)'
  and coalesce(lower(substring(pv.referrer from '^[a-zA-Z]+://([^/?#:]+)')), '') not in ('localhost', '127.0.0.1')
on conflict (legacy_id) do nothing;

-- Vues de fiches produit enregistrées à part (product_views), sauf celles déjà présentes dans page_visits
-- (même session, fiche produit, à moins de 5 s).
insert into private.events (ts, day, kind, path, product_id, source, device, visitor, country, city, legacy_id)
select v.created_at, (v.created_at at time zone 'UTC')::date, 'view',
  left(coalesce('/products/' || pr.slug, '/products'), 200),
  v.product_id,
  coalesce((select private.legacy_source(pv.referrer) from public.page_visits pv
            where pv.session_id = v.session_id order by pv.created_at limit 1), 'direct'),
  case when v.user_agent ~* '(Mobi|Android|iPhone|iPad|iPod)' then 'mobile' else 'desktop' end,
  encode(extensions.digest('hist:' || coalesce(nullif(v.session_id, ''), v.id::text), 'sha256'), 'hex'),
  private.legacy_country(v.location),
  case when private.legacy_country(v.location) is not null then left(v.location, 80) end,
  v.id
from public.product_views v
left join public.products pr on pr.id = v.product_id
where v.created_at is not null and v.product_id is not null
  and coalesce(v.user_agent, '') <> ''
  and v.user_agent !~* '(bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|whatsapp)'
  and not exists (select 1 from public.page_visits pv
                  where pv.session_id = v.session_id and pv.page_path like '/products/%'
                    and abs(extract(epoch from pv.created_at - v.created_at)) < 5)
on conflict (legacy_id) do nothing;

-- 10. Droits ------------------------------------------------------------------------------------------------------------------
-- Rien pour anon ni authenticated : seules les routes Next.js (service_role) appellent ces fonctions.
revoke all on function public.track(jsonb), public.admin_stats(date, date), public.admin_carts(date, date)
  from public, anon, authenticated;
grant execute on function public.track(jsonb), public.admin_stats(date, date), public.admin_carts(date, date) to service_role;
