-- Security definer RPCs must enforce the same active-account rule as RLS.
-- Suspended users can retain a valid JWT until it expires, so RLS alone is
-- insufficient for mutations performed by SECURITY DEFINER functions.

create or replace function public.start_direct_conversation(other_user uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare me uuid := auth.uid(); convo uuid;
begin
  if me is null or not public.is_account_active() or other_user is null or other_user = me then
    raise exception 'Active account required';
  end if;
  if exists(select 1 from public.blocked_users where (blocker_id=me and blocked_id=other_user) or (blocker_id=other_user and blocked_id=me)) then raise exception 'Conversation unavailable'; end if;
  if not exists(select 1 from public.friendships where user_id=me and friend_id=other_user) then raise exception 'You must be friends first'; end if;
  select a.conversation_id into convo from public.conversation_participants a join public.conversation_participants b using(conversation_id) where a.user_id=me and b.user_id=other_user limit 1;
  if convo is null then
    insert into public.conversations default values returning id into convo;
    insert into public.conversation_participants(conversation_id,user_id) values(convo,me),(convo,other_user);
  end if;
  return convo;
end;
$$;

create or replace function public.accept_friend_request(request_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare req public.friend_requests;
begin
  if auth.uid() is null or not public.is_account_active() then raise exception 'Active account required'; end if;
  select * into req from public.friend_requests where id=request_id and receiver_id=auth.uid() and status='pending' for update;
  if not found then raise exception 'Request not found'; end if;
  update public.friend_requests set status='accepted' where id=request_id;
  insert into public.friendships(user_id,friend_id) values(req.sender_id,req.receiver_id),(req.receiver_id,req.sender_id) on conflict do nothing;
end;
$$;

create or replace function public.join_room(target_room uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if auth.uid() is null or not public.is_account_active() then raise exception 'Active account required'; end if;
  insert into public.room_members(room_id,user_id) values(target_room,auth.uid()) on conflict do nothing;
end;
$$;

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
  if creator is null or not public.is_account_active() then raise exception 'Active account required'; end if;
  if exists(select 1 from public.system_settings where key='room_creation_enabled' and value='false'::jsonb) then raise exception 'Rumsskapande är tillfälligt avstängt.'; end if;
  if char_length(clean_name) < 2 or char_length(clean_name) > 50 then raise exception 'Rummets namn måste vara 2–50 tecken.'; end if;
  if char_length(clean_description) > 300 then raise exception 'Beskrivningen får vara högst 300 tecken.'; end if;
  room_slug := lower(regexp_replace(clean_name,'[^a-zA-Z0-9]+','-','g'));
  room_slug := coalesce(nullif(trim(both '-' from room_slug),''),'rum');
  room_slug := left(room_slug,40)||'-'||left(replace(gen_random_uuid()::text,'-',''),8);
  insert into public.chat_rooms(slug,name,description,created_by) values(room_slug,clean_name,clean_description,creator) returning id into new_room_id;
  insert into public.room_members(room_id,user_id) values(new_room_id,creator);
  return new_room_id;
end;
$$;

create or replace function public.mark_conversation_read(target_conversation uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if auth.uid() is null or not public.is_account_active() then raise exception 'Active account required'; end if;
  update public.conversation_participants set last_read_at=now() where conversation_id=target_conversation and user_id=auth.uid();
end;
$$;

create or replace function public.mark_room_read(target_room uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if auth.uid() is null or not public.is_account_active() then raise exception 'Active account required'; end if;
  update public.room_members set last_read_at=now() where room_id=target_room and user_id=auth.uid();
end;
$$;

create or replace function public.get_unread_counts()
returns table(conversation_id uuid, unread_count bigint)
language sql stable security definer set search_path=''
as $$
  select cp.conversation_id,count(m.id)
  from public.conversation_participants cp
  left join public.messages m on m.conversation_id=cp.conversation_id and m.sender_id<>auth.uid() and m.created_at>coalesce(cp.last_read_at,cp.joined_at)
  where auth.uid() is not null and public.is_account_active() and cp.user_id=auth.uid()
  group by cp.conversation_id;
$$;

create or replace function public.get_room_unread_counts()
returns table(room_id uuid, unread_count bigint)
language sql stable security definer set search_path=''
as $$
  select rm.room_id,count(m.id)::bigint
  from public.room_members rm
  left join public.messages m on m.room_id=rm.room_id and m.sender_id<>auth.uid() and m.created_at>coalesce(rm.last_read_at,rm.joined_at)
  where auth.uid() is not null and public.is_account_active() and rm.user_id=auth.uid()
  group by rm.room_id;
$$;
