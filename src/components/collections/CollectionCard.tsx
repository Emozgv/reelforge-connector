import { useEffect, useRef, useState } from "react";
import type { Collection, Creator } from "../../types";
import { formatRelativeTime } from "../../lib/relativeTime";
import { isVersionableCollection, nextCollectionName } from "../../lib/collectionNaming";
import { DEFAULT_THUMB_GRADIENT } from "../../data/mockData";
import { CollectionVersionMenu } from "./CollectionVersionMenu";
import { effectiveCollectionStatus } from "./CollectionRow";

// Familie (01.12.2026): Status als Punkt in der Stufenfarbe des Dashboards.
const STATUS_PUNKT: Record<string, string> = {
  Draft: "",
  Sent: " review",
  "In Progress": " production",
  Completed: " delivered",
  Cancelled: " cancelled",
};

// Figma's Collections Overview draws each Collection as a card, not as a row
// (node 3368:69 and its siblings). CollectionRow stays exactly as it is —
// CollectionVersionMenu, CollectionWorkspace, SavedCollectionsPopover and
// CreatorProfilePage all import COLLECTION_STATUS_STYLES/
// effectiveCollectionStatus from it, and those pages are out of scope here.
// This card reuses the same actions, the same version menu and the same
// status derivation; only the presentation is new.

