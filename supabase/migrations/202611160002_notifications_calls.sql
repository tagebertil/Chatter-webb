-- Non-destructive notification preferences, room unread tracking and secure call signaling.
-- Does not change existing messages, users, rooms, or memberships.

alter table public.room_members add column if not exists last_read_at timestamptz;

create table if not exists public.notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  notifications_enabled boolean not null default true,
  notification_sound boolean not null default true,
  desktop_notifications boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.notification_preferences enable row level security;
revoke all on public.notification_preferences from public,anon,authenticated;
grant select on public.notification_preferences to authenticated;
drop policy if exists notification_preferences_owner_access on public.notification_preferences;
create policy notification_preferences_owner_access on public.notification_preferences for select to authenticated
  using (user_id=auth.uid());

create table if not exists public.call_sessions (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id) on delete cascade,
  room_id uuid references public.chat_rooms(id) on delete cascade,
  media_mode text not null check (media_mode in ('audio','video')),
  status text not null default 'active' check (status in ('active','ended')),
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create index if not exists call_sessions_room_active_idx on public.call_sessions(room_id,status) where room_id is not null;
create index if not exists call_sessions_creator_time_idx on public.call_sessions(created_by,created_at desc);
create table if not exists public.call_participants (
  call_id uuid not null references public.call_sessions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('invited','accepted','declined','left')),
  joined_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (call_id,user_id)
);
create index if not exists call_participants_user_status_idx on public.call_participants(user_id,status,updated_at desc);
create table if not exists public.call_signals (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references public.call_sessions(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid references public.profiles(id) on delete cascade,
  signal_type text not null check(signal_type in ('offer','answer','ice-candidate')),
  payload jsonb not null,
  created_at timestamptz not null default now(),
  check (pg_column_size(payload) <= 49152)
);
create index if not exists call_signals_call_time_idx on public.call_signals(call_id,created_at);
create index if not exists call_signals_sender_time_idx on public.call_signals(call_id,sender_id,created_at desc);

create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  p256dh text not null,
  auth_secret text not null,
  created_at timestamptz not null default now(),
  check (char_length(endpoint) between 12 and 2048),
  check (char_length(p256dh) between 16 and 256),
  check (char_length(auth_secret) between 8 and 128)
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions(user_id);

alter table public.call_sessions enable row level security;
alter table public.call_participants enable row level security;
alter table public.call_signals enable row level security;
alter table public.push_subscriptions enable row level security;
revoke all on public.call_sessions,public.call_participants,public.call_signals,public.push_subscriptions from public,anon,authenticated;
grant select on public.call_sessions,public.call_participants,public.call_signals to authenticated;
grant insert,delete on public.push_subscriptions to authenticated;
drop policy if exists push_subscriptions_owner_access on public.push_subscriptions;
create policy push_subscriptions_owner_access on public.push_subscriptions for all to authenticated
  using (user_id=auth.uid()) with check(user_id=auth.uid());
create policy push_subscriptions_active_gate on public.push_subscriptions as restrictive for all to authenticated
  using (public.is_account_active()) with check (public.is_account_active());
create or replace function public.is_call_participant(target_call uuid)
returns boolean language sql stable security definer set search_path=''
as $$ select auth.uid() is not null and public.is_account_active() and exists(
  select 1 from public.call_participants p where p.call_id=target_call and p.user_id=auth.uid()
); $$;
revoke all on function public.is_call_participant(uuid) from public,anon;
grant execute on function public.is_call_participant(uuid) to authenticated;
drop policy if exists call_sessions_member_read on public.call_sessions;
create policy call_sessions_member_read on public.call_sessions for select to authenticated
  using (public.is_call_participant(id));
drop policy if exists call_participants_member_read on public.call_participants;
create policy call_participants_member_read on public.call_participants for select to authenticated
  using (user_id=auth.uid() or public.is_call_participant(call_id));
drop policy if exists call_signals_recipient_read on public.call_signals;
create policy call_signals_recipient_read on public.call_signals for select to authenticated
  using ((recipient_id=auth.uid() or recipient_id is null) and public.is_call_participant(call_id)
    and exists(select 1 from public.call_participants p where p.call_id=call_signals.call_id and p.user_id=auth.uid() and p.status='accepted'));

create or replace function public.save_notification_preferences(enabled boolean, sound boolean, desktop boolean)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if auth.uid() is null or not public.is_account_active() then raise exception 'Not authorized'; end if;
  insert into public.notification_preferences(user_id,notifications_enabled,notification_sound,desktop_notifications,updated_at)
    values(auth.uid(),enabled,sound,desktop,now())
    on conflict(user_id) do update set notifications_enabled=excluded.notifications_enabled,
      notification_sound=excluded.notification_sound,desktop_notifications=excluded.desktop_notifications,updated_at=now();
end; $$;
revoke all on function public.save_notification_preferences(boolean,boolean,boolean) from public,anon;
grant execute on function public.save_notification_preferences(boolean,boolean,boolean) to authenticated;

create or replace function public.save_push_subscription(subscription_endpoint text, key_p256dh text, key_auth text)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if auth.uid() is null or not public.is_account_active() then raise exception 'Not authorized'; end if;
  if subscription_endpoint !~ '^https://' or char_length(subscription_endpoint) not between 12 and 2048
    or char_length(key_p256dh) not between 16 and 256 or char_length(key_auth) not between 8 and 128 then
    raise exception 'Invalid push subscription';
  end if;
  insert into public.push_subscriptions(endpoint,user_id,p256dh,auth_secret)
    values(subscription_endpoint,auth.uid(),key_p256dh,key_auth)
    on conflict(endpoint) do update set p256dh=excluded.p256dh,auth_secret=excluded.auth_secret,created_at=now()
      where public.push_subscriptions.user_id=auth.uid();
  if not found then raise exception 'Push endpoint is already assigned'; end if;
end; $$;
revoke all on function public.save_push_subscription(text,text,text) from public,anon;
grant execute on function public.save_push_subscription(text,text,text) to authenticated;

create or replace function public.remove_push_subscription(subscription_endpoint text)
returns void language plpgsql security definer set search_path=''
as $$ begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  delete from public.push_subscriptions where endpoint=subscription_endpoint and user_id=auth.uid();
end; $$;
revoke all on function public.remove_push_subscription(text) from public,anon;
grant execute on function public.remove_push_subscription(text) to authenticated;

create or replace function public.mark_room_read(target_room uuid) returns void
language plpgsql security definer set search_path=''
as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  update public.room_members set last_read_at=now() where room_id=target_room and user_id=auth.uid();
end; $$;
revoke all on function public.mark_room_read(uuid) from public,anon;
grant execute on function public.mark_room_read(uuid) to authenticated;

create or replace function public.get_room_unread_counts()
returns table(room_id uuid, unread_count bigint) language sql stable security definer set search_path=''
as $$
  select rm.room_id,count(m.id)::bigint
  from public.room_members rm
  left join public.messages m on m.room_id=rm.room_id and m.sender_id<>auth.uid()
    and m.created_at>coalesce(rm.last_read_at,rm.joined_at)
  where rm.user_id=auth.uid()
  group by rm.room_id;
$$;
revoke all on function public.get_room_unread_counts() from public,anon;
grant execute on function public.get_room_unread_counts() to authenticated;

create or replace function public.create_direct_call(target_user uuid, with_video boolean default false)
returns uuid language plpgsql security definer set search_path=''
as $$
declare me uuid:=auth.uid(); new_call uuid;
begin
  if me is null or not public.is_account_active() then raise exception 'Active account required'; end if;
  if target_user is null or target_user=me then raise exception 'Invalid call recipient'; end if;
  if (select count(*) from public.call_sessions where created_by=me and created_at>now()-interval '10 minutes') >= 12 then
    raise exception 'För många samtalsförsök. Vänta några minuter och försök igen.';
  end if;
  if not exists(select 1 from public.profiles where id=target_user and account_status='active') then raise exception 'User is unavailable'; end if;
  if public.is_blocked(me,target_user) or public.is_blocked(target_user,me) then raise exception 'User is unavailable'; end if;
  insert into public.call_sessions(created_by,media_mode) values(me,case when with_video then 'video' else 'audio' end) returning id into new_call;
  insert into public.call_participants(call_id,user_id,status,joined_at) values(new_call,me,'accepted',now());
  insert into public.call_participants(call_id,user_id,status) values(new_call,target_user,'invited');
  return new_call;
end; $$;
revoke all on function public.create_direct_call(uuid,boolean) from public,anon;
grant execute on function public.create_direct_call(uuid,boolean) to authenticated;

create or replace function public.create_room_call(target_room uuid, with_video boolean default false)
returns uuid language plpgsql security definer set search_path=''
as $$
declare me uuid:=auth.uid(); new_call uuid;
begin
  if me is null or not public.is_account_active() then raise exception 'Active account required'; end if;
  if not exists(select 1 from public.room_members where room_id=target_room and user_id=me) then raise exception 'Join the room before starting a call'; end if;
  if (select count(*) from public.call_sessions where created_by=me and room_id is not null and created_at>now()-interval '10 minutes') >= 6 then
    raise exception 'För många gruppsamtalsförsök. Vänta några minuter och försök igen.';
  end if;
  if (select count(*) from public.room_members rm join public.profiles p on p.id=rm.user_id and p.account_status='active' where rm.room_id=target_room) > 8 then
    raise exception 'Gruppsamtal stöder just nu högst 8 aktiva rumdeltagare.';
  end if;
  insert into public.call_sessions(created_by,room_id,media_mode) values(me,target_room,case when with_video then 'video' else 'audio' end) returning id into new_call;
  insert into public.call_participants(call_id,user_id,status,joined_at)
    select new_call,rm.user_id,case when rm.user_id=me then 'accepted' else 'invited' end,
      case when rm.user_id=me then now() else null end
    from public.room_members rm join public.profiles p on p.id=rm.user_id and p.account_status='active'
    where rm.room_id=target_room;
  return new_call;
end; $$;
revoke all on function public.create_room_call(uuid,boolean) from public,anon;
grant execute on function public.create_room_call(uuid,boolean) to authenticated;

create or replace function public.respond_to_call(target_call uuid, accept_call boolean)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if auth.uid() is null or not public.is_account_active() then raise exception 'Active account required'; end if;
  update public.call_participants p set status=case when accept_call then 'accepted' else 'declined' end,
    joined_at=case when accept_call then now() else p.joined_at end,updated_at=now()
  where p.call_id=target_call and p.user_id=auth.uid() and p.status='invited'
    and exists(select 1 from public.call_sessions c where c.id=target_call and c.status='active'
      and (c.room_id is not null or c.created_at>now()-interval '2 minutes'));
  if not found then raise exception 'Call invitation is unavailable'; end if;
end; $$;
revoke all on function public.respond_to_call(uuid,boolean) from public,anon;
grant execute on function public.respond_to_call(uuid,boolean) to authenticated;

create or replace function public.join_call(target_call uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare room uuid;
begin
  if auth.uid() is null or not public.is_account_active() then raise exception 'Active account required'; end if;
  select room_id into room from public.call_sessions where id=target_call and status='active';
  if not found then raise exception 'Call is unavailable'; end if;
  if room is not null and exists(select 1 from public.room_members where room_id=room and user_id=auth.uid()) then
    insert into public.call_participants(call_id,user_id,status,joined_at)
    values(target_call,auth.uid(),'accepted',now())
    on conflict(call_id,user_id) do update set status='accepted',joined_at=now(),updated_at=now()
      where public.call_participants.status in ('invited','left');
  elsif exists(select 1 from public.call_participants where call_id=target_call and user_id=auth.uid() and status='invited') then
    update public.call_participants set status='accepted',joined_at=now(),updated_at=now()
      where call_id=target_call and user_id=auth.uid();
  else raise exception 'Not invited to this call'; end if;
end; $$;
revoke all on function public.join_call(uuid) from public,anon;
grant execute on function public.join_call(uuid) to authenticated;

create or replace function public.leave_call(target_call uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  if not exists(select 1 from public.call_participants where call_id=target_call and user_id=auth.uid()) then raise exception 'Not a call participant'; end if;
  update public.call_participants set status='left',updated_at=now()
    where call_id=target_call and user_id=auth.uid() and status in ('accepted','invited');
  if exists(select 1 from public.call_sessions where id=target_call and created_by=auth.uid()) then
    update public.call_participants set status='left',updated_at=now()
      where call_id=target_call and user_id=auth.uid() and status='invited';
  end if;
  if not exists(select 1 from public.call_participants where call_id=target_call and status='accepted') then
    update public.call_sessions set status='ended',ended_at=now() where id=target_call and status='active';
    delete from public.call_signals where call_id=target_call;
  end if;
end; $$;
revoke all on function public.leave_call(uuid) from public,anon;
grant execute on function public.leave_call(uuid) to authenticated;

create or replace function public.send_call_signal(target_call uuid,target_user uuid,kind text,data jsonb)
returns void language plpgsql security definer set search_path=''
as $$
declare me uuid:=auth.uid();
begin
  if me is null or not public.is_account_active() then raise exception 'Active account required'; end if;
  if kind not in ('offer','answer','ice-candidate') or data is null or pg_column_size(data)>49152 then raise exception 'Invalid call signal'; end if;
  if not exists(select 1 from public.call_sessions where id=target_call and status='active') then raise exception 'Call is not active'; end if;
  if not exists(select 1 from public.call_participants where call_id=target_call and user_id=me and status='accepted') then raise exception 'Not an active call participant'; end if;
  if (select count(*) from public.call_signals where call_id=target_call and sender_id=me and created_at>now()-interval '10 seconds') >= 150 then
    raise exception 'Call signaling rate limit reached';
  end if;
  if target_user is null then
    if (select room_id from public.call_sessions where id=target_call) is null then raise exception 'Recipient required'; end if;
  elsif not exists(select 1 from public.call_participants where call_id=target_call and user_id=target_user and status='accepted') then
    raise exception 'Recipient is not an active participant'; end if;
  insert into public.call_signals(call_id,sender_id,recipient_id,signal_type,payload) values(target_call,me,target_user,kind,data);
end; $$;
revoke all on function public.send_call_signal(uuid,uuid,text,jsonb) from public,anon;
grant execute on function public.send_call_signal(uuid,uuid,text,jsonb) to authenticated;

do $$
begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='call_participants') then
    alter publication supabase_realtime add table public.call_participants;
  end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='call_signals') then
    alter publication supabase_realtime add table public.call_signals;
  end if;
end $$;
