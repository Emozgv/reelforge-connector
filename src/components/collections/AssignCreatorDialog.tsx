import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, X } from "../../lib/icons";
import type { Collection, CollectionConcept, Creator } from "../../types";
import { familienSortieren, groupCollectionsByFamily } from "../../lib/collectionNaming";
import { DEFAULT_THUMB_GRADIENT } from "../../data/mockData";

type Action = "copy" | "move";

// "Reel einer anderen Creatorin geben" als ein Fenster (Emre, 05.12.2026,
// Entwurf B): oben das Reel, darunter die Creators, darunter ihre
// Collections samt Versionen, unten zwei klare Knoepfe. Ersetzt das kleine
// Zwei-Schritt-Menue. Die Logik dahinter ist dieselbe wie vorher:
// Copy = bleibt auch bei der jetzigen Creatorin, Move = geht von ihr weg.
// Move gibt es nur, solange das Reel noch nicht verschickt ist.

const versionsNummer = (name: string) => name.trim().match(/\s(\d+)$/)?.[1] ?? "1";

function Avatar({ creator, size = 20 }: { creator: Creator; size?: number }) {
  return (
    <span
      className="shrink-0 rounded-full overflow-hidden bg-cover bg-center"
      style={{
        width: size,
        height: size,
        ...(creator.profileImage ? { backgroundImage: `url(${creator.profileImage})` } : { background: creator.avatarColor }),
      }}
    />
  );
}

