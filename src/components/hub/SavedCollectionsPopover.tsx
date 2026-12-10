import { useState } from "react";
import { X, ChevronRight, ChevronDown, Bookmark, Plus } from "../../lib/icons";
import type { Collection, CollectionConcept, Creator } from "../../types";
import { formatRelativeTime } from "../../lib/relativeTime";
import { effectiveCollectionStatus } from "../collections/CollectionRow";
import { familienSortieren, groupCollectionsByFamily, isVersionableCollection, nextCollectionName } from "../../lib/collectionNaming";
import { DEFAULT_THUMB_GRADIENT } from "../../data/mockData";

// Neu gestaltet (03.12.2026, Emre: "Logik, schoener, verstaendlich, simpel").
// Dasselbe Verhalten wie vorher -- Collection oeffnen, Version wechseln,
// naechste Version anlegen. Die Karte hat genau eine Aufgabe: eine
// Collection waehlen. Darum gibt es nur den Kopf und die Collections; jede
// Collection ist eine flache Zeile und zeigt rechts, was in ihr liegt
// (neueste zuerst, "+N"), damit die Karte kompakt bleibt. Eine
// eigene "zuletzt gespeichert"-Leiste wurde bewusst wieder entfernt -- ohne
// Speicherdatum je Konzept war ihre Reihenfolge geraten, und ein Klick
// darauf oeffnete eine Collection statt des Reels.
// Der Status erscheint nur, wenn er etwas sagt -- "Draft" ist der Normalfall.

const STATUS_PUNKT: Record<string, string> = {
  Sent: "#5eb1ff",
  "In Progress": "#f1a846",
  Completed: "#63c07f",
  Cancelled: "#e0664f",
};

const REIHE = 4;

function Vorschau({
  concept,
  fehlgeschlagen,
  onFehler,
  className = "",
}: {
  concept: CollectionConcept | undefined;
  fehlgeschlagen: boolean;
  onFehler: () => void;
  className?: string;
}) {
  if (!concept) return <div className={`bg-[#1a1a1d] ${className}`} />;
  if (concept.video.thumbnailUrl && !fehlgeschlagen) {
    return (
      <img
        src={concept.video.thumbnailUrl}
        alt=""
        loading="lazy"
        draggable={false}
        onError={onFehler}
        className={`object-cover ${className}`}
      />
    );
  }
  return <div className={className} style={{ background: concept.video.thumbGradient ?? DEFAULT_THUMB_GRADIENT }} />;
}

