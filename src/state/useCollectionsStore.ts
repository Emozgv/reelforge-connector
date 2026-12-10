import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { ordnerBeimSendenAnlegen } from "../lib/lieferOrdner";
import { likesSindVerborgen } from "../lib/formatCount";
import { collectionMetaFromRow, type CollectionRow } from "../lib/collectionMapping";
import { conceptFromRow, conceptToInsertRow, type ConceptRow } from "../lib/conceptMapping";
import { submissionFromRow, type SubmissionConceptRow, type SubmissionRow } from "../lib/submissionMapping";
import { activityEventInsert, historyEntryFromRow, type ActivityEventRow } from "../lib/activityMapping";
import {
  isFreeReason,
  regenerationRequestFromRow,
  type RegenerationRequestRow,
} from "../lib/regenerationMapping";
import { formatTimestamp, formatTimestampFromIso, tagAusIso } from "../lib/dateFormat";
import { collectionBaseName, collectionFamily, nextCollectionName } from "../lib/collectionNaming";
import type { CollectionPriority, Collection, CollectionStatus, ConceptStatus, ReelVideo, RegenerationReason } from "../types";

function isUniqueViolation(error: { code?: string } | null): boolean {
  return error?.code === "23505";
}

function isForeignKeyViolation(error: { code?: string } | null): boolean {
  return error?.code === "23503";
}

// Concept thumbnails come in as raw TikTok/Instagram CDN URLs, which expire
// (TikTok's signed URLs are only good for ~24-48h) -- left alone, every
// saved thumbnail eventually goes dead. Fired right after a concept is
// inserted, this re-hosts the image in our own Storage bucket and overwrites
// thumbnail_url with a permanent URL, without ever blocking or slowing down
// the save itself. Best-effort: if the source is already gone, the concept
// just keeps its existing gradient fallback, same as before this existed.
function cacheThumbnailInBackground(conceptId: string, thumbnailUrl: string | null | undefined) {
  if (!thumbnailUrl || thumbnailUrl.includes("/client-os-concept-thumbnails/")) return;
  void supabase.functions
    .invoke("cache-concept-thumbnail", { body: { concept_id: conceptId, source_url: thumbnailUrl } })
    .then(({ data, error }) => {
      // Logged, not surfaced to the user -- the save already succeeded and
      // the existing gradient fallback covers this concept in the meantime.
      if (error) console.warn(`[thumbnail cache] concept ${conceptId} failed:`, error);
      else if (data?.error) console.warn(`[thumbnail cache] concept ${conceptId} failed:`, data.error);
    })
    .catch((e) => console.warn(`[thumbnail cache] concept ${conceptId} failed:`, e));
}

// Dasselbe fuer das VIDEO (12.11.2026): die Lieferadresse von Instagram/
// TikTok laeuft nach rund anderthalb Tagen ab. Beim Speichern ist sie frisch,
// also legt cache-concept-video jetzt eine dauerhafte Kopie an (bevorzugt
// Instagrams kleine Fassung). Nicht abgewartet, Fehler nur in der Konsole --
// das Speichern selbst darf daran nie haengen.
function cacheVideoInBackground(
  conceptId: string,
  sourceUrl: string | undefined,
  onDone?: (previewVideoUrl: string) => void
) {
  void supabase.functions
    .invoke("cache-concept-video", { body: { concept_id: conceptId, source_url: sourceUrl ?? "" } })
    .then(({ data, error }) => {
      if (error) console.warn("[cache-concept-video] failed:", error.message);
      else if (data && data.ok === false) console.warn("[cache-concept-video] skipped:", data.reason);
      else if (data?.preview_video_url && onDone) onDone(String(data.preview_video_url));
    });
}

// Beim Loeschen eines Konzepts die Kopie mit entfernen -- ebenfalls im
// Hintergrund; bleibt eine Datei doch liegen, kostet sie nur Speicher.
// Eine Datei je Reel: geloescht wird sie serverseitig nur, wenn kein anderes
// Konzept (auch in anderen Workspaces) mehr darauf zeigt.
function deleteCachedVideoInBackground(previewVideoUrl: string, workspaceId: string) {
  void supabase.functions
    .invoke("cache-concept-video", { body: { mode: "delete", preview_video_url: previewVideoUrl, workspace_id: workspaceId } })
    .then(({ error }) => {
      if (error) console.warn("[cache-concept-video delete] failed:", error.message);
    });
}

/**
 * Collection metadata, Concepts, Submissions, and now Activity/History are all
 * fetched from and persisted to Supabase. There is no mock/local data left in
 * this store — every field on Collection comes from a real client_os table.
 * Submission status/delivery_url remain system-controlled (no client
 * UPDATE/DELETE grant); Activity is append-only (SELECT + INSERT only).
 */
