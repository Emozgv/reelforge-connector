import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Auftritt } from "../shared/v3";
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Film,
  FolderOpen,
  Heart,
  MoreVertical,
  Play,
  Search,
  Smartphone,
  X,
} from "../../lib/icons";
import type { Collection, Creator, RegenerationReason, Submission } from "../../types";
import { DriveGlyph } from "../collections/DriveGlyph";
import { LieferOrdner } from "./LieferOrdner";
import type { Art, Baum } from "../../lib/lieferOrdner";
import { DEFAULT_THUMB_GRADIENT } from "../../data/mockData";
import "../../styles/familie.css";
import "../production/production.css";
import "./library.css";

// Library im Familien-Stil (06.12.2026, Emres Wahl): Entwurf A -- Liste der
// Lieferungen links, die gewaehlte Lieferung rechts in einer Karte. Ein Griff
// an der linken Kante der Karte klappt sie gross auf (Entwurf C): die Liste
// wird schmal, die Karte zeigt alle Reels. Die Seite merkt sich, ob zuletzt
// auf- oder zugeklappt war. Was die Seite tut, ist unveraendert geblieben.

const MERKEN = "rf-library-gross";

// Emre 07.12.2026: je Creatorin stehen hoechstens so viele Lieferungen in
// der Liste, die neueste oben. Der Rest steckt im Fenster ("Show all").
const JE_CREATORIN = 5;

type Sortierung = "newest" | "oldest" | "assets";

const SORTIERUNGEN: { wert: Sortierung; label: string }[] = [
  { wert: "newest", label: "Newest" },
  { wert: "oldest", label: "Oldest" },
  { wert: "assets", label: "Most assets" },
];

interface Vorschau {
  id: string;
  thumbnailUrl?: string;
  thumbGradient?: string;
  duration: string;
}

interface Lieferung {
  submissionId: string;
  index: number;
  sentAt: string;
  datum: string;
  uhrzeit: string;
  deliveryUrl?: string;
  collectionId: string;
  collectionName: string;
  conceptCount: number;
  previews: Vorschau[];
  creator?: Creator;
  favorited: boolean;
  approvedAt?: string;
  // Ging an Sydney statt an ReelForge -- siehe das SYD-Schild in der Zeile.
  syd?: boolean;
  // Wer die Lieferung geschickt hat (Spalte "From" in der Liste). Heute
  // gibt es nur ReelForge und Sydney; "app" ist fuer die Creator-App
  // vorbereitet (die Creatorin schickt selbst), die es noch nicht gibt.
  von: "reelforge" | "sydney" | "app";
}

// Kachel mit echtem Bild, sonst dem gespeicherten Verlauf.
function Kachel({ v, klasse }: { v?: Vorschau; klasse: string }) {
  const [fehlt, setFehlt] = useState(false);
  if (!v) return <span className={klasse} />;
  if (v.thumbnailUrl && !fehlt) {
    return (
      <img
        src={v.thumbnailUrl}
        alt=""
        loading="lazy"
        onError={() => setFehlt(true)}
        className={klasse}
      />
    );
  }
  return <span className={klasse} style={{ background: v.thumbGradient ?? DEFAULT_THUMB_GRADIENT }} />;
}

// Datum aus "6 Nov 2026 · 15:40" (so schreibt die App es) oder aus einem
// Zeitstempel der Datenbank -- angezeigt wird nur der Tag.
function nurTag(wert?: string): string {
  if (!wert) return "";
  if (wert.includes(" · ")) return wert.split(" · ")[0];
  const d = new Date(wert);
  return isNaN(d.getTime()) ? wert : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

// Zeitpunkt aus "6 Nov 2026 · 15:40" fuer die Sortierung. Vorher wurde
// dieser Text wie ein Wort verglichen, dadurch stand z. B. der 13. Oktober
// unter dem 23. August.
const MONATE = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
function zeitpunkt(wert: string): number {
  const m = /^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4})(?: · (\d{1,2}):(\d{2}))?/.exec(wert.trim());
  if (m) {
    const monat = MONATE.indexOf(m[2].toLowerCase());
    if (monat >= 0) return new Date(+m[3], monat, +m[1], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0).getTime();
  }
  const d = new Date(wert).getTime();
  return isNaN(d) ? 0 : d;
}

function Bild({ v, klasse = "lib-cv" }: { v?: Vorschau; klasse?: string }) {
  return (
    <span className={klasse}>
      <Kachel v={v} klasse="" />
    </span>
  );
}

function Avatar({ c, g = 20 }: { c?: Creator; g?: number }) {
  if (!c) return null;
  return (
    <span className="av" style={{ width: g, height: g, ...(c.profileImage ? {} : { background: c.avatarColor }) }}>
      {c.profileImage ? <img src={c.profileImage} alt="" /> : c.name.split(" ").map((w) => w[0]).join("").slice(0, 2)}
    </span>
  );
}

