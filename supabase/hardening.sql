-- Pegel: zusätzliche Absicherung der Datenbank (einmal im SQL-Editor ausführen; kann gefahrlos mehrfach laufen)
-- 1) Gäste (nicht angemeldet) dürfen gar nichts; Angemeldete nur lesen/anlegen/ändern – nie löschen oder leeren.
revoke all on public.pegel_state from anon;
revoke all on public.pegel_state from authenticated;
grant select, insert, update on public.pegel_state to authenticated;
-- 2) Gespeicherte Daten müssen ein Objekt sein und dürfen nicht riesig werden (Schutz vor Missbrauch als Speicherplatz)
alter table public.pegel_state drop constraint if exists pegel_state_data_ok;
alter table public.pegel_state add constraint pegel_state_data_ok check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 1500000);
-- 3) Richtlinien ausdrücklich nur für angemeldete Nutzer
drop policy if exists "eigener Stand lesen" on public.pegel_state;
drop policy if exists "eigenen Stand anlegen" on public.pegel_state;
drop policy if exists "eigenen Stand ändern" on public.pegel_state;
create policy "eigener Stand lesen"   on public.pegel_state for select to authenticated using ((select auth.uid()) = user_id);
create policy "eigenen Stand anlegen" on public.pegel_state for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "eigenen Stand ändern"  on public.pegel_state for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
-- 4) Zeitstempel setzt der Server, nicht der Browser; Abo-Feld bleibt geschützt
create or replace function public.pegel_keep_plan() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.plan := 'gratis';
  elsif new.plan is distinct from old.plan and coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role' then new.plan := old.plan;
  end if;
  new.updated_at := now();
  return new;
end $$;
