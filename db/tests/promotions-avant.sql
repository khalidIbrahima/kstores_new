-- État de la prod avant db/promotions.sql (relevé le 17 déc. 2026) : colonnes, contraintes et déclencheur des promotions.
alter table public.products
  add column promotion_active boolean default false,
  add column promotion_percentage integer,
  add column promotion_start_date timestamptz,
  add column promotion_end_date timestamptz;
alter table public.products
  add constraint check_promotion_dates check (((promotion_start_date is null) and (promotion_end_date is null))
    or ((promotion_start_date is not null) and (promotion_end_date is not null) and (promotion_start_date < promotion_end_date))),
  add constraint check_promotion_percentage check ((promotion_percentage is null) or ((promotion_percentage >= 0) and (promotion_percentage <= 100))),
  add constraint check_promotion_price check ((promotion_active = false) or ((promotion_active = true) and (old_price is not null) and (old_price > price)));

-- Déclencheur d'origine, recopié de la prod.
create or replace function public.calculate_promotion_price() returns trigger language plpgsql as $$
begin
  if new.promotion_active = true and new.old_price is null then
    new.old_price := new.price;
  end if;
  if new.promotion_percentage is not null and new.old_price is not null then
    new.price := new.old_price * (1 - new.promotion_percentage / 100.0);
  end if;
  if new.promotion_active = false and old.promotion_active = true then
    new.price := new.old_price;
    new.old_price := null;
    new.promotion_percentage := null;
    new.promotion_start_date := null;
    new.promotion_end_date := null;
  end if;
  return new;
end $$;
create trigger trigger_calculate_promotion_price before insert or update on public.products
  for each row execute function public.calculate_promotion_price();
