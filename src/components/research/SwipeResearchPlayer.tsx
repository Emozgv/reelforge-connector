import { useEffect, useRef, useState } from "react";
import { Send as SendIcon, ChevronUp, ChevronDown, ExternalLink, Loader2, Heart, Play as PlayIcon, MoreHorizontal, Link as LinkIcon, Check, Ban, AlertTriangle, Square, MessageCircle, Send, Repeat2, Volume2, VolumeX } from "../../lib/icons";
import type { ReelVideo, ResearchAccount } from "../../types";
import type { LiveSessionStatus } from "../../state/useLiveResearchSession";
import { PlatformIcon } from "../hub/PlatformIcon";
import { DEFAULT_THUMB_GRADIENT } from "../../data/mockData";
import { formatDuration } from "../../lib/researchFeedMapping";
import { formatCompactNumber } from "../../lib/formatCount";
import { DownloadConnectorLink } from "./DownloadConnectorButton";
import { LiveBuehne, buehneEingabe, teilenOeffnen, teilenSuchen, teilenSenden, teilenSchliessen } from "./LiveBuehne";
import { ShareSheet } from "./ShareSheet";
import { RESEARCH_MODUS } from "../../lib/researchModus";

// "offen" gibt es, seit der Like direkt in Instagrams Tab gesetzt wird: das
// Herz ist dort ein Schalter, und ein zweiter Druck nimmt ihn zurueck. Ohne
// diesen Zustand saehe ein bewusstes Entliken wie ein Fehlschlag aus.
export type LikeStatus = "pending" | "liked" | "failed" | "offen";
// Wie beim Herz: "offen" heisst zurueckgenommen, nicht fehlgeschlagen.
export type RepostStatus = "pending" | "reposted" | "failed" | "offen";
export type FollowStatus = "pending" | "following" | "failed";
export type BlockStatus = "pending" | "done" | "failed";

