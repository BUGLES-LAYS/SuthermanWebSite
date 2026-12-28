alter table public.users add column if not exists discord_id text unique check (discord_id ~ '^\d{17,20}$');
alter table public.users alter column steam_id drop not null;
