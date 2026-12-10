import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Send,
  Clock,
  RotateCcw,
  PackageCheck,
  Inbox,
  ArchiveRestore,
  Loader2,
  Ban,
  Layers,
  CircleCheck,
  CalendarDays,
  Download,
  Ellipsis,
  LayoutGrid,
  List,
  Search,
  ChevronDown,
  FileText,
  Users,
  ExternalLink,
  Activity,
  Target,
  SlidersHorizontal,
  Sparkles,
  Pencil,
  Upload,
  MessageSquare,
  CloudUpload,
  Flag,
  Video,
  XCircle,
  Plus,
  Trash2,
  CopyPlus,
  Smartphone,
} from "../../lib/icons";
import type {
  Collection,
  CollectionConcept,
  CollectionPriority,
  CollectionStatus,
  ConceptStatus,
  Creator,
  ReelVideo,
  SubmissionStatus,
} from "../../types";
import { formatRelativeTime } from "../../lib/relativeTime";
import { collectionFamily, isVersionableCollection, nextCollectionName } from "../../lib/collectionNaming";
import { resolveReelVideo } from "../../lib/searchReels";
import "../../styles/familie.css";
import { ConceptGrid } from "./ConceptGrid";
import { conceptBadge } from "./ConceptCard";
import { uebergabeStand } from "../../lib/gesendet";
import { SendToReelForgePanel } from "./SendToReelForgePanel";
import { SendToSydPanel } from "./SendToSydPanel";
import { SendToCreatorPanel } from "./SendToCreatorPanel";
import { DriveGlyph } from "./DriveGlyph";
import { effectiveCollectionStatus } from "./CollectionRow";
import { CollectionVersionMenu } from "./CollectionVersionMenu";
import { DeadlineKalender, deadlineAnzeige, deadlineKurz } from "./DeadlineKalender";
import { ReelPlaner } from "./ReelPlaner";
import { ReelDetailModal } from "../hub/ReelDetailModal";
import { Auftritt, Zahl } from "../shared/v3";
import { DEFAULT_THUMB_GRADIENT } from "../../data/mockData";

// ===========================================================================
// Die Collection-Detailseite -- Neubau vom 12.11.2026 nach Emres Screenshot.
// ===========================================================================
//
// Der Screenshot ist die Vorlage fuer das Bild, der bestehende Code die
// Wahrheit fuer das Verhalten. Alles, was hier steht, haengt an echten Daten
// oder an den vorhandenen Handlungen (senden, Status setzen, Notizen, Creator
// zuweisen, Version wechseln, wieder oeffnen, wiederherstellen). Was der
// Screenshot zeigt, aber im Produkt nicht existiert, ist gezeichnet, sagt
// aber ehrlich, dass es nicht angebunden ist (Deadline, Export).
//
// Zuordnung Screenshot -> Produkt, damit niemand raten muss:
//   "Send to Creator"          -> Send to ReelForge (die echte Hauptaktion)
//   Production Progress        -> Anteile Used / Sent / Unused der Konzepte
//   Kennzahl-Karten            -> Total, Unused, Sent, Used, Rejected
//   Reiter Concepts/Timeline/Notes -> Raster / Uebergaben + Verlauf / Direction
//   Collection Brief           -> Direction & notes der Collection, darunter
//                                 vier Felder aus dem Creator-Profil
//   Assignment                 -> Creator der Collection, Deadline (nicht erfasst)
//   Timeline (rechts)          -> aus Verlauf und letzter Uebergabe abgeleitet
//   Recent Activity            -> die letzten zwei Eintraege des Verlaufs

// ReelForge produces in batches — a submission needs enough concepts to make
// a production run worthwhile. 10 is the floor; more is always fine.
const MIN_SEND_COUNT = 10;

// Die Statuspille der Collection: Farbe je Bedeutung, mit leuchtendem Punkt.
const COLLECTION_PILL: Record<CollectionStatus | "Cancelled" | "In Progress", { farbe: string; text: string }> = {
  Draft: { farbe: "#8c877e", text: "Draft" },
  Sent: { farbe: "#5eb1ff", text: "Sent" },
  "In Progress": { farbe: "#f2b552", text: "In Production" },
  Completed: { farbe: "#63c07f", text: "Completed" },
  Cancelled: { farbe: "#8c877e", text: "Cancelled" },
};

type Reiter = "concepts" | "timeline" | "notes" | "submitted";
type StatusFilter = "all" | ConceptStatus | "Sent" | "In Production";
type PlattformFilter = "all" | "instagram" | "tiktok";
type Sortierung = "recent" | "oldest" | "views";
type Ansicht = "raster" | "liste";

// Cover der Collection im Kopf (03.12.2026): die drei neuesten Reels als
// kleiner Faecher, wie ein Albumcover -- man sieht sofort, was drin ist.
// Ohne Reels steht ein ruhiger Platzhalter.
function KopfCover({ concepts }: { concepts: CollectionConcept[] }) {
  const [kaputt, setKaputt] = useState<Set<string>>(() => new Set());
  const bilder = concepts.slice(0, 3);
  // Hinten links, hinten rechts, vorn -- das Neueste liegt oben.
  const lagen = ["translate(-17px, 5px) rotate(-9deg)", "translate(17px, 5px) rotate(9deg)", "none"];
  const reihenfolge = bilder.length === 3 ? [1, 2, 0] : bilder.length === 2 ? [1, 0] : [0];
  if (bilder.length === 0) {
    return (
      <span className="kopf-cover leer" aria-hidden>
        <span className="blatt">
          <Layers />
        </span>
      </span>
    );
  }
  return (
    <span className="kopf-cover" aria-hidden>
      {reihenfolge.map((idx) => {
        const c = bilder[idx];
        const lage = idx === 0 ? lagen[2] : idx === 1 ? lagen[0] : lagen[1];
        const url = c.video.thumbnailUrl;
        return (
          <span key={c.video.id} className={`blatt${idx === 0 ? " vorn" : ""}`} style={{ transform: lage }}>
            {url && !kaputt.has(c.video.id) ? (
              <img src={url} alt="" onError={() => setKaputt((k) => new Set(k).add(c.video.id))} />
            ) : (
              <span className="absolute inset-0" style={{ background: c.video.thumbGradient ?? DEFAULT_THUMB_GRADIENT }} />
            )}
          </span>
        );
      })}
    </span>
  );
}

function Initialen({ creator, groesse }: { creator?: Creator; groesse: number }) {
  const bild = creator?.referencePhotos?.[0] ?? creator?.profileImage;
  const initialen = (creator?.name ?? "?")
    .split(" ")
    .map((t) => t[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <span
      className="relative inline-flex items-center justify-center rounded-full overflow-hidden shrink-0 text-white font-semibold"
      style={{
        width: groesse,
        height: groesse,
        background: creator?.avatarColor ?? "#26262b",
        fontSize: Math.round(groesse * 0.36),
        boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.08)",
      }}
    >
      {bild ? <img src={bild} alt="" className="absolute inset-0 w-full h-full object-cover" /> : initialen}
    </span>
  );
}

