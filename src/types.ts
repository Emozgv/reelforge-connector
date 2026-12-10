export type Platform = "instagram" | "tiktok";

export type Difficulty = "Easy" | "Medium" | "Hard";
export type Setting = "Indoor" | "Outdoor";
// Content Style describes the content MECHANIC/hook an agency could recreate
// — never the niche or subject ("golf", "mirror" are not styles). Real
// values are detected deterministically from a video's own caption/hashtags
// (see lib/contentStyleClassifier.ts) — undefined means "no confident match",
// not "not applicable". See CONTENT_STYLES in data/mockData.ts for the
// canonical list every consumer (filters, Creator preferences) reads from.
export type ContentStyle =
  | "Storytelling"
  | "Relatable"
  | "Comedy"
  | "Challenge"
  | "Scenario"
  | "Plot Twist"
  | "Hot Take"
  | "Engagement Bait"
  | "Compliment"
  | "Educational"
  | "Correction";
// Spoken language of the clip — mock only, real detection is a later ingestion-phase concern.
export type Language = "English" | "Spanish" | "German" | "Non-verbal";

// "Tell ReelForge what fits this Creator" — plain-language creative preferences.
// This is what will later feed AI Score / Creator Fit / semantic search ranking,
// but for now it's just structured mock data the client fills in by hand.
export interface Creator {
  id: string;
  name: string;
  handle: string;
  // Die vom Nutzer selbst gezogene Reihenfolge. Ohne sie stuenden die
  // Creator alphabetisch -- und wer taeglich mit einer bestimmten Person
  // arbeitet, muss dann jedes Mal daran vorbeiscrollen.
  sortOrder?: number;
  // Die Collections-Seite hat ihre eigene Reihenfolge. Dort ordnet man nach
  // anderen Gesichtspunkten als auf der Creators-Seite, und ein Zug hier
  // soll die andere Seite nicht umwerfen.
  collectionsSortOrder?: number;
  // Die gezogene Reihenfolge ihrer Collections (aelteste Version je Familie).
  collectionOrder?: string[];
  avatarColor: string;
  profileImage?: string; // placeholder for now — falls back to an initials avatar
  // Free-form keyword tags (from a comma-separated input) describing this Creator's
  // vibe — the same vocabulary Concepts are tagged with, so a future matching engine
  // can compare Creator traits against Concept tags/contentStyle directly.
  traits: string[];
  // A few natural-language sentences describing what works / doesn't for this Creator.
  creativeDirection: string;
  preferredStyles: ContentStyle[];
  avoidedStyles: string[];
  preferredTalking: "Talking" | "Non-Talking" | "Any";
  preferredSetting: Setting | "Any";
  // Character-set reference photos (up to 5) — the visual anchor Production works from.
  referencePhotos: string[];
  bodyNotes: string;
  tattooNotes: string;
  identityNotes: string;
  preferredOutfits: string;
  settingNotes: string;
  preferredLanguage: Language | "Any";
  contentDos: string;
  contentDonts: string;
  brandDirection: string;
  clientNotes: string;
  // Opt-in only — has no effect until AI Creator Fit / scoring actually ships.
  aiBrainEnabled: boolean;
  // Wann zuletzt an diesem Creator etwas geaendert wurde. Die Spalte gibt es
  // in der Datenbank laengst; sie war nur nie durchgereicht. Optional, damit
  // Stellen, die einen Creator von Hand zusammenbauen, unveraendert bleiben.
  updatedAt?: string;
}

// Rule-based (no AI involved) read on how ready a Creator's setup is —
// computed from field presence, never stored, so it can never drift from
// what's actually filled in.
export type CreatorSetupStatus = "draft" | "in_progress" | "ready";

