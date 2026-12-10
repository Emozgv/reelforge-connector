import { useEffect, useState } from "react";
import { useLeiseAktualisieren } from "./useLeiseAktualisieren";
import { supabase } from "../lib/supabase";
import { formatRelativeTime } from "../lib/relativeTime";
import type { ActivityEventType } from "../lib/activityMapping";

export interface ActivityFeedItem {
  id: string;
  message: string;
  collectionId: string | null;
  eventType: ActivityEventType;
  createdAtRaw: string;
  relativeTime: string;
}

/**
 * Workspace-wide activity feed (not scoped to one Collection) — same
 * client_os.activity_events rows a Collection's History panel reads, just
 * queried across the whole workspace and capped to the most recent N, for
 * the Dashboard's "Recent activity" list.
 */
export function useActivityFeed(workspaceId: string | undefined, limit = 12) {
  const [items, setItems] = useState<ActivityFeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  // Ob das Laden scheiterte. Vorher wurde ein Fehler still als "nichts
  // passiert" angezeigt.
  const [error, setError] = useState<string | null>(null);
  // Leises Aktualisieren (05.12.2026): jeder Schlag holt die Liste neu,
  // ohne Ladeanzeige.
  const [schlag, setSchlag] = useState(0);
  useLeiseAktualisieren(() => setSchlag((n) => n + 1), !!workspaceId);

  useEffect(() => {
    if (!workspaceId) {
      setItems([]);
      setLoading(false);
      return;
    }

    let active = true;
    if (schlag === 0) setLoading(true);

    (async () => {
      const { data, error: e } = await supabase
        .schema("client_os")
        .from("activity_events")
        .select("id, message, collection_id, event_type, created_at")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(limit);

      if (!active) return;
      if (e && schlag > 0) return;
      setError(e ? e.message : null);
      const neu: ActivityFeedItem[] =
        (data ?? []).map((row) => ({
          id: row.id as string,
          message: row.message as string,
          collectionId: row.collection_id as string | null,
          eventType: row.event_type as ActivityEventType,
          createdAtRaw: row.created_at as string,
          relativeTime: formatRelativeTime(row.created_at as string),
        }));
      setItems((prev) => (JSON.stringify(prev) === JSON.stringify(neu) ? prev : neu));
      setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, [workspaceId, limit, schlag]); // eslint-disable-line react-hooks/exhaustive-deps

  return { items, loading, error };
}
