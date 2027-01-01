-- Extend existing publications without removing any old rows.
alter table public.club_news
  add column if not exists category text not null default 'news' check (category in ('news','achievements')),
  add column if not exists event_date date,
  add column if not exists photo_paths text[] not null default '{}'::text[]
    check (cardinality(photo_paths) <= 4 and array_position(photo_paths, null) is null
      and array_to_string(photo_paths, ',') ~ '^([0-9a-f-]+\.(jpg|png|webp)(,[0-9a-f-]+\.(jpg|png|webp))*)?$');

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('publication-photos','publication-photos',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "Admin publication photo select" on storage.objects
for select to authenticated using (bucket_id='publication-photos' and public.is_club_admin());
create policy "Admin publication photo upload" on storage.objects
for insert to authenticated with check (bucket_id='publication-photos' and public.is_club_admin());
create policy "Admin publication photo delete" on storage.objects
for delete to authenticated using (bucket_id='publication-photos' and public.is_club_admin());

-- Only an existing club administrator can grant this site's role to a verified account.
-- Keep the privileged implementation outside the exposed public schema.
create schema if not exists club_private;
revoke all on schema club_private from public, anon;
grant usage on schema club_private to authenticated;

create or replace function club_private.grant_club_admin(target_email text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare target_id uuid;
begin
  if auth.uid() is null or not public.is_club_admin() then
    raise exception 'Недостатньо прав' using errcode='42501';
  end if;
  select u.id into target_id from auth.users u
    where lower(u.email)=lower(trim(target_email))
      and u.email_confirmed_at is not null and u.deleted_at is null
      and not coalesce(u.is_anonymous,false)
    limit 1;
  if target_id is null then
    raise exception 'Акаунт не знайдено або пошту ще не підтверджено';
  end if;
  insert into public.club_admins(user_id) values(target_id) on conflict do nothing;
  return true;
end;
$$;
revoke all on function club_private.grant_club_admin(text) from public, anon;
grant execute on function club_private.grant_club_admin(text) to authenticated;

create or replace function public.grant_club_admin(target_email text)
returns boolean language sql security invoker set search_path = ''
as $$ select club_private.grant_club_admin(target_email) $$;
revoke all on function public.grant_club_admin(text) from public, anon;
grant execute on function public.grant_club_admin(text) to authenticated;
