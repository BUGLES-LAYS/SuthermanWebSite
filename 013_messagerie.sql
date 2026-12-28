create table public.team_chats(id uuid primary key default gen_random_uuid(), title text not null, updated_at timestamptz not null default now());
create table public.team_chat_members(chat_id uuid references public.team_chats(id) on delete cascade, user_id uuid references public.users(id), primary key(chat_id, user_id));
create table public.team_messages(id bigint generated always as identity primary key, chat_id uuid not null references public.team_chats(id) on delete cascade, sender_id uuid not null references public.users(id), body text not null, created_at timestamptz not null default now());
alter table public.team_chats enable row level security;
alter table public.team_chat_members enable row level security;
alter table public.team_messages enable row level security;
create function public.notify_team_message() returns trigger language plpgsql set search_path = public as $$
begin
  update team_chats set updated_at = now() where id = new.chat_id;
  insert into notifications(user_id, label, link) select user_id, 'Nouveau message interne', '/messagerie.html' from team_chat_members where chat_id = new.chat_id and user_id <> new.sender_id;
  return new;
end $$;
create trigger notify_team_message after insert on public.team_messages for each row execute function public.notify_team_message();
