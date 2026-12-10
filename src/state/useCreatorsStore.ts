import { useEffect, useRef, useState } from "react";
import { useLeiseAktualisieren } from "./useLeiseAktualisieren";
import { supabase } from "../lib/supabase";
import { creatorFromRow, type CreatorRow } from "../lib/creatorMapping";
import type { Creator, ContentStyle, Setting } from "../types";

// snake_case DB column for every generically-editable Creator field —
// keeps updateField's call sites short without losing type safety on `field`.
const FIELD_COLUMNS: Partial<Record<keyof Creator, string>> = {
  bodyNotes: "body_notes",
  tattooNotes: "tattoo_notes",
  identityNotes: "identity_notes",
  preferredOutfits: "preferred_outfits",
  settingNotes: "setting_notes",
  preferredLanguage: "preferred_language",
  contentDos: "content_dos",
  contentDonts: "content_donts",
  brandDirection: "brand_direction",
  clientNotes: "client_notes",
  aiBrainEnabled: "ai_brain_enabled",
};

/**
 * Creators for the active workspace, backed by client_os.creators.
 * Creative Profile edits (traits, direction, styles, talking/setting) are
 * applied optimistically for a responsive feel, then persisted — a failed
 * write rolls the local state back and surfaces `saveError`. Creation is a
 * plain confirmed write (simpler, and it's a rarer action).
 */
