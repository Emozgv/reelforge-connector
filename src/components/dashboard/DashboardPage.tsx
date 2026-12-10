import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  CalendarDays,
  CircleHelp,
  ClockAlert,
  FolderOpen,
  FolderPlus,
  MessageCircleQuestion,
  PackageCheck,
  Pencil,
  Play,
  Plus,
  Radar,
  RefreshCw,
  Send,
  Sun,
  X,
  Users,
  type LucideIcon,
} from "../../lib/icons";
import { useActivityFeed, type ActivityFeedItem } from "../../state/useActivityFeed";
import type { ActivityEventType } from "../../lib/activityMapping";
import { useCreatorBillingSummaries } from "../../state/useCreatorBillingSummaries";
import { collectionBaseName, groupCollectionsByFamily } from "../../lib/collectionNaming";
import type { Collection, CollectionConcept, Creator, Submission } from "../../types";
import { Benachrichtigungen } from "../shared/Benachrichtigungen";
import { formatCompactNumber } from "../../lib/formatCount";
import "./entwurf18.css";
import "./apfel.css";

// =====================================================================
// DAS DASHBOARD NACH ENTWURF 18 (29.11.2026)
//
// Aufbau 1:1 aus design/preview/entwurf-18 (= Entwurf 13 mit den drei
// Owner-Informationen). Die vorige Fassung liegt als Sicherung unter
// design/preview/entwurf-18/DashboardPage-vor-Entwurf-18.tsx.txt.
//
// WAS ECHT IST:
//   Alle Zahlen, Namen und Zeiten kommen aus den Daten der App. Sydney-
//   Uebergaben zaehlen mit (In Production, Delivered, Pipeline).
//   Creators: Verbrauch, Kontingent und Zeitraum kommen aus derselben
//   Abrechnungs-Auskunft wie Billing.
//
// BEWUSST SO, NICHT ERFUNDEN:
//   - "Open questions": Rueckfragen der Produktion haben heute keinen
//     Text. Es steht deshalb nur da, DASS die Produktion wartet.
//   - "Ready to approve" fuehrt in die Library. Freigegeben wird dort,
//     wo man die gelieferten Reels sieht -- nicht blind vom Dashboard.
//   - "Haengt fest": vorlaeufig nur "Deadline vorbei, nichts geliefert".
//     Eine Regel fuer "zu lange ohne Lieferung" ist noch nicht
//     entschieden; die ETA ist freier Text und taugt nicht als Frist.
//   - Der Zeitraum oben rechts wirkt auf die Aktivitaet.
//   - Der Vorschau-Schalter und die Beispielzeilen des Entwurfs gehoeren
//     nicht ins Produkt.
// =====================================================================

const STAGE_ORDER = ["Saved", "In Review", "In Production", "Delivered", "Cancelled"] as const;
type Stage = (typeof STAGE_ORDER)[number];

const STAGE_COLOR: Record<Stage, string> = {
  Saved: "var(--saved)",
  "In Review": "var(--review)",
  "In Production": "var(--production)",
  Delivered: "var(--delivered)",
  Cancelled: "var(--cancelled)",
};

/** Was eine Stufe fuer die Agentur bedeutet -- leise rechts neben der Stufe
 *  im Collections-Bereich (Texte 04.12.2026). */
const STAGE_SUB: Record<Stage, string> = {
  Saved: "Still with you",
  "In Review": "Sent, waiting to start",
  "In Production": "Being made",
  Delivered: "Finished and back with you",
  Cancelled: "Stopped",
};

// Reihenfolge der Gruppen in der Liste: was laeuft, steht oben.
const LEDGER_ORDER: Stage[] = ["In Production", "In Review", "Saved", "Delivered", "Cancelled"];
// Ab so vielen Konzepten kann eine Collection an ReelForge gehen (wie in der Collection selbst).
const MIN_SEND_COUNT = 10;

const ZEITRAEUME = [
  { tage: 7, label: "Last 7 days" },
  { tage: 30, label: "Last 30 days" },
  { tage: 90, label: "Last 90 days" },
] as const;

const TAG_MS = 24 * 3600 * 1000;
const MONATE: Record<string, number> = {
  Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
};

/** Zeitpunkt aus den Uebergaben. Die ReelForge-Uebergaben tragen eine
 *  aufbereitete Anzeige ("26 Nov 2026 · 15:40"), die an Sydney den
 *  Datenbank-Zeitpunkt -- beides wird hier verstanden. */
function zeitVon(s?: string | null): number | null {
  if (!s) return null;
  const m = s.match(/^(\d{1,2}) ([A-Z][a-z]{2}) (\d{4}) · (\d{1,2}):(\d{2})$/);
  if (m && m[2] in MONATE) return new Date(+m[3], MONATE[m[2]], +m[1], +m[4], +m[5]).getTime();
  const t = new Date(s).getTime();
  return Number.isNaN(t) ? null : t;
}

