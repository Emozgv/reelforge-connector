import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { formatDuration, formatViews } from "../lib/researchFeedMapping";
import type { Platform, ReelVideo } from "../types";
import { RESEARCH_MODUS } from "../lib/researchModus";

// ReelForge Connector's local session server (scripts/session-server.mjs) —
// see its own header comment for the full architecture reasoning. The web
// app talks to it directly; no deep link, no relaunch, for every
// next/prev/like while a research session is actually active.
const SESSION_SERVER_URL = "http://127.0.0.1:48211";
const HEARTBEAT_MS = 15_000;
const WAKE_TIMEOUT_MS = 15_000;
// Purely a visible "let it start properly" pause after Connector just woke
// up from a cold launch -- not an extra wait added on top of WAKE_TIMEOUT_MS
// (which only bounds how long we wait for it to become reachable at all).
// Null, und das ist nachgemessen (12.10.2026). Hier standen zehn Sekunden
// sichtbares Warten nach einem Kaltstart -- und zwar NACHDEM die
// Gesundheitspruefung schon bestaetigt hatte, dass der Connector bereit
// ist. Eine Vorsichtsmassnahme ohne gemessenen Grund; der Sitzungsstart
// bringt seine eigene Wartezeit ohnehin mit und wartet, bis alles steht.
// Im Versuch startete Research ohne die zehn Sekunden sauber durch.
// Zeigt sich doch einmal ein Haken, gehoert hierher eine echte
// Bereitschaftspruefung -- nicht wieder eine feste Zahl.
const WAKE_STARTUP_DELAY_SEC = 0;
// Real, logged session-server timings show Connector's own cold-start
// portion (chromium launch + navigation + first-reel polling) alone
// legitimately taking up to ~27.6s in observed practice, with several
// others in the 18-19.5s range -- on top of the edge-function invoke that
// happens before Connector is even reached. 20s was cutting it too close,
// causing a fully-working-but-slow attempt to be abandoned (falling back to
// "Start ReelForge Connector") right before it would have succeeded.
const BEGIN_SESSION_TIMEOUT_MS = 35_000;
// Bounds waitForUpdateToFinish's poll once Connector has announced it's
// updating -- generous enough for a real download+install+relaunch (the
// macOS/Windows installers are tens of MB) on an ordinary connection, not
// just a same-network unit-test-speed restart. Giving up after this just
// means the VA sees a clear "taking longer than expected, try again"
// message instead of waiting forever -- restart still completes on its own
// in the background regardless.
const UPDATE_WAIT_MAX_MS = 120_000;
// How long startResearchFromClick waits, right after nudging an
// already-running Connector to check for an update, before concluding "no
// update, proceed normally". Deliberately short and fixed -- this runs on
// every ordinary "Start research" click, not just the rarer wake path, so
// it must stay small enough to be imperceptible when (the common case) no
// update is found, while still giving Connector's own update-manifest fetch
// a real chance to answer first.
const UPDATE_PRECHECK_MAX_MS = 1600;
// Nur fuer den Fall, dass der laufende Connector zu alt ist (siehe
// connectorZuAlt): dann gibt es kein "normal weitermachen", die Session
// kann ohne Update gar nicht laufen. UPDATE_PRECHECK_MAX_MS ist absichtlich
// winzig, damit ein Klick ohne Update nicht fuehlbar verzoegert wird -- zu
// kurz aber, als dass der Connector in der Zeit sein Manifest geholt und
// das Update angekuendigt haben koennte. Deshalb hier eine eigene,
// deutlich groessere Frist, in der nur auf diese Ankuendigung gewartet
// wird. Danach uebernimmt waitForUpdateToFinish.
const UPDATE_ANNOUNCE_MAX_MS = 30_000;
// A `next()` response with reel: null is Connector legitimately reporting
// "the local buffer was empty and Instagram's own feed hasn't refilled it
// yet" (see ensurePending() in session-server.mjs), not an error -- but
// leaving it to the VA to notice and click Next again to "wake up" another
// attempt is exactly the manual-retry UX this bounds away. NEXT_RETRY_TOTAL_MS
// caps how long next() will keep quietly retrying on the VA's behalf before
// giving up and surfacing the existing recovery banner; NEXT_RETRY_GAP_MS is
// just a small pause between attempts, not a change to Connector's own
// per-attempt timing (still exactly ensurePending's existing 2x4000ms).
// Matches Connector's own PREFETCH_MAX_DURATION_MS (session-server.mjs) --
// real [trace] evidence showed genuine post-exhaustion recovery can take
// 60-70s, so this must not give up sooner than the server itself would
// still be quietly trying on the VA's behalf in the background.
const NEXT_RETRY_TOTAL_MS = 90_000;
const NEXT_RETRY_GAP_MS = 500;

// Instagrams eigene Kommentar-Sortierung, dieselben drei Moeglichkeiten,
// die Instagram Web oben im Kommentarfenster anbietet.
export type KommentarSortierung = "fuer-dich" | "neueste" | "meta-verified";

export interface LiveComment {
  id: string;
  username: string | null;
  text: string;
  postedAt: number | null;
  likeCount: number | null;
  // Instagrams Profilbild des Kommentierenden. Nur bei Kommentaren, die
  // ueber Instagrams eigene Adresse kommen -- der alte Weg liest
  // Bildschirmtext ab und hat kein Bild. Dann bleibt der Platzhalter.
  avatar?: string | null;
  // Blaues Haekchen neben dem Namen, so wie Instagram es zeigt.
  verifiziert?: boolean;
  // GIF-Kommentare haben keinen Text, sondern ein Bild. Instagram legt es
  // unter giphy_media_info ab; hier steht die fertige Bildadresse.
  gif?: string | null;
  // Antworten auf diesen Kommentar. Eine Handvoll kommt schon beim Lesen
  // mit; antwortenAnzahl sagt, wie viele es insgesamt sind.
  antworten?: LiveComment[];
  antwortenAnzahl?: number;
}

interface RawLiveReel {
  id: string;
  sourceUrl: string;
  thumbnailUrl: string | null;
  videoUrl: string | null;
  videoUrlKlein?: string | null;
  caption: string | null;
  username: string | null;
  // Profilbild und Haekchen des Urhebers -- vom Connector aus derselben
  // Instagram-Antwort gelesen, aus der auch der Name kommt.
  avatar?: string | null;
  verifiziert?: boolean;
  viewsRaw: number | null;
  likes: number | null;
  likesVerborgen?: boolean;
  comments: number | null;
  reposts?: number | null;
  durationSec: number;
  postedDaysAgo: number | null;
  takenAt?: number | null;
}

function liveReelToVideo(raw: RawLiveReel, platform: Platform): ReelVideo {
  return {
    id: raw.id,
    platform,
    username: raw.username ?? "unknown",
    // Profilbild und Haekchen des Urhebers -- damit die Buehne denselben
    // Kopf zeigt wie Instagram selbst, statt nur den Namen.
    avatarUrl: typeof raw.avatar === "string" ? raw.avatar : undefined,
    verified: raw.verifiziert === true,
    sourceUrl: raw.sourceUrl,
    thumbnailUrl: raw.thumbnailUrl ?? undefined,
    videoUrl: raw.videoUrl ?? undefined,
    videoUrlKlein: raw.videoUrlKlein ?? undefined,
    caption: raw.caption ?? undefined,
    // No real platform-provided view count for this reel — the live player
    // hides the metric instead of showing a misleading 0 (see
    // SwipeResearchPlayer). viewsRaw still needs a number to satisfy
    // ReelVideo's shared shape, but it's never rendered for a live reel.
    views: raw.viewsRaw != null ? formatViews(raw.viewsRaw) : "",
    viewsRaw: raw.viewsRaw ?? 0,
    // Blendet das Konto seine Like-Zahl aus, wird gar keine gezeigt --
    // genau wie bei Instagram. Die mitgelieferte Zahl ist dann nicht die
    // echte und darf auch nicht in die Engagement-Rate einfliessen.
    likes: raw.likesVerborgen ? undefined : (raw.likes ?? undefined),
    likesVerborgen: raw.likesVerborgen === true,
    comments: raw.comments ?? undefined,
    reposts: raw.reposts ?? undefined,
    tags: [],
    saved: false,
    used: false,
    duration: formatDuration(raw.durationSec ?? 0),
    durationSec: raw.durationSec ?? 0,
    postedDaysAgo: raw.postedDaysAgo ?? undefined,
    takenAt: raw.takenAt ?? undefined,
  };
}