export function AssignCreatorDialog({
  concept,
  creators,
  collections,
  currentCreatorId,
  canMove,
  onClose,
  onConfirm,
}: {
  concept: CollectionConcept;
  creators: Creator[];
  collections: Collection[];
  currentCreatorId: string | undefined;
  canMove: boolean;
  onClose: () => void;
  onConfirm: (action: Action, targetCreatorId: string, targetCollectionId: string | undefined) => Promise<{ error: string | null }>;
}) {
  const andere = creators.filter((c) => c.id !== currentCreatorId);
  const jetzige = creators.find((c) => c.id === currentCreatorId);
  const [zielId, setZielId] = useState<string | null>(andere[0]?.id ?? null);
  // Gewaehlte Collection (genaue Version). null = Quick Saves.
  const [sammlungId, setSammlungId] = useState<string | null>(null);
  // Je Collection-Familie die angezeigte Version (Standard: die neueste).
  const [version, setVersion] = useState<Record<string, string>>({});
  // Bei vielen Versionen: welche Collection ihre Versionen gerade aufgeklappt zeigt.
  const [aufgeklappt, setAufgeklappt] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState<Action | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [bildKaputt, setBildKaputt] = useState(false);

  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", taste);
    return () => document.removeEventListener("keydown", taste);
  }, [onClose]);

  const ziel = creators.find((c) => c.id === zielId);
  const quickSaves = collections.find((c) => c.creatorId === zielId && c.name === "Quick Saves");
  const familien = useMemo(
    () =>
      zielId
        ? familienSortieren(
            groupCollectionsByFamily(collections.filter((c) => c.creatorId === zielId && c.name !== "Quick Saves")),
            ziel?.collectionOrder
          )
        : [],
    [collections, zielId, ziel?.collectionOrder]
  );
  // Liegt dasselbe Reel schon in einer Collection, laesst sie sich nicht waehlen.
  const schonDrin = (c: Collection | undefined) =>
    !!c && !!concept.video.sourceUrl && c.concepts.some((k) => k.video.sourceUrl === concept.video.sourceUrl);

  const gewaehlt = sammlungId ? collections.find((c) => c.id === sammlungId) : quickSaves;
  const zielName = ziel?.name ?? "";
  const geht = !!ziel && !schonDrin(gewaehlt) && !laeuft;

  async function los(action: Action) {
    if (!zielId || !geht) return;
    setLaeuft(action);
    setFehler(null);
    const r = await onConfirm(action, zielId, sammlungId ?? undefined);
    setLaeuft(null);
    if (r.error) setFehler(r.error);
  }

  const Zeile = ({
    id,
    name,
    anzahl,
    drin,
    quick,
    children,
    unten,
  }: {
    id: string | null;
    name: string;
    anzahl?: number;
    drin: boolean;
    quick?: boolean;
    children?: React.ReactNode;
    unten?: React.ReactNode;
  }) => {
    const an = sammlungId === id && !drin;
    return (
      <div>
      <div
        role="button"
        tabIndex={drin ? -1 : 0}
        aria-disabled={drin}
        onClick={() => !drin && setSammlungId(id)}
        onKeyDown={(e) => e.key === "Enter" && !drin && setSammlungId(id)}
        className={`flex items-center gap-2.5 min-h-[40px] px-2.5 py-1.5 rounded-[10px] text-[13px] transition-[background-color,box-shadow] duration-150 ${
          drin
            ? "opacity-45 cursor-default"
            : an
            ? "cursor-pointer bg-[rgba(211,148,72,0.08)] shadow-[inset_0_0_0_1px_rgba(234,192,136,0.38)]"
            : "cursor-pointer hover:bg-white/[0.045]"
        }`}
      >
        <span
          className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[6px] text-[11px] ${
            quick ? "bg-[rgba(234,192,136,0.12)] text-[#EAC088]" : "bg-white/[0.05] text-[#95938e]"
          }`}
        >
          {quick ? "★" : ""}
        </span>
        <span className="min-w-0 truncate text-[#f6f5f2]">{name}</span>
        {children}
        <span className="ml-auto flex shrink-0 items-center gap-2 text-[11.5px] text-[#95938e]">
          {drin ? "Already in it" : anzahl !== undefined ? `${anzahl} concept${anzahl === 1 ? "" : "s"}` : null}
          {an && <Check size={14} className="text-[#EAC088]" />}
        </span>
      </div>
      {unten}
      </div>
    );
  };

  return createPortal(
    <>
      <div onClick={onClose} className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-[3px] animate-fade-in" />
      <div onClick={onClose} className="fixed inset-0 z-[71] flex items-center justify-center px-4 py-8 overflow-y-auto">
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-[460px] rounded-[18px] p-5 animate-rise-in"
          style={{
            background: "radial-gradient(420px 160px at 85% -60px, rgba(211,148,72,0.08), transparent 70%), #121214",
            boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.09), 0 40px 80px -30px rgba(0,0,0,0.95)",
          }}
        >
          {/* Das Reel */}
          <div className="flex items-center gap-3">
            <div className="h-[56px] w-[38px] shrink-0 overflow-hidden rounded-[7px] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]">
              {concept.video.thumbnailUrl && !bildKaputt ? (
                <img src={concept.video.thumbnailUrl} alt="" className="h-full w-full object-cover" onError={() => setBildKaputt(true)} />
              ) : (
                <div className="h-full w-full" style={{ background: concept.video.thumbGradient ?? DEFAULT_THUMB_GRADIENT }} />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold text-[#f6f5f2]">@{concept.video.username}</p>
              <p className="mt-0.5 text-[12px] text-[#95938e]">Give this reel to another creator{jetzige ? `, now with ${jetzige.name}` : ""}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-8 w-8 shrink-0 items-center justify-center self-start rounded-full text-[#95938e] hover:bg-white/[0.06] hover:text-[#f6f5f2] transition-colors duration-150"
            >
              <X size={16} />
            </button>
          </div>

          {andere.length === 0 ? (
            <p className="mt-6 mb-2 text-center text-[13px] text-[#95938e]">There are no other creators yet.</p>
          ) : (
            <>
              {/* Creators */}
              <p className="mt-5 mb-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#95938e]">Creator</p>
              <div className="flex flex-wrap gap-1.5">
                {andere.map((c) => {
                  const an = c.id === zielId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setZielId(c.id);
                        setSammlungId(null);
                        setFehler(null);
                      }}
                      className={`flex h-8 items-center gap-2 rounded-full pl-1.5 pr-3 text-[12.5px] transition-[background-color,box-shadow,color] duration-150 ${
                        an
                          ? "bg-[rgba(211,148,72,0.1)] text-[#f6f5f2] shadow-[inset_0_0_0_1px_rgba(234,192,136,0.5)]"
                          : "bg-[#1a1a1d] text-[#b7b5b0] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)] hover:text-[#f6f5f2]"
                      }`}
                    >
                      <Avatar creator={c} />
                      {c.name}
                    </button>
                  );
                })}
              </div>

              {/* Collections mit Versionen */}
              <p className="mt-5 mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#95938e]">Collection</p>
              <div className="flex max-h-[260px] flex-col gap-0.5 overflow-y-auto overflow-x-hidden">
                <Zeile id={null} name="Quick Saves" anzahl={quickSaves?.concepts.length} drin={schonDrin(quickSaves)} quick />
                {familien.map((family) => {
                  const schluessel = family[0].id;
                  const aktuell = family.find((f) => f.id === version[schluessel]) ?? family[family.length - 1];
                  const mehrere = family.length > 1;
                  // Bis drei Versionen stehen V1 V2 V3 direkt in der Zeile.
                  // Ab vier waere die Zeile zu voll: dann ein kleiner Knopf mit
                  // der gewaehlten Version, der die Versionen darunter aufklappt
                  // (umgebrochen, egal wie viele es sind).
                  const viele = family.length > 3;
                  const offen = aufgeklappt === schluessel;
                  const chip = (f: Collection) => {
                    const auf = f.id === aktuell.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        title={`${f.name} · ${f.concepts.length} concept${f.concepts.length === 1 ? "" : "s"}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setVersion((v) => ({ ...v, [schluessel]: f.id }));
                          if (!schonDrin(f)) setSammlungId(f.id);
                          if (viele) setAufgeklappt(null);
                        }}
                        className={`h-[22px] min-w-[30px] rounded-[6px] px-1.5 text-[11px] font-medium tabular-nums transition-colors duration-150 ${
                          auf ? "bg-[#26262a] text-[#f6f5f2] shadow-[inset_0_0_0_1px_rgba(234,192,136,0.4)]" : "text-[#95938e] hover:text-[#f6f5f2] hover:bg-white/[0.05]"
                        }`}
                      >
                        V{versionsNummer(f.name)}
                      </button>
                    );
                  };
                  return (
                    <Zeile
                      key={schluessel}
                      id={aktuell.id}
                      name={mehrere ? family[0].name : aktuell.name}
                      anzahl={aktuell.concepts.length}
                      drin={schonDrin(aktuell)}
                      unten={
                        viele && offen ? (
                          <div className="mx-2.5 mb-1.5 mt-0.5 flex flex-wrap gap-1 rounded-[9px] bg-black/30 p-1 animate-fade-in">
                            {family.map(chip)}
                          </div>
                        ) : null
                      }
                    >
                      {mehrere && !viele && (
                        <span className="flex shrink-0 items-center gap-0.5 rounded-[7px] bg-black/30 p-0.5">{family.map(chip)}</span>
                      )}
                      {viele && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setAufgeklappt(offen ? null : schluessel);
                          }}
                          aria-expanded={offen}
                          title="Choose a version"
                          className={`flex h-[22px] shrink-0 items-center gap-1 rounded-[6px] pl-2 pr-1.5 text-[11px] font-medium tabular-nums transition-colors duration-150 ${
                            offen ? "bg-[rgba(234,192,136,0.12)] text-[#EAC088]" : "bg-white/[0.06] text-[#d6d4cf] hover:bg-white/[0.1]"
                          }`}
                        >
                          V{versionsNummer(aktuell.name)}
                          <span className="text-[#95938e]">of {family.length}</span>
                          <ChevronDown size={11} className={`transition-transform duration-200 ${offen ? "rotate-180" : ""}`} />
                        </button>
                      )}
                    </Zeile>
                  );
                })}
              </div>

              {fehler && <p className="mt-3 text-[12px] text-[#e0664f]">{fehler}</p>}

              {/* Knoepfe */}
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  disabled={!geht || !canMove}
                  onClick={() => void los("move")}
                  title={canMove ? undefined : "Already sent, so it can only be copied"}
                  className="h-10 flex-1 rounded-[10px] bg-[#1f1f22] text-[13px] font-semibold text-[#f6f5f2] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)] transition-colors duration-150 hover:bg-[#262629] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {laeuft === "move" ? "Moving…" : `Move to ${zielName}`}
                </button>
                <button
                  type="button"
                  disabled={!geht}
                  onClick={() => void los("copy")}
                  className="h-10 flex-1 rounded-[10px] bg-gradient-to-br from-[#D39448] to-[#EAC088] text-[13px] font-semibold text-[#1a1208] transition-[filter] duration-150 hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {laeuft === "copy" ? "Copying…" : `Copy to ${zielName}`}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </>,
    document.body
  );
}
