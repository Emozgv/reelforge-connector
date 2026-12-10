import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
// Gemeinsamer Baukasten zuerst, damit Production mit den anderen Seiten
// mitzieht (Emre 06.12.2026); production.css legt nur das Eigene darueber.
import "../../styles/familie.css";
import "./production.css";
import { Auftritt } from "../shared/v3";
import { ChevronDown, ChevronUp, Clock, Loader2, Search, X } from "../../lib/icons";
import type { Collection, CollectionConcept, Creator, ReelVideo } from "../../types";
import { DEFAULT_THUMB_GRADIENT } from "../../data/mockData";
import { ReelDetailModal } from "../hub/ReelDetailModal";
import { resolveReelVideo } from "../../lib/searchReels";
import { ALLE_ZEIT, ZeitraumProduktion, grenzenVon, prodZeitraumTitel, type ProdZeitraum } from "./ZeitraumProduktion";

// Production, Neubau 06.12.2026 nach Entwurf "E mit A" (Emres Wahl):
// links ein Posteingang in vier Gruppen, jede Zeile mit drei Etappen-
// Strichen wie bei den Collections; rechts alles zur gewaehlten
// Production. Die Seite liest nur -- sie aendert keine Daten.
//
// Bewusst weggelassen: "New production" (Emre: gesendet wird aus der
// Collection) und der Filter "All Sources" (gab es nie). Statt dessen der
// echte Umschalter ReelForge / Sydney.

type Stufe = "wartet" | "gesendet" | "produktion" | "geliefert" | "abgebrochen";

interface Zeile {
  id: string;
  ziel: "ReelForge" | "Sydney";
  stufe: Stufe;
  collectionId: string;
  titel: string;
  creator?: Creator;
  reels: { id: string; bild?: string; verlauf?: string; konzept: CollectionConcept }[];
  gesendet?: string; // Sendetag JJJJ-MM-TT
  fertig?: string; // Liefer- bzw. Absagetag
  erwartet?: string; // errechneter Liefertag
  schaetzung?: string; // ReelForges Text, falls keine Zahl darin steht
  frist?: string; // Deadline der Collection
  fixes: number;
  sortierung: string;
}