// `updating` mirrors what lib.rs's spawn_update_check posts to Connector's
// own /update-status the instant it's actually about to install an update
// it's already decided is safe to install now (see session-server.mjs) --
// reachable-but-updating is what lets the UI show a real "Connector is
// updating" state instead of misreading the restart that follows as a
// generic failure. Every existing checkHealth() caller only ever needed
// reachability, so it stays a thin wrapper rather than being rewritten.
type ConnectorHealth = {
  reachable: boolean;
  updating: boolean;
  // null bei jedem Connector, der seine Fassung noch nicht nennt -- also
  // bei jeder Fassung aelter als MIN_CONNECTOR_VERSION, siehe dort.
  version: string | null;
  updateTarget: string | null;
  updateError: string | null;
};

async function fetchHealth(): Promise<ConnectorHealth> {
  const unreachable = {
    reachable: false,
    updating: false,
    version: null,
    updateTarget: null,
    updateError: null,
  };
  try {
    const res = await fetch(`${SESSION_SERVER_URL}/health`, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return unreachable;
    const body = await res.json().catch(() => null);
    return {
      reachable: true,
      updating: !!body?.updating,
      version: typeof body?.version === "string" ? body.version : null,
      updateTarget: typeof body?.updateTarget === "string" ? body.updateTarget : null,
      updateError: typeof body?.updateError === "string" ? body.updateError : null,
    };
  } catch {
    return unreachable;
  }
}

// Die aelteste Connector-Fassung, mit der eine Research-Session ueberhaupt
// funktionieren kann. Aeltere Fassungen kennen die Routen der Buehne nicht
// und antworten darauf mit "Not found" -- genau der Fehler, der sich als
// nichtssagender Abbruch gezeigt hat, nachdem ein Update stillschweigend
// fehlgeschlagen war und die alte Fassung weiterlief. Lieber hier klar
// abbrechen und sagen, was fehlt, als unten an einer fehlenden Route
// scheitern.
const MIN_CONNECTOR_VERSION = "0.1.36";
// Die Platzhalter-Fassung eines lokalen `tauri dev`-Starts (CI setzt die
// echte Nummer erst beim Bauen, siehe connector-build.yml). Nie als
// veraltet behandeln, sonst laesst sich lokal nichts mehr testen.
const DEV_CONNECTOR_VERSION = "0.1.0";

function versionLower(a: string, b: string): boolean {
  const za = a.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const zb = b.split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(za.length, zb.length); i += 1) {
    const x = za[i] ?? 0;
    const y = zb[i] ?? 0;
    if (x !== y) return x < y;
  }
  return false;
}

// true, wenn mit diesem Connector keine Session gestartet werden darf.
// Eine fehlende Fassungsangabe zaehlt als zu alt: genannt wird sie erst ab
// MIN_CONNECTOR_VERSION, eine aeltere kann sie also gar nicht mitschicken.
function connectorZuAlt(version: string | null): boolean {
  if (version === DEV_CONNECTOR_VERSION) return false;
  if (!version) return true;
  return versionLower(version, MIN_CONNECTOR_VERSION);
}

async function checkHealth(): Promise<boolean> {
  return (await fetchHealth()).reachable;
}

// A custom-scheme handoff doesn't navigate the page away, and when
// Connector is already running (the normal case) nothing here ever runs —
// checkHealth() alone already succeeded. Reached from retryWithWake() (the
// "needs_connector" button) and from startResearchFromClick() below (every
// ordinary "Start research" click, to nudge an already-running Connector
// into checking for an update too) — both only ever called from a real
// click, confirmed by direct testing that navigating to a custom scheme
// from anywhere else (a mount effect, a timer) does not reliably reach
// Connector, either because the browser suppresses it outright or shows a
// permission prompt the VA never expected and has no reason to trust enough
// to approve. A real, deliberate click is what makes that prompt (if the
// OS/browser shows one at all) legible instead of a mysterious interruption.
//
// Tauri's single-instance plugin means this reaches an already-running
// Connector exactly the same way it reaches a cold-launched one (see
// lib.rs's single_instance callback) — there's no separate "ping an
// already-running instance" API needed, this already is one.
function wakeConnector() {
  window.location.href = "reelforge-connect://wake?account=wake&token=wake";
}

// Polls reachability like a plain wait would, but also watches for
// Connector announcing it's installing an update it already decided is
// safe to install now (see fetchHealth's own comment) so the caller can
// switch into a clear "updating" state instead of only ever seeing
// reachable/unreachable.
// Nach einem Kaltstart hat der Connector seinen Session-Server oft schon
// an, bevor seine Update-Pruefung durch ist. "Erreichbar" heisst also noch
// nicht "es kommt kein Update" -- und wer in diesem Augenblick eine
// Sitzung startet, startet auf der alten Fassung, die gleich neu startet.
// Am 12.10.2026 zweimal passiert.
//
// Deshalb nach dem ersten Lebenszeichen noch kurz hinhoeren, ob sich ein
// Update meldet. Keine blinde Wartezeit: Meldet sich keines, geht es
// sofort weiter, und meldet sich eines, uebernimmt das Warten darauf.
const UPDATE_HORCHFENSTER_MS = 2500;

async function waitForConnectorOrUpdate(maxMs: number): Promise<"ready" | "updating" | "timeout"> {
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 800));
    const health = await fetchHealth();
    if (health.reachable && health.updating) return "updating";
    if (health.reachable) {
      const horchBis = Math.min(deadline, Date.now() + UPDATE_HORCHFENSTER_MS);
      while (Date.now() < horchBis) {
        await new Promise((r) => setTimeout(r, 400));
        const nochmal = await fetchHealth();
        if (nochmal.reachable && nochmal.updating) return "updating";
      }
      return "ready";
    }
  }
  return "timeout";
}

// A 403/404 from the session server means Connector itself is fine but this
// specific session no longer exists there anymore (reaped after a
// heartbeat gap — e.g. a backgrounded tab getting its timers throttled —
// or Connector restarted) — distinct from a network failure, which means
// Connector itself is unreachable. Worth telling apart: one needs a fresh
// session (automatic, no VA action needed), the other needs Connector
// actually started again.
function isSessionGoneStatus(status: number) {
  return status === 403 || status === 404;
}

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