// "ruhig" (Emre 07.12.2026, Stil A): in der Liste nur Punkt und Text, ohne Schild.
function Status({ b, ruhig }: { b: { approvedAt?: string }; ruhig?: boolean }) {
  return (
    <span className={`${ruhig ? "lib-st-ruhig" : "lib-st"} ${b.approvedAt ? "ok" : "lief"}`}>
      <i />
      {b.approvedAt ? "Approved" : "To review"}
    </span>
  );
}

// Spalte "From": wer geschickt hat, nur der Name (Emre 07.12.2026: "edited for" weg). Sydney sieht nur der Sydney-Owner; fuer
// alle anderen steht dort neutral "Editing team". Im Block der Creatorin
// steht ihr Name schon oben, deshalb bei ihrer eigenen App-Lieferung nur
// "Her app".
function Absender({ b, zeigeSydney }: { b: Lieferung; zeigeSydney: boolean }) {
  if (b.von === "app") {
    return (
      <span className="lib-von" title="Her app">
        <span className="z app"><Smartphone size={13} /></span>
        <span><b>Her app</b></span>
      </span>
    );
  }
  if (b.von === "sydney") {
    return zeigeSydney ? (
      <span className="lib-von" title="Sydney">
        <span className="z syd">S</span>
        <span><b>Sydney</b></span>
      </span>
    ) : (
      <span className="lib-von" title="Editing team">
        <span className="z rf"><Film size={12} /></span>
        <span><b>Editing team</b></span>
      </span>
    );
  }
  return (
    <span className="lib-von" title="ReelForge">
      <span className="z rf"><img src="/rf-mark.png" alt="" /></span>
      <span><b>ReelForge</b></span>
    </span>
  );
}

// Derselbe Absender als reiner Name, fuer die Kennzahlen der Karte.
function vonName(b: Lieferung, zeigeSydney: boolean): string {
  if (b.von === "app") return "Her app";
  if (b.von === "sydney") return zeigeSydney ? "Sydney" : "Editing team";
  return "ReelForge";
}