export function useCreatorsStore(workspaceId: string | undefined) {
  const [creators, setCreatorsRoh] = useState<Creator[]>([]);
  // Eigene Aenderungen mitzaehlen, damit ein Hintergrundabruf sie nicht
  // ueberschreibt (siehe useCollectionsStore, 05.12.2026).
  const lokaleAenderungRef = useRef({ n: 0, zuletzt: 0 });
  const setCreators: typeof setCreatorsRoh = (u) => {
    lokaleAenderungRef.current = { n: lokaleAenderungRef.current.n + 1, zuletzt: Date.now() };
    setCreatorsRoh(u);
  };
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const creatorsRef = useRef<Creator[]>([]);
  creatorsRef.current = creators;

  useEffect(() => {
    if (!workspaceId) {
      setCreators([]);
      setLoading(false);
      setError(null);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    (async () => {
      const { data, error: fetchError } = await supabase
        .schema("client_os")
        .from("creators")
        .select("*")
        .eq("workspace_id", workspaceId)
        // Die selbst gezogene Reihenfolge zuerst; wer noch keine hat, haengt
        // alphabetisch hinten an. So springt nichts, solange niemand zieht.
        .order("sort_order", { ascending: true, nullsFirst: false })
        .order("name", { ascending: true });

      if (!active) return;

      if (fetchError) {
        setError(fetchError.message);
        setCreators([]);
      } else {
        setCreators((data as CreatorRow[]).map(creatorFromRow));
      }
      setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, [workspaceId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Leise im Hintergrund neu holen (Aenderungen von anderen Geraeten oder
  // aus dem Team), ohne Nachladen der Seite.
  useLeiseAktualisieren(async () => {
    if (!workspaceId || loading) return;
    if (Date.now() - lokaleAenderungRef.current.zuletzt < 5000) return;
    const vorher = lokaleAenderungRef.current.n;
    const { data, error: e } = await supabase
      .schema("client_os")
      .from("creators")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("sort_order", { ascending: true, nullsFirst: false })
      .order("name", { ascending: true });
    if (e || !data || lokaleAenderungRef.current.n !== vorher) return;
    const neu = (data as CreatorRow[]).map(creatorFromRow);
    if (JSON.stringify(neu) !== JSON.stringify(creatorsRef.current)) setCreatorsRoh(neu);
  }, !!workspaceId);

  async function applyUpdate(
    creatorId: string,
    patch: Partial<Creator>,
    dbPatch: Record<string, unknown>
  ) {
    const previous = creatorsRef.current;
    setCreators((prev) => prev.map((c) => (c.id === creatorId ? { ...c, ...patch } : c)));
    setSaveError(null);

    const { error: updateError } = await supabase
      .schema("client_os")
      .from("creators")
      .update(dbPatch)
      .eq("id", creatorId);

    if (updateError) {
      setCreators(previous);
      setSaveError("Couldn't save that change — please try again.");
    }
  }

  function updateTraits(creatorId: string, traits: string[]) {
    void applyUpdate(creatorId, { traits }, { traits });
  }

  function updateCreativeDirection(creatorId: string, creativeDirection: string) {
    void applyUpdate(creatorId, { creativeDirection }, { creative_direction: creativeDirection });
  }

  function updatePreferredStyles(creatorId: string, preferredStyles: ContentStyle[]) {
    void applyUpdate(creatorId, { preferredStyles }, { preferred_styles: preferredStyles });
  }

  function updateAvoidedStyles(creatorId: string, avoidedStyles: string[]) {
    void applyUpdate(creatorId, { avoidedStyles }, { avoided_styles: avoidedStyles });
  }

  function updatePreferredTalking(creatorId: string, preferredTalking: Creator["preferredTalking"]) {
    void applyUpdate(creatorId, { preferredTalking }, { preferred_talking: preferredTalking });
  }

  function updatePreferredSetting(creatorId: string, preferredSetting: Setting | "Any") {
    void applyUpdate(creatorId, { preferredSetting }, { preferred_setting: preferredSetting });
  }

  function updateField<K extends keyof Creator>(creatorId: string, field: K, value: Creator[K]) {
    const column = FIELD_COLUMNS[field];
    if (!column) return;
    void applyUpdate(creatorId, { [field]: value } as Partial<Creator>, { [column]: value });
  }

  async function uploadReferencePhoto(creatorId: string, file: File): Promise<{ error: string | null }> {
    if (!workspaceId) return { error: "No active workspace." };
    const current = creatorsRef.current.find((c) => c.id === creatorId);
    if (!current) return { error: "Creator not found." };
    if (current.referencePhotos.length >= 5) return { error: "Up to 5 reference photos." };

    const ext = file.name.split(".").pop() || "jpg";
    const path = `${workspaceId}/${creatorId}/${Date.now()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("client-os-creator-references")
      .upload(path, file, { cacheControl: "3600" });

    if (uploadError) return { error: uploadError.message };

    const { data: publicUrlData } = supabase.storage.from("client-os-creator-references").getPublicUrl(path);
    const referencePhotos = [...current.referencePhotos, publicUrlData.publicUrl];
    await applyUpdate(creatorId, { referencePhotos }, { reference_photo_urls: referencePhotos });
    return { error: null };
  }

  function removeReferencePhoto(creatorId: string, url: string) {
    const current = creatorsRef.current.find((c) => c.id === creatorId);
    if (!current) return;
    const referencePhotos = current.referencePhotos.filter((u) => u !== url);
    void applyUpdate(creatorId, { referencePhotos }, { reference_photo_urls: referencePhotos });
  }

  async function uploadProfileImage(creatorId: string, file: File): Promise<{ error: string | null }> {
    if (!workspaceId) return { error: "No active workspace." };

    const ext = file.name.split(".").pop() || "jpg";
    const path = `${workspaceId}/${creatorId}/avatar.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("client-os-creator-avatars")
      .upload(path, file, { upsert: true, cacheControl: "3600" });

    if (uploadError) {
      return { error: uploadError.message };
    }

    const { data: publicUrlData } = supabase.storage.from("client-os-creator-avatars").getPublicUrl(path);
    // Cache-bust so the new image shows immediately even though the path is
    // stable (upsert overwrites the same object on re-upload).
    const url = `${publicUrlData.publicUrl}?v=${Date.now()}`;

    await applyUpdate(creatorId, { profileImage: url }, { profile_image_url: url });
    return { error: null };
  }

  async function createCreator(name: string, handle: string): Promise<{ id: string | null; error: string | null }> {
    if (!workspaceId) return { id: null, error: "No active workspace." };

    const { data, error: insertError } = await supabase
      .schema("client_os")
      .from("creators")
      .insert({ workspace_id: workspaceId, name, handle: handle || null })
      .select()
      .single();

    if (insertError || !data) {
      return { id: null, error: insertError?.message ?? "Couldn't create creator." };
    }

    const created = creatorFromRow(data as CreatorRow);
    setCreators((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
    return { id: created.id, error: null };
  }

  // Die neue Reihenfolge festschreiben. Die Anzeige springt sofort um, die
  // Datenbank zieht nach -- wer zieht, soll nicht auf das Netz warten.
  // Abstaende von 10, damit ein spaeteres Einsortieren dazwischen passt,
  // ohne alles neu durchzunummerieren.
  async function reihenfolgeSetzen(ids: string[], feld: "creators" | "collections" = "creators") {
    const spalte = feld === "collections" ? "collections_sort_order" : "sort_order";
    const platz = new Map(ids.map((id, i) => [id, (i + 1) * 10]));
    setCreators((bisher) => {
      const naechste = bisher.map((c) =>
        platz.has(c.id)
          ? feld === "collections"
            ? { ...c, collectionsSortOrder: platz.get(c.id) }
            : { ...c, sortOrder: platz.get(c.id) }
          : c
      );
      // Nur die Creators-Reihenfolge bestimmt, wie der Bestand selbst
      // liegt. Die Collections-Seite sortiert sich daraus selbst -- sonst
      // wuerde ein Zug dort die Creators-Seite umwerfen, und genau das
      // sollen die beiden ja nicht tun.
      return feld === "collections"
        ? naechste
        : [...naechste].sort(
            (a, b) => (a.sortOrder ?? 1e9) - (b.sortOrder ?? 1e9) || a.name.localeCompare(b.name)
          );
    });
    for (const [id, pos] of platz) {
      const { error: err } = await supabase
        .schema("client_os")
        .from("creators")
        .update({ [spalte]: pos })
        .eq("id", id);
      if (err) { setSaveError(err.message); return; }
    }
  }

  // Die gezogene Reihenfolge der Collections einer Creatorin festschreiben.
  // Gespeichert beim Creator, nicht an den Collections: an den Collections
  // setzt jede Aenderung "zuletzt bearbeitet" neu, und nach einem Zug
  // stuende dann ueberall "Edited just now". Anzeige springt sofort um.
  async function collectionReihenfolgeSetzen(creatorId: string, ids: string[]) {
    setCreators((bisher) => bisher.map((c) => (c.id === creatorId ? { ...c, collectionOrder: ids } : c)));
    const { error: err } = await supabase
      .schema("client_os")
      .from("creators")
      .update({ collection_order: ids })
      .eq("id", creatorId);
    if (err) setSaveError(err.message);
  }

  return {
    creators,
    loading,
    reihenfolgeSetzen,
    collectionReihenfolgeSetzen,
    error,
    saveError,
    updateTraits,
    updateCreativeDirection,
    updatePreferredStyles,
    updateAvoidedStyles,
    updatePreferredTalking,
    updatePreferredSetting,
    updateField,
    uploadProfileImage,
    uploadReferencePhoto,
    removeReferencePhoto,
    createCreator,
  };
}

export type CreatorsStore = ReturnType<typeof useCreatorsStore>;
