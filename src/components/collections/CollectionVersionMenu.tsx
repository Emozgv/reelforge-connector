import { useState, type ReactNode } from "react";
import { Check, Plus } from "lucide-react";
import type { CollectionStatus } from "../../types";
import { effectiveCollectionStatus } from "./CollectionRow";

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
}

// One main folder, several numbered versions nested under it — hovering the
// title reveals every version plus an action to start a fresh next version.
// This is a general Collection behavior: every Collection in the app gets
// this menu, not a one-off for a specific one — the only thing that varies
// is which versions happen to exist so far.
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

  return (
    <span className="relative inline-block" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      {children}
      {open && (
        // Flush against the trigger (no margin gap) with the offset done via
        // padding instead -- padding is still part of this element's hoverable
        // box, unlike margin, so there's no dead pixel for the mouse to fall
        // through between the title and the popover.
        // 03.12.2026: deckend statt durchscheinend (die Karte darunter schien
        // durch), Status als Punkt wie ueberall, "New version" mit Vorschau
        // des Namens statt Gedankenstrich.
        <span className="absolute left-0 top-full pt-2 z-40 block">
          <span className="versionen-menue" onClick={(e) => e.stopPropagation()}>
            <span className="versionen-kopf">
              {family.length} version{family.length === 1 ? "" : "s"}
            </span>
            {family.map((f) => {
              const st = effectiveCollectionStatus(f);
              const aktuell = f.id === currentId;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    if (!aktuell) onSwitch(f.id);
                  }}
                  className={aktuell ? "on" : ""}
                >
                  <span className="truncate">{f.name}</span>
                  <span className="rechts">
                    <span className={`punkt${STATUS_PUNKT[st] ?? ""}`} title={st} />
                    <span className="st">{st}</span>
                    {aktuell ? <Check className="haken" /> : <span className="haken" />}
                  </span>
                </button>
              );
            })}

            <span className="versionen-linie" />

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onCreateNext();
              }}
              className="neu"
            >
              <span className="plus">
                <Plus />
              </span>
              <span className="min-w-0">
                New version
                <small className="truncate">Starts “{nextName}”</small>
              </span>
            </button>
          </span>
        </span>
      )}
    </span>
  );
}