// One video, full-bleed within its slot, autoplaying when both this slide
// and the whole page are active, paused otherwise — the same play/fallback
// pattern ReelDetailModal already uses, just without the surrounding modal
// chrome. `pageActive` (distinct from `active`, which today is always true
// since only the current reel is ever rendered) is what keeps this from
// still playing/decoding video and listening for keystrokes while the VA
// has navigated to a different Client OS section — Research Accounts stays
// mounted so its live session survives that navigation (see App.tsx), so
// this has to police its own "is anyone actually looking at this" state
// instead of relying on being unmounted.
function SwipeSlide({
  video,
  active,
  pageActive,
  onProfil,
  onLikeClick,
  likeStatus,
  onFollowClick,
  followStatus,
  onBlockCreator,
  blockStatus,
  canLike,
  nurBedienelemente = false,
}: {
  video: ReelVideo;
  active: boolean;
  pageActive: boolean;
  onLikeClick: () => void;
  likeStatus?: LikeStatus;
  // Oeffnet das Profil des Creators auf der zweiten Buehne. Fehlt es, ist
  // der Name kein Knopf (aeltere Wiedergabe ohne laufende Sitzung).
  onProfil?: (username: string) => void;
  onFollowClick: () => void;
  followStatus?: FollowStatus;
  onBlockCreator: () => void;
  blockStatus?: BlockStatus;
  canLike: boolean;
  // V2: das Bild kommt von der Live-Buehne darunter, diese Karte steuert nur
  // noch bei, was man mit dem Reel tun kann.
  nurBedienelemente?: boolean;
}) {
  const [videoError, setVideoError] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const [paused, setPaused] = useState(false);
  // Instagram's private feed API doesn't reliably carry a duration field for
  // Reels the way it does for other media types — server-side extraction
  // left this at 0 more often than not. The real, always-correct source is
  // the actual playing <video> element itself once its metadata loads.
  const [liveDurationSec, setLiveDurationSec] = useState<number | null>(null);
  // Drives the thin progress line at the bottom — real playback position
  // read straight off the <video> element via its own timeupdate event,
  // never a separate hand-rolled clock that could drift from what's
  // actually on screen.
  const [progress, setProgress] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [blockConfirming, setBlockConfirming] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setVideoError(false);
    setCaptionExpanded(false);
    setPaused(false);
    setLiveDurationSec(null);
    setProgress(0);
    setMenuOpen(false);
    setLinkCopied(false);
    setBlockConfirming(false);
  }, [video.id]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (active && pageActive && !paused) void el.play().catch(() => {});
    else el.pause();
  }, [active, pageActive, paused]);

  useEffect(() => {
    if (!menuOpen) return;
    function onClickOutside(e: MouseEvent) {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    }
    window.addEventListener("mousedown", onClickOutside);
    return () => window.removeEventListener("mousedown", onClickOutside);
  }, [menuOpen]);

  function togglePlayback() {
    setPaused((p) => !p);
  }

  async function handleCopyLink() {
    await navigator.clipboard.writeText(video.sourceUrl).catch(() => {});
    setLinkCopied(true);
    window.setTimeout(() => setLinkCopied(false), 1500);
  }

  const platformLabel = video.platform === "tiktok" ? "TikTok" : "Instagram";

  return (
    <div className={["relative h-full w-full", nurBedienelemente ? "pointer-events-none" : "bg-black"].join(" ")}>
      {nurBedienelemente ? null : video.videoUrl && !videoError ? (
        <div className="absolute inset-0" onClick={togglePlayback}>
          <video
            ref={videoRef}
            src={video.videoUrl}
            poster={video.thumbnailUrl}
            loop
            playsInline
            className="absolute inset-0 w-full h-full object-cover"
            onError={() => setVideoError(true)}
            onLoadedMetadata={() => {
              const d = videoRef.current?.duration;
              if (typeof d === "number" && isFinite(d) && d > 0) setLiveDurationSec(Math.round(d));
            }}
            onTimeUpdate={() => {
              const el = videoRef.current;
              if (!el || !isFinite(el.duration) || el.duration <= 0) return;
              setProgress(el.currentTime / el.duration);
            }}
          />
          {paused && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/20">
              <span className="w-14 h-14 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center">
                <PlayIcon size={22} className="text-white/90 ml-1" fill="currentColor" />
              </span>
            </div>
          )}
        </div>
      ) : (
        <>
          {video.thumbnailUrl ? (
            <img src={video.thumbnailUrl} alt="" referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover" />
          ) : (
            <div className="absolute inset-0" style={{ background: video.thumbGradient ?? DEFAULT_THUMB_GRADIENT }} />
          )}
          {/* Playback inside ReelForge is the point of this whole mode — this
              external link is deliberately a small secondary fallback, only
              for the rare item with no direct video, never the primary way
              to view research content. */}
          <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center gap-2 px-6 text-center">
            <p className="text-[12px] text-white/70">This reel isn't playable in ReelForge yet.</p>
            <a
              href={video.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 text-[11.5px] text-white/80 hover:text-white underline underline-offset-2 transition-colors"
            >
              <ExternalLink size={11} />
              View original on {platformLabel}
            </a>
          </div>
        </>
      )}

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30" />

      {/* bottom-left: who/what */}
      <div className="pointer-events-auto absolute bottom-4 left-4 right-20">
        <div className="flex items-center gap-2.5">
          {/* Kopfzeile wie bei Instagram selbst: Profilbild, Name ohne @,
              Haekchen, dann ein Punkt und erst danach "Follow". Vorher
              stand hier nur "@name" -- dieselbe Angabe, aber in einer
              Form, die es auf Instagram nirgends gibt. */}
          {video.avatarUrl && (
            <img
              src={video.avatarUrl}
              alt=""
              loading="lazy"
              // Ohne das laedt das Bild nicht. Instagrams Bildserver weist
              // Anfragen ab, die verraten, von welcher fremden Seite sie
              // kommen -- im Browser erscheint dann das Symbol fuer ein
              // kaputtes Bild. Bei den Kommentar-Bildern stand das von
              // Anfang an drin, hier fehlte es; deshalb luden die einen und
              // die anderen nicht (Emre, 15.10.2026).
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-full shrink-0 object-cover ring-1 ring-white/15"
            />
          )}
          <button
            type="button"
            onClick={() => onProfil?.(video.username)}
            disabled={!onProfil}
            title={onProfil ? `Open @${video.username} on the research account` : undefined}
            className="flex items-center gap-1 text-[14px] text-white font-semibold hover:underline underline-offset-2 disabled:cursor-default disabled:no-underline"
          >
            {video.username === "unknown" ? "Lädt…" : video.username}
            {video.verified && (
              // Instagrams Haekchen, nachgezeichnet: blaues Siegel mit
              // weissem Haken. Nur gesetzt, wenn Instagram den Account
              // wirklich als verifiziert meldet.
              // Instagrams Siegel ist ein Kranz gleichmaessiger runder Zacken.
              // Von Hand nachgezeichnet wurde es krumm -- deshalb gerechnet:
              // zwoelf Zacken, innere Ecken auf Radius 10, Scheitel exakt auf
              // 12. Dadurch sitzt jede Woelbung gleich tief und gleich weit.
              <svg width="13" height="13" viewBox="0 0 24 24" aria-label="Verifiziert" className="shrink-0">
                <path fill="#0095F6" d="M12.00 2.00Q15.71 -1.85 17.00 3.34Q22.14 1.86 20.66 7.00Q25.85 8.29 22.00 12.00Q25.85 15.71 20.66 17.00Q22.14 22.14 17.00 20.66Q15.71 25.85 12.00 22.00Q8.29 25.85 7.00 20.66Q1.86 22.14 3.34 17.00Q-1.85 15.71 2.00 12.00Q-1.85 8.29 3.34 7.00Q1.86 1.86 7.00 3.34Q8.29 -1.85 12.00 2.00Z" />
                <path
                  fill="none"
                  stroke="#fff"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M8.2 12.1l2.6 2.6 5-5.4"
                />
              </svg>
            )}
          </button>
          <span aria-hidden className="-mx-1 text-white/55 text-[13px] leading-none">·</span>
          {canLike && (
            <button
              type="button"
              onClick={onFollowClick}
              // "Following" ist ein Endzustand, kein Schalter: Instagram
              // bietet im Reel-Strom selbst kein Entfolgen an (11.10.2026 --
              // einmal gebaut und wieder verworfen, siehe session-server.mjs).
              disabled={followStatus === "pending" || followStatus === "following"}
              className={[
                "text-[11.5px] font-semibold disabled:cursor-default",
                followStatus === "following" ? "text-white/50" : "text-[#D39448] hover:text-[#e0a860]",
              ].join(" ")}
              title={
                followStatus === "following"
                  ? "Following on the real account"
                  : followStatus === "pending"
                    ? "Following…"
                    : followStatus === "failed"
                      ? "Couldn't confirm the follow. Try again"
                      : "Follow on the real account"
              }
            >
              {followStatus === "following"
                ? "Following"
                : followStatus === "pending"
                  ? "Following…"
                  : followStatus === "failed"
                    ? "Retry"
                    : "Follow"}
            </button>
          )}
        </div>
        {video.caption && (
          <button
            type="button"
            onClick={() => setCaptionExpanded((v) => !v)}
            // Mehr Luft zur Kopfzeile darueber: bei Instagram stehen Name
            // und Text nicht aufeinander, sondern durch eine klare Zeile
            // getrennt. Mit mt-1 klebten sie zusammen.
            className={["mt-2 text-left text-[12.5px] text-white/95 leading-snug", captionExpanded ? "" : "line-clamp-2"].join(" ")}
          >
            {video.caption}
          </button>
        )}
        {/* Views und Likes standen hier frueher doppelt -- seit dem
            09.10.2026 stehen sie im Session-Kontext unter "Current Reel",
            zusammen mit Kommentaren, Reposts, Laenge und Zeitpunkt. Im Bild
            waren sie nur Rauschen ueber dem Reel. */}
      </div>

      {/* right stat rail — matches the Research Accounts Figma reference
          exactly: Like is the one real action here (acts on the actual
          Instagram account, same live session); comment/share counts are
          real data from the reel itself (video.comments/video.shares) but
          purely informational, same as Figma shows them — no comment-level
          or share action exists to back an interactive button there. Save/
          Add-to-Collection moved to the dedicated Save-to-Collection panel
          (ResearchAccountsPage) to match the reference, which doesn't show
          them on the video itself. */}
      {/* In der Live-Ansicht steht diese Spalte nicht mehr ueber dem Reel,
          sondern rechts in der Leiste unter dem Senden-Pfeil -- damit das
          Bild frei bleibt (10.10.2026 von Emre gewuenscht). Ausserhalb der
          Live-Ansicht (die aeltere Wiedergabe) bleibt sie, wo sie war. */}
      <div className={["pointer-events-auto absolute bottom-6 right-3 flex-col items-center gap-4", nurBedienelemente ? "hidden" : "flex"].join(" ")}>
        {canLike && (
          <button
            type="button"
            onClick={onLikeClick}
            // Nur waehrend des Setzens gesperrt. Frueher blieb es nach einem
            // Like dauerhaft gesperrt -- es gab ja kein Zurueck. Jetzt sitzt
            // das Herz in Instagrams eigenem Tab und ist dort ein Schalter.
            disabled={likeStatus === "pending"}
            className="flex flex-col items-center gap-1 text-white group disabled:cursor-default"
            title={
              likeStatus === "liked"
                ? "Geliked. Nochmal druecken nimmt es zurueck"
                : likeStatus === "pending"
                  ? "Liking on Instagram…"
                  : likeStatus === "failed"
                    ? "Couldn't confirm the like. Try again"
                    : likeStatus === "offen"
                      ? "Like zurueckgenommen"
                      : "Like on the real Instagram account"
            }
          >
            <span className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-sm flex items-center justify-center group-hover:bg-black/65 transition-colors">
              {likeStatus === "pending" ? (
                <Loader2 size={19} className="animate-spin text-white/80" />
              ) : (
                <Heart
                  size={19}
                  fill={likeStatus === "liked" ? "currentColor" : "none"}
                  className={likeStatus === "liked" ? "text-rose-400" : likeStatus === "failed" ? "text-rose-400/70" : ""}
                />
              )}
            </span>
            <span className="text-[9.5px] text-white/80 tabular-nums">
              {likeStatus === "pending"
                ? "…"
                : likeStatus === "failed"
                  ? "Retry"
                  : video.likes !== undefined
                    ? formatCompactNumber(video.likes)
                    : "Like"}
            </span>
          </button>
        )}
        <div className="flex flex-col items-center gap-1 text-white">
          <span className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-sm flex items-center justify-center">
            <MessageCircle size={19} />
          </span>
          {video.comments !== undefined && (
            <span className="text-[9.5px] text-white/80 tabular-nums">{formatCompactNumber(video.comments)}</span>
          )}
        </div>
        {video.shares !== undefined && (
          <div className="flex flex-col items-center gap-1 text-white">
            <span className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-sm flex items-center justify-center">
              <Send size={18} />
            </span>
            <span className="text-[9.5px] text-white/80 tabular-nums">{formatCompactNumber(video.shares)}</span>
          </div>
        )}
      </div>

      <div className="absolute top-3 left-3 flex items-center gap-1.5">
        <div className="w-6 h-6 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center border border-white/10">
          <PlatformIcon platform={video.platform} size={11} />
        </div>
        {liveDurationSec !== null && (
          <span className="text-[10.5px] text-white/90 bg-black/45 backdrop-blur-md border border-white/10 rounded-full px-2 py-[2px] font-medium tabular-nums">
            {formatDuration(liveDurationSec)}
          </span>
        )}
      </div>

      {/* Three-dot menu — kept small on purpose. Copy link is a real, local
          action (it just reads video.sourceUrl). Block creator is a real
          platform action on the actual connected account (see
          session-server.mjs's Session.block) — not a local hide — so it
          gets one confirm step first, since it's genuinely consequential
          and not easily reversible the way Like/Save are. */}
      {/* pointer-events-auto ist hier Pflicht: in der Live-Ansicht laeuft
          dieser ganze Aufbau als reine Ueberlagerung mit
          pointer-events-none (damit Klicks ins Bild durchgehen). Caption
          und die rechte Spalte holen sich die Klicks gezielt zurueck --
          dieses Menue tat es als einziges nicht und war deshalb im
          Live-Betrieb tot (09.10.2026 von Emre gemeldet). */}
      <div ref={menuRef} className="pointer-events-auto absolute top-3 right-3">
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          title="More"
          className="w-7 h-7 rounded-full bg-black/45 backdrop-blur-md border border-white/10 flex items-center justify-center text-white/80 hover:text-white hover:bg-black/65 transition-colors"
        >
          <MoreHorizontal size={14} />
        </button>
        {menuOpen && (
          <div className="absolute right-0 top-9 z-20 w-48 rounded-xl bg-[#141416] border border-white/[0.09] shadow-2xl p-1.5 animate-fade-in">
            {blockConfirming ? (
              <div className="px-2.5 py-2">
                <p className="flex items-start gap-1.5 text-[11.5px] text-neutral-300 leading-snug">
                  <AlertTriangle size={13} className="text-amber-400/90 shrink-0 mt-0.5" />
                  Block @{video.username} on the real {platformLabel} account?
                </p>
                <div className="mt-2 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBlockConfirming(false)}
                    className="flex-1 h-7 rounded-lg text-[11.5px] text-neutral-400 hover:text-neutral-200 hover:bg-white/[0.06] transition-colors duration-150"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBlockConfirming(false);
                      setMenuOpen(false);
                      onBlockCreator();
                    }}
                    className="flex-1 h-7 rounded-lg bg-rose-500/90 text-white text-[11.5px] font-medium hover:bg-rose-500 transition-colors duration-150"
                  >
                    Block
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="w-full flex items-center gap-2 h-8 px-2.5 rounded-lg text-[12px] text-neutral-300 hover:bg-white/[0.06] hover:text-neutral-100 transition-colors duration-150"
                >
                  {linkCopied ? <Check size={12} className="text-[#D39448]" /> : <LinkIcon size={12} />}
                  {linkCopied ? "Copied" : "Copy link"}
                </button>
                <button
                  type="button"
                  disabled={blockStatus === "pending" || blockStatus === "done"}
                  onClick={() => setBlockConfirming(true)}
                  className="w-full flex items-center gap-2 h-8 px-2.5 rounded-lg text-[12px] text-rose-300/90 hover:bg-rose-500/10 hover:text-rose-200 transition-colors duration-150 disabled:opacity-40 disabled:cursor-default"
                >
                  {blockStatus === "pending" ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : blockStatus === "done" ? (
                    <Check size={12} />
                  ) : (
                    <Ban size={12} />
                  )}
                  {blockStatus === "pending" ? "Blocking…" : blockStatus === "done" ? "Blocked" : blockStatus === "failed" ? "Couldn't block — retry" : "Block creator"}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Thin Reels/TikTok-style progress line — visual feedback only, not
          a scrubber: no handle, not draggable, not clickable. Starts fresh
          from the left on every new reel (progress resets to 0 in the
          video.id-keyed effect above). */}
      <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-white/15">
        <div
          className="h-full bg-white"
          style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%` }}
        />
      </div>
    </div>
  );
}

const WHEEL_THRESHOLD = 60;
// Wie lange nach einem Wechsel keine Eingabe angenommen wird. Ein Mausrad
// liefert nach der Geste noch lange Ereignisse nach -- ohne diese Pause
// wanderte ein einzelner Wisch ueber mehrere Reels.
const NACHLAUF_MS = 450;
// Reine Notbremse gegen Festhaengen. Bewusst LAENGER als die Frist der
// Anfrage selbst (12 s): ein Wisch wartet darauf, dass Instagram wirklich
// gewechselt hat. Eine kuerzere Notbremse wuerde die Sperre mitten im
// laufenden Wisch oeffnen.
const SPERRE_NOTBREMSE_MS = 65000;
// Erst ab hier wird der Ladezustand sichtbar. Gemessen am 08.10.2026: ein
// normaler Wisch ist in 120-190 ms durch, der langsame beim Nachladen lag bei
// 490 ms und 1861 ms. Darunter wuerde bei JEDEM Wisch kurz grau aufblitzen.
const LADE_ANZEIGE_AB_MS = 350;
const SWIPE_THRESHOLD = 50;

// Driven by a real, persistent Instagram session (see
// useLiveResearchSession) rather than an array + index into stored reels —
// there's exactly one current reel; forward/back are real requests, not
// array navigation. hasPrev/loading/status/error all reflect that live
// session's actual state.
export function SwipeResearchPlayer({
  account,
  currentReel,
  hasPrev,
  loading,
  navBusy,
  sessionStatus,
  sessionError,
  wakeCountdown,
  lockedByLabel,
  onNext,
  onPrev,
  onLikeClick,
  likeStatus,
  onProfil,
  onRepostClick,
  repostStatus,
  onFollowClick,
  followStatus,
  onBlockCreator,
  blockStatus,
  onRetryWake,
  onRefreshSession,
  active,
  tastenAus,
  sitzung,
  onLiveReel,
}: {
  account: ResearchAccount;
  currentReel: ReelVideo | null;
  hasPrev: boolean;
  loading: boolean;
  // True while a next()/prev() request is genuinely in flight -- on a
  // fresh/exhausted local buffer this can legitimately take several
  // seconds waiting for Instagram's own feed to refill (see
  // ensurePending() in session-server.mjs). Purely a visual "still
  // working" signal; the chevrons already handle their own gating.
  navBusy: boolean;
  sessionStatus: LiveSessionStatus;
  sessionError: string | null;
  wakeCountdown: number | null;
  lockedByLabel: string | null;
  onNext: () => void;
  onPrev: () => void;
  onLikeClick: (video: ReelVideo) => void;
  likeStatus: Record<string, LikeStatus>;
  onProfil?: (username: string) => void;
  onRepostClick: (video: ReelVideo) => void;
  repostStatus: Record<string, RepostStatus>;
  onFollowClick: (video: ReelVideo) => void;
  followStatus: Record<string, FollowStatus>;
  onBlockCreator: (video: ReelVideo) => void;
  blockStatus: Record<string, BlockStatus>;
  onRetryWake: () => void;
  onRefreshSession: () => void;
  // Die laufende Sitzung -- nur V2 braucht sie, um die Buehne aufzubauen und
  // Wische in Instagrams eigenen Tab zu schicken.
  sitzung?: { sessionId: string; sessionSecret: string } | null;
  // V2: der Connector sagt nach jedem Wisch, welches Reel jetzt im Bild ist.
  // Kann er es nicht sagen, kommt null -- dann zeigt die Karte lieber nichts
  // als das Falsche.
  onLiveReel?: (reel: unknown | null) => void;
  // Whether Research Accounts is the section actually on screen — the page
  // itself stays mounted across navigation now (see App.tsx), so this is
  // what gates video playback and the arrow-key shortcuts instead.
  active: boolean;
  // Liegt die Profil-Buehne darueber, gehoeren die Pfeiltasten IHR.
  //
  // Emre hat es am 10.10.2026 gemeldet: Story oder Highlight auf dem Profil
  // offen, Pfeiltaste gedrueckt -- und im Hintergrund sprang der Reel-Strom
  // weiter und fing an zu laufen. Zwei Fenster, eine Tastatur. Das Abspielen
  // selbst bleibt unberuehrt, nur die Tasten schweigen.
  tastenAus?: boolean;
}) {
  const connecting = account.status === "connecting";
  const wheelAccum = useRef(0);
  // Solange das erste Reel der Sitzung zu sehen ist, gibt es nach oben
  // nichts. Der Connector sagt es uns, am Reel-Code festgemacht -- nicht
  // mitgezaehlt, damit ein verworfener Wisch die Sperre nicht verschiebt.
  const [amAnfang, setAmAnfang] = useState(true);
  const [teilenOffen, setTeilenOffen] = useState(false);
  // Hat der Mitarbeiter den Start selbst ausgeloest? Dann darf das Fenster
  // "Research session ended" mit dem Start-Knopf nicht mehr auftauchen --
  // der Zustand springt beim Starten kurz auf "checking" und zeigte dieses
  // Fenster fuer den Bruchteil einer Sekunde, mitten im Startvorgang
  // (09.10.2026 von Emre gemeldet).
  const [startetGerade, setStartetGerade] = useState(false);
  useEffect(() => {
    if (sessionStatus !== "checking" && sessionStatus !== "connecting") setStartetGerade(false);
  }, [sessionStatus]);
  const touchStartY = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // One deliberate navigation action must move exactly one reel — a fast
  // trackpad flick fires many wheel events in quick succession (each with
  // its own large deltaY), and without a cooldown each one could cross the
  // threshold on its own and fire another navigation before the first
  // finished, "flying through" several reels from what felt like one
  // gesture. Centralizing the lock (rather than only in the wheel handler)
  // means keyboard repeat and rapid clicks get the same one-motion-one-reel
  // guarantee. This is a client-side debounce on top of — not a substitute
  // for — the live session itself only ever processing one next/prev at a
  // time.
  const navLockedRef = useRef(false);
  const NAV_LOCK_MS = 350;

  // V2 laeuft nur, wenn auch eine Sitzung da ist -- sonst gaebe es nichts
  // durchzureichen und die Flaeche bliebe schwarz.
  const liveAnsicht = RESEARCH_MODUS === "V2" && !!sitzung;
  // Instagram startet stumm, und das soll es auch bleiben, bis der
  // Mitarbeiter den Ton selbst anmacht. Die Verweildauer zaehlt Instagram
  // unabhaengig davon.
  const [stumm, setStumm] = useState(true);
  // ... und JEDE neue Sitzung faengt wieder stumm an.
  //
  // Der Player bleibt beim Beenden stehen, er wird nicht neu aufgebaut --
  // also trug er den Tonschalter der vorigen Sitzung einfach weiter. Wer
  // einmal laut gestellt hatte, bekam die naechste Sitzung sofort mit Ton,
  // ohne den Knopf zu druecken (am 10.10.2026 von Emre gemeldet; auf der
  // Senderseite war nachweislich alles in Ordnung, 33 von 33 Messpunkten
  // mit lebendiger Tonspur).
  useEffect(() => {
    setStumm(true);
  }, [sitzung?.sessionId]);
  // Lautstaerke, wie bei Instagram hinter dem Ton-Symbol versteckt. Sie
  // ueberlebt das Stummschalten absichtlich: wer wieder laut stellt, hoert
  // es so laut wie vorher. Nur das Stummsein selbst wird je Sitzung
  // zurueckgesetzt.
  const [lautstaerke, setLautstaerke] = useState(1);
  // Stand des Herzens fuer das gerade sichtbare Reel -- dieselbe Quelle,
  // die das Herz frueher im Bild benutzt hat.
  const herzStand = currentReel ? likeStatus[currentReel.id] : undefined;
  const repostStand = currentReel ? repostStatus[currentReel.id] : undefined;
  // Laeuft gerade ein Reel? Daran haengt, ob die Leiste rechts hell oder
  // gedaempft ist -- dieselbe Bedingung, die auch die Knoepfe sperrt.
  const reelDa = !!(liveAnsicht && sitzung && currentReel);
  const [reglerOffen, setReglerOffen] = useState(false);
  // Haelt Instagrams Reel gerade an? Kommt vom Connector zurueck, nicht
  // geraten -- er liest nach dem Tipp nach, was Instagram daraus gemacht hat.
  const [pausiert, setPausiert] = useState(false);

  function antippen() {
    if (!(liveAnsicht && sitzung)) return;
    void buehneEingabe(sitzung.sessionId, sitzung.sessionSecret, "tippen")
      .then((a) => { if (typeof a.pausiert === "boolean") setPausiert(a.pausiert); })
      .catch(() => {});
  }

  // Die Sperre MUSS von selbst aufgehen -- auch wenn die Anfrage nie
  // zurueckkommt. Vorher hing sie allein an .finally(): blieb eine einzige
  // Anfrage haengen, war Wischen fuer den Rest der Sitzung tot (Pause ging
  // weiter, weil die keine Sperre braucht). Emre sass am 07.10.2026 genau so
  // in einem Reel fest. Jetzt laeuft immer ein Wecker mit.
  const notbremseRef = useRef<number | null>(null);
  // Der Ladezustand haengt an derselben Sperre wie der Wisch selbst: zu,
  // solange der Wisch unterwegs ist, auf, wenn er durch ist. Damit kann er
  // nicht stehenbleiben, wenn eine Anfrage haengt -- die Notbremse raeumt
  // ihn mit weg.
  const [ladeAnzeige, setLadeAnzeige] = useState(false);
  const ladeWeckerRef = useRef<number | null>(null);
  function ladeAnzeigeAus() {
    if (ladeWeckerRef.current !== null) {
      window.clearTimeout(ladeWeckerRef.current);
      ladeWeckerRef.current = null;
    }
    setLadeAnzeige(false);
  }
  function sperreZu() {
    if (ladeWeckerRef.current !== null) window.clearTimeout(ladeWeckerRef.current);
    ladeWeckerRef.current = window.setTimeout(() => {
      ladeWeckerRef.current = null;
      setLadeAnzeige(true);
    }, LADE_ANZEIGE_AB_MS);
    navLockedRef.current = true;
    if (notbremseRef.current !== null) window.clearTimeout(notbremseRef.current);
    notbremseRef.current = window.setTimeout(() => {
      notbremseRef.current = null;
      navLockedRef.current = false;
      wheelAccum.current = 0;
      ladeAnzeigeAus();
    }, SPERRE_NOTBREMSE_MS);
  }
  function sperreAuf() {
    ladeAnzeigeAus();
    if (notbremseRef.current !== null) {
      window.clearTimeout(notbremseRef.current);
      notbremseRef.current = null;
    }
    wheelAccum.current = 0;
    window.setTimeout(() => { navLockedRef.current = false; }, NACHLAUF_MS);
  }

  function lockNav() {
    navLockedRef.current = true;
    window.setTimeout(() => {
      navLockedRef.current = false;
    }, NAV_LOCK_MS);
  }

  // Auf Instagram verschwindet das Reel, sobald man den Creator blockiert,
  // und man landet auf dem naechsten. Bei uns blieb es stehen, weil wir auf
  // einer eigenen Profilseite blockieren und Instagrams Feed davon nichts
  // mitbekommt. Also gehen wir selbst einen Schritt weiter -- ueber den
  // normalen Weg, damit Sperre und Ladeanzeige genauso greifen wie sonst.
  const schonWeiterNachBlock = useRef<string | null>(null);
  useEffect(() => {
    if (!(liveAnsicht && sitzung && currentReel)) return;
    if (blockStatus[currentReel.id] !== "done") return;
    if (schonWeiterNachBlock.current === currentReel.id) return;
    schonWeiterNachBlock.current = currentReel.id;
    goNext();
    // goNext haengt an Zustaenden, die sich bei jedem Rendern aendern --
    // als Abhaengigkeit wuerde der Effekt staendig neu laufen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockStatus, currentReel?.id, liveAnsicht, sitzung]);

  function goNext() {
    if (navLockedRef.current || loading) return;
    if (!(liveAnsicht && sitzung)) lockNav();
    // In V2 geht der Wisch in Instagrams eigenen Tab -- genau darum geht es.
    // onNext() wuerde zusaetzlich den Puffer weiterschieben und damit
    // doppelt wischen, deshalb bleibt es hier aussen vor.
    if (liveAnsicht && sitzung) {
      sperreZu();
      setPausiert(false);
      // Bewusst ohne Auswertung der Antwort: der Wisch liefert keine
      // Reel-Angaben mehr (das Nachschlagen dauerte bis zu vier Sekunden und
      // sperrte den Wisch solange). Haette man die leere Antwort trotzdem
      // uebernommen, waeren Name und Likes bei JEDEM Wisch kurz verschwunden.
      // Die Angaben kommen aus der laufenden Abfrage alle zwei Sekunden.
      void buehneEingabe(sitzung.sessionId, sitzung.sessionSecret, "weiter")
        .catch(() => {})
        // Nachlaufsperre: ein Mausrad liefert nach der eigentlichen Geste
        // noch Dutzende Ereignisse nach. Ohne diese Pause schob jeder
        // einzelne Wisch gleich mehrere Reels weiter.
        .finally(sperreAuf);
      return;
    }
    onNext();
  }
  function goPrev() {
    // Am ersten Reel ist Schluss nach oben -- gilt fuer Knopf, Mausrad und
    // Pfeiltaste gleichermassen, weil alle drei hier durchlaufen.
    if (liveAnsicht && sitzung && amAnfang) return;
    if (navLockedRef.current || loading) return;
    if (!(liveAnsicht && sitzung)) lockNav();
    if (liveAnsicht && sitzung) {
      sperreZu();
      setPausiert(false);
      // Bewusst ohne Auswertung der Antwort: der Wisch liefert keine
      // Reel-Angaben mehr (das Nachschlagen dauerte bis zu vier Sekunden und
      // sperrte den Wisch solange). Haette man die leere Antwort trotzdem
      // uebernommen, waeren Name und Likes bei JEDEM Wisch kurz verschwunden.
      // Die Angaben kommen aus der laufenden Abfrage alle zwei Sekunden.
      void buehneEingabe(sitzung.sessionId, sitzung.sessionSecret, "zurueck")
        .catch(() => {})
        .finally(sperreAuf);
      return;
    }
    if (!hasPrev) return;
    onPrev();
  }

  useEffect(() => {
    // Research Accounts stays mounted while another Client OS section is on
    // screen (see App.tsx) — without this, its arrow-key shortcuts would
    // keep firing globally the whole time, stealing keystrokes meant for
    // wherever the VA actually navigated to.
    if (!active || tastenAus) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "ArrowDown" || e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
      }
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPrev, loading, active, tastenAus]);

  function handleWheel(e: React.WheelEvent) {
    // Don't accumulate momentum while locked out — otherwise a fast flick's
    // trailing wheel events pile up past the threshold during the lock, and
    // the instant it clears, that leftover accumulation fires an extra,
    // unintended navigation on its own.
    if (navLockedRef.current) {
      wheelAccum.current = 0;
      return;
    }
    wheelAccum.current += e.deltaY;
    if (wheelAccum.current > WHEEL_THRESHOLD) {
      wheelAccum.current = 0;
      goNext();
    } else if (wheelAccum.current < -WHEEL_THRESHOLD) {
      wheelAccum.current = 0;
      goPrev();
    }
  }

  return (
    <div className="flex flex-col items-center">
      {/* Der Rahmen schneidet alles ab, was ueber seinen Rand hinausgeht
          (overflow-hidden) -- die Pfeile muessen deshalb AUSSERHALB von ihm
          liegen. Dieser Behaelter haelt beides zusammen und gibt den
          Pfeilen den Bezugspunkt. Emre am 09.10.2026: die Pfeile sollen
          zwischen Video und Kommentare, so wie bei Instagram. */}
      <div className="relative">
      <div
        ref={containerRef}
        onWheel={handleWheel}
        onTouchStart={(e) => {
          touchStartY.current = e.touches[0].clientY;
        }}
        onTouchEnd={(e) => {
          if (touchStartY.current === null) return;
          const delta = touchStartY.current - e.changedTouches[0].clientY;
          if (delta > SWIPE_THRESHOLD) goNext();
          else if (delta < -SWIPE_THRESHOLD) goPrev();
          touchStartY.current = null;
        }}
        className="relative w-[min(364px,calc(min(83vh,720px)*0.5625))] aspect-[9/16] rounded-2xl overflow-hidden border border-white/[0.08]"
      >
        {liveAnsicht && sitzung ? (
          // V2: was hier laeuft, ist Instagram selbst. Die Bedienelemente
          // bleiben unsere -- nur das Bild darunter ist echt.
          <>
            <LiveBuehne sessionId={sitzung.sessionId} sessionSecret={sitzung.sessionSecret} stumm={stumm} lautstaerke={lautstaerke} onAntippen={antippen} pausiert={pausiert} laedt={ladeAnzeige} onAktuellesReel={(r) => onLiveReel?.(r)} onAmAnfang={setAmAnfang} />
            {currentReel && (
              <SwipeSlide
                key={currentReel.id}
                video={currentReel}
                active
                pageActive={active}
                nurBedienelemente
                onProfil={onProfil}
                onLikeClick={() => onLikeClick(currentReel)}
                likeStatus={likeStatus[currentReel.id]}
                onFollowClick={() => onFollowClick(currentReel)}
                followStatus={followStatus[currentReel.id]}
                onBlockCreator={() => onBlockCreator(currentReel)}
                blockStatus={blockStatus[currentReel.id]}
                canLike={currentReel.platform === "instagram" || currentReel.platform === "tiktok"}
              />
            )}
            {/* Ton-Symbol mit Lautstaerkeregler: EINE Pille, die beim
                Schweben nach rechts aufgeht. Der Regler lag vorher
                freischwebend darunter -- und weil frei schwebende Teile
                nicht zur Flaeche ihres Knopfes zaehlen, galt der Weg
                dorthin als "Maus weg" und er klappte sofort wieder zu
                (10.10.2026 von Emre gemeldet). Jetzt sitzt er mit im selben
                Koerper, also kann man hinuebergehen. */}
            <div
              className="absolute left-3 top-3 z-20 flex items-center h-8 rounded-full bg-black/55 backdrop-blur-sm overflow-hidden transition-[width] duration-200 ease-out"
              style={{ width: reglerOffen ? 132 : 32 }}
              onMouseEnter={() => setReglerOffen(true)}
              onMouseLeave={() => setReglerOffen(false)}
            >
              <button
                onClick={() => setStumm((v) => !v)}
                title={stumm ? "Ton an" : "Ton aus"}
                className="h-8 w-8 shrink-0 flex items-center justify-center text-white/90"
              >
                {stumm ? <VolumeX size={15} /> : <Volume2 size={15} />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                // Stummgeschaltet steht der Regler leer -- wie bei
                // Instagram. Zieht man ihn auf, geht der Ton an.
                value={stumm ? 0 : lautstaerke}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setLautstaerke(v);
                  setStumm(v === 0);
                }}
                aria-label="Volume"
                // Solange die Pille zu ist, darf der Regler nicht erreichbar
                // sein -- sonst koennte man mit der Tastatur in etwas
                // springen, das niemand sieht.
                tabIndex={reglerOffen ? 0 : -1}
                className="ton-regler mr-3 shrink-0"
                style={{
                  ["--fuellung" as string]: `${Math.round((stumm ? 0 : lautstaerke) * 100)}%`,
                  opacity: reglerOffen ? 1 : 0,
                  transition: "opacity 150ms ease-out",
                }}
              />
            </div>
          </>
        ) : currentReel ? (
          <SwipeSlide
            key={currentReel.id}
            video={currentReel}
            active
            pageActive={active}
            onLikeClick={() => onLikeClick(currentReel)}
            likeStatus={likeStatus[currentReel.id]}
            onFollowClick={() => onFollowClick(currentReel)}
            followStatus={followStatus[currentReel.id]}
            onBlockCreator={() => onBlockCreator(currentReel)}
            blockStatus={blockStatus[currentReel.id]}
            canLike={currentReel.platform === "instagram" || currentReel.platform === "tiktok"}
          />
        ) : (
          <div className="h-full w-full flex flex-col items-center justify-center bg-[#0d0d0f] text-center px-6">
            {connecting ? (
              <>
                <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-[11px] bg-[rgba(211,148,72,0.12)]"><Loader2 size={15} className="text-[#EAC088] animate-spin" /></span>
                <p className="text-[14.5px] font-medium tracking-[-0.01em] text-[#f6f5f2]">This account is still connecting.</p>
                <p className="mt-2 text-[12px] leading-[1.55] text-[#95938e] max-w-[240px]">
                  Once ReelForge finishes setting up its real session, this account's feed will start appearing here
                  automatically.
                </p>
              </>
            ) : sessionStatus === "in_use" ? (
              // A Research Account only ever has one active live session at
              // a time, across tabs, devices, and team members — this
              // shows up either when starting a session finds it already
              // held, or when a running session's own lock lapses because
              // someone else started one first.
              <>
                <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-[11px] bg-white/[0.04] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)]"><Square size={15} className="text-[#95938e]" /></span>
                <p className="text-[14.5px] font-medium tracking-[-0.01em] text-[#f6f5f2]">This account is already being researched.</p>
                <p className="mt-2 text-[12px] leading-[1.55] text-[#95938e] max-w-[240px]">
                  {lockedByLabel ?? "Another team member"} is using it right now. Try again once they're done.
                </p>
                <button
                  type="button"
                  onClick={onRefreshSession}
                  className="mt-5 h-10 px-5 rounded-[10px] text-[12.5px] text-[#f6f5f2] bg-[#17171a] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)] hover:shadow-[inset_0_0_0_1px_rgba(234,192,136,0.4)] transition-shadow duration-150"
                >
                  Check again
                </button>
              </>
            ) : sessionStatus === "updating" ? (
              // Connector found a newer version and is installing it before
              // Research starts, rather than letting an outdated Connector
              // start unnoticed -- this must never read as the generic
              // needs_connector/error states below, since nothing is broken
              // and no click is needed: it resolves into Research on its own
              // once the updated Connector comes back up.
              <>
                <Loader2 size={20} className="text-[#D39448] animate-spin" />
                <p className="mt-3 text-[13px] text-[#b7b5b0]">Updating ReelForge Connector…</p>
                <p className="mt-2 text-[12px] leading-[1.55] text-[#95938e] max-w-[240px]">
                  Research will start automatically as soon as it's ready.
                </p>
              </>
            ) : sessionStatus === "needs_connector" ? (
              <>
                <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-[11px] bg-[rgba(211,148,72,0.12)] shadow-[inset_0_0_0_1px_rgba(234,192,136,0.25)]">
                  <PlayIcon size={15} className="text-[#EAC088] fill-[#EAC088]/30" />
                </span>
                <p className="text-[14.5px] font-medium tracking-[-0.01em] text-[#f6f5f2]">ReelForge Connector needs to start.</p>
                <p className="mt-2 text-[12px] leading-[1.55] text-[#95938e] max-w-[240px]">
                  It isn't running right now. Press below to start it and begin researching.
                </p>
                <button
                  type="button"
                  onClick={onRetryWake}
                  className="mt-5 h-10 px-5 rounded-[10px] text-[#1c1206] text-[12.5px] font-semibold bg-[linear-gradient(113.9deg,#EAC088_0%,#D39448_100%)] shadow-[inset_0_1px_3px_rgba(255,236,206,0.3),0_0_18px_rgba(211,148,72,0.28)] hover:brightness-105 transition-[filter] duration-150"
                >
                  Start ReelForge Connector
                </button>
                <p className="mt-3.5 text-[11.5px] text-[#767470]">
                  Don't have it yet? <DownloadConnectorLink className="text-[#EAC088] hover:text-[#f6f5f2] underline underline-offset-2 decoration-[#EAC088]/40 transition-colors" />
                </p>
              </>
            ) : sessionStatus === "error" ? (
              <>
                <p className="text-[14.5px] font-medium tracking-[-0.01em] text-[#f6f5f2]">Couldn't start this research session.</p>
                {sessionError && <p className="mt-2 text-[12px] leading-[1.55] text-[#95938e] max-w-[240px]">{sessionError}</p>}
                <button
                  type="button"
                  onClick={onRetryWake}
                  className="mt-5 h-10 px-5 rounded-[10px] text-[12.5px] text-[#f6f5f2] bg-[#17171a] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)] hover:shadow-[inset_0_0_0_1px_rgba(234,192,136,0.4)] transition-shadow duration-150"
                >
                  Try again
                </button>
              </>
            ) : (sessionStatus === "idle" || sessionStatus === "checking") && !startetGerade ? (
              <>
                {sessionStatus === "checking" ? (
                  <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-[11px] bg-white/[0.04] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)]"><Loader2 size={15} className="text-[#95938e] animate-spin" /></span>
                ) : (
                  <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-[11px] bg-white/[0.04] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)]"><Square size={15} className="text-[#95938e]" /></span>
                )}
                <p className="text-[14.5px] font-medium tracking-[-0.01em] text-[#f6f5f2]">
                  {sessionStatus === "checking" ? "Checking Research status…" : "Research session ended."}
                </p>
                <p className="mt-2 text-[12px] leading-[1.55] text-[#95938e] max-w-[240px]">
                  Archive, saves and this account's connection are untouched. Start a new live session whenever
                  you're ready.
                </p>
                <button
                  type="button"
                  disabled={sessionStatus === "checking"}
                  onClick={() => { setStartetGerade(true); onRefreshSession(); }}
                  className="mt-5 h-10 px-5 rounded-[10px] text-[#1c1206] text-[12.5px] font-semibold bg-[linear-gradient(113.9deg,#EAC088_0%,#D39448_100%)] shadow-[inset_0_1px_3px_rgba(255,236,206,0.3),0_0_18px_rgba(211,148,72,0.28)] hover:brightness-105 transition-[filter] duration-150 disabled:opacity-40 disabled:cursor-default"
                >
                  Start research
                </button>
              </>
            ) : wakeCountdown !== null ? (
              // Connector just woke from a cold launch and answered /health,
              // but that alone doesn't mean it's settled enough for a full
              // session start yet — this visible pause (not an extra wait on
              // top of anything, just what fills this same window) is what
              // stops research from starting the instant it's reachable.
              <>
                <Loader2 size={20} className="text-[#D39448] animate-spin" />
                <p className="mt-3 text-[13px] text-[#b7b5b0]">Starting research in {wakeCountdown}…</p>
              </>
            ) : sessionStatus === "connecting" || startetGerade ? (
              // Covers both: the health-check wait right after a click
              // (before a cold-launch countdown even starts, or when
              // Connector was already running and there's no countdown at
              // all), and the real session-establishing work after the
              // countdown ends. Distinct from the generic "Loading your
              // feed…" fallback below so a click always shows an immediate,
              // clearly-labeled response instead of the same static text
              // used for an unrelated already-active reload.
              <>
                <Loader2 size={20} className="text-[#D39448] animate-spin" />
                <p className="mt-3 text-[13px] text-[#b7b5b0]">Starting Research…</p>
              </>
            ) : sessionStatus === "active" ? (
              // A session did start, but its very first reel pull came back
              // empty (Connector's session.next() gives up after ~8s if
              // Instagram's own feed hasn't yielded anything yet — see
              // ensurePending in session-server.mjs). Nothing polls or
              // retries this on its own, and hasPrev/currentReel are both
              // falsy here too, so without this branch the chevrons never
              // appear and the generic spinner below never recovers.
              <>
                <Loader2 size={20} className="text-[#D39448] animate-spin" />
                <p className="mt-3 text-[13px] text-[#b7b5b0]">Feed hasn't loaded a reel yet.</p>
                <button
                  type="button"
                  onClick={onRefreshSession}
                  className="mt-5 h-10 px-5 rounded-[10px] text-[12.5px] text-[#f6f5f2] bg-[#17171a] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)] hover:shadow-[inset_0_0_0_1px_rgba(234,192,136,0.4)] transition-shadow duration-150"
                >
                  Try again
                </button>
              </>
            ) : (
              <>
                <Loader2 size={20} className="text-[#D39448] animate-spin" />
                <p className="mt-3 text-[13px] text-[#b7b5b0]">Loading your feed…</p>
              </>
            )}
          </div>
        )}

        {/* currentReel truthy skips the whole status overlay above, which
            is otherwise the only place sessionError/sessionStatus ever
            render -- so a next()/prev() failure while a reel is already on
            screen (Connector drops mid-session, request fails) previously
            left the stale reel showing with zero indication anything was
            wrong, chevrons visually unchanged but silently failing on every
            further click. This surfaces that exact case without hiding the
            reel or touching the overlay logic above. */}
        {currentReel && sessionError && (
          <div className="absolute inset-x-3 top-12 z-30 rounded-lg bg-rose-950/90 backdrop-blur-sm px-3 py-2 flex items-center gap-2 shadow-lg">
            <AlertTriangle size={13} className="text-rose-300 shrink-0" />
            <p className="flex-1 text-[11px] text-rose-100 leading-snug">{sessionError}</p>
            <button
              type="button"
              onClick={onRefreshSession}
              className="shrink-0 text-[11px] font-medium text-white underline underline-offset-2 hover:text-rose-200"
            >
              Retry
            </button>
          </div>
        )}

      </div>

      {/* Eigenes Panel zwischen Video und Kommentaren, im selben Stil wie
          die uebrigen. Es steht IMMER da -- auch ohne laufende Sitzung --
          und wird erst bedienbar, sobald eine Session laeuft (Emre,
          09.10.2026). Dadurch springt die Aufteilung beim Starten nicht. */}
      <div
        // Familie (03.12.2026): dieselbe Flaeche und Haarlinie wie die Panels daneben.
        className="absolute left-full top-1/2 -translate-y-1/2 ml-[26px] rounded-[13px] bg-[#141416] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.075)] p-2 flex flex-col gap-2"
      >
        {(() => { const ohneSitzung = !(liveAnsicht && sitzung) && !hasPrev; return (
          <button
            type="button"
            onClick={goPrev}
            disabled={ohneSitzung || (liveAnsicht && !!sitzung && amAnfang)}
            title={
              liveAnsicht && sitzung && amAnfang
                ? "This is the first reel of the session"
                : navBusy
                  ? "Waiting for the next reel to load…"
                  : "Previous"
            }
            className={
              "w-10 h-10 rounded-lg flex items-center justify-center transition-colors duration-150 disabled:text-white/15 disabled:cursor-not-allowed " +
              (liveAnsicht && sitzung && amAnfang
                ? "text-white/15"
                : "text-neutral-400 hover:text-neutral-50 hover:bg-white/[0.07]")
            }
          >
            {navBusy ? <Loader2 size={14} className="animate-spin" /> : <ChevronUp size={18} />}
          </button>
        ); })()}
        {(() => { const ohneSitzung = !(liveAnsicht && sitzung) && !currentReel; return (
          <button
            type="button"
            disabled={ohneSitzung}
            onClick={goNext}
            title={navBusy ? "Waiting for the next reel to load…" : "Next"}
            className="w-10 h-10 rounded-lg flex items-center justify-center text-neutral-400 enabled:hover:text-neutral-50 enabled:hover:bg-white/[0.07] transition-colors duration-150 disabled:text-white/15 disabled:cursor-not-allowed"
          >
            {/* Nur navBusy, nicht loading: loading ist auch beim Starten der
                Sitzung wahr, und dann drehte sich der Pfeil, obwohl gar kein
                Wisch unterwegs war (09.10.2026 von Emre gemeldet). Am
                Klickverhalten aendert das nichts -- goNext prueft loading
                weiterhin. */}
            {navBusy ? <Loader2 size={14} className="animate-spin" /> : <ChevronDown size={18} />}
          </button>
        ); })()}

        {/* Trennstrich und darunter Teilen -- wie im linken Panel, wo
            "Current Reel" unter einer Linie steht. Nur mit laufender
            Sitzung bedienbar: ohne sie gibt es kein Reel zu teilen. */}
        <span className="my-0.5 h-px bg-white/[0.08]" />
        <button
          type="button"
          disabled={!(liveAnsicht && sitzung) || !currentReel}
          onClick={() => setTeilenOffen((v) => !v)}
          title={currentReel ? "Share this reel" : "No reel is being viewed right now"}
          className="w-10 h-10 rounded-lg flex items-center justify-center text-neutral-400 enabled:hover:text-neutral-50 enabled:hover:bg-white/[0.07] transition-colors duration-150 disabled:text-white/15 disabled:cursor-not-allowed"
        >
          <SendIcon size={17} />
        </button>

        {/* Herz und Kommentarzahl sassen frueher im Bild ueber dem Reel.
            Das Herz ist eine echte Handlung auf dem verbundenen
            Instagram-Konto -- dasselbe wie vorher, nur an anderer Stelle.
            Die Kommentarzahl ist reine Angabe: es gibt dahinter keine
            Handlung, die Kommentare stehen rechts im Panel. */}
        <span className="my-0.5 h-px bg-white/[0.08]" />
        <button
          type="button"
          onClick={() => currentReel && onLikeClick(currentReel)}
          disabled={!(liveAnsicht && sitzung) || !currentReel || herzStand === "pending"}
          title={
            herzStand === "liked"
              ? "Liked. Press again to undo"
              : herzStand === "pending"
                ? "Liking on Instagram…"
                : herzStand === "failed"
                  ? "Couldn't confirm the like. Try again"
                  : "Like on the real Instagram account"
          }
          className="w-10 rounded-lg flex flex-col items-center justify-center gap-0.5 py-1.5 text-neutral-400 enabled:hover:text-neutral-50 enabled:hover:bg-white/[0.07] transition-colors duration-150 disabled:text-white/15 disabled:cursor-not-allowed"
        >
          {herzStand === "pending" ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <Heart
              size={17}
              fill={herzStand === "liked" ? "currentColor" : "none"}
              className={herzStand === "liked" ? "text-rose-400" : herzStand === "failed" ? "text-rose-400/70" : ""}
            />
          )}
          {/* Blendet das Konto seine Like-Zahl aus, bleibt die Zeile LEER,
              wird aber nicht entfernt -- sonst ruecken die Symbole darunter
              nach oben, sobald man auf so ein Reel kommt (10.10.2026 von
              Emre gemeldet). */}
          <span className="text-[9.5px] tabular-nums leading-none">
            {herzStand === "failed"
              ? "Retry"
              : currentReel?.likesVerborgen
                ? "\u00a0"
                : currentReel?.likes !== undefined
                  ? formatCompactNumber(currentReel.likes)
                  : "—"}
          </span>
        </button>
        {/* Die Kommentarzahl ist als Einzige kein Knopf -- deshalb blieb sie
            hell, waehrend alles andere daneben abgedunkelt war, solange kein
            Reel laeuft (10.10.2026 von Emre gemeldet). Sie folgt jetzt
            derselben Regel: gedaempft ohne Reel, normal sobald eines da
            ist. */}
        <div
          title="Comments on this reel"
          className={[
            "w-10 rounded-lg flex flex-col items-center justify-center gap-0.5 py-1.5",
            reelDa ? "text-neutral-400" : "text-white/15",
          ].join(" ")}
        >
          <MessageCircle size={17} />
          <span className="text-[9.5px] tabular-nums leading-none">
            {currentReel?.comments !== undefined ? formatCompactNumber(currentReel.comments) : "—"}
          </span>
        </div>
        {/* Repost: echte Handlung auf dem verbundenen Konto, wie Like.
            Instagram behandelt ihn als Schalter -- nochmal druecken nimmt
            ihn zurueck. Gemeldet wird erst, wenn Instagrams eigener Knopf
            nachweislich umgesprungen ist. */}
        <button
          type="button"
          onClick={() => currentReel && onRepostClick(currentReel)}
          disabled={!(liveAnsicht && sitzung) || !currentReel || repostStand === "pending"}
          title={
            repostStand === "reposted"
              ? "Reposted — press again to undo"
              : repostStand === "pending"
                ? "Reposting on Instagram…"
                : repostStand === "failed"
                  ? "Couldn't confirm the repost — try again"
                  : repostStand === "offen"
                    ? "Repost undone"
                    : "Repost on the real Instagram account"
          }
          className="w-10 rounded-lg flex flex-col items-center justify-center gap-0.5 py-1.5 text-neutral-400 enabled:hover:text-neutral-50 enabled:hover:bg-white/[0.07] transition-colors duration-150 disabled:text-white/15 disabled:cursor-not-allowed"
        >
          {repostStand === "pending" ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <Repeat2
              size={17}
              className={repostStand === "reposted" ? "text-[#D39448]" : repostStand === "failed" ? "text-rose-400/70" : ""}
            />
          )}
          <span className="text-[9.5px] tabular-nums leading-none">
            {repostStand === "failed"
              ? "Retry"
              : currentReel?.reposts !== undefined
                ? formatCompactNumber(currentReel.reposts)
                : "—"}
          </span>
        </button>
      </div>

      {liveAnsicht && sitzung && (
        <ShareSheet
          offen={teilenOffen}
          onSchliessen={() => setTeilenOffen(false)}
          reelUrl={currentReel?.sourceUrl ?? null}
          kontakteLaden={() => teilenOeffnen(sitzung.sessionId, sitzung.sessionSecret)}
          suchen={(begriff) => teilenSuchen(sitzung.sessionId, sitzung.sessionSecret, begriff)}
          senden={(ziel, text) => teilenSenden(sitzung.sessionId, sitzung.sessionSecret, ziel, text)}
          aufraeumen={() => teilenSchliessen(sitzung.sessionId, sitzung.sessionSecret)}
        />
      )}
      </div>

      <p className="mt-3 text-[11px] text-neutral-600">Scroll, swipe, or use ↑ / ↓ to move between reels.</p>
    </div>
  );
}
