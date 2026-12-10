import { useEffect, useMemo, useRef, useState } from "react";
import { Auftritt } from "../shared/v3";
import { Search, Shuffle, RefreshCw, Bookmark, FolderOpen, SlidersHorizontal, Info, CloudOff, ChevronDown, Loader2, CornerDownLeft, Sparkles, X, Play } from "../../lib/icons";
import { searchReels, fetchProfileReels, fetchMoreProfileReels } from "../../lib/searchReels";
import { classifyContentStyle } from "../../lib/contentStyleClassifier";
import type { Creator, Platform, ReelProfileInfo, ReelVideo } from "../../types";
import type { CollectionsStore } from "../../state/useCollectionsStore";
import { CreatorSelector } from "./CreatorSelector";
import { FilterDrawer } from "./FilterDrawer";
import { HeroReelRails, RAIL_IMAGES } from "./HeroReelRail";
import { RotatingMicrocopy } from "./RotatingMicrocopy";
import { SavedCollectionsPopover } from "./SavedCollectionsPopover";
import { SavePanel } from "./SavePanel";
import { VideoGrid } from "./VideoGrid";
import { ProfilePlatformDropdown } from "./ProfilePlatformDropdown";
import { ProfileHeader } from "./ProfileHeader";
import { ReelDetailModal } from "./ReelDetailModal";
import { DEFAULT_FILTERS, countActiveFilters, type HubFilters } from "./filterTypes";
import "../../styles/familie.css";

// Familie (03.12.2026): der Hub behaelt genau seine Form -- Kopf, Linien,
// Schrift, runde Pillen, Groessen. Getauscht sind nur Farben und Flaechen:
// dieselbe Flaeche, dieselben Haarlinien und dasselbe Gold wie das Dashboard
// (styles/familie.css). Kein Goldring mehr um Felder und Knoepfe.
const HUB_CARD_BORDER = "rgba(255,255,255,0.075)";
const HUB_CARD_STYLE: React.CSSProperties = {
  background: "linear-gradient(180deg, #19191c, #121214)",
  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.05), 0 6px 14px -10px rgba(0,0,0,0.6)",
};
const HUB_PANEL_STYLE: React.CSSProperties = {
  background: "#141416",
  borderColor: "rgba(255,255,255,0.075)",
};

// The Hub is an OFM research workspace, not a general social search box —
// these are the default entry points, and their specificity matters more
// than it looks. A bare word like "gym" or "beach" is broad enough to pull
// in ads, coaching sales pitches, and pro-athlete highlight clips alongside
// the real creator content (confirmed by inspecting live results before
// writing this list). A phrase that names an actual creator-format hook
// ("get ready with me", "boyfriend does my makeup") searches far more
// narrowly and came back dramatically more relevant in the same testing.
//
// The litmus test for anything on this list: would an OFM agency actually
// save this as an idea because it could be RECREATED as entertaining
// creator content? A demographic/aesthetic label ("cute blonde girl",
// "beach aesthetic", "golden hour") or a bare lifestyle topic ("life
// update", "travel diary", "apartment tour") fails that test — there's no
// hook or scene to adapt, just a vibe or a category. A format, POV,
// reaction, prank, confession, ranking, or story beat passes it, because
// it's a repeatable bit any creator (a woman, a man, a couple, friends) can
// actually shoot. So the chips lean entirely on named, adaptable formats
// across the angles an OFM team actually works in: hooks/POVs, beauty,
// fitness, dating/couple dynamics, talking/confession content, fashion,
// and relatable situational comedy. Six are shown at a time, randomly
// sampled from this pool on load and on Refresh, so the entry points
// themselves feel fresh across visits instead of the same six forever.
const NICHE_CHIP_POOL = [
  "Get ready with me",
  "Boyfriend does my makeup",
  "Couple morning routine",
  "Storytime confession",
  "Rant to camera",
  "Boyfriend prank",
  "First date POV",
  "Home workout POV",
  "Makeup transformation",
  "Outfit try-on haul",
  "A day in my life",
  "Talking storytime",
  "Rating my exes",
  "POV: red flag or not",
  "Reacting to old photos",
  "Guess my age challenge",
  "Would you rather with my partner",
  "Ranking my green flags",
  "Partner reacts to my ex",
  "Telling my most embarrassing story",
  "POV: the text that changed everything",
  "Couple does a task swap",
  "Rating strangers' outfits, no judgment",
  "Confessing my most toxic trait",
  "Recreating our first date",
  "POV: coworker walks in",
  "Worst date storytime",
  "Golf trick shot fails",
  "Girl math explained",
  "Couple reveals who's more toxic",
];

// Fuenf Reel-Karten als aufgefaechertes Blatt -- Leerzustand und
// Ladezustand des Hubs teilen dieselbe Komposition, damit der Wechsel ruhig
// wirkt (03.12.2026). Die Karten zeigen echte Reel-Vorschaubilder aus dem
// festen Deko-Satz der Kopf-Bahnen (keine Live-Daten), aussen dunkler und
// unschaerfer, in der Mitte klar mit Goldrahmen -- so sieht man, was hier
// gleich steht. Beim Laden laeuft ein Lichtstreif darueber.
const GEIST_MASS = [
  { w: 124, h: 220, hell: 0.62, unschaerfe: 0, deck: 1 },
  { w: 106, h: 188, hell: 0.42, unschaerfe: 0.6, deck: 0.85 },
  { w: 92, h: 164, hell: 0.3, unschaerfe: 1.2, deck: 0.6 },
];

