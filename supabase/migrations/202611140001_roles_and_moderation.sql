-- Non-destructive: adds role/status metadata and policies without changing Auth users,
-- existing profiles, messages, rooms, or memberships.
alter table public.profiles
  add column if not exists account_status text not null default 'active'
    check (account_status in ('active','suspended'));
revoke insert, update on public.profiles from authenticated;
grant update(display_name,bio,avatar_url,updated_at) on public.profiles to authenticated;

create table if not exists public.account_roles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  role text not null check(role in ('OWNER','ADMIN','MODERATOR','USER')),
  assigned_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.account_roles enable row level security;
insert into public.account_roles(user_id,role)
  select id,'USER' from public.profiles on conflict(user_id) do nothing;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=''
as $$
declare profile_username text;
begin
  profile_username := lower(coalesce(nullif(new.raw_user_meta_data->>'username',''),split_part(coalesce(new.email,''),'@',1)));
  if profile_username !~ '^[a-z0-9_]{3,24}$' then raise exception 'Auth user requires a valid CHATTER username'; end if;
  insert into public.profiles(id,username,display_name)
    values(new.id,profile_username,coalesce(nullif(new.raw_user_meta_data->>'display_name',''),profile_username));
  insert into public.account_roles(user_id,role) values(new.id,'USER');
  return new;
end; $$;

create or replace function public.has_any_role(allowed text[])
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.account_roles r join public.profiles p on p.id=r.user_id where r.user_id=auth.uid() and r.role=any(allowed) and p.account_status='active'); $$;
revoke all on function public.has_any_role(text[]) from public, anon;
grant execute on function public.has_any_role(text[]) to authenticated, service_role;

create or replace function public.is_account_active()
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.profiles where id=auth.uid() and account_status='active'); $$;
revoke all on function public.is_account_active() from public, anon;
grant execute on function public.is_account_active() to authenticated, service_role;

create policy account_roles_read_self_or_admin on public.account_roles for select to authenticated
  using(user_id=auth.uid() or public.has_any_role(array['OWNER','ADMIN','MODERATOR']));
revoke all on public.account_roles from anon, authenticated;
grant select on public.account_roles to authenticated;

