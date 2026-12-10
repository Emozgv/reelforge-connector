import { useMemo, useState } from "react";
import { CalendarCheck, ChevronLeft, ChevronRight, Eye, Flag, GripVertical, X } from "../../lib/icons";
import type { CollectionConcept } from "../../types";
import { DEFAULT_THUMB_GRADIENT } from "../../data/mockData";
import { formatCompactNumber } from "../../lib/formatCount";
import { PlatformIcon } from "../hub/PlatformIcon";
import { datumAusText } from "./DeadlineKalender";

// Kalender im Timeline-Reiter (03.12.2026, Emres Wunsch): die Reels einer
// Collection auf Tage legen und so planen. Oben liegen die noch nicht
// geplanten Reels, darunter Woche oder Monat. Ziehen legt ein Reel auf
// einen Tag, zurueck nach oben ziehen (oder das x) nimmt es wieder heraus.
// Klick auf ein Reel oeffnet den Player wie ueberall.
//
// Gespeichert wird nur der Tag je Reel (CollectionConcept.plannedOn), als
// reines Datum ohne Uhrzeit -- wie die Deadline.

type Ansicht = "woche" | "monat";
const WOCHENTAGE = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const ZIEH_TYP = "text/x-reelforge-reel";

function zuText(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function plusTage(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}
/** Montag der Woche, in der d liegt. */
function wochenStart(d: Date) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return plusTage(x, -((x.getDay() + 6) % 7));
}

// Fuellt immer seinen (positionierten) Rahmen ganz aus.
function Bild({ concept }: { concept: CollectionConcept }) {
  const [kaputt, setKaputt] = useState(false);
  const { video } = concept;
  return (
    <span className="absolute inset-0 block overflow-hidden">
      {video.thumbnailUrl && !kaputt ? (
        <img src={video.thumbnailUrl} alt="" loading="lazy" draggable={false} onError={() => setKaputt(true)} className="absolute inset-0 w-full h-full object-cover" />
      ) : (
        <span className="absolute inset-0" style={{ background: video.thumbGradient ?? DEFAULT_THUMB_GRADIENT }} />
      )}
    </span>
  );
}

