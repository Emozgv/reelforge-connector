// Zeitraum-Auswahl des Kalenders (05.12.2026). Nur feste, realistische
// Zeitraeume (Emres Wunsch): diese/naechste Woche, letzter Monat und die
// Wochen eines Monats (Week 1, Week 2, ...) bzw. der ganze Monat.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight } from "../../lib/icons";
import { MON, ausKey, montagVon, plusTage, tagKey } from "./kalenderDaten";

export type Koernung = "tag" | "woche";
export interface Zeitraum {
  von: string;
  bis: string;
  // "week" | "next" | "monat:YYYY-MM" | "w:YYYY-MM:N" | "custom"
  wahl: string;
}

const WT_KURZ = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONATE_LANG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function dieseWoche(): Zeitraum {
  const m = montagVon(new Date());
  return { von: tagKey(m), bis: tagKey(plusTage(m, 6)), wahl: "week" };
}

function naechsteWoche(): Zeitraum {
  const m = plusTage(montagVon(new Date()), 7);
  return { von: tagKey(m), bis: tagKey(plusTage(m, 6)), wahl: "next" };
}

export function monatsZeitraum(jahr: number, monat: number): Zeitraum {
  const erster = new Date(jahr, monat, 1);
  const letzter = new Date(erster.getFullYear(), erster.getMonth() + 1, 0);
  return { von: tagKey(erster), bis: tagKey(letzter), wahl: `monat:${erster.getFullYear()}-${String(erster.getMonth() + 1).padStart(2, "0")}` };
}

export const monatName = (jahr: number, monat: number) => {
  const d = new Date(jahr, monat, 1);
  return `${MONATE_LANG[d.getMonth()]} ${d.getFullYear()}`;
};

// Die Wochen eines Monats: immer volle Wochen Montag bis Sonntag. Eine
// Woche ueber die Monatsgrenze gehoert zu dem Monat, in dem die meisten
// ihrer Tage liegen (dort, wo ihr Donnerstag liegt). So hat jeder Monat
// 4 oder 5 echte Wochen und keine Reste von ein, zwei Tagen.
export function wochenDesMonats(jahr: number, monat: number): Zeitraum[] {
  const erster = new Date(jahr, monat, 1);
  const j = erster.getFullYear(), m = erster.getMonth();
  const schluessel = `${j}-${String(m + 1).padStart(2, "0")}`;
  let mo = montagVon(erster);
  if (plusTage(mo, 3).getMonth() !== m) mo = plusTage(mo, 7);
  const out: Zeitraum[] = [];
  while (plusTage(mo, 3).getMonth() === m) {
    out.push({ von: tagKey(mo), bis: tagKey(plusTage(mo, 6)), wahl: `w:${schluessel}:${out.length + 1}` });
    mo = plusTage(mo, 7);
  }
  return out;
}