// A public creator profile's own real, provider-reported stats — built from
// the same post-list response as their reels (see search-reels's
// extractProfileInfo), never estimated or fabricated client-side. Any field
// the provider didn't expose is left undefined rather than guessed.
export interface ReelProfileInfo {
  platform: Platform;
  username: string;
  displayName?: string;
  avatarUrl?: string;
  bio?: string;
  verified?: boolean;
  followerCount?: number;
  followingCount?: number;
  // TikTok calls this "heart"/"heartCount" — the creator's all-time likes total.
  likesCount?: number;
  videoCount?: number;
}

export interface ReelVideo {
  id: string;
  platform: Platform;
  username: string;
  // Profilbild und Haekchen des Urhebers. Nur bei Live-Reels gefuellt --
  // die Buehne zeigt damit denselben Kopf wie Instagram selbst.
  avatarUrl?: string;
  verified?: boolean;
  // Real permalink for ingested reels; still the dedup key when saving into a Collection.
  sourceUrl: string;
  // Real preview image for ingested reels. Mock/legacy items have no image and
  // fall back to thumbGradient instead.
  thumbnailUrl?: string;
  // Direct playable video URL, when the provider exposes one. These are often
  // short-lived signed CDN URLs and may fail to embed cross-origin — consumers
  // should fall back gracefully (e.g. to thumbnailUrl + an external "watch" link).
  videoUrl?: string;
  // Instagrams kleinste Fassung ab 480 px Breite -- ebenfalls befristet.
  // Vom Connector seit 12.11.2026 mitgeschrieben; Quelle fuer die
  // dauerhafte Kopie, wenn ein Reel in eine Collection gespeichert wird.
  videoUrlKlein?: string;
  // Dauerhafte Kopie im eigenen Speicher (nur bei gespeicherten Konzepten,
  // concepts.preview_video_url). Der Collections-Player spielt sie zuerst.
  previewVideoUrl?: string;
  // Full raw caption/description text (tags above are just the hashtags parsed
  // out of it) — undefined for mock/legacy items.
  caption?: string;
  views: string;
  viewsRaw: number;
  // Real per-video engagement counts, when the provider exposes them.
  // Undefined means "not available", never defaulted to 0.
  likes?: number;
  comments?: number;
  shares?: number;
  // Instagram nennt sie media_repost_count. In der Oberflaeche stehen sie
  // neben Likes und Kommentaren -- es sind ausdruecklich Reposts, keine
  // Shares (Emre, 09.10.2026).
  reposts?: number;
  // Das Konto blendet seine Like-Zahl aus. Dann zeigt auch ReelForge keine
  // -- und rechnet sie nicht in die Engagement-Rate ein.
  likesVerborgen?: boolean;
  tags: string[];
  saved: boolean;
  used: boolean;
  // Present for mock/legacy items (a CSS gradient placeholder). Real ingested
  // reels use thumbnailUrl instead — components should fall back to a shared
  // default gradient when both are absent, never fabricate one per video.
  thumbGradient?: string;
  duration: string;
  durationSec: number;
  // Everything below is AI-derived or curation metadata that doesn't exist yet
  // for a freshly-ingested real reel — undefined means "not analyzed yet", not
  // "false"/"zero". Filtering on these treats undefined as "unknown, excluded
  // from a specific filter value" rather than guessing. Only mock data and,
  // later, real AI tagging (V2/V3) populate these.
  talking?: boolean;
  aiReady?: boolean;
  aiScore?: number;
  difficulty?: Difficulty;
  setting?: Setting;
  contentStyle?: ContentStyle;
  creatorFit?: number;
  trending?: boolean;
  postedDaysAgo?: number;
  // Veroeffentlichungszeitpunkt in Sekunden seit 1970, so wie die Plattform
  // ihn liefert. postedDaysAgo ist daraus gerundet -- fuer Datum und Uhrzeit
  // braucht es den genauen Wert.
  takenAt?: number;
  language?: Language;
}