export function SavedCollectionsPopover({
  open,
  creator,
  collections,
  onClose,
  onOpenCollection,
  onCreateNextVersion,
  onCreateCollection,
}: {
  open: boolean;
  creator: Creator | null;
  collections: Collection[];
  onClose: () => void;
  onOpenCollection: (collectionId: string) => void;
  // Reuses the real Collections store's own versioning action — a version
  // created from here is the exact same Collection family the main
  // Collections page sees, never a Saved-only copy. Resolves to the new
  // version's id so this popover can switch its own row to show it.
  onCreateNextVersion: (collectionId: string) => Promise<string | null>;
  // Neue, leere Collection fuer diese Creatorin (Emre, 05.12.2026: Plus-Knopf
  // im Fenster). Derselbe Weg wie "New collection" beim Speichern.
  onCreateCollection: (name: string) => Promise<{ id: string | null; error: string | null }>;
}) {
  // Which version of each family is currently showing in this popover —
  // defaults to the newest version (same default as CollectionRow), keyed by
  // the family's base name so a switch survives the list re-rendering as
  // saves come in elsewhere.
  const [selectedVersionByFamily, setSelectedVersionByFamily] = useState<Record<string, string>>({});
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
  // Welche Collection gerade ihre Versionen aufgeklappt zeigt.
  const [versionenOffen, setVersionenOffen] = useState<string | null>(null);
  // Neue Collection: Namensfeld oben in der Liste.
  const [neuOffen, setNeuOffen] = useState(false);
  const [neuName, setNeuName] = useState("");
  const [neuLaeuft, setNeuLaeuft] = useState(false);
  const [neuFehler, setNeuFehler] = useState<string | null>(null);
  // Die gerade angelegte Collection leuchtet kurz auf, damit man sie findet.
  const [frisch, setFrisch] = useState<string | null>(null);

  if (!open || !creator) return null;

  const neuAbbrechen = () => {
    setNeuOffen(false);
    setNeuName("");
    setNeuFehler(null);
  };
  const neuAnlegen = async () => {
    const name = neuName.trim();
    if (!name || neuLaeuft) return;
    setNeuLaeuft(true);
    setNeuFehler(null);
    const r = await onCreateCollection(name);
    setNeuLaeuft(false);
    if (!r.id) {
      setNeuFehler(r.error ?? "Couldn't create the collection. Please try again.");
      return;
    }
    neuAbbrechen();
    setFrisch(r.id);
    window.setTimeout(() => setFrisch((f) => (f === r.id ? null : f)), 2400);
  };

  const ownCollections = collections.filter((c) => c.creatorId === creator.id);
  const totalConcepts = ownCollections.reduce((sum, c) => sum + c.concepts.length, 0);
  // Same grouping the main Collections page uses — "Aesthetic Reels" and
  // "Aesthetic Reels 2" collapse into one row with a version switcher,
  // instead of listing every version as its own unrelated row.
  // Dieselbe Reihenfolge wie auf der Collections-Seite -- auch die dort
  // selbst gezogene.
  const families = familienSortieren(groupCollectionsByFamily(ownCollections), creator.collectionOrder);

  // Das Fenster bleibt offen, wenn eine Collection geoeffnet wird: Hub und
  // Research bleiben im Hintergrund stehen, und mit "Zurueck" aus der
  // Collection ist man wieder genau hier (Emre, 03.12.2026).
  const oeffnen = (id: string) => {
    onOpenCollection(id);
  };

  const untertitel =
    totalConcepts === 0
      ? "Nothing saved yet"
      : `${totalConcepts} ${totalConcepts === 1 ? "concept" : "concepts"} saved in ${ownCollections.length} ${
          ownCollections.length === 1 ? "collection" : "collections"
        }`;

  return (
    <>
      <div onClick={onClose} className="fixed inset-0 z-40 bg-black/70 backdrop-blur-[3px] animate-fade-in" />

      {/* Wird die Karte hoeher als der Bildschirm, scrollt die ganze Karte --
          nicht eine Liste in ihr, damit das Versionsmenue nie abgeschnitten wird. */}
      <div onClick={onClose} className="fixed inset-0 z-50 overflow-y-auto">
        <div className="flex min-h-full items-center justify-center px-4 py-8">
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-[540px] flex flex-col rounded-[18px] animate-rise-in"
          style={{
            background: "radial-gradient(480px 180px at 85% -80px, rgba(211,148,72,0.09), transparent 70%), #0f0f11",
            boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.08), 0 40px 80px -30px rgba(0,0,0,0.95)",
          }}
        >
          {/* Kopf */}
          <div className="flex items-center justify-between gap-4 px-6 pt-6 pb-5 shrink-0">
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className="w-11 h-11 rounded-full shrink-0 overflow-hidden"
                style={{
                  ...(creator.profileImage ? {} : { background: creator.avatarColor }),
                  boxShadow: "0 0 0 2px #0f0f11, 0 0 0 3px rgba(234,192,136,0.5)",
                }}
              >
                {creator.profileImage && (
                  <img src={creator.profileImage} alt={creator.name} className="w-full h-full object-cover" />
                )}
              </div>
              <div className="min-w-0">
                <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-[#f6f5f2] truncate">
                  {creator.name}'s collections
                </h2>
                <p className="mt-0.5 text-[12.5px] text-[#95938e]">{untertitel}</p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => (neuOffen ? neuAbbrechen() : setNeuOffen(true))}
                aria-label="New collection"
                title="New collection"
                className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors duration-150 ${
                  neuOffen
                    ? "text-[#EAC088] bg-[rgba(234,192,136,0.12)]"
                    : "text-[#95938e] hover:text-[#EAC088] hover:bg-white/[0.06]"
                }`}
              >
                <Plus size={16} />
              </button>
              <button
                onClick={onClose}
                aria-label="Close"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#95938e] hover:text-[#f6f5f2] hover:bg-white/[0.06] transition-colors duration-150"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Collections */}
          <div className="flex flex-col gap-2 px-5 pb-5">
            {neuOffen && (
              <div className="rounded-[14px] bg-[#151517] p-2 shadow-[inset_0_0_0_1px_rgba(234,192,136,0.35)] animate-rise-in">
                <div className="flex items-center gap-2">
                  <input
                    autoFocus
                    value={neuName}
                    onChange={(e) => setNeuName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void neuAnlegen();
                      if (e.key === "Escape") {
                        e.stopPropagation();
                        neuAbbrechen();
                      }
                    }}
                    placeholder="New collection name"
                    className="flex-1 min-w-0 h-9 rounded-[9px] bg-black/30 px-3 text-[13px] text-[#f6f5f2] placeholder:text-[#767470] outline-none shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)] focus:shadow-[inset_0_0_0_1px_rgba(234,192,136,0.5)]"
                  />
                  <button
                    type="button"
                    onClick={neuAbbrechen}
                    className="h-9 px-3 rounded-[9px] text-[12.5px] text-[#95938e] hover:text-[#f6f5f2] hover:bg-white/[0.05] transition-colors duration-150"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!neuName.trim() || neuLaeuft}
                    onClick={() => void neuAnlegen()}
                    className="h-9 px-3.5 rounded-[9px] bg-[#D39448] text-[#020508] text-[12.5px] font-medium disabled:opacity-40 hover:bg-[#e2b57c] transition-colors duration-150"
                  >
                    {neuLaeuft ? "Creating…" : "Create"}
                  </button>
                </div>
                {neuFehler && <p className="mt-2 px-1 text-[12px] text-[#e0664f]">{neuFehler}</p>}
              </div>
            )}

            {families.length === 0 && !neuOffen && (
              <div className="flex flex-col items-center justify-center text-center py-10">
                <div className="flex items-end gap-1.5 mb-4" aria-hidden>
                  {[-8, 0, 8].map((r, i) => (
                    <span
                      key={i}
                      className="block w-[26px] h-[46px] rounded-[6px] bg-[#17171a] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]"
                      style={{ transform: `rotate(${r}deg) translateY(${i === 1 ? -4 : 0}px)`, opacity: i === 1 ? 1 : 0.55 }}
                    />
                  ))}
                </div>
                <p className="text-[13.5px] font-medium text-[#f6f5f2]">Nothing saved for {creator.name} yet.</p>
                <p className="mt-1 text-[12px] text-[#95938e]">Hit Quicksave on any reel and it lands here.</p>
              </div>
            )}

            {families.map((family, fi) => {
              const familyKey = family[0].id;
              const selectedId = selectedVersionByFamily[familyKey];
              const current = family.find((f) => f.id === selectedId) ?? family[family.length - 1];
              const suggestedName = nextCollectionName(current.name, family.map((f) => f.name));
              const status = effectiveCollectionStatus(current);
              const punkt = STATUS_PUNKT[status];
              const istQuick = current.name === "Quick Saves";
              const n = current.concepts.length;
              // Was in der Collection liegt, neueste zuerst. Passt nicht alles
              // in die Reihe, zeigt die letzte Kachel, wie viele noch folgen.
              const neuesteZuerst = [...current.concepts].reverse();
              const mehr = n > REIHE ? n - (REIHE - 1) : 0;
              const sichtbar = neuesteZuerst.slice(0, mehr ? REIHE - 1 : REIHE);
              const zeit = formatRelativeTime(current.updatedAt).replace(/^\w/, (c) => c.toLowerCase());

              const versionierbar = isVersionableCollection(current.name);
              const offen = versionenOffen === familyKey;
              const leuchtet = family.some((f) => f.id === frisch);

              return (
                <div
                  key={familyKey}
                  onClick={() => oeffnen(current.id)}
                  className={`group cursor-pointer rounded-[14px] py-3 pl-4 pr-3 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)] hover:bg-[#18181b] hover:shadow-[inset_0_0_0_1px_rgba(234,192,136,0.35)] transition-[background-color,box-shadow] duration-200 animate-rise-in ${
                    offen ? "bg-[#18181b]" : "bg-[#151517]"
                  }${leuchtet ? " !shadow-[inset_0_0_0_1px_rgba(234,192,136,0.6)]" : ""}`}
                  style={{ animationDelay: `${fi * 40}ms` }}
                >
                  <div className="flex items-center gap-4">
                    {/* Name + Angaben */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        {istQuick && (
                          <span className="flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-[6px] bg-[rgba(234,192,136,0.12)]">
                            <Bookmark size={11} className="text-[#EAC088] fill-[#EAC088]" />
                          </span>
                        )}
                        <p className="text-[14.5px] font-medium text-[#f6f5f2] truncate">{current.name}</p>
                        {versionierbar && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setVersionenOffen(offen ? null : familyKey);
                            }}
                            aria-expanded={offen}
                            title="Switch version or start a new one"
                            className={`inline-flex shrink-0 items-center gap-1 h-[20px] pl-2 pr-1.5 rounded-full text-[10.5px] font-medium transition-[color,background-color,opacity] duration-150 ${
                              // Nur eine Version: Knopf erst beim Drueberfahren zeigen, sonst ist er Rauschen.
                              family.length === 1 && !offen ? "opacity-0 group-hover:opacity-100 focus-visible:opacity-100" : ""
                            } ${
                              offen
                                ? "text-[#EAC088] bg-[rgba(234,192,136,0.12)]"
                                : "text-[#b7b5b0] bg-white/[0.06] hover:text-[#f6f5f2] hover:bg-white/[0.1]"
                            }`}
                          >
                            {family.length} {family.length === 1 ? "version" : "versions"}
                            <ChevronDown size={11} className={`transition-transform duration-200 ${offen ? "rotate-180" : ""}`} />
                          </button>
                        )}
                      </div>
                      <p className="mt-1 text-[12px] text-[#95938e] truncate">
                        {n} {n === 1 ? "concept" : "concepts"}
                        <span className="mx-1.5 text-[#4a4946]">·</span>
                        updated {zeit}
                        {punkt && (
                          <>
                            <span className="mx-1.5 text-[#4a4946]">·</span>
                            <i className="inline-block w-[6px] h-[6px] mr-1.5 rounded-full align-middle" style={{ background: punkt }} />
                            {status}
                          </>
                        )}
                      </p>
                    </div>

                    {/* Inhalt der Collection, neueste zuerst */}
                    {n === 0 ? (
                      <span className="shrink-0 text-[12px] text-[#767470]">Empty for now</span>
                    ) : (
                      <div className="flex shrink-0 items-center gap-1">
                        {sichtbar.map((k, i) => {
                          const key = `${current.id}-${k.video.id}-${i}`;
                          return (
                            <div
                              key={key}
                              className="relative h-[60px] w-[34px] overflow-hidden rounded-[6px] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]"
                            >
                              <Vorschau
                                concept={k}
                                fehlgeschlagen={!!failedThumbs[key]}
                                onFehler={() => setFailedThumbs((p) => ({ ...p, [key]: true }))}
                                className="absolute inset-0 w-full h-full"
                              />
                            </div>
                          );
                        })}
                        {mehr > 0 && (
                          <div className="flex h-[60px] w-[34px] items-center justify-center rounded-[6px] bg-white/[0.04] text-[11.5px] font-medium tabular-nums text-[#b7b5b0] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]">
                            +{mehr}
                          </div>
                        )}
                      </div>
                    )}

                    <ChevronRight
                      size={16}
                      className="shrink-0 text-[#4a4946] group-hover:text-[#EAC088] group-hover:translate-x-0.5 transition-all duration-150"
                    />
                  </div>

                  {/* Versionen: klappt in der Zeile auf, statt ueber andere zu schweben */}
                  {versionierbar && offen && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="mt-3 flex items-start gap-2 rounded-[11px] bg-black/30 p-1 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)] cursor-default animate-fade-in"
                    >
                      {/* Umbrechen statt seitlich scrollen: mit einer normalen Maus am PC
                          laesst sich nicht wischen, so bleibt jede Version sichtbar.
                          Kurze Namen (V1, V2 ...), der volle steht im Hinweis. */}
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
                        {family.map((f) => {
                          const gewaehlt = f.id === current.id;
                          const nummer = f.name.trim().match(/\s(\d+)$/)?.[1] ?? "1";
                          return (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => {
                                if (!gewaehlt) setSelectedVersionByFamily((prev) => ({ ...prev, [familyKey]: f.id }));
                              }}
                              title={`${f.name} · ${f.concepts.length} ${f.concepts.length === 1 ? "concept" : "concepts"}`}
                              className={`inline-flex shrink-0 items-center gap-2 h-8 px-3 rounded-[8px] text-[12.5px] transition-colors duration-150 ${
                                gewaehlt
                                  ? "text-[#f6f5f2] bg-[#222226] shadow-[inset_0_0_0_1px_rgba(234,192,136,0.45),0_1px_2px_rgba(0,0,0,0.5)]"
                                  : "text-[#95938e] hover:text-[#f6f5f2] hover:bg-white/[0.04]"
                              }`}
                            >
                              V{nummer}
                              <span className={`tabular-nums text-[11px] ${gewaehlt ? "text-[#EAC088]" : "text-[#767470]"}`}>
                                {f.concepts.length}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void onCreateNextVersion(current.id).then((newId) => {
                            if (newId) setSelectedVersionByFamily((prev) => ({ ...prev, [familyKey]: newId }));
                          });
                        }}
                        title={`Start "${suggestedName}" as a fresh, empty version`}
                        className="inline-flex shrink-0 items-center gap-1.5 h-8 px-3 rounded-[8px] text-[12.5px] font-medium text-[#EAC088] hover:bg-[rgba(234,192,136,0.10)] transition-colors duration-150"
                      >
                        <Plus size={13} />
                        New version
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        </div>
      </div>
    </>
  );
}
