alter table public.users add column if not exists work_character_id uuid references public.characters(id);
