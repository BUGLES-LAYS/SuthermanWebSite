create table public.announcements(id uuid primary key default gen_random_uuid(), title text not null, body text not null, author_id uuid not null references public.users(id), created_at timestamptz not null default now());
alter table public.announcements enable row level security;
create function public.notify_announcement() returns trigger language plpgsql set search_path = public as $$
begin
  insert into notifications(user_id, label, link) select u, 'Nouvelle annonce : ' || new.title, '/supervision.html'
    from (select id as u from users where is_ceo union select user_id from employees where active) t where u <> new.author_id;
  return new;
end $$;
create trigger notify_announcement after insert on public.announcements for each row execute function public.notify_announcement();
