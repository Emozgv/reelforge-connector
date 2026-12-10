// Zeitraum-Auswahl im Productions-Fenster (06.12.2026, Emre: "wie den vom
// Calendar"). Gleiches Aussehen wie die Auswahl im Kalender, aber fuer den
// Rueckblick: oben feste Zeitraeume nach hinten, darunter die Wochen des
// gezeigten Monats, rechts der Monatskalender (zwei Klicks = eigener
// Zeitraum). Die Kalender-Auswahl selbst bleibt unveraendert.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "../../styles/familie.css";
import "../calendar/kalender.css";
import { ChevronLeft, ChevronRight } from "../../lib/icons";
import { ausKey, plusTage, tagKey } from "../calendar/kalenderDaten";
import { monatName, monatsZeitraum, spanne, wochenDesMonats } from "../calendar/ZeitraumWahl";

export interface ProdZeitraum {
  // "alle" | "30" | "90" | "365" | "monat:YYYY-MM" | "w:YYYY-MM:N" | "custom"
  wahl: string;
  von?: string;
  bis?: string;
}

const WT_KURZ = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONATE_LANG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const ALLE_ZEIT: ProdZeitraum = { wahl: "alle" };

function zurueck(tage: number): ProdZeitraum {
  const h = new Date();
  return { wahl: String(tage), von: tagKey(plusTage(h, -tage)), bis: tagKey(h) };
}

/** Grenzen zum Filtern; feste Zeitraeume zaehlen immer ab heute. */
export function grenzenVon(z: ProdZeitraum): { von?: string; bis?: string } {
  if (z.wahl === "alle") return {};
  if (/^\d+$/.test(z.wahl)) return zurueck(Number(z.wahl));
  return { von: z.von, bis: z.bis };
}

export function prodZeitraumTitel(z: ProdZeitraum): string {
  if (z.wahl === "alle") return "All time";
  if (z.wahl === "30") return "Last 30 days";
  if (z.wahl === "90") return "Last 90 days";
  if (z.wahl === "365") return "Last 12 months";
  if (z.wahl.startsWith("monat:") && z.von) {
    const d = ausKey(z.von);
    return monatName(d.getFullYear(), d.getMonth());
  }
  if (z.wahl.startsWith("w:") && z.von && z.bis) return `Week ${z.wahl.split(":")[2]}, ${spanne(z.von, z.bis)}`;
  return z.von && z.bis ? spanne(z.von, z.bis) : "All time";
}