function GeisterKarten({ laedt }: { laedt: boolean }) {
  const bilder = useMemo(() => {
    const start = Math.floor(Math.random() * RAIL_IMAGES.length);
    return [0, 7, 14, 21, 28].map((n) => RAIL_IMAGES[(start + n) % RAIL_IMAGES.length]);
  }, []);
  return (
    <div className="flex items-end gap-4" aria-hidden>
      {bilder.map((src, i) => {
        const abstand = Math.abs(i - 2);
        const m = GEIST_MASS[abstand];
        const mitte = i === 2;
        return (
          <div
            key={i}
            className={laedt ? "" : "hub-geist-ein"}
            style={{
              ["--geist-von-x" as string]: `${(2 - i) * 60}px`,
              ["--geist-ein-verzug" as string]: `${80 + abstand * 110}ms`,
            }}
          >
            <div style={{ transform: `rotate(${(i - 2) * 4}deg) translateY(${abstand * 8}px)`, transformOrigin: "50% 100%" }}>
              <div
                className={`relative rounded-[14px] overflow-hidden${laedt ? " hub-geist-laedt" : " hub-geist-schwebt"}`}
                style={{
                  width: m.w,
                  height: m.h,
                  opacity: m.deck,
                  background: "#141416",
                  boxShadow: mitte
                    ? "inset 0 0 0 1px rgba(234,192,136,0.55), 0 0 0 1px rgba(0,0,0,0.6), 0 26px 50px -22px rgba(0,0,0,0.95), 0 18px 40px -20px rgba(211,148,72,0.45)"
                    : "inset 0 0 0 1px rgba(255,255,255,0.09), 0 20px 40px -22px rgba(0,0,0,0.9)",
                  ["--geist-verzug" as string]: `${i * 140}ms`,
                  ["--geist-hub" as string]: mitte ? "-7px" : abstand === 1 ? "-4px" : "-2.5px",
                  ["--geist-takt" as string]: `${4.6 + abstand * 0.7}s`,
                  ["--geist-schwebe-verzug" as string]: `${900 + i * 260}ms`,
                }}
              >
                <img
                  src={src}
                  alt=""
                  loading="lazy"
                  className="absolute inset-0 h-full w-full object-cover"
                  style={{ filter: `brightness(${m.hell}) saturate(0.85)${m.unschaerfe ? ` blur(${m.unschaerfe}px)` : ""}`, transform: m.unschaerfe ? "scale(1.04)" : undefined }}
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
                <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.25) 0%, transparent 30%, transparent 55%, rgba(0,0,0,0.8) 100%)" }} />
                <span className="absolute left-3 right-8 bottom-[22px] h-[5px] rounded-full bg-white/[0.16]" />
                <span className="absolute left-3 right-14 bottom-3 h-[5px] rounded-full bg-white/[0.1]" />
                {mitte ? (
                  <>
                    <span className="absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full bg-black/45 backdrop-blur-sm shadow-[inset_0_0_0_1px_rgba(234,192,136,0.45)]">
                      {laedt ? (
                        <>
                          <span className="absolute inset-0 rounded-full border border-[#D39448]/30 animate-ping" />
                          <Sparkles size={16} className="relative text-[#EAC088]" />
                        </>
                      ) : (
                        <Search size={17} className="hub-geist-lupe text-[#EAC088]" />
                      )}
                    </span>
                    <Bookmark size={13} className="absolute right-3 bottom-[11px] text-[#EAC088]" />
                  </>
                ) : (
                  abstand === 1 && (
                    <Play size={14} className="absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 fill-white/30 text-white/40" />
                  )
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Dieselben drei Stufen wie im gemeinsamen Raster (VideoGrid), hier
// nachgebaut, damit das gemeinsame Bauteil unberuehrt bleibt.
const LADE_STUFEN = ["Scanning the feed…", "Keeping only the strongest hooks…", "Dealing your cards…"];
function useLadeStufe(aktiv: boolean): string {
  const [stufe, setStufe] = useState(0);
  useEffect(() => {
    if (!aktiv) {
      setStufe(0);
      return;
    }
    const id = window.setInterval(() => setStufe((n) => (n + 1) % LADE_STUFEN.length), 1400);
    return () => window.clearInterval(id);
  }, [aktiv]);
  return LADE_STUFEN[stufe];
}

function pickRandomChips(pool: string[], count: number): string[] {
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

// The grid's intended size for one keyword-search batch — kept as one named
// constant so the freshness/backfill logic below and the request itself
// (searchReels always asks for 24) can't silently drift apart.
const DISCOVERY_BATCH_SIZE = 24;
// How many extra server round-trips runSearch is allowed to make, beyond
// the first, to backfill past videos this session has already shown for the
// same platform+keyword — bounded so a heavily-repeated search/Shuffle can't
// chain into a long wait; a smaller-than-24 batch is an acceptable, honest
// outcome once this cap is hit rather than forcing more requests.
const MAX_FRESHNESS_ROUNDS = 2;

// Rohe Datenbank-Meldungen gehoeren nicht ins Speichern-Fenster (26.11.2026).
const CREATE_FAILED = "Couldn't create that collection. Please try again.";

export function CreativityHubPage({
  creators,
  creatorsError,
  collectionsStore,
  onOpenCollection,
  active = true,
}: {
  creators: Creator[];
  creatorsError?: string | null;
  collectionsStore: CollectionsStore;
  onOpenCollection: (collectionId: string) => void;
  // False while this page is kept mounted but hidden behind another route —
  // only used to pause any playing reel video, never to reset state.
  active?: boolean;
}) {
  const [selectedCreator, setSelectedCreator] = useState<Creator | null>(creators[0] ?? null);
  const [query, setQuery] = useState("");
  const [displayedChips, setDisplayedChips] = useState<string[]>(() => pickRandomChips(NICHE_CHIP_POOL, 6));
  const [focused, setFocused] = useState(false);
  const [videos, setVideos] = useState<ReelVideo[]>([]);
  // Kept fully independent per button — sharing one flag made both icons
  // spin no matter which button was actually clicked.
  const [refreshSpinning, setRefreshSpinning] = useState(false);
  const [shuffleSpinning, setShuffleSpinning] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  // Welche Plattform beim Fehler gefragt war. Instagram ueber den Anbieter
  // (TikHub) faellt immer wieder mal aus, TikTok praktisch nie -- dann soll
  // dastehen "Instagram ist gerade gestoert", nicht "Research macht Pause"
  // (Emre, 12.11.2026).
  const [searchErrorPlatform, setSearchErrorPlatform] = useState<"all" | Platform | null>(null);
  const [platformNotice, setPlatformNotice] = useState<string | null>(null);
  const [lastAction, setLastAction] = useState<{ kind: "search" | "profile"; value: string } | null>(null);
  const [profileHandle, setProfileHandle] = useState("");
  const [profilePlatform, setProfilePlatform] = useState<Platform>("tiktok");
  const [profile, setProfile] = useState<ReelProfileInfo | null>(null);
  const [profileSecUid, setProfileSecUid] = useState<string | null>(null);
  const [profileCursor, setProfileCursor] = useState<string | null>(null);
  const [profileHasMore, setProfileHasMore] = useState(false);
  // True only when TikHub genuinely couldn't retrieve this profile's reels
  // (after real retries and a fallback source) — distinct from a profile
  // that just has zero reels, which stays false with an empty `videos`.
  const [profileReelsUnavailable, setProfileReelsUnavailable] = useState(false);
  // True when `videos` is real but incomplete because the server stopped
  // backfilling early after a genuine provider failure — never silently
  // presented as if it were the whole batch.
  const [profileResultsPartial, setProfileResultsPartial] = useState(false);
  const [searchCursor, setSearchCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [filters, setFilters] = useState<HubFilters>(DEFAULT_FILTERS);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [savePanelVideo, setSavePanelVideo] = useState<ReelVideo | null>(null);
  const quickSavingIdsRef = useRef<Set<string>>(new Set());
  const [savedPopoverOpen, setSavedPopoverOpen] = useState(false);
  const [detailVideoId, setDetailVideoId] = useState<string | null>(null);
  // Ids already shown this session, per "platform:query" key — lets a fresh
  // search or Shuffle on the same keyword silently skip past videos the user
  // has already seen instead of re-showing them, without needing any server-
  // side session state. Cleared only on Refresh (see handleRefresh below);
  // switching keywords or platforms just starts a new, empty key.
  const seenIdsRef = useRef<Map<string, Set<string>>>(new Map());
  // Bumped at the start of every fetch that can replace `videos` (runSearch,
  // loadVideos, and the profile Shuffle branch below). A search/Shuffle can
  // take a few real seconds now that the loading state is meant to stay
  // visible that whole time — long enough that a user can fire a second
  // search before the first resolves (new keyword, another chip, Shuffle
  // again). Without this, an OLDER request resolving AFTER a newer one would
  // silently overwrite the newer results, or flip `searching` back to false
  // early — both look identical to "old results came back" from the user's
  // side. Each fetch captures its own id and only commits `videos`/
  // `searching`/etc. if it's still the most recent one by the time it
  // resolves; a superseded request's response is discarded outright.
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (!creators.some((c) => c.id === selectedCreator?.id)) {
      setSelectedCreator(creators[0] ?? null);
    }
  }, [creators, selectedCreator]);

  const ladeStufe = useLadeStufe(searching);
  const activeFilterCount = countActiveFilters(filters);

  // Ground truth for Used/Saved — cross-referenced against every concept
  // already saved anywhere in this workspace (by sourceUrl), not a
  // session-only flag. A video saved last week still shows as Saved today
  // if it resurfaces in a new search or Shuffle.
  const { savedSourceUrls, usedSourceUrls } = useMemo(() => {
    const saved = new Set<string>();
    const used = new Set<string>();
    for (const c of collectionsStore.collections) {
      for (const concept of c.concepts) {
        if (concept.video.sourceUrl) saved.add(concept.video.sourceUrl);
        if (concept.status === "Used" && concept.video.sourceUrl) used.add(concept.video.sourceUrl);
      }
    }
    return { savedSourceUrls: saved, usedSourceUrls: used };
  }, [collectionsStore.collections]);

  const filtered = useMemo(() => {
    let list = videos.filter((v) => {
      if (filters.platform !== "all" && v.platform !== filters.platform) return false;
      if (filters.length === "0-5" && !(v.durationSec <= 5)) return false;
      if (filters.length === "6-9" && !(v.durationSec >= 6 && v.durationSec <= 9)) return false;
      if (filters.length === "10-12" && !(v.durationSec >= 10 && v.durationSec <= 12)) return false;
      if (filters.contentStyle !== "any") {
        const style = v.contentStyle ?? classifyContentStyle(v.caption, v.tags);
        if (style !== filters.contentStyle) return false;
      }
      const isUsed = v.used || usedSourceUrls.has(v.sourceUrl);
      if (filters.used === "used" && !isUsed) return false;
      if (filters.used === "unused" && isUsed) return false;
      const isSaved = v.saved || savedSourceUrls.has(v.sourceUrl);
      if (filters.savedState === "saved" && !isSaved) return false;
      if (filters.savedState === "unsaved" && isSaved) return false;
      if (filters.views === "10k" && v.viewsRaw < 10000) return false;
      if (filters.views === "50k" && v.viewsRaw < 50000) return false;
      if (filters.views === "100k" && v.viewsRaw < 100000) return false;
      return true;
    });

    if (filters.sort === "recent") {
      list = [...list].sort((a, b) => (a.postedDaysAgo ?? Infinity) - (b.postedDaysAgo ?? Infinity));
    } else if (filters.sort === "mostViewed") {
      list = [...list].sort((a, b) => b.viewsRaw - a.viewsRaw);
    }

    return list;
  }, [videos, filters, savedSourceUrls, usedSourceUrls]);

  // Gallery position within the currently displayed grid — derived from the
  // live `filtered` list (not a frozen snapshot) so the modal's saved state
  // and prev/next boundaries always match what's actually on screen.
  const detailIndex = filtered.findIndex((v) => v.id === detailVideoId);
  const detailVideo = detailIndex >= 0 ? filtered[detailIndex] : null;

  // Shared by profile-based research — one gives real videos or a provider
  // error, the caller decides what "success" means for its own UI copy.
  // Keyword search has its own fetch loop (runSearch, below) since it also
  // needs freshness backfill that profile lookup doesn't.
  async function loadVideos(
    fetcher: () => Promise<{
      results: ReelVideo[];
      error?: string;
      profile?: ReelProfileInfo;
      secUid?: string;
      cursor?: string;
      hasMore?: boolean;
      reelsUnavailable?: boolean;
      partial?: boolean;
    }>,
    opts: { isProfile: true }
  ) {
    const requestId = ++requestIdRef.current;
    setSearching(true);
    setSearchError(false);
    if (opts.isProfile) {
      setProfileReelsUnavailable(false);
      setProfileResultsPartial(false);
    }
    const res = await fetcher();
    // A newer search/profile lookup/Shuffle has started since this one was
    // fired — this response is stale, discard it rather than let it
    // overwrite what the user actually asked for next.
    if (requestId !== requestIdRef.current) return;
    // Every failure from a real call today is the provider, not us — show one
    // calm, on-brand message rather than the raw provider error text, so an
    // upstream outage never makes the page itself look broken. The raw reason
    // still goes to the console for us to debug, never to the client UI.
    if (res.error) {
      console.error("[search-reels] provider error:", res.error);
      setSearchError(true);
      setSearchErrorPlatform(profilePlatform);
      setVideos([]);
      setProfile(null);
      setProfileSecUid(null);
      setProfileCursor(null);
      setProfileHasMore(false);
    } else {
      setSearchError(false);
      setVideos(res.results);
      setProfile(res.profile ?? null);
      setProfileSecUid(res.secUid ?? null);
      setProfileCursor(res.cursor ?? null);
      setProfileHasMore(!!res.hasMore);
      setProfileReelsUnavailable(!!res.reelsUnavailable);
      setProfileResultsPartial(!!res.partial);
    }
    setSearching(false);
  }

  function seenIdsFor(key: string): Set<string> {
    let set = seenIdsRef.current.get(key);
    if (!set) {
      set = new Set();
      seenIdsRef.current.set(key, set);
    }
    return set;
  }

  // Keyword search's own fetch loop — separate from loadVideos because it
  // needs to do more than one thing a single fetch can't: skip videos this
  // session has already shown for the same platform+keyword (so a repeated
  // search or a Shuffle never just re-shows the same batch) and, if that
  // skip leaves the batch short, transparently pull another page to
  // backfill it, up to MAX_FRESHNESS_ROUNDS — capped so a heavily-repeated
  // search can't chain into a long wait; landing short of a full batch once
  // that cap is hit is an honest outcome, not a bug to paper over.
  //
  // `cursorOverride` lets Shuffle continue from the last known page instead
  // of restarting at page 1 (though restarting is also safe now — the seen-
  // id filter transparently skips anything already shown either way).
  // `platformOverride` is only passed by the platform pill's own click
  // handler — reading straight off the just-clicked value avoids a stale-
  // state race with setFilters.
  async function runSearch(q: string, cursorOverride?: string, platformOverride?: "all" | Platform) {
    const trimmed = q.trim();
    if (!trimmed) return;
    const requestId = ++requestIdRef.current;
    const platform = platformOverride ?? filters.platform;
    setPlatformNotice(null);
    setLastAction({ kind: "search", value: trimmed });
    setProfile(null);
    setProfileSecUid(null);
    setProfileCursor(null);
    setProfileHasMore(false);

    setSearching(true);
    setSearchError(false);

    const seen = seenIdsFor(`${platform}:${trimmed.toLowerCase()}`);
    const collected: ReelVideo[] = [];
    const collectedIds = new Set<string>();
    let cursor = cursorOverride;
    let hasMore = true;
    let hadError = false;

    for (
      let round = 0;
      round < MAX_FRESHNESS_ROUNDS && collected.length < DISCOVERY_BATCH_SIZE && hasMore;
      round++
    ) {
      const res = await searchReels(platform, trimmed, cursor);
      // A newer search/Shuffle has started since this one was fired — stop
      // backfilling and discard whatever this stale request already has;
      // whichever call is still current owns the grid and the loading state.
      if (requestId !== requestIdRef.current) return;
      if (res.error) {
        console.error("[search-reels] provider error:", res.error);
        hadError = true;
        break;
      }
      for (const v of res.results) {
        if (collected.length >= DISCOVERY_BATCH_SIZE) break;
        if (seen.has(v.id) || collectedIds.has(v.id)) continue;
        collectedIds.add(v.id);
        collected.push(v);
      }
      cursor = res.cursor;
      hasMore = !!res.hasMore;
    }
    if (requestId !== requestIdRef.current) return;

    if (hadError && collected.length === 0) {
      setSearchError(true);
      setSearchErrorPlatform(platform);
      setVideos([]);
      setSearchCursor(null);
    } else {
      setSearchError(false);
      for (const v of collected) seen.add(v.id);
      setVideos(collected);
      setSearchCursor(cursor ?? null);
    }
    setSearching(false);
  }

  // Profile-based research: a public creator's own recent reels, independent
  // of the keyword search endpoint.
  async function runProfileLookup(handle: string) {
    const trimmed = handle.trim();
    if (!trimmed) return;
    setPlatformNotice(null);
    setLastAction({ kind: "profile", value: trimmed });
    await loadVideos(() => fetchProfileReels(profilePlatform, trimmed), { isProfile: true });
  }

  // Fetches the next page of the same creator's reels and appends them —
  // fast first batch on lookup, then the user pulls in more only as needed.
  async function loadMoreProfileVideos() {
    if (!profileSecUid || !profileCursor || !profileHasMore || loadingMore) return;
    setLoadingMore(true);
    const { results, error, cursor, hasMore, partial } = await fetchMoreProfileReels(
      profilePlatform,
      profileSecUid,
      profileCursor
    );
    if (error) {
      console.error("[search-reels] provider error (load more):", error);
      setProfileHasMore(false);
    } else {
      setProfileResultsPartial(!!partial);
      // TikHub's cursor can land back on the last item of the previous page —
      // drop anything we've already got rather than showing/saving a duplicate.
      let addedCount = 0;
      setVideos((prev) => {
        const seen = new Set(prev.map((v) => v.id));
        const fresh = results.filter((v) => !seen.has(v.id));
        addedCount = fresh.length;
        return [...prev, ...fresh];
      });
      // A cursor that isn't advancing and returns nothing new is effectively
      // the end, even if the provider still claims hasMore — stop rather than
      // let "Load more" spin forever on a stuck page.
      const stuck = addedCount === 0 && (cursor ?? null) === profileCursor;
      setProfileCursor(cursor ?? null);
      setProfileHasMore(!!hasMore && !stuck);
    }
    setLoadingMore(false);
  }

  // Re-runs whatever's currently open — used only by the outage card's Retry,
  // which needs to actually retry the failed fetch, not reset the Hub.
  function retryLastAction() {
    if (!lastAction) return;
    void (lastAction.kind === "search" ? runSearch(lastAction.value) : runProfileLookup(lastAction.value));
  }

  // Refresh: unconditionally resets the Hub back to its default home
  // state — clears the active keyword/profile and every result, regardless
  // of what's currently open. It never re-fetches a batch of the same topic
  // (that's Shuffle's job, entirely separate below).
  function handleRefresh() {
    // Invalidates any search/profile/shuffle fetch still in flight — without
    // this, one could resolve after Refresh and quietly repopulate the grid
    // it just cleared back to the Hub's home state.
    requestIdRef.current++;
    setRefreshSpinning(true);
    // A cancel-search click during a still-in-flight fetch is the one caller
    // of this function where `searching` is true — loadVideos' own
    // setSearching(false) never runs for it, since the requestId bump just
    // above makes it stale and loadVideos bails out early instead.
    setSearching(false);
    setLastAction(null);
    setVideos([]);
    setSearchError(false);
    setPlatformNotice(null);
    setQuery("");
    setProfileHandle("");
    setProfile(null);
    setProfileSecUid(null);
    setProfileCursor(null);
    setProfileHasMore(false);
    setProfileReelsUnavailable(false);
    setSearchCursor(null);
    setDetailVideoId(null);
    // Back to a genuinely blank slate — forget which videos have already
    // been shown this session, so it's not "remembered" across a Refresh.
    seenIdsRef.current.clear();
    // Fresh set of suggested niches too, so the home state doesn't feel
    // like the same six chips forever.
    setDisplayedChips(pickRandomChips(NICHE_CHIP_POOL, 6));
    window.setTimeout(() => setRefreshSpinning(false), 280);
  }

  // Shuffle: keeps the active keyword/profile exactly as-is and swaps in a
  // DIFFERENT batch for it — the next cursor page of the same search
  // keyword or the same profile, never the identical results twice in a
  // row, and never resetting the Hub (that's Refresh's job, above). From
  // home (no active search) it shuffles in a fresh random niche instead.
  function handleShuffle() {
    if (lastAction?.kind === "search") {
      setShuffleSpinning(true);
      setDetailVideoId(null);
      // Continuing from the last cursor when we have one skips straight to
      // unseen territory faster, but even a page-1 restart (no cursor) is
      // safe now — runSearch's own seen-id filter skips anything already
      // shown either way, so this never just re-shows the same batch.
      void runSearch(lastAction.value, searchCursor ?? undefined).finally(() => setShuffleSpinning(false));
      return;
    }
    if (lastAction?.kind === "profile") {
      setShuffleSpinning(true);
      setDetailVideoId(null);
      if (profileSecUid && profileHasMore && profileCursor) {
        void (async () => {
          const requestId = ++requestIdRef.current;
          setSearching(true);
          const { results, error, cursor, hasMore } = await fetchMoreProfileReels(
            profilePlatform,
            profileSecUid,
            profileCursor
          );
          // Only commit if nothing newer (another Shuffle, a new search, a
          // fresh profile lookup) has started in the meantime — otherwise
          // this stale response would clobber whatever the user asked for
          // next, or falsely mark the newer request's loading as finished.
          if (requestId === requestIdRef.current) {
            if (error) {
              console.error("[search-reels] provider error (shuffle):", error);
              setSearchError(true);
            } else {
              setVideos(results);
              setProfileCursor(cursor ?? null);
              setProfileHasMore(!!hasMore);
            }
            setSearching(false);
          }
          setShuffleSpinning(false);
        })();
      } else {
        // Pagination exhausted (or no cursor yet) — the only "fresh" batch
        // left is the same profile's first page again.
        void runProfileLookup(lastAction.value).finally(() => setShuffleSpinning(false));
      }
      return;
    }
    const next = NICHE_CHIP_POOL[Math.floor(Math.random() * NICHE_CHIP_POOL.length)];
    setQuery(next);
    setShuffleSpinning(true);
    void runSearch(next).finally(() => setShuffleSpinning(false));
  }

  function markSaved(id: string) {
    setVideos((prev) => prev.map((v) => (v.id === id ? { ...v, saved: true } : v)));
  }

  function handleSaveClick(video: ReelVideo) {
    if (video.saved) {
      setVideos((prev) => prev.map((v) => (v.id === video.id ? { ...v, saved: false } : v)));
    } else {
      setSavePanelVideo(video);
    }
  }

  // One-click save straight into the selected creator's "Quick Saves"
  // collection — no picker. Same target collection the SavePanel's own
  // Quick Save button writes to, just without a UI in between.
  // 26.11.2026: "Saved" erst nach bestaetigtem Speichern; ein zweiter Klick,
  // waehrend das Speichern noch laeuft, wird ignoriert. Scheitert es, bleibt
  // der Knopf auf "Save" (der Fehler steht in der Collections-Ansicht, wie
  // bei jedem Speicherfehler).
  async function quickSaveVideo(video: ReelVideo) {
    if (quickSavingIdsRef.current.has(video.id)) return;
    quickSavingIdsRef.current.add(video.id);
    try {
      const quickSaves = collectionsStore.collections.find(
        (c) => c.creatorId === selectedCreator?.id && c.name === "Quick Saves"
      );
      let ok = false;
      if (quickSaves) {
        ok = (await collectionsStore.addVideoToCollection(quickSaves.id, video, undefined, undefined, "Creativity Hub")).ok;
      } else if (selectedCreator) {
        const r = await collectionsStore.createCollection("Quick Saves", selectedCreator.id, "", video, undefined, undefined, "Creativity Hub");
        ok = !!r.id && !r.error;
      }
      if (ok) markSaved(video.id);
    } finally {
      quickSavingIdsRef.current.delete(video.id);
    }
  }

  // The detail modal's Save button is a direct Quick Save (fast, gallery-like
  // browsing) — only an already-saved video still needs the instant toggle-off.
  function handleDetailSaveClick(video: ReelVideo) {
    if (video.saved) {
      handleSaveClick(video);
    } else {
      void quickSaveVideo(video);
    }
  }

  if (!selectedCreator) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center max-w-sm">
          {creatorsError ? (
            <>
              <p className="text-[14px] text-neutral-100">Couldn't load Creators.</p>
              <p className="mt-1.5 text-[12px] text-neutral-500">{creatorsError}</p>
            </>
          ) : (
            <>
              <p className="text-[14px] text-neutral-100">Add a Creator to start discovering concepts.</p>
              <p className="mt-1.5 text-[12px] text-neutral-500">Go to Creators → New Creator.</p>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="rf-fam">
      <main className="sheet flex flex-col">
      {/* Der Hub blendet jetzt beim Oeffnen weich auf, wie Collections,
          Production, Research und das Dashboard. Er war die einzige
          Hauptseite ohne diese Animation -- von Emre bemerkt
          (14.10.2026). */}
      <Auftritt className="flex flex-1 flex-col">
      {/* hero */}
      <div className="relative overflow-hidden rounded-t-[16px] px-10 xl:px-16 2xl:px-24 pt-16 pb-16" style={{ background: "linear-gradient(180deg, #020203 0%, #020203 55%, #0e0e10 100%)" }}>
        <HeroReelRails />
        {/* Dims the decorative reel rails into calm ambient texture instead of
            a competing photo collage — keeps the atmosphere without it
            reading as a separate landing page from the rest of ReelForge. */}
        <div className="pointer-events-none absolute inset-0" style={{ background: "linear-gradient(180deg, #020203 0%, rgba(2,2,3,0.22) 30%, rgba(2,2,3,0.3) 62%, rgba(14,14,16,0.85) 88%, #0e0e10 100%)" }} />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(720px 340px at 50% -20%, rgba(211,148,72,0.06), transparent 65%)",
          }}
        />
        {/* Der schwarze Kopf deckt den feinen Rahmen der Familienflaeche ab --
            hier wird er oben und an den Seiten wieder gezogen, damit Kopf und
            Rest als eine Flaeche lesen (03.12.2026). */}
        <div
          className="pointer-events-none absolute inset-0 z-20 rounded-t-[16px]"
          style={{ boxShadow: "inset 1px 1px 0 rgba(255,255,255,0.06), inset -1px 0 0 rgba(255,255,255,0.06)" }}
        />

        <div className="relative z-10 max-w-3xl xl:max-w-4xl 2xl:max-w-5xl mx-auto text-center">
          <div className="flex items-center justify-center gap-2.5 mb-3">
            {/* Dieselbe Schrift und dasselbe Gold wie das Kuerzel auf
                allen anderen Reitern (KOPF_KUERZEL, 12.10.2026). Nur die
                Anordnung bleibt eigen: hier steht es mittig zwischen zwei
                feinen Strichen, statt links oben. */}
            <span className="h-px w-5 bg-gradient-to-r from-transparent to-[#D39448]/60" />
            <span className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#D39448]">
              Creativity Hub
            </span>
            <span className="h-px w-5 bg-gradient-to-l from-transparent to-[#D39448]/60" />
          </div>
          <h1 className="text-[46px] leading-[1.06] tracking-[-0.01em] font-hub-hero font-medium text-[#f6f5f2]">
            Discover your next{" "}
            <span className="text-gradient-warm">winning concept</span>
          </h1>
          <p className="mt-3.5 text-[14px] text-[#b7b5b0]">
            Curated Reels and TikToks, organized for{" "}
            <span className="text-[#D39448] font-medium">{selectedCreator.name}</span>
          </p>

          {/* Suche (03.12.2026): breiter, mit sichtbarem Gold-Knopf rechts --
              er macht genau dasselbe wie Enter, man muss es nur nicht mehr
              wissen. */}
          <div className="mt-9 relative max-w-2xl mx-auto">
            <div
              className="relative flex items-center rounded-[14px] transition-shadow duration-200"
              style={{
                background: "linear-gradient(180deg, #17171a, #121214)",
                boxShadow: focused
                  ? "inset 0 0 0 1px rgba(234,192,136,0.6), 0 0 0 4px rgba(211,148,72,0.08), 0 18px 40px -20px rgba(0,0,0,0.95)"
                  : "inset 0 0 0 1px rgba(255,255,255,0.09), inset 0 1px 0 rgba(255,255,255,0.04), 0 18px 40px -20px rgba(0,0,0,0.95)",
              }}
            >
              <Search size={18} className={`absolute left-[19px] transition-colors ${focused ? "text-[#EAC088]" : "text-[#95938e]"}`} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void runSearch(query);
                }}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                placeholder={`What should ${selectedCreator.name} post next? Try "cute blonde girl"`}
                className="w-full h-[60px] pl-[50px] pr-[124px] bg-transparent text-[15.5px] text-[#f6f5f2] placeholder:text-[#767470] outline-none"
              />
              <button
                onClick={() => void runSearch(query)}
                disabled={!query.trim() || searching}
                className="absolute right-[9px] inline-flex items-center gap-2 h-[42px] pl-4 pr-3.5 rounded-[10px] text-[13px] font-semibold text-[#1c1206] transition-[filter,opacity] duration-150 hover:brightness-105 disabled:opacity-35 disabled:cursor-default"
                style={{
                  background: "linear-gradient(113.9deg, #EAC088 0%, #D39448 100%)",
                  boxShadow: "inset 0 0 0 1px #D39448, inset 0 1px 3px rgba(255,236,206,0.3), 0 0 18px rgba(211,148,72,0.28)",
                }}
              >
                Search
                <CornerDownLeft size={14} strokeWidth={2.2} className="opacity-70" />
              </button>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#767470]">Try</span>
            {displayedChips.slice(0, 4).map((chip, i) => (
              <button
                key={chip}
                onClick={() => {
                  setQuery(chip);
                  void runSearch(chip);
                }}
                className="animate-chip-drift h-[30px] px-3.5 rounded-full text-[12px] text-[#b7b5b0] hover:text-[#f6f5f2] transition-[color,box-shadow] duration-150 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)] hover:shadow-[inset_0_0_0_1px_rgba(234,192,136,0.35)]"
                style={{
                  background: "rgba(255,255,255,0.035)",
                  animationDelay: `${i * 420}ms`,
                  animationDuration: `${4.6 + i * 0.35}s`,
                }}
              >
                {chip}
              </button>
            ))}
          </div>

          <RotatingMicrocopy />
        </div>

        {/* Der schwarze Kopf laeuft weich in die Familienflaeche aus, und die
            goldene Glanzlinie in der Mitte bleibt als Naht (03.12.2026 --
            ohne sie sah Emre den Schnitt). */}
        <div className="shimmer-divider absolute bottom-0 left-0 right-0" />
      </div>

      {/* toolbar */}
      <div className="flex w-full flex-1 flex-col max-w-[1400px] xl:max-w-[1650px] 2xl:max-w-[1900px] mx-auto px-10 xl:px-16 2xl:px-24 pt-7">
        <div className="flex items-center justify-between gap-4 mb-6 flex-wrap">
          <div className="flex items-center gap-3">
            <CreatorSelector creators={creators} selected={selectedCreator} onSelect={setSelectedCreator} />

            <div className="flex items-center h-11 p-1 rounded-full border" style={{ borderColor: HUB_CARD_BORDER, ...HUB_CARD_STYLE }}>
              {(["instagram", "tiktok", "all"] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => {
                    setFilters((f) => ({ ...f, platform: p }));
                    // Only a keyword search actually queries a provider by
                    // platform — re-run it with the freshly picked one.
                    // Profile mode has its own separate platform dropdown,
                    // so this pill doesn't touch it.
                    if (lastAction?.kind === "search") void runSearch(lastAction.value, undefined, p);
                  }}
                  className={[
                    "h-9 px-4 rounded-full border text-[13px] capitalize transition-colors duration-150",
                    filters.platform === p
                      ? "border-transparent font-semibold text-[#1c1206]"
                      : "border-transparent text-neutral-500 hover:text-neutral-100",
                  ].join(" ")}
                  style={filters.platform === p ? { background: "linear-gradient(113.9deg, #EAC088 0%, #D39448 100%)", boxShadow: "inset 0 1px 3px rgba(255,236,206,0.3), 0 0 14px rgba(211,148,72,0.25)" } : undefined}
                >
                  {p === "all" ? "All" : p}
                </button>
              ))}
            </div>
          </div>

          {/* profile-based research — a public creator's own reels, independent
              of (and a fallback for) the keyword search above */}
          <div className="flex-1 min-w-[240px] max-w-sm flex items-center gap-1.5 h-11 pl-1.5 pr-3.5 rounded-full border" style={{ borderColor: HUB_CARD_BORDER, ...HUB_CARD_STYLE }}>
            <ProfilePlatformDropdown value={profilePlatform} onChange={setProfilePlatform} />
            <input
              value={profileHandle}
              onChange={(e) => setProfileHandle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void runProfileLookup(profileHandle);
              }}
              placeholder="Study any creator by @username"
              className="flex-1 min-w-0 bg-transparent text-[12.5px] text-neutral-50 placeholder:text-neutral-500 outline-none"
            />
            <button
              onClick={() => void runProfileLookup(profileHandle)}
              disabled={!profileHandle.trim() || searching}
              className="shrink-0 text-[11.5px] font-medium text-[#D39448] hover:brightness-110 transition-[filter] disabled:opacity-40"
            >
              Browse
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setSavedPopoverOpen(true)}
              title="Open this creator's collections"
              className="press-feedback flex items-center gap-1.5 h-11 px-4 rounded-full border border-white/[0.06] hover:border-white/[0.14] hover:bg-white/[0.03] transition-colors text-[13px] text-neutral-100"
              style={HUB_CARD_STYLE}
            >
              {/* Frueher "N saved" -- die Zahl zaehlte alle je gespeicherten
                  Reels und wuchs nur. Der Knopf oeffnet die Collections der
                  Creatorin, also heisst er auch so (05.12.2026). */}
              <FolderOpen size={14} className="text-[#D39448]" />
              <span className="text-[#f6f5f2]">Collections</span>
            </button>

            {/* Neu laden und Mischen sind ein Paar -- ein Bauteil statt zwei
                einzelner Kreise (03.12.2026). */}
            <div className="flex items-center h-11 rounded-full border overflow-hidden" style={{ borderColor: HUB_CARD_BORDER, ...HUB_CARD_STYLE }}>
              <button
                onClick={handleRefresh}
                disabled={searching}
                title="Refresh and go back to the Hub home"
                className="press-feedback flex items-center justify-center w-11 h-full text-[#f6f5f2] hover:bg-white/[0.04] transition-colors disabled:opacity-40 disabled:hover:bg-transparent"
              >
                <RefreshCw size={15} className={refreshSpinning ? "animate-spin" : ""} />
              </button>
              <span className="h-5 w-px bg-white/[0.08]" />
              <button
                onClick={handleShuffle}
                disabled={searching || !lastAction}
                title={lastAction ? "Shuffle for a fresh batch on the same topic" : "Search or browse a profile first"}
                className="press-feedback flex items-center justify-center w-11 h-full text-[#f6f5f2] hover:bg-white/[0.04] transition-colors disabled:opacity-40 disabled:hover:bg-transparent"
              >
                <Shuffle size={15} className={shuffleSpinning ? "animate-spin" : ""} />
              </button>
            </div>

            <button
              onClick={() => setDrawerOpen(true)}
              className="press-feedback relative flex items-center gap-2 h-11 px-4 rounded-full border border-white/[0.06] hover:border-white/[0.14] hover:bg-white/[0.03] transition-colors text-[13px] text-neutral-100"
              style={HUB_CARD_STYLE}
            >
              <SlidersHorizontal size={14} />
              Filters
              {activeFilterCount > 0 && (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[#D39448] px-[5px] text-[9px] font-semibold tracking-[0.5px] text-[#1c1206]">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {platformNotice && (
          <div className="mb-5 flex items-center gap-2 rounded-[12px] border border-white/[0.075] px-4 py-3 text-[12.5px] text-neutral-400" style={HUB_PANEL_STYLE}>
            <Info size={14} className="shrink-0 text-neutral-500" />
            {platformNotice}
          </div>
        )}

        {searchError ? (
          <div className="flex flex-col items-center justify-center text-center rounded-[12px] border border-white/[0.075] py-24" style={HUB_PANEL_STYLE}>
            <CloudOff size={20} className="text-neutral-700 mb-2.5" />
            {searchErrorPlatform === "instagram" ? (
              <>
                <p className="text-[14.5px] font-serif text-neutral-100">Instagram is currently unavailable.</p>
                <p className="text-[12px] text-neutral-600 mt-1.5 max-w-sm">
                  Our Instagram data provider is having a hiccup. TikTok research is working as usual. Switch
                  the platform above, or try Instagram again in a few minutes.
                </p>
              </>
            ) : (
              <>
                <p className="text-[14.5px] font-serif text-neutral-100">Research is taking a short timeout.</p>
                <p className="text-[12px] text-neutral-600 mt-1.5 max-w-sm">
                  One of our external data providers is currently unavailable. Everything inside ReelForge is running
                  normally.
                </p>
              </>
            )}
            <button
              onClick={retryLastAction}
              disabled={searching || !lastAction}
              className="mt-5 flex items-center gap-2 h-9 px-4 rounded-full border border-white/[0.06] hover:border-white/[0.14] hover:bg-white/[0.03] transition-colors text-[12.5px] text-neutral-100 disabled:opacity-50"
              style={HUB_CARD_STYLE}
            >
              <Shuffle size={13} className={searching ? "animate-spin" : ""} />
              Retry
            </button>
          </div>
        ) : (
          <>
            {lastAction?.kind === "profile" && profile && <ProfileHeader profile={profile} />}

            {profileResultsPartial && filtered.length > 0 && (
              <div className="mb-5 flex items-center gap-2 rounded-[12px] border border-white/[0.075] px-4 py-3 text-[12.5px] text-neutral-400" style={HUB_PANEL_STYLE}>
                <Info size={14} className="shrink-0 text-neutral-500" />
                Only showing what loaded. Our provider had a brief hiccup pulling the rest. Try Load more or
                Refresh for the full set.
              </div>
            )}

            {/* Scoped override, not a global one: VideoGrid's empty/loading
                state uses the app-wide `.surface-panel` (translucent glass) —
                shared with the frozen Research Accounts page, so it can't be
                restyled globally. This wrapper repaints it to the Dashboard's
                exact panel surface only here — it's the one visible "box" on
                screen in the empty state, so it should read as a Dashboard
                panel, not a lighter nested card. */}
            <style>{`
              .rf-hub-video-grid .surface-panel {
                background: ${HUB_PANEL_STYLE.background} !important;
                border: 1px solid rgba(255,255,255,0.075) !important;
                backdrop-filter: none !important;
                -webkit-backdrop-filter: none !important;
                box-shadow: ${HUB_PANEL_STYLE.boxShadow} !important;
              }
            `}</style>
            {/* Ergebnis-Kopf (03.12.2026): sagt, was man gerade sieht -- nur
                Anzeige, keine neue Funktion. */}
            {lastAction && !searching && filtered.length > 0 && (
              <div className="mb-4 flex items-baseline gap-3">
                <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-[#f6f5f2]">
                  {lastAction.kind === "profile"
                    ? `@${lastAction.value.replace(/^@/, "")}`
                    : <>Results for <span className="text-[#EAC088]">“{lastAction.value}”</span></>}
                </h2>
                <span className="text-[12.5px] tabular-nums text-[#95938e]">
                  {filtered.length} {filtered.length === 1 ? "reel" : "reels"}
                </span>
              </div>
            )}

            {/* Leerer Startzustand nur im Hub: statt eines grossen leeren
                Kastens eine ruhige Andeutung dessen, was hier gleich steht.
                VideoGrid selbst bleibt unberuehrt (auch im Research-Archiv). */}
            {searching ? (
              // Ladezustand nur im Hub (03.12.2026): dieselbe Karten-Reihe wie
              // im Leerzustand, mittig im freien Raum, statt des Kastens.
              <div className="flex flex-1 flex-col items-center justify-center pt-24 pb-14 text-center" role="status" aria-live="polite">
                <GeisterKarten laedt />
                <p className="mt-10 text-[19px] font-hub-hero text-[#f6f5f2]">
                  {shuffleSpinning
                    ? "Shuffling in a fresh hand…"
                    : lastAction?.kind === "profile"
                      ? `Studying @${lastAction.value.replace(/^@/, "")}'s best reels…`
                      : `Scouting reels for ${selectedCreator.name}…`}
                </p>
                <p key={ladeStufe} className="mt-2 text-[13px] text-[#EAC088] animate-fade-in">{ladeStufe}</p>
                <p className="mt-1.5 text-[12.5px] text-[#767470]">Good finds take a few seconds. Worth the wait.</p>
                <button
                  onClick={handleRefresh}
                  className="mt-5 inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full text-[12px] text-[#b7b5b0] hover:text-[#f6f5f2] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)] hover:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.16)] transition-[color,box-shadow] duration-150"
                  style={{ background: "rgba(255,255,255,0.03)" }}
                >
                  <X size={12} />
                  Cancel search
                </button>
              </div>
            ) : !lastAction && filtered.length === 0 ? (
              // Steht mittig im freien Raum unter der Leiste (03.12.2026).
              <div className="flex flex-1 flex-col items-center justify-center pt-24 pb-14 text-center">
                <GeisterKarten laedt={false} />
                <p className="hub-text-ein mt-10 text-[19px] font-hub-hero text-[#f6f5f2]" style={{ ["--text-verzug" as string]: "420ms" }}>{`Thousands of reels out there. Let’s find ${selectedCreator.name}’s next one.`}</p>
                <p className="hub-text-ein mt-2 text-[13px] text-[#95938e]" style={{ ["--text-verzug" as string]: "540ms" }}>Describe a vibe, a hook or a niche above. Or study a creator to see what’s working for them.</p>
              </div>
            ) : (
            <div className="rf-hub-video-grid">
            <VideoGrid
              videos={filtered}
              onSaveClick={handleSaveClick}
              onAddToCollection={setSavePanelVideo}
              onOpenDetail={(video) => setDetailVideoId(video.id)}
              spacious
              loading={searching}
              onCancelLoading={handleRefresh}
              loadingLabel={
                shuffleSpinning
                  ? "ReelForge is shuffling in a fresh batch…"
                  : lastAction?.kind === "profile"
                    ? `ReelForge is loading @${lastAction.value.replace(/^@/, "")}'s reels…`
                    : "ReelForge is finding new videos for you…"
              }
              emptyTitle={
                profileReelsUnavailable
                  ? "This profile is playing hard to get."
                  : lastAction
                    ? "No results found."
                    : "Search a niche, or browse a public profile above."
              }
              emptyHint={
                profileReelsUnavailable
                  ? "Our provider couldn't retrieve its reels right now. Try again shortly."
                  : lastAction?.kind === "profile"
                    ? "Double-check the username, or try a different public profile."
                    : lastAction
                      ? "Try a different keyword, or press Refresh for a new batch."
                      : 'Try one of the suggestions, or type your own, like "cute blonde girl".'
              }
            />
            </div>
            )}

            {lastAction?.kind === "profile" && filtered.length > 0 && profileHasMore && (
              <div className="flex justify-center mt-6">
                <button
                  onClick={() => void loadMoreProfileVideos()}
                  disabled={loadingMore}
                  className="flex items-center gap-2 h-10 px-5 rounded-full border border-white/[0.06] hover:border-white/[0.14] hover:bg-white/[0.03] transition-colors text-[13px] text-neutral-100 disabled:opacity-60"
                  style={HUB_CARD_STYLE}
                >
                  {loadingMore ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <ChevronDown size={14} />
                  )}
                  {loadingMore ? "Loading more…" : "Load more reels"}
                </button>
              </div>
            )}
          </>
        )}

        <div className="h-10" />
      </div>

      <FilterDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        filters={filters}
        onChange={setFilters}
      />

      <SavePanel
        open={!!savePanelVideo}
        video={savePanelVideo}
        creators={creators}
        defaultCreatorId={selectedCreator.id}
        collections={collectionsStore.collections}
        onClose={() => setSavePanelVideo(null)}
        onQuickSave={async (note, creatorOverrideId) => {
          if (!savePanelVideo) return { ok: false };
          const video = savePanelVideo;
          const targetCreatorId = creatorOverrideId ?? selectedCreator.id;
          const quickSaves = collectionsStore.collections.find(
            (c) => c.creatorId === targetCreatorId && c.name === "Quick Saves"
          );
          const result = quickSaves
            ? await collectionsStore.addVideoToCollection(quickSaves.id, video, note, undefined, "Creativity Hub")
            : await collectionsStore
                .createCollection("Quick Saves", targetCreatorId, "", video, note, undefined, "Creativity Hub")
                .then((r) => ({ ok: !!r.id && !r.error, error: r.id ? r.error ?? undefined : CREATE_FAILED }));
          if (result.ok) markSaved(video.id);
          return result;
        }}
        onSaveToCollection={async (collectionId, note) => {
          if (!savePanelVideo) return { ok: false };
          const video = savePanelVideo;
          const result = await collectionsStore.addVideoToCollection(collectionId, video, note, undefined, "Creativity Hub");
          if (result.ok) markSaved(video.id);
          return result;
        }}
        onCreateCollection={async (name, note, creatorOverrideId) => {
          if (!savePanelVideo) return { ok: false };
          const video = savePanelVideo;
          const targetCreatorId = creatorOverrideId ?? selectedCreator.id;
          const r = await collectionsStore.createCollection(name, targetCreatorId, "", video, note, undefined, "Creativity Hub");
          const ok = !!r.id && !r.error;
          if (ok) markSaved(video.id);
          return { ok, error: r.id ? r.error ?? undefined : CREATE_FAILED };
        }}
      />

      <SavedCollectionsPopover
        open={savedPopoverOpen}
        // Die aktuelle Fassung der Creatorin, nicht die beim Auswaehlen
        // gemerkte -- sonst sieht das Fenster eine neu gezogene Reihenfolge
        // der Collections erst nach dem Neuladen.
        creator={creators.find((c) => c.id === selectedCreator?.id) ?? selectedCreator}
        collections={collectionsStore.collections}
        onClose={() => setSavedPopoverOpen(false)}
        onOpenCollection={onOpenCollection}
        onCreateNextVersion={async (collectionId) => {
          const result = await collectionsStore.createNextVersion(collectionId);
          return result.id;
        }}
        onCreateCollection={async (name) => {
          const ziel = creators.find((c) => c.id === selectedCreator?.id) ?? selectedCreator;
          if (!ziel) return { id: null, error: "Pick a creator first." };
          return collectionsStore.createCollection(name, ziel.id, "");
        }}
      />

      <ReelDetailModal
        video={detailVideo}
        open={!!detailVideoId}
        creator={selectedCreator}
        onClose={() => setDetailVideoId(null)}
        onSaveClick={handleDetailSaveClick}
        onAddToCollection={(video) => {
          setSavePanelVideo(video);
          setDetailVideoId(null);
        }}
        onPrev={() => {
          if (detailIndex > 0) setDetailVideoId(filtered[detailIndex - 1].id);
        }}
        onNext={() => {
          if (detailIndex >= 0 && detailIndex < filtered.length - 1) setDetailVideoId(filtered[detailIndex + 1].id);
        }}
        hasPrev={detailIndex > 0}
        hasNext={detailIndex >= 0 && detailIndex < filtered.length - 1}
        active={active}
      />
    </Auftritt>
      </main>
    </div>
  );
}
