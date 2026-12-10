import { useMemo, useState } from "react";
import { FolderHeart, Plus, Archive, ArchiveRestore, ChevronRight } from "../../lib/icons";
import "../../styles/familie.css";
import type { Creator } from "../../types";
import type { CollectionsStore } from "../../state/useCollectionsStore";
import { familienSortieren, groupCollectionsByFamily } from "../../lib/collectionNaming";
import { supabase } from "../../lib/supabase";
import { ordnerBeimSendenAnlegen } from "../../lib/lieferOrdner";
import { CreatorFilterBar } from "./CreatorFilterBar";
import { CollectionCard } from "./CollectionCard";
import { CollectionWorkspace } from "./CollectionWorkspace";
import { NewCollectionPanel } from "./NewCollectionPanel";


export function CollectionsPage({
  workspaceId,
  creators,
  onReorderCreators,
  onReorderCollections,
  collectionsStore,
  openCollectionId,
  onOpenCollectionIdChange,
  onCloseCollection,
  backLabel,
  isSydOwner,
  onOpenCreator,
}: {
  // Nur fuer die Reel-Notiz im Player durchgereicht -- sie wird je
  // Workspace und Reel gespeichert.
  workspaceId?: string;
  creators: Creator[];
  collectionsStore: CollectionsStore;
  // Controlled from App so other pages (e.g. a creator's profile) can deep-link
  // straight into a specific collection's workspace.
  openCollectionId: string | null;
  onOpenCollectionIdChange: (id: string | null) => void;
  // Leaving the workspace entirely (the "Back" button) — respects wherever the
  // Collection was opened from, unlike onOpenCollectionIdChange(null) which is
  // used for in-page navigation (switching tabs, opening a different row).
  onCloseCollection: () => void;
  backLabel: string;
  // Gates the private SYD send button — UI hint only, create_syd_submission
  // re-checks client_os.is_syd_owner() server-side regardless.
  isSydOwner?: boolean;
  // Figma's per-creator "View creator" button (node 3368:64). Reuses the
  // Creators page's own already-existing deep link (App's openCreatorId) —
  // no new navigation concept, and the button simply isn't rendered when the
  // host doesn't provide one.
  onOpenCreator?: (creatorId: string) => void;
  // Fehlt sie, gibt es keine Greifflaeche -- die Reihenfolge bleibt dann
  // einfach wie bisher, statt dass ein Griff ins Leere laeuft.
  onReorderCreators?: (ids: string[]) => void | Promise<void>;
  // Reihenfolge der Collections innerhalb einer Creatorin (03.12.2026).
  // Fehlt sie, gibt es an den Karten keinen Griff.
  onReorderCollections?: (creatorId: string, familyKeys: string[]) => void | Promise<void>;
}) {
  const { collections, renameCollection, duplicateCollection, deleteCollection } = collectionsStore;
  const [activeCreatorId, setActiveCreatorId] = useState<string | "all">("all");
  const [createOpen, setCreateOpen] = useState(false);
  // Archiving is a whole-family action (see collectionsStore.archiveCollectionFamily),
  // so this is a simple binary view split, not a per-row filter.
  const [viewMode, setViewMode] = useState<"active" | "archived">("active");
  // Welche Version eine Sammlung gerade zeigt. In der Uebersicht waehlt das
  // Versionsmenue nur aus, es oeffnet nicht — geoeffnet wird ausschliesslich
  // ueber die Karte selbst. Im Workspace bleibt das Menue wie es war: dort
  // wechselt es weiterhin direkt die geoeffnete Version.
  //
  // Schluessel ist die aelteste Version der Reihe, weil die stabil bleibt,
  // egal welche gerade gewaehlt ist — eine Auswahl ueberlebt damit auch das
  // Filtern nach Creator oder den Wechsel ins Archiv und zurueck.
  const [selectedVersion, setSelectedVersion] = useState<Record<string, string>>({});
  const activeCollectionId = openCollectionId;
  const setActiveCollectionId = (id: string | null) => {
    collectionsStore.clearSaveError();
    onOpenCollectionIdChange(id);
  };

  // Ziehen und Ablegen der Creator-Bloecke. `gezogen` ist der Block an der
  // Maus, `ueber` der, auf dem er gerade schwebt -- daraus entsteht die
  // Vorschau, damit man vor dem Loslassen sieht, wo er landet.
  const [gezogen, setGezogen] = useState<string | null>(null);
  // Nicht nur WELCHER Block, sondern auch OB darueber oder darunter
  // eingesetzt wird -- entschieden danach, in welcher Haelfte die Maus
  // steht. Ein Rahmen um den Zielblock sagt das nicht; ein Strich an der
  // Kante zeigt genau die Luecke, in die der Block faellt.
  const [ueber, setUeber] = useState<{ id: string; oben: boolean } | null>(null);
  // Dasselbe fuer die Collection-Karten innerhalb einer Creatorin. Karten
  // stehen nebeneinander, darum entscheidet hier links/rechts statt oben/unten.
  const [karteGezogen, setKarteGezogen] = useState<{ creatorId: string; key: string } | null>(null);
  const [karteUeber, setKarteUeber] = useState<{ key: string; links: boolean } | null>(null);

  // Diese Seite hat ihre eigene Reihenfolge -- unabhaengig von der auf der
  // Creators-Seite. Ein Zug hier wirft die dortige nicht um und umgekehrt.
  const nachEigenerFolge = useMemo(
    () =>
      [...creators].sort(
        (a, b) =>
          (a.collectionsSortOrder ?? 1e9) - (b.collectionsSortOrder ?? 1e9) ||
          a.name.localeCompare(b.name)
      ),
    [creators]
  );

  const groups = useMemo(() => {
    const relevantCreators =
      activeCreatorId === "all"
        ? nachEigenerFolge
        : nachEigenerFolge.filter((c) => c.id === activeCreatorId);
    // Entfernte Collections tauchen in keiner der beiden Ansichten auf --
    // auch nicht im Archiv. Im Bestand bleiben sie, weil Production und die
    // Uebergaben sie weiter oeffnen koennen muessen.
    const visible = collections.filter(
      (c) => !c.deletedAt && (viewMode === "archived" ? !!c.archivedAt : !c.archivedAt)
    );
    return relevantCreators
      .map((creator) => ({
        creator,
        // One entry per numbered family ("Aesthetic Reels" + "Aesthetic Reels 2"
        // is one folder, not two independent rows) — oldest -> newest within.
        // Die selbst gezogene Reihenfolge; ohne sie "Quick Saves" vorn und
        // der Rest wie bisher (Regel in familienSortieren).
        families: familienSortieren(
          groupCollectionsByFamily(visible.filter((c) => c.creatorId === creator.id)),
          creator.collectionOrder
        ),
      }))
      .filter((g) => g.families.length > 0);
    // `creators` gehoert zwingend dazu: die Reihenfolge der Bloecke kommt
    // genau daher. Ohne das sortierte sich oben die Filterleiste um,
    // waehrend die Bloecke darunter stehenblieben.
  }, [nachEigenerFolge, collections, activeCreatorId, viewMode]);

  // Bewusst auf dem vollstaendigen Bestand: eine entfernte Collection ist
  // aus der Uebersicht verschwunden, muss sich aus Production oder Library
  // heraus aber weiter oeffnen lassen. Mit der gefilterten Liste liefe
  // genau dieser Weg ins Leere.
  const activeCollection =
    collectionsStore.alleCollections.find((c) => c.id === activeCollectionId) ?? null;

  if (activeCollection) {
    return (
      <CollectionWorkspace
        workspaceId={workspaceId}
        collection={activeCollection}
        creators={creators}
        allCollections={collections}
        saveError={collectionsStore.saveError}
        onBack={() => {
          collectionsStore.clearSaveError();
          onCloseCollection();
        }}
        backLabel={backLabel}
        onUpdateNotes={(notes) => collectionsStore.updateNotes(activeCollection.id, notes)}
        onSetPlanning={(patch) => collectionsStore.setPlanning(activeCollection.id, patch)}
        onReopen={() => collectionsStore.updateStatus(activeCollection.id, "Draft")}
        onRemoveVideo={(videoId) => collectionsStore.removeVideoFromCollection(activeCollection.id, videoId)}
        onSetConceptNotes={(videoId, notes) =>
          collectionsStore.updateConceptNotes(activeCollection.id, videoId, notes)
        }
        onSendSubmission={(note) => collectionsStore.sendSubmission(activeCollection.id, note)}
        onOpenCreator={onOpenCreator}
        isSydOwner={isSydOwner}
        onSendToSyd={async (note) => {
          const { data, error } = await supabase
            .schema("client_os")
            .rpc("create_syd_submission", { p_collection_id: activeCollection.id, p_note: note || null });
          if (error) return { ok: false, error: error.message };
          collectionsStore.merkeSydUebergabe(activeCollection.id);
          // 08.12.2026: Lieferungs-Ordner mit je einem Ordner pro Reel sofort anlegen.
          const sydId = (data as { id?: string } | null)?.id;
          if (sydId) {
            void ordnerBeimSendenAnlegen("syd", sydId, activeCollection.concepts.filter((k) => k.status !== "Rejected").map((k) => k.video.id));
          }
          return { ok: true };
        }}
        siblingCollections={collections
          .filter((c) => c.creatorId === activeCollection.creatorId && c.id !== activeCollection.id)
          .map((c) => ({ id: c.id, name: c.name, status: c.status, submissions: c.submissions, concepts: c.concepts, updatedAt: c.updatedAt }))}
        onStartNext={async () => {
          const result = await collectionsStore.createNextVersion(activeCollection.id);
          if (result.id) setActiveCollectionId(result.id);
        }}
        onSwitchCollection={(id) => setActiveCollectionId(id)}
        onRestore={
          activeCollection.archivedAt
            ? () => void collectionsStore.restoreCollectionFamily(activeCollection.id)
            : undefined
        }
        onReassignConcept={(videoId, targetCreatorId, targetCollectionId) =>
          collectionsStore.reassignConceptCreator(activeCollection.id, videoId, targetCreatorId, targetCollectionId)
        }
        onAssignConceptToAnother={(videoId, targetCreatorId, targetCollectionId) =>
          collectionsStore.assignConceptToCreator(videoId, targetCreatorId, targetCollectionId)
        }
        onPlanConcept={(videoId, tag) => void collectionsStore.planConcept(activeCollection.id, videoId, tag)}
        onDelete={
          activeCollection.name === "Quick Saves"
            ? undefined
            : () => {
                const id = activeCollection.id;
                collectionsStore.clearSaveError();
                onCloseCollection();
                void deleteCollection(id);
              }
        }
      />
    );
  }

  return (
    // Familie (01.12.2026): dieselbe Flaeche, derselbe Kopf und dieselben
    // Knoepfe wie das Dashboard -- Regeln in styles/familie.css. Nur das
    // Aussehen ist neu; jede Handlung ist dieselbe wie vorher.
    <div className="rf-fam">
      <main className="sheet">
        <section className="hero appear">
          <div>
            <div className="kicker">
              <b>Collections</b>
            </div>
            <h1 className="title">
              {viewMode === "archived" ? "Archived collections" : "Creative collections"}
            </h1>
            <p className="lede">
              {viewMode === "archived"
                ? "Restore a Collection to bring it — and every version of it — back to the active list."
                : "Organize your concepts, manage versions, and keep your best ideas ready for production."}
            </p>
          </div>

          <div className="hero-actions">
            {viewMode === "active" ? (
              <button
                type="button"
                onClick={() => setViewMode("archived")}
                title="View archived collections"
                className="btn btn-dark"
              >
                <Archive />
                Archive
              </button>
            ) : (
              <button type="button" onClick={() => setViewMode("active")} className="btn btn-dark">
                <ArchiveRestore />
                Active Collections
              </button>
            )}

            {viewMode === "active" && (
              <button type="button" onClick={() => setCreateOpen(true)} className="btn btn-gold">
                <Plus />
                New Collection
              </button>
            )}
          </div>
        </section>

        {collectionsStore.error && (
          <p role="alert" className="fehler">Couldn't load Collections — {collectionsStore.error}</p>
        )}
        {collectionsStore.saveError && (
          <p role="alert" className="fehler">{collectionsStore.saveError}</p>
        )}

        <div className="sec appear d1" style={{ paddingBottom: 22 }}>
          <CreatorFilterBar creators={creators} activeId={activeCreatorId} onSelect={setActiveCreatorId} />
        </div>
        <div className="rule" />

        {/* Je Creator ein Bereich, getrennt durch feine Linien statt Kaesten
            -- wie die Bereiche im Dashboard. */}
        <div className="appear d2">
          {groups.map(({ creator, families }) => {
            return (
              <div
                key={creator.id}
                className={`area relative transition-opacity duration-150${
                  gezogen === creator.id ? " opacity-40" : ""
                }`}
                onDragOver={(e) => {
                  if (!gezogen || gezogen === creator.id) return;
                  e.preventDefault();
                  const r = e.currentTarget.getBoundingClientRect();
                  const oben = e.clientY < r.top + r.height / 2;
                  if (ueber?.id !== creator.id || ueber.oben !== oben) {
                    setUeber({ id: creator.id, oben });
                  }
                }}
                onDragLeave={(e) => {
                  // Nur wenn der Zeiger den Block wirklich verlaesst, nicht
                  // bei jedem Wechsel auf ein Kindelement darin.
                  if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                  if (ueber?.id === creator.id) setUeber(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const von = gezogen;
                  const ziel = ueber;
                  setGezogen(null);
                  setUeber(null);
                  if (!von || von === creator.id) return;
                  // Auf der vollstaendigen Creator-Liste umsortieren, nicht
                  // auf den gerade sichtbaren Bloecken: wer gefiltert ist
                  // oder noch keine Collection hat, behaelt sonst keinen Platz.
                  const ids = nachEigenerFolge.map((c) => c.id);
                  const alt = ids.indexOf(von);
                  let neu = ids.indexOf(creator.id);
                  if (alt < 0 || neu < 0) return;
                  // Unterhalb abgelegt heisst: hinter diesen Block.
                  if (ziel && ziel.id === creator.id && !ziel.oben) neu += 1;
                  ids.splice(alt, 1);
                  if (alt < neu) neu -= 1;
                  ids.splice(neu, 0, von);
                  void onReorderCreators?.(ids);
                }}
              >
                {/* Der Strich, der die Luecke zeigt, in die der Block faellt. */}
                {gezogen && gezogen !== creator.id && ueber?.id === creator.id && (
                  <span
                    aria-hidden
                    className="absolute h-[2px] rounded-full pointer-events-none"
                    style={{
                      left: 24,
                      right: 24,
                      [ueber.oben ? "top" : "bottom"]: "-1px",
                      background: "linear-gradient(90deg, rgba(211,148,72,0) 0%, #EAC088 12%, #EAC088 88%, rgba(211,148,72,0) 100%)",
                      boxShadow: "0 0 10px rgba(211,148,72,0.55)",
                    } as React.CSSProperties}
                  />
                )}
                <div className="area-head">
                  {/* Die Greifflaeche. Nur sie ist ziehbar, nicht der ganze
                      Block -- sonst startet jeder Klick auf eine Collection
                      versehentlich eine Bewegung. */}
                  {onReorderCreators && (
                    <span
                      draggable
                      onDragStart={(e) => {
                        setGezogen(creator.id);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => { setGezogen(null); setUeber(null); }}
                      title="Ziehen, um die Reihenfolge zu aendern"
                      aria-label="Reihenfolge aendern"
                      className="shrink-0 -ml-5 -mr-1 w-4 h-8 flex items-center justify-center cursor-grab active:cursor-grabbing text-[#4a4946] hover:text-[#b7b5b0] transition-colors duration-150"
                    >
                      <svg width="10" height="16" viewBox="0 0 10 16" aria-hidden>
                        {[0, 1, 2].map((r) =>
                          [0, 1].map((c) => (
                            <circle key={`${r}-${c}`} cx={2 + c * 6} cy={3 + r * 5} r="1.3" fill="currentColor" />
                          ))
                        )}
                      </svg>
                    </span>
                  )}
                  <span
                    className="av"
                    style={creator.profileImage ? undefined : { background: creator.avatarColor }}
                  >
                    {creator.profileImage && <img src={creator.profileImage} alt={creator.name} />}
                  </span>
                  <h2>{creator.name}</h2>
                  <span className="sub">
                    {/* Nur die Zahl der Collections (Emre, 05.12.2026) -- die
                        Konzepte stehen auf jeder Karte selbst. */}
                    {families.length} collection{families.length === 1 ? "" : "s"}
                  </span>

                  {onOpenCreator && (
                    <button type="button" onClick={() => onOpenCreator(creator.id)} className="more right">
                      View creator
                      <ChevronRight />
                    </button>
                  )}
                </div>

                <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(310px,1fr))]">
                  {families.map((family) => {
                    // Die aelteste Version traegt die Reihe — sie bleibt
                    // dieselbe, egal welche Version gerade gewaehlt ist.
                    const familyKey = family[0].id;
                    // Ohne eigene Wahl zeigt die Karte weiterhin die neueste
                    // Version; zeigt eine alte Wahl ins Leere (etwa nachdem
                    // eine Version geloescht wurde), faellt sie ebenfalls
                    // darauf zurueck.
                    const current =
                      family.find((f) => f.id === selectedVersion[familyKey]) ?? family[family.length - 1];
                    const ziehtHier = karteGezogen?.creatorId === creator.id;
                    // Quick Saves bleibt fest vorn: kein Griff, und wer auf ihr
                    // ablegt, landet immer dahinter, nie davor.
                    const istQuick = family[0].name === "Quick Saves";
                    return (
                      <div
                        key={familyKey}
                        className={`karte-huelle relative transition-opacity duration-150${
                          karteGezogen?.key === familyKey ? " opacity-40" : ""
                        }`}
                        onDragOver={(e) => {
                          // Nur innerhalb derselben Creatorin umsortieren.
                          if (!ziehtHier || karteGezogen?.key === familyKey) return;
                          e.preventDefault();
                          e.stopPropagation();
                          const r = e.currentTarget.getBoundingClientRect();
                          const links = !istQuick && e.clientX < r.left + r.width / 2;
                          if (karteUeber?.key !== familyKey || karteUeber.links !== links) {
                            setKarteUeber({ key: familyKey, links });
                          }
                        }}
                        onDragLeave={(e) => {
                          if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                          if (karteUeber?.key === familyKey) setKarteUeber(null);
                        }}
                        onDrop={(e) => {
                          if (!ziehtHier) return;
                          e.preventDefault();
                          e.stopPropagation();
                          const von = karteGezogen?.key;
                          const ziel = karteUeber;
                          setKarteGezogen(null);
                          setKarteUeber(null);
                          if (!von || von === familyKey) return;
                          const sichtbar = families.map((f) => f[0].id);
                          const alt = sichtbar.indexOf(von);
                          let neu = sichtbar.indexOf(familyKey);
                          if (alt < 0 || neu < 0) return;
                          if (ziel && ziel.key === familyKey && !ziel.links) neu += 1;
                          sichtbar.splice(alt, 1);
                          if (alt < neu) neu -= 1;
                          sichtbar.splice(neu, 0, von);
                          // Was hier gerade nicht zu sehen ist (etwa archivierte
                          // Collections), behaelt seinen Platz dahinter.
                          const rest = (creator.collectionOrder ?? []).filter((k) => !sichtbar.includes(k));
                          void onReorderCollections?.(creator.id, [...sichtbar, ...rest]);
                        }}
                      >
                        {/* Der Strich, der die Luecke zeigt, in die die Karte faellt. */}
                        {ziehtHier && karteGezogen?.key !== familyKey && karteUeber?.key === familyKey && (
                          <span
                            aria-hidden
                            className="absolute top-3 bottom-3 w-[2px] rounded-full pointer-events-none z-10"
                            style={{
                              [karteUeber.links ? "left" : "right"]: "-7px",
                              background: "linear-gradient(180deg, rgba(211,148,72,0) 0%, #EAC088 15%, #EAC088 85%, rgba(211,148,72,0) 100%)",
                              boxShadow: "0 0 10px rgba(211,148,72,0.55)",
                            } as React.CSSProperties}
                          />
                        )}
                        {/* Die Greifflaeche, wie neben der Creatorin -- nur sie ist
                            ziehbar, damit ein Klick auf die Karte sie weiter oeffnet. */}
                        {onReorderCollections && !istQuick && families.length > 1 && (
                          <span
                            draggable
                            onDragStart={(e) => {
                              setKarteGezogen({ creatorId: creator.id, key: familyKey });
                              e.dataTransfer.effectAllowed = "move";
                              // Ohne das zieht der Browser nur den kleinen Griff
                              // mit -- so sieht man die ganze Karte wandern.
                              const karte = e.currentTarget.parentElement;
                              if (karte) e.dataTransfer.setDragImage(karte, 20, 40);
                            }}
                            onDragEnd={() => { setKarteGezogen(null); setKarteUeber(null); }}
                            onClick={(e) => e.stopPropagation()}
                            title="Drag to reorder"
                            aria-label="Reorder collection"
                            // Eine etwas hellere Ecke oben links an der Karte (Emre,
                            // 03.12.2026): ein Dreieck, das der Rundung der Karte
                            // folgt. Nur das Dreieck selbst nimmt die Maus an.
                            className="karte-ecke"
                          >
                          </span>
                        )}
                      <CollectionCard
                        key={familyKey}
                        family={family}
                        current={current}
                        creators={creators}
                        archived={viewMode === "archived"}
                        onOpen={() => setActiveCollectionId(current.id)}
                        onSwitch={(id) =>
                          setSelectedVersion((prev) => ({ ...prev, [familyKey]: id }))
                        }
                        onRename={(name) => renameCollection(current.id, name)}
                        onDuplicate={() => duplicateCollection(current.id)}
                        onDelete={() => deleteCollection(current.id)}
                        onStartNext={async () => {
                          const result = await collectionsStore.createNextVersion(current.id);
                          if (result.id) setActiveCollectionId(result.id);
                        }}
                        onArchive={() => void collectionsStore.archiveCollectionFamily(current.id)}
                        onArchiveVersion={(id) => void collectionsStore.archiveCollectionVersion(id)}
                        onRestore={() => void collectionsStore.restoreCollectionFamily(current.id)}
                      />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {groups.length === 0 && (
            <div className="empty">
              {viewMode === "archived" ? (
                <>
                  <Archive />
                  <p>No archived collections.</p>
                  <small>Archiving a Collection moves it — and every version of it — here.</small>
                </>
              ) : (
                <>
                  <FolderHeart />
                  <p>No collections yet.</p>
                  <small>Create one, or save a Reel from the Creativity Hub.</small>
                </>
              )}
            </div>
          )}
        </div>
      </main>

      <NewCollectionPanel
        open={createOpen}
        creators={creators}
        defaultCreatorId={activeCreatorId !== "all" ? activeCreatorId : undefined}
        onClose={() => setCreateOpen(false)}
        onCreate={(name, creatorId, note) => {
          void collectionsStore.createCollection(name, creatorId, note);
          // Nur umschalten, wenn der aktuelle Filter die neue Collection
          // sonst verstecken wuerde. Auf "All" ist sie ohnehin zu sehen --
          // dort war der Sprung in den Reiter des Creators nur laestig und
          // riss einen aus der Uebersicht, die man gerade offen hatte.
          setActiveCreatorId((bisher) =>
            bisher === "all" || bisher === creatorId ? bisher : creatorId
          );
        }}
      />
    </div>
  );
}
