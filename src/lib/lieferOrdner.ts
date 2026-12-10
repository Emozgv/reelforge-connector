// Lieferungs-Ordner im Drive (08.12.2026).
//
// Beim Senden legt der Server unter Creatorin > Finished einen Ordner
// "TT.MM.JJJJ - Batch N" an und darin je Reel "01 username". Spaeter liegen
// in jedem Reel-Ordner die Takes (Unterordner) mit ihren Cuts (Dateien).
// Die Library liest diesen Ordner ueber reelforge-drive (client_batch_tree);
// Videos und Vorschaubilder kommen ueber kurzlebige Tickets von
// client-os-media. Die Zugriffspruefung macht der Server.
import { supabase } from "./supabase";

export type Art = "reelforge" | "syd";

export type DriveDatei = {
  id: string;
  name: string;
  mimeType: string;
  size: number | null;
  createdTime: string | null;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  video: string | null;
  thumb: string | null;
  url: string;
};
export type DriveOrdner = {
  id: string;
  name: string;
  description?: string | null;
  createdTime?: string | null;
  url: string;
  folders: DriveOrdner[];
  files: DriveDatei[];
};
export type Baum = { batch: DriveOrdner | null; delivery: DriveOrdner | null; media: string };

// Direkt nach dem Senden. Scheitert es, bleibt das Senden trotzdem gueltig --
// der Ordner wird beim naechsten Oeffnen der Lieferung nicht vermisst, die
// Produktion legt ihn dann wie bisher an.
export async function ordnerBeimSendenAnlegen(art: Art, submissionId: string, conceptIds: string[]) {
  try {
    const { error } = await supabase.functions.invoke("reelforge-drive", {
      body: { action: "client_send_folders", kind: art, submission_id: submissionId, concept_ids: conceptIds },
    });
    if (error) console.warn("Lieferungs-Ordner konnte nicht angelegt werden", error);
  } catch (e) {
    console.warn("Lieferungs-Ordner konnte nicht angelegt werden", e);
  }
}

export async function baumLaden(art: Art, submissionId: string): Promise<Baum> {
  const { data, error } = await supabase.functions.invoke<{ ok?: boolean; error?: string } & Baum>("reelforge-drive", {
    body: { action: "client_batch_tree", kind: art, submission_id: submissionId },
  });
  if (error || !data?.ok) throw new Error(data?.error || "The Drive folder couldn't be loaded.");
  return { batch: data.batch, delivery: data.delivery, media: data.media };
}

// Lokale Vorschau: Beispieldaten geben direkt eine Datei-Adresse statt eines Tickets.
export const medienUrl = (media: string, ticket: string | null) =>
  !ticket ? null : /^(https?:|\.{1,2}\/|\/)/.test(ticket) ? ticket : `${media}?t=${encodeURIComponent(ticket)}`;

// ---- Aufbereitung fuer die Ansicht: Reel > Take > Cut ----

export type Cut = DriveDatei & { nr: number };
export type Take = { schluessel: string; name: string; url: string | null; erstellt: string | null; cuts: Cut[]; hier?: boolean };
export type ReelEintrag = {
  schluessel: string;
  nr: string;
  conceptId: string | null;
  titel: string;
  ordner: DriveOrdner | null;
  takes: Take[];
};

const istMedium = (f: DriveDatei) => f.mimeType.startsWith("video/") || f.mimeType.startsWith("image/");
const cutsAus = (files: DriveDatei[]): Cut[] => files.filter(istMedium).map((f, i) => ({ ...f, nr: i + 1 }));

function takesAus(o: DriveOrdner): Take[] {
  const takes: Take[] = o.folders.map((t) => ({ schluessel: t.id, name: t.name, url: t.url, erstellt: t.createdTime ?? null, cuts: cutsAus(t.files) }));
  const lose = cutsAus(o.files);
  if (lose.length) takes.push({ schluessel: `${o.id}:lose`, name: "In the reel folder", url: o.url, erstellt: null, cuts: lose });
  return takes;
}

// Ordnet die Reel-Ordner den gesendeten Reels zu: zuerst ueber die
// Konzept-Kennung, die der Server in die Ordner-Beschreibung schreibt,
// sonst ueber die Nummer vorne im Namen ("03 ...").
export function reelsAufbauen(
  baum: Baum | null,
  gesendet: { conceptId: string; titel: string }[]
): ReelEintrag[] {
  const ordner = baum?.batch?.folders ?? [];
  const nachKonzept = new Map<string, DriveOrdner>();
  const nachNummer = new Map<number, DriveOrdner>();
  for (const o of ordner) {
    const k = /client_os_concept:([0-9a-f-]+)/i.exec(o.description ?? "")?.[1];
    if (k) nachKonzept.set(k, o);
    const n = /^(\d{1,3})\b/.exec(o.name)?.[1];
    if (n) nachNummer.set(Number(n), o);
  }
  const benutzt = new Set<string>();
  const reels: ReelEintrag[] = gesendet.map((g, i) => {
    const o = nachKonzept.get(g.conceptId) ?? nachNummer.get(i + 1) ?? null;
    if (o) benutzt.add(o.id);
    return { schluessel: g.conceptId, nr: String(i + 1).padStart(2, "0"), conceptId: g.conceptId, titel: g.titel, ordner: o, takes: o ? takesAus(o) : [] };
  });
  // Was sonst noch im Lieferungs-Ordner liegt, geht nicht verloren.
  for (const o of ordner) {
    if (benutzt.has(o.id)) continue;
    reels.push({ schluessel: o.id, nr: "", conceptId: null, titel: o.name, ordner: o, takes: takesAus(o) });
  }
  const lose = cutsAus(baum?.batch?.files ?? []);
  if (lose.length && baum?.batch) {
    reels.push({ schluessel: "lose", nr: "", conceptId: null, titel: "Other files", ordner: baum.batch, takes: [{ schluessel: "lose", name: "In the batch folder", url: baum.batch.url, erstellt: null, cuts: lose }] });
  }
  // Ordner, den die Produktion getrennt angelegt hat (aeltere Lieferungen).
  const l = baum?.delivery;
  if (l) {
    const takes = [
      ...l.folders.map((t): Take => ({ schluessel: t.id, name: t.name, url: t.url, erstellt: t.createdTime ?? null, cuts: cutsAus([...t.files, ...t.folders.flatMap((x) => x.files)]) })),
      ...(cutsAus(l.files).length ? [{ schluessel: `${l.id}:lose`, name: "Delivered files", url: l.url, erstellt: null, cuts: cutsAus(l.files) }] : []),
    ];
    reels.unshift({ schluessel: `liefer:${l.id}`, nr: "", conceptId: null, titel: "Delivered files", ordner: l, takes });
  }
  return reels;
}

export const dauer = (ms: number | null) => {
  if (!ms) return null;
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
export const groesse = (b: number | null) => (b == null ? null : b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);
export const zeitpunktText = (iso: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d.getDate()} ${MO[d.getMonth()]}, ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