function tagesBeginn(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function wann(t: number | null): string {
  if (t == null) return "—";
  const tage = Math.round((tagesBeginn(Date.now()) - tagesBeginn(t)) / TAG_MS);
  if (tage <= 0) return "today";
  if (tage === 1) return "yesterday";
  if (tage < 7) return `${tage} days ago`;
  const wochen = Math.floor(tage / 7);
  if (wochen < 27) return `${wochen} week${wochen === 1 ? "" : "s"} ago`;
  return datumKurz(t);
}

const MONATSNAMEN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Kurz wie bei Instagram: "today", "3d", "14w" -- fuer schmale Karten. */
function wannKurz(t: number | null): string {
  if (t == null) return "";
  const tage = Math.round((tagesBeginn(Date.now()) - tagesBeginn(t)) / TAG_MS);
  if (tage <= 0) return "today";
  if (tage < 7) return `${tage}d`;
  const wochen = Math.floor(tage / 7);
  if (wochen < 27) return `${wochen}w`;
  return datumKurz(t);
}

function datumKurz(t: number): string {
  const d = new Date(t);
  return `${d.getDate()} ${MONATSNAMEN[d.getMonth()]}`;
}

function uhrzeit(t: number): string {
  return new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function plural(n: number, wort: string): string {
  return `${n} ${wort}${n === 1 ? "" : "s"}`;
}

function initialen(name: string): string {
  const woerter = name.trim().split(/\s+/).filter(Boolean);
  if (woerter.length > 1) return (woerter[0][0] + woerter[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

// ---- Uebergaben und Stufe einer Collection ----

const RF_LAUFEND = (s: Submission) => s.status !== "Finished" && s.status !== "Cancelled";
const SYD_LAUFEND = (status: string) => status !== "Finished" && status !== "Cancelled";

/** Die Stufe einer Collection, Sydney eingeschlossen. Der Collection-
 *  Status bleibt bei einer Sydney-Uebergabe "Draft" -- deshalb wird auf
 *  die Uebergaben selbst geschaut: was laeuft, zaehlt vor dem, was
 *  geliefert ist, und das vor dem Entwurf. */
function collectionStage(c: Collection): Stage {
  const syd = c.sydSubmissions ?? [];
  const rfLaufend = c.submissions.filter(RF_LAUFEND);
  if (rfLaufend.some((s) => s.status === "In Progress" || s.status === "Check Inbox")) return "In Production";
  if (syd.some((s) => SYD_LAUFEND(s.status))) return "In Production";
  if (rfLaufend.length > 0) return "In Review";
  if (c.status === "Completed") return "Delivered";
  if (c.submissions.some((s) => s.status === "Finished") || syd.some((s) => s.status === "Finished")) return "Delivered";
  const letzte = c.submissions[c.submissions.length - 1];
  if (c.status === "Sent" && letzte?.status === "Cancelled") return "Cancelled";
  if (c.status === "Sent") return "In Review";
  return "Saved";
}

/** Juengste Uebergabe (ReelForge oder Sydney) einer Collection. */
function letzteUebergabe(c: Collection): { t: number | null; syd: boolean } | null {
  const alle = [
    ...c.submissions.map((s) => ({ t: zeitVon(s.sentAt), syd: false })),
    ...(c.sydSubmissions ?? []).map((s) => ({ t: zeitVon(s.sentAt), syd: true })),
  ];
  if (alle.length === 0) return null;
  return alle.reduce((a, b) => ((b.t ?? 0) > (a.t ?? 0) ? b : a));
}

/** Haengt fest = Deadline vorbei und noch nicht geliefert. */
function haengt(c: Collection, stufe: Stage): number | null {
  if (!c.deadline || (stufe !== "In Review" && stufe !== "In Production")) return null;
  const frist = new Date(`${c.deadline}T23:59:59`).getTime();
  if (Number.isNaN(frist) || frist >= Date.now()) return null;
  return Math.max(1, Math.floor((Date.now() - frist) / TAG_MS));
}

// ---- Aktivitaet ----

const EREIGNIS: Partial<Record<ActivityEventType, { titel: string; icon: LucideIcon }>> = {
  collection_created: { titel: "Collection created", icon: FolderPlus },
  collection_renamed: { titel: "Collection renamed", icon: Pencil },
  collection_status_changed: { titel: "Status changed", icon: RefreshCw },
  concept_added: { titel: "Concept added", icon: Plus },
  submission_created: { titel: "Sent to production", icon: Send },
  submission_finished: { titel: "Batch delivered", icon: PackageCheck },
  submission_check_inbox: { titel: "Production needs your input", icon: MessageCircleQuestion },
  regeneration_requested: { titel: "Regeneration requested", icon: RefreshCw },
};

type Ereignis = {
  id: string;
  titel: string;
  unter: string;
  icon: LucideIcon;
  collectionId: string | null;
  t: number;
};

/** Auswahl "All creators" / eine Creatorin fuer den Collections-Bereich. */
function CreatorWahl({
  creators,
  wert,
  onWahl,
}: {
  creators: Creator[];
  wert: string | null;
  onWahl: (id: string | null) => void;
}) {
  const [offen, setOffen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!offen) return;
    const klick = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOffen(false);
    };
    const taste = (e: KeyboardEvent) => e.key === "Escape" && setOffen(false);
    document.addEventListener("mousedown", klick);
    document.addEventListener("keydown", taste);
    return () => {
      document.removeEventListener("mousedown", klick);
      document.removeEventListener("keydown", taste);
    };
  }, [offen]);
  const gewaehlt = creators.find((c) => c.id === wert);
  const eintraege: { id: string | null; name: string; creator?: Creator }[] = [
    { id: null, name: "All creators" },
    ...creators.map((c) => ({ id: c.id, name: c.name, creator: c })),
  ];
  return (
    <div className="cwahl" ref={ref}>
      <button
        type="button"
        className={`cwahl-knopf${gewaehlt ? " an" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={offen}
        onClick={() => setOffen((o) => !o)}
      >
        {gewaehlt && <Avatar creator={gewaehlt} className="cw-bild" />}
        <span>{gewaehlt?.name ?? "All creators"}</span>
        <ChevronDown />
      </button>
      {offen && (
        <div className="cwahl-menue" role="listbox" aria-label="Show collections of">
          {eintraege.map((e) => {
            const an = e.id === (gewaehlt?.id ?? null);
            return (
              <button
                key={e.id ?? "alle"}
                type="button"
                role="option"
                aria-selected={an}
                className={`cwahl-option${an ? " an" : ""}${e.id === null ? " alle" : ""}`}
                onClick={() => {
                  onWahl(e.id);
                  setOffen(false);
                }}
              >
                {e.creator ? (
                  <Avatar creator={e.creator} className="cw-bild" />
                ) : (
                  <span className="cw-bild cw-alle" aria-hidden="true">
                    <Users />
                  </span>
                )}
                <span className="cw-name">{e.name}</span>
                <span className="cw-haken">{an && <Check />}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Avatar({ creator, className }: { creator?: Creator; className: string }) {
  if (creator?.profileImage) return <img className={className} src={creator.profileImage} alt="" />;
  return (
    <span
      className={`${className} ini`}
      aria-hidden="true"
      style={creator ? { background: creator.avatarColor, color: "#0c0c0e", boxShadow: "none" } : undefined}
    >
      {creator ? initialen(creator.name) : "—"}
    </span>
  );
}

export function DashboardPage({
  userName,
  workspaceId,
  creators,
  collections,
  alleCollections,
  activity,
  onOpenResearch,
  onOpenCollection,
  onOpenCollections,
  onOpenCalendar,
  onOpenCreators,
  onOpenCreator,
  onOpenProduction,
  onOpenLibrary,
  onOpenSettings,
  onApprove,
  collectionsError,
}: {
  userName?: string;
  workspaceId?: string;
  creators: Creator[];
  collections: Collection[];
  /** Mit den entfernten Collections -- nur fuer "Ready to approve", denn
   *  eine Lieferung bleibt freizugeben, auch wenn ihre Collection aus der
   *  Uebersicht genommen wurde. */
  alleCollections?: Collection[];
  activity: { items: ActivityFeedItem[]; loading: boolean };
  /** Wird nicht mehr genutzt: "View all" bei den Konzepten fuehrt jetzt in
   *  die Collections, wo die gespeicherten Konzepte liegen. */
  onOpenHub?: () => void;
  onOpenResearch: () => void;
  onOpenCollection: (collectionId: string) => void;
  onOpenCollections: () => void;
  onOpenCalendar?: () => void;
  onOpenCreators: () => void;
  onOpenCreator?: (creatorId: string) => void;
  onOpenProduction: () => void;
  onOpenLibrary?: () => void;
  onOpenBilling?: () => void;
  onOpenSettings?: () => void;
  /** Freigabe einer gelieferten Uebergabe -- dieselbe Funktion wie in der
   *  Library. Meldet zurueck, ob es geklappt hat. */
  onApprove?: (collectionId: string, submissionId: string) => Promise<boolean>;
  /** Collections konnten nicht geladen werden. */
  collectionsError?: string | null;
}) {
  const firstName = userName ? (userName.includes("@") ? userName.split("@")[0] : userName) : "";
  const [tage, setTage] = useState<number>(30);
  const [alleZeigen, setAlleZeigen] = useState(false);
  const [freigabeFehler, setFreigabeFehler] = useState<string | null>(null);
  const [freigabeLaeuft, setFreigabeLaeuft] = useState<string | null>(null);
  const billing = useCreatorBillingSummaries(workspaceId);
  // Eigener, laengerer Verlauf fuer die Zeitleiste. Der gemeinsame der App
  // reicht nur 12 Eintraege weit -- zwoelf "Concept added" hintereinander
  // fuellten ihn ganz, und uebrig blieb eine einzige Zeile. Die Glocke
  // behaelt ihren eigenen, damit sich dort nichts aendert.
  const verlaufLang = useActivityFeed(workspaceId, 80);

  const creatorById = useMemo(() => new Map(creators.map((c) => [c.id, c])), [creators]);
  const bestand = alleCollections ?? collections;
  const collectionById = useMemo(() => new Map(bestand.map((c) => [c.id, c])), [bestand]);
  const offen = useMemo(() => collections.filter((c) => !c.archivedAt), [collections]);

  // ---- Oben: "This week" + "Deadlines" (Emre, 05.12.2026, Variante A) ----
  // Ersetzt die drei Karten Needs Attention / In Production / Delivered.
  // Woche = Montag bis Sonntag dieser Kalenderwoche. Gezaehlt wird, was im
  // Kalender einer Collection auf einen Tag gelegt ist (abgelehnte nicht),
  // jedes Reel je Tag nur einmal.
  const wocheOben = useMemo(() => {
    const heute = tagesBeginn(Date.now());
    const wochentag = (new Date(heute).getDay() + 6) % 7; // Montag = 0
    const montag = tagesBeginn(heute - wochentag * TAG_MS + 12 * 3600 * 1000);
    const tage = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(montag);
      d.setDate(d.getDate() + i);
      return { t: tagesBeginn(d.getTime()), anzahl: 0, wer: new Map<string, number>() };
    });
    const gesehen = new Set<string>();
    for (const c of offen) {
      for (const k of c.concepts) {
        if (!k.plannedOn || k.status === "Rejected") continue;
        const t = new Date(`${k.plannedOn}T00:00:00`).getTime();
        const tag = tage.find((x) => x.t === t);
        if (!tag) continue;
        const schluessel = `${k.video.id}|${t}`;
        if (gesehen.has(schluessel)) continue;
        gesehen.add(schluessel);
        const wer = k.creatorId ?? c.creatorId;
        tag.anzahl += 1;
        tag.wer.set(wer, (tag.wer.get(wer) ?? 0) + 1);
      }
    }
    const mitPlan = new Set(tage.flatMap((x) => [...x.wer.keys()]));
    return {
      heute,
      tage: tage.map((x) => ({ ...x, wer: [...x.wer.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id) })),
      summe: tage.reduce((n, x) => n + x.anzahl, 0),
      ohnePlan: creators.filter((cr) => !mitPlan.has(cr.id)).length,
      von: tage[0].t,
      bis: tage[6].t,
    };
  }, [offen, creators]);

  // Deadlines: Collections mit gesetzter Frist, die noch nicht fertig oder
  // abgebrochen sind. Ueberfaellige zuerst, dann nach Datum.
  const fristen = useMemo(() => {
    const heute = tagesBeginn(Date.now());
    return offen
      .filter((c) => !c.deletedAt && c.deadline)
      .map((c) => ({ c, stufe: collectionStage(c), t: new Date(`${c.deadline}T00:00:00`).getTime() }))
      .filter((x) => !Number.isNaN(x.t) && x.stufe !== "Delivered" && x.stufe !== "Cancelled")
      .map((x) => ({ ...x, tage: Math.round((x.t - heute) / TAG_MS) }))
      .sort((a, b) => a.t - b.t);
  }, [offen]);

  // ---- Kennzahlen ----
  const z = useMemo(() => {
    const rf = collections.flatMap((c) => c.submissions.map((s) => ({ s, c })));
    const syd = collections.flatMap((c) => (c.sydSubmissions ?? []).map((s) => ({ s, c })));
    const rfLaufend = rf.filter(({ s }) => RF_LAUFEND(s));
    const sydLaufend = syd.filter(({ s }) => SYD_LAUFEND(s.status));
    const achtung = rf.filter(({ s }) => s.status === "Check Inbox");
    const geliefert = rf.filter(({ s }) => s.status === "Finished").length + syd.filter(({ s }) => s.status === "Finished").length;
    const gespeichert = collections.reduce((n, c) => n + c.concepts.length, 0);
    return { rfLaufend, sydLaufend, achtung, geliefert, gespeichert };
  }, [collections]);



  // ---- Stufen und Liste ----
  const pipeline = useMemo(() => {
    const zaehler = STAGE_ORDER.reduce((acc, s) => ({ ...acc, [s]: 0 }), {} as Record<Stage, number>);
    const zeilen: { c: Collection; stufe: Stage; t: number | null; syd: boolean; unter: string; haengt: number | null }[] = [];
    const familien = groupCollectionsByFamily(offen);
    for (const familie of familien) {
      const neueste = familie[familie.length - 1];
      for (const c of familie) {
        const stufe = collectionStage(c);
        zaehler[stufe] += 1;
        const letzte = letzteUebergabe(c);
        const teile: string[] = [];
        if (familie.length > 1 && collectionBaseName(c.name) !== "Quick Saves") {
          teile.push(c.id === neueste.id ? `${familie.length} versions` : `older version of ${neueste.name}`);
        }
        if (letzte?.syd && stufe !== "Saved") teile.push(stufe === "In Production" ? "at Sydney" : "Sydney");
        zeilen.push({
          c,
          stufe,
          t: stufe === "Saved" ? zeitVon(c.updatedAt) : letzte?.t ?? zeitVon(c.updatedAt),
          syd: !!letzte?.syd,
          unter: teile.join(" · "),
          haengt: haengt(c, stufe),
        });
      }
    }
    const gruppen = LEDGER_ORDER.map((stufe) => {
      const alle = zeilen.filter((r) => r.stufe === stufe).sort((a, b) => (b.t ?? 0) - (a.t ?? 0));
      // Leere Quick Saves sind automatisch angelegt und sagen nichts --
      // sie werden zu einer leisen Zeile zusammengefasst.
      const leer = alle.filter((r) => r.c.name === "Quick Saves" && r.c.concepts.length === 0);
      const rest = leer.length > 1 ? alle.filter((r) => !leer.includes(r)) : alle;
      return { stufe, zeilen: rest, leer: leer.length > 1 ? leer : [] };
    }).filter((g) => g.zeilen.length + g.leer.length > 0);
    const festgefahren = zeilen.filter((r) => r.haengt != null);
    return { zaehler, gruppen, festgefahren };
  }, [offen]);

  // ---- Waiting on you ----
  const warten = useMemo(() => {
    const fragen = collections
      .flatMap((c) => c.submissions.filter((s) => s.status === "Check Inbox").map((s) => ({ c, s })))
      .sort((a, b) => (zeitVon(b.s.sentAt) ?? 0) - (zeitVon(a.s.sentAt) ?? 0));
    const freigeben = bestand
      .flatMap((c) => c.submissions.filter((s) => s.status === "Finished" && !s.approvedAt).map((s) => ({ c, s })))
      .sort((a, b) => (zeitVon(b.s.sentAt) ?? 0) - (zeitVon(a.s.sentAt) ?? 0))
      .slice(0, 3);
    // Quick Saves mit Inhalt: Reels, die noch in keine richtige Collection
    // einsortiert sind. Das ist ein echter naechster Schritt.
    const quick = offen
      .filter((c) => c.name === "Quick Saves" && c.concepts.length > 0)
      .sort((a, b) => (zeitVon(b.updatedAt) ?? 0) - (zeitVon(a.updatedAt) ?? 0))
      .slice(0, 2);
    // Entwuerfe: Collections, die noch nicht gesendet sind -- auch leere,
    // denn auch die warten darauf, gefuellt zu werden.
    const entwuerfe = offen
      .filter((c) => c.name !== "Quick Saves" && collectionStage(c) === "Saved")
      .sort((a, b) => (zeitVon(b.updatedAt) ?? 0) - (zeitVon(a.updatedAt) ?? 0))
      .slice(0, 3);
    // Diese Woche geplant (Kalender im Timeline-Reiter).
    const heute = tagesBeginn(Date.now());
    const bis = heute + 7 * TAG_MS;
    const schonDa = new Set<string>();
    const geplant = offen
      .flatMap((c) =>
        c.concepts
          .filter((k) => k.plannedOn && k.status !== "Rejected")
          .map((k) => ({ k, c, t: new Date(`${k.plannedOn}T00:00:00`).getTime() }))
      )
      .filter((x) => !Number.isNaN(x.t) && x.t >= heute && x.t < bis)
      .filter((x) => {
        const schluessel = `${x.k.video.id}|${x.t}`;
        if (schonDa.has(schluessel)) return false;
        schonDa.add(schluessel);
        return true;
      })
      .sort((a, b) => a.t - b.t)
      .slice(0, 7);
    return { fragen, freigeben, quick, entwuerfe, geplant };
  }, [collections, bestand, offen]);
  // ---- Up next fuer den Inhaber (Leitfaden 04.12.2026, Richtung B "Agenda") ----
  // Eine Liste nach Dringlichkeit. Jede Zeile: Gesicht der Creatorin, Titel,
  // ein Satz zum Zustand und rechts der Termin bzw. was zu tun ist. Keine
  // Knoepfe ausser "Approve" (das gibt tatsaechlich frei). Zu spaet = die
  // ganze Zeile leicht rot. Auf dem Dashboard hoechstens fuenf, der Rest im
  // Fenster "View all", dort nach Gruppen.
  type Schritt = {
    key: string;
    art: "frage" | "freigabe" | "ueber" | "kommt" | "liegt" | "sortieren" | "entwurf";
    c: Collection;
    s?: Submission;
    titel: string;
    unter: string;
    rechts: string;
  };
  const schritte = useMemo(() => {
    const liste: Schritt[] = [];
    const tagKurz = (t: number) => {
      const tage = Math.round((tagesBeginn(t) - tagesBeginn(Date.now())) / TAG_MS);
      if (tage === 0) return "Today";
      if (tage === 1) return "Tomorrow";
      if (tage > 1 && tage < 7) return new Date(t).toLocaleDateString("en-GB", { weekday: "short" });
      return datumKurz(t);
    };
    for (const { c, s } of warten.fragen) {
      liste.push({ key: `f-${s.id}`, art: "frage", c, s, titel: c.name, unter: "Question from production", rechts: "Answer" });
    }
    for (const { c, s } of warten.freigeben) {
      liste.push({ key: `a-${s.id}`, art: "freigabe", c, s, titel: `${c.name} · Batch #${s.index}`, unter: `${plural(s.conceptIds.length, "reel")} delivered`, rechts: "Approve" });
    }
    // Unterwegs: an ReelForge oder Sydney gesendet und noch nicht geliefert.
    const unterwegs = offen
      .map((c) => ({ c, stufe: collectionStage(c) }))
      .filter(({ stufe }) => stufe === "In Review" || stufe === "In Production")
      .map(({ c, stufe }) => {
        const rf = [...c.submissions].filter(RF_LAUFEND).sort((a, b) => (zeitVon(b.sentAt) ?? 0) - (zeitVon(a.sentAt) ?? 0))[0];
        const frist = c.deadline ? new Date(`${c.deadline}T00:00:00`).getTime() : null;
        return { c, stufe, rf, frist: frist != null && !Number.isNaN(frist) ? frist : null, ueber: haengt(c, stufe), gesendet: letzteUebergabe(c) };
      })
      .sort((a, b) => (a.frist ?? Infinity) - (b.frist ?? Infinity));
    for (const u of unterwegs) {
      const wo = u.gesendet?.syd ? "Sydney" : "ReelForge";
      if (u.ueber != null) {
        liste.push({ key: `u-${u.c.id}`, art: "ueber", c: u.c, titel: u.c.name, unter: `Late at ${wo}`, rechts: `${u.ueber}d late` });
        continue;
      }
      liste.push({
        key: `u-${u.c.id}`,
        art: "kommt",
        c: u.c,
        titel: u.c.name,
        unter: u.stufe === "In Production" ? `In production at ${wo}` : `Sent to ${wo}`,
        rechts: u.frist != null ? tagKurz(u.frist) : u.rf?.eta ? u.rf.eta : wannKurz(u.gesendet?.t ?? null),
      });
    }
    // Liegen geblieben: Entwuerfe mit Inhalt, seit einer Woche nicht angefasst.
    const jetzt = Date.now();
    const entwuerfe = offen
      .filter((c) => c.name !== "Quick Saves" && collectionStage(c) === "Saved")
      .map((c) => ({ c, t: zeitVon(c.updatedAt) ?? jetzt }))
      .sort((a, b) => b.t - a.t);
    const liegt = entwuerfe.filter(({ c, t }) => c.concepts.length > 0 && jetzt - t >= 7 * TAG_MS);
    for (const { c, t } of liegt) {
      liste.push({ key: `l-${c.id}`, art: "liegt", c, titel: c.name, unter: "No progress lately", rechts: `${Math.floor((jetzt - t) / TAG_MS)}d idle` });
    }
    for (const c of warten.quick) {
      liste.push({ key: `q-${c.id}`, art: "sortieren", c, titel: plural(c.concepts.length, "quick save"), unter: "Not in a collection yet", rechts: "Sort" });
    }
    for (const { c } of entwuerfe.filter((e) => !liegt.includes(e))) {
      const n = c.concepts.filter((k) => k.status !== "Rejected").length;
      liste.push({
        key: `e-${c.id}`,
        art: "entwurf",
        c,
        titel: c.name,
        unter: n === 0 ? "Empty, add the first concepts" : n >= MIN_SEND_COUNT ? "Ready to send" : `${plural(n, "concept")} so far`,
        rechts: n >= MIN_SEND_COUNT ? "Send" : `${n}/${MIN_SEND_COUNT}`,
      });
    }
    const rang: Record<Schritt["art"], number> = { ueber: 0, frage: 1, freigabe: 2, kommt: 3, liegt: 4, sortieren: 5, entwurf: 6 };
    return liste.sort((a, b) => rang[a.art] - rang[b.art]);
  }, [warten, offen]);
  const SCHRITTE_SICHTBAR = 5;
  const nichtsWartet = schritte.length === 0 && warten.geplant.length === 0;
  const [alleSchritteOffen, setAlleSchritteOffen] = useState(false);
  // Collections-Bereich: nur eine Creatorin zeigen (null = alle).
  const [sammlungCreator, setSammlungCreator] = useState<string | null>(null);
  // Probe 04.12.: Collections-Bereich in vier Fassungen (A = jetzige Stufen-Liste). Umschalter nur lokal.
  useEffect(() => {
    if (!alleSchritteOffen) return;
    const taste = (e: KeyboardEvent) => e.key === "Escape" && setAlleSchritteOffen(false);
    document.addEventListener("keydown", taste);
    return () => document.removeEventListener("keydown", taste);
  }, [alleSchritteOffen]);
  const SCHRITT_GRUPPEN: { titel: string; arten: Schritt["art"][] }[] = [
    { titel: "Needs you", arten: ["ueber", "frage", "freigabe"] },
    { titel: "In motion", arten: ["kommt"] },
    { titel: "To build", arten: ["liegt", "sortieren", "entwurf"] },
  ];

  /** Eine Zeile im Stil "Agenda" -- auf dem Dashboard und im Fenster gleich. */
  function schrittZeile(sch: Schritt) {
    const creator = creatorById.get(sch.c.creatorId);
    const inhalt = (
      <>
        <Avatar creator={creator} className="ag-av" />
        <span className="ag-text">
          <b>{sch.titel}</b>
          <small>
            {creator?.name && <span className="ag-wer">{creator.name.split(" ")[0]} · </span>}
            {sch.unter}
          </small>
        </span>
      </>
    );
    if (sch.art === "freigabe" && sch.s) {
      const s = sch.s;
      return (
        <div key={sch.key} className="ag freigabe">
          <button type="button" className="ag-haupt" onClick={() => (onOpenLibrary ? onOpenLibrary() : onOpenCollection(sch.c.id))}>
            {inhalt}
          </button>
          {onApprove ? (
            <button
              type="button"
              className="ag-rechts ag-tun"
              disabled={freigabeLaeuft === s.id}
              onClick={async () => {
                if (freigabeLaeuft) return;
                setFreigabeFehler(null);
                setFreigabeLaeuft(s.id);
                const ok = await onApprove(sch.c.id, s.id);
                setFreigabeLaeuft(null);
                if (!ok) setFreigabeFehler("Couldn't approve that. Please try again.");
              }}
            >
              {freigabeLaeuft === s.id ? "Approving…" : "Approve"}
            </button>
          ) : (
            <span className="ag-rechts">Review</span>
          )}
        </div>
      );
    }
    return (
      <button
        key={sch.key}
        type="button"
        className={`ag ${sch.art}`}
        onClick={() => {
          setAlleSchritteOffen(false);
          onOpenCollection(sch.c.id);
        }}
      >
        <span className="ag-haupt">{inhalt}</span>
        <span className="ag-rechts">{sch.rechts}</span>
      </button>
    );
  }


  // ---- Recent Concepts ----
  // Die zuletzt gespeicherten Reels, nach dem Speicher-Zeitpunkt des Reels
  // selbst -- vorher nach der Collection, dann stand bei allen dieselbe Zeit.
  const letzteKonzepte = useMemo(
    () =>
      offen
        .flatMap((c) =>
          c.concepts
            .filter((k) => k.status !== "Rejected")
            .map((k) => ({ konzept: k, sammlung: c, t: zeitVon(k.savedAt) ?? zeitVon(c.updatedAt) ?? 0 }))
        )
        .sort((a, b) => b.t - a.t)
        .slice(0, 6),
    [offen]
  );

  // ---- Creator-Karten (oben) ----
  // Jede Creatorin mit ihren neuesten Reels, ihrer naechsten Collection und
  // ihrem Paket. Ersetzt die Kennzahlen-Leiste und die Creators-Spalte:
  // dieselben echten Angaben, aber dort, wo sie hingehoeren.
  const creatorKarten = useMemo(() => {
    const heute = tagesBeginn(Date.now());
    const sortiert = [...creators].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    const karten = sortiert.map((creator) => {
      const eigene = offen
        .filter((c) => c.creatorId === creator.id)
        .sort((a, b) => (zeitVon(b.updatedAt) ?? 0) - (zeitVon(a.updatedAt) ?? 0));
      const gesehen = new Set<string>();
      const konzepte: CollectionConcept[] = [];
      for (const c of eigene) {
        for (const k of c.concepts) {
          if (k.status === "Rejected" || gesehen.has(k.video.id)) continue;
          gesehen.add(k.video.id);
          konzepte.push(k);
        }
      }
      const sammlungen = eigene.filter((c) => !(c.name === "Quick Saves" && c.concepts.length === 0)).length;
      const naechste = eigene.find((c) => c.name !== "Quick Saves" && collectionStage(c) === "Saved") ?? null;
      const laeuft = eigene.find((c) => {
        const s = collectionStage(c);
        return s === "In Review" || s === "In Production";
      });
      const geplant = konzepte.filter((k) => k.plannedOn && new Date(`${k.plannedOn}T00:00:00`).getTime() >= heute).length;
      const b = billing.summaries.get(creator.id);
      const plan =
        b && b.hasPlan && b.status !== "cancelled"
          ? {
              label: b.planTier === "Trial" ? "Trial" : b.planLabel ?? `Plan ${b.planTier ?? ""}`.trim(),
              benutzt: b.reelsUsed ?? 0,
              gesamt: b.reelsTotal ?? null,
              pausiert: b.status === "paused",
            }
          : null;
      return { creator, konzepte, sammlungen, naechste, laeuft, geplant, plan };
    });
    // Wer gerade Reels gesammelt hat, steht vorne; sonst die gezogene Reihenfolge.
    return karten.sort((a, b) => Number(b.konzepte.length > 0) - Number(a.konzepte.length > 0));
  }, [creators, offen, billing.summaries]);
  // ---- Aktivitaet ----
  const ereignisse = useMemo(() => {
    const grenze = Date.now() - tage * TAG_MS;
    const roh = verlaufLang.items
      .map((item) => ({ item, t: new Date(item.createdAtRaw).getTime() }))
      .filter(({ t }) => !Number.isNaN(t) && t >= grenze);
    // "Concept added" derselben Collection am selben Tag wird zu EINER Zeile
    // ("24 concepts added"), auch wenn andere Ereignisse dazwischen liegen.
    // Die Zeile steht dort, wo das neueste dieser Ereignisse steht.
    const gruppenSchluessel = (item: ActivityFeedItem, t: number) => `${item.collectionId ?? "-"}|${tagesBeginn(t)}`;
    const konzeptGruppen = new Map<string, number[]>();
    for (const { item, t } of roh) {
      if (item.eventType !== "concept_added") continue;
      const k = gruppenSchluessel(item, t);
      konzeptGruppen.set(k, [...(konzeptGruppen.get(k) ?? []), t]);
    }
    const schonGezeigt = new Set<string>();
    const liste: Ereignis[] = [];
    for (const { item, t } of roh) {
      const art = EREIGNIS[item.eventType];
      const name = item.collectionId ? collectionById.get(item.collectionId)?.name : undefined;
      if (item.eventType === "concept_added") {
        const k = gruppenSchluessel(item, t);
        if (schonGezeigt.has(k)) continue;
        schonGezeigt.add(k);
        const zeiten = konzeptGruppen.get(k) ?? [t];
        const anzahl = zeiten.length;
        // Die Uhrzeit-Spanne nur fuer heute -- bei aelteren Tagen fehlte sonst
        // das Datum ("14:40–15:23", aber an welchem Tag?).
        const spanne =
          anzahl > 1 && t >= tagesBeginn(Date.now()) ? `${uhrzeit(Math.min(...zeiten))}–${uhrzeit(Math.max(...zeiten))}` : null;
        liste.push({
          id: item.id,
          titel: anzahl > 1 ? `${anzahl} concepts added` : "1 concept added",
          unter: [name, spanne ?? zeitText(t)].filter(Boolean).join(" · "),
          icon: Plus,
          collectionId: item.collectionId,
          t,
        });
        continue;
      }
      liste.push({
        id: item.id,
        titel: art?.titel ?? item.message,
        unter: [art ? name ?? item.message : name, zeitText(t)].filter(Boolean).join(" · "),
        icon: art?.icon ?? RefreshCw,
        collectionId: item.collectionId,
        t,
      });
    }
    const heute = tagesBeginn(Date.now());
    const sichtbar = alleZeigen ? liste : liste.slice(0, 6);
    return {
      heute: sichtbar.filter((e) => e.t >= heute),
      frueher: sichtbar.filter((e) => e.t < heute),
      gesamt: liste.length,
    };
  }, [verlaufLang.items, collectionById, tage, alleZeigen]);

  function zeitText(t: number): string {
    return t >= tagesBeginn(Date.now()) ? uhrzeit(t) : wann(t);
  }

  const heuteText = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  const sichtbareKarten = creatorKarten.slice(0, 5);
  const weitereKarten = creatorKarten.length - sichtbareKarten.length;

  // Stufen in ihrer Reihenfolge; Cancelled nur, wenn es etwas Abgebrochenes gibt.
  // Mit gewaehlter Creatorin zaehlt und zeigt jede Stufe nur deren Collections.
  const filterCreator = sammlungCreator && creators.some((c) => c.id === sammlungCreator) ? sammlungCreator : null;
  const stufenListe = STAGE_ORDER.map((st) => {
    const g = pipeline.gruppen.find((x) => x.stufe === st) ?? { stufe: st, zeilen: [], leer: [] };
    if (!filterCreator) return { ...g, anzahl: pipeline.zaehler[st] };
    const zeilen = [...g.zeilen, ...g.leer].filter((r) => r.c.creatorId === filterCreator).sort((x, y) => (y.t ?? 0) - (x.t ?? 0));
    return { stufe: st, zeilen, leer: [] as typeof zeilen, anzahl: zeilen.length };
  }).filter((g) => g.stufe !== "Cancelled" || g.anzahl > 0);
  const sichtbarGesamt = stufenListe.reduce((n, g) => n + g.anzahl, 0);
  const festgefahrenSichtbar = filterCreator ? pipeline.festgefahren.filter((r) => r.c.creatorId === filterCreator) : pipeline.festgefahren;

  function bildVon(k: CollectionConcept) {
    return k.video.thumbnailUrl ? <img src={k.video.thumbnailUrl} alt="" /> : <span style={{ background: k.video.thumbGradient ?? "var(--raise)" }} />;
  }

  // ---- Collections-Bereich: Bausteine der Tabelle ----
  type SammlungZeile = (typeof pipeline.gruppen)[number]["zeilen"][number];
  function sammlungZeit(r: SammlungZeile): string {
    if (r.haengt != null) return `${plural(r.haengt, "day")} overdue`;
    if (r.t == null) return "";
    if (r.stufe === "In Production" || r.stufe === "In Review") return `Sent ${wann(r.t)}`;
    if (r.stufe === "Delivered") return `Delivered ${datumKurz(r.t)}`;
    return `Updated ${wann(r.t)}`;
  }
  function konzeptText(r: SammlungZeile): string {
    return [r.c.concepts.length === 0 ? "No concepts yet" : plural(r.c.concepts.length, "concept"), r.unter].filter(Boolean).join(" · ");
  }
  function stapel(r: SammlungZeile) {
    const blaetter = r.c.concepts.filter((k) => k.status !== "Rejected").slice(0, 3);
    return (
      <span className={`sz-stapel${blaetter.length === 0 ? " leer" : ""}`} aria-hidden="true">
        {blaetter.length === 0 ? <span /> : blaetter.map((k) => <span key={k.video.id}>{bildVon(k)}</span>)}
      </span>
    );
  }
  /** Der Weg einer Collection als vier Schritte; der aktuelle leuchtet. */
  const WEG: Stage[] = ["Saved", "In Review", "In Production", "Delivered"];
  function wegAnzeige(stufe: Stage) {
    const pos = WEG.indexOf(stufe);
    return (
      <span className={`weg${stufe === "Cancelled" ? " gestoppt" : ""}`} title={STAGE_SUB[stufe]}>
        <span className="weg-striche" aria-hidden="true">
          {WEG.map((s, i) => (
            <i key={s} className={i < pos ? "durch" : i === pos ? "hier" : undefined} style={i <= pos ? { background: STAGE_COLOR[stufe] } : undefined} />
          ))}
        </span>
        <span className="weg-name">{stufe}</span>
      </span>
    );
  }
  // Flache Liste fuer die Tabelle: laufende zuerst, dann nach Zeit.
  const flachZeilen = LEDGER_ORDER.flatMap((st) => stufenListe.find((g) => g.stufe === st)?.zeilen ?? []);
  const leereQuickSaves = stufenListe.flatMap((g) => g.leer);
  const TABELLE_SICHTBAR = 8;

  return (
    <div className="e18 apfel">
      <main className="sheet">
        {collectionsError && (
          <p role="alert" className="fehler-band">
            Couldn't load your collections, so the numbers below may be incomplete. Reload the page to try again.
          </p>
        )}
        {/* ============ KOPF ============ */}
        <section className="sec hero appear">
          <div>
            <div className="date">
              <b>ReelForge Command Center</b>
              <i />
              <span>{heuteText}</span>
            </div>
            <h1 className="greet">
              {greeting()}
              {firstName && (
                <>
                  , <em>{firstName}</em>
                </>
              )}
              .
            </h1>
          </div>
          <div className="hero-right">
            <div className="tools">
              {/* "All systems operational" entfernt (Emre 05.12.2026); die Anzeige
                  erscheint nur noch, wenn wirklich etwas auf dich wartet. */}
              {z.achtung.length > 0 && (
                <button type="button" className="status" onClick={onOpenProduction} title="Open Production">
                  <span className="dot warn" />
                  {`${plural(z.achtung.length, "item")} need you`}
                  <ChevronDown />
                </button>
              )}
              <button type="button" className="icon-btn" disabled title="Light mode, not available yet" aria-label="Light mode (not available yet)">
                <Sun />
              </button>
              <button type="button" className="icon-btn" disabled title="Help, not available yet" aria-label="Help (not available yet)">
                <CircleHelp />
              </button>
              <Benachrichtigungen activity={activity} onOpenCollection={onOpenCollection} knopfKlasse="icon-btn relative" zeichenGroesse={16} />
              <button type="button" className="avatar-me" title="Your account" onClick={onOpenSettings} style={{ textAlign: "center" }}>
                {(firstName || "EM").slice(0, 2).toUpperCase()}
              </button>
            </div>
            <div className="actions">
              <button type="button" className="btn btn-dark" onClick={onOpenCollections}>
                <FolderOpen />
                Collections
              </button>
              <button type="button" className="btn btn-gold" onClick={onOpenResearch}>
                <Radar />
                Start Research
                <ArrowRight />
              </button>
            </div>
          </div>
        </section>

        {/* ============ DIESE WOCHE + DEADLINES (05.12.2026, Variante A) ============
            Statt der drei Produktions-Karten: was diese Woche geplant ist und
            welche Fristen anstehen. Muss bei 20 Creatorn genauso ruhig
            aussehen -- deshalb je Tag nur Zahl + hoechstens drei Gesichter,
            und hoechstens fuenf Deadlines. */}
        <section className="sec oben appear d1" aria-label="This week and deadlines">
          <div className="wo-panel">
            <div className="wo-kopf">
              <b>This week</b>
              <span>
                {datumKurz(wocheOben.von)} to {datumKurz(wocheOben.bis)}
              </span>
              {/* Der Kalender liegt in jeder Collection (Reiter Timeline);
                  von hier geht es zur Collections-Seite. */}
              <button type="button" className="more right" onClick={onOpenCalendar ?? onOpenCollections}>
                Open calendar
                <ArrowRight />
              </button>
            </div>
            <div className="wo-tage">
              {wocheOben.tage.map((tag) => {
                const istHeute = tag.t === wocheOben.heute;
                const vorbei = tag.t < wocheOben.heute;
                const namen = tag.wer.map((id) => creatorById.get(id)?.name).filter(Boolean).join(", ");
                return (
                  <div key={tag.t} className={`wo-tag${istHeute ? " heute" : ""}${vorbei ? " vorbei" : ""}`} title={namen || undefined}>
                    <div className="wo-tn">
                      <span>{istHeute ? "Today" : new Date(tag.t).toLocaleDateString("en-GB", { weekday: "short" })}</span>
                      <span className="num">{new Date(tag.t).getDate()}</span>
                    </div>
                    <div className={`wo-zahl num${tag.anzahl ? "" : " null"}`}>{tag.anzahl}</div>
                    <div className="wo-zl">{tag.anzahl === 0 ? "No reels" : tag.anzahl === 1 ? "reel" : "reels"}</div>
                    {tag.wer.length > 0 && (
                      <span className="tb-av-stapel wo-stapel">
                        {tag.wer.slice(0, 3).map((id) => (
                          <Avatar key={id} creator={creatorById.get(id)} className="tb-av" />
                        ))}
                        {tag.wer.length > 3 && <span className="wo-mehr num">+{tag.wer.length - 3}</span>}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="wo-fuss">
              <span>
                <b className="num">{wocheOben.summe}</b> {wocheOben.summe === 1 ? "reel" : "reels"} planned
              </span>
              {creators.length > 0 && (
                <span className={wocheOben.ohnePlan ? "" : "leise"}>
                  <b className="num">{wocheOben.ohnePlan}</b> {wocheOben.ohnePlan === 1 ? "creator" : "creators"} with nothing planned
                </span>
              )}
            </div>
          </div>

          <div className="wo-panel">
            <div className="wo-kopf">
              <b>Deadlines</b>
              <span>{plural(fristen.length, "collection")}</span>
              {fristen.length > 0 && (
                <button type="button" className="more right" onClick={onOpenCollections}>
                  All
                  <ArrowRight />
                </button>
              )}
            </div>
            {fristen.length === 0 ? (
              <p className="dl-leer">No deadlines set</p>
            ) : (
              <>
                {fristen.slice(0, 5).map(({ c, tage }) => (
                  <button key={c.id} type="button" className="dl-zeile" onClick={() => onOpenCollection(c.id)}>
                    <Avatar creator={creatorById.get(c.creatorId)} className="tb-av" />
                    <span className="dl-was">
                      <b>{c.name}</b>
                      <small>{creatorById.get(c.creatorId)?.name ?? "—"}</small>
                    </span>
                    {c.priority && <i className={`dl-prio ${c.priority.toLowerCase()}`} title={`${c.priority} priority`} />}
                    <span className={`dl-wann${tage < 0 ? " ueber" : tage === 0 ? " heute" : ""}`}>
                      {tage < 0 ? `${plural(-tage, "day")} late` : tage === 0 ? "Today" : `in ${plural(tage, "day")}`}
                    </span>
                  </button>
                ))}
                {fristen.length > 5 && (
                  <button type="button" className="dl-mehr" onClick={onOpenCollections}>
                    +{fristen.length - 5} more
                  </button>
                )}
              </>
            )}
          </div>
        </section>

        {/* ============ DEINE CREATOR ============ */}
        <section className="sec crew appear d1">
          <div className="area-head">
            <h2>Your creators</h2>
            {/* Wie im Entwurf A (05.12.2026): nur die Zahl der Creator. */}
            <span className="sub">{plural(creators.length, "creator")}</span>
            <button type="button" className="more right" onClick={onOpenCreators}>
              All creators
              <ArrowRight />
            </button>
          </div>
          {creators.length === 0 ? (
            <div className="empty">
              <p>No creators yet. Add your first creator to start collecting reels for them.</p>
              <button type="button" className="btn btn-dark" onClick={onOpenCreators}>
                <Users />
                Add a creator
              </button>
            </div>
          ) : (
            <div className="crew-row">
              {sichtbareKarten.map(({ creator, konzepte, sammlungen, plan }) => {
                const foto = creator.referencePhotos?.[0] ?? creator.profileImage;
                const blaetter = konzepte.slice(0, 3);
                return (
                  <button
                    key={creator.id}
                    type="button"
                    className={`ck${konzepte.length === 0 ? " still" : ""}`}
                    onClick={() => (onOpenCreator ? onOpenCreator(creator.id) : onOpenCreators())}
                  >
                    <span className="ck-cover" style={{ ["--ck" as string]: creator.avatarColor }}>
                      {blaetter.length > 0 ? (
                        blaetter.map((k) => (
                          <span key={k.video.id} className="ck-blatt">
                            {bildVon(k)}
                          </span>
                        ))
                      ) : foto ? (
                        <img className="ck-foto" src={foto} alt="" />
                      ) : (
                        <span className="ck-ini">{initialen(creator.name)}</span>
                      )}
                    </span>
                    <span className="ck-body">
                      <span className="ck-kopf">
                        <Avatar creator={creator} className="ck-av" />
                        <b>{creator.name}</b>
                        {plan && <span className="ck-plan">{plan.label}</span>}
                      </span>
                      {/* Variante E (Emre 06.12.2026): nur noch eine ruhige Zeile,
                          ohne Trennpunkte. Naechste Collection und Paket-Verbrauch
                          stehen nicht mehr auf der Karte (Balken wirkten "too much"). */}
                      <span className="ck-zeile">
                        {konzepte.length > 0
                          ? `${plural(konzepte.length, "concept")} in ${plural(sammlungen, "collection")}`
                          : "No reels saved yet"}
                      </span>
                    </span>
                  </button>
                );
              })}
              {weitereKarten > 0 && (
                <button type="button" className="ck ck-mehr" onClick={onOpenCreators}>
                  <span className="stack">
                    {creatorKarten.slice(5, 8).map(({ creator }) => (
                      <span key={creator.id} className="ini">
                        {initialen(creator.name)}
                      </span>
                    ))}
                  </span>
                  <b>+{weitereKarten} more</b>
                  <small>All creators</small>
                </button>
              )}
            </div>
          )}
        </section>

        <div className="rule" />

        {/* ============ KONZEPTE + UP NEXT ============ */}
        <section className="split main-split appear d2">
          <div className="area">
            <div className="area-head">
              <h2>Recent Concepts</h2>
              <span className="sub">Latest reels saved for your creators</span>
              <button type="button" className="more right" onClick={onOpenCollections}>
                View all
                <ArrowRight />
              </button>
            </div>
            {letzteKonzepte.length > 0 ? (
              <div className="reels">
                {letzteKonzepte.map(({ konzept, sammlung, t }) => {
                  const stufe = collectionStage(sammlung);
                  const creator = creatorById.get(konzept.creatorId ?? sammlung.creatorId);
                  return (
                    <button
                      key={`${sammlung.id}-${konzept.video.id}`}
                      type="button"
                      className="reel"
                      onClick={() => onOpenCollection(sammlung.id)}
                    >
                      <div className="frame" style={konzept.video.thumbGradient ? { background: konzept.video.thumbGradient } : undefined}>
                        {konzept.video.thumbnailUrl && <img src={konzept.video.thumbnailUrl} alt="" />}
                        {konzept.video.viewsRaw > 0 && (
                          <span className="r-views num">
                            <Play />
                            {formatCompactNumber(konzept.video.viewsRaw)}
                          </span>
                        )}
                        <div className="r-top">
                          {/* "Saved" stand auf jeder Karte -- gezeigt wird die Stufe nur,
                              wenn sie etwas sagt. Stattdessen: fuer wen das Reel ist. */}
                          {stufe !== "Saved" ? (
                            <span className="tag">
                              <i style={{ background: STAGE_COLOR[stufe] }} />
                              {stufe}
                            </span>
                          ) : creator ? (
                            <span className="r-av" title={`For ${creator.name}`}>
                              <Avatar creator={creator} className="" />
                            </span>
                          ) : (
                            <span />
                          )}
                          {konzept.video.duration && <span className="tag num">{konzept.video.duration}</span>}
                        </div>
                      </div>
                      {/* Wessen Reel, wo es liegt, woher es kommt und wann es
                          gespeichert wurde. */}
                      <div className="cap">
                        <b>{konzept.video.username ? `@${konzept.video.username}` : sammlung.name}</b>
                        <small className="wo">
                          <FolderOpen />
                          <span className="nm">{sammlung.name}</span>
                        </small>
                        <small>
                          <span className="nm" title={konzept.sourceLabel ? `Saved from ${konzept.sourceLabel.replace(/\s+[—–-]\s+/g, " · ")}` : undefined}>
                            {konzept.sourceLabel?.replace(/\s+[—–-]\s+/g, " · ") ?? "Saved"}
                          </span>
                          <span className="when" title={wann(t)}>{wannKurz(t)}</span>
                        </small>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="empty">
                <p>Nothing saved yet. Start a research session to fill this.</p>
                <button type="button" className="btn btn-dark" onClick={onOpenResearch}>
                  <Radar />
                  Start Research
                </button>
              </div>
            )}
          </div>

          <div className="area actions-area">
            <div className="area-head">
              <h2>Up next</h2>
              <span className="sub">{schritte.length > 0 ? plural(schritte.length, "thing") : "Where things stand"}</span>
              {schritte.length > 0 && (
                <button type="button" className="more right" onClick={() => setAlleSchritteOffen(true)}>
                  View all
                  <ArrowRight />
                </button>
              )}
            </div>
            {nichtsWartet ? (
              <div className="ruhe">
                <span className="ok">
                  <Check />
                </span>
                <b>Everything is running</b>
                <small>Nothing needs you right now. Find the next reels for your creators.</small>
                <button type="button" className="btn btn-dark" onClick={onOpenResearch}>
                  <Radar />
                  Find new reels
                </button>
              </div>
            ) : (
              <div className="agenda">
                {schritte.slice(0, SCHRITTE_SICHTBAR).map(schrittZeile)}
                {freigabeFehler && (
                  <p role="alert" className="fehler">
                    {freigabeFehler}
                  </p>
                )}
                {schritte.length > SCHRITTE_SICHTBAR && (
                  <button type="button" className="ag-mehr" onClick={() => setAlleSchritteOffen(true)}>
                    + {schritte.length - SCHRITTE_SICHTBAR} more
                  </button>
                )}

                {warten.geplant.length > 0 && (
                  <div className="woche">
                    <div className="sublabel">
                      <CalendarDays />
                      <b>Planned this week</b>· {plural(warten.geplant.length, "reel")}
                    </div>
                    <div className="woche-reihe">
                      {warten.geplant.map(({ k, c, t }) => (
                        <button key={`${k.video.id}-${t}`} type="button" className="woche-reel" onClick={() => onOpenCollection(c.id)} title={c.name}>
                          <span className="bild">{bildVon(k)}</span>
                          <small>{new Date(t).toLocaleDateString("en-GB", { weekday: "short" })}</small>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        <div className="rule" />

        {/* ============ COLLECTIONS + AKTIVITAET ============ */}
        <section className="ops appear d2">
          <div className="pipe">
            <div className="area-head">
              <h2>Collections</h2>
              <span className="sub">From first save to finished reels</span>
              {creators.length > 1 && (
                <CreatorWahl creators={creators} wert={filterCreator} onWahl={setSammlungCreator} />
              )}
              <button type="button" className={`more${creators.length > 1 ? " neben-wahl" : " right"}`} onClick={onOpenCollections}>
                All collections
                <ArrowRight />
              </button>
            </div>

            {festgefahrenSichtbar.length > 0 && (
              <p className="flow-note warn">
                <ClockAlert />
                {festgefahrenSichtbar.length === 1
                  ? `1 collection is ${plural(festgefahrenSichtbar[0].haengt ?? 1, "day")} past its deadline and nothing has come back yet.`
                  : `${festgefahrenSichtbar.length} collections are past their deadline and nothing has come back yet.`}
              </p>
            )}

            {/* Tabelle: Zusammenfassung je Stufe oben, darunter jede Collection mit ihrem Weg in vier Schritten. */}
            {sichtbarGesamt > 0 && (
              <>
                <div className="st-summe">
                  {stufenListe.map((g) => (
                    <span key={g.stufe} className={g.anzahl === 0 ? "null" : undefined} title={STAGE_SUB[g.stufe]}>
                      <i style={{ background: STAGE_COLOR[g.stufe] }} />
                      {g.stufe}
                      <b className="num">{g.anzahl}</b>
                    </span>
                  ))}
                </div>
                <div className={`tabelle${filterCreator ? " eine-creatorin" : ""}`}>
                  <div className="tb-kopf">
                    <span>Collection</span>
                    <span className="tb-wer">Creator</span>
                    <span>Progress</span>
                    <span className="tb-zeit r">Last activity</span>
                    <span />
                  </div>
                  {flachZeilen.slice(0, TABELLE_SICHTBAR).map((r) => (
                    <button
                      key={r.c.id}
                      type="button"
                      className={`tb-zeile${r.haengt != null ? " stuck" : ""}`}
                      onClick={() => onOpenCollection(r.c.id)}
                    >
                      <span className="sz-coll">
                        {stapel(r)}
                        <span className="sz-text">
                          <b>{r.c.name}</b>
                          <small>{konzeptText(r)}</small>
                        </span>
                      </span>
                      <span className="tb-wer">
                        <Avatar creator={creatorById.get(r.c.creatorId)} className="tb-av" />
                        <span>{creatorById.get(r.c.creatorId)?.name ?? "—"}</span>
                      </span>
                      <span className="tb-stufe">{wegAnzeige(r.stufe)}</span>
                      <span className="tb-zeit">{sammlungZeit(r)}</span>
                      <ArrowRight className="sz-pfeil" aria-hidden="true" />
                    </button>
                  ))}
                  {leereQuickSaves.length > 0 && (
                    <button type="button" className="tb-zeile quiet" onClick={onOpenCollections}>
                      <span className="sz-coll">
                        <span className="sz-stapel leer" aria-hidden="true">
                          <span />
                        </span>
                        <span className="sz-text">
                          <b>{plural(leereQuickSaves.length, "empty Quick Save")}</b>
                          <small>
                            {leereQuickSaves
                              .map((r) => creatorById.get(r.c.creatorId)?.name)
                              .filter(Boolean)
                              .join(", ")}
                          </small>
                        </span>
                      </span>
                      <span className="tb-wer">
                        <span className="tb-av-stapel">
                          {leereQuickSaves.slice(0, 3).map((r) => (
                            <Avatar key={r.c.id} creator={creatorById.get(r.c.creatorId)} className="tb-av" />
                          ))}
                        </span>
                        <span>{plural(leereQuickSaves.length, "creator")}</span>
                      </span>
                      <span className="tb-stufe">{wegAnzeige("Saved")}</span>
                      <span className="tb-zeit">Fill up as you save</span>
                      <ArrowRight className="sz-pfeil" aria-hidden="true" />
                    </button>
                  )}
                </div>
                {flachZeilen.length > TABELLE_SICHTBAR && (
                  <button type="button" className="sz-mehr tb-mehr" onClick={onOpenCollections}>
                    See {flachZeilen.length - TABELLE_SICHTBAR} more
                  </button>
                )}
              </>
            )}

            {sichtbarGesamt === 0 && (
              <p className="stufen-hinweis">
                {filterCreator
                  ? `${creators.find((c) => c.id === filterCreator)?.name ?? "This creator"} has no collections yet.`
                  : "Nothing here yet. Save your first reel and it lands in Saved."}
              </p>
            )}
          </div>

          <aside className="side">
            <div className="area">
              <div className="area-head">
                <h2>Activity</h2>
              </div>
              {/* Der Zeitraum wirkt nur hier -- deshalb steht er hier und nicht
                  mehr oben neben der Begruessung. */}
              <div className="seg seg-klein" role="group" aria-label="Time range for activity">
                {ZEITRAEUME.map((zz) => (
                  <button
                    key={zz.tage}
                    type="button"
                    className={zz.tage === tage ? "on" : undefined}
                    aria-pressed={zz.tage === tage}
                    onClick={() => setTage(zz.tage)}
                  >
                    {zz.label.replace("Last ", "")}
                  </button>
                ))}
              </div>
              {verlaufLang.error ? (
                <div className="empty">
                  <p className="fehler" role="alert" style={{ margin: 0 }}>
                    Couldn't load activity. Reload the page to try again.
                  </p>
                </div>
              ) : verlaufLang.loading ? (
                <div className="skel" role="status" aria-live="polite">
                  <div className="skel-label">Loading…</div>
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="row">
                      <span className="dot" />
                      <div>
                        <div className="bar" />
                        <div className="bar" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : ereignisse.heute.length + ereignisse.frueher.length === 0 ? (
                <div className="empty">
                  <p>{verlaufLang.items.length === 0 ? "Nothing has happened yet." : "Nothing happened in this time range."}</p>
                </div>
              ) : (
                <>
                  {[
                    { titel: "Today", liste: ereignisse.heute },
                    { titel: "Earlier", liste: ereignisse.frueher },
                  ]
                    .filter((g) => g.liste.length > 0)
                    .map((g) => (
                      <div key={g.titel}>
                        <div className="day">{g.titel}</div>
                        <div className="tl" style={{ marginBottom: 18 }}>
                          {g.liste.map((e) => {
                            const Icon = e.icon;
                            const c = e.collectionId ? collectionById.get(e.collectionId) : undefined;
                            const bild = c?.concepts[0]?.video.thumbnailUrl;
                            return (
                              <button
                                key={e.id}
                                type="button"
                                className="ev"
                                disabled={!e.collectionId}
                                onClick={() => e.collectionId && onOpenCollection(e.collectionId)}
                              >
                                <span className="ic">
                                  <Icon />
                                </span>
                                <div>
                                  <b>{e.titel}</b>
                                  <small>{e.unter}</small>
                                </div>
                                {bild ? <img src={bild} alt="" /> : <span />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  {(ereignisse.gesamt > 6 || alleZeigen) && (
                    <button type="button" className="lg-more" onClick={() => setAlleZeigen((v) => !v)} aria-expanded={alleZeigen}>
                      {alleZeigen ? "Show less" : `Show all ${ereignisse.gesamt}`}
                    </button>
                  )}
                </>
              )}
            </div>
          </aside>
        </section>
      </main>
      {/* ============ FENSTER "VIEW ALL" (Up next komplett, nach Gruppen) ============ */}
      {alleSchritteOffen && (
        <>
          <div className="ag-schleier" onClick={() => setAlleSchritteOffen(false)} />
          <aside className="ag-fenster" role="dialog" aria-label="Up next">
            <div className="ag-fenster-kopf">
              <div>
                <h2>Up next</h2>
                <span className="sub">{plural(schritte.length, "thing")} across your workspace</span>
              </div>
              <button type="button" className="icon-btn" onClick={() => setAlleSchritteOffen(false)} aria-label="Close">
                <X />
              </button>
            </div>
            <div className="ag-fenster-inhalt">
              {SCHRITT_GRUPPEN.map((g) => {
                const teil = schritte.filter((sch) => g.arten.includes(sch.art));
                if (teil.length === 0) return null;
                return (
                  <section key={g.titel} className="ag-gruppe">
                    <div className="ag-gruppe-titel">
                      {g.titel}
                      <span>{teil.length}</span>
                    </div>
                    <div className="agenda">{teil.map(schrittZeile)}</div>
                  </section>
                );
              })}
              {freigabeFehler && (
                <p role="alert" className="fehler">
                  {freigabeFehler}
                </p>
              )}
            </div>
          </aside>
        </>
      )}
    </div>
  );
}
