-- Calendrier Câlin : tables et stockage
create table if not exists public.calendars (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table if not exists public.reactions (
  id bigserial primary key,
  calendar_id uuid not null references public.calendars(id) on delete cascade,
  day int not null check (day between 1 and 24),
  emoji text not null default '',
  text text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists reactions_calendar_idx on public.reactions(calendar_id, day);
-- Aucun accès public : seul le serveur (clé service) lit et écrit.
alter table public.calendars enable row level security;
alter table public.reactions enable row level security;
insert into storage.buckets (id, name, public, file_size_limit)
values ('media', 'media', false, 52428800)
on conflict (id) do nothing;