// Best-effort but not silent: a release call that fails outright (e.g. an
// auth hiccup landing at the same moment, unrelated to the lock itself)
// used to be swallowed by a bare .catch(() => {}), orphaning the lock for
// the rest of its 5-minute lease with no trace. One retry, matching the
// same retry-once-on-transient-failure pattern Connector's own archive path
// already uses for its analogous case.
//
// Uses a raw fetch with keepalive instead of supabase.functions.invoke (which
// doesn't expose that option) -- this call is also the one endSession fires
// from a beforeunload/pagehide handler on a *real* tab close/reload, and
// without keepalive the browser can abort it mid-flight before it reaches
// the server, orphaning the lock for the rest of its lease with no error to
// even log.
async function releaseLock(accountId: string) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/release-research-account-lock`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY },
        body: JSON.stringify({ accountId }),
        keepalive: true,
      });
      if (res.ok) return;
    } catch {
      // network failure — fall through to retry/log below
    }
    if (attempt === 2) {
      console.error(`[lock] release-research-account-lock failed for account ${accountId}`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

// "checking" is deliberately its own state, distinct from both "idle" and
// "connecting" — it's the brief window where Connector's reachability
// simply isn't known yet (mid checkHealth() call). Folding it into "idle"
// or "connecting" is exactly what let the UI show a misleading state
// during that window before (a stale neutral screen, or a "Loading your
// feed" spinner implying a feed fetch that hadn't actually started yet).
// "connecting" is now reserved for the part that's actually true of it:
// Connector is confirmed reachable and a real session is being created.
// "in_use" — a Research Account may only have one active live session at a
// time, across tabs, devices, and team members (the underlying Instagram/
// TikTok session is a single real browser context; letting two callers
// drive it silently clobbered each other's cached sync_token). Set when
// start-research-live-session reports the account's lock is currently held
// by someone else; lockedByLabel names who.
// "updating" — Connector announced (via /health's `updating` flag) that
// it's installing an update it already decided is safe to install right
// now, found either by this wake or by an already-running instance being
// nudged into checking (see startResearchFromClick). Distinct from "error"/
// "needs_connector" specifically so this never reads as a broken Connector
// -- it always resolves on its own into a real session once the updated
// process comes back up (see waitForUpdateToFinish), never into a dead end
// needing a VA click to recover from.
export type LiveSessionStatus =
  | "idle"
  | "checking"
  | "connecting"
  | "updating"
  | "active"
  | "error"
  | "needs_connector"
  | "in_use";

interface ActiveSession {
  accountId: string;
  sessionId: string;
  sessionSecret: string;
}

/**
 * Drives the ACTIVE Research Account swipe experience directly from a real,
 * persistent Instagram Reels session Connector keeps open — not from a
 * database of previously-synced reels. "Next" into new territory is a real
 * scroll on that real page; "previous" replays this session's own in-memory
 * history. Nothing here is written to Supabase — the session lives only as
 * long as this hook (and the underlying Connector process) does.
 */
export function useLiveResearchSession(workspaceId: string | undefined) {
  const [currentReel, setCurrentReel] = useState<ReelVideo | null>(null);
  const [hasPrev, setHasPrev] = useState(false);
  const [status, setStatusRaw] = useState<LiveSessionStatus>("idle");
  // TEMPORARY diagnostic only -- traces every status transition with a
  // timestamp so a reported "millisecond flicker" can be pinned to an exact
  // status value and caller instead of guessed at. Purely a console.log
  // wrapper around the existing setter; no functional change. Remove once
  // the flicker report is actually resolved.
  const setStatus = useCallback((next: LiveSessionStatus) => {
    console.log(`[live-session] status -> ${next} @ ${performance.now().toFixed(1)}ms`);
    setStatusRaw(next);
  }, []);
  const [error, setError] = useState<string | null>(null);
  // Set only during retryWithWake's post-wake pause (see WAKE_STARTUP_DELAY_MS
  // below) — null the rest of the time, including during a normal
  // already-running-Connector session start.
  const [wakeCountdown, setWakeCountdown] = useState<number | null>(null);
  // Who currently holds the account's live-research lock, set only alongside
  // status === "in_use".
  const [lockedByLabel, setLockedByLabel] = useState<string | null>(null);
  const sessionRef = useRef<ActiveSession | null>(null);
  // Dieselbe Sitzung noch einmal als State, damit die Live-Buehne (V2) auf
  // ihr Entstehen und Enden reagieren kann -- ein ref loest keine neue
  // Darstellung aus. Der ref bleibt die Wahrheit fuer alles Bestehende.
  const [sitzung, setSitzung] = useState<ActiveSession | null>(null);
  const platformRef = useRef<Platform>("instagram");
  const heartbeatRef = useRef<number | null>(null);
  const busyRef = useRef(false);
  // Mirrors busyRef as real state (a ref alone can't trigger a re-render) so
  // the UI can show that a next()/prev() request is genuinely in flight —
  // on a fresh session this can legitimately take several seconds (up to
  // ~8s server-side: see ensurePending in session-server.mjs) while
  // Instagram's own feed refills an exhausted local buffer. Purely a visual
  // signal; it doesn't change next()/prev()'s own gating.
  const [navBusy, setNavBusy] = useState(false);
  const pendingRef = useRef<{ accountId: string; platform: Platform } | null>(null);
  // The account/platform behind whichever session most recently sat in
  // "idle" (ended, or found reachable at initial check) -- kept only so the
  // idle-reachability poll below has something to hand to needs_connector's
  // pendingRef when Connector disappears while nothing else is watching it.
  const lastIdleAccountRef = useRef<{ accountId: string; platform: Platform } | null>(null);
  // Which account this tab currently holds the live-research lock for, if
  // any — set the instant start-research-live-session actually acquires it,
  // well before sessionRef gets set (that only happens once Connector's own
  // /sessions POST resolves, which can take a while). Tracking this
  // separately from sessionRef is what lets a tab-close/unmount mid-connect
  // still release a lock it already holds, even though no session was ever
  // fully established.
  const lockedAccountIdRef = useRef<string | null>(null);
  // Guards startSession/retryWithWake against a second call landing before
  // the first has had a chance to move status off "needs_connector"/"idle"
  // (a fast double-click, or two nearly-simultaneous events from the same
  // click) -- a plain `disabled` prop only helps once React has re-rendered,
  // and a synchronous double-invocation can beat that render. Checked and
  // set synchronously at the very top of both functions, before any await,
  // so the second call is rejected outright rather than racing the first
  // one's own start-research-live-session call for the same lock.
  const startInFlightRef = useRef(false);
  // True only for the span of retryWithWake before beginSession is called
  // (the wakeConnector() hand-off, the reachability wait, and the visible
  // countdown) -- nothing is held yet during that window (no session, no
  // lock), so there is nothing real for a tab-close/reload to clean up.
  // Needed because window.location.href = "reelforge-connect://..." (the
  // only way that's been confirmed to reliably reach Connector -- see
  // wakeConnector()'s own comment) can itself fire a spurious pagehide in
  // Chrome/Safari as part of the browser handing off to the OS, even though
  // the tab never actually unloads. Without this, that false pagehide ran
  // endSession() mid-flow -- silently snapping status back to "idle" while
  // retryWithWake kept running underneath, hiding the countdown behind the
  // idle/checking branch (checked earlier in the ternary) and leaving the
  // in-flight guard stuck so the visible "Start research" button did
  // nothing when clicked.
  const wakingRef = useRef(false);
  // Set the instant retryWithWake confirms Connector reachable, so the
  // *next* startSession() call (the separate, explicit "Start research"
  // click that follows) knows this Connector process really did just
  // cold-launch and still plays the settle-time countdown once — without
  // retryWithWake itself chaining straight into a session start. Cleared
  // the moment it's consumed (or found stale on a failed health check), so
  // it can never cause a countdown to reappear on an unrelated later click.
  const justWokeRef = useRef(false);
  // Bumped on every startSession/retryWithWake call. beginSession captures
  // its own value and checks it before every state write, so a slow/hung
  // attempt that's since been superseded (or a timeout that already forced
  // a fallback) can never clobber newer state after the fact.
  const attemptRef = useRef(0);

  const stopHeartbeat = useCallback(() => {
    if (heartbeatRef.current) {
      window.clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
    }
  }, []);

  // Always leaves the UI in a genuinely neutral state, not just a cleared
  // ref — this is what makes "End research" (and the no-account/inactive-
  // account branch) actually show a clean start state instead of a stale
  // last reel with no session behind it.
  //
  // `silent` skips that visible "idle" flip — used only by startSession()
  // calling this as its own first step, which turned out to actually paint
  // a real "Research session ended." frame before immediately overwriting
  // it with "checking", instead of the harmless never-visible flash this
  // was assumed to be. Every other caller (End Research, tab-close/unmount,
  // account-switch cleanup) keeps the real "idle" state exactly as before.
  const endSession = useCallback(async (opts?: { silent?: boolean }) => {
    const session = sessionRef.current;
    if (session) lastIdleAccountRef.current = { accountId: session.accountId, platform: platformRef.current };
    sessionRef.current = null;
    setSitzung(null);
    stopHeartbeat();
    setCurrentReel(null);
    setHasPrev(false);
    setError(null);
    if (!opts?.silent) setStatus("idle");

    // Release whatever lock this tab currently holds (or is mid-acquiring),
    // independent of whether a real Connector session was ever established.
    // Gating this on `session` being non-null used to mean a tab closed (or
    // an attempt abandoned) while still connecting -- lock already acquired,
    // sessionRef never set -- never released it at all, since this whole
    // block was skipped by the early `if (!session) return` below.
    //
    // Awaited, not fire-and-forget: startSession() already does
    // `await endSession()` as its first step before acquiring a new lock --
    // but that only serialized on this function's synchronous part unless
    // the release itself is also awaited. Without this, a fast End Research
    // -> Start Research on the same tab could have the new acquisition's
    // conditional UPDATE reach the database before this release's UPDATE
    // did, finding the just-ended lock still present and reporting the
    // account as already in use by its own prior holder.
    // Dem Connector ZUERST Bescheid sagen -- abgeschickt, aber noch nicht
    // abgewartet.
    //
    // Vorher stand dieser Aufruf hinter dem Freigeben der Sperre, und das
    // wird abgewartet. Beim Schliessen oder Neuladen der Seite hat der
    // Browser aber nur einen Wimpernschlag: die Freigabe ging noch raus,
    // waehrend darauf gewartet wurde war die Seite schon weg -- und der
    // Aufruf an den Connector wurde nie abgeschickt. keepalive haelt nur
    // eine Anfrage am Leben, die bereits unterwegs ist.
    //
    // Folge: der Connector hielt die Sitzung weiter, bis seine fuenf
    // Minuten ohne Lebenszeichen abgelaufen waren. Emre hat das am
    // 10.10.2026 mehrfach gesehen -- er hatte beendet, und die Buehne lief
    // drueben weiter.
    //
    // Die Reihenfolge der SPERRE bleibt unveraendert: sie wird weiter
    // abgewartet, und zwar aus dem Grund, der direkt darunter steht.
    const endeGemeldet = session
      ? fetch(`${SESSION_SERVER_URL}/sessions/${session.sessionId}/end`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionSecret: session.sessionSecret }),
          keepalive: true,
        }).catch(() => {
          // Best-effort — Connector's own heartbeat timeout closes it regardless.
        })
      : null;

    const lockedAccountId = lockedAccountIdRef.current;
    if (lockedAccountId) {
      lockedAccountIdRef.current = null;
      await releaseLock(lockedAccountId);
    }

    // Erst hier abwarten. startSession() wartet auf endSession(), und ein
    // schnelles End -> Start soll weiterhin erst weitermachen, wenn der
    // Connector die alte Sitzung quittiert hat.
    if (endeGemeldet) await endeGemeldet;
  }, [stopHeartbeat]);

  // Called once, the first time a Research Account becomes available (app
  // load, or the very first account ever selected) — never on a later
  // account/platform switch, which still just calls endSession() as before.
  // Without this, that first render fell straight into endSession()'s
  // "idle" state, which reads as "Research session ended" even though no
  // session had ever existed yet — genuinely wrong when Connector isn't
  // even running, and the real "Start ReelForge Connector" state only
  // showed up a click later. This mirrors startSession's own first check
  // (checking -> idle or needs_connector) but deliberately stops short of
  // beginSession() — reachable settles into idle, same as if nothing had
  // run at all, so it never starts a session on its own.
  const checkInitialReachability = useCallback(async (accountId: string, platform: Platform) => {
    if (platform !== "instagram" && platform !== "tiktok") return;
    // Shares beginSession's own attemptRef/isStale generation guard --
    // checkHealth() can take up to 1.5s (its own fetch timeout), which is
    // long enough for a rapid account switch (each one re-running this) or
    // a genuine "Start research" click (beginSession) to land while this is
    // still in flight. Without this, a stale check landing late could
    // stomp a newer, already-correct status (e.g. flashing "Checking..."
    // over an active wake countdown) with what's now outdated information.
    const attemptId = ++attemptRef.current;
    const isStale = () => attemptRef.current !== attemptId;
    setStatus("checking");
    const reachable = await checkHealth();
    if (isStale()) return;
    if (reachable) {
      lastIdleAccountRef.current = { accountId, platform };
      setStatus("idle");
      return;
    }
    pendingRef.current = { accountId, platform };
    setStatus("needs_connector");
  }, []);

  // "idle" (Research session ended, or the very first check already found
  // Connector reachable) previously never re-verified Connector on its own
  // -- only starting a new session, or a heartbeat/visibility check during
  // an ACTIVE session, ever discovered it had gone away. That left "Research
  // session ended" showing even after Connector was fully quit, instead of
  // the real "Start ReelForge Connector" state. Polls only while sitting
  // idle; stops the moment status moves on for any reason (a session
  // starts, or it's already needs_connector). Same primitive (checkHealth)
  // and same needs_connector transition already used everywhere else here.
  useEffect(() => {
    if (status !== "idle") return;
    const interval = window.setInterval(async () => {
      if (await checkHealth()) return;
      if (lastIdleAccountRef.current) pendingRef.current = lastIdleAccountRef.current;
      setStatus("needs_connector");
    }, 5000);
    return () => window.clearInterval(interval);
  }, [status]);

  // Marks Connector unreachable mid-session (heartbeat failure, or a
  // beginSession attempt that never resolved) and puts the UI back into the
  // one state it can always recover from with a real click.
  const fallBackToNeedsConnector = useCallback(
    (accountId: string, platform: Platform) => {
      sessionRef.current = null;
    setSitzung(null);
      stopHeartbeat();
      pendingRef.current = { accountId, platform };
      setCurrentReel(null);
      setError(null);
      setStatus("needs_connector");
      // This attempt is being abandoned client-side (20s begin-session
      // timeout, or Connector became unreachable) -- release whatever lock
      // it may have already acquired, or a retry (same user, same tab) will
      // find its own still-valid lock and get falsely told the account is
      // "already being researched" by itself. A no-op if this attempt never
      // actually got as far as acquiring one.
      lockedAccountIdRef.current = null;
      void releaseLock(accountId);
    },
    [stopHeartbeat]
  );

  // Does the actual work of talking to Connector once it's confirmed
  // reachable — shared by the silent automatic path (Connector already
  // running) and the explicit, click-triggered retry path (Connector needed
  // waking up first).
  const beginSession = useCallback(
    async (accountId: string, platform: Platform) => {
      // Letzter Riegel, bevor ueberhaupt etwas gestartet wird: lief das
      // Update nicht durch, oder ist die Fassung zu alt fuer die Buehne,
      // dann hier abbrechen und sagen warum. Alle Wege in eine Session
      // laufen durch diese Funktion, deshalb genau eine Pruefstelle.
      let zustand = await fetchHealth();
      // Laeuft gerade ein Update, waere jede jetzt gestartete Sitzung zum
      // Tode verurteilt: der Connector startet gleich neu. Am 12.10.2026
      // genau so passiert -- beim Kaltstart lief das Update schon, die
      // Sitzung begann drei Sekunden spaeter, und der Neustart hat sie
      // erschlagen. Beim Mitarbeiter stand nur "Couldn't open the real
      // Reels session".
      if (zustand.reachable && zustand.updating) {
        setStatus("updating");
        setError(null);
        const frist = Date.now() + UPDATE_WAIT_MAX_MS;
        while (Date.now() < frist) {
          await new Promise((r) => setTimeout(r, 800));
          zustand = await fetchHealth();
          if (zustand.reachable && !zustand.updating) break;
        }
        if (zustand.updating) {
          setStatus("error");
          setError("The Connector update is taking longer than expected. Please try again in a moment.");
          return;
        }
        setStatus("connecting");
      }
      if (zustand.reachable && zustand.updateError) {
        setStatus("error");
        setError(
          `The Connector update to ${zustand.updateTarget ?? "the latest version"} failed, so research can't start on the old version. Please quit the ReelForge Connector and start it again. (${zustand.updateError})`
        );
        return;
      }
      if (zustand.reachable && connectorZuAlt(zustand.version)) {
        setStatus("error");
        setError(
          `The ReelForge Connector is out of date (${zustand.version ?? "unknown version"}, needs ${MIN_CONNECTOR_VERSION}) and research can't run on it. Please quit the Connector and start it again so it can update itself.`
        );
        return;
      }

      const attemptId = ++attemptRef.current;
      const isStale = () => attemptRef.current !== attemptId;
      setLockedByLabel(null);

      let timedOut = false;
      const timeoutId = window.setTimeout(() => {
        if (isStale()) return;
        timedOut = true;
        fallBackToNeedsConnector(accountId, platform);
      }, BEGIN_SESSION_TIMEOUT_MS);

      // Diagnostic-only timing, no behavior change -- pairs with the
      // [timing] logs inside Connector's session-server.mjs so a slow
      // "Loading your feed…" report can be attributed to a specific step
      // instead of guessed at.
      const startedAt = performance.now();
      try {
        const { data, error: invokeError } = await supabase.functions.invoke<{
          token?: string;
          lockSecret?: string;
          error?: string;
          holder?: string;
        }>("start-research-live-session", { body: { workspaceId, accountId } });
        console.log(`[timing] start-research-live-session invoke: ${(performance.now() - startedAt).toFixed(0)}ms`);

        if (isStale() || timedOut) return;

        if (invokeError || !data?.token) {
          // supabase-js only sets a generic message on invokeError for a
          // non-2xx response — the real { error, holder } body (specifically
          // the "in_use" conflict) only comes through via error.context.
          let body = data;
          if (invokeError) {
            const context = (invokeError as { context?: Response }).context;
            body = await context?.json().catch(() => undefined);
          }
          if (body?.error === "in_use") {
            setStatus("in_use");
            setLockedByLabel(body.holder ?? "another team member");
            return;
          }
          setStatus("error");
          setError(body?.error ?? "Couldn't start a research session.");
          return;
        }

        // The lock is genuinely acquired the moment this call succeeds --
        // well before Connector's own /sessions POST below resolves. Record
        // it now so a tab close/unmount during that (potentially slow, cold
        // Chromium) wait still releases it, not just a clean success/fail.
        lockedAccountIdRef.current = accountId;

        const connectorStartedAt = performance.now();
        const res = await fetch(`${SESSION_SERVER_URL}/sessions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          // Der Modus muss mit: in V2 darf der Connector den Feed beim
          // Start nicht vorspulen, sonst beginnt der Mitarbeiter auf Reel 2.
          body: JSON.stringify({ accountId, token: data.token, lockSecret: data.lockSecret, modus: RESEARCH_MODUS }),
        });
        const body = await res.json();
        console.log(
          `[timing] connector POST /sessions (chromium+nav+first-reel, see Connector's own log for the breakdown): ${(performance.now() - connectorStartedAt).toFixed(0)}ms`
        );
        console.log(`[timing] beginSession total: ${(performance.now() - startedAt).toFixed(0)}ms`);
        if (!res.ok) throw new Error(body.error ?? "Couldn't start a research session.");

        if (isStale() || timedOut) {
          // A newer attempt (or the timeout fallback) already took over —
          // don't let this late response resurrect a session nothing is
          // tracking anymore.
          void fetch(`${SESSION_SERVER_URL}/sessions/${body.sessionId}/end`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionSecret: body.sessionSecret }),
          }).catch(() => {});
          return;
        }

        sessionRef.current = { accountId, sessionId: body.sessionId, sessionSecret: body.sessionSecret };
        setSitzung(sessionRef.current);
        setCurrentReel(body.reel ? liveReelToVideo(body.reel, platform) : null);
        setHasPrev(false);
        setStatus("active");
        pendingRef.current = null;

        heartbeatRef.current = window.setInterval(() => {
          const s = sessionRef.current;
          if (!s) return;
          fetch(`${SESSION_SERVER_URL}/sessions/${s.sessionId}/heartbeat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionSecret: s.sessionSecret }),
          })
            .then((res) => {
              // The old code only had a .catch() here, so a non-2xx
              // response (this session doesn't exist anymore, but
              // Connector itself answered just fine) was silently treated
              // as a successful heartbeat — the UI kept believing a
              // session that the server had already reaped was still
              // alive, right up until the VA's next click failed with no
              // explanation. A live tab, backgrounded and later resumed,
              // is exactly when this happened: browsers throttle
              // setInterval while hidden, heartbeats arrive late, the
              // server reaps the session, and the tab returns none the
              // wiser until this check catches it.
              if (res.ok || sessionRef.current !== s) return;
              if (isSessionGoneStatus(res.status)) void beginSession(accountId, platform);
              else fallBackToNeedsConnector(accountId, platform);
            })
            .catch(() => {
              // A real network failure — Connector itself is unreachable.
              if (sessionRef.current !== s) return;
              fallBackToNeedsConnector(accountId, platform);
            });

          // Same tick, one more thing it does — keeps this account's
          // exclusive live-research lock alive. If this session lost the
          // lock (lease lapsed and someone else started a session on the
          // same account first), end this one and show who has it now,
          // rather than let it keep silently driving a session that's no
          // longer exclusively ours per the one-session-per-account rule.
          void supabase.functions
            .invoke<{ ok?: boolean; holder?: string | null }>("refresh-research-account-lock", {
              body: { accountId: s.accountId },
            })
            .then(({ data }) => {
              if (data?.ok || sessionRef.current !== s) return;
              void fetch(`${SESSION_SERVER_URL}/sessions/${s.sessionId}/end`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ sessionSecret: s.sessionSecret }),
              }).catch(() => {});
              sessionRef.current = null;
    setSitzung(null);
              lockedAccountIdRef.current = null; // someone else holds it now, nothing left to release
              stopHeartbeat();
              setCurrentReel(null);
              setStatus("in_use");
              setLockedByLabel(data?.holder ?? "another team member");
            })
            .catch(() => {
              // Best-effort — a real network failure here doesn't mean the
              // lock was actually lost, so this deliberately does nothing
              // rather than kicking the VA out over a blip.
            });
        }, HEARTBEAT_MS);
      } catch (err) {
        if (isStale() || timedOut) return;
        setStatus("error");
        setError(err instanceof Error ? err.message : "Couldn't start a research session.");
      } finally {
        window.clearTimeout(timeoutId);
      }
    },
    [workspaceId, fallBackToNeedsConnector, stopHeartbeat]
  );

  // Shared end of every path that discovers Connector is updating
  // (retryWithWake below, and startResearchFromClick's own precheck) --
  // reuses beginSession exactly as-is, so once the updated process reports
  // healthy again this continues straight into a real session with no
  // extra click, instead of landing back on "idle" waiting for the VA to
  // press Start research a second time.
  const waitForUpdateToFinish = useCallback(
    async (accountId: string, platform: Platform) => {
      setStatus("updating");
      setError(null);
      const deadline = Date.now() + UPDATE_WAIT_MAX_MS;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 800));
        const health = await fetchHealth();
        if (health.reachable && !health.updating) {
          // Ein Update, das gescheitert ist, sieht hier sonst genauso aus
          // wie ein gelungenes. beginSession unten faengt beides ab, aber
          // der Fehler gehoert benannt, solange die Begruendung vorliegt.
          if (health.updateError) {
            setStatus("error");
            setError(
              `The Connector update to ${health.updateTarget ?? "the latest version"} failed and research can't run on the old version. Please quit the ReelForge Connector and start it again. (${health.updateError})`
            );
            return;
          }
          // The update itself is over -- switch out of "updating" before
          // starting the (separately slow) session-start work below, so the
          // VA sees an explicit "the update finished" transition instead of
          // "Updating ReelForge Connector…" sitting on screen throughout a
          // real Chromium launch + first-reel fetch that's no longer about
          // the update at all. Reuses the exact status/copy retryWithWake's
          // own "Connector is reachable, starting research" moment already
          // shows -- no new status value.
          setStatus("connecting");
          await beginSession(accountId, platform);
          return;
        }
      }
      setStatus("error");
      setError("The Connector update is taking longer than expected. Please try again in a moment.");
    },
    [beginSession]
  );

  // Opening a Research Account calls this automatically — it never attempts
  // to launch/wake Connector itself. If Connector is already running (the
  // normal case, e.g. it never fully quit, or the VA is on their second
  // account of the day), checkHealth() succeeds immediately and this is
  // completely silent and automatic. Only when it genuinely isn't running
  // does this stop and wait for a real click (see retryWithWake) — direct
  // testing confirmed that trying to launch Connector from here instead
  // (no user gesture behind it) does not reliably work.
  const startSession = useCallback(
    async (accountId: string, platform: Platform) => {
      if (startInFlightRef.current) return;
      startInFlightRef.current = true;
      try {
        await endSession({ silent: true });

        if (platform !== "instagram" && platform !== "tiktok") {
          setStatus("error");
          setError("Live research sessions aren't available for this platform yet.");
          setCurrentReel(null);
          return;
        }
        if (!workspaceId) {
          setStatus("error");
          setError("No active workspace.");
          return;
        }

        platformRef.current = platform;
        setError(null);
        setCurrentReel(null);
        setHasPrev(false);
        // Reachability isn't known yet — say so, rather than defaulting to
        // "idle" (looks like nothing is happening) or "connecting" (implies
        // a session is already being created) for the ~1.5s checkHealth()
        // can genuinely take.
        setStatus("checking");

        if (await checkHealth()) {
          // Set before the countdown below, not after -- SwipeResearchPlayer's
          // status ternary checks "checking" before it checks wakeCountdown,
          // so the countdown text would never actually render while status
          // was still "checking". "connecting" matches neither, letting the
          // ternary fall through to the countdown branch, exactly like
          // retryWithWake's own countdown used to rely on.
          setStatus("connecting");
          // Only true right after retryWithWake woke Connector from a cold
          // launch and stopped there (see its own comment) — the ordinary
          // already-running-Connector path below never touches this, so it
          // stays exactly as silent/instant as before.
          if (justWokeRef.current) {
            justWokeRef.current = false;
            for (let remaining = WAKE_STARTUP_DELAY_SEC; remaining > 0; remaining--) {
              setWakeCountdown(remaining);
              await new Promise((resolve) => setTimeout(resolve, 1000));
            }
            setWakeCountdown(null);
          }
          await beginSession(accountId, platform);
          return;
        }

        justWokeRef.current = false;
        pendingRef.current = { accountId, platform };
        setStatus("needs_connector");
      } finally {
        startInFlightRef.current = false;
      }
    },
    [workspaceId, endSession, beginSession]
  );

  // One of two places that ever navigate to reelforge-connect:// to wake
  // Connector (the other is startResearchFromClick below) — must only ever
  // be called directly from a real click (see SwipeResearchPlayer), not
  // from an effect or a timer.
  const retryWithWake = useCallback(async () => {
    const pending = pendingRef.current;
    if (!pending || startInFlightRef.current) return;
    startInFlightRef.current = true;
    wakingRef.current = true;
    try {
      setStatus("connecting");
      setError(null);
      wakeConnector();
      const outcome = await waitForConnectorOrUpdate(WAKE_TIMEOUT_MS);
      if (outcome === "timeout") {
        setStatus("error");
        setError("Couldn't reach ReelForge Connector. Make sure it's installed, then try again.");
        return;
      }
      wakingRef.current = false;

      if (outcome === "updating") {
        // Found an update on this same cold launch -- it should win over a
        // stale Connector, not the other way around. waitForUpdateToFinish
        // shows the dedicated "updating" state and, once the updated
        // process is back up, continues straight into a real session
        // itself -- no second "Start research" click needed.
        await waitForUpdateToFinish(pending.accountId, pending.platform);
        return;
      }

      // Der Connector ist wach und hat kein Update -- also weiter, ohne
      // einen zweiten Klick.
      //
      // Hier wurde bisher auf dem Bereitschaftsschirm gehalten, und zwar
      // mit genau einer Begruendung: man wollte nicht ungefragt in die
      // zehn Sekunden Wartezeit hineinlaufen, die danach kamen. Die sind
      // weg (siehe WAKE_STARTUP_DELAY_SEC) -- damit faellt auch der Grund
      // fuer den zweiten Klick weg.
      //
      // Der Weg mit Update macht es ohnehin schon so: dort steht "no second
      // 'Start research' click needed". Es waren also zwei Wege mit zwei
      // Verhalten; jetzt sind es zwei Wege mit demselben.
      //
      // beginSession direkt, nicht startSession: dessen Sperre haelt diese
      // Funktion gerade selbst, er wuerde sofort wieder aussteigen. Genau
      // deshalb geht der Update-Weg daneben auch ueber beginSession.
      justWokeRef.current = false;
      await beginSession(pending.accountId, pending.platform);
    } finally {
      wakingRef.current = false;
      startInFlightRef.current = false;
    }
  }, [waitForUpdateToFinish, beginSession]);

  // The already-running-Connector counterpart to retryWithWake: fired from
  // the exact same "Start research" click startSession() already handles,
  // just before it. Pings Connector via the identical wakeConnector()
  // hand-off -- Tauri's single-instance plugin means that reaches an
  // already-running process exactly the same way it reaches a cold-launched
  // one (see lib.rs), re-running its own spawn_update_check with no second
  // updater system involved. Waits only UPDATE_PRECHECK_MAX_MS (short and
  // fixed, since this now runs on every ordinary start) for Connector to
  // announce an update before giving up and proceeding with the completely
  // unmodified startSession() -- so the common no-update case stays exactly
  // as fast as it already was, plus one small fixed pre-check.
  const startResearchFromClick = useCallback(
    async (accountId: string, platform: Platform) => {
      if (startInFlightRef.current) return;
      startInFlightRef.current = true;
      wakingRef.current = true;
      // Immediate feedback the instant the click happens -- without this,
      // the precheck below runs silently for up to UPDATE_PRECHECK_MAX_MS
      // with no visible change at all, reading as "did my click register?"
      // even though nothing is wrong. Matches retryWithWake's own
      // equivalent first line for the cold-launch path.
      setStatus("connecting");
      setError(null);
      let updating = false;
      try {
        wakeConnector();
        let deadline = Date.now() + UPDATE_PRECHECK_MAX_MS;
        let fristVerlaengert = false;
        while (Date.now() < deadline) {
          const health = await fetchHealth();
          if (health.reachable && health.updating) {
            updating = true;
            break;
          }
          // Zu alte Fassung, aber noch keine Ankuendigung: der Connector
          // wurde gerade eben angestossen und holt sein Manifest noch.
          // Einmalig laenger warten statt in die kurze Frist zu laufen und
          // unten mit "veraltet" abzubrechen, obwohl das Update gleich
          // beginnt. Ein vorliegender Fehlergrund beendet das Warten
          // sofort -- dann ist das Update schon gescheitert und
          // beginSession benennt es.
          if (
            !fristVerlaengert &&
            health.reachable &&
            !health.updateError &&
            connectorZuAlt(health.version)
          ) {
            fristVerlaengert = true;
            deadline = Date.now() + UPDATE_ANNOUNCE_MAX_MS;
            setStatus("updating");
          }
          await new Promise((r) => setTimeout(r, 400));
        }
      } finally {
        wakingRef.current = false;
      }

      if (updating) {
        try {
          await waitForUpdateToFinish(accountId, platform);
        } finally {
          startInFlightRef.current = false;
        }
        return;
      }

      // No update found in the short precheck window -- proceed exactly as
      // an ordinary click always has. Cleared first so startSession's own
      // identical guard (checked at its very top) doesn't mistake this
      // precheck's still-true flag for a second call already in flight.
      startInFlightRef.current = false;
      await startSession(accountId, platform);
    },
    [startSession, waitForUpdateToFinish]
  );

  // Shared by next/prev: a dead-session response (Connector's fine, this
  // particular session just isn't there anymore — see isSessionGoneStatus)
  // shouldn't just surface an error and leave the VA stuck on a swipe that
  // silently does nothing forever. Starting a fresh session recovers the
  // feed automatically; the specific reel the VA was swiping toward is
  // lost, but a live, working feed beats an endless dead end.
  const recoverFromDeadSession = useCallback(
    (accountId: string) => {
      void beginSession(accountId, platformRef.current);
    },
    [beginSession]
  );

  const next = useCallback(async () => {
    const session = sessionRef.current;
    if (!session || busyRef.current) return;
    busyRef.current = true;
    setNavBusy(true);
    const deadline = Date.now() + NEXT_RETRY_TOTAL_MS;
    try {
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const res = await fetch(`${SESSION_SERVER_URL}/sessions/${session.sessionId}/next`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionSecret: session.sessionSecret }),
        });
        const body = await res.json();
        if (!res.ok) {
          if (isSessionGoneStatus(res.status)) {
            recoverFromDeadSession(session.accountId);
            return;
          }
          throw new Error(body.error ?? "Couldn't load the next reel.");
        }
        setError(null);
        setHasPrev(!!body.hasPrev);
        if (body.reel) {
          setCurrentReel(liveReelToVideo(body.reel, platformRef.current));
          return;
        }
        // reel: null here means Connector's own refill wait (now up to
        // ~90s of its own background retrying, see maybePrefetch in
        // session-server.mjs) came up empty, not a failure -- retry
        // automatically, within a bounded total window, instead of
        // requiring the VA to click Next again. Bails out early if the
        // session itself changed underneath this call (e.g. ended) so a
        // stale retry loop never keeps running against a dead session.
        if (sessionRef.current !== session) {
          setError("This research session has changed. Try again.");
          return;
        }
        if (Date.now() >= deadline) {
          // Deliberately attributes the wait to Instagram, not to
          // ReelForge/Connector -- this is reached only after both the
          // background prefetch and this retry loop have already spent up
          // to ~90s genuinely trying, matching real observed worst-case
          // refill latency, not a quick give-up.
          setError("Instagram's feed is taking longer than usual to load more reels. Try again.");
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, NEXT_RETRY_GAP_MS));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load the next reel.");
    } finally {
      busyRef.current = false;
      setNavBusy(false);
    }
  }, [recoverFromDeadSession]);

  const prev = useCallback(async () => {
    const session = sessionRef.current;
    if (!session || busyRef.current) return;
    busyRef.current = true;
    setNavBusy(true);
    try {
      const res = await fetch(`${SESSION_SERVER_URL}/sessions/${session.sessionId}/prev`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionSecret: session.sessionSecret }),
      });
      const body = await res.json();
      if (!res.ok) {
        if (isSessionGoneStatus(res.status)) {
          recoverFromDeadSession(session.accountId);
          return;
        }
        throw new Error(body.error ?? "Couldn't go back.");
      }
      setError(null);
      if (body.reel) setCurrentReel(liveReelToVideo(body.reel, platformRef.current));
      setHasPrev(!!body.hasPrev);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't go back.");
    } finally {
      busyRef.current = false;
      setNavBusy(false);
    }
  }, [recoverFromDeadSession]);

  const like = useCallback(async (): Promise<{ liked: boolean; inTab?: boolean; error?: string }> => {
    const session = sessionRef.current;
    if (!session) return { liked: false, inTab: false, error: "No active research session." };
    try {
      const res = await fetch(`${SESSION_SERVER_URL}/sessions/${session.sessionId}/like`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionSecret: session.sessionSecret }),
      });
      const body = await res.json();
      // inTab sagt, dass der Like direkt in Instagrams Tab gesetzt wurde --
      // dort ist das Herz ein Schalter, ein zweiter Druck nimmt ihn zurueck.
      // Ohne diese Unterscheidung saehe ReelForge ein bewusstes Entliken als
      // Fehlschlag an.
      return { liked: !!body.liked, inTab: !!body.inTab, error: body.error };
    } catch (err) {
      return { liked: false, inTab: false, error: err instanceof Error ? err.message : "Couldn't like this reel." };
    }
  }, []);

  // Ein echter Repost auf dem verbundenen Konto, gleiche Regel wie like():
  // gemeldet wird nur, was Instagrams eigener Knopf bestaetigt hat. Wie das
  // Herz ist er ein Schalter -- ein zweiter Druck nimmt ihn zurueck.
  const repost = useCallback(async (): Promise<{ reposted: boolean; error?: string }> => {
    const session = sessionRef.current;
    if (!session) return { reposted: false, error: "No active research session." };
    try {
      const res = await fetch(`${SESSION_SERVER_URL}/sessions/${session.sessionId}/repost`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionSecret: session.sessionSecret }),
      });
      const body = await res.json();
      return { reposted: !!body.reposted, error: body.error };
    } catch (err) {
      return { reposted: false, error: err instanceof Error ? err.message : "Couldn't repost this reel." };
    }
  }, []);

  // Einen echten Kommentar vom verbundenen Konto schreiben. Wie bei
  // Like/Repost gilt: gemeldet wird nur, was Instagram angenommen hat.
  const kommentieren = useCallback(
    async (reelId: string, text: string): Promise<{ posted: boolean; comment?: LiveComment; error?: string }> => {
      const session = sessionRef.current;
      if (!session) return { posted: false, error: "No active research session." };
      try {
        const res = await fetch(`${SESSION_SERVER_URL}/sessions/${session.sessionId}/kommentar`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionSecret: session.sessionSecret, reelId, wert: text }),
        });
        const body = await res.json();
        return { posted: !!body.posted, comment: body.comment ?? undefined, error: body.error };
      } catch (err) {
        return { posted: false, error: err instanceof Error ? err.message : "Couldn't post this comment." };
      }
    },
    []
  );

  // Zweite Buehne: das Profil eines Creators. Laeuft im Connector auf einer
  // EIGENEN Seite -- die laufende Buehne traegt Reihenfolge und Historie der
  // Sitzung und wird dafuer nie navigiert.
  const profilOeffnen = useCallback(
    async (username: string, breite: number, hoehe: number, anzeige?: number): Promise<{ ok: boolean; bild?: string; lauf?: string; error?: string }> => {
      const session = sessionRef.current;
      if (!session) return { ok: false, error: "No active research session." };
      try {
        const res = await fetch(`${SESSION_SERVER_URL}/sessions/${session.sessionId}/profil-oeffnen`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionSecret: session.sessionSecret, wert: username, breite, hoehe, anzeige }),
        });
        const body = await res.json();
        return { ok: !!body.ok, bild: body.bild, lauf: body.lauf, error: body.error };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "Couldn't open this profile." };
      }
    },
    []
  );

  // Laufendes Bild der Profilseite.
  //
  // Der Connector schickt die Bilder als Bilddaten: vier Bytes Laenge,
  // dann das Bild. Vorher kamen sie als Text, den der Browser bei JEDEM
  // Bild Zeichen fuer Zeichen zurueckrechnen musste -- bei 20 Bildern je
  // Sekunde lief das auf demselben Faden, der auch zeichnen soll, und
  // genau das hat geruckelt (10.10.2026 gemessen).
  //
  // Gezeichnet wird hoechstens einmal je Bildwiederholung des Monitors,
  // und immer nur das neueste Bild. Alles, was in der Zwischenzeit
  // ankommt, wird uebersprungen: ein Bild, das ohnehin schon veraltet ist,
  // muss gar nicht erst angezeigt werden.
  const profilStrom = useCallback(
    async (onBild: (bild: string) => void, signal: AbortSignal): Promise<void> => {
      const session = sessionRef.current;
      if (!session) return;
      const res = await fetch(`${SESSION_SERVER_URL}/sessions/${session.sessionId}/profil-strom`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionSecret: session.sessionSecret }),
        signal,
      }).catch(() => null);
      if (!res?.body) return;

      const leser = res.body.getReader();
      let puffer = new Uint8Array(0);
      let neuestes: Uint8Array<ArrayBuffer> | null = null;
      let gemalt = true;

      const malen = () => {
        gemalt = true;
        if (!neuestes || signal.aborted) return;
        const bild = neuestes;
        neuestes = null;
        onBild(URL.createObjectURL(new Blob([bild], { type: "image/jpeg" })));
      };

      try {
        for (;;) {
          const { done, value } = await leser.read();
          if (done) break;
          const zusammen = new Uint8Array(puffer.length + value.length);
          zusammen.set(puffer);
          zusammen.set(value, puffer.length);
          puffer = zusammen;

          // Alle vollstaendigen Bilder aus dem Puffer holen -- behalten wird
          // nur das letzte.
          for (;;) {
            if (puffer.length < 4) break;
            const laenge = new DataView(puffer.buffer, puffer.byteOffset, 4).getUint32(0);
            if (puffer.length < 4 + laenge) break;
            neuestes = puffer.slice(4, 4 + laenge) as Uint8Array<ArrayBuffer>;
            puffer = puffer.slice(4 + laenge);
          }

          if (neuestes && gemalt) {
            gemalt = false;
            requestAnimationFrame(malen);
          }
        }
      } catch {
        // Abgebrochen (Fenster zu) -- kein Fehler.
      }
    },
    []
  );

  // Ton von der Profilseite. Das Bild traegt keinen -- es ist eine
  // Bildfolge. Der Ton kommt deshalb ueber eine eigene Leitung, genau wie
  // bei der Buehne.
  const profilTon = useCallback(
    async (): Promise<{ ok: boolean; angebot?: string; error?: string }> => {
      const session = sessionRef.current;
      if (!session) return { ok: false, error: "No active research session." };
      try {
        const res = await fetch(`${SESSION_SERVER_URL}/sessions/${session.sessionId}/profil-ton`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionSecret: session.sessionSecret }),
        });
        const body = await res.json();
        return { ok: !!body.ok, angebot: body.angebot, error: body.error };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "Couldn't start audio." };
      }
    },
    []
  );

  const profilTonAntwort = useCallback(async (sdp: string): Promise<void> => {
    const session = sessionRef.current;
    if (!session) return;
    await fetch(`${SESSION_SERVER_URL}/sessions/${session.sessionId}/profil-ton-antwort`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionSecret: session.sessionSecret, sdp }),
    }).catch(() => {});
  }, []);

  const profilBedienen = useCallback(
    async (art: "scrollen" | "klick" | "zurueck" | "schweben", x = 0, y = 0): Promise<{ ok: boolean; bild?: string; error?: string }> => {
      const session = sessionRef.current;
      if (!session) return { ok: false, error: "No active research session." };
      try {
        const res = await fetch(`${SESSION_SERVER_URL}/sessions/${session.sessionId}/profil-bedienen`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionSecret: session.sessionSecret, art, x, y }),
        });
        const body = await res.json();
        return { ok: !!body.ok, bild: body.bild, error: body.error };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "Something went wrong on the profile." };
      }
    },
    []
  );

  // Mit der Kennung des Oeffnens: so macht ein verspaetetes "zu" nicht die
  // Seite zu, die inzwischen jemand anderes aufgemacht hat.
  // Welches Reel ist in der Profil-Buehne gerade geoeffnet? Ohne "holen"
  // nur der Code (fragt Instagram nicht); mit "holen" das Reel in genau der
  // Form, die auch der Feed liefert -- damit es durch dieselbe
  // Speicherfunktion geht (13.11.2026).
  const profilAktuell = useCallback(
    async (holen: boolean): Promise<{ code: string | null; video?: ReelVideo; error?: string }> => {
      const session = sessionRef.current;
      if (!session) return { code: null };
      try {
        const res = await fetch(`${SESSION_SERVER_URL}/sessions/${session.sessionId}/profil-aktuell`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionSecret: session.sessionSecret, wert: holen ? "holen" : null }),
        });
        const body = await res.json();
        const code = typeof body.code === "string" ? body.code : null;
        if (!holen || !body.reel) return { code, error: body.error };
        return { code, video: liveReelToVideo(body.reel as RawLiveReel, "instagram") };
      } catch (err) {
        return { code: null, error: err instanceof Error ? err.message : "Couldn't read the open reel." };
      }
    },
    []
  );

  const profilSchliessen = useCallback(async (lauf?: string | null): Promise<void> => {
    const session = sessionRef.current;
    if (!session || !lauf) return;
    await fetch(`${SESSION_SERVER_URL}/sessions/${session.sessionId}/profil-schliessen`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionSecret: session.sessionSecret, wert: lauf }),
    }).catch(() => {});
  }, []);

  // Alle Antworten auf einen Kommentar nachladen ("View all N replies").
  const antwortenLaden = useCallback(
    async (reelId: string, kommentarId: string): Promise<{ available: boolean; comments: LiveComment[] }> => {
      const session = sessionRef.current;
      if (!session) return { available: false, comments: [] };
      try {
        const res = await fetch(`${SESSION_SERVER_URL}/sessions/${session.sessionId}/antworten`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionSecret: session.sessionSecret, reelId, wert: kommentarId }),
        });
        const body = await res.json();
        return { available: !!body.available, comments: Array.isArray(body.comments) ? body.comments : [] };
      } catch {
        return { available: false, comments: [] };
      }
    },
    []
  );

  // A real platform action on the real connected account (see
  // session-server.mjs's Session.follow) — same shape as like().
  const follow = useCallback(async (): Promise<{ following: boolean; error?: string }> => {
    const session = sessionRef.current;
    if (!session) return { following: false, error: "No active research session." };
    try {
      const res = await fetch(`${SESSION_SERVER_URL}/sessions/${session.sessionId}/follow`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionSecret: session.sessionSecret }),
      });
      const body = await res.json();
      return { following: !!body.following, error: body.error };
    } catch (err) {
      return { following: false, error: err instanceof Error ? err.message : "Couldn't follow this creator." };
    }
  }, []);

  // A real platform action on the real connected account (see
  // session-server.mjs's Session.block) — never a local-only hide.
  const block = useCallback(async (): Promise<{ blocked: boolean; error?: string }> => {
    const session = sessionRef.current;
    if (!session) return { blocked: false, error: "No active research session." };
    try {
      const res = await fetch(`${SESSION_SERVER_URL}/sessions/${session.sessionId}/block`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionSecret: session.sessionSecret }),
      });
      const body = await res.json();
      return { blocked: !!body.blocked, error: body.error };
    } catch (err) {
      return { blocked: false, error: err instanceof Error ? err.message : "Couldn't block this creator." };
    }
  }, []);

  // Read-only, on-demand only (see CommentsPanel — it only calls this once
  // the VA has stayed on a reel for a few seconds with the panel open,
  // never for every reel while scrolling). reelId is passed back through so
  // the caller can discard a response that arrives after the VA has since
  // moved to a different reel, the same defensive check next()/prev() use.
  const fetchComments = useCallback(
    async (
      reelId: string,
      sourceUrl: string,
      // Fortsetzungsmarke fuers Nachladen beim Scrollen -- null heisst "von
      // vorn".
      abMarke?: string | null,
      // Instagrams eigene Kommentar-Sortierung (For you / Newest /
      // Meta Verified). Leer heisst: Instagrams Normalfall, also "For you".
      sortierung?: KommentarSortierung | null
    ): Promise<{ available: boolean; comments: LiveComment[]; reelId: string; error?: string; naechste?: string | null }> => {
      const session = sessionRef.current;
      if (!session) return { available: false, comments: [], reelId, error: "No active research session." };
      try {
        const res = await fetch(`${SESSION_SERVER_URL}/sessions/${session.sessionId}/comments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionSecret: session.sessionSecret, reelId, sourceUrl, wert: abMarke ?? null, sortierung: sortierung ?? null }),
        });
        const body = await res.json();
        return {
          available: !!body.available,
          comments: Array.isArray(body.comments) ? body.comments : [],
          reelId,
          error: body.error,
          naechste: typeof body.naechste === "string" ? body.naechste : null,
        };
      } catch (err) {
        return {
          available: false,
          comments: [],
          reelId,
          error: err instanceof Error ? err.message : "Couldn't load comments for this reel.",
        };
      }
    },
    []
  );

  // A VA closing the tab (not just navigating within ReelForge) should end
  // the session too. Neither event is guaranteed to fire or to finish its
  // fetch before the page is actually torn down (pagehide fires more
  // reliably than beforeunload in some browsers, so both are wired), which
  // is exactly why Connector's own heartbeat timeout — now 15s between
  // beats, ~45s to close an unresponsive session — is the real backstop,
  // not a nice-to-have: it's what actually guarantees "closing the tab ends
  // the session soon" regardless of whether either of these fires.
  useEffect(() => {
    function handleUnload() {
      // See wakingRef's own comment: wakeConnector()'s custom-scheme
      // hand-off can itself trigger a spurious pagehide that never actually
      // unloads the page. Nothing is held yet during that window anyway, so
      // skipping is safe -- and necessary, since running endSession() here
      // for real would silently corrupt the still-in-progress wake/countdown
      // flow underneath it.
      // TEMPORARY diagnostic log -- see setStatus's own comment.
      console.log(`[live-session] handleUnload fired, waking=${wakingRef.current} @ ${performance.now().toFixed(1)}ms`);
      if (wakingRef.current) return;
      void endSession();
    }
    window.addEventListener("beforeunload", handleUnload);
    window.addEventListener("pagehide", handleUnload);
    return () => {
      window.removeEventListener("beforeunload", handleUnload);
      window.removeEventListener("pagehide", handleUnload);
    };
  }, [endSession]);

  // The fast path back from a backgrounded tab — don't just wait for the
  // next (possibly still-throttled right after becoming visible again)
  // heartbeat tick. The moment the tab is actually visible again, check the
  // session immediately: if it's gone, recover right away instead of
  // leaving the VA looking at a stale reel (or a stuck loader, if a
  // navigation was already in flight) for however long it takes the
  // regular interval to notice.
  useEffect(() => {
    function onVisible() {
      if (document.visibilityState !== "visible") return;
      const s = sessionRef.current;
      if (!s) return;
      fetch(`${SESSION_SERVER_URL}/sessions/${s.sessionId}/heartbeat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionSecret: s.sessionSecret }),
      })
        .then((res) => {
          if (res.ok || sessionRef.current !== s) return;
          if (isSessionGoneStatus(res.status)) void beginSession(s.accountId, platformRef.current);
          else fallBackToNeedsConnector(s.accountId, platformRef.current);
        })
        .catch(() => {
          if (sessionRef.current !== s) return;
          fallBackToNeedsConnector(s.accountId, platformRef.current);
        });
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [beginSession, fallBackToNeedsConnector]);

  useEffect(() => () => void endSession(), [endSession]);

  // "Close Connector" (04.12.2026, Emre): laeuft eine Recherche, wird sie
  // zuerst sauber beendet (Sperre des Kontos frei, Connector quittiert die
  // Sitzung), danach wird der Connector gebeten, sich ganz zu schliessen.
  // "zu_alt": der installierte Connector kennt den Befehl noch nicht.
  const connectorSchliessen = useCallback(async (): Promise<"ok" | "zu_alt" | "fehler"> => {
    if (sessionRef.current) await endSession();
    try {
      const res = await fetch(`${SESSION_SERVER_URL}/beenden`, { method: "POST", signal: AbortSignal.timeout(4000) });
      if (res.ok) return "ok";
      if (res.status === 404) return "zu_alt";
      return "fehler";
    } catch {
      return "fehler";
    }
  }, [endSession]);

  function uebernehmeLiveReel(roh: RawLiveReel | null) {
    setCurrentReel(roh ? liveReelToVideo(roh, platformRef.current) : null);
  }

  return {
    sitzung,
    // V2: nach einem Wisch in Instagrams eigenem Tab sagt der Connector, was
    // jetzt zu sehen ist. Ohne das zeigte die Karte weiter das Reel von
    // vorhin -- und ein Like traefe das falsche.
    uebernehmeLiveReel,
    currentReel,
    hasPrev,
    status,
    error,
    wakeCountdown,
    lockedByLabel,
    navBusy,
    startSession,
    endSession,
    checkInitialReachability,
    connectorSchliessen,
    next,
    prev,
    like,
    repost,
    kommentieren,
    antwortenLaden,
    profilOeffnen,
    profilStrom,
    profilTon,
    profilTonAntwort,
    profilBedienen,
    profilSchliessen,
    profilAktuell,
    follow,
    block,
    fetchComments,
    retryWithWake,
    startResearchFromClick,
  };
}
