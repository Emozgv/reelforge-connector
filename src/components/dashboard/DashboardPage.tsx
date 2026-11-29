import { useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleCheck,
  CircleHelp,
  Clapperboard,
  ClockAlert,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  MessageCircleQuestion,
  PackageCheck,
  Pencil,
  Plus,
  Radar,
  RefreshCw,
  Send,
  Sun,
  TriangleAlert,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useActivityFeed, type ActivityFeedItem } from "../../state/useActivityFeed";
import type { ActivityEventType } from "../../lib/activityMapping";
import { useCreatorBillingSummaries, type CreatorBillingSummary } from "../../state/useCreatorBillingSummaries";
import { collectionBaseName, groupCollectionsByFamily } from "../../lib/collectionNaming";
import type { Collection, Creator, Submission } from "../../types";
import { Benachrichtigungen } from "../shared/Benachrichtigungen";
import "./entwurf18.css";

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

const STAGE_SUB: Record<Stage, string> = {
  Saved: "drafts",
  "In Review": "sent, not started",
  "In Production": "in progress",
  Delivered: "completed",
  Cancelled: "stopped",
};

// Reihenfolge der Gruppen in der Liste: was laeuft, steht oben.
const LEDGER_ORDER: Stage[] = ["In Production", "In Review", "Saved", "Delivered", "Cancelled"];
const ROWS_PER_GROUP = 6;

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