// The long-lived creative folder's workflow stage. Draft -> Sent happens
// automatically on send, Sent -> Completed happens automatically once any
// Submission is delivered (client_os DB trigger) — this is a status readout,
// not really a manual field, though it stays editable as a fallback.
// Production progress lives on each Submission instead — a Collection can
// have several Submissions at once, so it has no single "In Production" state.
export type CollectionStatus = "Draft" | "Sent" | "Completed";

export type CollectionPriority = "Low" | "Medium" | "High";

// A concept's own lifecycle inside a collection — independent from the collection's
// overall status. Sending a batch to ReelForge does not, by itself, mark a concept Used.
export type ConceptStatus = "Unused" | "Used" | "Rejected";

export interface CollectionHistoryEntry {
  label: string;
  date: string;
}

// One Reel inside a Collection, carrying its own production lifecycle on top of
// the underlying ReelVideo. This is the shape that maps to a real row in
// client_os.concepts. Submission membership is NOT tracked here — it lives
// only in client_os.submission_concepts (see Submission.conceptIds below).
export interface CollectionConcept {
  video: ReelVideo;
  status: ConceptStatus;
  producedDate?: string;
  // Free-text creative direction for this one saved concept — independent
  // from the collection-level notes field (e.g. "black dress", "German talking version").
  notes: string;
  // Optional per-concept creator override. undefined means "use the
  // collection's creator" (the default/primary case, matching the existing
  // research flow where the creator is picked up front).
  creatorId?: string;
  // Client-uploaded delivered video for this exact reel — lets the read-only
  // Finished view show a side-by-side against the original reference.
  finishedVideoUrl?: string;
  // Where this concept was originally found — set once, at save time, by
  // whichever research surface saved it ("Creativity Hub", "IG Research —
  // Nightshade"). Pure history/context, never client-editable after the fact.
  sourceLabel?: string;
  // Geplanter Tag fuer dieses Reel (Kalender im Timeline-Reiter,
  // 03.12.2026), "YYYY-MM-DD". Liegt in ai_metadata.plannedOn.
  plannedOn?: string;
  // Wann das Reel gespeichert wurde (Zeitpunkt der Zeile). Fuer "Recent
  // Concepts" auf dem Dashboard, 04.12.2026.
  savedAt?: string;
  // Im Kalender als gepostet abgehakt (05.12.2026), Tag des Abhakens.
  // Liegt wie plannedOn in ai_metadata, keine neue Spalte.
  postedOn?: string;
}

// Production progress for one real Submission (client_os.submissions). "Check
// Inbox" simulates ReelForge needing feedback/info from the client.
export type SubmissionStatus = "Sent" | "In Progress" | "Check Inbox" | "Cancelled" | "Finished";

// A specific batch sent to ReelForge. A Collection can have many Submissions over
// its lifetime — sending again later creates a new one rather than overwriting.
// Production status, eta and deliveryUrl are system-controlled: only a future
// ReelForge Internal connection (via service_role, never the browser) can
// write them — the client can create a Submission and read its status, never
// update it. conceptIds is a read projection of client_os.submission_concepts,
// not a duplicated/writable array.
// Eine Uebergabe an Sydney. Eigene Tabelle, eigener Lebenslauf -- bewusst
// nicht unter die Uebergaben an ReelForge gemischt, deren Nummerierung und
// "nochmal senden" daran haengen. In Production und Library erscheint sie
// mit einem SYD-Schild, damit auf einen Blick klar ist, wohin sie ging.
export interface SydSubmission {
  id: string;
  collectionId: string;
  sentAt: string;
  // Genauer Zeitpunkt des Sendens (ISO). Eine Sydney-Uebergabe schickt die
  // ganze Collection; als gesendet gilt, was zu diesem Zeitpunkt drin lag.
  sentAtIso?: string;
  // Kalender (05.12.2026): Sendetag und -- sobald fertig -- der Tag der
  // letzten Aenderung als Liefertag. Ein eigenes Lieferdatum gibt es nicht.
  sentOn?: string;
  finishedOn?: string;
  status: string;
  note?: string;
  deliveryUrl?: string;
  // 07.12.2026: wie bei normalen Uebergaben -- Favorit und Freigabe aus der Library.
  favorited?: boolean;
  approvedAt?: string;
}

