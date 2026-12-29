create table confidential_conversations(id uuid primary key default gen_random_uuid(), owner_id uuid not null references users(id), subject text not null, status text not null default 'open' check(status in('open','treated','archived')), created_at timestamptz default now(), updated_at timestamptz not null default now());
create table confidential_messages(id uuid primary key default gen_random_uuid(), conversation_id uuid not null references confidential_conversations(id), sender_id uuid not null references users(id), body text not null, created_at timestamptz default now());
create table confidential_attachments(id uuid primary key default gen_random_uuid(), message_id uuid not null references confidential_messages(id), path text not null, name text not null, size int not null);
create table confidential_reads(conversation_id uuid references confidential_conversations(id), user_id uuid references users(id), read_at timestamptz not null, primary key(conversation_id,user_id));
alter table confidential_conversations enable row level security;
alter table confidential_messages enable row level security;
alter table confidential_attachments enable row level security;
alter table confidential_reads enable row level security;
insert into storage.buckets(id,name,public) values('confidentiel','confidentiel',false);
