-- État « avant » reconstitué à partir du code et du constat du 17 déc. 2026.
-- À remplacer par les colonnes et politiques réelles quand Khalidou aura lancé la requête de vérification.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
set search_path = public, extensions;

create table public.profiles (
  id uuid primary key,              -- pas de valeur par défaut, comme en prod
  email text, full_name text not null, avatar_url text, is_admin boolean default false,
  google_id text unique, created_at timestamptz default now(), updated_at timestamptz default now()
);
create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null, price numeric not null, old_price numeric,
  image_url text, "isActive" boolean default false, inventory int default 0, stock int, slug text
);
create table public.page_visits (
  id uuid primary key default gen_random_uuid(), page_path text, user_id uuid, session_id text, ip_address text,
  user_agent text, referrer text, created_at timestamptz default now(), location text
);
create table public.product_views (
  id uuid primary key default gen_random_uuid(), product_id uuid, user_id uuid, session_id text, ip_address text,
  user_agent text, created_at timestamptz default now(), location text
);
alter table public.page_visits enable row level security;
create policy "Allow tracking page visits" on public.page_visits for insert with check (true);
create policy "Users can view their own page visits" on public.page_visits for select using ((auth.uid() = user_id) or (user_id is null));
alter table public.product_views enable row level security;
create policy "Allow tracking product views" on public.product_views for insert with check (true);
create policy "Users can view their own product views" on public.product_views for select using ((auth.uid() = user_id) or (user_id is null));
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  status text default 'pending', total numeric not null,
  user_id uuid references public.profiles(id),
  shipping_address jsonb not null, "userGeolocation" text,
  payment_status text, payment_method text, wave_checkout_id text, updated_at timestamptz
);
create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete cascade,
  product_id uuid references public.products(id),
  quantity int not null, price numeric not null
);
create table public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text unique, status text, source text, subscribed_at timestamptz
);
create table public.supplier_orders (id uuid primary key default gen_random_uuid(), note text);
create table public.deliveries (id uuid primary key default gen_random_uuid(), note text);
create table public.shipping_agencies (id uuid primary key default gen_random_uuid(), name text);
create table public.payments (id uuid primary key default gen_random_uuid(), amount numeric);
create table public.supplier_order_items (id uuid primary key default gen_random_uuid(), supplier_order_id uuid);
create table public.supplier_product (id uuid primary key default gen_random_uuid(), name text);

-- Politiques ouvertes constatées le 17 déc.
alter table public.orders enable row level security;
create policy "Admins can view all orders" on public.orders for select using (true);
create policy "OrderUpdate" on public.orders for update using (true) with check (true);
create policy "Anyone can create orders" on public.orders for insert with check (true);

alter table public.order_items enable row level security;
create policy "order_items select" on public.order_items for select using (true);
create policy "order_items delete" on public.order_items for delete using (true);
create policy "order_items insert" on public.order_items for insert with check (true);

alter table public.newsletter_subscribers enable row level security;
create policy "nl select" on public.newsletter_subscribers for select using (true);
create policy "nl update" on public.newsletter_subscribers for update using (true);
create policy "nl delete" on public.newsletter_subscribers for delete using (true);
create policy "nl insert" on public.newsletter_subscribers for insert with check (true);
-- supplier_* : RLS désactivé.

alter table public.profiles enable row level security;
create policy "Enable read access for all users" on public.profiles for select using (true);
create policy "Enable update for users based on id" on public.profiles for update using (true);
create policy "Enable delete for users based on id" on public.profiles for delete using (true);
create policy "Enable insert for all users" on public.profiles for insert with check (true);

alter table public.deliveries enable row level security;
create policy "All perm" on public.deliveries using (true) with check (true);
alter table public.shipping_agencies enable row level security;
create policy "ALL PERMISSIONS" on public.shipping_agencies using (true) with check (true);
alter table public.payments enable row level security;
create policy "ReadPayments" on public.payments for select using (true);
create policy "Update Payment" on public.payments for update using (true) with check (true);

-- Fonctions SECURITY DEFINER ouvertes, comme en prod
create function public.create_guest_order(p_total numeric) returns numeric
  language sql security definer as $$ select p_total $$;
create function public.toggle_admin(target_user_id uuid, new_status boolean) returns boolean
  language plpgsql security definer as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and is_admin) then raise exception 'not admin'; end if;
  update public.profiles set is_admin = new_status where id = target_user_id; return true;
end $$;

-- Données factices
insert into public.products (id, name, price, old_price, "isActive", slug) values
  ('11111111-1111-1111-1111-111111111111', 'Écouteurs', 15000, null, true, 'ecouteurs'),
  ('22222222-2222-2222-2222-222222222222', 'Montre', 25000, 30000, true, 'montre'),
  ('33333333-3333-3333-3333-333333333333', 'Ancien produit', 9000, null, false, 'ancien'),
  ('44444444-4444-4444-4444-444444444444', 'Produit sans statut', 9000, null, null, null);
insert into public.orders (id, total, shipping_address) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 15000, '{"name":"Client existant","phone":"770000000","email":"client@example.com"}');
insert into public.order_items (order_id, product_id, quantity, price) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 1, 15000);
insert into public.newsletter_subscribers (email) values ('abonne@example.com');
insert into public.supplier_orders (note) values ('commande fournisseur');
insert into public.profiles (id, email, full_name, is_admin) values
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'client@example.com', 'Client', false);
insert into public.deliveries (note) values ('livraison');

-- Historique de suivi (page_visits / product_views), comme en prod
insert into public.page_visits (id, page_path, session_id, ip_address, user_agent, referrer, created_at, location) values
  ('a0000000-0000-0000-0000-000000000001', '/', 's1', '41.82.0.1', 'Mozilla/5.0 (iPhone)', 'https://l.instagram.com/', '2025-08-01 10:00+00', 'Dakar'),
  ('a0000000-0000-0000-0000-000000000002', '/products/montre', 's1', '41.82.0.1', 'Mozilla/5.0 (iPhone)', 'https://kapitalstores.com/', '2025-08-01 10:01+00', 'Dakar'),
  ('a0000000-0000-0000-0000-000000000003', '/', 's2', '1.2.3.4', 'Googlebot/2.1', '', '2025-08-01 11:00+00', 'Mountain View'),
  ('a0000000-0000-0000-0000-000000000004', '/', 's3', '127.0.0.1', 'Mozilla/5.0 (X11)', 'http://localhost:3000/', '2025-08-02 09:00+00', 'unknown'),
  ('a0000000-0000-0000-0000-000000000005', '/categories', 's4', '34.1.1.1', 'Mozilla/5.0 (X11)', '', '2025-08-03 09:00+00', 'The Dalles'),
  ('a0000000-0000-0000-0000-000000000006', '/', 's5', '41.82.0.9', 'Mozilla/5.0 (Android)', 'https://l.wl.co/', '2025-08-03 12:00+00', 'Madrid');
insert into public.product_views (id, product_id, session_id, user_agent, created_at, location) values
  ('b0000000-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 's1', 'Mozilla/5.0 (iPhone)', '2025-08-01 10:01:02+00', 'Dakar'),
  ('b0000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 's5', 'Mozilla/5.0 (Android)', '2025-08-03 12:05+00', 'Madrid');
