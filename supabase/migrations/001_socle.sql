create extension if not exists pgcrypto;
create table users(id uuid primary key default gen_random_uuid(), steam_id text unique not null check(steam_id ~ '^\d{17}$'), is_ceo boolean not null default false, created_at timestamptz default now(), last_login_at timestamptz);
create table characters(id uuid primary key default gen_random_uuid(), user_id uuid not null references users(id), slot int not null check(slot between 1 and 4), first_name text not null, last_name text not null, birth_date date not null, phone text, status text not null default 'active' check(status in('active','archived')), created_at timestamptz default now());
create unique index characters_slot on characters(user_id,slot) where status='active';
create table roles(id uuid primary key default gen_random_uuid(), name text unique not null, description text, color text, level int not null default 0, active boolean not null default true);
create table permissions(code text primary key);
create table role_permissions(role_id uuid references roles(id) on delete cascade, permission_code text references permissions(code), primary key(role_id,permission_code));
create table employees(id uuid primary key default gen_random_uuid(), user_id uuid unique not null references users(id), display_name text not null, active boolean not null default true);
create table employee_roles(employee_id uuid references employees(id) on delete cascade, role_id uuid references roles(id), primary key(employee_id,role_id));
create table openid_nonces(nonce text primary key, created_at timestamptz default now());
create table activity_logs(id bigint generated always as identity primary key, user_id uuid references users(id), action text not null, target text, created_at timestamptz default now());
insert into permissions select unnest(array['view_clients','manage_clients','create_cases','edit_cases','delete_cases','view_documents','manage_documents','manage_appointments','manage_tasks','manage_employees','manage_roles','manage_finances','view_confidential_messages','manage_announcements','view_activity_logs','manage_platform']);
-- RLS sans policy : aucun accès avec la clé anon. Seul le serveur (service_role) lit et écrit.
do $$ declare t text; begin foreach t in array array['users','characters','roles','permissions','role_permissions','employees','employee_roles','openid_nonces','activity_logs'] loop execute format('alter table %I enable row level security',t); end loop; end $$;