function Auswahl<T extends string>({
  wert,
  optionen,
  onChange,
  breite,
}: {
  wert: T;
  optionen: { wert: T; label: string }[];
  onChange: (w: T) => void;
  breite: number;
}) {
  return (
    <div className="relative shrink-0" style={{ width: breite }}>
      <select
        value={wert}
        onChange={(e) => onChange(e.target.value as T)}
        className="field"
      >
        {optionen.map((o) => (
          <option key={o.wert} value={o.wert}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#95938e]" />
    </div>
  );
}

export function CollectionWorkspace({
  collection,
  workspaceId,
  creators,
  allCollections,
  saveError,
  siblingCollections,
  onBack,
  backLabel,
  onUpdateNotes,
  onSetPlanning,
  onReopen,
  onRemoveVideo,
  onSetConceptNotes,
  onSendSubmission,
  onStartNext,
  onSwitchCollection,
  onRestore,
  onReassignConcept,
  onAssignConceptToAnother,
  onOpenCreator,
  isSydOwner,
  onSendToSyd,
  onPlanConcept,
  onDelete,
}: {
  // Nur fuer die Reel-Notiz im Player.
  workspaceId?: string;
  collection: Collection;
  creators: Creator[];
  // Every creator's collections, workspace-wide — needed to offer real
  // destination collections when assigning a concept to another creator
  // (siblingCollections below is only this collection's own version family).
  allCollections: Collection[];
  saveError?: string | null;
  siblingCollections: {
    id: string;
    name: string;
    status: CollectionStatus;
    submissions: Collection["submissions"];
    // Fuer die Vorschau im Versionen-Fenster (05.12.2026).
    concepts?: Collection["concepts"];
    updatedAt?: string;
  }[];
  onBack: () => void;
  backLabel: string;
  onUpdateNotes: (notes: string) => void;
  // Deadline und Prioritaet setzen (13.11.2026).
  onSetPlanning?: (patch: { deadline?: string | null; priority?: CollectionPriority | null }) => Promise<boolean> | void;
  // Status itself is never client-writable — Draft -> Sent happens
  // automatically when a submission goes out, and Sent -> Completed only
  // when ReelForge Internal marks the production finished. This is the one
  // deliberate exception: reopening a Completed Collection back to Draft for
  // a new round of work, without touching its existing submission history.
  onReopen: () => void;
  onRemoveVideo: (videoId: string) => void;
  onSetConceptNotes: (videoId: string, notes: string) => void;
  onSendSubmission: (note: string) => Promise<{ ok: boolean; error?: string }>;
  // The next version's name is always computed fresh by the store at the
  // moment of creation — this component only supplies a display preview.
  onStartNext: () => void;
  onSwitchCollection: (id: string) => void;
  // Present only when viewing this Collection from the Archive — restores
  // the whole family (every version) back to the active list together.
  onRestore?: () => void;
  onReassignConcept: (videoId: string, targetCreatorId: string, targetCollectionId: string | undefined) => Promise<{ error: string | null }>;
  onAssignConceptToAnother: (videoId: string, targetCreatorId: string, targetCollectionId: string | undefined) => Promise<{ error: string | null }>;
  // Oeffnet das Creator-Profil (der Knopf im Assignment-Kasten).
  onOpenCreator?: (creatorId: string) => void;
  // Private SYD route — only ever shown to the Owner (see useSydAccess).
  // Entirely separate action from onSendSubmission: different table,
  // different destination, zero effect on the normal customer flow below.
  isSydOwner?: boolean;
  onSendToSyd?: (note: string) => Promise<{ ok: boolean; error?: string }>;
  // Kalender im Timeline-Reiter: Reel auf einen Tag legen (null = heraus).
  onPlanConcept?: (videoId: string, tag: string | null) => void;
  // "Delete" im Drei-Punkte-Menue (03.12.2026). Fehlt bei Quick Saves.
  onDelete?: () => void;
}) {
  const archived = !!collection.archivedAt;
  const [notes, setNotes] = useState(collection.notes);
  const [sendOpen, setSendOpen] = useState(false);
  const [sydOpen, setSydOpen] = useState(false);
  const [mehrOffen, setMehrOffen] = useState(false);
  // "Send to <Creatorin>" (03.12.2026): zeigt, was kommt -- sendet noch nichts.
  const [creatorinOffen, setCreatorinOffen] = useState(false);
  // Loeschen fragt einmal nach, im Menue selbst (03.12.2026).
  const [loeschenFragen, setLoeschenFragen] = useState(false);
  const mehrRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!mehrOffen) {
      setLoeschenFragen(false);
      return;
    }
    function draussen(e: MouseEvent) {
      if (!mehrRef.current?.contains(e.target as Node)) setMehrOffen(false);
    }
    function taste(e: KeyboardEvent) {
      if (e.key === "Escape") setMehrOffen(false);
    }
    document.addEventListener("mousedown", draussen);
    document.addEventListener("keydown", taste);
    return () => {
      document.removeEventListener("mousedown", draussen);
      document.removeEventListener("keydown", taste);
    };
  }, [mehrOffen]);
  // Welcher Kalender offen ist: der am Knopf oben oder der im Assignment-Kasten.
  const [kalender, setKalender] = useState<"kopf" | "kasten" | null>(null);
  const [prioMenue, setPrioMenue] = useState(false);
  const [reiter, setReiter] = useState<Reiter>("concepts");
  const [suche, setSuche] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const reiterRef = useRef<HTMLElement>(null);
  const [plattformFilter, setPlattformFilter] = useState<PlattformFilter>("all");
  const [sortierung, setSortierung] = useState<Sortierung>("recent");
  const [ansicht, setAnsicht] = useState<Ansicht>("raster");
  const notesSaveTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const sucheRef = useRef<HTMLInputElement>(null);
  // A saved Concept never has its own play_addr persisted (TikTok's signed
  // CDN URLs expire in ~24-48h, so a stored one would eventually just 404)
  // — opening one for playback re-resolves it live from its sourceUrl, then
  // plays it in the exact same ReelDetailModal the Hub uses.
  const [detailConceptId, setDetailConceptId] = useState<string | null>(null);
  const [detailVideo, setDetailVideo] = useState<ReelVideo | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  // Welches Reel zuletzt angefordert wurde. Schliesst man waehrend des Ladens
  // (Escape) oder springt weiter, darf eine spaete Antwort nichts mehr oeffnen.
  const detailAnfrage = useRef<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const creator = creators.find((c) => c.id === collection.creatorId);
  const family = collectionFamily(collection.name, [
    { id: collection.id, name: collection.name, status: collection.status, submissions: collection.submissions, concepts: collection.concepts, updatedAt: collection.updatedAt },
    ...siblingCollections,
  ]);
  // Display preview only — the actual name is always recomputed fresh by the
  // store at creation time (see createNextVersion). Must include `family`'s
  // full set (which already includes this collection itself): the current
  // version already occupies its own slot (e.g. "Foo 2"), so a names list
  // that excluded it would suggest that same slot again.
  const suggestedName = nextCollectionName(collection.name, family.map((f) => f.name));

  useEffect(() => {
    return () => clearTimeout(notesSaveTimeout.current);
  }, []);

  function handleNotesChange(value: string) {
    setNotes(value);
    clearTimeout(notesSaveTimeout.current);
    notesSaveTimeout.current = setTimeout(() => onUpdateNotes(value), 500);
  }

  async function openConceptDetail(concept: CollectionConcept) {
    detailAnfrage.current = concept.video.id;
    setDetailConceptId(concept.video.id);
    setDetailVideo(null);
    setDetailError(null);
    // KOPIE ZUERST (12.11.2026): hat das Konzept eine dauerhafte Videokopie,
    // spielt sie sofort -- ohne den Suchanbieter, der bei Instagram-
    // Research-Reels regelmaessig scheitert.
    if (concept.video.previewVideoUrl) {
      setDetailVideo({ ...concept.video, videoUrl: concept.video.previewVideoUrl, saved: true, used: concept.status === "Used" });
      return;
    }
    setDetailLoading(true);
    const { results, error } = await resolveReelVideo(concept.video.platform, concept.video.sourceUrl);
    if (detailAnfrage.current !== concept.video.id) return;
    setDetailLoading(false);
    if (error || results.length === 0) {
      // Kein Video zu bekommen: statt der rohen Anbietermeldung die
      // Reel-Ansicht mit Vorschaubild, Kennzahlen und "Watch on Instagram"
      // -- so wie das Archiv es bei abgelaufenen Videos auch macht.
      if (error) console.warn("[collections] video resolve failed:", error);
      setDetailVideo({ ...concept.video, videoUrl: undefined, saved: true, used: concept.status === "Used" });
      return;
    }
    // The resolved video's own id is a fresh `tt-<awemeId>` — keep the
    // Concept's real (DB row) id instead so prev/next indexing below still
    // matches it, and prefer the Concept's already-working thumbnail (the
    // resolve endpoint's own cover is HEIC-first and won't render in most
    // browsers) over the freshly resolved one.
    setDetailVideo({
      ...results[0],
      id: concept.video.id,
      thumbnailUrl: concept.video.thumbnailUrl ?? results[0].thumbnailUrl,
      thumbGradient: concept.video.thumbGradient,
      saved: true,
      used: concept.status === "Used",
    });
  }

  // Escape schliesst auch die Lade-Anzeige (vorher nur die fertige Reel-Ansicht).
  const ladeAnzeigeOffen = !!detailConceptId && !detailVideo;
  useEffect(() => {
    if (!ladeAnzeigeOffen) return;
    const taste = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeConceptDetail();
    };
    window.addEventListener("keydown", taste);
    return () => window.removeEventListener("keydown", taste);
  }, [ladeAnzeigeOffen]);

  function closeConceptDetail() {
    detailAnfrage.current = null;
    setDetailLoading(false);
    setDetailConceptId(null);
    setDetailVideo(null);
    setDetailError(null);
  }

  // Submission membership lives only in client_os.submission_concepts — derive
  // it here from the fetched Submissions rather than a per-Concept array.
  // 05.12.2026: "Sent" heisst jetzt an ReelForge ODER an Sydney gegangen;
  // abgebrochene Uebergaben zaehlen nicht mehr (lib/gesendet).
  const uebergaben = useMemo(
    () => uebergabeStand(collection),
    [collection.concepts, collection.submissions, collection.sydSubmissions] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const submittedConceptIds = useMemo(() => new Set(uebergaben.keys()), [uebergaben]);
  const sendableConcepts = collection.concepts.filter((c) => c.status !== "Rejected");
  const overlapCount = sendableConcepts.filter((c) => submittedConceptIds.has(c.video.id)).length;
  // Which prior Submission(s) a resend would overlap with — shown in the warning
  // so the user knows what was already sent, not just how many concepts.
  const overlapSubmissionIndexes = [
    ...new Set(
      collection.submissions
        .filter((s) => s.conceptIds.some((id) => sendableConcepts.some((c) => c.video.id === id)))
        .map((s) => s.index)
    ),
  ];

  const latestSubmission =
    collection.submissions.length > 0 ? collection.submissions[collection.submissions.length - 1] : null;

  const belowMinimum = sendableConcepts.length < MIN_SEND_COUNT;
  const remainingToMinimum = MIN_SEND_COUNT - sendableConcepts.length;

  // Die Zahlen oben: jedes Konzept zaehlt genau einmal, in derselben Etappe,
  // die auch seine Kachel zeigt (05.12.2026): Unused > Sent > In Production
  // > Submitted (= auf der Kachel "Done"). Alles kommt aus den Uebergaben.
  const etappe = (c: CollectionConcept) => conceptBadge(c, uebergaben.get(c.video.id));
  const total = collection.concepts.length;
  const used = collection.concepts.filter((c) => etappe(c) === "Used").length;
  const rejected = collection.concepts.filter((c) => etappe(c) === "Rejected").length;
  const wartet = collection.concepts.filter((c) => etappe(c) === "Sent").length;
  const inArbeit = collection.concepts.filter((c) => etappe(c) === "In Production").length;
  const unused = total - used - rejected - wartet - inArbeit;
  const ohneAbgelehnte = total - rejected;
  const balkenAnteil = (n: number) => (ohneAbgelehnte <= 0 ? 0 : Math.round((n / ohneAbgelehnte) * 100));
  const offenGesamt = unused + wartet + inArbeit;

  const sichtbareKonzepte = useMemo(() => {
    const q = suche.trim().toLowerCase();
    const list = collection.concepts.filter((c) => {
      const badge = conceptBadge(c, uebergaben.get(c.video.id));
      if (statusFilter !== "all" && badge !== statusFilter) return false;
      if (plattformFilter !== "all" && c.video.platform !== plattformFilter) return false;
      if (q) {
        const heuhaufen = [c.video.username, c.notes, c.sourceLabel ?? "", c.video.caption ?? ""].join(" ").toLowerCase();
        if (!heuhaufen.includes(q)) return false;
      }
      return true;
    });
    // Der Bestand liegt mit dem Neuesten vorn (so legt der Store neue
    // Konzepte ab) -- "Most Recent" ist diese Reihenfolge.
    if (sortierung === "oldest") return [...list].reverse();
    if (sortierung === "views") return [...list].sort((a, b) => (b.video.viewsRaw ?? 0) - (a.video.viewsRaw ?? 0));
    return list;
  }, [collection.concepts, suche, statusFilter, plattformFilter, sortierung, uebergaben]);
  const detailIndex = sichtbareKonzepte.findIndex((c) => c.video.id === detailConceptId);


  const vorname = creator?.name?.split(" ")[0] ?? "creator";

  const status = effectiveCollectionStatus(collection);
  const pille = COLLECTION_PILL[status];
  const kannWiederOeffnen = !archived && (collection.status === "Completed" || status === "Cancelled");

  // Die Zeitleiste rechts: vier feste Stationen, abgeleitet aus dem, was wir
  // wirklich wissen (Verlauf, letzte Uebergabe). Kein eigener Zustand.
  const erstellt = collection.history.find((h) => /created/i.test(h.label)) ?? collection.history[0];
  const inProduktion =
    latestSubmission?.status === "In Progress" ||
    latestSubmission?.status === "Check Inbox" ||
    latestSubmission?.status === "Finished";
  const geliefert = latestSubmission?.status === "Finished";
  const zeitleiste: { label: string; zeit: string; zustand: "fertig" | "aktiv" | "offen" }[] = [
    { label: "Collection created", zeit: erstellt?.date ?? "", zustand: "fertig" },
    {
      label: latestSubmission ? `Sent to ReelForge · #${latestSubmission.index}` : "Sent to ReelForge",
      zeit:
        latestSubmission?.sentAt ??
        (belowMinimum ? `${remainingToMinimum} more concept${remainingToMinimum === 1 ? "" : "s"} needed` : "Ready to send"),
      zustand: latestSubmission ? "fertig" : belowMinimum ? "offen" : "aktiv",
    },
    {
      label: "In production",
      zeit: latestSubmission?.status === "Cancelled" ? "Cancelled" : inProduktion ? (latestSubmission?.eta ? `ETA ${latestSubmission.eta}` : "Running") : "Starts after sending",
      zustand: geliefert ? "fertig" : inProduktion ? "aktiv" : "offen",
    },
    {
      label: "Delivered",
      zeit: geliefert ? "Ready in Drive" : latestSubmission?.eta && inProduktion ? `Expected · ${latestSubmission.eta}` : "Arrives in Drive",
      zustand: geliefert ? "fertig" : "offen",
    },
  ];

  const letzteAktivitaet = [...collection.history].reverse().slice(0, 2);

  // Die vier Zeilen unter dem Brief kommen aus dem Creator-Profil -- das
  // sind die Felder, die die Richtung eines Creators beschreiben. Leer
  // heisst leer: ein Strich, kein erfundener Text.
  const briefZeilen = [
    { icon: Activity, label: "Tone", wert: creator?.brandDirection },
    { icon: Target, label: "Goal", wert: creator?.creativeDirection },
    { icon: SlidersHorizontal, label: "Constraints", wert: creator?.contentDonts },
    { icon: Sparkles, label: "Key Hooks", wert: creator?.contentDos },
  ];

  // Familie (01.12.2026): Flaeche, Kopf, Kennzahlen, Umschalter und rechte
  // Spalte wie im Dashboard (styles/familie.css). Nur das Aussehen ist neu --
  // jede Handlung, jeder Wert und jede Farbe des Fortschrittsbalkens bleiben.
  const einreichungPunkt: Record<SubmissionStatus, string> = {
    Sent: "",
    "In Progress": " production",
    "Check Inbox": " gold",
    Cancelled: " cancelled",
    Finished: " delivered",
  };

  return (
    <div className="rf-fam">
      {/* Das Aufblenden sitzt INNEN, nicht auf der scrollenden Flaeche.
          Die Bewegung dieser Einblendung bleibt danach als Zustand am
          Element haengen -- und ein Element mit Bewegung wird zum Bezugs-
          punkt fuer alles, was sich "am Bildschirm festhalten" soll. Der
          Reel-Player hat sich dadurch nicht mehr am Bildschirm, sondern an
          der Seite festgehalten: wer weit unten ein Reel anklickte, musste
          erst nach oben scrollen, um ihn zu sehen (Emre, 28.10.2026). */}
      <main className="sheet animate-fade-in">
        {/* ------------------------------------------------------------ Kopf */}
        <section className="hero">
          <div className="min-w-0">
            <button type="button" onClick={onBack} className="back">
              <ArrowLeft />
              {backLabel}
            </button>
            <div className="flex items-center gap-7 min-w-0">
            <KopfCover concepts={collection.concepts} />
            <div className="min-w-0">
            <div className="kicker">
              <b>Collection</b>
            </div>
            {!archived && isVersionableCollection(collection.name) ? (
              <CollectionVersionMenu
                family={family}
                currentId={collection.id}
                nextName={suggestedName}
                onSwitch={onSwitchCollection}
                onCreateNext={onStartNext}
              >
                <h1 className="title cursor-default truncate">
                  {collection.name}
                  {family.length > 1 && (
                    <span className="ml-3 text-[12px] font-normal tracking-normal text-[#95938e] align-middle">
                      {family.length} versions
                    </span>
                  )}
                </h1>
              </CollectionVersionMenu>
            ) : (
              <h1 className="title truncate">
                {collection.name}
                {family.length > 1 && (
                  <span className="ml-3 text-[12px] font-normal tracking-normal text-[#95938e] align-middle">
                    {family.length} versions
                  </span>
                )}
              </h1>
            )}

            <div className="meta">
              <span className="flex items-center gap-2">
                <Initialen creator={creator} groesse={22} />
                <span>{creator?.name ?? "Unknown creator"}</span>
              </span>
              <span className="sep" />
              {/* Read-only: Draft/Sent/Completed reflect real submission
                  state (set automatically), never a manual client pick.
                  "Draft" ist der Normalzustand und sagt nichts -- das Schild
                  erscheint erst, wenn sich etwas getan hat (05.12.2026). */}
              {status !== "Draft" && (
                <span className="tag">
                  <i style={{ background: pille.farbe }} />
                  {pille.text}
                </span>
              )}
              <span className="quiet-text">Updated {formatRelativeTime(collection.updatedAt)}</span>
              <span className="sep" />
              <span className="flex items-center gap-1.5">
                <Layers />
                {total} concept{total === 1 ? "" : "s"}
              </span>
              {kannWiederOeffnen && (
                <button
                  type="button"
                  onClick={onReopen}
                  title="Reopens this version for a new round of work. Its finished production history stays intact."
                  className="link"
                >
                  <RotateCcw />
                  Make Draft Again
                </button>
              )}
            </div>
            </div>
            </div>
          </div>

          <div className="hero-actions">
            {isSydOwner && onSendToSyd && (
              <button type="button" onClick={() => setSydOpen(true)} title="Private, Sydney Studio only" className="btn btn-dark">
                SYD
              </button>
            )}
            <button type="button" disabled title="Brief export isn't available yet." className="btn btn-dark">
              <Download />
              Export Brief
            </button>
            <div className="relative" ref={mehrRef}>
              <button
                type="button"
                onClick={() => setMehrOffen((v) => !v)}
                title="More"
                aria-label="More"
                aria-expanded={mehrOffen}
                className={`btn btn-dark icon-only${mehrOffen ? " offen" : ""}`}
              >
                <Ellipsis />
              </button>
              {mehrOffen && (
                <div className="mehr-menue animate-fade-in" role="menu">
                  {loeschenFragen ? (
                    <div className="mehr-frage">
                      <span className="mehr-frage-ic">
                        <Trash2 />
                      </span>
                      <b>Delete “{collection.name}”?</b>
                      <p>
                        {family.length > 1 ? "This version" : "This collection"} and its {total} saved concept{total === 1 ? "" : "s"} will be removed from Collections. This can't be undone.
                      </p>
                      <div className="mehr-frage-knoepfe">
                        <button type="button" onClick={() => setLoeschenFragen(false)} className="btn btn-dark">
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMehrOffen(false);
                            onDelete?.();
                          }}
                          className="btn btn-gefahr"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {!archived && isVersionableCollection(collection.name) && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMehrOffen(false);
                            onStartNext();
                          }}
                        >
                          <CopyPlus />
                          <span>
                            New version
                            <small>Starts “{suggestedName}”</small>
                          </span>
                        </button>
                      )}
                      {kannWiederOeffnen && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMehrOffen(false);
                            onReopen();
                          }}
                        >
                          <RotateCcw />
                          <span>
                            Make Draft Again
                            <small>Opens a new round of work</small>
                          </span>
                        </button>
                      )}
                      {archived && onRestore && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMehrOffen(false);
                            onRestore();
                          }}
                        >
                          <ArchiveRestore />
                          <span>
                            Restore collection
                            <small>Brings back every version</small>
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMehrOffen(false);
                          setReiter("submitted");
                        }}
                      >
                        <CloudUpload />
                        <span>
                          Show submissions
                          <small>
                            {collection.submissions.length === 0
                              ? "Nothing sent yet"
                              : `${collection.submissions.length} sent to ReelForge`}
                          </small>
                        </span>
                      </button>
                      {onDelete && (
                        <>
                          <div className="mehr-linie" />
                          <button type="button" role="menuitem" onClick={() => setLoeschenFragen(true)} className="gefahr">
                            <Trash2 />
                            <span>{family.length > 1 ? "Delete this version" : "Delete collection"}</span>
                          </button>
                        </>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSendOpen(true)}
              disabled={belowMinimum}
              title={
                belowMinimum
                  ? `Add ${remainingToMinimum} more concept${remainingToMinimum === 1 ? "" : "s"}. A collection needs at least ${MIN_SEND_COUNT} before it can be sent.`
                  : latestSubmission
                    ? "Send the current concepts to ReelForge again"
                    : "Send this collection to ReelForge for production"
              }
              className="btn btn-dark"
            >
              <Send />
              {latestSubmission ? "Send to ReelForge again" : "Send to ReelForge"}
            </button>
            {/* Hauptweg seit 03.12.2026: an die Creatorin, in ihre App. */}
            <button
              type="button"
              onClick={() => setCreatorinOffen(true)}
              disabled={archived}
              title={`Send this collection to ${vorname} in the Creator app`}
              className="btn btn-gold"
            >
              <Smartphone />
              Send to {vorname}
            </button>
          </div>
        </section>

        {saveError && (
          <p role="alert" className="fehler">
            {saveError}
          </p>
        )}

        {archived && (
          <div className="band">
            <span>
              This Collection is archived
              {family.length > 1 ? ". Restoring brings back every version." : "."}
            </span>
            {onRestore && (
              <button type="button" onClick={onRestore} className="more">
                <ArchiveRestore />
                Restore
              </button>
            )}
          </div>
        )}

        <div className="rule" />

        <div className="work-split">
          <div>
            {/* ------------------------------- Fortschritt und Kennzahlen */}
            <Auftritt verzoegerung={40} className="area">
              <div className="progress-head">
                <b>Production Progress</b>
                <span>
                  {total} concept{total === 1 ? "" : "s"} total
                  {ohneAbgelehnte > 0 && (offenGesamt > 0 ? ` · ${offenGesamt} still to do` : " · all submitted")}
                </span>
                {/* Wie weit bis zum Senden (03.12.2026): der Gold-Knopf oben
                    ist bis zum Minimum gesperrt -- hier sieht man, warum und
                    wie viel noch fehlt. */}
                {!archived && !latestSubmission && (
                  belowMinimum ? (
                    <span className="bereit" title={`A collection needs at least ${MIN_SEND_COUNT} concepts before it can be sent to ReelForge.`}>
                      <span className="bereit-punkte">
                        {Array.from({ length: MIN_SEND_COUNT }, (_, i) => (
                          <i key={i} className={i < sendableConcepts.length ? "an" : ""} />
                        ))}
                      </span>
                      {remainingToMinimum} more for ReelForge
                    </span>
                  ) : (
                    <span className="bereit fertig">
                      <CircleCheck />
                      Ready for ReelForge
                    </span>
                  )
                )}
              </div>
              {/* Drei bzw. vier Etappen nebeneinander, jede mit Zahl, Anteil
                  und eigenem Balken (Variante C, Emre 04.12.2026). Gold =
                  erledigt; je weiter rechts, desto kraeftiger. */}
              {/* Etappen und Kennzahlen in einem (Emre, 04.12.2026: die
                  Zahlen standen doppelt). Gesamtzahl steht im Kopf,
                  Abgelehnte als leise Zeile darunter. */}
              <div className="etappen">
                {(
                  [
                    [CircleCheck, "Unused", unused, "offen"],
                    [Send, "Sent", wartet, "gesendet"],
                    [Video, "In Production", inArbeit, "laeuft"],
                    [CloudUpload, "Submitted", used, "fertig"],
                  ] as [typeof Layers, string, number, string][]
                ).map(([Icon, name, n, art], i) => (
                  <div key={name} className={`etappe${n ? "" : " null"}`}>
                    <div className="kpi-label" title={name}>
                      <Icon />
                      {name}
                    </div>
                    <div className="etappe-wert">
                      <span className={`kpi-value num${n === 0 ? " zero" : ""}`}>
                        <Zahl wert={n} />
                      </span>
                    </div>
                    <div className="etappe-spur">
                      <i className={art} style={{ width: `${balkenAnteil(n)}%` }} />
                    </div>
                    {i < 3 && <span className="etappe-pfeil" aria-hidden="true" />}
                  </div>
                ))}
              </div>
              {rejected > 0 && (
                <p className="etappen-abgelehnt num">
                  <XCircle />
                  {rejected} rejected, not counted
                  {/* Springt zu den Konzepten, gefiltert auf Rejected (Emre, 04.12.2026). */}
                  <button
                    type="button"
                    onClick={() => {
                      setReiter("concepts");
                      setStatusFilter("Rejected");
                      requestAnimationFrame(() => reiterRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
                    }}
                  >
                    Wanna check?
                  </button>
                </p>
              )}

            </Auftritt>

            <div className="rule" />

            {/* ------------------------------------------------- Reiter */}
            <section ref={reiterRef} className="area">
              {/* Vier Reiter in der Reihenfolge des Originals (Emre,
                  13.11.2026): Concepts, Timeline, Notes, Submitted. */}
              <div className="seg">
                {(
                  [
                    ["concepts", LayoutGrid, "Concepts", total],
                    ["timeline", CalendarDays, "Timeline"],
                    ["notes", FileText, "Brief"],
                    ["submitted", CloudUpload, "Submitted", collection.submissions.length],
                  ] as [Reiter, typeof LayoutGrid, string, number?][]
                ).map(([key, Icon, label, anzahl]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setReiter(key)}
                    className={reiter === key ? "on" : ""}
                    aria-pressed={reiter === key}
                  >
                    <Icon />
                    {label}
                    {anzahl !== undefined && anzahl > 0 && <span className="zahl num">{anzahl}</span>}
                  </button>
                ))}
              </div>

              {/* ------------------------------------------- Reiter-Inhalt */}
              {reiter === "concepts" && (
                <>
                  <Auftritt verzoegerung={120} className="mt-5">
                    <div className="flex items-center gap-2.5">
                      <div className="relative flex-1 min-w-0">
                        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#95938e] pointer-events-none" />
                        <input
                          ref={sucheRef}
                          value={suche}
                          onChange={(e) => setSuche(e.target.value)}
                          placeholder='Search concepts, e.g. "gym routine", "outfit haul"...'
                          className="field !pl-9"
                        />
                      </div>
                      <Auswahl<StatusFilter>
                        wert={statusFilter}
                        onChange={setStatusFilter}
                        breite={132}
                        optionen={[
                          { wert: "all", label: "All Statuses" },
                          { wert: "Unused", label: "Unused" },
                          { wert: "Sent", label: "Sent" },
                          { wert: "In Production", label: "In Production" },
                          { wert: "Used", label: "Done" },
                          { wert: "Rejected", label: "Rejected" },
                        ]}
                      />
                      <Auswahl<PlattformFilter>
                        wert={plattformFilter}
                        onChange={setPlattformFilter}
                        breite={140}
                        optionen={[
                          { wert: "all", label: "All Platforms" },
                          { wert: "instagram", label: "Instagram" },
                          { wert: "tiktok", label: "TikTok" },
                        ]}
                      />
                      <Auswahl<Sortierung>
                        wert={sortierung}
                        onChange={setSortierung}
                        breite={140}
                        optionen={[
                          { wert: "recent", label: "Most Recent" },
                          { wert: "oldest", label: "Oldest" },
                          { wert: "views", label: "Most viewed" },
                        ]}
                      />
                      <div className="seg icons shrink-0">
                        {(
                          [
                            ["raster", LayoutGrid, "Grid"],
                            ["liste", List, "List"],
                          ] as [Ansicht, typeof LayoutGrid, string][]
                        ).map(([key, Icon, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setAnsicht(key)}
                            title={label}
                            aria-label={label}
                            className={ansicht === key ? "on" : ""}
                          >
                            <Icon />
                          </button>
                        ))}
                      </div>
                    </div>
                  </Auftritt>

                  <Auftritt verzoegerung={180} className="mt-5">
                    <ConceptGrid
                      concepts={sichtbareKonzepte}
                      uebergaben={uebergaben}
                      creators={creators}
                      collections={allCollections}
                      currentCreatorId={collection.creatorId}
                      ansicht={ansicht}
                      leerText={total > 0 ? "No concepts match these filters." : undefined}
                      onRemove={onRemoveVideo}
                      onNotesChange={onSetConceptNotes}
                      onOpen={openConceptDetail}
                      onReassign={onReassignConcept}
                      onAssignToAnother={onAssignConceptToAnother}
                    />
                  </Auftritt>
                </>
              )}

              {reiter === "submitted" && (
                <Auftritt verzoegerung={120} className="mt-6">
                  {/* Submitted (03.12.2026, Emre): der Ort fuer das, was hin-
                      und zurueckgeht. Jede Uebergabe eine eigene Karte: was
                      gesendet wurde, wo sie steht, und was ReelForge
                      zurueckschickt. Nur echte Werte, nichts dazu erfunden. */}
                  <div className="area-head">
                    <PackageCheck className="ic" />
                    <h2>Submissions</h2>
                    <span className="sub">What went out, and what comes back</span>
                  </div>
                  {collection.submissions.length === 0 ? (
                    <div className="abgabe-leer">
                      <span className="abgabe-leer-ic">
                        <Inbox />
                      </span>
                      <b>Nothing here yet</b>
                      <p>
                        When you send this collection to {vorname} or to ReelForge, it appears here. {vorname}'s takes and ReelForge's deliveries come back here too.
                      </p>
                      <div className="flex flex-wrap justify-center gap-2 mt-4">
                        <button type="button" onClick={() => setSendOpen(true)} disabled={belowMinimum || archived} className="btn btn-dark">
                          <Send />
                          Send to ReelForge
                        </button>
                        <button type="button" onClick={() => setCreatorinOffen(true)} disabled={archived} className="btn btn-gold">
                          <Smartphone />
                          Send to {vorname}
                        </button>
                      </div>
                      {belowMinimum && !archived && (
                        <small>
                          ReelForge needs {remainingToMinimum} more concept{remainingToMinimum === 1 ? "" : "s"} first
                        </small>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {[...collection.submissions].reverse().map((s) => {
                        const bilder = s.conceptIds
                          .map((id) => collection.concepts.find((c) => c.video.id === id))
                          .filter((c): c is CollectionConcept => !!c);
                        const stufe =
                          s.status === "Finished" ? 3 : s.status === "In Progress" || s.status === "Check Inbox" ? 2 : 1;
                        const abgesagt = s.status === "Cancelled";
                        return (
                          <div key={s.id} className={`abgabe${s.status === "Check Inbox" ? " wartet" : ""}${abgesagt ? " abgesagt" : ""}`}>
                            <div className="abgabe-kopf">
                              <div className="min-w-0">
                                <span className="abgabe-an">To ReelForge</span>
                                <b>Submission #{s.index}</b>
                                <small className="num">
                                  {s.conceptIds.length} concept{s.conceptIds.length === 1 ? "" : "s"} · sent {s.sentAt}
                                </small>
                              </div>
                              {/* Stand der Produktion: setzt ReelForge, nur lesbar */}
                              <span className={`tag${einreichungPunkt[s.status]}`} title="Production status, set by ReelForge">
                                {s.status === "Check Inbox" ? <Inbox size={10} /> : s.status === "Cancelled" ? <Ban size={10} /> : <i />}
                                {s.status === "Check Inbox" ? "Needs you" : s.status}
                              </span>
                            </div>

                            {bilder.length > 0 && (
                              <div className="abgabe-bilder">
                                {bilder.slice(0, 8).map((c) => (
                                  <button
                                    key={c.video.id}
                                    type="button"
                                    onClick={() => void openConceptDetail(c)}
                                    title={`@${c.video.username}`}
                                    className="abgabe-bild"
                                  >
                                    {c.video.thumbnailUrl ? (
                                      <img src={c.video.thumbnailUrl} alt="" loading="lazy" />
                                    ) : (
                                      <span style={{ background: c.video.thumbGradient ?? DEFAULT_THUMB_GRADIENT }} />
                                    )}
                                  </button>
                                ))}
                                {bilder.length > 8 && <span className="abgabe-mehr num">+{bilder.length - 8}</span>}
                              </div>
                            )}

                            {!abgesagt && (
                              <div className="abgabe-stufen">
                                {["Sent", "In production", "Delivered"].map((l, i) => (
                                  <span key={l} className={`abgabe-stufe${i + 1 <= stufe ? " an" : ""}${i + 1 === stufe && stufe < 3 ? " jetzt" : ""}`}>
                                    <i />
                                    {l}
                                    {i === 1 && s.eta && stufe === 2 && <em>ETA {s.eta}</em>}
                                  </span>
                                ))}
                              </div>
                            )}

                            {s.note && (
                              <p className="abgabe-notiz">
                                <span>Your note</span>
                                {s.note}
                              </p>
                            )}

                            {s.status === "Check Inbox" && (
                              <div className="abgabe-antwort wartet">
                                <Inbox />
                                <span>
                                  <b>ReelForge needs something from you</b>
                                  <small>The production team needs more information for this submission.</small>
                                </span>
                              </div>
                            )}

                            {s.status === "Finished" && s.deliveryUrl && (
                              <div className="abgabe-antwort">
                                <DriveGlyph size={16} />
                                <span>
                                  <b>Delivered by ReelForge</b>
                                  <small>Your finished videos are ready in Drive.</small>
                                </span>
                                <a href={s.deliveryUrl} target="_blank" rel="noopener noreferrer" className="btn btn-gold">
                                  Open in Drive
                                </a>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Auftritt>
              )}

              {reiter === "timeline" && onPlanConcept && (
                <Auftritt verzoegerung={120} className="mt-6">
                  <ReelPlaner
                    concepts={collection.concepts}
                    deadline={collection.deadline}
                    onPlan={onPlanConcept}
                    onOpen={(c) => void openConceptDetail(c)}
                  />
                </Auftritt>
              )}

              {reiter === "notes" && (
                <Auftritt verzoegerung={120} className="mt-6">
                  <div className="area-head">
                    <MessageSquare className="ic" />
                    <h2>Brief</h2>
                    <span className="sub">What the production team should know about this collection. Saves as you type.</span>
                  </div>
                  <textarea
                    value={notes}
                    onChange={(e) => handleNotesChange(e.target.value)}
                    rows={10}
                    className="field"
                    placeholder="Add direction, references, or constraints for the production team..."
                  />
                </Auftritt>
              )}
            </section>
          </div>

          {/* =================================================== Rechte Spalte */}
          <aside className="side">
            <Auftritt verzoegerung={80} className="area">
              <div className="area-head">
                <FileText className="ic" />
                <h2>Collection Brief</h2>
              </div>
              {notes.trim() ? (
                <p className="text-[12.5px] leading-[19px] text-[#b7b5b0] whitespace-pre-line line-clamp-6">{notes}</p>
              ) : (
                <button type="button" onClick={() => setReiter("notes")} className="brief-leer">
                  <span className="plus">
                    <Plus />
                  </span>
                  <span className="min-w-0">
                    <b>Add direction</b>
                    <small>What should the production team know?</small>
                  </span>
                </button>
              )}
              {/* Die vier Zeilen kommen aus dem Creator-Profil -- das steht
                  jetzt dran, damit klar ist, wo man sie aendert. */}
              <p className="panel-label mt-5 pt-4 border-t border-white/[0.05] mb-3 truncate">
                From {creator?.name ? `${creator.name}'s` : "the creator"} profile
              </p>
              <div className="grid grid-cols-[14px_84px_minmax(0,1fr)] gap-x-2.5 gap-y-2.5 items-start">
                {briefZeilen.map(({ icon: Icon, label, wert }) => (
                  <div key={label} className="contents">
                    <Icon size={13} className="text-[#d9a863] mt-[2px]" strokeWidth={1.8} />
                    <span className="text-[12.5px] text-[#95938e] leading-[17px]">{label}</span>
                    <span className="text-[12.5px] text-[#f6f5f2] leading-[17px] line-clamp-3" title={wert || undefined}>
                      {wert?.trim() ? wert : <span className="text-[#767470]">Not set</span>}
                    </span>
                  </div>
                ))}
              </div>
            </Auftritt>

            <Auftritt verzoegerung={150} className="area">
              <div className="area-head">
                <Users className="ic" />
                <h2>Assignment</h2>
              </div>
              <div className="flex items-center gap-3">
                <Initialen creator={creator} groesse={32} />
                <div className="min-w-0">
                  <p className="text-[13.5px] font-medium text-[#f6f5f2] leading-[17px] truncate">{creator?.name ?? "Unknown creator"}</p>
                  {creator?.handle && <p className="text-[12px] text-[#95938e] truncate">@{creator.handle.replace(/^@/, "")}</p>}
                </div>
              </div>
              {/* Deadline und Prioritaet wie in Emres Vorlage (13.11.2026):
                  Klick auf das Datum oeffnet den Kalender, Klick auf die
                  Pille die Auswahl Low / Medium / High. */}
              <div className="mt-4 space-y-2.5">
                <div className="relative flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-[12.5px] text-[#b7b5b0]">
                    <CalendarDays size={14} className="text-[#d9a863]" strokeWidth={1.8} />
                    Deadline
                  </span>
                  <button
                    type="button"
                    onClick={onSetPlanning ? () => setKalender((k) => (k === "kasten" ? null : "kasten")) : undefined}
                    disabled={!onSetPlanning}
                    title={collection.deadline ? `${deadlineAnzeige(collection.deadline)}, click to change` : "Pick a deadline"}
                    className="tag tabular-nums hover:text-[#EAC088] transition-colors"
                  >
                    {collection.deadline ? deadlineKurz(collection.deadline) : <span className="text-[#95938e]">Set date</span>}
                  </button>
                  {kalender === "kasten" && onSetPlanning && (
                    <DeadlineKalender
                      wert={collection.deadline}
                      onWahl={(d) => void onSetPlanning({ deadline: d })}
                      onSchliessen={() => setKalender(null)}
                    />
                  )}
                </div>
                <div className="relative flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-[12.5px] text-[#b7b5b0]">
                    <Flag size={14} className="text-[#d9a863]" strokeWidth={1.8} />
                    Priority
                  </span>
                  <button
                    type="button"
                    onClick={onSetPlanning ? () => setPrioMenue((v) => !v) : undefined}
                    disabled={!onSetPlanning}
                    title="Set priority"
                    className={`tag${collection.priority === "High" ? " gold" : collection.priority === "Medium" ? " production" : collection.priority ? "" : " quiet"} hover:text-[#EAC088] transition-colors`}
                  >
                    {collection.priority && <i />}
                    {collection.priority ?? "Set"}
                  </button>
                  {prioMenue && onSetPlanning && (
                    <div onMouseLeave={() => setPrioMenue(false)} className="menu right-0 top-[calc(100%+6px)] !min-w-[132px] animate-fade-in">
                      {(["High", "Medium", "Low"] as CollectionPriority[]).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => {
                            void onSetPlanning({ priority: p });
                            setPrioMenue(false);
                          }}
                          className={collection.priority === p ? "!text-[#f6f5f2] !bg-white/[0.06]" : ""}
                        >
                          {p}
                        </button>
                      ))}
                      {collection.priority && (
                        <button
                          type="button"
                          onClick={() => {
                            void onSetPlanning({ priority: null });
                            setPrioMenue(false);
                          }}
                          className="!text-[#95938e]"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={creator && onOpenCreator ? () => onOpenCreator(creator.id) : undefined}
                disabled={!creator || !onOpenCreator}
                title={creator ? "Open this creator's profile" : "No creator"}
                className="btn btn-dark w-full justify-center mt-5"
              >
                <ExternalLink />
                Open Creator Profile
              </button>
            </Auftritt>

            <Auftritt verzoegerung={220} className="area">
              <div className="area-head">
                <Clock className="ic" />
                <h2>ReelForge Timeline</h2>
              </div>
              <div className="relative">
                <div className="absolute left-[8px] top-[16px] bottom-[16px] w-px bg-white/[0.08]" />
                {zeitleiste.map((z) => (
                  <div key={z.label} className="relative flex items-center gap-3 py-[7px]">
                    <span
                      className="relative z-[1] w-[17px] h-[17px] rounded-full flex items-center justify-center shrink-0"
                      style={
                        z.zustand === "fertig"
                          ? { background: "#63c07f", boxShadow: "0 0 8px rgba(99,192,127,0.35)" }
                          : z.zustand === "aktiv"
                            ? { border: "2px solid #5eb1ff", background: "#0e0e10", boxShadow: "0 0 8px rgba(94,177,255,0.35)" }
                            : { border: "2px solid #3a3a40", background: "#0e0e10" }
                      }
                    >
                      {z.zustand === "fertig" && (
                        <svg width="9" height="9" viewBox="0 0 10 10" fill="none">
                          <path d="M2 5.2 4.1 7.3 8 3.2" stroke="#031006" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className={["block text-[13px] leading-[17px] truncate", z.zustand === "offen" ? "text-[#95938e]" : "text-[#f6f5f2]"].join(" ")}>
                        {z.label}
                      </span>
                      <span className="block text-[12px] leading-[16px] text-[#95938e] tabular-nums truncate">{z.zeit}</span>
                    </span>
                  </div>
                ))}
              </div>
            </Auftritt>

            <Auftritt verzoegerung={290} className="area">
              <div className="area-head">
                <Activity className="ic" />
                <h2>Recent Activity</h2>
              </div>
              {letzteAktivitaet.length === 0 ? (
                <p className="quiet-text">Nothing has happened yet.</p>
              ) : (
                <div className="list">
                  {letzteAktivitaet.map((e, i) => {
                    const Icon = /note|renamed|direction|updated/i.test(e.label) ? Pencil : Upload;
                    return (
                      <div key={i} className="flex items-center gap-3 py-2.5">
                        <span className="w-[28px] h-[28px] rounded-full bg-[#141416] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)] flex items-center justify-center shrink-0">
                          <Icon size={13} className="text-[#d9a863]" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-[13px] text-[#f6f5f2] leading-[17px] truncate">{e.label}</p>
                          <p className="text-[12px] text-[#95938e] leading-[16px]">{e.date}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Auftritt>
          </aside>
        </div>
      </main>

      <SendToReelForgePanel
        open={sendOpen}
        creatorName={creator?.name ?? ""}
        collectionName={collection.name}
        totalCount={sendableConcepts.length}
        overlapCount={overlapCount}
        overlapSubmissionIndexes={overlapSubmissionIndexes}
        onClose={() => setSendOpen(false)}
        onConfirm={(note) => onSendSubmission(note)}
      />

      <SendToCreatorPanel
        open={creatorinOffen}
        creator={creator}
        collectionName={collection.name}
        concepts={collection.concepts}
        onClose={() => setCreatorinOffen(false)}
      />

      {onSendToSyd && (
        <SendToSydPanel
          open={sydOpen}
          collectionName={collection.name}
          onClose={() => setSydOpen(false)}
          onConfirm={(note) => onSendToSyd(note)}
        />
      )}

      {/* Shown while re-resolving a Concept's playable video (or if that
          fails) — the real detail modal below only ever renders once a
          video has actually loaded. */}
      {detailConceptId && !detailVideo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-[3px] animate-fade-in">
          <div className="rounded-2xl bg-[#141416] border border-white/[0.09] shadow-2xl px-6 py-5 text-center max-w-xs">
            {detailLoading ? (
              <>
                <Loader2 size={18} className="mx-auto animate-spin text-neutral-400" />
                <p className="mt-2.5 text-[12.5px] text-neutral-400">Loading video…</p>
              </>
            ) : (
              <>
                <p className="text-[13px] text-neutral-300">{detailError ?? "Couldn't load this video."}</p>
                <button
                  onClick={closeConceptDetail}
                  className="mt-3 text-[12px] text-[#D39448] hover:brightness-110 transition-[filter]"
                >
                  Close
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <ReelDetailModal
        video={detailVideo}
        open={!!detailVideo}
        creator={creator}
        onClose={closeConceptDetail}
        // Dieselbe Notiz wie im Research: sie haengt am Reel, nicht am
        // Konzept (siehe reelSchluessel).
        notizen
        workspaceId={workspaceId}
        onPrev={() => {
          if (detailIndex > 0) void openConceptDetail(sichtbareKonzepte[detailIndex - 1]);
        }}
        onNext={() => {
          if (detailIndex >= 0 && detailIndex < sichtbareKonzepte.length - 1) {
            void openConceptDetail(sichtbareKonzepte[detailIndex + 1]);
          }
        }}
        hasPrev={detailIndex > 0}
        hasNext={detailIndex >= 0 && detailIndex < sichtbareKonzepte.length - 1}
      />
    </div>
  );
}
