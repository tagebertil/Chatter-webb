alter table public.chat_rooms
  add column if not exists created_by uuid references public.profiles(id) on delete set null;

create or replace function public.create_chat_room(room_name text, room_description text default '')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  creator uuid := auth.uid();
  clean_name text := btrim(room_name);
  clean_description text := btrim(coalesce(room_description, ''));
  room_slug text;
  new_room_id uuid;
begin
  if creator is null then
    raise exception 'Du måste logga in för att skapa ett rum.';
  end if;
  if char_length(clean_name) < 2 or char_length(clean_name) > 50 then
    raise exception 'Rummets namn måste vara 2–50 tecken.';
  end if;
  if char_length(clean_description) > 300 then
    raise exception 'Beskrivningen får vara högst 300 tecken.';
  end if;

  room_slug := lower(regexp_replace(clean_name, '[^a-zA-Z0-9]+', '-', 'g'));
  room_slug := coalesce(nullif(trim(both '-' from room_slug), ''), 'rum');
  room_slug := left(room_slug, 40) || '-' || left(replace(gen_random_uuid()::text, '-', ''), 8);

  insert into public.chat_rooms(slug, name, description, created_by)
  values(room_slug, clean_name, clean_description, creator)
  returning id into new_room_id;

  insert into public.room_members(room_id, user_id)
  values(new_room_id, creator);

  return new_room_id;
end;
$$;

grant execute on function public.create_chat_room(text, text) to authenticated;