create or replace function public.bootstrap_owner_role(target_user uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Not authorized'; end if;
  perform pg_advisory_xact_lock(hashtext('chatter_owner_role_bootstrap'));
  if exists(select 1 from public.account_roles where role='OWNER') then raise exception 'Owner already initialized'; end if;
  if not exists(select 1 from public.profiles where id=target_user and lower(username)='carl') then raise exception 'Owner account must use the reserved username'; end if;
  update public.account_roles set role='OWNER',assigned_by=null,created_at=now()
    where user_id=target_user and role='USER';
  if not found then raise exception 'Account cannot be promoted to owner'; end if;
end; $$;
revoke all on function public.bootstrap_owner_role(uuid) from public, anon, authenticated;
grant execute on function public.bootstrap_owner_role(uuid) to service_role;

create or replace function public.set_account_role(target_user uuid, new_role text)
returns void language plpgsql security definer set search_path=''
as $$
declare actor_role text;
begin
  select role into actor_role from public.account_roles where user_id=auth.uid();
  if not public.is_account_active() or actor_role is null or actor_role not in ('OWNER','ADMIN') then raise exception 'Not authorized'; end if;
  if new_role not in ('ADMIN','MODERATOR','USER') then raise exception 'Invalid role'; end if;
  if exists(select 1 from public.account_roles where user_id=target_user and role='OWNER') then raise exception 'Owner role is protected'; end if;
  if actor_role='ADMIN' and new_role not in ('MODERATOR','USER') then raise exception 'Admin cannot assign this role'; end if;
  insert into public.account_roles(user_id,role,assigned_by) values(target_user,new_role,auth.uid())
    on conflict(user_id) do update set role=excluded.role,assigned_by=excluded.assigned_by,created_at=now();
end; $$;
revoke all on function public.set_account_role(uuid,text) from public, anon;
grant execute on function public.set_account_role(uuid,text) to authenticated;

create or replace function public.set_account_status(target_user uuid, new_status text)
returns void language plpgsql security definer set search_path=''
as $$
declare actor_role text;
begin
  select role into actor_role from public.account_roles where user_id=auth.uid();
  if not public.is_account_active() or actor_role is null or actor_role not in ('OWNER','ADMIN') then raise exception 'Not authorized'; end if;
  if new_status not in ('active','suspended') then raise exception 'Invalid status'; end if;
  if exists(select 1 from public.account_roles where user_id=target_user and role='OWNER') then raise exception 'Owner account is protected'; end if;
  update public.profiles set account_status=new_status,updated_at=now() where id=target_user;
end; $$;
revoke all on function public.set_account_status(uuid,text) from public, anon;
grant execute on function public.set_account_status(uuid,text) to authenticated;

create policy reports_moderator_read on public.reports for select to authenticated
  using(public.has_any_role(array['OWNER','ADMIN','MODERATOR']));
create policy reports_moderator_update on public.reports for update to authenticated
  using(public.has_any_role(array['OWNER','ADMIN','MODERATOR']))
  with check(public.has_any_role(array['OWNER','ADMIN','MODERATOR']));
grant update(status) on public.reports to authenticated;

create policy messages_moderator_read on public.messages for select to authenticated
  using(public.has_any_role(array['OWNER','ADMIN','MODERATOR']));
create policy messages_moderator_delete on public.messages for delete to authenticated
  using(public.has_any_role(array['OWNER','ADMIN']));
grant delete on public.messages to authenticated;

create policy rooms_admin_update on public.chat_rooms for update to authenticated
  using(public.has_any_role(array['OWNER','ADMIN']))
  with check(public.has_any_role(array['OWNER','ADMIN']));
create policy rooms_admin_delete on public.chat_rooms for delete to authenticated
  using(public.has_any_role(array['OWNER','ADMIN']));
grant update(name,description) on public.chat_rooms to authenticated;
grant delete on public.chat_rooms to authenticated;

create policy profiles_admin_read_all on public.profiles for select to authenticated
  using(public.has_any_role(array['OWNER','ADMIN','MODERATOR']));
create policy profiles_admin_status_update on public.profiles for update to authenticated
  using(public.has_any_role(array['OWNER','ADMIN']))
  with check(public.has_any_role(array['OWNER','ADMIN']));

-- Administrative block review and OWNER-managed system settings.
create policy blocks_moderator_read on public.blocked_users for select to authenticated
  using(public.has_any_role(array['OWNER','ADMIN','MODERATOR']));
create policy blocks_admin_delete on public.blocked_users for delete to authenticated
  using(public.has_any_role(array['OWNER','ADMIN']));
grant select,delete on public.blocked_users to authenticated;

create table if not exists public.system_settings (
  key text primary key check(char_length(key) between 1 and 80),
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
alter table public.system_settings enable row level security;
create policy system_settings_owner_all on public.system_settings for all to authenticated
  using(public.has_any_role(array['OWNER']))
  with check(public.has_any_role(array['OWNER']));
grant select,insert,update,delete on public.system_settings to authenticated;
insert into public.system_settings(key,value) values
  ('room_creation_enabled','true'::jsonb)
on conflict(key) do nothing;

create or replace function public.create_chat_room(room_name text, room_description text default '')
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  creator uuid := auth.uid();
  clean_name text := btrim(room_name);
  clean_description text := btrim(coalesce(room_description,''));
  room_slug text;
  new_room_id uuid;
begin
  if creator is null then raise exception 'Du måste logga in för att skapa ett rum.'; end if;
  if exists(select 1 from public.system_settings where key='room_creation_enabled' and value='false'::jsonb) then
    raise exception 'Rumsskapande är tillfälligt avstängt.';
  end if;
  if char_length(clean_name) < 2 or char_length(clean_name) > 50 then raise exception 'Rummets namn måste vara 2–50 tecken.'; end if;
  if char_length(clean_description) > 300 then raise exception 'Beskrivningen får vara högst 300 tecken.'; end if;
  room_slug := lower(regexp_replace(clean_name,'[^a-zA-Z0-9]+','-','g'));
  room_slug := coalesce(nullif(trim(both '-' from room_slug),''),'rum');
  room_slug := left(room_slug,40)||'-'||left(replace(gen_random_uuid()::text,'-',''),8);
  insert into public.chat_rooms(slug,name,description,created_by)
    values(room_slug,clean_name,clean_description,creator) returning id into new_room_id;
  insert into public.room_members(room_id,user_id) values(new_room_id,creator);
  return new_room_id;
end; $$;
revoke all on function public.create_chat_room(text,text) from public, anon;
grant execute on function public.create_chat_room(text,text) to authenticated;

create table if not exists public.username_auth_rate_limits (
  bucket_key text primary key,
  window_started timestamptz not null default now(),
  attempt_count integer not null default 0 check(attempt_count >= 0)
);
alter table public.username_auth_rate_limits enable row level security;
revoke all on public.username_auth_rate_limits from public, anon, authenticated;

create or replace function public.consume_username_signup_limit(p_bucket_key text)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_attempts integer;
begin
  insert into public.username_auth_rate_limits(bucket_key,window_started,attempt_count)
    values(p_bucket_key,now(),1)
  on conflict(bucket_key) do update set
    attempt_count=case when public.username_auth_rate_limits.window_started < now()-interval '1 hour' then 1 else public.username_auth_rate_limits.attempt_count+1 end,
    window_started=case when public.username_auth_rate_limits.window_started < now()-interval '1 hour' then now() else public.username_auth_rate_limits.window_started end
  returning attempt_count into v_attempts;
  if v_attempts % 100 = 0 then
    delete from public.username_auth_rate_limits where window_started < now()-interval '7 days';
  end if;
  return v_attempts <= 6;
end; $$;
revoke all on function public.consume_username_signup_limit(text) from public, anon, authenticated;
grant execute on function public.consume_username_signup_limit(text) to service_role;

do $$
declare t text;
begin
  foreach t in array array['profiles','account_roles','friend_requests','friendships','conversations','conversation_participants','messages','blocked_users','reports','chat_rooms','room_members','system_settings'] loop
    execute format('create policy active_account_gate on public.%I as restrictive for all to authenticated using (public.is_account_active()) with check (public.is_account_active())',t);
  end loop;
end; $$;
