create table if not exists public.notifications(id bigint generated always as identity primary key, user_id uuid not null references public.users(id), label text not null, link text not null, read_at timestamptz, created_at timestamptz not null default now());
create index if not exists notifications_user_idx on public.notifications(user_id, id desc);
alter table public.notifications enable row level security;

create or replace function public.staff_with(perm text) returns setof uuid language sql stable set search_path = public as $$
  select id from users where is_ceo
  union select e.user_id from employees e join employee_roles er on er.employee_id = e.id join roles r on r.id = er.role_id and r.active
    join role_permissions p on p.role_id = r.id where e.active and p.permission_code = perm $$;

create or replace function public.notify_event() returns trigger language plpgsql set search_path = public as $$
declare owner uuid;
begin
  if tg_table_name = 'confidential_messages' then
    select owner_id into owner from confidential_conversations where id = new.conversation_id;
    insert into notifications(user_id, label, link)
      select u, 'Nouveau message confidentiel', '/confidentiel.html'
      from (select owner as u union select staff_with('view_confidential_messages')) t where u <> new.sender_id;
  elsif tg_table_name = 'client_messages' then
    insert into notifications(user_id, label, link)
      select u, 'Nouveau message du cabinet', '/cabinet.html'
      from (select new.client_id as u union select staff_with('view_clients') where new.sender_id = new.client_id) t where u <> new.sender_id;
  elsif tg_table_name = 'case_history' then
    insert into notifications(user_id, label, link)
      select u, c.reference || ' : ' || new.label, '/dossiers.html' from legal_cases c, lateral (
        select ch.user_id as u from characters ch where ch.id = c.character_id
        union select e.user_id from case_assignments a join employees e on e.id = a.employee_id and e.active where a.case_id = c.id) t
      where c.id = new.case_id;
  elsif tg_table_name = 'appointments' then
    select user_id into owner from characters where id = new.character_id;
    if tg_op = 'INSERT' then
      insert into notifications(user_id, label, link) select s, 'Nouvelle demande de rendez-vous', '/cabinet.html' from staff_with('manage_appointments') s where s <> owner;
    elsif new.status <> old.status or new.starts_at <> old.starts_at then
      insert into notifications(user_id, label, link) values (owner, 'Rendez-vous : ' || new.status, '/cabinet.html');
    end if;
  end if;
  return new;
end $$;

create or replace trigger notify_confidential after insert on public.confidential_messages for each row execute function public.notify_event();
create or replace trigger notify_message after insert on public.client_messages for each row execute function public.notify_event();
create or replace trigger notify_case after insert on public.case_history for each row execute function public.notify_event();
create or replace trigger notify_appointment after insert or update on public.appointments for each row execute function public.notify_event();
