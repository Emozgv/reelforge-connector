// Kalender (05.12.2026): alles, was die Seite zeigt, abgeleitet aus den
// echten Collections. Nichts wird hier gespeichert -- Posting-Tag, Deadline
// und "posted" schreibt der Collections-Store.
import type { Collection, CollectionConcept, Creator, SubmissionStatus } from "../../types";
import { uebergabeStand } from "../../lib/gesendet";

export type Stufe = "Unused" | "Sent" | "In Production" | "Done";
export type Bereit = "" | "bald" | "verpasst";

export interface KalReel {
  key: string;
  colId: string;
  colName: string;
  videoId: string;
  creatorId: string;
  concept: CollectionConcept;
  tag?: string;
  stufe: Stufe;
  posted: boolean;
}

export interface KalSammlung {
  col: Collection;
  creatorId: string;
  deadline?: string;
  sends: { tag: string; wohin: "ReelForge" | "SYD" }[];
  geliefert: boolean;
  geliefertAm?: string;
  reels: KalReel[];
}

export type EvArt = "frist" | "ueber" | "send" | "liefer";
export interface KalEreignis {
  art: EvArt;
  sam: KalSammlung;
  wohin?: "ReelForge" | "SYD";
}

// ---------- Tage ----------
export const tagKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const ausKey = (k: string) => {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const plusTage = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
export const montagVon = (d: Date) => plusTage(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -((d.getDay() + 6) % 7));
export const tageZwischen = (a: string, b: string) => Math.round((ausKey(b).getTime() - ausKey(a).getTime()) / 864e5);
export const WT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const wtag = (d: Date) => WT[(d.getDay() + 6) % 7];
export const kurz = (d: Date) => `${d.getDate()} ${MON[d.getMonth()]}`;
export const datumLang = (k: string) => {
  const d = ausKey(k);
  return `${wtag(d)} ${d.getDate()} ${MON[d.getMonth()]}`;
};
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

// ---------- Ableitung ----------

export function kalenderDaten(collections: Collection[], creators: Creator[]) {
  const bekannt = new Set(creators.map((c) => c.id));
  const reels: KalReel[] = [];
  const sammlungen: KalSammlung[] = [];

  for (const col of collections) {
    if (col.deletedAt || col.archivedAt) continue;
    // Gleiche Regel wie auf den Kacheln: ReelForge oder Sydney, ohne
    // abgebrochene Uebergaben (05.12.2026).
    const stand = uebergabeStand(col) as Map<string, SubmissionStatus>;

    const eigene: KalReel[] = [];
    for (const k of col.concepts) {
      if (k.status === "Rejected") continue;
      const creatorId = k.creatorId ?? col.creatorId;
      if (!bekannt.has(creatorId)) continue;
      const s = stand.get(k.video.id);
      // Wie die Kacheln: geliefert = Done, wartet = Sent, sonst in Arbeit.
      const stufe: Stufe =
        k.status === "Used" || s === "Finished" ? "Done" : s ? (s === "Sent" ? "Sent" : "In Production") : "Unused";
      const r: KalReel = {
        key: `${col.id}:${k.video.id}`,
        colId: col.id,
        colName: col.name,
        videoId: k.video.id,
        creatorId,
        concept: k,
        tag: k.plannedOn,
        stufe,
        posted: !!k.postedOn,
      };
      eigene.push(r);
      reels.push(r);
    }

    if (!bekannt.has(col.creatorId)) continue;
    const sends: KalSammlung["sends"] = [];
    const offen: { status: string; finishedOn?: string }[] = [];
    for (const sub of col.submissions) {
      if (sub.status === "Cancelled") continue;
      if (sub.sentOn) sends.push({ tag: sub.sentOn, wohin: "ReelForge" });
      offen.push(sub);
    }
    for (const sub of col.sydSubmissions ?? []) {
      if (sub.status === "Cancelled") continue;
      if (sub.sentOn) sends.push({ tag: sub.sentOn, wohin: "SYD" });
      offen.push(sub);
    }
    const geliefert = offen.length > 0 && offen.every((s) => s.status === "Finished");
    const tage = offen.map((s) => s.finishedOn).filter((t): t is string => !!t).sort();
    sammlungen.push({
      col,
      creatorId: col.creatorId,
      deadline: col.deadline,
      sends,
      geliefert,
      geliefertAm: geliefert ? tage[tage.length - 1] : undefined,
      reels: eigene,
    });
  }
  return { reels, sammlungen };
}

// Posting: noch nicht fertig, obwohl der Tag bald (7 Tage) oder schon da ist.
export function bereit(r: KalReel, heute: string): Bereit {
  if (!r.tag || r.stufe === "Done") return "";
  if (r.tag < heute) return "verpasst";
  if (r.tag <= tagKey(plusTage(ausKey(heute), 7))) return "bald";
  return "";
}

// Production: was an einem Tag mit den Collections einer Creatorin passiert.
export function ereignisse(sammlungen: KalSammlung[], tag: string, heute: string, creatorId?: string): KalEreignis[] {
  const liste: KalEreignis[] = [];
  for (const s of sammlungen) {
    if (creatorId && s.creatorId !== creatorId) continue;
    if (s.deadline === tag && !s.geliefert) liste.push({ art: tag < heute ? "ueber" : "frist", sam: s });
    for (const x of s.sends) if (x.tag === tag) liste.push({ art: "send", sam: s, wohin: x.wohin });
    if (s.geliefertAm === tag) liste.push({ art: "liefer", sam: s });
  }
  return liste;
}

export const EV_FARBE: Record<EvArt, string> = {
  frist: "#EAC088",
  ueber: "#e0664f",
  send: "#5eb1ff",
  liefer: "#63c07f",
};
export const EV_NAME: Record<EvArt, string> = { frist: "Deadline", ueber: "Overdue", send: "Sent", liefer: "Delivered" };

export function evText(e: KalEreignis, heute: string) {
  if (e.art === "ueber" && e.sam.deadline) return `Overdue · ${plural(tageZwischen(e.sam.deadline, heute), "day")}`;
  if (e.art === "frist") return "Due";
  if (e.art === "send") return `Sent to ${e.wohin}`;
  return "Delivered";
}
