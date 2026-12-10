import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Plus } from "../../lib/icons";
import type { CollectionConcept, CollectionStatus } from "../../types";
import { effectiveCollectionStatus } from "./CollectionRow";
import { formatRelativeTime } from "../../lib/relativeTime";
import { DEFAULT_THUMB_GRADIENT } from "../../data/mockData";

// Status als Punkt in der Stufenfarbe (wie auf den Karten).
const STATUS_PUNKT: Record<string, string> = {
  Draft: "",
  Sent: " review",
  "In Progress": " production",
  Completed: " delivered",
  Cancelled: " cancelled",
};

export interface VersionEntry {
  id: string;
  name: string;
  status: CollectionStatus;
  submissions: { status: string }[];
  // Fuer die Vorschau: was in der Version liegt und wann sie zuletzt
  // bearbeitet wurde. Fehlt es, zeigt die Zeile nur Name und Stand.
  concepts?: CollectionConcept[];
  updatedAt?: string;
}

// Kleine Bilder der neuesten Reels einer Version (bis zu drei).
function Stapel({ concepts }: { concepts?: CollectionConcept[] }) {
  const [kaputt, setKaputt] = useState<Record<string, boolean>>({});
  const bilder = [...(concepts ?? [])].reverse().slice(0, 3);
  if (bilder.length === 0) return <span className="versionen-leer" aria-hidden />;
  return (
    <span className="versionen-stapel" aria-hidden>
      {bilder.map((k, i) => {
        const key = `${k.video.id}-${i}`;
        const url = k.video.thumbnailUrl && !kaputt[key] ? k.video.thumbnailUrl : null;
        return url ? (
          <img key={key} src={url} alt="" loading="lazy" draggable={false} onError={() => setKaputt((p) => ({ ...p, [key]: true }))} />
        ) : (
          <i key={key} style={{ background: k.video.thumbGradient ?? DEFAULT_THUMB_GRADIENT }} />
        );
      })}
    </span>
  );
}

// One main folder, several numbered versions nested under it — hovering the
// title reveals every version plus an action to start a fresh next version.
// This is a general Collection behavior: every Collection in the app gets
// this menu, not a one-off for a specific one — the only thing that varies
// is which versions happen to exist so far.
// 05.12.2026 (Emre, Entwurf C): jede Version zeigt kleine Bilder ihrer Reels,
// Anzahl und Datum; neueste oben; "New version" als Knopf im Kopf.
export function CollectionVersionMenu({
  family,
  currentId,
  nextName,
  onSwitch,
  onCreateNext,
  children,
}: {
  family: VersionEntry[];
  currentId: string;
  nextName: string;
  onSwitch: (id: string) => void;
  onCreateNext: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // Sanftes Auf- und Zugehen (Emre, 05.12.2026): beim Verlassen erst kurz
  // ausblenden, dann entfernen. Kommt die Maus zurueck, bleibt es offen.
  const [zu, setZu] = useState(false);
  const zuTimer = useRef<number | null>(null);
  const stopTimer = () => {
    if (zuTimer.current !== null) window.clearTimeout(zuTimer.current);
    zuTimer.current = null;
  };
  useEffect(() => stopTimer, []);
  const auf = () => {
    stopTimer();
    setZu(false);
    setOpen(true);
  };
  const weg = () => {
    if (!open) return;
    stopTimer();
    setZu(true);
    zuTimer.current = window.setTimeout(() => {
      setOpen(false);
      setZu(false);
      zuTimer.current = null;
    }, 150);
  };
  const sofortZu = () => {
    stopTimer();
    setOpen(false);
    setZu(false);
  };
  const neuesteZuerst = [...family].reverse();

  return (
    <span className="relative inline-block" onMouseEnter={auf} onMouseLeave={weg}>
      {children}
      {open && (
        // Flush against the trigger (no margin gap) with the offset done via
        // padding instead -- padding is still part of this element's hoverable
        // box, unlike margin, so there's no dead pixel for the mouse to fall
        // through between the title and the popover.
        <span className="absolute left-0 top-full pt-2 z-40 block">
          <span className={`versionen-menue${zu ? " zu" : ""}`} onClick={(e) => e.stopPropagation()}>
            <span className="versionen-kopf">
              <b>
                {family.length} version{family.length === 1 ? "" : "s"}
              </b>
              <button
                type="button"
                className="versionen-neu"
                title={`Starts “${nextName}”, fresh and empty`}
                onClick={() => {
                  sofortZu();
                  onCreateNext();
                }}
              >
                <Plus />
                New version
              </button>
            </span>
            {neuesteZuerst.map((f, i) => {
              const st = effectiveCollectionStatus(f);
              const aktuell = f.id === currentId;
              const n = f.concepts?.length;
              const angaben = [
                n !== undefined ? `${n} ${n === 1 ? "concept" : "concepts"}` : null,
                f.updatedAt ? formatRelativeTime(f.updatedAt).replace(/^\w/, (c) => c.toLowerCase()) : null,
              ].filter(Boolean);
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    sofortZu();
                    if (!aktuell) onSwitch(f.id);
                  }}
                  className={`versionen-zeile${aktuell ? " on" : ""}`}
                  style={{ "--i": i } as CSSProperties}
                >
                  <Stapel concepts={f.concepts} />
                  <span className="mitte">
                    <span className="name">
                      <span className="truncate">{f.name}</span>
                      {aktuell && <span className="offen">Open</span>}
                    </span>
                    {angaben.length > 0 && <small className="truncate">{angaben.join(" · ")}</small>}
                  </span>
                  <span className="pille">
                    <span className={`punkt${STATUS_PUNKT[st] ?? ""}`} />
                    {st}
                  </span>
                </button>
              );
            })}
          </span>
        </span>
      )}
    </span>
  );
}
