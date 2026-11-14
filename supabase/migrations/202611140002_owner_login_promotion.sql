-- Safe follow-up for projects that already applied 202611140001.
-- A verified login can promote the existing reserved Carl account once; no UI token is needed.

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

create or replace function public.bootstrap_owner_role(target_user uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Not authorized'; end if;
  perform pg_advisory_xact_lock(hashtext('chatter_owner_role_bootstrap'));
  if exists(select 1 from public.account_roles where role='OWNER') then raise exception 'Owner already initialized'; end if;
  if not exists(select 1 from public.profiles where id=target_user and lower(username)='carl' and account_status='active') then raise exception 'Owner account must be an active Carl profile'; end if;
  update public.account_roles set role='OWNER',assigned_by=null,created_at=now()
    where user_id=target_user and role='USER';
  if not found then raise exception 'Account cannot be promoted to owner'; end if;
end; $$;
revoke all on function public.bootstrap_owner_role(uuid) from public, anon, authenticated;
grant execute on function public.bootstrap_owner_role(uuid) to service_role;