export function CollectionCard({
  family,
  current,
  archived = false,
  onOpen,
  onSwitch,
  onRename,
  onDuplicate,
  onDelete,
  onStartNext,
  onArchive,
  onArchiveVersion,
  onRestore,
}: {
  family: Collection[];
  current: Collection;
  creators: Creator[];
  archived?: boolean;
  onOpen: () => void;
  onSwitch: (id: string) => void;
  onRename: (name: string) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onStartNext: () => void;
  onArchive?: () => void;
  // Archiviert nur die Version, die die Karte gerade zeigt.
  onArchiveVersion?: (id: string) => void;
  onRestore?: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [renaming, setRenaming] = useState(false);
  // Je Feld eigenes Scheitern merken: faellt ein Bild aus, soll nur dieses
  // eine auf die Farbflaeche zurueckfallen, nicht die ganze Kachel.
  const [thumbFailed, setThumbFailed] = useState<Record<number, boolean>>({});
  const [draftName, setDraftName] = useState(current.name);

  const total = current.concepts.length;
  const used = current.concepts.filter((c) => c.status === "Used").length;
  const available = total - used;
  const status = effectiveCollectionStatus(current);
  // Vier Reels statt einem: die Kachel zeigt jetzt, was in der Collection
  // steckt, statt nur das erste Konzept. Dasselbe Vierfeld, das die
  // Listenansicht (CollectionRow) schon benutzt -- eine Collection soll in
  // beiden Ansichten gleich aussehen.
  //
  // Kein leeres Feld, egal wie viele drin sind. Ein Vierfeld mit drei
  // Bildern sieht nicht nach drei Reels aus, sondern nach einem fehlenden
  // vierten -- deshalb bekommt jede Anzahl ihre eigene, vollstaendig
  // gefuellte Aufteilung:
  //
  //     1   eine ganze Flaeche
  //     2   zwei Baender uebereinander
  //     3   eines hoch links, zwei gestapelt rechts
  //     4   das Vierfeld
  const vorschau = current.concepts.slice(0, 4);
  const anzahl = vorschau.length;
  // Welches Feld wo liegt. Nur bei dreien weicht es vom gleichmaessigen
  // Raster ab -- das erste nimmt die ganze linke Haelfte ein.
  const platz = (i: number): React.CSSProperties =>
    anzahl === 3 && i === 0 ? { gridRow: "1 / 3" } : {};
  const cover = current.concepts[0]?.video;
  const suggestedName = nextCollectionName(current.name, family.map((f) => f.name));

  // Das Menue schloss sich urspruenglich, sobald die Maus es verliess. Das
  // ist hier toedlich: die Karte schrumpft beim Druecken minimal
  // (press-feedback), dadurch rutscht das Menue unter dem Zeiger weg, gilt
  // als verlassen und verschwindet noch zwischen Maustaste-runter und
  // Maustaste-hoch. Der Klick landete dann auf dem, was darunter lag --
  // live nachgestellt: "Maustaste runter" traf den Menuepunkt, der Klick
  // danach eine fremde Karte.
  //
  // Stattdessen schliesst jetzt ein Druck ausserhalb des Menues. Das haelt
  // auch, wenn sich unter dem Zeiger etwas bewegt.
  useEffect(() => {
    if (!menuOpen) return;
    function beiDruck(e: PointerEvent) {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    }
    document.addEventListener("pointerdown", beiDruck);
    return () => document.removeEventListener("pointerdown", beiDruck);
  }, [menuOpen]);

  function commitRename() {
    const trimmed = draftName.trim();
    if (trimmed) onRename(trimmed);
    else setDraftName(current.name);
    setRenaming(false);
  }

  const title = (
    <h3 className="card-title">{current.name}</h3>
  );

  return (
    <div
      onClick={() => {
        if (!renaming) onOpen();
      }}
      // Bewusst ohne press-feedback: dessen scale(0.98) beim Druecken
      // verschiebt die ganze Karte -- und damit auch das Menue, das in ihr
      // sitzt. Gemessen: Taste-runter traf noch den Menuepunkt, Taste-hoch
      // schon die Nachbarkarte, und der Klick landete dort. In Research
      // Accounts haengt press-feedback an Schaltflaechen, nicht an grossen
      // Flaechen -- ohne ist die Karte also naeher an der DNA, nicht weiter weg.
      className="card group flex h-[112px] items-stretch p-3"
    >
      <div
        // Die Fuge ist 2 px, nicht 1,5 -- und das ist gerechnet, nicht gegriffen.
        // Die Kachel ist 54 breit und 84 hoch (104 minus zweimal 10
        // Innenabstand). Mit 1,5 ergaben die Haelften 26,25 und 41,25: der
        // Browser rundet das, eine Haelfte wird einen Pixel groesser, und das
        // Kreuz zwischen den Bildern sitzt sichtbar ausserhalb der Mitte.
        // Mit 2 geht beides glatt auf -- 26+2+26=54 und 41+2+41=84 --, alle
        // vier Bilder sind exakt gleich gross.
        className="w-[60px] shrink-0 mr-3.5 rounded-[8px] overflow-hidden bg-black/30 grid gap-[2px] shadow-[0_0_0_1px_rgba(255,255,255,0.08)]"
        style={{
          // minmax(0,...) statt blossem 1fr -- und das ist der Punkt.
          //
          // "1fr" heisst in Wahrheit "mindestens so gross wie der Inhalt".
          // Ein 26 Punkte breites Hochformat will von sich aus 46 hoch
          // sein, also nahmen sich zwei Reihen zusammen 94 Punkte in einer
          // 82 Punkte hohen Kachel. Der untere Rand wurde abgeschnitten,
          // und der waagerechte Strich sass dadurch sechs Punkte zu tief
          // (12.10.2026 von Emre bemerkt, hier nachgemessen).
          //
          // Mit minmax(0,1fr) duerfen die Reihen schrumpfen; das Bild wird
          // beschnitten statt die Kachel zu sprengen, und das Kreuz sitzt
          // exakt in der Mitte.
          gridTemplateColumns: anzahl >= 3 ? "minmax(0,1fr) minmax(0,1fr)" : "minmax(0,1fr)",
          gridTemplateRows: anzahl >= 2 ? "minmax(0,1fr) minmax(0,1fr)" : "minmax(0,1fr)",
        }}
      >
        {Array.from({ length: Math.max(1, anzahl) }).map((_, i) => {
          const v = vorschau[i]?.video;
          return v?.thumbnailUrl && !thumbFailed[i] ? (
            <img
              key={i}
              src={v.thumbnailUrl}
              alt=""
              loading="lazy"
              onError={() => setThumbFailed((bisher) => ({ ...bisher, [i]: true }))}
              style={platz(i)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div
              key={i}
              className="w-full h-full"
              style={{ ...platz(i), background: v?.thumbGradient ?? cover?.thumbGradient ?? DEFAULT_THUMB_GRADIENT }}
            />
          );
        })}
      </div>

      <div className="flex-1 min-w-0 flex flex-col">
        <div className="pr-[62px]">
          {renaming ? (
            <input
              autoFocus
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitRename();
                if (e.key === "Escape") {
                  setDraftName(current.name);
                  setRenaming(false);
                }
              }}
              onBlur={commitRename}
              className="w-full h-6 rounded surface-field px-1.5 text-[13px] text-neutral-100 outline-none focus-glow"
            />
          ) : !archived && isVersionableCollection(current.name) ? (
            <CollectionVersionMenu
              family={family}
              currentId={current.id}
              nextName={suggestedName}
              onSwitch={onSwitch}
              onCreateNext={onStartNext}
            >
              {title}
            </CollectionVersionMenu>
          ) : (
            title
          )}
        </div>

        {/* Texte aufgeraeumt (Emre, 05.12.2026): ein klarer Satz je Zeile
            statt Zahlenreihen mit Punkten. "Draft" ist der Normalfall und
            erscheint nicht mehr; andere Staende bleiben als Etikett. */}
        <p className="mt-1 text-[12.5px] text-[#b7b5b0]">
          {total === 0 ? "No concepts yet" : `${total} concept${total === 1 ? "" : "s"}`}
        </p>
        {used > 0 && (
          <p className="mt-0.5 text-[12px] text-[#95938e]">
            {used === total ? "All used" : `${used} used, ${available} still open`}
          </p>
        )}

        <div className="mt-auto flex items-center gap-2">
          {status !== "Draft" && (
            <span className={`tag${STATUS_PUNKT[status] ?? ""}`}>
              <i />
              {status}
            </span>
          )}
          <span className={`${status !== "Draft" ? "ml-auto " : ""}shrink-0 text-[12px] text-[#95938e] whitespace-nowrap`}>
            Edited {formatRelativeTime(current.updatedAt).replace(/^\w/, (c) => c.toLowerCase())}
          </span>
        </div>
      </div>

      {family.length > 1 && (
        <span className="tag quiet absolute right-[40px] top-3">{family.length} versions</span>
      )}

      <span
        aria-hidden
        className="karte-pfeil absolute right-[16px] top-[46px] text-[18px] font-extralight leading-none text-[#EAC088] opacity-0 group-hover:opacity-100 transition-opacity duration-150"
      >
        →
      </span>

      <div ref={menuRef} className="absolute right-3 top-2.5" onClick={(e) => e.stopPropagation()}>
        {current.name !== "Quick Saves" && (
          <button
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Collection actions"
            className="w-6 h-5 rounded-[6px] flex items-center justify-center text-[14px] tracking-[1px] leading-[8px] text-[#95938e] hover:text-[#f6f5f2] hover:bg-white/[0.05] transition-colors duration-150"
          >
            ···
          </button>
        )}
        {menuOpen && (
          <div className="menu right-0 top-7 animate-fade-in">
            {archived ? (
              <button
                onClick={() => {
                  setMenuOpen(false);
                  onRestore?.();
                }}
                className="gold"
              >
                Restore
              </button>
            ) : (
              <>
                {current.name !== "Quick Saves" && (
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      setRenaming(true);
                    }}
                    
                  >
                    Rename
                  </button>
                )}
                {current.name !== "Quick Saves" && (
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onDuplicate();
                    }}
                    
                  >
                    Duplicate
                  </button>
                )}
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    onArchive?.();
                  }}
                  
                >
                  Archive collection
                </button>
                {/* Nur wenn es ueberhaupt eine zweite Version gibt — bei einer
                    einzigen waere das dasselbe wie "Archive collection", nur
                    unter anderem Namen. Gemeint ist immer die Version, die die
                    Karte gerade zeigt. */}
                {family.length > 1 && onArchiveVersion && (
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onArchiveVersion(current.id);
                    }}
                    
                  >
                    Archive this version
                  </button>
                )}
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    onDelete();
                  }}
                  className="danger"
                >
                  Delete
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
