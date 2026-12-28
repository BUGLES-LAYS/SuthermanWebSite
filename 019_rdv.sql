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
    elsif new.status = 'Demandé' and new.starts_at <> old.starts_at then
      insert into notifications(user_id, label, link) select s, 'Rendez-vous à reconfirmer', '/cabinet.html' from staff_with('manage_appointments') s where s <> owner;
    elsif new.status <> old.status or new.starts_at <> old.starts_at then
      insert into notifications(user_id, label, link) values (owner, 'Rendez-vous : ' || new.status, '/cabinet.html');
    end if;
  end if;
  return new;
end $$;
