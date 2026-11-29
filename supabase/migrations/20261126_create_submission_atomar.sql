-- Send to ReelForge in einem Schritt (26.11.2026)
--
-- Vorher legte die App die Uebergabe und ihre Konzepte in zwei getrennten
-- Anfragen an. Lehnte die Kontingent-Pruefung (Ausloeser auf
-- submission_concepts) die Konzepte ab, blieb eine leere Uebergabe stehen,
-- die die Produktion sah. Brach das Netz zwischen beiden Anfragen ab,
-- passierte dasselbe. Nachgestellt am 26.11.2026 in einem zurueckgenommenen
-- Probedurchlauf.
--
-- Diese Funktion macht beides in einer Transaktion: entweder ist die
-- Uebergabe mit allen Konzepten da, oder es ist gar nichts da.
--
-- SECURITY INVOKER: Es gelten dieselben Zugriffsregeln, Spaltenrechte und
-- Ausloeser wie bei den bisherigen zwei Anfragen (Arbeitsbereich-Pruefung,
-- Konzept-Zugehoerigkeit, Verbrauch buchen und Kontingent durchsetzen).
-- Es kommt keine neue Geschaeftsregel dazu.
--
-- p_request_id: von der App je Sendeversuch erzeugt und als ID der Uebergabe
-- verwendet. Ein Wiederholen mit derselben ID (Netzabbruch, Doppelklick)
-- legt nichts zum zweiten Mal an, sondern liefert die bestehende Uebergabe
-- zurueck.
--
-- Rueckgaengig machen: drop function client_os.create_submission(uuid, uuid, text, uuid[]);

create or replace function client_os.create_submission(
  p_request_id uuid,
  p_collection_id uuid,
  p_note text,
  p_concept_ids uuid[]
)
returns client_os.submissions
language plpgsql
security invoker
set search_path to 'client_os', 'pg_temp'
as $function$
declare
  v_workspace_id uuid;
  v_submission client_os.submissions;
begin
  if p_request_id is null or p_collection_id is null then
    raise exception 'Missing request or collection.';
  end if;
  if p_concept_ids is null or cardinality(p_concept_ids) = 0 then
    raise exception 'Nothing to send.';
  end if;

  select c.workspace_id into v_workspace_id
  from client_os.collections c
  where c.id = p_collection_id;
  if v_workspace_id is null then
    raise exception 'Collection not found.';
  end if;

  insert into client_os.submissions (id, workspace_id, collection_id, note)
  values (p_request_id, v_workspace_id, p_collection_id, nullif(p_note, ''))
  on conflict (id) do nothing
  returning * into v_submission;

  if v_submission.id is null then
    -- Diese Anfrage wurde schon einmal erfolgreich ausgefuehrt: bestehende
    -- Uebergabe zurueckgeben, nichts doppelt anlegen.
    select * into v_submission
    from client_os.submissions s
    where s.id = p_request_id and s.collection_id = p_collection_id;
    if v_submission.id is null then
      raise exception 'Submission could not be created.';
    end if;
    return v_submission;
  end if;

  insert into client_os.submission_concepts (submission_id, concept_id)
  select v_submission.id, x.concept_id
  from unnest(p_concept_ids) as x(concept_id)
  group by x.concept_id;

  return v_submission;
end;
$function$;

revoke all on function client_os.create_submission(uuid, uuid, text, uuid[]) from public, anon;
grant execute on function client_os.create_submission(uuid, uuid, text, uuid[]) to authenticated;
