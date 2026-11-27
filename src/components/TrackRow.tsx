import { AlertTriangle, MoreHorizontal } from "lucide-react";
import type { Track } from "../lib/types";
import { useLib } from "../lib/store";
import { usePlayer } from "../lib/playerStore";
import { useUi } from "../lib/ui";
import { Eq, Spinner, TrackCover } from "./ui";
import { cn } from "../utils/cn";
import { fmtTime } from "../lib/util";

export function TrackRow({
  track,
  onPlay,
  playlistId,
  right,
  showDuration,
}: {
  track: Track;
  onPlay?: () => void;
  playlistId?: string;
  right?: React.ReactNode;
  showDuration?: boolean;
}) {
  const currentId = useLib((s) => s.queue[s.index]?.id);
  const status = usePlayer((s) => s.status);
  const isCurrent = currentId === track.id;
  const setMenu = useUi((s) => s.setMenuTrack);

  return (
    <div className="flex items-center gap-3 px-4 py-1.5">
      <button onClick={onPlay} className="press flex min-w-0 flex-1 items-center gap-3 text-left">
        <TrackCover track={track} className="h-12 w-12" iconSize={18} />
        <div className="min-w-0 flex-1">
          <div className={cn("truncate text-[15px] font-medium", isCurrent ? "text-brand" : "text-white")}>{track.title}</div>
          <div className="flex items-center gap-1.5 text-[13px] text-white/60">
            {isCurrent && status === "playing" && <Eq />}
            {isCurrent && status === "loading" && <Spinner size={11} />}
            {track.matched === "fail" && <AlertTriangle size={12} className="shrink-0 text-amber-400" />}
            <span className="truncate">{track.artist || "Nieznany wykonawca"}</span>
          </div>
        </div>
        {showDuration && track.duration ? <span className="text-xs text-white/40">{fmtTime(track.duration)}</span> : null}
      </button>
      {right ?? (
        <button
          onClick={() => setMenu({ track, playlistId })}
          aria-label="Więcej opcji"
          className="press -mr-2 rounded-full p-2 text-white/60"
        >
          <MoreHorizontal size={22} />
        </button>
      )}
    </div>
  );
}
