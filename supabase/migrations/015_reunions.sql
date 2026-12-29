create table public.meetings(id uuid primary key default gen_random_uuid(), title text not null, starts_at timestamp not null, author_id uuid not null references public.users(id));
alter table public.meetings enable row level security;
