// Kalender (05.12.2026) nach dem abgenommenen Entwurf "B + D · Click a creator"
// mit Posting/Production-Schalter. Posting: an welchem Tag welches Reel
// online geht. Production: Deadlines, Senden und Liefern der Collections.
// Gespeichert wird nur ueber den Collections-Store (Posting-Tag, Deadline,
// "posted") -- die Seite selbst haelt keine eigenen Daten.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  CalendarCheck,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clapperboard,
  ClockAlert,
  ExternalLink,
  Flag,
  GripVertical,
  NotebookPen,
  PackageCheck,
  Send,
  Timer,
  TriangleAlert,
  Users,
  X,
} from "../../lib/icons";
import type { Collection, Creator } from "../../types";
import { DEFAULT_THUMB_GRADIENT } from "../../data/mockData";
import {
  EV_FARBE,
  EV_NAME,
  ausKey,
  bereit,
  datumLang,
  ereignisse,
  evText,
  kalenderDaten,
  kurz,
  MON,
  montagVon,
  plural,
  plusTage,
  tagKey,
  tageZwischen,
  wtag,
  type EvArt,
  type KalEreignis,
  type KalReel,
  type KalSammlung,
} from "./kalenderDaten";
import { ZeitraumWahl, dieseWoche, monatsZeitraum, wochenDesMonats, zeitraumTitel, type Koernung, type Zeitraum } from "./ZeitraumWahl";
import "../../styles/familie.css";
import "./kalender.css";

type Modus = "post" | "prod";
type Zug = { art: "reel"; colId: string; videoId: string; tag?: string } | { art: "frist"; colId: string; tag?: string };
// Eine Spalte im Kalender: ein Tag oder (bei "Weekly") eine Woche.
type Spalte = { key: string; von: string; bis: string; kopf: string; klein: string; heute: boolean; tage: string[] };

const ROT = "#e0664f";
const GRUEN = "#63c07f";
const ORANGE = "var(--production)";

