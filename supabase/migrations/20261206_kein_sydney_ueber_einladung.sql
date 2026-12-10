-- Sydney nur fuer Emre (06.12.2026): Eine Client-OS-Einladung vergibt nie
-- mehr Sydney-Zugang, fuer niemanden. Vorher reichte der Haken
-- "grant_syd_access", egal welche Agentur eingeladen hatte. Der Haken wird
-- noch gespeichert, bewirkt aber nichts mehr. Sonst unveraendert;
-- Leserechte bleiben unberuehrt.
CREATE OR REPLACE FUNCTION client_os.accept_pending_workspace_invite()
 RETURNS client_os.workspace_members
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_temp'
AS $function$
declare
  v_invite client_os.workspace_invites;
  v_row client_os.workspace_members;
begin
  select * into v_invite from client_os.workspace_invites
  where invited_user_id = auth.uid() and status = 'pending'
  limit 1;

  if v_invite.id is null then
    if exists (
      select 1 from client_os.workspace_invites
      where invited_user_id = auth.uid() and status = 'cancelled'
    ) then
      raise exception 'invite_cancelled';
    end if;
    raise exception 'no pending invite for this account';
  end if;

  insert into client_os.workspace_members (workspace_id, user_id, role, email)
  values (v_invite.workspace_id, auth.uid(), v_invite.role, v_invite.email)
  on conflict (workspace_id, user_id) do nothing
  returning * into v_row;

  update client_os.workspace_invites set status = 'accepted' where id = v_invite.id;

  if v_row.id is null then
    select * into v_row from client_os.workspace_members
    where workspace_id = v_invite.workspace_id and user_id = auth.uid();
  end if;

  -- Kein Sydney-Zugang ueber Client-OS-Einladungen (Emre 06.12.2026).

  return v_row;
end;
$function$;
