create table appointments(id uuid primary key default gen_random_uuid(), character_id uuid not null references characters(id), starts_at timestamp not null, reason text not null, status text not null default 'Demandé' check(status in('Demandé','Confirmé','Refusé','Annulé')), created_at timestamptz default now());
create table client_messages(id uuid primary key default gen_random_uuid(), client_id uuid not null references users(id), sender_id uuid not null references users(id), body text not null, created_at timestamptz default now());
create index on client_messages(client_id,created_at);
alter table appointments enable row level security;
alter table client_messages enable row level security;