export interface Submission {
  id: string;
  index: number;
  conceptIds: string[];
  sentAt: string;
  // Kalender (05.12.2026): Sendetag und -- sobald Finished -- der Tag der
  // letzten Aenderung als Liefertag. Ein eigenes Lieferdatum gibt es nicht.
  sentOn?: string;
  finishedOn?: string;
  note?: string;
  status: SubmissionStatus;
  // Free-text turnaround estimate set by the operator in ReelForge Internal
  // when the request is accepted (e.g. "2 Days") — not a structured
  // date/duration, since that's genuinely how Internal captures it today.
  eta?: string;
  // Production (06.12.2026): der Tag, an dem ReelForge die Schaetzung
  // eingetragen hat (letztes "delivery_eta_set"-Ereignis). Erst damit wird
  // aus "2 Days" ein echtes Lieferdatum. Fehlt bei alten Uebergaben.
  etaSetOn?: string;
  // Present only once this specific submission is Finished — each batch gets its
  // own delivery folder, never one shared link for the whole Collection.
  deliveryUrl?: string;
  // Client-writable — the only two fields on a Submission the client can set.
  favorited: boolean;
  approvedAt?: string;
}

export type RegenerationReason =
  | "Body"
  | "Face"
  | "Tattoos"
  | "Outfit"
  | "Movement"
  | "Scene"
  | "Technical issue"
  | "Creative preference"
  | "Other";

export type RegenerationStatus = "Requested" | "Acknowledged" | "Done";

// A structured regeneration request (client_os.regeneration_requests) — replaces
// the earlier activity-log-only version. isFree is decided at request time from
// the reason (QC-type reasons are always free; creative ones may be billable),
// shown to the client so there's never a billing surprise.
export interface RegenerationRequest {
  id: string;
  collectionId: string;
  submissionId?: string;
  submissionIndex: number;
  conceptId: string;
  reason: RegenerationReason;
  isFree: boolean;
  note: string;
  status: RegenerationStatus;
  createdAt: string;
}

// Workspace-level pooled plan — reused specifically for Enterprise (the real
// ReelForge model sells Enterprise as one shared arrangement across 3+
// creators, unlike Starter/Growth/Scale which are each sold per single
// creator — see CreatorPackage below). Set by ReelForge, read-only for the
// client (client_os.workspace_packages). A workspace has this row only if
// it's actually on an Enterprise arrangement.
export interface WorkspacePackage {
  planName: string;
  monthlyAllowance: number;
  regenerationsIncluded: number;
  creatorSetupsIncluded: number;
  billingCycleStart: string;
}

// Real per-creator plan tier, matching ReelForge's actual pricing (Starter/
// Growth/Scale are each sold per single creator; confirmed against
// reelforgeai.net). Set by ReelForge staff — no client-facing write path yet
// (client_os.creator_packages). A creator with no CreatorPackage has no
// active plan; that must always read as "No active plan," never a default
// free tier.
export type PlanTier = "Trial" | "S" | "M" | "L" | "Enterprise";

export interface CreatorPackage {
  creatorId: string;
  planTier: PlanTier;
  planLabel: string;
  // undefined for Enterprise (custom quote, not a flat monthly price).
  priceMonthly?: number;
  monthlyReelAllowance: number;
  billingCycleStart: string;
  status: "active" | "paused" | "cancelled";
}