function initialen(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

function Avatar({ creator, gross }: { creator: Creator; gross?: boolean }) {
  const cls = `kal-av${gross ? " gross" : ""}`;
  if (creator.profileImage) return <img className={cls} src={creator.profileImage} alt="" />;
  return (
    <span className={cls} style={{ background: creator.avatarColor }} aria-hidden="true">
      {initialen(creator.name)}
    </span>
  );
}

function coverStil(r: KalReel | undefined): React.CSSProperties {
  const v = r?.concept.video;
  const verlauf = v?.thumbGradient ?? DEFAULT_THUMB_GRADIENT;
  return { backgroundImage: v?.thumbnailUrl ? `url("${v.thumbnailUrl}"), ${verlauf}` : verlauf };
}

function statusVon(r: KalReel, heute: string) {
  const b = bereit(r, heute);
  if (r.stufe === "Done") return { text: "Done", farbe: GRUEN };
  if (b === "verpasst") return { text: "Missed", farbe: ROT };
  return { text: r.stufe, farbe: b === "bald" ? ORANGE : "var(--t3)" };
}

function Status({ r, heute }: { r: KalReel; heute: string }) {
  const s = statusVon(r, heute);
  return (
    <span className="kal-st" style={{ color: s.farbe }}>
      <i />
      {s.text}
    </span>
  );
}

const EV_ICON: Record<EvArt, typeof Flag> = { frist: Flag, ueber: ClockAlert, send: Send, liefer: PackageCheck };

export function CalendarPage({
  creators,
  collections,
  saveError,
  onPlanConcept,
  onMarkPosted,
  onSetDeadline,
  onOpenCollection,
}: {
  creators: Creator[];
  collections: Collection[];
  saveError?: string | null;
  onPlanConcept: (collectionId: string, videoId: string, plannedOn: string | null) => void | Promise<void>;
  onMarkPosted: (collectionId: string, videoId: string, postedOn: string | null) => void | Promise<void>;
  onSetDeadline: (collectionId: string, tag: string) => unknown;
  onOpenCollection: (collectionId: string) => void;
}) {
  const [modus, setModus] = useState<Modus>("post");
  const [creatorId, setCreatorId] = useState<string | null>(null);
  const [zeit, setZeit] = useState<Zeitraum>(dieseWoche);
  const [koernung, setKoernung] = useState<Koernung>("tag");
  const [wahlAnker, setWahlAnker] = useState<DOMRect | null>(null);
  const [alleZeigen, setAlleZeigen] = useState(false);
  const [pop, setPop] = useState<{ cid: string; sp: Spalte; rect: DOMRect } | null>(null);
  const [reelOffen, setReelOffen] = useState<string | null>(null);
  const [samOffen, setSamOffen] = useState<string | null>(null);
  const [zielTag, setZielTag] = useState<string | null>(null);
  const zug = useRef<Zug | null>(null);

  const heute = tagKey(new Date());
  const post = modus === "post";
  // Bei "Weekly" sind die Spalten immer volle Wochen Montag bis Sonntag,
  // der gezeigte Bereich wird dafuer auf ganze Wochen erweitert.
  const bereich = useMemo(() => {
    if (koernung !== "woche") return { von: zeit.von, bis: zeit.bis };
    const mo = montagVon(ausKey(zeit.von));
    const so = plusTage(montagVon(ausKey(zeit.bis)), 6);
    return { von: tagKey(mo), bis: tagKey(so) };
  }, [zeit, koernung]);
  const alleTage = useMemo(() => {
    const out: string[] = [];
    const ende = ausKey(bereich.bis);
    for (let d = ausKey(bereich.von); d <= ende; d = plusTage(d, 1)) out.push(tagKey(d));
    return out;
  }, [bereich]);
  const spalten = useMemo<Spalte[]>(() => {
    if (koernung === "tag")
      return alleTage.map((t) => {
        const d = ausKey(t);
        const klein = alleTage.length > 7 && d.getDate() === 1 ? `1 ${MON[d.getMonth()]}` : String(d.getDate());
        return { key: t, von: t, bis: t, kopf: t === heute ? "Today" : wtag(d), klein, heute: t === heute, tage: [t] };
      });
    const out: Spalte[] = [];
    for (const t of alleTage) {
      const mo = tagKey(montagVon(ausKey(t)));
      const letzte = out[out.length - 1];
      if (letzte && letzte.key === mo) {
        letzte.bis = t;
        letzte.tage.push(t);
      } else out.push({ key: mo, von: t, bis: t, kopf: "", klein: "", heute: false, tage: [t] });
    }
    for (const s of out) {
      s.kopf = kurz(ausKey(s.von));
      s.klein = s.von === s.bis ? "" : `to ${kurz(ausKey(s.bis))}`;
      s.heute = heute >= s.von && heute <= s.bis;
    }
    return out;
  }, [alleTage, koernung, heute]);
  const imZeitraum = (t?: string) => !!t && t >= bereich.von && t <= bereich.bis;
  const inSpalte = (t: string | undefined, sp: Spalte) => !!t && t >= sp.von && t <= sp.bis;
  const istWoche = zeit.wahl === "week";
  const istMonat = zeit.wahl.startsWith("monat:");
  const zeitTitel = zeitraumTitel(zeit);
  const waehle = (z: Zeitraum) => {
    setZeit(z);
    setWahlAnker(null);
    setPop(null);
    setKoernung(tageZwischen(z.von, z.bis) + 1 > 31 ? "woche" : "tag");
  };
  const schieben = (r: 1 | -1) => {
    setPop(null);
    if (istMonat) {
      const d = ausKey(zeit.von);
      setZeit(monatsZeitraum(d.getFullYear(), d.getMonth() + r));
      return;
    }
    // Week 1, Week 2, ... eines Monats: zur naechsten Woche, am Monatsende
    // in die erste bzw. letzte Woche des Nachbarmonats.
    if (zeit.wahl.startsWith("w:")) {
      const d = ausKey(zeit.von);
      const liste = wochenDesMonats(d.getFullYear(), d.getMonth());
      const i = liste.findIndex((w) => w.von === zeit.von) + r;
      if (i >= 0 && i < liste.length) setZeit(liste[i]);
      else {
        const nachbar = wochenDesMonats(d.getFullYear(), d.getMonth() + r);
        setZeit(r > 0 ? nachbar[0] : nachbar[nachbar.length - 1]);
      }
      return;
    }
    const n = alleTage.length;
    const von = tagKey(plusTage(ausKey(zeit.von), r * n));
    const bis = tagKey(plusTage(ausKey(zeit.bis), r * n));
    const w = dieseWoche();
    setZeit({ von, bis, wahl: von === w.von && bis === w.bis ? "week" : "custom" });
  };
  // Ziel-Tag, wenn etwas auf eine Spalte fallen gelassen wird: bei einer
  // Woche bleibt der Wochentag erhalten, sonst der erste Tag der Spalte.
  const tagFuer = (sp: Spalte, alt?: string) => {
    if (sp.von === sp.bis) return sp.von;
    if (alt) {
      const kand = tagKey(plusTage(montagVon(ausKey(sp.von)), (ausKey(alt).getDay() + 6) % 7));
      if (kand >= sp.von && kand <= sp.bis) return kand;
    }
    return sp.von;
  };

  const { reels, sammlungen } = useMemo(() => kalenderDaten(collections, creators), [collections, creators]);
  const cr = (id: string) => creators.find((c) => c.id === id);
  const fokus = creatorId ? cr(creatorId) : undefined;
  const meine = (liste: KalReel[]) => (creatorId ? liste.filter((r) => r.creatorId === creatorId) : liste);

  // Fenster schliessen mit Escape -- das oberste zuerst.
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (wahlAnker) setWahlAnker(null);
      else if (reelOffen) setReelOffen(null);
      else if (samOffen) setSamOffen(null);
      else setPop(null);
    };
    window.addEventListener("keydown", taste);
    return () => window.removeEventListener("keydown", taste);
  }, [reelOffen, samOffen, wahlAnker]);

  // ---------- Ziehen ----------
  const ziehStart = (z: Zug) => (e: React.DragEvent) => {
    zug.current = z;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", JSON.stringify(z));
    e.stopPropagation();
  };
  const ablage = (sp: Spalte | null) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!zug.current) return;
      if (zug.current.art === "frist" && !sp) return;
      e.preventDefault();
      const k = sp ? sp.key : "null";
      if (zielTag !== k) setZielTag(k);
    },
    onDragLeave: () => setZielTag(null),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setZielTag(null);
      const z = zug.current;
      zug.current = null;
      setPop(null);
      if (!z) return;
      if (z.art === "reel") void onPlanConcept(z.colId, z.videoId, sp ? tagFuer(sp, z.tag) : null);
      else if (sp) void onSetDeadline(z.colId, tagFuer(sp, z.tag));
    },
  });
  const ziehEnde = () => {
    zug.current = null;
    setZielTag(null);
  };

  // ---------- Kennzahlen ----------
  const wocheReels = meine(reels).filter((r) => imZeitraum(r.tag));
  const kacheln = post
    ? (() => {
        const fertig = wocheReels.filter((r) => r.stufe === "Done").length;
        const verpasst = wocheReels.filter((r) => bereit(r, heute) === "verpasst").length;
        const offen = wocheReels.filter((r) => bereit(r, heute) === "bald").length;
        const ohne = creators.filter((c) => !wocheReels.some((r) => r.creatorId === c.id)).length;
        const k = [
          { icon: CalendarCheck, titel: istWoche ? "Planned this week" : "Planned", wert: wocheReels.length, farbe: undefined as string | undefined },
          { icon: CheckCircle2, titel: "Done", wert: fertig, farbe: GRUEN },
          { icon: Timer, titel: "Not finished", wert: offen, farbe: ORANGE },
          { icon: TriangleAlert, titel: "Missed", wert: verpasst, farbe: ROT },
        ];
        if (!creatorId) k.push({ icon: Users, titel: "Nothing planned", wert: ohne, farbe: undefined });
        return k;
      })()
    : (() => {
        const evs = alleTage.flatMap((t) => ereignisse(sammlungen, t, heute, creatorId ?? undefined));
        const n = (a: EvArt) => evs.filter((e) => e.art === a).length;
        return [
          { icon: Flag, titel: istWoche ? "Deadlines this week" : "Deadlines", wert: n("frist"), farbe: EV_FARBE.frist },
          { icon: ClockAlert, titel: "Overdue", wert: n("ueber"), farbe: EV_FARBE.ueber },
          { icon: Send, titel: "Sent", wert: n("send"), farbe: EV_FARBE.send },
          { icon: PackageCheck, titel: "Delivered", wert: n("liefer"), farbe: EV_FARBE.liefer },
        ];
      })();

  // ---------- Bausteine ----------
  const Legende = () =>
    post ? (
      <div className="kal-legende">
        <span style={{ color: GRUEN }}><i style={{ background: GRUEN }} />Done</span>
        <span style={{ color: ORANGE }}><i style={{ background: ORANGE }} />Not finished</span>
        <span style={{ color: ROT }}><i style={{ background: ROT }} />Missed</span>
      </div>
    ) : (
      <div className="kal-legende">
        {(["frist", "ueber", "send", "liefer"] as EvArt[]).map((a) => (
          <span key={a} style={{ color: EV_FARBE[a] }}>
            <i style={{ background: EV_FARBE[a] }} />
            {EV_NAME[a]}
          </span>
        ))}
      </div>
    );

  const ringKlasse = (r: KalReel) => (r.stufe === "Done" ? " gruen" : bereit(r, heute) === "verpasst" ? " rot" : bereit(r, heute) === "bald" ? " orange" : "");

  const Leiste = () => (
    <div className="kal-leiste">
      <button
        type="button"
        className={`kal-zeit${wahlAnker ? " offen" : ""}`}
        onClick={(e) => setWahlAnker(wahlAnker ? null : e.currentTarget.getBoundingClientRect())}
        title="Choose dates"
      >
        <h2>{zeitTitel}</h2>
        <ChevronDown />
      </button>
      <button type="button" className="kal-icon" onClick={() => schieben(-1)} title="Previous">
        <ChevronLeft />
      </button>
      <button type="button" className="kal-icon" onClick={() => schieben(1)} title="Next">
        <ChevronRight />
      </button>
      <button type="button" className="btn btn-dark kal-heute" onClick={() => waehle(dieseWoche())}>
        Today
      </button>
      <div className="kal-rechts">
        <Legende />
      </div>
    </div>
  );

  const EvEintrag = ({ e }: { e: KalEreignis }) => {
    const Icon = EV_ICON[e.art];
    const ziehbar = e.art === "frist" || e.art === "ueber";
    return (
      <button
        type="button"
        className={`kal-ev a-${e.art}`}
        draggable={ziehbar}
        onDragStart={ziehbar ? ziehStart({ art: "frist", colId: e.sam.col.id, tag: e.sam.deadline }) : undefined}
        onDragEnd={ziehEnde}
        onClick={(ev) => {
          ev.stopPropagation();
          setPop(null);
          setSamOffen(e.sam.col.id);
        }}
        title={`${e.sam.col.name} · ${evText(e, heute)}`}
      >
        <b>{e.sam.col.name}</b>
        <small style={{ color: EV_FARBE[e.art] }}>
          <Icon />
          {evText(e, heute)}
        </small>
      </button>
    );
  };

  // ---------- Uebersicht: alle Creator ----------
  const uebersicht = (
    <>
      <Leiste />
      <div
        className="kal-plan kal-raster"
        style={{
          gridTemplateColumns: `230px repeat(${spalten.length}, minmax(${spalten.length > 7 ? (koernung === "woche" ? 118 : 76) : 0}px, 1fr))`,
        }}
      >
        <div className="kal-kopf wer">{plural(creators.length, "creator")}</div>
        {spalten.map((sp) => (
          <div key={sp.key} className={`kal-kopf${sp.heute ? " heute" : ""}`}>
            <span>{sp.kopf}</span>
            <small className="num">{sp.klein}</small>
          </div>
        ))}
        {creators.map((c) => {
          const eig = reels.filter((r) => r.creatorId === c.id);
          let unter: React.ReactNode;
          if (post) {
            const w = eig.filter((r) => imZeitraum(r.tag));
            const vp = w.filter((r) => bereit(r, heute) === "verpasst").length;
            const nb = w.filter((r) => bereit(r, heute) === "bald").length;
            const monat = eig.filter((r) => r.tag && r.tag.slice(0, 7) === heute.slice(0, 7)).length;
            unter = !w.length ? (
              <small style={{ color: ORANGE }}>{istWoche ? "Nothing this week" : "Nothing planned"}</small>
            ) : (
              <small className="num" style={{ color: vp ? ROT : nb ? ORANGE : "var(--t3)" }}>
                {vp ? `${vp} missed` : nb ? `${nb} not finished` : `${plural(monat, "reel")} this month`}
              </small>
            );
          } else {
            const ev = alleTage.flatMap((t) => ereignisse(sammlungen, t, heute, c.id));
            const zahl = (a: EvArt) => ev.filter((e) => e.art === a).length;
            const wichtig = (["ueber", "frist", "send", "liefer"] as EvArt[]).find((a) => zahl(a));
            const WORT: Record<EvArt, string> = { ueber: "overdue", frist: istWoche ? "due this week" : "due", send: "sent", liefer: "delivered" };
            unter = wichtig ? (
              <small className="num" style={{ color: wichtig === "ueber" ? ROT : wichtig === "frist" ? EV_FARBE.frist : "var(--t3)" }}>
                {zahl(wichtig)} {WORT[wichtig]}
              </small>
            ) : (
              <small style={{ color: "var(--t3)" }}>{istWoche ? "Nothing this week" : "Nothing in this range"}</small>
            );
          }
          return (
            <div key={c.id} className="kal-zeile">
              <button type="button" className="kal-wer" onClick={() => setCreatorId(c.id)} title={`Open ${c.name}`}>
                <Avatar creator={c} />
                <span className="kal-wer-t">
                  <b>{c.name}</b>
                  {unter}
                </span>
                <ChevronRight className="kal-oeffnen" />
              </button>
              {spalten.map((sp) => {
                const t = sp.key;
                const ziel = ablage(sp);
                if (post) {
                  const liste = eig.filter((r) => inSpalte(r.tag, sp));
                  const zeig = liste.length > 3 ? liste.slice(0, 2) : liste;
                  return (
                    <div
                      key={t}
                      className={`kal-zelle${sp.heute ? " heute" : ""}${liste.length ? " klickbar" : ""}${zielTag === t ? " ziel" : ""}`}
                      onClick={(e) => liste.length && setPop({ cid: c.id, sp, rect: e.currentTarget.getBoundingClientRect() })}
                      {...ziel}
                    >
                      {liste.length > 0 && (
                        <div className="kal-cv-reihe">
                          {zeig.map((r) => (
                            <span
                              key={r.key}
                              className={`kal-cv${ringKlasse(r)}${r.posted ? " gepostet" : ""}`}
                              style={coverStil(r)}
                              draggable
                              onDragStart={ziehStart({ art: "reel", colId: r.colId, videoId: r.videoId, tag: r.tag })}
                              onDragEnd={ziehEnde}
                              title={`${r.colName} · @${r.concept.video.username} · ${statusVon(r, heute).text}`}
                            />
                          ))}
                          {liste.length > 3 && <span className="kal-cv-mehr">+{liste.length - 2}</span>}
                        </div>
                      )}
                    </div>
                  );
                }
                const ev = sp.tage.flatMap((x) => ereignisse(sammlungen, x, heute, c.id));
                const zeig = ev.length > 3 ? ev.slice(0, 2) : ev;
                return (
                  <div
                    key={t}
                    className={`kal-zelle${sp.heute ? " heute" : ""}${ev.length ? " klickbar" : ""}${zielTag === t ? " ziel" : ""}`}
                    onClick={(e) => ev.length && setPop({ cid: c.id, sp, rect: e.currentTarget.getBoundingClientRect() })}
                    {...ziel}
                  >
                    {zeig.map((e, i) => (
                      <EvEintrag key={i} e={e} />
                    ))}
                    {ev.length > 3 && <span className="kal-mehr">+{ev.length - 2} more</span>}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </>
  );

  // ---------- Fokus: eine Creatorin ----------
  const Karte = ({ r }: { r: KalReel }) => (
    <button
      type="button"
      className={`kal-karte${ringKlasse(r)}${r.posted ? " gepostet" : ""}`}
      draggable
      onDragStart={ziehStart({ art: "reel", colId: r.colId, videoId: r.videoId, tag: r.tag })}
      onDragEnd={ziehEnde}
      onClick={() => setReelOffen(r.key)}
      title={`${r.colName} · @${r.concept.video.username}`}
    >
      <span className={`kal-cv gross${r.posted ? " gepostet" : ""}`} style={coverStil(r)} />
      <span className="kal-karte-t">
        <b>{r.colName}</b>
        <small>@{r.concept.video.username}</small>
        <Status r={r} heute={heute} />
      </span>
    </button>
  );
  const SamKarte = ({ e }: { e: KalEreignis }) => {
    const ziehbar = e.art === "frist" || e.art === "ueber";
    const Icon = EV_ICON[e.art];
    return (
      <button
        type="button"
        className={`kal-karte sam a-${e.art}`}
        draggable={ziehbar}
        onDragStart={ziehbar ? ziehStart({ art: "frist", colId: e.sam.col.id, tag: e.sam.deadline }) : undefined}
        onDragEnd={ziehEnde}
        onClick={() => setSamOffen(e.sam.col.id)}
      >
        <span className="kal-cv gross stapel" style={coverStil(e.sam.reels[0])} />
        <span className="kal-karte-t">
          <b>{e.sam.col.name}</b>
          <small>{plural(e.sam.reels.length, "reel")}</small>
          <span className="kal-st" style={{ color: EV_FARBE[e.art] }}>
            <Icon />
            {evText(e, heute)}
          </span>
        </span>
      </button>
    );
  };

  const fokusAnsicht = fokus && (() => {
    const eig = reels.filter((r) => r.creatorId === fokus.id);
    const monat = eig.filter((r) => r.tag && r.tag.slice(0, 7) === heute.slice(0, 7)).length;
    const i = creators.indexOf(fokus);
    const vor = creators[(i - 1 + creators.length) % creators.length];
    const nach = creators[(i + 1) % creators.length];
    let backlogTitel: string, backlog: React.ReactNode, backlogZahl: number;
    if (post) {
      const offen = eig.filter((r) => !r.tag);
      const fertig = offen.filter((r) => r.stufe === "Done");
      const rest = offen.filter((r) => r.stufe !== "Done");
      backlogTitel = "No posting day";
      backlogZahl = offen.length;
      backlog = offen.length ? (
        <>
          {fertig.length > 0 && rest.length > 0 && (
            <div className="kal-gruppe" style={{ color: "#8fd9a5" }}>
              <CheckCircle2 />
              Ready to post<span className="num">{fertig.length}</span>
            </div>
          )}
          {fertig.map((r) => <Karte key={r.key} r={r} />)}
          {fertig.length > 0 && rest.length > 0 && (
            <div className="kal-gruppe">
              <Timer />
              Not finished<span className="num">{rest.length}</span>
            </div>
          )}
          {rest.map((r) => <Karte key={r.key} r={r} />)}
        </>
      ) : (
        <div className="kal-leer">Every reel has a posting day</div>
      );
    } else {
      const nichtGesendet = sammlungen.filter((s) => s.creatorId === fokus.id && !s.sends.length);
      backlogTitel = "Not sent yet";
      backlogZahl = nichtGesendet.length;
      backlog = nichtGesendet.length ? (
        nichtGesendet.map((s) => (
          <button key={s.col.id} type="button" className="kal-karte sam" onClick={() => setSamOffen(s.col.id)}>
            <span className="kal-cv gross stapel" style={coverStil(s.reels[0])} />
            <span className="kal-karte-t">
              <b>{s.col.name}</b>
              <small>
                {plural(s.reels.length, "reel")}
                {s.deadline ? ` · due ${kurz(ausKey(s.deadline))}` : ""}
              </small>
            </span>
          </button>
        ))
      ) : (
        <div className="kal-leer">All collections are sent</div>
      );
    }
    return (
      <>
        <div className="kal-fokus">
          <button type="button" className="kal-zurueck" onClick={() => setCreatorId(null)}>
            <ArrowLeft />
            All creators
          </button>
          <span className="kal-trenn" />
          <Avatar creator={fokus} gross />
          <div className="kal-fokus-n">
            <b>{fokus.name}</b>
            <small className="num">
              {post ? "Posting plan" : "Production"} · {plural(monat, "reel")} planned this month
            </small>
          </div>
          {creators.length > 1 && (
            <div className="kal-blaettern">
              <button type="button" className="kal-icon" title={vor.name} onClick={() => setCreatorId(vor.id)}>
                <ChevronUp />
              </button>
              <button type="button" className="kal-icon" title={nach.name} onClick={() => setCreatorId(nach.id)}>
                <ChevronDown />
              </button>
            </div>
          )}
        </div>
        <Leiste />
        <div className="kal-brett kal-raster" style={{ gridTemplateColumns: `220px repeat(${spalten.length}, minmax(128px, 1fr))` }}>
          <section className={`kal-spalte backlog${zielTag === "null" ? " ziel" : ""}`} {...(post ? ablage(null) : {})}>
            <div className="kal-spalte-k">
              <b>{backlogTitel}</b>
              <span className="n num">{backlogZahl}</span>
            </div>
            <div className="kal-spalte-b">{backlog}</div>
          </section>
          {spalten.map((sp) => {
            const t = sp.key;
            const liste = post
              ? eig.filter((r) => inSpalte(r.tag, sp))
              : sp.tage.flatMap((x) => ereignisse(sammlungen, x, heute, fokus.id));
            return (
              <section key={t} className={`kal-spalte${sp.heute ? " heute" : ""}${zielTag === t ? " ziel" : ""}`} {...ablage(sp)}>
                <div className="kal-spalte-k">
                  <b>{sp.kopf}</b>
                  <span className="d num">{sp.klein}</span>
                  <span className="n num">{liste.length}</span>
                </div>
                <div className="kal-spalte-b">
                  {liste.length === 0 && <div className="kal-leer">{post ? "Drop reels here" : "Nothing this day"}</div>}
                  {post
                    ? (liste as KalReel[]).map((r) => <Karte key={r.key} r={r} />)
                    : (liste as KalEreignis[]).map((e, i) => <SamKarte key={i} e={e} />)}
                </div>
              </section>
            );
          })}
        </div>
      </>
    );
  })();

  // ---------- Kopf ----------
  const anzahlWoche = (id: string) => reels.filter((r) => r.creatorId === id && imZeitraum(r.tag)).length;
  const sichtbarePills = alleZeigen ? creators : creators.slice(0, 7);

  return (
    <div className="rf-fam">
      <main className="sheet kal">
        <section className="hero appear">
          <div>
            <div className="kicker">
              <b>Calendar</b>
            </div>
            <h1 className="title">Content calendar</h1>
            <p className="lede">Who posts what, and when.</p>
          </div>
          <div className="hero-actions">
            <div className="seg kal-seg" role="tablist">
              <button type="button" className={post ? "on" : ""} onClick={() => { setModus("post"); setPop(null); }}>
                <CalendarDays />
                Posting
              </button>
              <button type="button" className={!post ? "on" : ""} onClick={() => { setModus("prod"); setPop(null); }}>
                <Clapperboard />
                Production
              </button>
            </div>
          </div>
        </section>

        {saveError && <p role="alert" className="fehler">{saveError}</p>}

        {creators.length === 0 ? (
          <div className="sec">
            <div className="empty kal-nichts">Add a creator to start planning.</div>
          </div>
        ) : (
          <>
            <div className="sec" style={{ paddingBottom: 22 }}>
              <div className="chips">
                <button type="button" className={`chip${!creatorId ? " on" : ""}`} onClick={() => setCreatorId(null)}>
                  All creators
                </button>
                {sichtbarePills.map((c) => (
                  <button key={c.id} type="button" className={`chip with-av${creatorId === c.id ? " on" : ""}`} onClick={() => setCreatorId(c.id)}>
                    <span className="av" style={c.profileImage ? undefined : { background: c.avatarColor }}>
                      {c.profileImage && <img src={c.profileImage} alt="" />}
                    </span>
                    {c.name}
                    <span className="num kal-chip-n">{anzahlWoche(c.id)}</span>
                  </button>
                ))}
                {creators.length > 7 && (
                  <button type="button" className="chip" onClick={() => setAlleZeigen(!alleZeigen)}>
                    {alleZeigen ? "Show less" : `${creators.length - 7} more`}
                    {alleZeigen ? <ChevronUp /> : <ChevronDown />}
                  </button>
                )}
              </div>
            </div>
            <div className="rule" />

            <div className="area kal-zahlen">
              <div className="krow">
                {kacheln.map((k) => (
                  <div key={k.titel} className="kpi">
                    <div className="kpi-label">
                      <k.icon style={k.farbe ? { color: k.farbe } : undefined} />
                      {k.titel}
                    </div>
                    <div className={`kpi-value num${k.wert ? "" : " zero"}`} style={k.wert && k.farbe ? { color: k.farbe } : undefined}>
                      {k.wert}
                      {k.titel === "Nothing planned" && <small className="kal-einheit">creators</small>}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="area kal-flaeche">{fokus ? fokusAnsicht : uebersicht}</div>
          </>
        )}
      </main>

      {wahlAnker && (
        <ZeitraumWahl
          anker={wahlAnker}
          zeit={zeit}
          koernung={koernung}
          onWahl={waehle}
          onKoernung={setKoernung}
          onZu={() => setWahlAnker(null)}
        />
      )}

      {pop && (
        <Fenster
          pop={pop}
          onZu={() => setPop(null)}
          titel={cr(pop.cid)?.name ?? ""}
          datum={pop.sp.von === pop.sp.bis ? datumLang(pop.sp.von) : `${kurz(ausKey(pop.sp.von))} to ${kurz(ausKey(pop.sp.bis))}`}
        >
          {post
            ? reels
                .filter((r) => r.creatorId === pop.cid && inSpalte(r.tag, pop.sp))
                .map((r) => (
                  <div
                    key={r.key}
                    className="kal-mp-zeile"
                    draggable
                    onDragStart={ziehStart({ art: "reel", colId: r.colId, videoId: r.videoId, tag: r.tag })}
                    onDragEnd={ziehEnde}
                    onClick={() => {
                      setPop(null);
                      setReelOffen(r.key);
                    }}
                  >
                    <button
                      type="button"
                      className={`kal-haken${r.posted ? " an" : ""}`}
                      title={r.posted ? "Posted. Click to undo" : "Mark as posted"}
                      onClick={(e) => {
                        e.stopPropagation();
                        void onMarkPosted(r.colId, r.videoId, r.posted ? null : heute);
                      }}
                    >
                      <Check />
                    </button>
                    <span className={`kal-cv${ringKlasse(r)}${r.posted ? " gepostet" : ""}`} style={coverStil(r)} />
                    <span className="kal-mp-t">
                      <b>{r.colName}</b>
                      <small>@{r.concept.video.username}</small>
                      <Status r={r} heute={heute} />
                    </span>
                    <GripVertical className="kal-griff" />
                  </div>
                ))
            : pop.sp.tage.flatMap((x) => ereignisse(sammlungen, x, heute, pop.cid)).map((e, i) => {
                const ziehbar = e.art === "frist" || e.art === "ueber";
                const Icon = EV_ICON[e.art];
                return (
                  <div
                    key={i}
                    className="kal-mp-zeile"
                    draggable={ziehbar}
                    onDragStart={ziehbar ? ziehStart({ art: "frist", colId: e.sam.col.id, tag: e.sam.deadline }) : undefined}
                    onDragEnd={ziehEnde}
                    onClick={() => {
                      setPop(null);
                      setSamOffen(e.sam.col.id);
                    }}
                  >
                    <span className="kal-cv stapel" style={coverStil(e.sam.reels[0])} />
                    <span className="kal-mp-t">
                      <b>{e.sam.col.name}</b>
                      <small>{plural(e.sam.reels.length, "reel")}</small>
                      <span className="kal-st" style={{ color: EV_FARBE[e.art] }}>
                        <Icon />
                        {evText(e, heute)}
                      </span>
                    </span>
                    {ziehbar && <GripVertical className="kal-griff" />}
                  </div>
                );
              })}
        </Fenster>
      )}

      {samOffen && (() => {
        const s = sammlungen.find((x) => x.col.id === samOffen);
        return s ? (
          <SammlungFenster
            s={s}
            heute={heute}
            creator={cr(s.creatorId)}
            onZu={() => setSamOffen(null)}
            onReel={(key) => setReelOffen(key)}
            onOpenCollection={() => onOpenCollection(s.col.id)}
          />
        ) : null;
      })()}

      {reelOffen && (() => {
        const r = reels.find((x) => x.key === reelOffen);
        return r ? (
          <ReelFenster
            r={r}
            heute={heute}
            creator={cr(r.creatorId)}
            onZu={() => setReelOffen(null)}
            onOpenCollection={() => onOpenCollection(r.colId)}
          />
        ) : null;
      })()}
    </div>
  );
}

// ---------- kleines Fenster ueber einer Zelle ----------
function Fenster({
  pop,
  onZu,
  titel,
  datum,
  children,
}: {
  pop: { rect: DOMRect };
  onZu: () => void;
  titel: string;
  datum: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: pop.rect.left, top: pop.rect.top });
  const anzahl = Array.isArray(children) ? children.length : 1;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    setPos({
      left: Math.max(12, Math.min(pop.rect.left, window.innerWidth - w - 12)),
      top: pop.rect.top + h > window.innerHeight - 12 ? Math.max(12, window.innerHeight - h - 12) : pop.rect.top,
    });
  }, [pop]);

  useEffect(() => {
    const weg = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onZu();
    };
    const roll = (e: Event) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      onZu();
    };
    const t = window.setTimeout(() => document.addEventListener("mousedown", weg), 0);
    window.addEventListener("scroll", roll, true);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("mousedown", weg);
      window.removeEventListener("scroll", roll, true);
    };
  }, [onZu]);

  return createPortal(
    <div className="rf-fam kal-portal">
      <div ref={ref} className="kal-pop" style={{ left: pos.left, top: pos.top }}>
        <div className="kal-pop-k">
          <b>{titel}</b>
          {datum}
          <span>{anzahl === 1 ? "1 item" : `${anzahl} items`}</span>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

// ---------- grosse Fenster ----------
function Huelle({ onZu, children, klasse }: { onZu: () => void; children: React.ReactNode; klasse?: string }) {
  return createPortal(
    <div className="rf-fam kal-portal">
      <div className="kal-dunkel" onMouseDown={(e) => e.target === e.currentTarget && onZu()}>
        <div className={`kal-fenster ${klasse ?? ""}`}>
          <button type="button" className="kal-zu" onClick={onZu} title="Close">
            <X />
          </button>
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
}

function ReelFenster({
  r,
  heute,
  creator,
  onZu,
  onOpenCollection,
}: {
  r: KalReel;
  heute: string;
  creator?: Creator;
  onZu: () => void;
  onOpenCollection: () => void;
}) {
  const v = r.concept.video;
  const quelle = v.previewVideoUrl ?? v.videoUrl;
  const [kaputt, setKaputt] = useState(false);
  const plattform = v.platform === "tiktok" ? "TikTok" : "Instagram";
  return (
    <Huelle onZu={onZu} klasse="reel">
      <div className="kal-briefing">
        <h3>
          <NotebookPen />
          Briefing
        </h3>
        {r.concept.notes ? <p>{r.concept.notes}</p> : <p className="leer">No briefing yet.</p>}
      </div>
      <div className="kal-video">
        {quelle && !kaputt ? (
          <video src={quelle} poster={v.thumbnailUrl} controls autoPlay muted playsInline onError={() => setKaputt(true)} />
        ) : (
          <div className="kal-video-ersatz" style={coverStil(r)}>
            <a href={v.sourceUrl} target="_blank" rel="noopener noreferrer" className="btn btn-dark">
              <ExternalLink />
              Watch on {plattform}
            </a>
          </div>
        )}
      </div>
      <div className="kal-info">
        <div className="blk">
          <div className="acc">@{v.username}</div>
          <a className="kal-zl" href={v.sourceUrl} target="_blank" rel="noopener noreferrer">
            <ExternalLink />
            Open on {plattform}
          </a>
        </div>
        <div className="blk">
          <div className="kal-zl">Collection<span>{r.colName}</span></div>
          <div className="kal-zl">Creator<span>{creator?.name ?? "–"}</span></div>
          <div className="kal-zl">Posting day<span>{r.tag ? datumLang(r.tag) : "Not planned"}</span></div>
          <div className="kal-zl">Status<span><Status r={r} heute={heute} /></span></div>
          {r.posted && r.concept.postedOn && (
            <div className="kal-zl">Posted<span style={{ color: "#8fd9a5" }}>{datumLang(r.concept.postedOn)}</span></div>
          )}
        </div>
        <div className="blk">
          <button type="button" className="btn btn-gold" onClick={onOpenCollection}>
            Open collection
          </button>
        </div>
      </div>
    </Huelle>
  );
}

function SammlungFenster({
  s,
  heute,
  creator,
  onZu,
  onReel,
  onOpenCollection,
}: {
  s: KalSammlung;
  heute: string;
  creator?: Creator;
  onZu: () => void;
  onReel: (key: string) => void;
  onOpenCollection: () => void;
}) {
  const ueber = !!s.deadline && s.deadline < heute && !s.geliefert;
  const letzterSend = [...s.sends].sort((a, b) => (a.tag < b.tag ? 1 : -1))[0];
  const fertig = s.reels.filter((r) => r.stufe === "Done").length;
  const anteil = s.reels.length ? Math.round((fertig / s.reels.length) * 100) : 0;
  return (
    <Huelle onZu={onZu} klasse="sam">
      <div className="kal-sf-kopf">
        <span className="kal-cv gross stapel" style={coverStil(s.reels[0])} />
        <div>
          <div className="tt">Collection</div>
          <h3>{s.col.name}</h3>
          <small>
            {creator?.name ?? "–"} · {plural(s.reels.length, "reel")}
          </small>
        </div>
        <button type="button" className="btn btn-gold" onClick={onOpenCollection}>
          Open collection
        </button>
      </div>
      <div className="kal-sf-zeit">
        <div className="kal-sf-feld">
          <small style={{ color: ueber ? ROT : EV_FARBE.frist }}>
            {ueber ? <ClockAlert /> : <Flag />}
            {ueber && s.deadline ? `Overdue · ${plural(tageZwischen(s.deadline, heute), "day")}` : "Deadline"}
          </small>
          <b style={ueber ? { color: "#f2a08f" } : undefined}>{s.deadline ? datumLang(s.deadline) : "No deadline"}</b>
        </div>
        <div className="kal-sf-feld">
          <small style={{ color: EV_FARBE.send }}>
            <Send />
            {letzterSend ? `Sent to ${letzterSend.wohin}` : "Sent"}
          </small>
          <b>{letzterSend ? datumLang(letzterSend.tag) : "Not sent yet"}</b>
        </div>
        <div className="kal-sf-feld">
          <small style={{ color: s.geliefert ? EV_FARBE.liefer : "var(--t3)" }}>
            <PackageCheck />
            Delivered
          </small>
          <b>{s.geliefert ? (s.geliefertAm ? datumLang(s.geliefertAm) : "Yes") : "Not back yet"}</b>
        </div>
      </div>
      <div className="kal-sf-fort">
        <div className="kal-sf-fk">
          <span>Reels done</span>
          <b className="num">
            {fertig} of {s.reels.length}
          </b>
        </div>
        <div className="kal-sf-spur">
          <i style={{ width: `${anteil}%` }} />
        </div>
      </div>
      <div className="kal-sf-raster">
        {s.reels.length ? (
          s.reels.map((r) => (
            <button
              key={r.key}
              type="button"
              className={`kal-cv${r.stufe === "Done" ? " gruen" : ""}${r.posted ? " gepostet" : ""}`}
              style={coverStil(r)}
              title={`@${r.concept.video.username} · ${r.stufe}`}
              onClick={() => onReel(r.key)}
            />
          ))
        ) : (
          <p className="kal-leer">No reels yet</p>
        )}
      </div>
    </Huelle>
  );
}