export function ZeitraumProduktion({
  anker,
  zeit,
  onWahl,
  onZu,
}: {
  anker: DOMRect;
  zeit: ProdZeitraum;
  onWahl: (z: ProdZeitraum) => void;
  onZu: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const jetzt = new Date();
  const [blatt, setBlatt] = useState(() => {
    const wm = zeit.wahl.match(/^(?:w|monat):(\d{4})-(\d{2})/);
    const d = wm ? new Date(Number(wm[1]), Number(wm[2]) - 1, 1) : zeit.wahl === "custom" && zeit.bis ? ausKey(zeit.bis) : jetzt;
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  // Rechtsbuendig unter dem Knopf, der Knopf sitzt am rechten Rand.
  const [pos, setPos] = useState({ left: anker.right - 476, top: anker.bottom + 8 });
  const [anfang, setAnfang] = useState<string | null>(null);
  const [schwebe, setSchwebe] = useState<string | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    setPos({
      left: Math.max(12, Math.min(anker.right - w, window.innerWidth - w - 12)),
      top: anker.bottom + 8 + h > window.innerHeight - 12 ? Math.max(12, window.innerHeight - h - 12) : anker.bottom + 8,
    });
  }, [anker]);

  useEffect(() => {
    const weg = (e: MouseEvent) => {
      const ziel = e.target as HTMLElement;
      if (ziel.closest?.(".prod-zeit")) return; // der Knopf selbst schaltet um
      if (ref.current && !ref.current.contains(ziel)) onZu();
    };
    const t = window.setTimeout(() => document.addEventListener("mousedown", weg), 0);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("mousedown", weg);
    };
  }, [onZu]);

  const heute = tagKey(jetzt);
  const jahr = blatt.getFullYear(), monat = blatt.getMonth();
  const wochen = wochenDesMonats(jahr, monat);
  const ganz = monatsZeitraum(jahr, monat);
  const gleich = (z: ProdZeitraum) => z.wahl === zeit.wahl && (/^(alle|\d+)$/.test(z.wahl) || (z.von === zeit.von && z.bis === zeit.bis));

  const Punkt = ({ text, z, klein, jetztDa }: { text: string; z: ProdZeitraum; klein?: string; jetztDa?: boolean }) => (
    <button type="button" className={`kal-zw-punkt${gleich(z) ? " on" : ""}${jetztDa ? " jetzt" : ""}`} onClick={() => onWahl(z)}>
      <span>{text}</span>
      {klein && <small>{klein}</small>}
    </button>
  );

  const tageImMonat = new Date(jahr, monat + 1, 0).getDate();
  const leer = (new Date(jahr, monat, 1).getDay() + 6) % 7;
  const felder: (string | null)[] = [
    ...Array.from({ length: leer }, () => null),
    ...Array.from({ length: tageImMonat }, (_, i) => tagKey(new Date(jahr, monat, i + 1))),
  ];
  while (felder.length % 7) felder.push(null);
  const g = grenzenVon(zeit);
  let a = g.von ?? "", b = g.bis ?? "";
  if (anfang) {
    const ende = schwebe ?? anfang;
    [a, b] = anfang <= ende ? [anfang, ende] : [ende, anfang];
  }
  const tagKlick = (t: string) => {
    if (!anfang) {
      setAnfang(t);
      return;
    }
    const [von, bis] = anfang <= t ? [anfang, t] : [t, anfang];
    setAnfang(null);
    setSchwebe(null);
    onWahl({ wahl: "custom", von, bis });
  };
  const z30 = zurueck(30), z90 = zurueck(90);

  return createPortal(
    <div className="rf-fam kal-portal">
      <div ref={ref} className="kal-zw prod-zw" style={{ left: pos.left, top: pos.top }}>
        <div className="kal-zw-links">
          <div className="kal-zw-block">
            <Punkt text="All time" z={ALLE_ZEIT} />
            <Punkt text="Last 30 days" z={z30} klein={spanne(z30.von!, z30.bis!)} />
            <Punkt text="Last 90 days" z={z90} klein={spanne(z90.von!, z90.bis!)} />
            <Punkt text="Last 12 months" z={zurueck(365)} />
          </div>
          <div className="kal-zw-block">
            <div className="kal-zw-titel">{MONATE_LANG[monat]}</div>
            {wochen.map((w, i) => (
              <Punkt key={w.wahl} text={`Week ${i + 1}`} z={w} klein={spanne(w.von, w.bis)} jetztDa={heute >= w.von && heute <= w.bis} />
            ))}
            <Punkt text="Whole month" z={ganz} klein={spanne(ganz.von, ganz.bis)} />
          </div>
        </div>
        <div className="kal-zw-rechts">
          <div className="kal-zw-kopf">
            <button type="button" className="kal-zw-pfeil" title="Previous month" onClick={() => setBlatt(new Date(jahr, monat - 1, 1))}>
              <ChevronLeft />
            </button>
            <b>{monatName(jahr, monat)}</b>
            <button type="button" className="kal-zw-pfeil" title="Next month" onClick={() => setBlatt(new Date(jahr, monat + 1, 1))}>
              <ChevronRight />
            </button>
          </div>
          <div className="kal-zw-raster">
            {WT_KURZ.map((w) => (
              <span key={w} className="kal-zw-wt">{w}</span>
            ))}
            {felder.map((t, i) => {
              if (!t) return <span key={`l${i}`} />;
              const drin = !!a && t >= a && t <= b;
              const spalte = i % 7;
              const cls = [
                "kal-zw-tag",
                drin ? "drin" : "",
                drin && (t === a || t === b) ? "ende" : "",
                drin && (t === a || spalte === 0 || ausKey(t).getDate() === 1) ? "links" : "",
                drin && (t === b || spalte === 6 || ausKey(t).getDate() === tageImMonat) ? "rechts" : "",
                t === heute ? "heute" : "",
              ].join(" ");
              return (
                <button key={t} type="button" className={cls} onClick={() => tagKlick(t)} onMouseEnter={() => anfang && setSchwebe(t)}>
                  <span>{ausKey(t).getDate()}</span>
                </button>
              );
            })}
          </div>
          <div className="prod-zw-hinweis">{anfang ? "Now pick the last day." : "Pick two days for your own range."}</div>
        </div>
      </div>
    </div>,
    document.body
  );
}