export function useCollectionsStore(workspaceId: string | undefined) {
  const [collections, setCollectionsRoh] = useState<Collection[]>([]);
  // Aktualisieren ohne Nachladen (05.12.2026): die App holt die Daten leise
  // im Hintergrund neu. Damit sie dabei nichts ueberschreibt, was gerade
  // hier geaendert wird, zaehlt jede eigene Aenderung mit (Zaehler + Zeit).
  // Faellt eine eigene Aenderung in einen Hintergrundabruf, wird dessen
  // Ergebnis verworfen; der naechste Abruf holt es sauber nach.
  const lokaleAenderungRef = useRef({ n: 0, zuletzt: 0 });
  const setCollections: typeof setCollectionsRoh = (u) => {
    lokaleAenderungRef.current = { n: lokaleAenderungRef.current.n + 1, zuletzt: Date.now() };
    setCollectionsRoh(u);
  };
  // Likes aus dem Research-Archiv, einmal nachgeschlagen, ueber alle
  // Abrufe hinweg gemerkt (auch "nichts gefunden"), damit der Hintergrund-
  // abruf nicht jedes Mal dieselben Reels erneut nachschlaegt.
  const archivLikesRef = useRef(new Map<string, { likes: number | null; comments: number | null } | null>());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const collectionsRef = useRef<Collection[]>([]);
  collectionsRef.current = collections;
  // Families currently mid-creation of their next version — guards against
  // two "New version" clicks (or any other double-fire) both reading the same
  // not-yet-updated collections list and computing the same next number.
  const pendingVersionKeysRef = useRef<Set<string>>(new Set());
  // Offener Sendeversuch je Collection (siehe sendSubmission): dieselbe
  // Kennung, bis ein Senden bestaetigt ist -- auch ueber Schliessen und
  // Wiederoeffnen des Sende-Fensters hinweg.
  const pendingSendIdsRef = useRef<Record<string, string>>({});

  useEffect(() => {
    if (!workspaceId) {
      setCollections([]);
      setLoading(false);
      setError(null);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    archivLikesRef.current = new Map();
    let laeuft = false;

    const holen = async (still: boolean) => {
      if (still) {
        // Nicht, solange hier gerade etwas gespeichert wird oder ein Senden
        // bzw. eine neue Version unterwegs ist.
        if (laeuft || Date.now() - lokaleAenderungRef.current.zuletzt < 5000) return;
        if (Object.keys(pendingSendIdsRef.current).length > 0 || pendingVersionKeysRef.current.size > 0) return;
      }
      laeuft = true;
      const standVorher = lokaleAenderungRef.current.n;
      try {
      const [
        collectionsResult,
        conceptsResult,
        submissionsResult,
        submissionConceptsResult,
        activityResult,
        regenerationResult,
        sydResult,
      ] = await Promise.all([
        supabase
          .schema("client_os")
          .from("collections")
          .select("*")
          .eq("workspace_id", workspaceId)
          .order("name", { ascending: true }),
        supabase.schema("client_os").from("concepts").select("*").eq("workspace_id", workspaceId),
        supabase
          .schema("client_os")
          .from("submissions")
          .select("*")
          .eq("workspace_id", workspaceId)
          .order("index", { ascending: true }),
        supabase.schema("client_os").from("submission_concepts").select("*"),
        supabase
          .schema("client_os")
          .from("activity_events")
          .select("*")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: true }),
        supabase
          .schema("client_os")
          .from("regeneration_requests")
          .select("*")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: false }),
        // Uebergaben an Sydney. Sie leben in einer eigenen Tabelle und waren
        // fuer den Workspace bisher unsichtbar -- dadurch sah man in
        // Production und Library nicht, was man selbst an Sydney geschickt
        // hat. Bewusst NICHT unter die normalen Uebergaben gemischt: deren
        // Nummerierung, Zaehlung und "nochmal senden" haengen daran.
        supabase
          .schema("client_os")
          .from("syd_submissions")
          // Nur die Spalten, die der Workspace lesen darf. Interne Sydney-
          // Felder (wer zugeteilt ist, wer angelegt hat) bleiben gesperrt.
          .select("id, collection_id, workspace_id, note, status, delivery_url, created_at, updated_at, favorited, approved_at")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: true }),
      ]);

      if (!active) return;

      const firstError =
        collectionsResult.error ??
        conceptsResult.error ??
        submissionsResult.error ??
        submissionConceptsResult.error ??
        activityResult.error ??
        regenerationResult.error;
      if (firstError) {
        // Im Hintergrund: einfach beim naechsten Mal wieder versuchen, das
        // Angezeigte bleibt stehen.
        if (still) return;
        setError(firstError.message);
        setCollections([]);
        setLoading(false);
        return;
      }

      // LIKES NACHZIEHEN (13.11.2026). Aeltere Konzepte haben ihre Likes beim
      // Speichern nicht mitbekommen. Das Research-Archiv kennt sie -- also
      // hier einmal lesend nachschlagen, ueber die Reel-Adresse. Nur lesen,
      // nichts wird zurueckgeschrieben. Schlaegt es fehl, bleibt der Strich.
      const archivLikes = archivLikesRef.current;
      const ohneLikes = (conceptsResult.data as ConceptRow[])
        .filter((r) => r.source_url && typeof (r.ai_metadata as { likes?: unknown } | null)?.likes !== "number")
        .map((r) => r.source_url as string)
        .filter((u) => !archivLikes.has(u));
      for (const u of ohneLikes) archivLikes.set(u, null);
      for (let i = 0; i < ohneLikes.length; i += 100) {
        const stueck = ohneLikes.slice(i, i + 100);
        const { data: archiv } = await supabase
          .schema("client_os")
          .from("research_feed_items")
          .select("source_url, likes, comments, last_seen_at")
          .eq("workspace_id", workspaceId)
          .in("source_url", stueck)
          .order("last_seen_at", { ascending: true });
        for (const a of (archiv ?? []) as { source_url: string; likes: number | null; comments: number | null }[]) {
          archivLikes.set(a.source_url, { likes: a.likes, comments: a.comments });
        }
      }

      const conceptsByCollectionId = new Map<string, Collection["concepts"]>();
      for (const row of conceptsResult.data as ConceptRow[]) {
        const list = conceptsByCollectionId.get(row.collection_id) ?? [];
        const concept = conceptFromRow(row);
        const ausArchiv = concept.video.likes === undefined ? archivLikes.get(concept.video.sourceUrl) ?? undefined : undefined;
        if (ausArchiv) {
          const verborgen = likesSindVerborgen(ausArchiv.likes, concept.video.viewsRaw);
          concept.video.likes = !verborgen && typeof ausArchiv.likes === "number" ? ausArchiv.likes : undefined;
          if (verborgen) concept.video.likesVerborgen = true;
          concept.video.comments = typeof ausArchiv.comments === "number" ? ausArchiv.comments : undefined;
        }
        list.push(concept);
        conceptsByCollectionId.set(row.collection_id, list);
      }

      const conceptIdsBySubmissionId = new Map<string, string[]>();
      for (const row of submissionConceptsResult.data as SubmissionConceptRow[]) {
        const list = conceptIdsBySubmissionId.get(row.submission_id) ?? [];
        list.push(row.concept_id);
        conceptIdsBySubmissionId.set(row.submission_id, list);
      }

      // Production (06.12.2026): wann ReelForge die Schaetzung ("2 Days")
      // zuletzt eingetragen hat -- die Ereignisse kommen aufsteigend, also
      // gewinnt das juengste. Nur gelesen, an den Ereignissen aendert sich nichts.
      const etaSetOnBySubmissionId = new Map<string, string>();
      for (const row of activityResult.data as ActivityEventRow[]) {
        if (row.event_type === "delivery_eta_set" && row.submission_id) etaSetOnBySubmissionId.set(row.submission_id, tagAusIso(row.created_at));
      }

      const submissionsByCollectionId = new Map<string, Collection["submissions"]>();
      for (const row of submissionsResult.data as SubmissionRow[]) {
        const list = submissionsByCollectionId.get(row.collection_id) ?? [];
        list.push({ ...submissionFromRow(row, conceptIdsBySubmissionId.get(row.id) ?? []), etaSetOn: etaSetOnBySubmissionId.get(row.id) });
        submissionsByCollectionId.set(row.collection_id, list);
      }

      // Uebergaben an Sydney je Collection. Das Datum wird wie bei den
      // normalen Uebergaben aufbereitet, damit beide in denselben Listen
      // nebeneinander stehen koennen.
      const sydByCollectionId = new Map<string, NonNullable<Collection["sydSubmissions"]>>();
      for (const row of (sydResult.data ?? []) as {
        id: string; collection_id: string; created_at: string; status: string | null;
        note: string | null; delivery_url: string | null; updated_at?: string | null;
        favorited?: boolean | null; approved_at?: string | null;
      }[]) {
        const list = sydByCollectionId.get(row.collection_id) ?? [];
        list.push({
          id: row.id,
          collectionId: row.collection_id,
          sentAt: formatTimestampFromIso(row.created_at),
          sentAtIso: row.created_at,
          sentOn: tagAusIso(row.created_at),
          finishedOn: row.status === "Finished" && row.updated_at ? tagAusIso(row.updated_at) : undefined,
          status: row.status ?? "Sent",
          note: row.note ?? undefined,
          deliveryUrl: row.delivery_url ?? undefined,
          favorited: !!row.favorited,
          approvedAt: row.approved_at ?? undefined,
        });
        sydByCollectionId.set(row.collection_id, list);
      }

      const historyByCollectionId = new Map<string, Collection["history"]>();
      for (const row of activityResult.data as ActivityEventRow[]) {
        if (!row.collection_id) continue;
        const list = historyByCollectionId.get(row.collection_id) ?? [];
        list.push(historyEntryFromRow(row));
        historyByCollectionId.set(row.collection_id, list);
      }

      const regenerationsByCollectionId = new Map<string, Collection["regenerationRequests"]>();
      for (const row of regenerationResult.data as RegenerationRequestRow[]) {
        const list = regenerationsByCollectionId.get(row.collection_id) ?? [];
        list.push(regenerationRequestFromRow(row));
        regenerationsByCollectionId.set(row.collection_id, list);
      }

      const rows = collectionsResult.data as CollectionRow[];
      const neu: Collection[] =
        rows.map((row) => {
          const meta = collectionMetaFromRow(row);
          return {
            ...meta,
            history: historyByCollectionId.get(row.id) ?? [],
            concepts: conceptsByCollectionId.get(row.id) ?? [],
            submissions: submissionsByCollectionId.get(row.id) ?? [],
            sydSubmissions: sydByCollectionId.get(row.id) ?? [],
            regenerationRequests: regenerationsByCollectionId.get(row.id) ?? [],
          };
        });
      if (!active) return;
      if (!still) {
        setCollections(neu);
        setLoading(false);
        return;
      }
      // Hintergrund: nur uebernehmen, wenn hier inzwischen nichts geaendert
      // wurde und sich wirklich etwas unterscheidet (sonst kein Neuzeichnen).
      if (lokaleAenderungRef.current.n !== standVorher) return;
      if (JSON.stringify(neu) === JSON.stringify(collectionsRef.current)) return;
      setCollectionsRoh(neu);
      } finally {
        laeuft = false;
      }
    };

    void holen(false);

    // Alle 20 Sekunden, solange das Fenster sichtbar ist, und sofort beim
    // Zurueckkommen in das Fenster.
    let zuletzt = 0;
    const leise = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - zuletzt < 3000) return;
      zuletzt = Date.now();
      void holen(true);
    };
    const uhr = window.setInterval(leise, 20000);
    document.addEventListener("visibilitychange", leise);
    window.addEventListener("focus", leise);

    return () => {
      active = false;
      window.clearInterval(uhr);
      document.removeEventListener("visibilitychange", leise);
      window.removeEventListener("focus", leise);
    };
  }, [workspaceId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Logs a real activity event after its underlying action has already
  // succeeded. A failure here is non-blocking — the real action already
  // happened, so we just skip adding the (cosmetic) history entry rather than
  // surfacing an error for it.
  async function logActivity(
    collectionId: string,
    eventType: Parameters<typeof activityEventInsert>[1],
    message: string,
    submissionId?: string
  ) {
    if (!workspaceId) return;
    const { data } = await supabase
      .schema("client_os")
      .from("activity_events")
      .insert(activityEventInsert(workspaceId, eventType, message, { collectionId, submissionId }))
      .select()
      .single();

    if (data) {
      const entry = historyEntryFromRow(data as ActivityEventRow);
      setCollections((prev) =>
        prev.map((c) => (c.id === collectionId ? { ...c, history: [...c.history, entry] } : c))
      );
    }
  }

  async function applyMetaUpdate(
    collectionId: string,
    patch: Partial<Collection>,
    dbPatch: Record<string, unknown>
  ) {
    const previous = collectionsRef.current;
    setCollections((prev) => prev.map((c) => (c.id === collectionId ? { ...c, ...patch } : c)));
    setSaveError(null);

    const { error: updateError } = await supabase
      .schema("client_os")
      .from("collections")
      .update(dbPatch)
      .eq("id", collectionId);

    if (updateError) {
      setCollections(previous);
      setSaveError("Couldn't save that change — please try again.");
      return false;
    }
    return true;
  }

  // Duplicate-save rule: the same source_url saved twice into the SAME
  // Collection is treated as already-saved, not a new row (enforced for real
  // by a unique index on client_os.concepts(collection_id, source_url), so
  // this local check is just a fast path — concurrent/multi-tab saves still
  // can't create a duplicate). Saving the same source into a DIFFERENT
  // Collection is allowed. No global (cross-collection) dedup exists yet.
  async function addVideoToCollection(
    collectionId: string,
    video: ReelVideo,
    notes?: string,
    creatorId?: string,
    sourceLabel?: string
  ): Promise<{ ok: boolean; error?: string }> {
    // 26.11.2026: meldet jetzt zurueck, ob wirklich gespeichert wurde. Hub und
    // Research zeigten "Saved" bisher sofort beim Klick, auch wenn das
    // Speichern danach scheiterte. "Schon in dieser Collection" zaehlt als
    // gespeichert (stimmt ja).
    const failed = "Couldn't save that concept — please try again.";
    const target = collectionsRef.current.find((c) => c.id === collectionId);
    if (!target || !workspaceId) return { ok: false, error: failed };
    if (target.concepts.some((k) => k.video.sourceUrl && k.video.sourceUrl === video.sourceUrl)) return { ok: true };

    let data: unknown = null;
    let insertError: { code?: string; message?: string } | null = null;
    try {
      const result = await supabase
        .schema("client_os")
        .from("concepts")
        .insert(conceptToInsertRow(video, collectionId, workspaceId, notes, creatorId, sourceLabel))
        .select()
        .single();
      data = result.data;
      insertError = result.error;
    } catch {
      insertError = { message: "network" };
    }

    if (insertError || !data) {
      if (isUniqueViolation(insertError)) return { ok: true }; // already saved into this collection
      setSaveError(failed);
      return { ok: false, error: failed };
    }

    const concept = conceptFromRow(data as ConceptRow);
    setCollections((prev) =>
      prev.map((c) => (c.id === collectionId ? { ...c, concepts: [concept, ...c.concepts] } : c))
    );
    void logActivity(collectionId, "concept_added", "1 concept added");
    cacheThumbnailInBackground(concept.video.id, concept.video.thumbnailUrl);
    if (!concept.video.previewVideoUrl) {
      cacheVideoInBackground(concept.video.id, video.videoUrlKlein ?? video.videoUrl, (url) =>
        setCollections((prev) =>
          prev.map((c) =>
            c.id === collectionId
              ? { ...c, concepts: c.concepts.map((k) => (k.video.id === concept.video.id ? { ...k, video: { ...k.video, previewVideoUrl: url } } : k)) }
              : c
          )
        )
      );
    }
    return { ok: true };
  }

  async function createCollection(
    name: string,
    creatorId: string,
    note: string,
    initialVideo?: ReelVideo,
    conceptNotes?: string,
    conceptCreatorId?: string,
    sourceLabel?: string
  ): Promise<{ id: string | null; error: string | null }> {
    if (!workspaceId) return { id: null, error: "No active workspace." };

    const { data, error: insertError } = await supabase
      .schema("client_os")
      .from("collections")
      .insert({ workspace_id: workspaceId, creator_id: creatorId, name, notes: note })
      .select()
      .single();

    if (insertError || !data) {
      return { id: null, error: insertError?.message ?? "Couldn't create collection." };
    }

    const meta = collectionMetaFromRow(data as CollectionRow);
    let concepts: Collection["concepts"] = [];

    // 26.11.2026: scheitert das erste Konzept, kommt das jetzt als Fehler
    // zurueck (die Collection selbst existiert dann schon und bleibt).
    let conceptError: string | null = null;
    if (initialVideo) {
      let conceptRow: unknown = null;
      try {
        const result = await supabase
          .schema("client_os")
          .from("concepts")
          .insert(conceptToInsertRow(initialVideo, meta.id, workspaceId, conceptNotes, conceptCreatorId, sourceLabel))
          .select()
          .single();
        conceptRow = result.data;
      } catch {
        conceptRow = null;
      }
      if (!conceptRow) {
        conceptError = `Created "${name}", but the reel couldn't be saved into it — pick "${name}" in the list to try again.`;
      }
      if (conceptRow) {
        concepts = [conceptFromRow(conceptRow as ConceptRow)];
        cacheThumbnailInBackground(concepts[0].video.id, concepts[0].video.thumbnailUrl);
        if (!concepts[0].video.previewVideoUrl) {
          const neuId = concepts[0].video.id;
          cacheVideoInBackground(neuId, initialVideo.videoUrlKlein ?? initialVideo.videoUrl, (url) =>
            setCollections((prev) =>
              prev.map((c) =>
                c.id === meta.id
                  ? { ...c, concepts: c.concepts.map((k) => (k.video.id === neuId ? { ...k, video: { ...k.video, previewVideoUrl: url } } : k)) }
                  : c
              )
            )
          );
        }
      }
    }

    const created: Collection = { ...meta, concepts, submissions: [], history: [], regenerationRequests: [] };
    setCollections((prev) => [created, ...prev]);
    void logActivity(meta.id, "collection_created", "Collection created");
    return { id: created.id, error: conceptError };
  }

  // A DB trigger auto-creates every creator's "Quick Saves" collection the
  // moment the creator row is inserted — but that insert happens entirely
  // server-side, so this store's local `collections` state has no idea it
  // exists until the next full fetch. Called right after creating a new
  // creator so a Quick Save right afterward finds it immediately instead of
  // racing the trigger with a client-side createCollection (which would just
  // fail on the same-name unique constraint).
  async function syncQuickSavesForCreator(creatorId: string) {
    if (!workspaceId) return;
    if (collectionsRef.current.some((c) => c.creatorId === creatorId && c.name === "Quick Saves")) return;
    const { data } = await supabase
      .schema("client_os")
      .from("collections")
      .select("*")
      .eq("creator_id", creatorId)
      .eq("name", "Quick Saves")
      .maybeSingle();
    if (!data) return;
    const meta = collectionMetaFromRow(data as CollectionRow);
    setCollections((prev) =>
      prev.some((c) => c.id === meta.id)
        ? prev
        : [{ ...meta, concepts: [], submissions: [], history: [], regenerationRequests: [] }, ...prev]
    );
  }

  // Creates the next numbered version of a Collection's family — the name is
  // always computed here, from the freshest known collections list, at the
  // exact moment of creation. Never accepts a name from the caller, so a
  // stale suggestion computed earlier at render time can never be what
  // actually gets inserted. Guarded against concurrent calls for the same
  // family so two rapid clicks can't both land on e.g. "Foo 3".
  async function createNextVersion(collectionId: string): Promise<{ id: string | null; error: string | null }> {
    const source = collectionsRef.current.find((c) => c.id === collectionId);
    if (!source) return { id: null, error: "Collection not found." };

    const key = `${source.creatorId}::${collectionBaseName(source.name)}`;
    if (pendingVersionKeysRef.current.has(key)) {
      return { id: null, error: null }; // a next-version request for this family is already in flight
    }
    pendingVersionKeysRef.current.add(key);

    try {
      const family = collectionFamily(
        source.name,
        collectionsRef.current.filter((c) => c.creatorId === source.creatorId)
      );
      const name = nextCollectionName(source.name, family.map((f) => f.name));
      return await createCollection(name, source.creatorId, "");
    } finally {
      pendingVersionKeysRef.current.delete(key);
    }
  }

  // A Concept already referenced by a real Submission (client_os.submission_concepts)
  // can't be deleted — the database rejects it (23503, FK ON DELETE RESTRICT)
  // rather than silently stripping it out of submission history. We surface
  // that as a clear, subtle message instead of a generic failure.
  async function removeVideoFromCollection(collectionId: string, videoId: string) {
    const previous = collectionsRef.current;
    const kopieUrl = previous.find((c) => c.id === collectionId)?.concepts.find((k) => k.video.id === videoId)?.video.previewVideoUrl;
    setCollections((prev) =>
      prev.map((c) =>
        c.id === collectionId ? { ...c, concepts: c.concepts.filter((k) => k.video.id !== videoId) } : c
      )
    );

    const { error: deleteError } = await supabase.schema("client_os").from("concepts").delete().eq("id", videoId);

    if (deleteError) {
      setCollections(previous);
      setSaveError(
        isForeignKeyViolation(deleteError)
          ? "This concept was already sent to ReelForge and can't be removed."
          : "Couldn't remove that concept — please try again."
      );
      return;
    }
    void logActivity(collectionId, "concept_removed", "1 concept removed");
    if (kopieUrl && workspaceId) deleteCachedVideoInBackground(kopieUrl, workspaceId);
  }

  async function setConceptStatus(collectionId: string, videoId: string, status: ConceptStatus) {
    const previous = collectionsRef.current;
    const producedAtIso = status === "Used" ? new Date().toISOString() : null;

    setCollections((prev) =>
      prev.map((c) =>
        c.id === collectionId
          ? {
              ...c,
              concepts: c.concepts.map((k) =>
                k.video.id === videoId
                  ? { ...k, status, producedDate: producedAtIso ? formatTimestamp(new Date(producedAtIso)) : undefined }
                  : k
              ),
            }
          : c
      )
    );

    const { error: updateError } = await supabase
      .schema("client_os")
      .from("concepts")
      .update({ status, produced_at: producedAtIso })
      .eq("id", videoId);

    if (updateError) {
      setCollections(previous);
      setSaveError("Couldn't update that concept — please try again.");
      return;
    }

    const eventType = status === "Used" ? "concept_marked_used" : status === "Rejected" ? "concept_rejected" : "concept_marked_unused";
    const message = status === "Used" ? "Concept marked as Used" : status === "Rejected" ? "Concept marked as Rejected" : "Concept marked as Unused";
    void logActivity(collectionId, eventType, message);
  }

  function updateConceptNotes(collectionId: string, videoId: string, notes: string) {
    // Autosaves as the user types, matching the collection-level notes pattern
    // — intentionally not logged to Activity.
    setCollections((prev) =>
      prev.map((c) =>
        c.id === collectionId
          ? { ...c, concepts: c.concepts.map((k) => (k.video.id === videoId ? { ...k, notes } : k)) }
          : c
      )
    );
    void supabase.schema("client_os").from("concepts").update({ notes }).eq("id", videoId);
  }

  // Kalender im Timeline-Reiter (03.12.2026): ein Reel auf einen Tag legen
  // oder wieder herausnehmen (null). Der Tag liegt in ai_metadata.plannedOn
  // -- dort liegen schon die Likes, es braucht keine neue Spalte. Damit die
  // anderen Eintraege darin erhalten bleiben, wird das Feld erst gelesen,
  // dann mit dem neuen Tag zurueckgeschrieben.
  async function planConcept(collectionId: string, videoId: string, plannedOn: string | null) {
    const vorher = collectionsRef.current;
    setCollections((prev) =>
      prev.map((c) =>
        c.id === collectionId
          ? { ...c, concepts: c.concepts.map((k) => (k.video.id === videoId ? { ...k, plannedOn: plannedOn ?? undefined } : k)) }
          : c
      )
    );
    const { data, error: leseFehler } = await supabase
      .schema("client_os")
      .from("concepts")
      .select("ai_metadata")
      .eq("id", videoId)
      .single();
    if (leseFehler) {
      setCollections(vorher);
      setSaveError("Couldn't save the plan. Please try again.");
      return;
    }
    const meta = { ...((data?.ai_metadata as Record<string, unknown> | null) ?? {}) };
    if (plannedOn) meta.plannedOn = plannedOn;
    else delete meta.plannedOn;
    const { error: schreibFehler } = await supabase
      .schema("client_os")
      .from("concepts")
      .update({ ai_metadata: meta })
      .eq("id", videoId);
    if (schreibFehler) {
      setCollections(vorher);
      setSaveError("Couldn't save the plan. Please try again.");
    }
  }

  // Kalender (05.12.2026): ein Reel als gepostet abhaken oder zuruecknehmen.
  // Gleicher Weg wie planConcept: ai_metadata lesen, Feld setzen, zurueck.
  async function markPosted(collectionId: string, videoId: string, postedOn: string | null) {
    const vorher = collectionsRef.current;
    setCollections((prev) =>
      prev.map((c) =>
        c.id === collectionId
          ? { ...c, concepts: c.concepts.map((k) => (k.video.id === videoId ? { ...k, postedOn: postedOn ?? undefined } : k)) }
          : c
      )
    );
    const { data, error: leseFehler } = await supabase
      .schema("client_os")
      .from("concepts")
      .select("ai_metadata")
      .eq("id", videoId)
      .single();
    if (leseFehler) {
      setCollections(vorher);
      setSaveError("Couldn't save. Please try again.");
      return;
    }
    const meta = { ...((data?.ai_metadata as Record<string, unknown> | null) ?? {}) };
    if (postedOn) meta.postedOn = postedOn;
    else delete meta.postedOn;
    const { error: schreibFehler } = await supabase
      .schema("client_os")
      .from("concepts")
      .update({ ai_metadata: meta })
      .eq("id", videoId);
    if (schreibFehler) {
      setCollections(vorher);
      setSaveError("Couldn't save. Please try again.");
    }
  }

  // Sending creates one real Submission row plus one submission_concepts row
  // per included Concept (every non-Rejected concept in the Collection —
  // there's no separate concept-picker UI, matching existing V1 behavior).
  // Sending a Concept does NOT mark it Used — production usage and submission
  // membership are tracked independently. New submissions always start
  // "Sent"; only a future Internal connection (service_role, never the
  // browser) can move them through In Progress / Check Inbox / Finished.
  // Returns the real outcome instead of firing-and-forgetting -- callers
  // (see SendToReelForgePanel) need to know whether the send actually
  // completed before showing a success state, not just that the call was
  // made. Everything below this line -- what gets inserted, when the
  // billing-adjacent status/activity updates run, how a partial link
  // failure is handled -- is unchanged from before; the only difference is
  // reporting the outcome instead of swallowing it.
  // 26.11.2026: Uebergabe und Konzepte entstehen jetzt in EINEM Schritt
  // (client_os.create_submission). Vorher waren es zwei Anfragen: lehnte die
  // Kontingent-Pruefung die Konzepte ab oder brach das Netz dazwischen ab,
  // blieb eine leere Uebergabe stehen, die Collection sprang trotzdem auf
  // "Sent" und die Produktion sah einen leeren Auftrag. Jetzt gilt: entweder
  // alles oder nichts. Die Kennung des Sendeversuchs bleibt bei jedem
  // Wiederholungsversuch gleich, bis ein Senden bestaetigt ist -- ein zweiter
  // Versuch nach einem Netzabbruch legt deshalb nie eine zweite Uebergabe an. Status "Sent",
  // Verlauf und lokale Liste werden erst nach bestaetigtem Erfolg gesetzt.
  async function sendSubmission(collectionId: string, note: string): Promise<{ ok: boolean; error?: string }> {
    const target = collectionsRef.current.find((c) => c.id === collectionId);
    if (!target || !workspaceId) return { ok: false, error: "No active workspace." };
    const included = target.concepts.filter((k) => k.status !== "Rejected");
    if (included.length === 0) return { ok: false, error: "Nothing to send." };

    const requestId = (pendingSendIdsRef.current[collectionId] ??= crypto.randomUUID());
    let submissionRow: unknown = null;
    let rpcError: { message?: string } | null = null;
    try {
      const result = await supabase.schema("client_os").rpc("create_submission", {
        p_request_id: requestId,
        p_collection_id: collectionId,
        p_note: note || null,
        p_concept_ids: included.map((k) => k.video.id),
      });
      submissionRow = result.data;
      rpcError = result.error;
    } catch {
      rpcError = { message: "" };
    }

    if (rpcError || !submissionRow) {
      // Die Kontingent- und Paket-Meldungen der Datenbank sind fuer den Kunden
      // geschrieben und werden unveraendert gezeigt; alles andere (auch ein
      // Netzabbruch) bekommt den allgemeinen Text. Nichts wurde angelegt
      // oder es war schon angelegt -- ein erneuter Versuch ist in beiden
      // Faellen sicher.
      const raw = rpcError?.message ?? "";
      const message = /allowance|subscription has ended/i.test(raw)
        ? raw
        : "Couldn't send to ReelForge — please try again. Trying again won't send it twice.";
      setSaveError(message);
      return { ok: false, error: message };
    }

    delete pendingSendIdsRef.current[collectionId];
    const row = submissionRow as SubmissionRow;
    // 08.12.2026: Lieferungs-Ordner mit je einem Ordner pro Reel sofort
    // anlegen. Laeuft im Hintergrund; der Server legt nie doppelt an.
    void ordnerBeimSendenAnlegen("reelforge", row.id, included.map((k) => k.video.id));
    const alreadyKnown = collectionsRef.current
      .find((c) => c.id === collectionId)
      ?.submissions.some((s) => s.id === row.id);
    if (!alreadyKnown) {
      const submission = submissionFromRow(row, included.map((k) => k.video.id));
      setCollections((prev) =>
        prev.map((c) => (c.id === collectionId ? { ...c, submissions: [...c.submissions, submission] } : c))
      );
      void applyMetaUpdate(collectionId, { status: "Sent" }, { status: "Sent" });
      void logActivity(collectionId, "submission_created", `Submission #${row.index} sent to ReelForge`, row.id);
    }

    return { ok: true };
  }

  // Client-side upload of the actual delivered video for one reel, so the
  // read-only Finished view can show it next to the original reference.
  async function uploadFinishedVideo(
    collectionId: string,
    conceptId: string,
    file: File
  ): Promise<{ error: string | null }> {
    if (!workspaceId) return { error: "No active workspace." };

    const ext = file.name.split(".").pop() || "mp4";
    const path = `${workspaceId}/${conceptId}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("client-os-finished-videos")
      .upload(path, file, { upsert: true, cacheControl: "3600" });

    if (uploadError) return { error: uploadError.message };

    const { data: publicUrlData } = supabase.storage.from("client-os-finished-videos").getPublicUrl(path);
    const url = `${publicUrlData.publicUrl}?v=${Date.now()}`;

    const previous = collectionsRef.current;
    setCollections((prev) =>
      prev.map((c) =>
        c.id === collectionId
          ? { ...c, concepts: c.concepts.map((k) => (k.video.id === conceptId ? { ...k, finishedVideoUrl: url } : k)) }
          : c
      )
    );

    const { error: updateError } = await supabase
      .schema("client_os")
      .from("concepts")
      .update({ finished_video_url: url })
      .eq("id", conceptId);

    if (updateError) {
      setCollections(previous);
      return { error: updateError.message };
    }
    return { error: null };
  }

  // Writes a real row to client_os.regeneration_requests (free/paid decided
  // here, at request time, from the reason) plus the usual activity entry.
  // status starts "Requested" and only a future Internal connection can move
  // it — same system-controlled pattern as Submission.status.
  async function requestRegeneration(
    collectionId: string,
    submissionIndex: number,
    conceptId: string,
    reason: RegenerationReason,
    note: string
  ) {
    if (!workspaceId) return;
    const target = collectionsRef.current.find((c) => c.id === collectionId);
    const submission = target?.submissions.find((s) => s.index === submissionIndex);
    const isFree = isFreeReason(reason);

    const { data, error: insertError } = await supabase
      .schema("client_os")
      .from("regeneration_requests")
      .insert({
        workspace_id: workspaceId,
        collection_id: collectionId,
        submission_id: submission?.id ?? null,
        submission_index: submissionIndex,
        concept_id: conceptId,
        reason,
        is_free: isFree,
        note,
      })
      .select()
      .single();

    if (insertError || !data) {
      setSaveError(
        isUniqueViolation(insertError)
          ? "This reel already has an open regeneration request."
          : "Couldn't send that regeneration request — please try again."
      );
      return;
    }

    const request = regenerationRequestFromRow(data as RegenerationRequestRow);
    setCollections((prev) =>
      prev.map((c) =>
        c.id === collectionId ? { ...c, regenerationRequests: [request, ...c.regenerationRequests] } : c
      )
    );

    const concept = target?.concepts.find((k) => k.video.id === conceptId);
    const reelLabel = concept ? `@${concept.video.username}` : `a reel in Submission #${submissionIndex}`;
    const kind = isFree ? "free replacement" : "possible billable regeneration";
    const message = note
      ? `Regeneration requested for ${reelLabel} (Submission #${submissionIndex}) — ${reason} (${kind}): "${note}"`
      : `Regeneration requested for ${reelLabel} (Submission #${submissionIndex}) — ${reason} (${kind})`;
    void logActivity(collectionId, "regeneration_requested", message, submission?.id);
  }

  // Liegt die Uebergabe bei Sydney statt bei ReelForge? (07.12.2026) Dann
  // speichern Favorit und Freigabe in der Sydney-Tabelle, sonst ging der
  // Knopf ins Leere.
  function istSyd(collectionId: string, submissionId: string) {
    return !!collectionsRef.current
      .find((c) => c.id === collectionId)
      ?.sydSubmissions?.some((s) => s.id === submissionId);
  }

  async function toggleFavoriteSubmission(collectionId: string, submissionId: string, favorited: boolean) {
    const previous = collectionsRef.current;
    const syd = istSyd(collectionId, submissionId);
    setCollections((prev) =>
      prev.map((c) =>
        c.id === collectionId
          ? syd
            ? { ...c, sydSubmissions: (c.sydSubmissions ?? []).map((s) => (s.id === submissionId ? { ...s, favorited } : s)) }
            : { ...c, submissions: c.submissions.map((s) => (s.id === submissionId ? { ...s, favorited } : s)) }
          : c
      )
    );

    const { error: updateError } = await supabase
      .schema("client_os")
      .from(syd ? "syd_submissions" : "submissions")
      .update({ favorited })
      .eq("id", submissionId);

    if (updateError) {
      setCollections(previous);
      setSaveError("Couldn't save that — please try again.");
    }
  }

  async function approveSubmission(collectionId: string, submissionId: string) {
    const previous = collectionsRef.current;
    const approvedAtIso = new Date().toISOString();
    const syd = istSyd(collectionId, submissionId);
    setCollections((prev) =>
      prev.map((c) =>
        c.id === collectionId
          ? syd
            ? {
                ...c,
                sydSubmissions: (c.sydSubmissions ?? []).map((s) =>
                  s.id === submissionId ? { ...s, approvedAt: formatTimestamp(new Date(approvedAtIso)) } : s
                ),
              }
            : {
                ...c,
                submissions: c.submissions.map((s) =>
                  s.id === submissionId ? { ...s, approvedAt: formatTimestamp(new Date(approvedAtIso)) } : s
                ),
              }
          : c
      )
    );

    const { error: updateError } = await supabase
      .schema("client_os")
      .from(syd ? "syd_submissions" : "submissions")
      .update({ approved_at: approvedAtIso })
      .eq("id", submissionId);

    if (updateError) {
      setCollections(previous);
      setSaveError("Couldn't approve that — please try again.");
      return false;
    }
    // Erfolg zurueckmelden, damit das Dashboard einen Fehler an Ort und
    // Stelle zeigen kann. Die Library ignoriert den Wert wie bisher.
    return true;
  }

  function updateNotes(collectionId: string, notes: string) {
    // Autosaves as the user types — intentionally not logged to Activity.
    void applyMetaUpdate(collectionId, { notes }, { notes });
  }

  // Deadline und Prioritaet (13.11.2026). Gleicher Weg wie Notizen und Name:
  // sofort im Bild, bei einem Fehler zurueck und eine Meldung.
  async function setPlanning(
    collectionId: string,
    patch: { deadline?: string | null; priority?: CollectionPriority | null }
  ) {
    const lokal: Partial<Collection> = {};
    const db: Record<string, unknown> = {};
    if ("deadline" in patch) {
      lokal.deadline = patch.deadline ?? undefined;
      db.deadline = patch.deadline ?? null;
    }
    if ("priority" in patch) {
      lokal.priority = patch.priority ?? undefined;
      db.priority = patch.priority ?? null;
    }
    return applyMetaUpdate(collectionId, lokal, db);
  }

  async function updateStatus(collectionId: string, status: CollectionStatus) {
    const ok = await applyMetaUpdate(collectionId, { status }, { status });
    if (ok) void logActivity(collectionId, "collection_status_changed", `Marked ${status}`);
  }

  async function renameCollection(collectionId: string, name: string) {
    const ok = await applyMetaUpdate(collectionId, { name }, { name });
    if (ok) void logActivity(collectionId, "collection_renamed", `Renamed to "${name}"`);
  }

  async function duplicateCollection(
    collectionId: string,
    targetName?: string
  ): Promise<{ id: string | null }> {
    const source = collectionsRef.current.find((c) => c.id === collectionId);
    if (!source || !workspaceId) return { id: null };

    const { data, error: insertError } = await supabase
      .schema("client_os")
      .from("collections")
      .insert({
        workspace_id: workspaceId,
        creator_id: source.creatorId,
        name: targetName || `${source.name} copy`,
        notes: source.notes,
        status: "Draft",
      })
      .select()
      .single();

    if (insertError || !data) {
      setSaveError("Couldn't duplicate that collection — please try again.");
      return { id: null };
    }

    const meta = collectionMetaFromRow(data as CollectionRow);

    // Duplicating a Collection duplicates its Concept rows too — otherwise the
    // copy would show concepts locally that don't actually exist under its new
    // collection_id, and they'd vanish on refresh. Submissions are NOT copied —
    // a duplicate is a fresh Draft with no submission history of its own.
    let concepts: Collection["concepts"] = [];
    if (source.concepts.length > 0) {
      const { data: conceptRows } = await supabase
        .schema("client_os")
        .from("concepts")
        .insert(source.concepts.map((k) => conceptToInsertRow(k.video, meta.id, workspaceId, k.notes, k.creatorId)))
        .select();
      if (conceptRows) {
        concepts = (conceptRows as ConceptRow[]).map(conceptFromRow);
        for (const c of concepts) cacheThumbnailInBackground(c.video.id, c.video.thumbnailUrl);
      }
    }

    const copy: Collection = { ...meta, concepts, submissions: [], history: [], regenerationRequests: [] };
    setCollections((prev) => [copy, ...prev]);

    const suffix = concepts.length > 0 ? ` with ${concepts.length} concept${concepts.length === 1 ? "" : "s"}` : "";
    void logActivity(meta.id, "collection_created", `Duplicated from "${source.name}"${suffix}`);
    return { id: meta.id };
  }

  // Moves a not-yet-submitted Concept into another creator's Collection
  // (defaulting to their Quick Saves). Only safe before the first Submission
  // — once a Concept has real production/billing history tied to it, its
  // Collection can't change out from under that history, so this is blocked
  // client-side (checked against already-loaded Submissions, same source of
  // truth CollectionWorkspace uses for its own "submitted" badge) in favor
  // of assignConceptToCreator below.
  async function reassignConceptCreator(
    sourceCollectionId: string,
    videoId: string,
    targetCreatorId: string,
    targetCollectionId?: string
  ): Promise<{ error: string | null }> {
    const source = collectionsRef.current.find((c) => c.id === sourceCollectionId);
    const concept = source?.concepts.find((k) => k.video.id === videoId);
    if (!source || !concept) return { error: "Couldn't find that concept." };

    const alreadySubmitted = source.submissions.some((s) => s.conceptIds.includes(videoId));
    if (alreadySubmitted) {
      return {
        error: "This reel has already been sent to production — assign it to another creator instead to keep both production histories clean.",
      };
    }

    const target =
      (targetCollectionId && collectionsRef.current.find((c) => c.id === targetCollectionId)) ||
      collectionsRef.current.find((c) => c.creatorId === targetCreatorId && c.name === "Quick Saves");
    if (!target) return { error: "Couldn't find a collection for that creator." };

    const { error: updateError } = await supabase
      .schema("client_os")
      .from("concepts")
      .update({ collection_id: target.id, creator_id: null })
      .eq("id", videoId)
      .eq("collection_id", sourceCollectionId);

    if (updateError) {
      return {
        error: isUniqueViolation(updateError)
          ? `Already saved in ${target.name}.`
          : "Couldn't move that concept — please try again.",
      };
    }

    setCollections((prev) =>
      prev.map((c) => {
        if (c.id === sourceCollectionId) return { ...c, concepts: c.concepts.filter((k) => k.video.id !== videoId) };
        if (c.id === target.id) return { ...c, concepts: [{ ...concept, creatorId: undefined }, ...c.concepts] };
        return c;
      })
    );
    void logActivity(sourceCollectionId, "concept_removed", `1 concept moved to ${target.name}`);
    void logActivity(target.id, "concept_added", `1 concept moved from ${source.name}`);
    return { error: null };
  }

  // Gives another creator their own independent copy of a reel/reference —
  // the real mechanism behind "use this idea for more than one creator."
  // Always allowed, even after the original has been produced/delivered,
  // because it creates a brand-new Concept row with its own id, so each
  // creator gets an independently trackable (and independently billable)
  // production going forward. Notes are deliberately NOT copied — they're
  // usually creator-specific creative direction that wouldn't apply to
  // someone else; the new assignment starts with a clean slate.
  async function assignConceptToCreator(
    sourceVideoId: string,
    targetCreatorId: string,
    targetCollectionId?: string
  ): Promise<{ error: string | null }> {
    if (!workspaceId) return { error: "No active workspace." };
    const source = collectionsRef.current.find((c) => c.concepts.some((k) => k.video.id === sourceVideoId));
    const concept = source?.concepts.find((k) => k.video.id === sourceVideoId);
    if (!source || !concept) return { error: "Couldn't find that concept." };

    const target =
      (targetCollectionId && collectionsRef.current.find((c) => c.id === targetCollectionId)) ||
      collectionsRef.current.find((c) => c.creatorId === targetCreatorId && c.name === "Quick Saves");
    if (!target) return { error: "Couldn't find a collection for that creator." };

    if (target.concepts.some((k) => k.video.sourceUrl && k.video.sourceUrl === concept.video.sourceUrl)) {
      return { error: `Already saved in ${target.name}.` };
    }

    const { data, error: insertError } = await supabase
      .schema("client_os")
      .from("concepts")
      .insert(conceptToInsertRow(concept.video, target.id, workspaceId, undefined, undefined, concept.sourceLabel))
      .select()
      .single();

    if (insertError || !data) {
      return {
        error: isUniqueViolation(insertError) ? `Already saved in ${target.name}.` : "Couldn't assign that concept — please try again.",
      };
    }

    const newConcept = conceptFromRow(data as ConceptRow);
    setCollections((prev) => prev.map((c) => (c.id === target.id ? { ...c, concepts: [newConcept, ...c.concepts] } : c)));
    void logActivity(target.id, "concept_added", `1 concept assigned from ${source.name}`);
    cacheThumbnailInBackground(newConcept.video.id, newConcept.video.thumbnailUrl);
    return { error: null };
  }

  async function deleteCollection(collectionId: string) {
    const previous = collectionsRef.current;
    setCollections((prev) => prev.filter((c) => c.id !== collectionId));

    const { error: deleteError } = await supabase
      .schema("client_os")
      .from("collections")
      .delete()
      .eq("id", collectionId);

    // 23503 heisst: etwas zeigt noch darauf. Bei einer Collection ist das
    // kein Zufall, sondern der Normalfall, sobald sie einmal in Production
    // war oder an Sydney bzw. einen Kunden ging -- deren Belege haengen an
    // ihren Konzepten. Vorher endete das in "please try again", was nie
    // klappen konnte, egal wie oft man drueckte.
    //
    // Also: sie verschwindet aus der Collections-Ansicht, bleibt aber dort
    // erreichbar, wo sie gebraucht wird. Production, Library und die
    // Uebergaben behalten alles, auch zum Anklicken.
    if (deleteError?.code === "23503") {
      const jetzt = new Date().toISOString();
      const { error: hideError } = await supabase
        .schema("client_os")
        .from("collections")
        .update({ deleted_at: jetzt })
        .eq("id", collectionId);
      if (hideError) {
        setCollections(previous);
        setSaveError("Diese Collection liess sich nicht entfernen. Bitte noch einmal versuchen.");
        return;
      }
      // Nicht aus dem Bestand werfen: Production oeffnet sie weiter ueber
      // ihre Kennung. Nur markieren -- die Collections-Ansicht blendet sie
      // daraufhin aus.
      setCollections(previous.map((c) => (c.id === collectionId ? { ...c, deletedAt: jetzt } : c)));
      setSaveError(null);
      return;
    }

    if (deleteError) {
      setCollections(previous);
      setSaveError("Couldn't delete that collection — please try again.");
    }
  }

  // Archiving/restoring is always a whole-family action — every version of
  // "Foo", "Foo 2", "Foo 3", ... moves together, never just the one the
  // client happened to click on. Both resolve the family fresh from
  // collectionsRef.current, same as createNextVersion, rather than trusting
  // a list handed in from render time.
  async function archiveCollectionFamily(collectionId: string) {
    const source = collectionsRef.current.find((c) => c.id === collectionId);
    if (!source) return;
    const family = collectionFamily(
      source.name,
      collectionsRef.current.filter((c) => c.creatorId === source.creatorId)
    );
    const ids = family.map((f) => f.id);
    const archivedAtIso = new Date().toISOString();

    const previous = collectionsRef.current;
    setCollections((prev) => prev.map((c) => (ids.includes(c.id) ? { ...c, archivedAt: archivedAtIso } : c)));

    const { error: updateError } = await supabase
      .schema("client_os")
      .from("collections")
      .update({ archived_at: archivedAtIso })
      .in("id", ids);

    if (updateError) {
      setCollections(previous);
      setSaveError("Couldn't archive that collection — please try again.");
      return;
    }
    void logActivity(collectionId, "collection_status_changed", `Archived "${collectionBaseName(source.name)}"`);
  }

  // Nur diese eine Version. Die Sammlung bleibt aktiv, solange noch eine
  // andere Version uebrig ist -- deshalb der Riegel unten: die letzte
  // verbliebene laesst sich hier nicht wegarchivieren, dafuer gibt es
  // "Archive collection". Die Oberflaeche blendet die Aktion dann ohnehin
  // aus, der Riegel ist die zweite Sicherung.
  //
  // Im Archiv bleibt eine so archivierte Version ein Teil ihrer Sammlung,
  // keine eigenstaendige: die Zusammenfassung laeuft ueber den Namensstamm
  // (siehe groupCollectionsByFamily), nicht ueber ein gespeichertes Merkmal.
  async function archiveCollectionVersion(collectionId: string) {
    const source = collectionsRef.current.find((c) => c.id === collectionId);
    if (!source) return;
    const aktive = collectionFamily(
      source.name,
      collectionsRef.current.filter((c) => c.creatorId === source.creatorId)
    ).filter((f) => !f.archivedAt);
    if (aktive.length <= 1) return;

    const archivedAtIso = new Date().toISOString();
    const previous = collectionsRef.current;
    setCollections((prev) =>
      prev.map((c) => (c.id === collectionId ? { ...c, archivedAt: archivedAtIso } : c))
    );

    const { error: updateError } = await supabase
      .schema("client_os")
      .from("collections")
      .update({ archived_at: archivedAtIso })
      .eq("id", collectionId);

    if (updateError) {
      setCollections(previous);
      setSaveError("Couldn't archive that version — please try again.");
      return;
    }
    void logActivity(collectionId, "collection_status_changed", `Archived version "${source.name}"`);
  }

  async function restoreCollectionFamily(collectionId: string) {
    const source = collectionsRef.current.find((c) => c.id === collectionId);
    if (!source) return;
    const family = collectionFamily(
      source.name,
      collectionsRef.current.filter((c) => c.creatorId === source.creatorId)
    );
    const ids = family.map((f) => f.id);

    const previous = collectionsRef.current;
    setCollections((prev) => prev.map((c) => (ids.includes(c.id) ? { ...c, archivedAt: undefined } : c)));

    const { error: updateError } = await supabase
      .schema("client_os")
      .from("collections")
      .update({ archived_at: null })
      .in("id", ids);

    if (updateError) {
      setCollections(previous);
      setSaveError("Couldn't restore that collection — please try again.");
      return;
    }
    void logActivity(collectionId, "collection_status_changed", `Restored "${collectionBaseName(source.name)}"`);
  }

  function clearSaveError() {
    setSaveError(null);
  }

  // Entfernte Collections tauchen in KEINER Liste mehr auf -- und zwar
  // hier an der Quelle, nicht an jeder der fuenfzehn Stellen, die diese
  // Liste lesen. Genau daran ist es beim ersten Anlauf gescheitert: in den
  // Collections ausgeblendet, im Fenster "Lara's collections" unter
  // Research Accounts aber weiter aufgefuehrt.
  //
  // `alleCollections` behaelt den vollstaendigen Bestand. Das braucht
  // genau eine Stelle: das Oeffnen einer Collection ueber ihre Kennung,
  // etwa aus Production heraus. Entfernt heisst "nicht mehr in der
  // Uebersicht", nicht "aus der Vergangenheit verschwunden".
  const sichtbareCollections = useMemo(
    () => collections.filter((c) => !c.deletedAt),
    [collections]
  );

  // Nach dem Senden an Sydney sofort sichtbar machen (05.12.2026): die
  // Uebergabe wird lokal vermerkt, damit die Kacheln gleich "Sent" zeigen
  // und nicht erst nach dem Neuladen. Beim naechsten Laden ersetzt die
  // echte Zeile diesen Vermerk.
  function merkeSydUebergabe(collectionId: string, id?: string) {
    const jetzt = new Date().toISOString();
    setCollections((prev) =>
      prev.map((c) =>
        c.id === collectionId
          ? {
              ...c,
              sydSubmissions: [
                ...(c.sydSubmissions ?? []),
                {
                  id: id ?? `lokal-${jetzt}`,
                  collectionId,
                  sentAt: formatTimestampFromIso(jetzt),
                  sentAtIso: jetzt,
                  sentOn: tagAusIso(jetzt),
                  status: "Sent",
                },
              ],
            }
          : c
      )
    );
  }

  return {
    collections: sichtbareCollections,
    alleCollections: collections,
    loading,
    error,
    saveError,
    clearSaveError,
    addVideoToCollection,
    createCollection,
    syncQuickSavesForCreator,
    createNextVersion,
    removeVideoFromCollection,
    setConceptStatus,
    updateConceptNotes,
    planConcept,
    markPosted,
    requestRegeneration,
    toggleFavoriteSubmission,
    approveSubmission,
    uploadFinishedVideo,
    sendSubmission,
    updateNotes,
    setPlanning,
    updateStatus,
    renameCollection,
    duplicateCollection,
    reassignConceptCreator,
    assignConceptToCreator,
    deleteCollection,
    archiveCollectionFamily,
    archiveCollectionVersion,
    restoreCollectionFamily,
    merkeSydUebergabe,
  };
}

export type CollectionsStore = ReturnType<typeof useCollectionsStore>;
