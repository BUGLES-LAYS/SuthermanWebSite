create table public.site_content(key text primary key, value text not null);
alter table public.site_content enable row level security;