export function LibraryPage({
  creators,
  collections,
  onRequestRegeneration,
  onToggleFavorite,
  onApprove,
  onUploadFinishedVideo,
  zeigeSydney = false,
  ladeBaum,
}: {
  creators: Creator[];
  collections: Collection[];
  onRequestRegeneration: (
    collectionId: string,
    submissionIndex: number,
    conceptId: string,
    reason: RegenerationReason,
    note: string
  ) => void;
  onToggleFavorite: (collectionId: string, submissionId: string, favorited: boolean) => void;
  onApprove: (collectionId: string, submissionId: string) => void;
  onUploadFinishedVideo: (collectionId: string, conceptId: string, file: File) => Promise<{ error: string | null }>;
  // Das Sydney-Schild sieht nur der Sydney-Owner (Emre, 06.12.2026).
  zeigeSydney?: boolean;
  // Nur fuer die lokale Vorschau mit Beispieldaten.
  ladeBaum?: (art: Art, submissionId: string) => Promise<Baum>;
}) {
  const [openSubmissionId, setOpenSubmissionId] = useState<string | null>(null);
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const [suche, setSuche] = useState("");
  const [creatorId, setCreatorId] = useState<string | "all">("all");
  const [status, setStatus] = useState<"all" | "approved" | "delivered">("all");
  const [sortierung, setSortierung] = useState<Sortierung>("newest");
  const [offen, setOffen] = useState<string | null>(null);
  const [menueId, setMenueId] = useState<string | null>(null);
  // Ist unter dem Knopf zu wenig Platz, klappt das Menue nach oben auf.
  const [menueHoch, setMenueHoch] = useState(false);
  // Fenster "alle Lieferungen" (wie bei Production), mit der Creatorin vorgewaehlt.
  const [fenster, setFenster] = useState<{ creatorId: string | "all" } | null>(null);
  const [gross, setGross] = useState(() => {
    try { return localStorage.getItem(MERKEN) === "1"; } catch { return false; }
  });
  function umklappen() {
    setMenueId(null);
    setGross((v) => {
      try { localStorage.setItem(MERKEN, v ? "0" : "1"); } catch { /* ohne Speicher eben nicht gemerkt */ }
      return !v;
    });
  }

  // Ein Druck irgendwo sonst schliesst die offenen Menues.
  useEffect(() => {
    if (!offen && !menueId) return;
    function beiDruck(e: PointerEvent) {
      if (!(e.target as HTMLElement).closest("[data-menue]")) {
        setOffen(null);
        setMenueId(null);
      }
    }
    function beiTaste(e: KeyboardEvent) {
      if (e.key === "Escape") { setOffen(null); setMenueId(null); }
    }
    document.addEventListener("pointerdown", beiDruck);
    document.addEventListener("keydown", beiTaste);
    return () => {
      document.removeEventListener("pointerdown", beiDruck);
      document.removeEventListener("keydown", beiTaste);
    };
  }, [offen, menueId]);

  const alle: Lieferung[] = useMemo(
    () =>
      collections.flatMap((c) =>
        c.submissions
          .filter((s) => s.status === "Finished")
          .map((s): Lieferung => {
            const konzepte = c.concepts.filter((k) => s.conceptIds.includes(k.video.id));
            const [datum, uhrzeit] = s.sentAt.split(" · ");
            return {
              submissionId: s.id,
              index: s.index,
              sentAt: s.sentAt,
              datum: datum ?? s.sentAt,
              uhrzeit: uhrzeit ?? "",
              deliveryUrl: s.deliveryUrl,
              collectionId: c.id,
              collectionName: c.name,
              conceptCount: s.conceptIds.length,
              previews: konzepte.map((k) => ({
                id: k.video.id,
                thumbnailUrl: k.video.thumbnailUrl,
                thumbGradient: k.video.thumbGradient ?? DEFAULT_THUMB_GRADIENT,
                duration: k.video.duration,
              })),
              creator: creators.find((cr) => cr.id === c.creatorId),
              favorited: s.favorited,
              approvedAt: s.approvedAt,
              von: "reelforge",
            };
          })
          .concat(
            // Fertige Uebergaben an Sydney. Dieselbe Zeilenform, damit sie
            // in derselben Liste stehen koennen -- nur mit SYD-Schild.
            (c.sydSubmissions ?? [])
              .filter((s) => s.status === "Finished")
              .map((s, i): Lieferung => {
                const konzepte = c.concepts.filter((k) => k.status !== "Rejected");
                const [datum, uhrzeit] = s.sentAt.split(" · ");
                return {
                  submissionId: s.id,
                  index: i + 1,
                  sentAt: s.sentAt,
                  datum: datum ?? s.sentAt,
                  uhrzeit: uhrzeit ?? "",
                  deliveryUrl: s.deliveryUrl,
                  collectionId: c.id,
                  collectionName: c.name,
                  conceptCount: konzepte.length,
                  previews: konzepte.map((k) => ({
                    id: k.video.id,
                    thumbnailUrl: k.video.thumbnailUrl,
                    thumbGradient: k.video.thumbGradient ?? DEFAULT_THUMB_GRADIENT,
                    duration: k.video.duration,
                  })),
                  creator: creators.find((cr) => cr.id === c.creatorId),
                  favorited: !!s.favorited,
                  approvedAt: s.approvedAt,
                  syd: true,
                  von: "sydney",
                };
              })
          )
      ),
    [collections, creators]
  );

  const sichtbar = useMemo(() => {
    const begriff = suche.trim().toLowerCase();
    const gefiltert = alle.filter((b) => {
      if (creatorId !== "all" && b.creator?.id !== creatorId) return false;
      if (status === "approved" && !b.approvedAt) return false;
      if (status === "delivered" && b.approvedAt) return false;
      if (!begriff) return true;
      return (
        b.collectionName.toLowerCase().includes(begriff) ||
        (b.creator?.name ?? "").toLowerCase().includes(begriff)
      );
    });
    return [...gefiltert].sort((a, b) => {
      if (sortierung === "assets") return b.conceptCount - a.conceptCount;
      const richtung = zeitpunkt(a.sentAt) - zeitpunkt(b.sentAt);
      return sortierung === "oldest" ? richtung : -richtung;
    });
  }, [alle, creatorId, status, suche, sortierung]);

  // Emre 07.12.2026: die Liste nach Creatorin geordnet, innerhalb der
  // Creatorin in der gewaehlten Sortierung (Newest: das Neueste oben, alles
  // andere rutscht nach unten). Die Creatorinnen selbst folgen der
  // Sortierung (wer die neueste Lieferung hat, steht oben). Sichtbar sind je
  // Creatorin hoechstens JE_CREATORIN, alle stehen im Fenster.
  const gruppen = useMemo(() => {
    const reihe: { schluessel: string; creator?: Creator; lieferungen: Lieferung[] }[] = [];
    for (const b of sichtbar) {
      const schluessel = b.creator?.id ?? "ohne";
      let g = reihe.find((x) => x.schluessel === schluessel);
      if (!g) { g = { schluessel, creator: b.creator, lieferungen: [] }; reihe.push(g); }
      g.lieferungen.push(b);
    }
    return reihe;
  }, [sichtbar]);
  const inReihe = gruppen.flatMap((g) => g.lieferungen.slice(0, JE_CREATORIN));

  const aktiv = sichtbar.find((b) => b.submissionId === gewaehlt) ?? inReihe[0];

  // Der Finished-View bleibt unveraendert die schreibgeschuetzte Ansicht
  // einer Charge -- nie der Collection-Editor.
  if (openSubmissionId) {
    const collection = collections.find((c) => c.submissions.some((s) => s.id === openSubmissionId));
    const submission = collection?.submissions.find((s) => s.id === openSubmissionId);
    if (collection && submission) {
      return (
        <LieferOrdner
          art="reelforge"
          collection={collection}
          submission={submission}
          creator={creators.find((cr) => cr.id === collection.creatorId)}
          onBack={() => setOpenSubmissionId(null)}
          onRequestRegeneration={(conceptId, reason, note) =>
            onRequestRegeneration(collection.id, submission.index, conceptId, reason, note)
          }
          onUploadFinishedVideo={(conceptId, file) => onUploadFinishedVideo(collection.id, conceptId, file)}
          onToggleFavorite={() => onToggleFavorite(collection.id, submission.id, !submission.favorited)}
          onApprove={() => onApprove(collection.id, submission.id)}
          ladeBaum={ladeBaum}
        />
      );
    }
    // Emre 07.12.2026: Lieferungen von Sydney liegen nicht bei den
    // ReelForge-Uebergaben, deshalb ging "Open" bei ihnen ins Leere. Jetzt
    // oeffnen sie in derselben Ansicht. Favorit und Freigabe speichern in der
    // Sydney-Tabelle; Nachbesserung und Hochladen gibt es fuer Sydney nicht.
    const sydLieferung = alle.find((b) => b.von === "sydney" && b.submissionId === openSubmissionId);
    const sydCollection = sydLieferung && collections.find((c) => c.id === sydLieferung.collectionId);
    if (sydLieferung && sydCollection) {
      const nurAnsehen: Submission = {
        id: sydLieferung.submissionId,
        index: sydLieferung.index,
        conceptIds: sydCollection.concepts.filter((k) => k.status !== "Rejected").map((k) => k.video.id),
        sentAt: sydLieferung.sentAt,
        status: "Finished",
        deliveryUrl: sydLieferung.deliveryUrl,
        favorited: sydLieferung.favorited,
        approvedAt: sydLieferung.approvedAt,
      };
      return (
        <LieferOrdner
          art="syd"
          collection={sydCollection}
          submission={nurAnsehen}
          creator={sydLieferung.creator}
          onBack={() => setOpenSubmissionId(null)}
          ladeBaum={ladeBaum}
          onToggleFavorite={() => onToggleFavorite(sydCollection.id, sydLieferung.submissionId, !sydLieferung.favorited)}
          onApprove={() => onApprove(sydCollection.id, sydLieferung.submissionId)}
        />
      );
    }
    setOpenSubmissionId(null);
  }

  const aktiverCreator = creators.find((c) => c.id === creatorId);
  const statusText = status === "all" ? "All" : status === "approved" ? "Approved" : "To review";
  const sortText = SORTIERUNGEN.find((x) => x.wert === sortierung)?.label ?? "Newest";
  const neuesteDrive = sichtbar.find((b) => b.deliveryUrl)?.deliveryUrl;

  // Drei-Punkte-Menue einer Lieferung -- dieselben drei Eintraege wie bisher.
  function menue(b: Lieferung, ort: string) {
    const id = `${ort}:${b.submissionId}`;
    const auf = menueId === id;
    return (
      <span className="lib-drei-ort" data-menue onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className={`lib-drei${auf ? " offen" : ""}`}
          aria-label="Delivery actions"
          aria-haspopup="menu"
          aria-expanded={auf}
          onClick={(e) => {
            setMenueHoch(window.innerHeight - e.currentTarget.getBoundingClientRect().bottom < 170);
            setMenueId(auf ? null : id);
          }}
        >
          <MoreVertical size={16} />
        </button>
        {auf && (
          <div className={`menue${menueHoch ? " hoch" : ""}`} role="menu">
            <button type="button" onClick={() => { setMenueId(null); onToggleFavorite(b.collectionId, b.submissionId, !b.favorited); }}>
              <Heart size={14} fill={b.favorited ? "currentColor" : "none"} className={b.favorited ? "herz" : ""} />
              {b.favorited ? "Remove favorite" : "Favorite"}
            </button>
            {!b.approvedAt && (
              <button type="button" onClick={() => { setMenueId(null); onApprove(b.collectionId, b.submissionId); }}>
                <CheckCircle2 size={14} />
                Approve delivery
              </button>
            )}
            <button type="button" onClick={() => { setMenueId(null); setOpenSubmissionId(b.submissionId); }}>
              <Play size={14} />
              Open delivery
            </button>
          </div>
        )}
      </span>
    );
  }

  function driveLink(b: Lieferung, klasse: string, children: React.ReactNode) {
    return (
      <a
        href={b.deliveryUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => { e.stopPropagation(); if (!b.deliveryUrl) e.preventDefault(); }}
        title={b.deliveryUrl ? "Open in Drive" : "No Drive folder for this delivery"}
        className={`${klasse}${b.deliveryUrl ? " da" : " aus"}`}
      >
        {children}
      </a>
    );
  }

  const syd = (b: Lieferung) => (zeigeSydney && b.syd ? <span className="lib-syd">SYD</span> : null);

  const waehle = (b: Lieferung) => { setGewaehlt(b.submissionId); setMenueId(null); };
  const perTaste = (b: Lieferung) => (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); waehle(b); }
  };

  return (
    <div className="rf-fam rf-prod rf-lib">
      <Auftritt className="sheet">
        <section className="hero">
          <div>
            <div className="kicker"><b>Library</b></div>
            <h1 className="title">Your content, organized.</h1>
            <p className="lede">Every delivered batch, searchable, grouped, and ready to review.</p>
          </div>
          {/* Oeffnet den Drive-Ordner der neuesten Lieferung -- die einzige
              Drive-Adresse, die es im Bestand gibt. */}
          <a
            href={neuesteDrive ?? undefined}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => { if (!neuesteDrive) e.preventDefault(); }}
            title={neuesteDrive ? "Open the newest delivery folder in Drive" : "No delivery folder yet"}
            className={`btn btn-gold${neuesteDrive ? "" : " aus"}`}
            style={{ textDecoration: "none" }}
          >
            <FolderOpen size={15} />
            Open Drive
          </a>
        </section>

        <div className="lib-leiste">
          {/* "Assets" (Einzelbild-Ansicht) gibt es noch nicht -- sichtbar,
              aber ohne Wirkung, wie bisher. */}
          <div className="seg">
            <button type="button" className="on">Deliveries</button>
            <button type="button" className="aus" title="Single-asset view isn't built yet">Assets</button>
          </div>

          <label className="such">
            <Search size={14} />
            <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Search deliveries, creators" />
          </label>

          <div className="wahl-ort" data-menue>
            <button type="button" className="wahl" onClick={() => setOffen(offen === "creator" ? null : "creator")} aria-haspopup="listbox" aria-expanded={offen === "creator"}>
              Creator <b>{aktiverCreator?.name ?? "All"}</b>
              <ChevronDown size={12} />
            </button>
            {offen === "creator" && (
              <div className="menue" role="listbox">
                <button type="button" className={creatorId === "all" ? "an" : ""} onClick={() => { setCreatorId("all"); setOffen(null); }}>All</button>
                {creators.map((c) => (
                  <button type="button" key={c.id} className={creatorId === c.id ? "an" : ""} onClick={() => { setCreatorId(c.id); setOffen(null); }}>
                    <Avatar c={c} g={18} />
                    {c.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Content type und Source: im Bestand gibt es weder Asset-Typen
              noch eine gespeicherte Quelle je Charge, nach der sich filtern
              liesse. Beide bleiben sichtbar, ohne etwas vorzutaeuschen. */}
          <span className="wahl aus" title="Asset types aren't tracked yet">Content type <b>All</b><ChevronDown size={12} /></span>
          <span className="wahl aus" title="Per-delivery source isn't tracked yet">Source <b>All</b><ChevronDown size={12} /></span>

          <div className="wahl-ort" data-menue>
            <button type="button" className="wahl" onClick={() => setOffen(offen === "status" ? null : "status")} aria-haspopup="listbox" aria-expanded={offen === "status"}>
              Status <b>{statusText}</b>
              <ChevronDown size={12} />
            </button>
            {offen === "status" && (
              <div className="menue" role="listbox" style={{ width: 170 }}>
                {(["all", "approved", "delivered"] as const).map((w) => (
                  <button type="button" key={w} className={status === w ? "an" : ""} onClick={() => { setStatus(w); setOffen(null); }}>
                    {w === "all" ? "All" : w === "approved" ? "Approved" : "To review"}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="wahl-ort" data-menue>
            <button type="button" className="wahl" onClick={() => setOffen(offen === "sort" ? null : "sort")} aria-haspopup="listbox" aria-expanded={offen === "sort"}>
              Sort <b>{sortText}</b>
              <ChevronDown size={12} />
            </button>
            {offen === "sort" && (
              <div className="menue" role="listbox" style={{ width: 170 }}>
                {SORTIERUNGEN.map((x) => (
                  <button type="button" key={x.wert} className={sortierung === x.wert ? "an" : ""} onClick={() => { setSortierung(x.wert); setOffen(null); }}>
                    {x.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <span className="lib-anzahl">
            {sichtbar.length} deliver{sichtbar.length === 1 ? "y" : "ies"}
          </span>
        </div>

        {sichtbar.length === 0 ? (
          <div className="nichts">
            <b>{alle.length === 0 ? "Nothing delivered yet" : "No deliveries match these filters"}</b>
            <p>{alle.length === 0 ? "Finished submissions show up here automatically." : "Try another creator, status or search."}</p>
          </div>
        ) : (
          <div className={`lib-raum${gross ? " gross" : ""}`}>
            {/* Links: die Lieferungen */}
            <div className="lib-liste">
              {gruppen.map((g) => {
                const zuPruefen = g.lieferungen.filter((b) => !b.approvedAt).length;
                return (
                  <div key={g.schluessel} className="lib-gruppe">
                    {/* Kopf der Creatorin */}
                    {/* Klick auf den Kopf: alle Lieferungen dieser Creatorin im Fenster. */}
                    <button type="button" className={`lib-ckopf${gross ? " klein" : ""}`} title={`All deliveries from ${g.creator?.name ?? "this creator"}`} onClick={() => setFenster({ creatorId: g.creator?.id ?? "all" })}>
                      <Avatar c={g.creator} g={gross ? 22 : 28} />
                      <span style={{ minWidth: 0 }}>
                        <b>{g.creator?.name ?? "Unknown creator"}</b>
                        {!gross && g.creator?.handle && <small>{g.creator.handle}</small>}
                      </span>
                      <span className="lib-zaehl">
                        {zuPruefen > 0 && <span className="lib-st-ruhig lief"><i />{zuPruefen} to review</span>}
                        {!gross && <span className="lib-zahl">{g.lieferungen.length} deliver{g.lieferungen.length === 1 ? "y" : "ies"}</span>}
                      </span>
                    </button>
                    {g.lieferungen.slice(0, JE_CREATORIN).map((b) => {
                      const an = aktiv?.submissionId === b.submissionId;
                      if (gross) {
                        return (
                          <div key={b.submissionId} className={`lib-k${an ? " an" : ""}`} role="button" tabIndex={0} aria-pressed={an} onClick={() => waehle(b)} onKeyDown={perTaste(b)}>
                            <Bild v={b.previews[0]} />
                            <span style={{ minWidth: 0 }}>
                              <b><span>{b.collectionName}</span>{syd(b)}</b>
                              <small>Batch {b.index}, {b.conceptCount} reel{b.conceptCount === 1 ? "" : "s"}</small>
                            </span>
                            <span className="r">
                              <Status b={b} ruhig />
                              <small>{b.datum}</small>
                            </span>
                          </div>
                        );
                      }
                      return (
                        <div key={b.submissionId} className={`lib-z${an ? " an" : ""}`} role="button" tabIndex={0} aria-pressed={an} onClick={() => waehle(b)} onKeyDown={perTaste(b)}>
                          <span className="lib-duo">
                            <Bild v={b.previews[0]} />
                            <Bild v={b.previews[1]} />
                          </span>
                          <span style={{ minWidth: 0 }}>
                            <span className="lib-tt">
                              <span>{b.collectionName}</span>
                              <small>Batch {b.index}</small>
                              {/* Heute liefert nur das Schnitt-Team, also immer fertige Reels.
                                  Mit der Creator-App kommt "Raw takes" dazu. */}
                              <span className="lib-art">Ready to post</span>
                            </span>
                            <span className="lib-wer">
                              <span className="grau">{b.conceptCount} reel{b.conceptCount === 1 ? "" : "s"}, {b.datum}</span>
                            </span>
                          </span>
                          <Absender b={b} zeigeSydney={zeigeSydney} />
                          <span className="lib-st-ort"><Status b={b} ruhig /></span>
                          <span className="lib-akt">
                            <button type="button" title="Open this delivery" onClick={(e) => { e.stopPropagation(); setOpenSubmissionId(b.submissionId); }}>
                              <Play size={15} />
                              Open
                            </button>
                            {driveLink(b, "", <><DriveGlyph size={15} />Drive</>)}
                            {/* Ein eigener Download aus dem Client OS heraus gibt es
                                noch nicht -- die Dateien liegen in Drive. */}
                            <span className="aus" title="Download runs through the Drive folder for now">
                              <Download size={15} />
                              Download
                            </span>
                          </span>
                          {menue(b, "zeile")}
                        </div>
                      );
                    })}
                    {g.lieferungen.length > JE_CREATORIN && (
                      <button type="button" className="lib-mehr" onClick={() => setFenster({ creatorId: g.creator?.id ?? "all" })}>
                        Show all {g.lieferungen.length}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Rechts: die gewaehlte Lieferung */}
            {aktiv && !gross && (
              <aside className={`lib-karte ${aktiv.approvedAt ? "ok" : "lief"}`} key={`k-${aktiv.submissionId}`}>
                <button type="button" className="lib-griff" onClick={umklappen} aria-label="Expand delivery" title="Expand">
                  <ChevronLeft size={13} strokeWidth={1.2} />
                </button>
                <div className="lib-vor">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <Bild key={i} v={aktiv.previews[i]} />
                  ))}
                </div>
                <div className="lib-kk">
                  <div style={{ minWidth: 0 }}>
                    <h2>{aktiv.collectionName}<small>Batch {aktiv.index}</small>{syd(aktiv)}</h2>
                    <div className="lib-person">
                      <Avatar c={aktiv.creator} g={22} />
                      {aktiv.creator?.name ?? "Unknown creator"}
                      {aktiv.creator?.handle && <span className="h">{aktiv.creator.handle}</span>}
                    </div>
                  </div>
                  <Status b={aktiv} />
                </div>
                <div className="lib-zahlen">
                  <div><small>Reels</small><b>{aktiv.conceptCount}</b></div>
                  <div><small>Delivered</small><b>{aktiv.datum}</b>{aktiv.uhrzeit && <i>{aktiv.uhrzeit}</i>}</div>
                  <div><small>From</small><b>{vonName(aktiv, zeigeSydney)}</b></div>
                  <div><small>Status</small><b>{aktiv.approvedAt ? "Approved" : "Delivered"}</b></div>
                </div>
                <div className="lib-knoepfe">
                  <button type="button" className="btn btn-gold voll" onClick={() => setOpenSubmissionId(aktiv.submissionId)}>
                    <Play size={15} />
                    Open delivery
                  </button>
                  {driveLink(aktiv, "btn btn-dark", <><DriveGlyph size={14} />Open in Drive</>)}
                  <span className="btn btn-dark aus" title="Download runs through the Drive folder for now">
                    <Download size={15} />
                    Download ZIP
                  </span>
                </div>
                <div className="lib-ab">
                  <div className="lib-ab-k">Recent assets</div>
                  <div className="lib-neu">
                    {aktiv.previews.slice(0, 5).map((v) => (
                      <button type="button" key={v.id} onClick={() => setOpenSubmissionId(aktiv.submissionId)} title="Open this delivery">
                        <Bild v={v} />
                        {v.duration && <span className="lib-dauer">{v.duration}</span>}
                      </button>
                    ))}
                  </div>
                </div>
              </aside>
            )}

            {aktiv && gross && (
              <section className={`lib-gk ${aktiv.approvedAt ? "ok" : "lief"}`} key={`g-${aktiv.submissionId}`}>
                <button type="button" className="lib-griff" onClick={umklappen} aria-label="Collapse delivery" title="Collapse">
                  <ChevronRight size={13} strokeWidth={1.2} />
                </button>
                <div className="lib-gk-kopf">
                  <div style={{ minWidth: 0 }}>
                    <h2>{aktiv.collectionName}<small>Batch {aktiv.index}</small><Status b={aktiv} />{syd(aktiv)}</h2>
                    <div className="lib-person">
                      <span><Avatar c={aktiv.creator} />{aktiv.creator?.name ?? "Unknown creator"}</span>
                      {aktiv.creator?.handle && <span className="h">{aktiv.creator.handle}</span>}
                      <Absender b={aktiv} zeigeSydney={zeigeSydney} />
                    </div>
                  </div>
                  <div className="lib-gk-kn">
                    <button type="button" className="btn btn-gold" onClick={() => setOpenSubmissionId(aktiv.submissionId)}>
                      <Play size={15} />
                      Open delivery
                    </button>
                    {driveLink(aktiv, "btn btn-dark", <><DriveGlyph size={14} />Drive</>)}
                    <span className="btn btn-dark aus" title="Download runs through the Drive folder for now">
                      <Download size={15} />
                      Download
                    </span>
                    {menue(aktiv, "karte")}
                  </div>
                </div>
                <div className="lib-zahlen">
                  <div><small>Reels</small><b>{aktiv.conceptCount}</b><i>in this delivery</i></div>
                  <div><small>Delivered</small><b>{aktiv.datum}</b>{aktiv.uhrzeit && <i>{aktiv.uhrzeit}</i>}</div>
                  <div><small>From</small><b>{vonName(aktiv, zeigeSydney)}</b></div>
                  <div>
                    <small>Status</small>
                    <b>{aktiv.approvedAt ? "Approved" : "Delivered"}</b>
                    <i>{aktiv.approvedAt ? `approved ${nurTag(aktiv.approvedAt)}` : "waiting for your approval"}</i>
                  </div>
                </div>
                <div className="lib-reels">
                  {aktiv.previews.map((v) => (
                    <button type="button" key={v.id} onClick={() => setOpenSubmissionId(aktiv.submissionId)} title="Open this delivery">
                      <Bild v={v} />
                      {v.duration && <span className="lib-dauer">{v.duration}</span>}
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </Auftritt>
      {fenster && (
        <LieferFenster
          alle={alle}
          creators={creators}
          creatorStart={fenster.creatorId}
          zeigeSydney={zeigeSydney}
          onWaehlen={(b) => { setGewaehlt(b.submissionId); setFenster(null); }}
          onSchliessen={() => setFenster(null)}
        />
      )}
    </div>
  );
}

// Fenster mit allen Lieferungen (Emre 07.12.2026), gebaut wie das Fenster
// "Productions" in Production: Reiter, Suche, Creatorin, sortierbare Tabelle.
// Ein Klick auf eine Zeile waehlt die Lieferung in der Library.
type FReiter = "alle" | "offen" | "frei";
const F_REITER: { k: FReiter; name: string; ton: string }[] = [
  { k: "alle", name: "All", ton: "grau" },
  { k: "offen", name: "To review", ton: "blau" },
  { k: "frei", name: "Approved", ton: "gruen" },
];
type FSpalte = { k: string; name: string; rechts?: boolean; wert: (b: Lieferung) => string | number };

function LieferFenster({
  alle,
  creators,
  creatorStart,
  zeigeSydney,
  onWaehlen,
  onSchliessen,
}: {
  alle: Lieferung[];
  creators: Creator[];
  creatorStart: string | "all";
  zeigeSydney: boolean;
  onWaehlen: (b: Lieferung) => void;
  onSchliessen: () => void;
}) {
  const [reiter, setReiter] = useState<FReiter>("alle");
  const [suche, setSuche] = useState("");
  const [creatorId, setCreatorId] = useState<string | "all">(creatorStart);
  const [menue, setMenue] = useState(false);
  const [sortierung, setSortierung] = useState({ k: "datum", ab: true });
  const werkRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (menue) setMenue(false);
      else onSchliessen();
    };
    const zu = (e: MouseEvent) => { if (menue && !werkRef.current?.contains(e.target as Node)) setMenue(false); };
    document.addEventListener("keydown", esc);
    document.addEventListener("mousedown", zu);
    return () => { document.removeEventListener("keydown", esc); document.removeEventListener("mousedown", zu); };
  }, [menue, onSchliessen]);

  const spalten: FSpalte[] = [
    { k: "titel", name: "Delivery", wert: (b) => b.collectionName.toLowerCase() },
    { k: "batch", name: "Batch", wert: (b) => b.index },
    { k: "reels", name: "Reels", rechts: true, wert: (b) => b.conceptCount },
    { k: "von", name: "From", wert: (b) => vonName(b, zeigeSydney) },
    { k: "datum", name: "Delivered", wert: (b) => zeitpunkt(b.sentAt) },
    { k: "status", name: "Status", wert: (b) => (b.approvedAt ? 1 : 0) },
  ];

  const gefiltert = useMemo(() => {
    const begriff = suche.trim().toLowerCase();
    return alle.filter((b) => {
      if (creatorId !== "all" && b.creator?.id !== creatorId) return false;
      if (!begriff) return true;
      return b.collectionName.toLowerCase().includes(begriff) || (b.creator?.name ?? "").toLowerCase().includes(begriff);
    });
  }, [alle, suche, creatorId]);

  const passt = (b: Lieferung, r: FReiter) => r === "alle" || (r === "frei" ? !!b.approvedAt : !b.approvedAt);
  const zeilen = useMemo(() => {
    const sp = spalten.find((s) => s.k === sortierung.k) ?? spalten[0];
    return gefiltert
      .filter((b) => passt(b, reiter))
      .sort((a, b) => {
        const x = sp.wert(a);
        const y = sp.wert(b);
        const v = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
        return sortierung.ab ? -v : v;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gefiltert, reiter, sortierung, zeigeSydney]);

  const aktiverCreator = creators.find((c) => c.id === creatorId);
  const titel = aktiverCreator ? `Deliveries from ${aktiverCreator.name}` : "All deliveries";

  return createPortal(
    <div className="rf-fam rf-prod rf-lib fenster-ebene" onMouseDown={(e) => { if (e.target === e.currentTarget) onSchliessen(); }}>
      <div className="fenster" role="dialog" aria-modal="true" aria-label={titel}>
        <div className="fk">
          <h2>{titel}</h2>
          <button type="button" className="zu" onClick={onSchliessen} aria-label="Close"><X size={16} /></button>
        </div>
        <div className="reiter" role="tablist">
          {F_REITER.map((r) => (
            <button key={r.k} type="button" role="tab" aria-selected={reiter === r.k} className={`ton-${r.ton}${reiter === r.k ? " an" : ""}`} onClick={() => setReiter(r.k)}>
              <span className="pk" />{r.name}<em>{gefiltert.filter((b) => passt(b, r.k)).length}</em>
            </button>
          ))}
        </div>
        <div className="werk" ref={werkRef}>
          <label className="such">
            <Search size={14} />
            <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Search deliveries" autoFocus />
          </label>
          <div className="wahl-ort">
            <button type="button" className="wahl" onClick={() => setMenue((m) => !m)} aria-expanded={menue}>
              {aktiverCreator && <Avatar c={aktiverCreator} g={20} />}
              {aktiverCreator?.name ?? "All creators"}
              <ChevronDown size={13} />
            </button>
            {menue && (
              <div className="menue">
                <button type="button" className={creatorId === "all" ? "an" : ""} onClick={() => { setCreatorId("all"); setMenue(false); }}>All creators</button>
                {creators.map((c) => (
                  <button type="button" key={c.id} className={creatorId === c.id ? "an" : ""} onClick={() => { setCreatorId(c.id); setMenue(false); }}>
                    <Avatar c={c} g={18} />{c.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="tab">
          {zeilen.length === 0 ? (
            <div className="tab-leer">{suche.trim() ? "No deliveries match this search." : reiter === "offen" ? "Nothing is waiting for your review." : reiter === "frei" ? "Nothing approved yet." : "Nothing delivered yet."}</div>
          ) : (
            <table>
              <thead>
                <tr>
                  {spalten.map((s) => {
                    const an = sortierung.k === s.k;
                    return (
                      <th key={s.k} className={`${s.rechts ? "r" : ""}${an ? " sort" : ""}`} aria-sort={an ? (sortierung.ab ? "descending" : "ascending") : undefined}>
                        <button type="button" onClick={() => setSortierung(an ? { k: s.k, ab: !sortierung.ab } : { k: s.k, ab: s.k === "datum" || s.k === "reels" })}>
                          {s.name}
                          {an && (sortierung.ab ? <ChevronDown size={12} /> : <ChevronUp size={12} />)}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {zeilen.map((b) => (
                  <tr key={b.submissionId} onClick={() => onWaehlen(b)} tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") onWaehlen(b); }}>
                    <td className="titel">
                      <span className="t">
                        <Bild v={b.previews[0]} klasse="lib-cv cover" />
                        {b.collectionName}
                        {!aktiverCreator && b.creator && <span className="grau" style={{ fontWeight: 400 }}>{b.creator.name}</span>}
                      </span>
                    </td>
                    <td>Batch {b.index}</td>
                    <td className="r">{b.conceptCount}</td>
                    <td><Absender b={b} zeigeSydney={zeigeSydney} /></td>
                    <td>{b.datum}</td>
                    <td><Status b={b} ruhig /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
