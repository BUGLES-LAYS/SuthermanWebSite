create table public.client_spaces(id uuid primary key default gen_random_uuid(), name text not null, closed boolean not null default false, created_at timestamptz not null default now());
create table public.space_members(space_id uuid not null references public.client_spaces(id) on delete cascade, character_id uuid not null references public.characters(id), primary key(space_id, character_id));
create table public.space_invoices(id uuid primary key default gen_random_uuid(), space_id uuid not null references public.client_spaces(id) on delete cascade, name text not null, paid boolean not null default false, file_path text not null, file_name text not null, created_at timestamptz not null default now());
alter table public.client_spaces enable row level security;
alter table public.space_members enable row level security;
alter table public.space_invoices enable row level security;
