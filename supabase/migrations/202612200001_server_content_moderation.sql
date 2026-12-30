-- Server-side CHATTER content moderation. This migration adds no user-facing
-- roles and never deletes Auth accounts or existing messages.
alter table public.messages
  add column if not exists moderation_removed boolean not null default false;

create table if not exists private.content_moderation_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  message_id uuid references public.messages(id) on delete set null,
  rule_code text not null check (rule_code = 'blocked_language'),
  created_at timestamptz not null default now()
);
alter table private.content_moderation_events enable row level security;
revoke all on private.content_moderation_events from public, anon, authenticated, service_role;

create or replace function private.chatter_normalize_content(input_text text)
returns text
language sql immutable
set search_path = ''
as $$
  select regexp_replace(
    translate(lower(coalesce(input_text, '')), '013457@$', 'oieastas'),
    '[^a-z0-9]+', ' ', 'g'
  );
$$;
revoke all on function private.chatter_normalize_content(text) from public, anon, authenticated, service_role;

create or replace function private.chatter_has_blocked_language(input_text text)
returns boolean
language plpgsql immutable
set search_path = ''
as $$
declare
  token text;
  blocked_tokens constant text[] := array[
    'fuck','fucker','fucking','motherfucker','shit','bullshit','bitch',
    'bastard','cunt','dickhead','asshole','nigger','nigga'
  ];
begin
  foreach token in array regexp_split_to_array(private.chatter_normalize_content(input_text), ' +') loop
    if token = any(blocked_tokens) then return true; end if;
  end loop;
  return false;
end;
$$;
revoke all on function private.chatter_has_blocked_language(text) from public, anon, authenticated, service_role;

create or replace function private.reject_blocked_profile_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.chatter_has_blocked_language(new.username)
     or private.chatter_has_blocked_language(new.display_name) then
    raise exception 'Profile name violates CHATTER content rules' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function private.reject_blocked_profile_name() from public, anon, authenticated, service_role;
drop trigger if exists chatter_reject_blocked_profile_name on public.profiles;
create trigger chatter_reject_blocked_profile_name
before insert or update of username, display_name on public.profiles
for each row execute function private.reject_blocked_profile_name();

create or replace function private.redact_blocked_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.chatter_has_blocked_language(new.body) then
    new.body := '[Meddelandet togs bort av CHATTERs moderering]';
    new.moderation_removed := true;
  else
    new.moderation_removed := false;
  end if;
  return new;
end;
$$;
revoke all on function private.redact_blocked_message() from public, anon, authenticated, service_role;
drop trigger if exists chatter_redact_blocked_message on public.messages;
create trigger chatter_redact_blocked_message
before insert on public.messages
for each row execute function private.redact_blocked_message();

create or replace function private.record_blocked_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare recent_count integer;
begin
  if not new.moderation_removed then return new; end if;
  insert into private.content_moderation_events(user_id, message_id, rule_code)
    values(new.sender_id, new.id, 'blocked_language');
  select count(*) into recent_count
    from private.content_moderation_events
    where user_id = new.sender_id and created_at > now() - interval '24 hours';
  if recent_count >= 3 then
    update public.profiles
      set account_status = 'suspended', updated_at = now()
      where id = new.sender_id and account_status = 'active';
  end if;
  return new;
end;
$$;
revoke all on function private.record_blocked_message() from public, anon, authenticated, service_role;
drop trigger if exists chatter_record_blocked_message on public.messages;
create trigger chatter_record_blocked_message
after insert on public.messages
for each row execute function private.record_blocked_message();

create index if not exists content_moderation_events_user_recent_idx
  on private.content_moderation_events(user_id, created_at desc);