function batches(n: number): string {
  return `${n} ${n === 1 ? "batch" : "batches"}`;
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

function Daumen({ c, klasse = "thumb" }: { c: Collection; klasse?: string }) {
  const bild = c.concepts.find((k) => k.status !== "Rejected")?.video.thumbnailUrl ?? c.concepts[0]?.video.thumbnailUrl;
  if (bild) return <img className={klasse} src={bild} alt="" />;
  return (
    <span className={klasse}>
      <ImageIcon />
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
  onOpenCreators,
  onOpenCreator,
  onOpenProduction,
  onOpenLibrary,
  onOpenBilling,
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

  const inProduktion = z.rfLaufend.length + z.sydLaufend.length;
  const produktionFuss =
    inProduktion === 0
      ? "0 moving forward"
      : [
          z.rfLaufend.length > 0 ? `${batches(z.rfLaufend.length)} at ReelForge` : null,
          z.sydLaufend.length > 0 ? `${batches(z.sydLaufend.length)} at Sydney` : null,
        ]
          .filter(Boolean)
          .join(" · ");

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
    const entwuerfe = offen
      .filter((c) => c.name !== "Quick Saves" && c.concepts.length > 0 && collectionStage(c) === "Saved")
      .sort((a, b) => (zeitVon(b.updatedAt) ?? 0) - (zeitVon(a.updatedAt) ?? 0))
      .slice(0, 3);
    return { fragen, freigeben, entwuerfe };
  }, [collections, bestand, offen]);
  const nichtsWartet = warten.fragen.length + warten.freigeben.length + warten.entwuerfe.length === 0;

  // ---- Recent Concepts ----
  const letzteKonzepte = useMemo(
    () =>
      [...collections]
        .sort((a, b) => (zeitVon(b.updatedAt) ?? 0) - (zeitVon(a.updatedAt) ?? 0))
        .flatMap((c) => c.concepts.map((k) => ({ konzept: k, sammlung: c })))
        .slice(0, 4),
    [collections]
  );

  // ---- Creators im laufenden Abrechnungszeitraum ----
  const creatorZeilen = useMemo(() => {
    const mitPlan: { creator: Creator; b: CreatorBillingSummary; gesendet: number; geliefert: number; syd: number }[] = [];
    const ohnePlan: Creator[] = [];
    const sortiert = [...creators].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    for (const creator of sortiert) {
      const b = billing.summaries.get(creator.id);
      if (!b || !b.hasPlan || b.status === "cancelled") {
        ohnePlan.push(creator);
        continue;
      }
      const von = zeitVon(b.periodStart) ?? 0;
      const bis = zeitVon(b.periodEnd) ?? Infinity;
      const imZeitraum = (t: number | null) => t != null && t >= von && t < bis;
      const eigene = bestand.filter((c) => c.creatorId === creator.id);
      const rf = eigene.flatMap((c) => c.submissions).filter((s) => imZeitraum(zeitVon(s.sentAt)));
      const syd = eigene.flatMap((c) => c.sydSubmissions ?? []).filter((s) => imZeitraum(zeitVon(s.sentAt)));
      mitPlan.push({
        creator,
        b,
        gesendet: rf.filter((s) => s.status !== "Cancelled").length,
        geliefert: rf.filter((s) => s.status === "Finished").length,
        syd: syd.filter((s) => s.status !== "Cancelled").length,
      });
    }
    return { mitPlan, ohnePlan };
  }, [creators, billing.summaries, bestand]);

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

  const kpis = [
    {
      gruppe: "Workspace",
      werte: [
        { icon: Users, label: "Active Creators", wert: creators.length, fuss: `${creators.length === 1 ? "creator" : "creators"} in your workspace`, onClick: onOpenCreators },
        {
          icon: FolderOpen,
          label: "Saved Concepts",
          wert: z.gespeichert,
          fuss:
            z.gespeichert === 0 ? (
              "no concepts saved yet"
            ) : (
              <>
                across <b>{plural(collections.length, "collection")}</b>
              </>
            ),
          title: "Counted across all collections, including older versions and archived ones",
          onClick: onOpenCollections,
        },
      ],
    },
    {
      gruppe: "Batches",
      werte: [
        { icon: Clapperboard, label: "In Production", wert: inProduktion, fuss: produktionFuss, onClick: onOpenProduction },
        {
          icon: TriangleAlert,
          label: "Needs Attention",
          wert: z.achtung.length,
          fuss: z.achtung.length ? "waiting on your input" : "nothing waiting",
          onClick: onOpenProduction,
        },
        { icon: CircleCheck, label: "Delivered", wert: z.geliefert, fuss: "finished batches", onClick: onOpenLibrary ?? onOpenProduction },
      ],
    },
  ];

  return (
    <div className="e18">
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
            <p className="lede">Turn creator insights into high-performing content, faster.</p>
          </div>
          <div className="hero-right">
            <div className="tools">
              <button type="button" className="status" onClick={onOpenProduction} title="Open Production">
                <span className={`dot${z.achtung.length ? " warn" : ""}`} />
                {z.achtung.length ? `${plural(z.achtung.length, "item")} need you` : "All systems operational"}
                <ChevronDown />
              </button>
              <button type="button" className="icon-btn" disabled title="Light mode — not available yet" aria-label="Light mode (not available yet)">
                <Sun />
              </button>
              <button type="button" className="icon-btn" disabled title="Help — not available yet" aria-label="Help (not available yet)">
                <CircleHelp />
              </button>
              <Benachrichtigungen activity={activity} onOpenCollection={onOpenCollection} knopfKlasse="icon-btn relative" zeichenGroesse={16} />
              <button type="button" className="avatar-me" title="Your account" onClick={onOpenSettings} style={{ textAlign: "center" }}>
                {(firstName || "EM").slice(0, 2).toUpperCase()}
              </button>
            </div>
            <div className="actions">
              <div className="seg" role="group" aria-label="Time range for activity">
                {ZEITRAEUME.map((zz) => (
                  <button
                    key={zz.tage}
                    type="button"
                    className={zz.tage === tage ? "on" : undefined}
                    aria-pressed={zz.tage === tage}
                    onClick={() => setTage(zz.tage)}
                  >
                    {zz.label}
                  </button>
                ))}
              </div>
              <button type="button" className="btn btn-dark" onClick={onOpenProduction}>
                <FolderOpen />
                Open Production
              </button>
              <button type="button" className="btn btn-gold" onClick={onOpenResearch}>
                <Radar />
                Start Research
                <ArrowRight />
              </button>
            </div>
          </div>
        </section>

        {/* ============ KENNZAHLEN ============ */}
        <section className="sec kband appear d1">
          {kpis.map((g) => (
            <div key={g.gruppe} className="kgroup">
              <div className="kgroup-head">{g.gruppe}</div>
              <div className="krow">
                {g.werte.map((k) => {
                  const Icon = k.icon;
                  return (
                    <button key={k.label} type="button" className="kpi" onClick={k.onClick} title={"title" in k ? k.title : undefined}>
                      <div className="kpi-label">
                        <Icon />
                        {k.label}
                        <ArrowUpRight className="go" />
                      </div>
                      <div className={`kpi-value num${k.wert === 0 ? " zero" : ""}`}>{k.wert}</div>
                      <div className="kpi-foot">{k.fuss}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </section>

        <div className="rule" />

        {/* ============ KONZEPTE + WAITING ON YOU ============ */}
        <section className="split main-split appear d2">
          <div className="area">
            <div className="area-head">
              <h2>Recent Concepts</h2>
              <span className="sub">Latest concepts from your workspace</span>
              <button type="button" className="more right" onClick={onOpenCollections}>
                View all
                <ArrowRight />
              </button>
            </div>
            {letzteKonzepte.length > 0 ? (
              <div className="reels">
                {letzteKonzepte.map(({ konzept, sammlung }) => {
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
                        <div className="r-top">
                          <span className="tag">
                            <i style={{ background: STAGE_COLOR[stufe] }} />
                            {stufe}
                          </span>
                          {konzept.video.duration && <span className="tag num">{konzept.video.duration}</span>}
                        </div>
                      </div>
                      <div className="cap">
                        <b>{sammlung.name}</b>
                        <small>
                          <Avatar creator={creator} className="" />
                          <span className="nm">{creator?.name ?? "—"}</span>
                          <span className="when">{wann(zeitVon(sammlung.updatedAt))}</span>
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
              <h2>Waiting on you</h2>
              <span className="sub">Your decisions</span>
              {onOpenLibrary && (
                <button type="button" className="more right" onClick={onOpenLibrary}>
                  Library
                  <ArrowRight />
                </button>
              )}
            </div>
            {nichtsWartet ? (
              <div className="calm">
                <span className="ok">
                  <Check />
                </span>
                <div>
                  <b>Nothing needs your input</b>
                  <small>Everything is moving smoothly. Nothing needs your input right now.</small>
                </div>
              </div>
            ) : (
              <div>
                <div className="sublabel first">
                  <b>Open questions</b>· from production
                </div>
                {warten.fragen.length === 0 ? (
                  <p className="none">
                    <Check />
                    No open questions.
                  </p>
                ) : (
                  warten.fragen.map(({ c, s }, i) => (
                    <button key={s.id} type="button" className={`task${i === 0 ? " first" : ""}`} onClick={() => onOpenCollection(c.id)}>
                      <span className="thumb ask">
                        <MessageCircleQuestion />
                      </span>
                      <div>
                        <b>{c.name}</b>
                        <small>Production needs your input</small>
                        <small>
                          Batch #{s.index} · sent {wann(zeitVon(s.sentAt))}
                        </small>
                      </div>
                      <span className="act">Open</span>
                    </button>
                  ))
                )}

                <div className="sublabel">
                  <b>Ready to approve</b>· not approved yet
                </div>
                {warten.freigeben.length === 0 ? (
                  <p className="none">
                    <Check />
                    Nothing to approve.
                  </p>
                ) : (
                  warten.freigeben.map(({ c, s }, i) => {
                    const creator = creatorById.get(c.creatorId);
                    const t = zeitVon(s.sentAt);
                    // Zwei Ziele in einer Zeile: die Zeile selbst oeffnet die
                    // Library (dort sieht man die gelieferten Reels), "Approve"
                    // gibt frei -- wie im Menue der Library.
                    return (
                      <div key={s.id} className={`task${i === 0 ? " first" : ""}`}>
                        <button
                          type="button"
                          className="task-main"
                          onClick={() => (onOpenLibrary ? onOpenLibrary() : onOpenCollection(c.id))}
                        >
                          <span className="thumb">
                            <PackageCheck />
                          </span>
                          <div>
                            <b>
                              {c.name} · Batch #{s.index}
                            </b>
                            <small>
                              {[creator?.name, plural(s.conceptIds.length, "reel"), t != null ? datumKurz(t) : null].filter(Boolean).join(" · ")}
                            </small>
                            {c.deletedAt && <small>Collection was removed</small>}
                          </div>
                        </button>
                        {onApprove ? (
                          <button
                            type="button"
                            className="act"
                            disabled={freigabeLaeuft === s.id}
                            onClick={async () => {
                              if (freigabeLaeuft) return;
                              setFreigabeFehler(null);
                              setFreigabeLaeuft(s.id);
                              const ok = await onApprove(c.id, s.id);
                              setFreigabeLaeuft(null);
                              if (!ok) setFreigabeFehler("Couldn't approve that — please try again.");
                            }}
                          >
                            {freigabeLaeuft === s.id ? "Approving…" : "Approve"}
                          </button>
                        ) : (
                          <span className="act" aria-hidden="true">Review</span>
                        )}
                      </div>
                    );
                  })
                )}
                {freigabeFehler && (
                  <p role="alert" className="fehler">
                    {freigabeFehler}
                  </p>
                )}

                <div className="sublabel">
                  <b>Drafts</b>· not yet sent to production
                </div>
                {warten.entwuerfe.length === 0 ? (
                  <p className="none">
                    <Check />
                    No drafts waiting.
                  </p>
                ) : (
                  warten.entwuerfe.map((c, i) => {
                    const creator = creatorById.get(c.creatorId);
                    return (
                      <button key={c.id} type="button" className={`task${i === 0 ? " first" : ""}`} onClick={() => onOpenCollection(c.id)}>
                        <Daumen c={c} />
                        <div>
                          <b>{c.name}</b>
                          <small>{[creator?.name, plural(c.concepts.length, "concept")].filter(Boolean).join(" · ")}</small>
                          <small>Edited {wann(zeitVon(c.updatedAt))}</small>
                        </div>
                        <span className="go" aria-hidden="true">
                          <ArrowRight />
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </section>

        <div className="rule" />

        {/* ============ PIPELINE + SEITENSPALTE ============ */}
        <section className="ops appear d2">
          <div className="pipe">
            <div className="area-head">
              <h2>Pipeline</h2>
              <span className="sub">Where your collections stand</span>
              <button type="button" className="more right" onClick={onOpenCollections}>
                All collections
                <ArrowRight />
              </button>
            </div>

            <div className="flow" role="list" aria-label="Collections by stage">
              {STAGE_ORDER.map((stufe, i) => {
                const n = pipeline.zaehler[stufe];
                return (
                  <div
                    key={stufe}
                    role="listitem"
                    className={`st${i === 0 ? " on" : ""}${stufe === "Cancelled" ? " aside" : ""}`}
                  >
                    <div className="st-top">
                      <i style={{ background: STAGE_COLOR[stufe] }} />
                      {stufe}
                    </div>
                    <div className={`st-num num${n === 0 ? " zero" : ""}`}>{n}</div>
                    <div className="st-sub">{STAGE_SUB[stufe]}</div>
                  </div>
                );
              })}
            </div>
            {offen.length > 0 &&
              (pipeline.festgefahren.length === 0 ? (
                <p className="flow-note">
                  <CircleCheck />
                  Nothing is stuck. A batch gets marked once its deadline has passed without a delivery.
                </p>
              ) : (
                <p className="flow-note warn">
                  <ClockAlert />
                  {pipeline.festgefahren.length === 1
                    ? `1 batch is stuck: deadline passed ${plural(pipeline.festgefahren[0].haengt ?? 1, "day")} ago.`
                    : `${pipeline.festgefahren.length} batches are stuck: deadline passed, nothing delivered.`}
                </p>
              ))}

            <div className="ledger">
              <div className="lg-head">
                <span>Collection</span>
                <span>Creator</span>
                <span className="r">Concepts</span>
                <span>Updated</span>
                <span />
              </div>
              {pipeline.gruppen.length === 0 ? (
                <div className="empty" style={{ paddingLeft: 10 }}>
                  <p>No collections yet.</p>
                </div>
              ) : (
                <>
                  {pipeline.gruppen.map((g) => {
                    const sichtbar = g.zeilen.slice(0, ROWS_PER_GROUP);
                    const mehr = g.zeilen.length - sichtbar.length;
                    return (
                      <div key={g.stufe}>
                        <div className="lg-group">
                          <i style={{ background: STAGE_COLOR[g.stufe] }} />
                          {g.stufe}
                          <span>· {STAGE_SUB[g.stufe]}</span>
                        </div>
                        {sichtbar.map((r) => {
                          const creator = creatorById.get(r.c.creatorId);
                          const laeuft = r.stufe === "In Production" || r.stufe === "In Review";
                          return (
                            <button
                              key={r.c.id}
                              type="button"
                              className={`lg-row${r.haengt != null ? " stuck" : ""}`}
                              onClick={() => onOpenCollection(r.c.id)}
                            >
                              <span className="coll">
                                <Daumen c={r.c} />
                                <span>
                                  <b>{r.c.name}</b>
                                  {r.unter && <small>{r.unter}</small>}
                                </span>
                              </span>
                              <span className="who">
                                <Avatar creator={creator} className="" />
                                {creator?.name ?? "—"}
                              </span>
                              <span className="n num r">{r.c.concepts.length}</span>
                              <span className="when">
                                {r.haengt != null
                                  ? `stuck · ${plural(r.haengt, "day")}`
                                  : laeuft
                                    ? `sent ${wann(r.t)}`
                                    : r.stufe === "Delivered" && r.t != null
                                      ? datumKurz(r.t)
                                      : wann(r.t)}
                              </span>
                              <span className="go" aria-hidden="true">
                                <ArrowRight />
                              </span>
                            </button>
                          );
                        })}
                        {g.leer.length > 0 && (
                          <button type="button" className="lg-row quiet" onClick={onOpenCollections}>
                            <span className="coll">
                              <span className="thumb">
                                <ImageIcon />
                              </span>
                              <span>
                                <b>{g.leer.length} empty Quick Saves</b>
                                <small>
                                  {g.leer
                                    .map((r) => creatorById.get(r.c.creatorId)?.name)
                                    .filter(Boolean)
                                    .join(", ")}
                                </small>
                              </span>
                            </span>
                            <span className="who">
                              <span className="stack">
                                {g.leer.slice(0, 3).map((r) => (
                                  <span key={r.c.id} className="ini">
                                    {initialen(creatorById.get(r.c.creatorId)?.name ?? "—")}
                                  </span>
                                ))}
                              </span>
                              {plural(g.leer.length, "creator")}
                            </span>
                            <span className="n num r">0</span>
                            <span className="when">{wann(Math.max(...g.leer.map((r) => r.t ?? 0)) || null)}</span>
                            <span className="go" aria-hidden="true">
                              <ArrowRight />
                            </span>
                          </button>
                        )}
                        {mehr > 0 && (
                          <button type="button" className="lg-more" onClick={onOpenCollections}>
                            + {mehr} more in Collections
                          </button>
                        )}
                      </div>
                    );
                  })}
                  <p className="lg-foot">Batches sent to Sydney count here.</p>
                </>
              )}
            </div>
          </div>

          <aside className="side">
            <div className="area">
              <div className="area-head">
                <h2>Creators</h2>
                <span className="sub">This billing cycle</span>
                {onOpenBilling && (
                  <button type="button" className="more right" onClick={onOpenBilling}>
                    Billing
                    <ArrowRight />
                  </button>
                )}
              </div>
              {creators.length === 0 ? (
                <div className="empty">
                  <p>No creators yet.</p>
                </div>
              ) : billing.error && billing.summaries.size === 0 ? (
                <div className="empty">
                  <p className="fehler" role="alert" style={{ margin: 0 }}>
                    Couldn't load plans and usage.
                  </p>
                  <button type="button" className="btn btn-dark" onClick={() => void billing.refetch()}>
                    <RefreshCw />
                    Try again
                  </button>
                </div>
              ) : billing.loading && billing.summaries.size === 0 ? (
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
              ) : (
                <div>
                  {creatorZeilen.mitPlan.map(({ creator, b, gesendet, geliefert, syd }) => {
                    const benutzt = b.reelsUsed ?? 0;
                    const gesamt = b.reelsTotal ?? null;
                    const ende = zeitVon(b.periodEnd);
                    const plan = b.planTier === "Trial" ? "Trial" : b.planLabel ?? `Plan ${b.planTier ?? ""}`.trim();
                    const zyklus = ende != null ? `cycle ends ${datumKurz(ende)}` : "no end date";
                    return (
                      <button
                        key={creator.id}
                        type="button"
                        className="crow"
                        onClick={() => (onOpenCreator ? onOpenCreator(creator.id) : onOpenCreators())}
                      >
                        <Avatar creator={creator} className="av" />
                        <span className="nm">
                          <b>{creator.name}</b>
                          <small>
                            {plan} · {zyklus}
                            {b.status === "paused" ? " · paused" : ""}
                          </small>
                        </span>
                        <span className="pct num">
                          <strong>{benutzt}</strong>
                          {gesamt != null ? `of ${gesamt}` : "used"}
                        </span>
                        <span className="track">
                          <span style={{ width: `${gesamt ? Math.min(100, (benutzt / gesamt) * 100) : 0}%` }} />
                        </span>
                        <span className="cyc">
                          {gesendet} sent · {geliefert} delivered
                          {syd > 0 ? (syd === 1 ? " · Sydney batch not counted" : ` · ${syd} Sydney batches not counted`) : ""}
                        </span>
                      </button>
                    );
                  })}
                  {creatorZeilen.ohnePlan.length > 0 && (
                    <button type="button" className="cnone" onClick={onOpenBilling ?? onOpenCreators}>
                      <span className="stack">
                        {creatorZeilen.ohnePlan.slice(0, 3).map((c) => (
                          <span key={c.id} className="ini">
                            {initialen(c.name)}
                          </span>
                        ))}
                      </span>
                      <span>
                        <b>{creatorZeilen.ohnePlan.map((c) => c.name).join(", ")}</b>
                        <br />
                        no active plan
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="area">
              <div className="area-head">
                <h2>Activity</h2>
                {/* Der Zeitraum oben rechts wirkt hier -- deshalb steht er
                    sichtbar dabei. */}
                <span className="sub">{ZEITRAEUME.find((zz) => zz.tage === tage)?.label}</span>
                {(ereignisse.gesamt > 6 || alleZeigen) && (
                  <button type="button" className="more right" onClick={() => setAlleZeigen((v) => !v)} aria-expanded={alleZeigen}>
                    {alleZeigen ? "Show less" : `View all (${ereignisse.gesamt})`}
                    <ArrowRight style={alleZeigen ? { transform: "rotate(-90deg)" } : { transform: "rotate(90deg)" }} />
                  </button>
                )}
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
                </>
              )}
            </div>
          </aside>
        </section>
      </main>
    </div>
  );
}