// ---------- Tage ----------
const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function alsDatum(tag: string): Date {
  const [j, m, t] = tag.slice(0, 10).split("-").map(Number);
  return new Date(j, m - 1, t);
}
function alsTag(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function heute(): Date {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
/** Ganze Tage von heute bis zum Tag (negativ = vorbei). */
function abstand(tag: string): number {
  return Math.round((alsDatum(tag).getTime() - heute().getTime()) / 86_400_000);
}
function kurz(tag: string): string {
  const d = alsDatum(tag);
  return `${MO[d.getMonth()]} ${d.getDate()}`;
}
function langTag(tag: string): string {
  const n = abstand(tag);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  return `${WT[alsDatum(tag).getDay()]}, ${kurz(tag)}`;
}
/** Emres Regel (06.12.2026): bis 7 Tage als Tage, alles darueber als Datum. */
function wann(tag: string): string {
  const n = abstand(tag);
  if (n < -1) return `${-n} days ago`;
  if (n === -1) return "yesterday";
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n <= 7) return `in ${n} days`;
  return `${WT[alsDatum(tag).getDay()]}, ${kurz(tag)}`;
}
/** Fakten-Zeile (Entwurf C, 06.12.2026): immer relativ, das Datum steht schon darueber. */
const tageText = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
function relativ(tag: string): string {
  const n = abstand(tag);
  if (n < -1) return `${-n} days ago`;
  if (n === -1) return "yesterday";
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  return `in ${n} days`;
}
/** Ganze Tage von a bis b. */
function zwischen(a: string, b: string): number {
  return Math.round((alsDatum(b).getTime() - alsDatum(a).getTime()) / 86_400_000);
}
/** "2 Days" / "1 week" ab dem Tag, an dem ReelForge es eingetragen hat. */
function erwartetAus(eta: string | undefined, ab: string | undefined): string | undefined {
  if (!eta || !ab) return undefined;
  const m = eta.match(/(\d+)\s*(day|days|tag|tage|week|weeks|woche|wochen)\b/i);
  if (!m) return undefined;
  const tage = Number(m[1]) * (/^w/i.test(m[2]) ? 7 : 1);
  const d = alsDatum(ab);
  d.setDate(d.getDate() + tage);
  return alsTag(d);
}

const laeuft = (z: Zeile) => z.stufe === "wartet" || z.stufe === "gesendet" || z.stufe === "produktion";
const istSpaet = (z: Zeile) => laeuft(z) && !!z.frist && abstand(z.frist) < 0;
const STUFE_ZAHL: Record<Stufe, number> = { gesendet: 1, wartet: 2, produktion: 2, geliefert: 3, abgebrochen: 0 };

// ---------- Bausteine ----------
function Av({ c, g = 22 }: { c: Creator; g?: number }) {
  return (
    <span className="av" style={{ width: g, height: g, fontSize: Math.round(g * 0.38), background: c.profileImage ? undefined : c.avatarColor }}>
      {c.profileImage ? <img src={c.profileImage} alt="" /> : c.name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
    </span>
  );
}
function Bild({ r }: { r?: Zeile["reels"][number] }) {
  return (
    <span className="cover">
      {r?.bild ? <img src={r.bild} alt="" loading="lazy" /> : <span style={{ background: r?.verlauf ?? DEFAULT_THUMB_GRADIENT }} />}
    </span>
  );
}
/** Liste (06.12.2026, Entwurf B): Statusfarbe, Statuswort und Datum einer Zeile. */
type Ton = "gruen" | "hell" | "rot" | "gold" | "grau";
function statusVon(z: Zeile): { ton: Ton; wort: string; datum: string } {
  const voll = (tag: string) => `${WT[alsDatum(tag).getDay()]}, ${kurz(tag)}`;
  const gesendet = z.gesendet ? (abstand(z.gesendet) === 0 ? "Sent today" : `Sent ${kurz(z.gesendet)}`) : "";
  const fertig = z.fertig ? kurz(z.fertig) : "";
  if (z.stufe === "geliefert") return { ton: "gruen", wort: "Delivered", datum: fertig };
  if (z.stufe === "abgebrochen") return { ton: "grau", wort: "Cancelled", datum: fertig };
  if (istSpaet(z)) return { ton: "rot", wort: `${tageText(-abstand(z.frist!))} late`, datum: `Due ${kurz(z.frist!)}` };
  if (z.stufe === "wartet") return { ton: "hell", wort: "Needs reply", datum: gesendet };
  if (z.stufe === "gesendet") return { ton: "gold", wort: "Waiting to be accepted", datum: gesendet };
  if (z.erwartet) return { ton: abstand(z.erwartet) < 0 ? "rot" : "gold", wort: `Expected ${wann(z.erwartet)}`, datum: voll(z.erwartet) };
  return { ton: "gold", wort: "In production", datum: z.schaetzung ? `Estimate ${z.schaetzung}` : gesendet };
}
export function ProductionPage({
  creators,
  collections,
  onOpenCollection,
  onOpenLibrary,
  zeigeSydney = false,
}: {
  creators: Creator[];
  collections: Collection[];
  onOpenCollection: (collectionId: string) => void;
  onOpenLibrary?: () => void;
  /** Sydney gibt es nur fuer Emre (06.12.2026): sonst kein Umschalter und kein Wort davon. */
  zeigeSydney?: boolean;
}) {
  const [creatorId, setCreatorId] = useState<string | "all">("all");
  const [menueOffen, setMenueOffen] = useState(false);
  const [ziel, setZiel] = useState<"all" | "ReelForge" | "Sydney">("all");
  const [suche, setSuche] = useState("");
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const [fenster, setFenster] = useState<Reiter | null>(null);
  const menueRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menueOffen) return;
    const zu = (e: MouseEvent) => { if (!menueRef.current?.contains(e.target as Node)) setMenueOffen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenueOffen(false); };
    document.addEventListener("mousedown", zu);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", zu); document.removeEventListener("keydown", esc); };
  }, [menueOffen]);

  const alle: Zeile[] = useMemo(() => {
    const liste: Zeile[] = [];
    for (const c of collections) {
      const creator = creators.find((cr) => cr.id === c.creatorId);
      const reelsAus = (ids?: string[]) =>
        c.concepts
          .filter((k) => (ids ? ids.includes(k.video.id) : k.status !== "Rejected"))
          .map((k) => ({ id: k.video.id, bild: k.video.thumbnailUrl, verlauf: k.video.thumbGradient, konzept: k }));
      for (const s of c.submissions) {
        const stufe: Stufe =
          s.status === "Check Inbox" ? "wartet" : s.status === "Sent" ? "gesendet" : s.status === "In Progress" ? "produktion" : s.status === "Finished" ? "geliefert" : "abgebrochen";
        const erwartet = erwartetAus(s.eta, s.etaSetOn ?? s.sentOn);
        liste.push({
          id: s.id,
          ziel: "ReelForge",
          stufe,
          collectionId: c.id,
          titel: c.name,
          creator,
          reels: reelsAus(s.conceptIds),
          gesendet: s.sentOn,
          fertig: s.finishedOn ?? (stufe === "abgebrochen" ? s.sentOn : undefined),
          erwartet,
          schaetzung: !erwartet && s.eta ? s.eta : undefined,
          frist: c.deadline,
          fixes: c.regenerationRequests.filter((r) => r.submissionId === s.id).length,
          sortierung: s.sentOn ?? s.sentAt,
        });
      }
      for (const s of c.sydSubmissions ?? []) {
        const stufe: Stufe = s.status === "Finished" ? "geliefert" : s.status === "Cancelled" ? "abgebrochen" : s.status === "Sent" ? "gesendet" : "produktion";
        liste.push({
          id: s.id,
          ziel: "Sydney",
          stufe,
          collectionId: c.id,
          titel: c.name,
          creator,
          reels: reelsAus(),
          gesendet: s.sentOn,
          fertig: s.finishedOn ?? (stufe === "abgebrochen" ? s.sentOn : undefined),
          frist: c.deadline,
          fixes: 0,
          sortierung: s.sentAtIso ?? s.sentOn ?? s.sentAt,
        });
      }
    }
    return liste.sort((a, b) => b.sortierung.localeCompare(a.sortierung));
  }, [collections, creators]);

  const gefiltert = useMemo(() => {
    const begriff = suche.trim().toLowerCase();
    return alle.filter((z) => {
      if (creatorId !== "all" && z.creator?.id !== creatorId) return false;
      if (ziel !== "all" && z.ziel !== ziel) return false;
      if (!begriff) return true;
      return z.titel.toLowerCase().includes(begriff) || (z.creator?.name ?? "").toLowerCase().includes(begriff);
    });
  }, [alle, creatorId, ziel, suche]);

  const wartet = gefiltert.filter((z) => z.stufe === "wartet");
  // Unterwegs: was verspaetet ist zuerst, dann der Rest wie gesendet.
  const unterwegs = gefiltert.filter((z) => z.stufe === "gesendet" || z.stufe === "produktion").sort((a, b) => Number(istSpaet(b)) - Number(istSpaet(a)));
  const geliefert = gefiltert.filter((z) => z.stufe === "geliefert").sort((a, b) => (b.fertig ?? "").localeCompare(a.fertig ?? ""));
  const abgebrochen = gefiltert.filter((z) => z.stufe === "abgebrochen").sort((a, b) => (b.fertig ?? "").localeCompare(a.fertig ?? ""));

  const reihenfolge = [...wartet, ...unterwegs, ...geliefert, ...abgebrochen];
  const sel = reihenfolge.find((z) => z.id === gewaehlt) ?? reihenfolge[0];

  const aktiverCreator = creators.find((c) => c.id === creatorId);

  const liste = (z: Zeile) => {
    const st = statusVon(z);
    return (
      <button
        key={z.id}
        type="button"
        className={`zeile ton-${st.ton}${z === sel ? " an" : ""}${z.stufe === "abgebrochen" ? " aus" : ""}`}
        onClick={() => setGewaehlt(z.id)}
      >
        <Bild r={z.reels[0]} />
        <span className="was">
          <b>{z.titel}</b>
          <small>{z.creator?.name ?? "No creator"}<em>{z.ziel}</em></small>
        </span>
        <span className="wo"><small className="st">{st.wort}</small><small>{st.datum}</small></span>
      </button>
    );
  };
  const kopf = (name: string, zahl: number, r: Reiter) => (
    <h3><button type="button" onClick={() => setFenster(r)} title={`Open all ${name.toLowerCase()}`}><span className="pk" />{name}<em>{zahl}</em></button></h3>
  );
  // Aus dem Fenster gewaehlt: liegt die Production ausserhalb der Seitenfilter,
  // werden diese zurueckgesetzt, damit rechts wirklich sie erscheint.
  function ausFenster(z: Zeile) {
    if (!gefiltert.some((g) => g.id === z.id)) { setCreatorId("all"); setZiel("all"); setSuche(""); }
    setGewaehlt(z.id);
    setFenster(null);
  }

  return (
    <div className="rf-fam rf-prod">
      <Auftritt className="sheet">
        <section className="hero">
          <div>
            <div className="kicker"><b>Production</b></div>
            <h1 className="title">Track every production.</h1>
            <p className="lede">Follow each collection from the moment you send it until it's delivered.</p>
          </div>
        </section>

        {alle.length === 0 ? (
          <div className="nichts">
            <b>Nothing sent yet</b>
            <p>{zeigeSydney ? "Send a collection to ReelForge or Sydney and you can follow it here." : "Send a collection to ReelForge and you can follow it here."}</p>
          </div>
        ) : (
          <>
            <div className="leiste">
              <div className="wahl-ort" ref={menueRef}>
                <button type="button" className="wahl" onClick={() => setMenueOffen((v) => !v)} aria-haspopup="listbox" aria-expanded={menueOffen}>
                  <span className="stapel">
                    {aktiverCreator ? <Av c={aktiverCreator} g={20} /> : creators.slice(0, 3).map((c) => <Av key={c.id} c={c} g={20} />)}
                  </span>
                  {aktiverCreator?.name ?? "All creators"}
                  <ChevronDown size={13} />
                </button>
                {menueOffen && (
                  <div className="menue" role="listbox">
                    <button type="button" className={creatorId === "all" ? "an" : ""} onClick={() => { setCreatorId("all"); setMenueOffen(false); }}>All creators</button>
                    {creators.map((c) => (
                      <button type="button" key={c.id} className={creatorId === c.id ? "an" : ""} onClick={() => { setCreatorId(c.id); setMenueOffen(false); }}>
                        <Av c={c} g={18} />{c.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {zeigeSydney && <div className="seg">
                {(["all", "ReelForge", "Sydney"] as const).map((w) => (
                  <button type="button" key={w} className={ziel === w ? "on" : ""} onClick={() => setZiel(w)}>{w === "all" ? "All" : w}</button>
                ))}
              </div>}
              <label className="such">
                <Search size={14} />
                <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Search productions" />
              </label>
            </div>

            <div className="post">
              <div className="post-liste">
                {/* Production (06.12.2026): alle vier Gruppen stehen immer da, leere bleiben zugeklappt mit 0 */}
                <div className={`gruppe ton-hell${wartet.length ? "" : " zu"}`}>
                  {kopf("Waiting on response", wartet.length, "wartet")}
                  {wartet.map(liste)}
                </div>
                <div className={`gruppe ton-gold${unterwegs.length ? "" : " zu"}`}>
                  {kopf("In progress", unterwegs.length, "lauf")}
                  {unterwegs.map(liste)}
                </div>
                <div className={`gruppe ton-gruen${geliefert.length ? "" : " zu"}`}>
                  {kopf("Delivered", geliefert.length, "fertig")}
                  {geliefert.slice(0, 5).map(liste)}
                  {geliefert.length > 5 && <button type="button" className="mehr" onClick={() => setFenster("fertig")}>Show all</button>}
                </div>
                <div className={`gruppe ton-grau${abgebrochen.length ? "" : " zu"}`}>
                  {kopf("Cancelled", abgebrochen.length, "weg")}
                  {abgebrochen.slice(0, 3).map(liste)}
                  {abgebrochen.length > 3 && <button type="button" className="mehr" onClick={() => setFenster("weg")}>Show all</button>}
                </div>
                {reihenfolge.length === 0 && <div className="leer">Nothing matches this filter.</div>}
              </div>
              {sel ? <Detail z={sel} onOpenCollection={onOpenCollection} onOpenLibrary={onOpenLibrary} /> : <div className="detail detail-leer"><div><b>Nothing selected</b>Pick a production on the left.</div></div>}
            </div>
          </>
        )}
      </Auftritt>
      {fenster && (
        <ProduktionsFenster
          alle={alle}
          creators={creators}
          start={fenster}
          creatorStart={creatorId}
          zielStart={ziel}
          sucheStart={suche}
          zeigeSydney={zeigeSydney}
          onWaehlen={ausFenster}
          onSchliessen={() => setFenster(null)}
        />
      )}
    </div>
  );
}

function Detail({ z, onOpenCollection, onOpenLibrary }: { z: Zeile; onOpenCollection: (id: string) => void; onOpenLibrary?: () => void }) {
  // Ein Klick auf ein Reel oeffnet dasselbe Fenster wie in den Collections
  // -- hier mit festem, grauem Briefing (Emre 06.12.2026). Das Video wird
  // genauso geholt wie dort: erst die eigene Kopie, sonst beim Anbieter.
  const [offen, setOffen] = useState<number | null>(null);
  const [video, setVideo] = useState<ReelVideo | null>(null);
  const [laedt, setLaedt] = useState(false);
  const anfrage = useRef<string | null>(null);

  async function oeffnen(i: number) {
    const k = z.reels[i]?.konzept;
    if (!k) return;
    anfrage.current = k.video.id;
    setOffen(i);
    setVideo(null);
    if (k.video.previewVideoUrl) {
      setVideo({ ...k.video, videoUrl: k.video.previewVideoUrl, saved: true, used: k.status === "Used" });
      return;
    }
    setLaedt(true);
    const { results, error } = await resolveReelVideo(k.video.platform, k.video.sourceUrl);
    if (anfrage.current !== k.video.id) return;
    setLaedt(false);
    if (error || results.length === 0) {
      setVideo({ ...k.video, videoUrl: undefined, saved: true, used: k.status === "Used" });
      return;
    }
    setVideo({ ...results[0], id: k.video.id, thumbnailUrl: k.video.thumbnailUrl ?? results[0].thumbnailUrl, thumbGradient: k.video.thumbGradient, saved: true, used: k.status === "Used" });
  }
  function schliessen() {
    anfrage.current = null;
    setOffen(null);
    setVideo(null);
    setLaedt(false);
  }
  // Andere Production gewaehlt: ein offenes Reel-Fenster schliesst sich.
  useEffect(() => { schliessen(); }, [z.id]);
  useEffect(() => {
    if (offen === null || video) return;
    const taste = (e: KeyboardEvent) => { if (e.key === "Escape") schliessen(); };
    window.addEventListener("keydown", taste);
    return () => window.removeEventListener("keydown", taste);
  }, [offen, video]);

  const spaet = istSpaet(z);
  const n = STUFE_ZAHL[z.stufe];
  const erwartetSpaet = !!z.erwartet && abstand(z.erwartet) < 0 && laeuft(z);
  const fristText =
    !z.frist ? "no deadline set" :
    z.stufe === "geliefert" && z.fertig ? (zwischen(z.frist, z.fertig) <= 0 ? "delivered on time" : `delivered ${tageText(zwischen(z.frist, z.fertig))} late`) :
    spaet ? `${tageText(-abstand(z.frist))} overdue` :
    relativ(z.frist);
  const lieferText =
    z.stufe === "geliefert" ? (z.fertig ? kurz(z.fertig) : "") :
    z.erwartet ? `Expected ${langTag(z.erwartet)}` :
    z.schaetzung ? `Estimate ${z.schaetzung}` :
    z.frist ? `Deadline ${kurz(z.frist)}` : "";
  const stufen = [
    { t: "Sent", d: z.gesendet ? kurz(z.gesendet) : "", an: n >= 1 },
    { t: z.stufe === "wartet" ? "Waiting on response" : "In production", d: z.stufe === "wartet" || z.stufe === "produktion" ? "Now" : "", an: n >= 2, wartet: z.stufe === "wartet" },
    { t: z.stufe === "abgebrochen" ? "Cancelled" : "Delivered", d: z.stufe === "abgebrochen" ? (z.fertig ? kurz(z.fertig) : "") : lieferText, an: n >= 3 },
  ];
  const fix = z.fixes > 0 ? ` ${z.fixes} ${z.fixes === 1 ? "fix" : "fixes"} requested.` : "";
  const meldung =
    z.stufe === "wartet" ? "Your reply is needed. Check your inbox to keep this production moving." :
    spaet ? `The deadline was ${langTag(z.frist!)}. This production is ${-abstand(z.frist!)} ${abstand(z.frist!) === -1 ? "day" : "days"} late.` :
    z.stufe === "gesendet" ? `Sent ${z.gesendet ? wann(z.gesendet) : ""}. Waiting for ${z.ziel} to accept it.` :
    z.stufe === "produktion" ? (z.erwartet ? (abstand(z.erwartet) < 0 ? `${z.ziel} expected to deliver ${wann(z.erwartet)}. Not delivered yet.` : `${z.ziel} is producing your reels. Expected ${wann(z.erwartet)}.`) : z.schaetzung ? `${z.ziel} is producing your reels. Their estimate: ${z.schaetzung}.` : `${z.ziel} is producing your reels.`) :
    z.stufe === "geliefert" ? `Delivered${z.fertig ? ` ${langTag(z.fertig).replace(/^Today$/, "today").replace(/^Yesterday$/, "yesterday")}` : ""}. Find the finished reels in your Library.${fix}` :
    `Cancelled${z.fertig ? ` ${kurz(z.fertig)}` : ""}.`;
  // Kopf "C mit E" (06.12.2026): Statusfarbe fuer Schimmer, Pille und Bahn.
  const ton =
    z.stufe === "geliefert" ? "gruen" :
    z.stufe === "abgebrochen" ? "grau" :
    spaet || erwartetSpaet ? "rot" :
    z.stufe === "wartet" ? "hell" : "gold";
  const pille =
    z.stufe === "geliefert" ? "Delivered" :
    z.stufe === "abgebrochen" ? "Cancelled" :
    spaet ? `${tageText(-abstand(z.frist!))} late` :
    erwartetSpaet ? "Overdue" :
    z.stufe === "wartet" ? "Needs reply" :
    z.stufe === "gesendet" ? "Waiting to be accepted" : "In production";
  const fuell = z.stufe === "geliefert" ? 100 : z.stufe === "abgebrochen" ? 0 : n >= 2 ? 50 : 16;

  return (
    <div className="detail">
      <div className={`kopfband ${ton}`}>
        <div className="dk">
          <Bild r={z.reels[0]} />
          <div style={{ minWidth: 0 }}>
            <div className="titel"><h2>{z.titel}</h2><span className="pille"><i />{pille}</span></div>
            <div className="unter">
              {/* Ohne Trenner, nur Abstand wie bei Apple (Emre 06.12.2026) */}
              {z.creator && <span className="wer"><Av c={z.creator} g={20} />{z.creator.name}</span>}
              <span className={`ziel${z.ziel === "Sydney" ? " syd" : ""}`}>{z.ziel}</span>
              <span>{z.reels.length} {z.reels.length === 1 ? "reel" : "reels"}</span>
            </div>
          </div>
          <div className="knoepfe">
            {z.stufe === "geliefert" && onOpenLibrary && <button type="button" className="btn btn-gold" onClick={onOpenLibrary}>Open in Library</button>}
            <button type="button" className="btn btn-dark" onClick={() => onOpenCollection(z.collectionId)}>Open collection</button>
          </div>
        </div>

        <div className="satz">{meldung}</div>

        <div className="bahn"><span style={{ width: `${fuell}%` }} /></div>
        <div className="marken">
          {stufen.map((s, i) => (
            <div key={s.t} className={i === 0 ? "" : i === 1 ? (!s.an ? "aus" : s.d === "Now" ? "jetzt" : "") : (z.stufe === "geliefert" || z.stufe === "abgebrochen" ? "" : "aus")}>
              <b>{s.t}</b><small>{s.d || "\u00a0"}</small>
            </div>
          ))}
        </div>
      </div>

      <div className="fakten">
        <div><small>Reels</small><b>{z.reels.length}</b><i>in this production</i></div>
        <div><small>Sent</small><b>{z.gesendet ? langTag(z.gesendet) : "Unknown"}</b><i>{z.gesendet ? relativ(z.gesendet) : "\u00a0"}</i></div>
        {z.stufe === "geliefert"
          ? <div><small>Delivered</small><b>{z.fertig ? langTag(z.fertig) : "Yes"}</b>{z.fertig && z.gesendet ? <i className="gruen">{zwischen(z.gesendet, z.fertig) <= 0 ? "same day" : `took ${tageText(zwischen(z.gesendet, z.fertig))}`}</i> : <i>{"\u00a0"}</i>}</div>
          : <div><small>Expected</small><b className={erwartetSpaet ? "spaet" : ""}>{z.erwartet ? langTag(z.erwartet) : z.schaetzung ?? "Not set yet"}</b><i className={erwartetSpaet ? "spaet" : ""}>{z.erwartet && z.stufe !== "abgebrochen" ? (erwartetSpaet ? `${tageText(-abstand(z.erwartet))} late` : relativ(z.erwartet)) : "\u00a0"}</i></div>}
        <div><small>Deadline</small><b className={spaet ? "spaet" : ""}>{z.frist ? langTag(z.frist) : "None"}</b><i className={spaet ? "spaet" : ""}>{fristText}</i></div>
      </div>

      <div className="reels-kopf"><h3>Reels in this production</h3></div>
      <div className="reels">
        {z.reels.map((r, i) => (
          <button type="button" key={r.id} className="reel" onClick={() => void oeffnen(i)} aria-label="Open reel">
            <Bild r={r} />
          </button>
        ))}
      </div>

      {offen !== null && !video && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-[3px] animate-fade-in" onClick={schliessen}>
          <div className="rounded-2xl bg-[#141416] border border-white/[0.09] shadow-2xl px-6 py-5 text-center max-w-xs">
            {laedt && <Loader2 size={18} className="mx-auto animate-spin text-neutral-400" />}
            <p className="mt-2.5 text-[12.5px] text-neutral-400">Loading video…</p>
          </div>
        </div>
      )}
      <ReelDetailModal
        video={video}
        open={!!video}
        creator={z.creator}
        onClose={schliessen}
        notizen
        briefingNurLesen
        onPrev={() => { if (offen !== null && offen > 0) void oeffnen(offen - 1); }}
        onNext={() => { if (offen !== null && offen < z.reels.length - 1) void oeffnen(offen + 1); }}
        hasPrev={offen !== null && offen > 0}
        hasNext={offen !== null && offen < z.reels.length - 1}
      />
    </div>
  );
}

// ---------- Gruppen-Fenster (Entwurf D, Emre 06.12.2026) ----------
// Oeffnet ueber "Show all" oder einen Klick auf eine Gruppen-Ueberschrift.
// Ein Fenster mit vier Reitern, eigenen Filtern und sortierbarer Tabelle,
// ohne Fusszeile (Emre 06.12.2026: einfach weglassen). Ein Klick auf eine Zeile schliesst
// das Fenster und zeigt die Production rechts in der Seite.
type Reiter = "wartet" | "lauf" | "fertig" | "weg";
const REITER: { k: Reiter; name: string; ton: Ton }[] = [
  { k: "wartet", name: "Waiting on response", ton: "hell" },
  { k: "lauf", name: "In progress", ton: "gold" },
  { k: "fertig", name: "Delivered", ton: "gruen" },
  { k: "weg", name: "Cancelled", ton: "grau" },
];
const reiterVon = (z: Zeile): Reiter =>
  z.stufe === "wartet" ? "wartet" : z.stufe === "geliefert" ? "fertig" : z.stufe === "abgebrochen" ? "weg" : "lauf";
const gross = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

type Spalte = {
  k: string;
  name: string;
  rechts?: boolean;
  wert: (z: Zeile) => string | number | undefined;
  zelle: (z: Zeile) => React.ReactNode;
};

function fristZelle(z: Zeile) {
  if (!z.frist) return <span className="grau">No deadline</span>;
  return istSpaet(z) ? <span className="spaet">{kurz(z.frist)}</span> : kurz(z.frist);
}
function puenktlich(z: Zeile): boolean | undefined {
  if (!z.frist || !z.fertig) return undefined;
  return z.fertig <= z.frist;
}

const SP_TITEL: Spalte = {
  k: "titel",
  name: "Production",
  wert: (z) => z.titel.toLowerCase(),
  zelle: (z) => <span className="t"><Bild r={z.reels[0]} />{z.titel}</span>,
};
const SP_CREATOR: Spalte = {
  k: "creator",
  name: "Creator",
  wert: (z) => z.creator?.name.toLowerCase(),
  zelle: (z) => (z.creator ? <span className="wer"><Av c={z.creator} g={20} />{z.creator.name}</span> : <span className="grau">No creator</span>),
};
const SP_ZIEL: Spalte = {
  k: "ziel",
  name: "Sent to",
  wert: (z) => z.ziel,
  zelle: (z) => <span className={z.ziel === "Sydney" ? "syd" : ""}>{z.ziel}</span>,
};
const SP_REELS: Spalte = { k: "reels", name: "Reels", rechts: true, wert: (z) => z.reels.length, zelle: (z) => z.reels.length };
const SP_GESENDET: Spalte = { k: "gesendet", name: "Sent", wert: (z) => z.gesendet, zelle: (z) => (z.gesendet ? kurz(z.gesendet) : <span className="grau">Not sent</span>) };
const SP_FRIST: Spalte = { k: "frist", name: "Deadline", wert: (z) => z.frist, zelle: fristZelle };

const SPALTEN: Record<Reiter, Spalte[]> = {
  wartet: [SP_TITEL, SP_CREATOR, SP_ZIEL, SP_REELS, SP_GESENDET, SP_FRIST],
  lauf: [
    SP_TITEL, SP_CREATOR, SP_ZIEL, SP_REELS,
    {
      k: "status",
      name: "Status",
      wert: (z) => statusVon(z).wort,
      zelle: (z) => { const s = statusVon(z); return <span className={`st ton-${s.ton}`}>{s.wort}</span>; },
    },
    SP_GESENDET,
    {
      k: "erwartet",
      name: "Expected",
      wert: (z) => z.erwartet,
      zelle: (z) =>
        z.erwartet ? <span className={abstand(z.erwartet) < 0 ? "spaet" : "hell"}>{gross(wann(z.erwartet))}</span>
          : z.schaetzung ? `Estimate ${z.schaetzung}`
          : <span className="grau">Not set yet</span>,
    },
    SP_FRIST,
  ],
  fertig: [
    SP_TITEL, SP_CREATOR, SP_ZIEL, SP_REELS, SP_GESENDET,
    { k: "fertig", name: "Delivered", wert: (z) => z.fertig, zelle: (z) => (z.fertig ? <span className="hell">{kurz(z.fertig)}</span> : "") },
    {
      k: "dauer",
      name: "Took",
      wert: (z) => (z.gesendet && z.fertig ? zwischen(z.gesendet, z.fertig) : undefined),
      zelle: (z) => {
        if (!z.gesendet || !z.fertig) return "";
        const n = zwischen(z.gesendet, z.fertig);
        return n <= 0 ? "Same day" : tageText(n);
      },
    },
    {
      k: "frist",
      name: "Deadline",
      wert: (z) => (z.frist && z.fertig ? zwischen(z.frist, z.fertig) : undefined),
      zelle: (z) => {
        const ok = puenktlich(z);
        if (ok === undefined) return <span className="grau">No deadline</span>;
        return ok ? <span className="ok">On time</span> : <span className="spaet">{tageText(zwischen(z.frist!, z.fertig!))} late</span>;
      },
    },
  ],
  weg: [
    SP_TITEL, SP_CREATOR, SP_ZIEL, SP_REELS, SP_GESENDET,
    { k: "fertig", name: "Cancelled", wert: (z) => z.fertig, zelle: (z) => (z.fertig ? <span className="hell">{kurz(z.fertig)}</span> : "") },
    {
      k: "nach",
      name: "When",
      wert: (z) => (z.gesendet && z.fertig ? zwischen(z.gesendet, z.fertig) : undefined),
      zelle: (z) => {
        if (!z.gesendet || !z.fertig) return "";
        const n = zwischen(z.gesendet, z.fertig);
        return n <= 0 ? "Same day as sending" : `${tageText(n)} after sending`;
      },
    },
  ],
};
// Grundsortierung je Reiter: worauf man in dieser Gruppe zuerst schaut.
const START: Record<Reiter, { k: string; ab: boolean }> = {
  wartet: { k: "gesendet", ab: true },
  lauf: { k: "frist", ab: false },
  fertig: { k: "fertig", ab: true },
  weg: { k: "fertig", ab: true },
};

function ProduktionsFenster({
  alle,
  creators,
  start,
  creatorStart,
  zielStart,
  sucheStart,
  zeigeSydney,
  onWaehlen,
  onSchliessen,
}: {
  alle: Zeile[];
  creators: Creator[];
  start: Reiter;
  creatorStart: string | "all";
  zielStart: "all" | "ReelForge" | "Sydney";
  sucheStart: string;
  zeigeSydney: boolean;
  onWaehlen: (z: Zeile) => void;
  onSchliessen: () => void;
}) {
  const [reiter, setReiter] = useState<Reiter>(start);
  const [suche, setSuche] = useState(sucheStart);
  const [creatorId, setCreatorId] = useState<string | "all">(creatorStart);
  const [ziel, setZiel] = useState<"all" | "ReelForge" | "Sydney">(zielStart);
  const [zeit, setZeit] = useState<ProdZeitraum>(ALLE_ZEIT);
  const [menue, setMenue] = useState<"creator" | null>(null);
  // Zeitraum-Auswahl wie im Calendar (06.12.2026): eigenes Feld am Knopf.
  const [zeitAnker, setZeitAnker] = useState<DOMRect | null>(null);
  const [sortierung, setSortierung] = useState(START[start]);
  const werkRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (zeitAnker) setZeitAnker(null);
      else if (menue) setMenue(null);
      else onSchliessen();
    };
    const zu = (e: MouseEvent) => { if (menue && !werkRef.current?.contains(e.target as Node)) setMenue(null); };
    document.addEventListener("keydown", esc);
    document.addEventListener("mousedown", zu);
    return () => { document.removeEventListener("keydown", esc); document.removeEventListener("mousedown", zu); };
  }, [menue, zeitAnker, onSchliessen]);

  function reiterWechseln(r: Reiter) {
    setReiter(r);
    setSortierung(START[r]);
  }

  // Alle Filter ausser dem Reiter: daraus kommen auch die Zahlen an den Reitern.
  const gefiltert = useMemo(() => {
    const begriff = suche.trim().toLowerCase();
    const { von, bis } = grenzenVon(zeit);
    return alle.filter((z) => {
      if (creatorId !== "all" && z.creator?.id !== creatorId) return false;
      if (ziel !== "all" && z.ziel !== ziel) return false;
      if (von || bis) {
        const tag = z.stufe === "geliefert" || z.stufe === "abgebrochen" ? z.fertig : z.gesendet;
        if (!tag || (von && tag < von) || (bis && tag > bis)) return false;
      }
      if (!begriff) return true;
      return z.titel.toLowerCase().includes(begriff) || (z.creator?.name ?? "").toLowerCase().includes(begriff);
    });
  }, [alle, suche, creatorId, ziel, zeit]);

  const spalten = SPALTEN[reiter];
  const zeilen = useMemo(() => {
    const sp = spalten.find((s) => s.k === sortierung.k) ?? spalten[0];
    return gefiltert
      .filter((z) => reiterVon(z) === reiter)
      .sort((a, b) => {
        const x = sp.wert(a);
        const y = sp.wert(b);
        // Leere Felder stehen immer unten, egal in welche Richtung sortiert wird.
        if (x === undefined || x === "") return y === undefined || y === "" ? 0 : 1;
        if (y === undefined || y === "") return -1;
        const v = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
        return sortierung.ab ? -v : v;
      });
  }, [gefiltert, reiter, spalten, sortierung]);

  const zahl = (r: Reiter) => gefiltert.filter((z) => reiterVon(z) === r).length;
  const aktiverCreator = creators.find((c) => c.id === creatorId);

  const leer = reiter === "wartet" ? "Nothing is waiting on your reply." : reiter === "lauf" ? "Nothing is in progress right now." : reiter === "fertig" ? "Nothing delivered yet." : "Nothing was cancelled.";
  const filterAn = suche.trim() !== "" || creatorId !== "all" || ziel !== "all" || zeit.wahl !== "alle";

  return createPortal(
    <div className="rf-fam rf-prod fenster-ebene" onMouseDown={(e) => { if (e.target === e.currentTarget) onSchliessen(); }}>
      <div className="fenster" role="dialog" aria-modal="true" aria-label="Productions">
        <div className="fk">
          <h2>Productions</h2>
          <button type="button" className="zu" onClick={onSchliessen} aria-label="Close"><X size={16} /></button>
        </div>
        <div className="reiter" role="tablist">
          {REITER.map((r) => (
            <button key={r.k} type="button" role="tab" aria-selected={reiter === r.k} className={`ton-${r.ton}${reiter === r.k ? " an" : ""}`} onClick={() => reiterWechseln(r.k)}>
              <span className="pk" />{r.name}<em>{zahl(r.k)}</em>
            </button>
          ))}
        </div>
        <div className="werk" ref={werkRef}>
          <label className="such">
            <Search size={14} />
            <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Search productions" />
          </label>
          <div className="wahl-ort">
            <button type="button" className="wahl" onClick={() => setMenue((m) => (m === "creator" ? null : "creator"))} aria-expanded={menue === "creator"}>
              {aktiverCreator && <Av c={aktiverCreator} g={20} />}
              {aktiverCreator?.name ?? "All creators"}
              <ChevronDown size={13} />
            </button>
            {menue === "creator" && (
              <div className="menue">
                <button type="button" className={creatorId === "all" ? "an" : ""} onClick={() => { setCreatorId("all"); setMenue(null); }}>All creators</button>
                {creators.map((c) => (
                  <button type="button" key={c.id} className={creatorId === c.id ? "an" : ""} onClick={() => { setCreatorId(c.id); setMenue(null); }}>
                    <Av c={c} g={18} />{c.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          {zeigeSydney && <div className="seg">
            {(["all", "ReelForge", "Sydney"] as const).map((w) => (
              <button type="button" key={w} className={ziel === w ? "on" : ""} onClick={() => setZiel(w)}>{w === "all" ? "All" : w}</button>
            ))}
          </div>}
          <div className="wahl-ort rechts">
            <button
              type="button"
              className={`wahl zeit prod-zeit${zeitAnker ? " offen" : ""}${zeit.wahl !== "alle" ? " gesetzt" : ""}`}
              onClick={(e) => { setMenue(null); setZeitAnker(zeitAnker ? null : e.currentTarget.getBoundingClientRect()); }}
              aria-expanded={!!zeitAnker}
            >
              <Clock size={14} />
              {prodZeitraumTitel(zeit)}
              <ChevronDown size={13} />
            </button>
          </div>
          {zeitAnker && (
            <ZeitraumProduktion
              anker={zeitAnker}
              zeit={zeit}
              onWahl={(z) => { setZeit(z); setZeitAnker(null); }}
              onZu={() => setZeitAnker(null)}
            />
          )}
        </div>
        <div className="tab">
          {zeilen.length === 0 ? (
            <div className="tab-leer">{filterAn ? "No productions match these filters." : leer}</div>
          ) : (
            <table>
              <thead>
                <tr>
                  {spalten.map((s) => {
                    const an = sortierung.k === s.k;
                    return (
                      <th key={s.k} className={`${s.rechts ? "r" : ""}${an ? " sort" : ""}`} aria-sort={an ? (sortierung.ab ? "descending" : "ascending") : undefined}>
                        <button type="button" onClick={() => setSortierung(an ? { k: s.k, ab: !sortierung.ab } : { k: s.k, ab: s.k === "gesendet" || s.k === "fertig" })}>
                          {s.name}
                          {an && (sortierung.ab ? <ChevronDown size={12} /> : <ChevronUp size={12} />)}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {zeilen.map((z) => (
                  <tr key={z.id} onClick={() => onWaehlen(z)} tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") onWaehlen(z); }}>
                    {spalten.map((s) => (
                      <td key={s.k} className={s.rechts ? "r" : s.k === "titel" ? "titel" : ""}>{s.zelle(z)}</td>
                    ))}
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
