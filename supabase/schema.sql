-- Pegel: Datenbank-Einrichtung für Supabase (einmal im SQL-Editor ausführen)
create table if not exists public.pegel_state (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  data       jsonb not null,
  plan       text not null default 'gratis',      -- für das spätere Abo (gratis / pro …)
  updated_at timestamptz not null default now()
);
alter table public.pegel_state enable row level security;
-- Neue Supabase-Projekte vergeben keine Tabellenrechte mehr automatisch
grant select, insert, update on public.pegel_state to authenticated;
-- Jeder sieht und ändert nur seinen eigenen Stand
create policy "eigener Stand lesen"   on public.pegel_state for select using (auth.uid() = user_id);
create policy "eigenen Stand anlegen" on public.pegel_state for insert with check (auth.uid() = user_id);
create policy "eigenen Stand ändern"  on public.pegel_state for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
-- Das Abo-Feld darf der Nutzer selbst nicht hochsetzen (später setzt es nur der Server/Stripe-Webhook)
create or replace function public.pegel_keep_plan() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then new.plan := 'gratis';
  elsif new.plan is distinct from old.plan and current_setting('request.jwt.claims', true)::jsonb->>'role' <> 'service_role' then new.plan := old.plan;
  end if;
  return new;
end $$;
drop trigger if exists pegel_keep_plan on public.pegel_state;
create trigger pegel_keep_plan before insert or update on public.pegel_state for each row execute function public.pegel_keep_plan();

-- Danach zusätzlich supabase/hardening.sql ausführen (strengere Rechte, Größenlimit, Server-Zeitstempel).