// "7 to 13 Dec" / "28 Nov to 4 Dec"
export function spanne(von: string, bis: string) {
  const a = ausKey(von), b = ausKey(bis);
  if (von === bis) return `${b.getDate()} ${MON[b.getMonth()]}`;
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()} to ${b.getDate()} ${MON[b.getMonth()]}`
    : `${a.getDate()} ${MON[a.getMonth()]} to ${b.getDate()} ${MON[b.getMonth()]}`;
}

// Titel oben in der Leiste.
export function zeitraumTitel(z: Zeitraum) {
  if (z.wahl.startsWith("monat:")) {
    const d = ausKey(z.von);
    return monatName(d.getFullYear(), d.getMonth());
  }
  if (z.wahl.startsWith("w:")) return `Week ${z.wahl.split(":")[2]} · ${spanne(z.von, z.bis)}`;
  return spanne(z.von, z.bis);
}

export function ZeitraumWahl({
  anker,
  zeit,
  koernung,
  onWahl,
  onKoernung,
  onZu,
}: {
  anker: DOMRect;
  zeit: Zeitraum;
  koernung: Koernung;
  onWahl: (z: Zeitraum) => void;
  onKoernung: (k: Koernung) => void;
  onZu: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const jetzt = new Date();
  // Geoeffnet wird im Monat des gewaehlten Zeitraums (sonst im aktuellen).
  const [blatt, setBlatt] = useState(() => {
    const h = tagKey(jetzt);
    // Eine Monatswoche oeffnet in ihrem Monat, auch wenn sie im Vormonat beginnt.
    const wm = zeit.wahl.match(/^(?:w|monat):(\d{4})-(\d{2})/);
    const d = wm ? new Date(Number(wm[1]), Number(wm[2]) - 1, 1) : h >= zeit.von && h <= zeit.bis ? jetzt : ausKey(zeit.von);
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [pos, setPos] = useState({ left: anker.left, top: anker.bottom + 8 });
  const [anfang, setAnfang] = useState<string | null>(null);
  const [schwebe, setSchwebe] = useState<string | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    setPos({
      left: Math.max(12, Math.min(anker.left, window.innerWidth - w - 12)),
      top: anker.bottom + 8 + h > window.innerHeight - 12 ? Math.max(12, window.innerHeight - h - 12) : anker.bottom + 8,
    });
  }, [anker]);

  useEffect(() => {
    const weg = (e: MouseEvent) => {
      const ziel = e.target as HTMLElement;
      if (ziel.closest?.(".kal-zeit")) return; // der Knopf selbst schaltet um
      if (ref.current && !ref.current.contains(ziel)) onZu();
    };
    const t = window.setTimeout(() => document.addEventListener("mousedown", weg), 0);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("mousedown", weg);
    };
  }, [onZu]);

  const gleich = (z: Zeitraum) => z.von === zeit.von && z.bis === zeit.bis;
  const heute = tagKey(jetzt);
  const jahr = blatt.getFullYear(), monat = blatt.getMonth();
  const wochen = wochenDesMonats(jahr, monat);
  const ganz = monatsZeitraum(jahr, monat);
  const schnell = [
    { text: "This week", z: dieseWoche() },
    { text: "Next week", z: naechsteWoche() },
    { text: "Last month", z: monatsZeitraum(jetzt.getFullYear(), jetzt.getMonth() - 1) },
  ];

  const Punkt = ({ text, z, klein }: { text: string; z: Zeitraum; klein?: string }) => (
    <button type="button" className={`kal-zw-punkt${gleich(z) ? " on" : ""}`} onClick={() => onWahl(z)}>
      <span>{text}</span>
      {klein && <small>{klein}</small>}
    </button>
  );

  // Kleiner Monatskalender: nur die Tage dieses Monats, Woche ab Montag.
  // Zwei Klicks waehlen einen eigenen Zeitraum.
  const tageImMonat = new Date(jahr, monat + 1, 0).getDate();
  const leer = (new Date(jahr, monat, 1).getDay() + 6) % 7;
  const felder: (string | null)[] = [
    ...Array.from({ length: leer }, () => null),
    ...Array.from({ length: tageImMonat }, (_, i) => tagKey(new Date(jahr, monat, i + 1))),
  ];
  while (felder.length % 7) felder.push(null);
  let a = zeit.von, b = zeit.bis;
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
    onWahl({ von, bis, wahl: "custom" });
  };

  return createPortal(
    <div className="rf-fam kal-portal">
      <div ref={ref} className="kal-zw" style={{ left: pos.left, top: pos.top }}>
        <div className="kal-zw-links">
          <div className="kal-zw-block">
            {schnell.map((s) => (
              <Punkt key={s.text} text={s.text} z={s.z} klein={s.text === "Last month" ? MONATE_LANG[ausKey(s.z.von).getMonth()] : spanne(s.z.von, s.z.bis)} />
            ))}
          </div>
          <div className="kal-zw-block">
            <div className="kal-zw-titel">{MONATE_LANG[monat]}</div>
            {wochen.map((w, i) => (
              <button
                key={w.wahl}
                type="button"
                className={`kal-zw-punkt${gleich(w) ? " on" : ""}${heute >= w.von && heute <= w.bis ? " jetzt" : ""}`}
                onClick={() => onWahl(w)}
              >
                <span>Week {i + 1}</span>
                <small>{spanne(w.von, w.bis)}</small>
              </button>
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
              const drin = t >= a && t <= b;
              const spalte = i % 7;
              const cls = [
                "kal-zw-tag",
                drin ? "drin" : "",
                t === a || t === b ? "ende" : "",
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
          <div className="kal-zw-koernung">
            <div className="kal-zw-titel">Granularity</div>
            <div className="kal-zw-knoepfe">
              <button type="button" className={koernung === "tag" ? "on" : ""} onClick={() => onKoernung("tag")}>
                Daily
              </button>
              <button type="button" className={koernung === "woche" ? "on" : ""} onClick={() => onKoernung("woche")}>
                Weekly
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
