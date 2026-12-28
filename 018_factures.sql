create table public.invoice_items(id bigint generated always as identity primary key, invoice_id uuid not null references public.invoices(id) on delete cascade, label text not null, amount_cents bigint not null check(amount_cents>0));
alter table public.invoice_items enable row level security;
alter table public.expenses add column file_path text, add column file_name text;