export function ReelPlaner({
  concepts,
  deadline,
  onPlan,
  onOpen,
}: {
  concepts: CollectionConcept[];
  deadline?: string;
  onPlan: (videoId: string, tag: string | null) => void;
  onOpen: (concept: CollectionConcept) => void;
}) {
  const heute = useMemo(() => new Date(), []);
  const heuteText = zuText(heute);
  const [ansicht, setAnsicht] = useState<Ansicht>("woche");
  // Startpunkt: die Woche/der Monat mit dem naechsten geplanten Reel ab
  // heute -- sonst heute. So oeffnet der Kalender dort, wo etwas liegt.
  const [bezug, setBezug] = useState<Date>(() => {
    const kommend = concepts
      .map((c) => c.plannedOn)
      .filter((t): t is string => !!t && t >= heuteText)
      .sort()[0];
    return kommend ? datumAusText(kommend) : heute;
  });
  const [gezogen, setGezogen] = useState<string | null>(null);
  const [ueber, setUeber] = useState<string | null>(null);

  // Abgelehnte Reels werden nicht geplant; bereits geplante bleiben sichtbar.
  const offen = concepts.filter((c) => !c.plannedOn && c.status !== "Rejected");
  const nachTag = useMemo(() => {
    const m = new Map<string, CollectionConcept[]>();
    for (const c of concepts) {
      if (!c.plannedOn) continue;
      m.set(c.plannedOn, [...(m.get(c.plannedOn) ?? []), c]);
    }
    return m;
  }, [concepts]);
  const geplant = concepts.length - offen.length - concepts.filter((c) => !c.plannedOn && c.status === "Rejected").length;

  // Sichtbare Tage
  const tage: Date[] = useMemo(() => {
    if (ansicht === "woche") {
      const start = wochenStart(bezug);
      return Array.from({ length: 7 }, (_, i) => plusTage(start, i));
    }
    const erster = new Date(bezug.getFullYear(), bezug.getMonth(), 1);
    const start = wochenStart(erster);
    const letzter = new Date(bezug.getFullYear(), bezug.getMonth() + 1, 0);
    const ende = plusTage(wochenStart(letzter), 6);
    const n = Math.round((ende.getTime() - start.getTime()) / 86400000) + 1;
    return Array.from({ length: n }, (_, i) => plusTage(start, i));
  }, [ansicht, bezug]);

  const titel =
    ansicht === "monat"
      ? bezug.toLocaleDateString("en-US", { month: "long", year: "numeric" })
      : (() => {
          const a = tage[0];
          const b = tage[6];
          const gleicherMonat = a.getMonth() === b.getMonth();
          const links = a.toLocaleDateString("en-US", { month: "short", day: "numeric" });
          const rechts = b.toLocaleDateString("en-US", gleicherMonat ? { day: "numeric" } : { month: "short", day: "numeric" });
          return `${links} to ${rechts}, ${b.getFullYear()}`;
        })();

  function blaettern(richtung: 1 | -1) {
    setBezug((b) =>
      ansicht === "woche" ? plusTage(b, 7 * richtung) : new Date(b.getFullYear(), b.getMonth() + richtung, 1)
    );
  }

  // ---------- Ziehen ----------
  function ziehStart(e: React.DragEvent, id: string) {
    e.dataTransfer.setData(ZIEH_TYP, id);
    e.dataTransfer.effectAllowed = "move";
    setGezogen(id);
  }
  function ziehEnde() {
    setGezogen(null);
    setUeber(null);
  }
  function zielProps(ziel: string) {
    return {
      onDragOver: (e: React.DragEvent) => {
        if (!e.dataTransfer.types.includes(ZIEH_TYP)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (ueber !== ziel) setUeber(ziel);
      },
      onDragLeave: (e: React.DragEvent) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setUeber((u) => (u === ziel ? null : u));
      },
      onDrop: (e: React.DragEvent) => {
        const id = e.dataTransfer.getData(ZIEH_TYP);
        e.preventDefault();
        ziehEnde();
        if (!id) return;
        const konzept = concepts.find((c) => c.video.id === id);
        const neu = ziel === "ablage" ? null : ziel;
        if (!konzept || (konzept.plannedOn ?? null) === neu) return;
        onPlan(id, neu);
      },
    };
  }

  // Als Funktion, nicht als eigene Komponente: eine innen definierte
  // Komponente wuerde bei jedem Zeichnen neu entstehen -- das gezogene
  // Element verschwaende mitten im Ziehen und der Zug bricht ab.
  function reelImTag(c: CollectionConcept, gross: boolean) {
    return (
      <div
        key={c.video.id}
        draggable
        onDragStart={(e) => ziehStart(e, c.video.id)}
        onDragEnd={ziehEnde}
        onClick={() => onOpen(c)}
        title={`@${c.video.username}. Drag to another day, click to watch.`}
        className={`plan-reel${gross ? " gross" : ""}${gezogen === c.video.id ? " zieht" : ""}${c.status === "Used" ? " benutzt" : ""}`}
      >
        <Bild concept={c} />
        {gross && (
          <>
            <span className="plan-reel-plattform">
              <PlatformIcon platform={c.video.platform} size={9} />
            </span>
            <span className="plan-reel-fuss">
              <b>@{c.video.username}</b>
              {c.video.viewsRaw > 0 && (
                <small>
                  <Eye size={10} />
                  {formatCompactNumber(c.video.viewsRaw)}
                </small>
              )}
            </span>
          </>
        )}
        <button
          type="button"
          aria-label="Remove from this day"
          title="Remove from this day"
          onClick={(e) => {
            e.stopPropagation();
            onPlan(c.video.id, null);
          }}
          className="plan-reel-weg"
        >
          <X />
        </button>
      </div>
    );
  }

  const monat = bezug.getMonth();

  return (
    <div className="planer">
      {/* ---------------------------------------------------------- Kopf */}
      <div className="planer-kopf">
        <div className="flex items-center gap-2 min-w-0">
          <button type="button" onClick={() => blaettern(-1)} aria-label="Previous" className="planer-pfeil">
            <ChevronLeft />
          </button>
          <button type="button" onClick={() => blaettern(1)} aria-label="Next" className="planer-pfeil">
            <ChevronRight />
          </button>
          <h3 className="planer-titel">{titel}</h3>
          <button type="button" onClick={() => setBezug(new Date())} className="planer-heute">
            Today
          </button>
        </div>
        <div className="flex items-center gap-3">
          <span className="planer-stand num">
            <CalendarCheck />
            {geplant} of {geplant + offen.length} planned
          </span>
          <div className="seg">
            {(
              [
                ["woche", "Week"],
                ["monat", "Month"],
              ] as [Ansicht, string][]
            ).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setAnsicht(k)} className={ansicht === k ? "on" : ""} aria-pressed={ansicht === k}>
                {l}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ------------------------------------------- Noch nicht geplant */}
      <div {...zielProps("ablage")} className={`planer-ablage${ueber === "ablage" ? " ueber" : ""}`}>
        <div className="ablage-kopf">
          <b>To plan</b>
          <span className="num">{offen.length}</span>
          <small>{offen.length > 0 ? "Drag a reel onto a day" : gezogen ? "Drop here to unplan" : ""}</small>
        </div>
        {offen.length === 0 ? (
          <p className="ablage-leer">
            <CalendarCheck />
            Every reel has a day.
          </p>
        ) : (
          <div className="ablage-reihe">
            {offen.map((c) => (
              <div
                key={c.video.id}
                draggable
                onDragStart={(e) => ziehStart(e, c.video.id)}
                onDragEnd={ziehEnde}
                onClick={() => onOpen(c)}
                title={`@${c.video.username}. Drag onto a day, click to watch.`}
                className={`ablage-reel${gezogen === c.video.id ? " zieht" : ""}`}
              >
                <Bild concept={c} />
                <span className="ablage-griff">
                  <GripVertical />
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ------------------------------------------------------ Kalender */}
      <div className={`planer-raster ${ansicht}`}>
        {WOCHENTAGE.map((w) => (
          <div key={w} className="planer-wt">
            {w}
          </div>
        ))}
        {tage.map((d) => {
          const key = zuText(d);
          const liste = nachTag.get(key) ?? [];
          const istHeute = key === heuteText;
          const vorbei = key < heuteText;
          const fremd = ansicht === "monat" && d.getMonth() !== monat;
          const istDeadline = deadline === key;
          const sichtbar = ansicht === "monat" ? liste.slice(0, 3) : liste;
          return (
            <div
              key={key}
              {...zielProps(key)}
              className={[
                "planer-tag",
                istHeute ? "heute" : "",
                vorbei ? "vorbei" : "",
                fremd ? "fremd" : "",
                ueber === key ? "ueber" : "",
                istDeadline ? "deadline" : "",
              ].join(" ")}
            >
              <div className="planer-tag-kopf">
                <span className="nr num">{d.getDate()}</span>
                {ansicht === "woche" && d.getDate() === 1 && (
                  <span className="mon">{d.toLocaleDateString("en-US", { month: "short" })}</span>
                )}
                {istDeadline && (
                  <span className="frist" title="Deadline">
                    <Flag />
                    {ansicht === "woche" && "Deadline"}
                  </span>
                )}
              </div>
              <div className={ansicht === "woche" ? "planer-tag-stapel" : "planer-tag-reihe"}>
                {sichtbar.map((c) => (
                  reelImTag(c, ansicht === "woche")
                ))}
                {ansicht === "monat" && liste.length > 3 && <span className="planer-mehr num">+{liste.length - 3}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