// A trained IG/TikTok research account belonging to a Creator (up to 5 per
// creator per platform). Real login/session/proxy handling lives entirely
// outside this app (client_os.research_accounts never stores credentials or
// the session itself — see private.research_account_secrets) — this is just
// the account's identity, connection state, and shared "who last opened it"
// context so any authorized team member can pick up the same research
// session, not a login object.
//
// "connecting" = the account row exists and a connection is in progress
// (waiting for a human to complete the real login in a real browser via the
// connector script — see connect-research-account / submit-research-
// account-session), but no authenticated session has been verified yet.
// "active" is set ONLY once submit-research-account-session has confirmed a
// genuine session cookie exists — the row itself is never, by itself, proof
// of a real connection. "needs_attention" covers both a pending
// verification/challenge and an expired session; either way, reconnecting
// re-runs the same real login flow.
export type ResearchAccountStatus = "connecting" | "active" | "needs_attention" | "disconnected";

export interface ResearchAccount {
  id: string;
  creatorId: string;
  platform: Platform;
  label: string;
  // The account's real public handle — safe to show; no credential or
  // session ever lives in this app at all (see private.research_account_secrets).
  username?: string;
  status: ResearchAccountStatus;
  lastSyncedAt?: string;
  lastOpenedAt?: string;
  // Swipe-mode watermark — feed items at or below this seq have already
  // been shown to the team, so nobody re-sees the same reel on a later
  // visit. A true per-row sequence, not a timestamp: synced_at is shared by
  // every reel in the same sync batch, which isn't precise enough to tell
  // "seen" apart at the level of one specific reel within that batch.
  lastShownSeq?: number;
  // Set only when submit-research-account-session verified a real
  // authenticated session — the actual "genuinely connected" proof.
  sessionVerifiedAt?: string;
  // Wer gerade eine Research-Sitzung auf diesem Account laufen hat, und bis
  // wann die Sperre gilt. Beides kommt vom Server, ist also fuer ALLE im
  // Workspace dasselbe -- daran haengt der gruene Punkt am Account-Chip.
  // Die Sperre selbst wird hier nur gelesen, nie gesetzt: ihr Ablauf
  // (start-research-live-session / Herzschlag / release-research-account-lock)
  // bleibt unberuehrt.
  liveLockLabel?: string;
  liveLockExpiresAt?: string;
  // The most recent real action attempted on the account's actual session
  // (currently only "like") — set when Connector reports back whether it
  // genuinely verified the action took effect on the real platform, not
  // when ReelForge merely dispatched a request for one.
  actionKind?: "like";
  actionTargetUrl?: string;
  actionStatus?: "done" | "failed";
  actionError?: string;
  actionCompletedAt?: string;
}

export interface Collection {
  id: string;
  name: string;
  // Real relationship — a foreign key into client_os.creators.id. Never key
  // this on the creator's display name (that was Phase C's temporary bridge).
  creatorId: string;
  notes: string;
  concepts: CollectionConcept[];
  submissions: Submission[];
  // Uebergaben an Sydney -- siehe SydSubmission.
  sydSubmissions?: SydSubmission[];
  regenerationRequests: RegenerationRequest[];
  status: CollectionStatus;
  // Real Supabase timestamp — format for display with formatRelativeTime()
  // rather than storing a precomputed string like "2 hours ago".
  updatedAt: string;
  history: CollectionHistoryEntry[];
  // Present only once archived. Archiving is always a whole-family action
  // (every version shares the same archived state together) — never set on
  // just one version of a family while its siblings stay active.
  archivedAt?: string;
  // Aus der Collections-Ansicht genommen. Die Zeile bleibt, weil Production
  // und die Uebergaben an Sydney und Kunden auf ihre Konzepte zeigen --
  // von dort bleibt sie erreichbar, in der Liste taucht sie nie wieder auf.
  deletedAt?: string;
  // Deadline ("YYYY-MM-DD") und Prioritaet, vom Kunden im Assignment-Kasten
  // gesetzt (13.11.2026). Leer = nicht gesetzt.
  deadline?: string;
  priority?: CollectionPriority;
}
