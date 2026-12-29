alter table public.case_documents add column if not exists category text not null default 'Autre';
create table public.task_comments(id bigint generated always as identity primary key, task_id uuid not null references public.tasks(id) on delete cascade, author_id uuid not null references public.users(id), body text not null, created_at timestamptz not null default now());
alter table public.task_comments enable row level security;
