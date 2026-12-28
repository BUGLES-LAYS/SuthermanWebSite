create sequence case_number;
create table legal_cases(id uuid primary key default gen_random_uuid(), reference text unique not null default 'SL-'||to_char(now(),'YYYY')||'-'||lpad(nextval('case_number')::text,4,'0'), title text not null, description text not null default '', domain text not null, character_id uuid not null references characters(id), priority text not null default 'Normale' check(priority in('Basse','Normale','Haute','Urgente')), status text not null default 'Nouveau' check(status in('Nouveau','En cours d''examen','En attente de documents','En traitement','Audience programmée','Terminé','Archivé')), due_date date, created_at timestamptz default now());
create table case_assignments(case_id uuid references legal_cases(id), employee_id uuid references employees(id), is_lead boolean not null default false, primary key(case_id,employee_id));
create table case_notes(id uuid primary key default gen_random_uuid(), case_id uuid not null references legal_cases(id), author_id uuid not null references users(id), body text not null, created_at timestamptz default now());
create table case_history(id bigint generated always as identity primary key, case_id uuid not null references legal_cases(id), label text not null, created_at timestamptz default now());
alter table legal_cases enable row level security;
alter table case_assignments enable row level security;
alter table case_notes enable row level security;
alter table case_history enable row level security;
