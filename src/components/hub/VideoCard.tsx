import { useState } from "react";
import { Bookmark, Sparkles, FolderPlus, ExternalLink, Play, Eye, Heart, MessageCircle } from "../../lib/icons";
import type { ReelVideo } from "../../types";
import { DEFAULT_THUMB_GRADIENT } from "../../data/mockData";
import { formatViews } from "../../lib/researchFeedMapping";
import { PlatformIcon } from "./PlatformIcon";
import { zahlOderStrich } from "../../lib/formatCount";

export function VideoCard({
  video,
  onSaveClick,
  onAddToCollection,
  onOpenDetail,
  showEngagement = false,
}: {
  video: ReelVideo;
  onSaveClick: (video: ReelVideo) => void;
  onAddToCollection?: (video: ReelVideo) => void;
  onOpenDetail?: (video: ReelVideo) => void;
  // See VideoGrid's own comment -- Research Archive only.
  showEngagement?: boolean;
}) {
  const [thumbnailFailed, setThumbnailFailed] = useState(false);

  return (
    <div
      onClick={() => onOpenDetail?.(video)}
      className="group relative aspect-[9/16] w-full rounded-2xl overflow-hidden border border-white/[0.08] transition-all duration-300 ease-out hover:-translate-y-1 hover:border-[#D39448]/35 hover:shadow-[0_18px_40px_-12px_rgba(0,0,0,0.6)] cursor-pointer"
    >
      {video.thumbnailUrl && !thumbnailFailed ? (
        <img
          src={video.thumbnailUrl}
          alt=""
          loading="lazy"
          onError={() => setThumbnailFailed(true)}
          className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
        />
      ) : (
        <div
          className="absolute inset-0 transition-transform duration-500 ease-out group-hover:scale-[1.04]"
          style={{ background: video.thumbGradient ?? DEFAULT_THUMB_GRADIENT }}
        />
      )}

      <div
        className="absolute inset-0 opacity-[0.06] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%25' height='100%25' filter='url(%23n)'/></svg>\")",
        }}
      />

      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-black/30" />
      <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-black/25" />

      {/* top row: platform, saved indicator, duration, optional AI score — subtle, always visible */}
      <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1.5">
        <div className="w-6 h-6 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center border border-white/10 shrink-0">
          <PlatformIcon platform={video.platform} size={11.5} />
        </div>
        <div className="flex items-center gap-1.5 min-w-0">
          {video.saved && (
            <div
              title="Saved"
              className="shrink-0 w-6 h-6 rounded-full bg-[#D39448] flex items-center justify-center group-hover:opacity-0 transition-opacity duration-200"
            >
              <Bookmark size={11} fill="currentColor" className="text-[#020508]" strokeWidth={2} />
            </div>
          )}
          {(video.aiReady || video.duration) && (
            <span className="shrink-0 flex items-center gap-1 text-[10.5px] text-white/90 bg-black/45 backdrop-blur-md border border-white/10 rounded-full px-2 py-[2px] font-medium tabular-nums">
              {video.aiReady && <span className="text-[#D39448]">AI {video.aiScore}</span>}
              {video.aiReady && video.duration && <span className="text-white/30">·</span>}
              {video.duration}
            </span>
          )}
        </div>
      </div>

      {/* center play affordance */}
      <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-300 scale-90 group-hover:scale-100">
        <div className="w-12 h-12 rounded-full bg-white/[0.12] backdrop-blur-md border border-white/20 flex items-center justify-center">
          <Play size={15} className="text-white ml-0.5" fill="white" />
        </div>
      </div>

      {/* right quick-action rail — hover only. One shared blurred backdrop
          instead of one per button — same look, a quarter of the compositing
          cost when a grid of these is on screen. */}
      <div className="absolute top-11 right-2.5 flex flex-col gap-1.5 p-1 rounded-full bg-black/45 backdrop-blur-md border border-white/10 translate-x-3 opacity-0 group-hover:translate-x-0 group-hover:opacity-100 transition-all duration-300">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onSaveClick(video);
          }}
          title={video.saved ? "Unsave" : "Save"}
          className={[
            "w-7 h-7 rounded-full flex items-center justify-center transition-colors",
            video.saved ? "bg-[#D39448] text-[#020508]" : "text-white hover:bg-white/15",
          ].join(" ")}
        >
          <Bookmark size={12.5} fill={video.saved ? "currentColor" : "none"} strokeWidth={2} />
        </button>
        <button
          onClick={(e) => e.stopPropagation()}
          title="Find similar"
          className="w-7 h-7 rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors"
        >
          <Sparkles size={12.5} strokeWidth={2} />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onAddToCollection?.(video);
          }}
          title="Add to collection"
          className="w-7 h-7 rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors"
        >
          <FolderPlus size={12.5} strokeWidth={2} />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            window.open(video.sourceUrl, "_blank", "noopener,noreferrer");
          }}
          title="Open source"
          className="w-7 h-7 rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors"
        >
          <ExternalLink size={12.5} strokeWidth={2} />
        </button>
      </div>

      {/* bottom content — identity, views, used-state, tags, and fit are all always visible now.
          Archive cards (showEngagement) skip the tags/fit row in practice (no tags, no
          creatorFit data), so the same p-3 leaves this block sitting noticeably higher than
          on a card that has that row filled in -- a smaller bottom inset just for that case
          is purely a spacing nudge, not a layout change. */}
      <div className={["absolute bottom-0 left-0 right-0 p-3", showEngagement ? "pb-1.5" : ""].join(" ")}>
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[12.5px] text-white font-medium truncate">@{video.username}</span>
          {video.views && (
            <span className="flex items-center gap-1 text-[11.5px] text-white/85 font-medium shrink-0 tabular-nums">
              <Eye size={11} className="text-white/50" />
              {video.views}
            </span>
          )}
        </div>

        {showEngagement && (video.likes !== undefined || video.comments !== undefined) && (
          <div className="mt-1 flex items-center gap-3">
            {video.likes !== undefined && (
              <span className="flex items-center gap-1 text-[11px] text-white/70 tabular-nums">
                <Heart size={10.5} className="text-white/40" />
                {zahlOderStrich(video.likes, formatViews)}
              </span>
            )}
            {video.comments !== undefined && (
              <span className="flex items-center gap-1 text-[11px] text-white/70 tabular-nums">
                <MessageCircle size={10.5} className="text-white/40" />
                {zahlOderStrich(video.comments, formatViews)}
              </span>
            )}
          </div>
        )}

        {video.used && (
          <div className="mt-1 flex items-center gap-1.5">
            <span className="w-1 h-1 rounded-full bg-neutral-400/70" />
            <span className="text-[10px] text-neutral-400/90">Used</span>
          </div>
        )}

        <div className="mt-1.5 flex items-center gap-2 h-4 overflow-hidden">
          {video.tags.slice(0, 3).map((tag) => (
            <span key={tag} className="text-[10px] text-white/60">
              {tag}
            </span>
          ))}
          {video.creatorFit !== undefined && video.creatorFit >= 80 && (
            <span
              title="Estimated fit, not a guarantee"
              className="ml-auto text-[10px] text-[#D39448]/90 tabular-nums shrink-0"
            >
              {video.creatorFit}% fit
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
