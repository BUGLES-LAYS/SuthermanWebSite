create table public.team_members(id uuid primary key default gen_random_uuid(), name text not null, role text not null, specialties text, bio text, created_at timestamptz default now());
create table public.contact_requests(id uuid primary key default gen_random_uuid(), name text not null, contact text not null, message text not null, wants_meeting boolean not null default false, handled boolean not null default false, created_at timestamptz default now());
alter table public.team_members enable row level security;
alter table public.contact_requests enable row level security;
