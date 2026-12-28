alter table public.client_messages add column if not exists file_path text, add column if not exists file_name text;
alter table public.team_messages add column if not exists file_path text, add column if not exists file_name text;
insert into storage.buckets(id, name, public) values ('pieces', 'pieces', false) on conflict (id) do nothing;
