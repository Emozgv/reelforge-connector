import { useEffect, useState } from "react";
import { Clapperboard, Inbox, Smartphone, X } from "../../lib/icons";
import type { CollectionConcept, Creator } from "../../types";
import { DEFAULT_THUMB_GRADIENT } from "../../data/mockData";

// "Send to <Creatorin>" (03.12.2026, neue Richtung): Hauptweg einer
// Collection ist kuenftig die Creatorin, in ihrer eigenen Creator-App.
// Die App gibt es noch nicht -- dieses Fenster zeigt deshalb ehrlich, was
// passieren WIRD, und sendet nichts. Kein Schalter, kein Speichern, kein
// "Sent"-Zustand, damit nichts so aussieht, als waere es unterwegs.

export function SendToCreatorPanel({
  open,
  creator,
  collectionName,
  concepts,
  onClose,
}: {
  open: boolean;
  creator?: Creator;
  collectionName: string;
  concepts: CollectionConcept[];
  onClose: () => void;
}) {
  const [kaputt, setKaputt] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!open) return;
    function taste(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", taste);
    return () => document.removeEventListener("keydown", taste);
  }, [open, onClose]);

  if (!open) return null;

  const name = creator?.name?.split(" ")[0] ?? "the creator";
  const bild = creator?.referencePhotos?.[0] ?? creator?.profileImage;
  const reels = concepts.filter((c) => c.status !== "Rejected");
  const vorschau = reels.slice(0, 5);

  const schritte = [
    { icon: Smartphone, titel: `${name} gets it in the Creator app`, text: "Every reel with the original as reference, plus your briefings and plan dates." },
    { icon: Clapperboard, titel: `${name} records each reel`, text: "Reel by reel, right from the phone." },
    { icon: Inbox, titel: "The takes come back to you", text: "They land under Submitted, next to each original." },
  ];

  return (
    <>
      <div onClick={onClose} className="fixed inset-0 z-40 bg-black/70 backdrop-blur-[3px] animate-fade-in" />
      <div className="fixed inset-0 z-50 flex items-center justify-center px-4 pointer-events-none">
        <div className="rf-fam !h-auto !overflow-visible !bg-transparent pointer-events-auto w-full max-w-[440px]">
          <div className="an-creatorin animate-rise-in" role="dialog" aria-label={`Send to ${name}`}>
            <button type="button" onClick={onClose} aria-label="Close" className="an-creatorin-zu">
              <X />
            </button>

            {/* Kopf: Creatorin + die Reels, die zu ihr gehen wuerden */}
            <div className="an-creatorin-buehne">
              <div className="an-creatorin-faecher">
                {vorschau.map((c, i) => {
                  const mitte = (vorschau.length - 1) / 2;
                  const d = i - mitte;
                  return (
                    <span
                      key={c.video.id}
                      className="an-creatorin-blatt"
                      // Lage ueber translate/rotate statt transform: die Einblendung
                      // bewegt transform und wuerde die Faecherlage sonst loeschen.
                      style={{ translate: `${d * 30}px ${Math.abs(d) * 5}px`, rotate: `${d * 6}deg`, zIndex: 10 - Math.abs(Math.round(d)), animationDelay: `${i * 50}ms` }}
                    >
                      {c.video.thumbnailUrl && !kaputt.has(c.video.id) ? (
                        <img src={c.video.thumbnailUrl} alt="" onError={() => setKaputt((k) => new Set(k).add(c.video.id))} />
                      ) : (
                        <span style={{ background: c.video.thumbGradient ?? DEFAULT_THUMB_GRADIENT }} />
                      )}
                    </span>
                  );
                })}
              </div>
              <span className="an-creatorin-av">
                {bild ? <img src={bild} alt="" /> : <b>{name.slice(0, 1)}</b>}
              </span>
            </div>

            <div className="an-creatorin-text">
              <h2>Send to {name}</h2>
              <p>
                {reels.length} reel{reels.length === 1 ? "" : "s"} from “{collectionName}”
              </p>
            </div>

            <ol className="an-creatorin-schritte">
              {schritte.map(({ icon: Icon, titel, text }, i) => (
                <li key={i}>
                  <span className="nr">
                    <Icon />
                  </span>
                  <span>
                    <b>{titel}</b>
                    <small>{text}</small>
                  </span>
                </li>
              ))}
            </ol>

            <div className="an-creatorin-bald">
              <i />
              <span>
                <b>The Creator app is coming soon.</b> Nothing is sent yet. Until then, you can send this collection to ReelForge.
              </span>
            </div>

            <button type="button" onClick={onClose} className="btn btn-dark w-full justify-center mt-4">
              Got it
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
