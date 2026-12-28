create table public.tasks(id uuid primary key default gen_random_uuid(), title text not null, assignee_id uuid not null references public.employees(id), priority text not null default 'Normale' check(priority in('Basse','Normale','Haute','Urgente')), status text not null default 'À faire' check(status in('À faire','En cours','Terminée')), due_date date, author_id uuid not null references public.users(id), created_at timestamptz default now());
alter table public.tasks enable row level security;
create function public.notify_task() returns trigger language plpgsql set search_path = public as $$
begin
  insert into notifications(user_id, label, link) select user_id, 'Nouvelle tâche : ' || new.title, '/taches.html' from employees where id = new.assignee_id;
  return new;
end $$;
create trigger notify_task after insert on public.tasks for each row execute function public.notify_task();
