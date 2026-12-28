create table case_documents(id uuid primary key default gen_random_uuid(), case_id uuid not null references legal_cases(id), uploader_id uuid not null references users(id), name text not null, path text not null, size int not null, visible boolean not null default false, created_at timestamptz default now());
create index on case_documents(case_id);
alter table case_documents enable row level security;
insert into storage.buckets(id,name,public) values('dossiers','dossiers',false);
