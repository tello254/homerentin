-- Rental properties (compounds) and room grouping
-- Rooms remain standalone when property_id is null.

create table if not exists public.properties (
  id uuid primary key default gen_random_uuid(),
  public_slug text unique not null,
  user_phone text not null,
  name text not null,
  description text not null default '',
  location text not null default '',
  distance_from_campus text not null default '',
  time_from_campus text not null default '',
  rules text not null default '',
  rules_pending text,
  shared_images jsonb not null default '[]'::jsonb,
  shared_images_pending jsonb,
  verification boolean not null default false,
  pending_review boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists properties_user_phone_idx on public.properties (user_phone);
create index if not exists properties_verification_idx on public.properties (verification);

alter table public.rooms
  add column if not exists property_id uuid references public.properties (id) on delete set null;

alter table public.rooms
  add column if not exists listing_source text not null default 'independent';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'rooms_listing_source_check'
  ) then
    alter table public.rooms
      add constraint rooms_listing_source_check
      check (listing_source in ('landlord', 'hustler', 'independent'));
  end if;
end $$;

create index if not exists rooms_property_id_idx on public.rooms (property_id);
create index if not exists rooms_listing_source_idx on public.rooms (listing_source);

create or replace function public.touch_properties_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists properties_touch_updated_at on public.properties;
create trigger properties_touch_updated_at
  before update on public.properties
  for each row
  execute function public.touch_properties_updated_at();
