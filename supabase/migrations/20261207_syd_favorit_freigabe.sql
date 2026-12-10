-- 07.12.2026, Emre hat ausdruecklich freigegeben: Sydney-Lieferungen bekommen
-- dieselben zwei Felder wie ReelForge-Lieferungen (Favorit, freigegeben am),
-- damit Favorite und Approve in der Library auch fuer sie speichern.
-- Lesen und Aendern nur diese zwei Felder und nur in der eigenen Agency;
-- die Leseregel der Tabelle bleibt unveraendert.
alter table client_os.syd_submissions
  add column favorited boolean not null default false,
  add column approved_at timestamptz;

grant select (favorited, approved_at), update (favorited, approved_at)
  on client_os.syd_submissions to authenticated;

create policy "workspace members can update own syd submission favorite/approve"
  on client_os.syd_submissions for update to authenticated
  using (workspace_id in (select client_os.current_workspace_ids()))
  with check (workspace_id in (select client_os.current_workspace_ids()));
