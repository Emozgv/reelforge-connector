// Wann ein Reel als "Sent" gilt (Emre, 05.12.2026): sobald es an ReelForge
// oder an Sydney gegangen ist. Spaeter kommt das Senden an die Creatorin
// dazu (ihre App gibt es noch nicht, darum sendet "Send to <Name>" heute
// nichts).
//
// - ReelForge: die Uebergabe nennt ihre Reels einzeln. Eine abgebrochene
//   Uebergabe zaehlt nicht -- ihre Reels sind wieder frei.
// - Sydney: die Uebergabe schickt die ganze Collection und nennt keine
//   einzelnen Reels. Als mitgeschickt gilt, was beim Senden schon drin lag.
import type { Collection } from "../types";

type Teil = Pick<Collection, "concepts" | "submissions" | "sydSubmissions">;

const lagSchonDrin = (savedAt: string | undefined, sentAtIso: string) =>
  // Ohne Speicherzeitpunkt laesst sich das nicht sagen -- dann zaehlt es
  // als mitgeschickt.
  !savedAt || new Date(savedAt).getTime() <= new Date(sentAtIso).getTime();

// Stand der juengsten gueltigen Uebergabe je Reel ("Sent", "In Progress",
// "Check Inbox", "Finished"). Wer hier fehlt, wurde nicht gesendet.
export function uebergabeStand(collection: Teil): Map<string, string> {
  const stand = new Map<string, string>();
  for (const s of collection.submissions) {
    if (s.status === "Cancelled") continue;
    for (const id of s.conceptIds) stand.set(id, s.status);
  }
  const syd = (collection.sydSubmissions ?? [])
    .filter((s) => s.status !== "Cancelled" && s.sentAtIso)
    .sort((a, b) => (a.sentAtIso! < b.sentAtIso! ? -1 : 1));
  const ausReelForge = new Set(stand.keys());
  for (const s of syd) {
    for (const k of collection.concepts) {
      if (ausReelForge.has(k.video.id)) continue;
      if (lagSchonDrin(k.savedAt, s.sentAtIso!)) stand.set(k.video.id, s.status);
    }
  }
  return stand;
}

export function gesendeteKonzepte(collection: Teil): Set<string> {
  return new Set(uebergabeStand(collection).keys());
}
