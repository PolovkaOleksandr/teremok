-- Run in the SQL Editor of a new Supabase project.
begin;
create table if not exists public.club_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.club_admins enable row level security;
revoke all on public.club_admins from anon, authenticated;
create or replace function public.is_club_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.club_admins where user_id = auth.uid()) $$;
revoke all on function public.is_club_admin() from public;
grant execute on function public.is_club_admin() to authenticated;

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  nickname text not null default '' check (char_length(nickname)<=40),
  position text not null default '' check (char_length(position)<=50),
  shirt_number integer check (shirt_number between 1 and 99),
  bio text not null default '' check (char_length(bio)<=1000),
  photo_path text check (photo_path ~ '^[0-9a-f-]+\.(jpg|png|webp)$'),
  created_at timestamptz not null default now()
);
create unique index if not exists players_name_unique on public.players (lower(trim(name)));
create table if not exists public.club_news (
  id uuid primary key default gen_random_uuid(),
  title text not null check(char_length(trim(title)) between 1 and 150),
  body text not null check(char_length(trim(body)) between 1 and 10000),
  created_at timestamptz not null default now()
);
alter table public.players enable row level security;
alter table public.club_news enable row level security;
grant select on public.players,public.club_news to anon,authenticated;
grant insert,update,delete on public.players,public.club_news to authenticated;
drop policy if exists "Public player read" on public.players;
create policy "Public player read" on public.players for select to anon,authenticated using (true);
drop policy if exists "Admin player write" on public.players;
create policy "Admin player write" on public.players for all to authenticated using (public.is_club_admin()) with check (public.is_club_admin());
drop policy if exists "Public news read" on public.club_news;
create policy "Public news read" on public.club_news for select to anon,authenticated using (true);
drop policy if exists "Admin news write" on public.club_news;
create policy "Admin news write" on public.club_news for all to authenticated using (public.is_club_admin()) with check (public.is_club_admin());

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('player-photos','player-photos',true,2097152,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=true,file_size_limit=2097152,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "Admin player photo select" on storage.objects;
create policy "Admin player photo select" on storage.objects for select to authenticated using (bucket_id='player-photos' and public.is_club_admin());
drop policy if exists "Admin player photo upload" on storage.objects;
create policy "Admin player photo upload" on storage.objects for insert to authenticated with check (bucket_id='player-photos' and public.is_club_admin());
drop policy if exists "Admin player photo delete" on storage.objects;
create policy "Admin player photo delete" on storage.objects for delete to authenticated using (bucket_id='player-photos' and public.is_club_admin());
commit;

-- AFTER creating the administrator in Authentication > Users, run separately:
-- insert into public.club_admins (user_id) values ('REPLACE_WITH_AUTH_USER_UUID') on conflict do nothing;
