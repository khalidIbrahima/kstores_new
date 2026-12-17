-- Lot 0 — sécurité des commandes, étape 1 sur 2 : création de commande côté serveur.
--
-- À appliquer AVANT la mise en ligne du code qui appelle create_order (/api/orders).
-- Purement additif : ne modifie ni ne supprime aucune donnée, ne change aucune politique.
-- Rejouable : peut être lancé plusieurs fois.
--
-- create_order(p) insère la commande et ses lignes dans la même transaction.
-- Les prix viennent de products.price ; tout prix envoyé par le navigateur est ignoré
-- (il n'est même pas lu). Seul service_role (les routes Next.js) peut l'exécuter.
--
-- Entrée p (jsonb) :
--   {
--     "user_id": "<uuid profiles.id>" | null,
--     "shipping_address": { "name": "...", "phone": "...", "email": "...", "address": "..." },
--     "geo": { "latitude": 14.7, "longitude": -17.4 } | null,
--     "items": [ { "product_id": "<uuid>", "quantity": 2 }, ... ]
--   }
-- Sortie : { "id", "total", "items": [ { product_id, name, image_url, quantity, price } ] }
-- Erreurs (message) : INVALID_ITEMS, INVALID_QUANTITY, INVALID_CUSTOMER,
--                     PRODUCT_UNAVAILABLE (detail = ids séparés par des virgules).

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

  insert into public.orders (status, total, user_id, shipping_address, "userGeolocation")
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
    case when jsonb_typeof(p -> 'geo') = 'object' then (p -> 'geo')::text end
  )
  returning id into v_order_id;

  insert into public.order_items (order_id, product_id, quantity, price)
  select v_order_id,
         (l ->> 'product_id')::uuid,
         (l ->> 'quantity')::int,
         (l ->> 'price')::numeric
  from jsonb_array_elements(v_lines) as l;

  return jsonb_build_object('id', v_order_id, 'total', v_total, 'items', v_lines);
end;
$$;

-- Supabase donne par défaut EXECUTE à anon et authenticated sur les fonctions de public : on le retire.
revoke all on function public.create_order(jsonb) from public, anon, authenticated;
grant execute on function public.create_order(jsonb) to service_role;

-- ─── find_orders : suivi de commande ───────────────────────────────────────────
-- Renvoie les commandes dont l'id commence par p_ref (8 caractères ou uuid complet)
-- ET dont le téléphone (9 derniers chiffres) ou l'e-mail correspond à p_contact.
-- Les deux sont exigés : ni un numéro de commande seul, ni un téléphone seul ne suffisent.
-- service_role seulement ; /api/orders/track filtre ensuite les champs renvoyés.
create or replace function public.find_orders(p_ref text, p_contact text)
returns setof public.orders
language sql
stable
security definer
set search_path = ''
as $$
  with q as (
    select lower(btrim(coalesce(p_ref, ''), ' #')) as ref,
           lower(btrim(coalesce(p_contact, ''))) as contact,
           right(regexp_replace(coalesce(p_contact, ''), '\D', '', 'g'), 9) as digits
  )
  select o.*
  from public.orders as o, q
  where (q.ref ~ '^[0-9a-f]{8}$' or q.ref ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    and o.id::text like q.ref || '%'
    and (
      (position('@' in q.contact) > 0 and lower(btrim(o.shipping_address ->> 'email')) = q.contact)
      or (length(q.digits) >= 7
          and right(regexp_replace(coalesce(o.shipping_address ->> 'phone', ''), '\D', '', 'g'), 9) = q.digits)
    )
  order by o.created_at desc
  limit 10
$$;

revoke all on function public.find_orders(text, text) from public, anon, authenticated;
grant execute on function public.find_orders(text, text) to service_role;
