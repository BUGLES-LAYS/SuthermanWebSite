create sequence if not exists public.invoice_number;
create table public.invoices(id uuid primary key default gen_random_uuid(), number text unique not null default 'FAC-'||to_char(now(),'YYYY')||'-'||lpad(nextval('public.invoice_number')::text,4,'0'), character_id uuid not null references public.characters(id), case_id uuid references public.legal_cases(id), label text not null, fees_cents bigint not null check(fees_cents>=0), extra_cents bigint not null default 0 check(extra_cents>=0), total_cents bigint generated always as (fees_cents+extra_cents) stored, issued_on date not null default current_date, due_on date not null, status text not null default 'Brouillon' check(status in('Brouillon','En attente','Payée','Annulée')), author_id uuid not null references public.users(id));
create table public.payments(id uuid primary key default gen_random_uuid(), invoice_id uuid not null references public.invoices(id), amount_cents bigint not null check(amount_cents>0), paid_on date not null default current_date, method text not null, reference text, author_id uuid not null references public.users(id));
create table public.expenses(id uuid primary key default gen_random_uuid(), category text not null, label text not null, amount_cents bigint not null check(amount_cents>0), spent_on date not null default current_date, author_id uuid not null references public.users(id));
alter table public.invoices enable row level security;
alter table public.payments enable row level security;
alter table public.expenses enable row level security;

create function public.apply_payment() returns trigger language plpgsql set search_path = public as $$
declare inv invoices; paid bigint;
begin
  select * into inv from invoices where id = new.invoice_id for update;
  select coalesce(sum(amount_cents),0) into paid from payments where invoice_id = new.invoice_id;
  if inv.status <> 'En attente' or paid + new.amount_cents > inv.total_cents then
    raise exception 'paiement_refuse' using errcode = 'check_violation';
  end if;
  if paid + new.amount_cents = inv.total_cents then update invoices set status = 'Payée' where id = inv.id; end if;
  return new;
end $$;
create trigger apply_payment before insert on public.payments for each row execute function public.apply_payment();

create function public.notify_invoice() returns trigger language plpgsql set search_path = public as $$
begin
  if new.status in ('En attente','Payée') and (tg_op = 'INSERT' or new.status <> old.status) then
    insert into notifications(user_id, label, link) select user_id, case new.status when 'Payée' then 'Facture payée : ' else 'Nouvelle facture : ' end || new.number, '/finances.html' from characters where id = new.character_id;
  end if;
  return new;
end $$;
create trigger notify_invoice after insert or update on public.invoices for each row execute function public.notify_invoice();

create function public.finance_summary() returns json language sql stable set search_path = public as $$
  with m as (select paid_on as d, amount_cents as income, 0::bigint as spent from payments union all select spent_on, 0, amount_cents from expenses)
  select json_build_object(
    'income', (select coalesce(sum(income),0) from m), 'spent', (select coalesce(sum(spent),0) from m),
    'unpaid', (select coalesce(sum(i.total_cents - coalesce((select sum(amount_cents) from payments p where p.invoice_id=i.id),0)),0) from invoices i where status='En attente'),
    'months', (select coalesce(json_agg(x),'[]') from (select to_char(d,'YYYY-MM') as month, sum(income) as income, sum(spent) as spent from m group by 1 order by 1 desc limit 12) x)) $$;
