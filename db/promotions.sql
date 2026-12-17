-- Promotions : dates respectées, prix arrondis au franc, même règle pour afficher et pour facturer.
-- Revue du 17 déc. 2026 (docs/plans/visites-utm-paniers-video.md, « Promotions »). Choix de Khalidou : une promo hors de ses
-- dates (programmée ou terminée) n'est ni montrée ni facturée ; rien n'est éteint automatiquement en base.
-- PRÉREQUIS : db/visites-campagnes-paniers.sql (Lots 1–2) déjà appliqué (ce fichier remplace create_order et cart_save).
-- Rejouable : create or replace, contrainte ajoutée seulement si absente. Aucune donnée modifiée, aucune contrainte retirée.

-- 1. Règle « prix payé maintenant » (copie exacte de src/lib/promo.ts) ------------------------------------------------------
--    promo coupée                                    → price
--    promo en cours (1–99 %, old_price > price, début passé ou vide, fin à venir ou vide) → price (remisé)
--    promo activée mais programmée, terminée ou incomplète → prix normal (old_price s'il est > 0, sinon price)
create or replace function public.effective_price(p public.products) returns numeric
language sql stable set search_path = '' as $$
  select case
    when p.promotion_active is not true then p.price
    when p.promotion_percentage between 1 and 99 and p.old_price > p.price
         and (p.promotion_start_date is null or p.promotion_start_date <= now())
         and (p.promotion_end_date is null or p.promotion_end_date > now()) then p.price
    when p.old_price > 0 then p.old_price
    else p.price
  end
$$;
revoke all on function public.effective_price(public.products) from public, anon, authenticated;
grant execute on function public.effective_price(public.products) to service_role;

-- 2. Déclencheur : même logique qu'avant, plus l'arrondi au franc (le F CFA n'a pas de centimes) ------------------------------
--    - promo activée sans old_price : old_price = price (prix normal) ;
--    - promo activée avec un pourcentage : price = round(old_price × (1 − %)). L'admin envoie old_price = prix normal saisi,
--      ce qui permet de changer le prix normal pendant une promo ;
--    - promo coupée : price = prix normal, champs de promo vidés.
create or replace function public.calculate_promotion_price() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.promotion_active = true and new.old_price is null then
    new.old_price := new.price;
  end if;
  if new.promotion_active = true and new.promotion_percentage is not null and new.old_price is not null then
    new.price := round(new.old_price * (1 - new.promotion_percentage / 100.0));
  end if;
  if tg_op = 'UPDATE' and new.promotion_active = false and old.promotion_active = true then
    new.price := coalesce(new.old_price, new.price);
    new.old_price := null;
    new.promotion_percentage := null;
    new.promotion_start_date := null;
    new.promotion_end_date := null;
  end if;
  return new;
end $$;

-- 3. Pourcentage d'une promo active : 1 à 99 (100 % donnerait un produit gratuit). Les données actuelles le respectent.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'check_promotion_percentage_active'
                 and conrelid = 'public.products'::regclass) then
    alter table public.products add constraint check_promotion_percentage_active
      check (promotion_active is not true or promotion_percentage between 1 and 99);
  end if;
end $$;

-- 4. Paniers : valeur au prix payé maintenant -----------------------------------------------------------------------------------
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
    select x.id, public.effective_price(x) as price into pr from public.products x
      where x.id = (it->>'product_id')::uuid and x."isActive" is true and public.effective_price(x) > 0;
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

-- 5. create_order : copie de db/visites-campagnes-paniers.sql, prix = public.effective_price(produit) ---------------------------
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
  v_src      text;
  v_cmp      text;
  v_cart     uuid;
begin
  if v_items is null or jsonb_typeof(v_items) <> 'array'
     or jsonb_array_length(v_items) not between 1 and 30 then
    raise exception 'INVALID_ITEMS';
  end if;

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
  ),
  pp as (
    select r.*, pr.id as found_id, pr.name, pr.image_url, pr."isActive" as active,
           case when pr.id is not null then public.effective_price(pr) end as unit
    from req as r
    left join public.products as pr on pr.id = r.product_id
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'product_id', pp.product_id,
      'name',       pp.name,
      'image_url',  pp.image_url,
      'quantity',   pp.quantity,
      'price',      pp.unit
    ) order by pp.product_id), '[]'::jsonb),
    sum(pp.unit * pp.quantity),
    string_agg(pp.product_id::text, ',') filter (
      where pp.found_id is null or pp.active is not true or pp.unit is null or pp.unit <= 0
    ),
    bool_or(not pp.lines_ok or pp.quantity > 50)
  into v_lines, v_total, v_bad, v_bad_qty
  from pp;

  if v_bad_qty then
    raise exception 'INVALID_QUANTITY';
  end if;
  if v_bad is not null then
    raise exception 'PRODUCT_UNAVAILABLE' using detail = v_bad;
  end if;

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
