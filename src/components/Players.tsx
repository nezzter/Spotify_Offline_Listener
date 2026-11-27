import { useRef, useState } from "react";
import {
  AlertTriangle, ChevronDown, GripVertical, Heart, ListMusic, MoreHorizontal, Pause, Play, Repeat, Repeat1, Shuffle,
  SkipBack, SkipForward, X, ArrowUp, ArrowDown, ArrowLeftRight,
} from "lucide-react";
import { useLib } from "../lib/store";
import { usePlayer } from "../lib/playerStore";
import { useUi } from "../lib/ui";
import { cycleRepeat, next, prev, seek, startIndex, toggle, toggleShuffle, reloadCurrent } from "../lib/engine";
import { Cover, Sheet, Spinner, TrackCover, useDominant } from "./ui";
import { coverOf, fmtTime } from "../lib/util";
import { cn } from "../utils/cn";

function useCurrent() {
  return useLib((s) => s.queue[s.index]);
}

function useLiked(id?: string) {
  return useLib((s) => (id ? s.liked.some((t) => t.id === id) : false));
}

/* ------------------------------ Mini player ------------------------------ */
export function MiniPlayer() {
  const track = useCurrent();
  const status = usePlayer((s) => s.status);
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const error = usePlayer((s) => s.error);
  const liked = useLiked(track?.id);
  const toggleLike = useLib((s) => s.toggleLike);
  const setFull = useUi((s) => s.setFullPlayer);
  const [r, g, b] = useDominant(track);
  const startY = useRef<number | null>(null);
  if (!track) return null;
  const busy = status === "loading";
  const playing = status === "playing";
  return (
    <div
      className="fixed inset-x-2 z-30 overflow-hidden rounded-xl shadow-xl"
      style={{ bottom: "calc(var(--tabbar-h) + 6px)", background: `rgb(${Math.round(r * 0.75 + 20)},${Math.round(g * 0.75 + 20)},${Math.round(b * 0.75 + 20)})`, transition: "background 0.5s" }}
      onTouchStart={(e) => (startY.current = e.touches[0].clientY)}
      onTouchEnd={(e) => {
        if (startY.current !== null && startY.current - e.changedTouches[0].clientY > 30) setFull(true);
        startY.current = null;
      }}
    >
      <div className="flex h-[54px] items-center gap-2.5 pl-2 pr-1.5">
        <button onClick={() => setFull(true)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
          <TrackCover track={track} className="h-10 w-10" iconSize={16} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13.5px] font-semibold">{track.title}</div>
            <div className={cn("truncate text-xs", status === "error" ? "text-red-200" : "text-white/70")}>
              {status === "error" ? error : track.artist}
            </div>
          </div>
        </button>
        <button onClick={() => toggleLike(track)} aria-label="Polub" className="press p-2">
          <Heart size={22} className={liked ? "fill-brand text-brand" : "text-white/80"} />
        </button>
        <button onClick={() => toggle()} aria-label={playing ? "Pauza" : "Odtwarzaj"} className="press p-2">
          {busy ? <Spinner size={22} /> : playing ? <Pause size={24} fill="white" /> : <Play size={24} fill="white" />}
        </button>
      </div>
      <div className="mx-2 mb-[3px] h-[2px] rounded-full bg-white/20">
        <div className="h-full rounded-full bg-white" style={{ width: duration ? `${Math.min(100, (position / duration) * 100)}%` : "0%" }} />
      </div>
    </div>
  );
}

/* ------------------------------ Slider ------------------------------ */
function SeekBar() {
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const [drag, setDrag] = useState<number | null>(null);
  const value = drag ?? position;
  const pct = duration ? Math.min(100, (value / duration) * 100) : 0;
  const commit = () => {
    if (drag !== null) {
      seek(drag);
      setDrag(null);
    }
  };
  return (
    <div>
      <input
        type="range"
        className="seek"
        min={0}
        max={duration || 1}
        step={0.5}
        value={Math.min(value, duration || 1)}
        style={{ ["--p" as string]: `${pct}%` }}
        onChange={(e) => setDrag(Number(e.target.value))}
        onPointerUp={commit}
        onTouchEnd={commit}
        onMouseUp={commit}
        onKeyUp={commit}
        aria-label="Postęp utworu"
      />
      <div className="-mt-1 flex justify-between text-[11px] tabular-nums text-white/60">
        <span>{fmtTime(value)}</span>
        <span>{duration ? fmtTime(duration) : "--:--"}</span>
      </div>
    </div>
  );
}

/* ------------------------------ Full player ------------------------------ */
export function FullPlayer() {
  const open = useUi((s) => s.fullPlayer);
  const setFull = useUi((s) => s.setFullPlayer);
  const setQueueOpen = useUi((s) => s.setQueueOpen);
  const setMenu = useUi((s) => s.setMenuTrack);
  const setMatch = useUi((s) => s.setMatchTrack);
  const track = useCurrent();
  const status = usePlayer((s) => s.status);
  const error = usePlayer((s) => s.error);
  const needsTap = usePlayer((s) => s.needsTap);
  const backend = usePlayer((s) => s.backend);
  const shuffle = useLib((s) => s.shuffle);
  const repeat = useLib((s) => s.repeat);
  const contextName = useLib((s) => s.contextName);
  const toggleLike = useLib((s) => s.toggleLike);
  const liked = useLiked(track?.id);
  const [r, g, b] = useDominant(track);

  const [dy, setDy] = useState(0);
  const [dx, setDx] = useState(0);
  const touch = useRef<{ x: number; y: number; mode: "none" | "v" | "h" } | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  const onStart = (e: React.TouchEvent) => {
    if ((e.target as HTMLElement).tagName === "INPUT") return;
    touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, mode: "none" };
  };
  const onMove = (e: React.TouchEvent) => {
    const t = touch.current;
    if (!t) return;
    const mx = e.touches[0].clientX - t.x;
    const my = e.touches[0].clientY - t.y;
    if (t.mode === "none" && (Math.abs(mx) > 8 || Math.abs(my) > 8)) {
      t.mode = Math.abs(my) > Math.abs(mx) ? "v" : "h";
    }
    if (t.mode === "v" && my > 0 && (panel.current?.scrollTop ?? 0) <= 0) setDy(my);
    if (t.mode === "h") setDx(mx);
  };
  const onEnd = () => {
    const t = touch.current;
    touch.current = null;
    if (t?.mode === "v" && dy > 110) setFull(false);
    if (t?.mode === "h") {
      if (dx < -70) next(false);
      else if (dx > 70) prev();
    }
    setDy(0);
    setDx(0);
  };

  const busy = status === "loading";
  const playing = status === "playing";
  const base = `rgb(${r},${g},${b})`;

  return (
    <div
      ref={panel}
      className="scroll-y fixed inset-0 z-50 flex flex-col text-white"
      style={{
        transform: open ? `translateY(${dy}px)` : "translateY(105%)",
        transition: dy || dx ? "none" : "transform 0.35s cubic-bezier(0.2,0.8,0.2,1)",
        background: `linear-gradient(180deg, ${base} 0%, #121212 88%)`,
        visibility: open ? "visible" : "hidden",
        paddingTop: "calc(var(--sat) + 8px)",
        paddingBottom: "calc(var(--sab) + 12px)",
      }}
      onTouchStart={onStart}
      onTouchMove={onMove}
      onTouchEnd={onEnd}
      aria-hidden={!open}
    >
      <div className="flex shrink-0 items-center justify-between px-4">
        <button onClick={() => setFull(false)} aria-label="Zwiń" className="press p-2">
          <ChevronDown size={28} />
        </button>
        <div className="min-w-0 text-center">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-white/70">Odtwarzanie</div>
          <div className="max-w-[55vw] truncate text-xs font-bold">{contextName || "Kolejka"}</div>
        </div>
        <button onClick={() => track && setMenu({ track })} aria-label="Więcej" className="press p-2">
          <MoreHorizontal size={24} />
        </button>
      </div>

      {track ? (
        <div className="flex min-h-0 flex-1 flex-col justify-between px-6 pt-2">
          <div className="flex flex-1 items-center justify-center py-3">
            <div
              style={{
                transform: `translateX(${dx * 0.4}px) scale(${playing || busy ? 1 : 0.88})`,
                transition: dx ? "none" : "transform 0.35s cubic-bezier(0.2,0.8,0.2,1)",
              }}
              className="aspect-square w-full max-w-[min(100%,44vh)] overflow-hidden rounded-lg shadow-[0_20px_50px_rgba(0,0,0,0.55)]"
            >
              <Cover src={coverOf(track)} seed={track.artist + track.title} className="h-full w-full !rounded-lg" iconSize={64} />
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate text-[22px] font-bold leading-tight">{track.title}</div>
                <div className="truncate text-base text-white/70">{track.artist}</div>
              </div>
              <button onClick={() => toggleLike(track)} aria-label="Polub" className="press p-1">
                <Heart size={28} className={liked ? "fill-brand text-brand" : "text-white"} />
              </button>
            </div>

            {status === "error" && error && (
              <div className="mb-2 flex items-start gap-2 rounded-lg bg-red-500/20 p-3 text-[13px] text-red-100">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <div className="flex-1">
                  {error}
                  <div className="mt-2 flex gap-2">
                    <button onClick={() => reloadCurrent()} className="press rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
                      Spróbuj ponownie
                    </button>
                    <button onClick={() => setMatch(track)} className="press rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
                      Zmień źródło
                    </button>
                  </div>
                </div>
              </div>
            )}
            {needsTap && status !== "error" && (
              <div className="mb-2 rounded-lg bg-white/15 p-2.5 text-center text-[13px]">
                iOS wymaga dotknięcia — naciśnij ▶, aby rozpocząć odtwarzanie.
              </div>
            )}

            <SeekBar />

            <div className="mt-1 flex items-center justify-between">
              <button onClick={toggleShuffle} aria-label="Losowo" className="press relative p-2.5">
                <Shuffle size={24} className={shuffle ? "text-brand" : "text-white/80"} />
                {shuffle && <span className="absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-brand" />}
              </button>
              <button onClick={() => prev()} aria-label="Poprzedni" className="press p-2.5">
                <SkipBack size={34} fill="white" />
              </button>
              <button
                onClick={() => toggle()}
                aria-label={playing ? "Pauza" : "Odtwarzaj"}
                className="press flex h-[68px] w-[68px] items-center justify-center rounded-full bg-white text-black"
              >
                {busy ? (
                  <Spinner size={28} className="!border-black/20 !border-t-black" />
                ) : playing ? (
                  <Pause size={32} fill="black" />
                ) : (
                  <Play size={32} fill="black" className="ml-1" />
                )}
              </button>
              <button onClick={() => next(false)} aria-label="Następny" className="press p-2.5">
                <SkipForward size={34} fill="white" />
              </button>
              <button onClick={cycleRepeat} aria-label="Powtarzanie" className="press relative p-2.5">
                {repeat === "one" ? <Repeat1 size={24} className="text-brand" /> : <Repeat size={24} className={repeat === "all" ? "text-brand" : "text-white/80"} />}
                {repeat !== "off" && <span className="absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-brand" />}
              </button>
            </div>

            <div className="mt-2 flex items-center justify-between gap-3">
              <button
                onClick={() => setMatch(track)}
                className="press flex min-w-0 items-center gap-2 rounded-full bg-black/25 px-3 py-1.5 text-xs text-white/80"
              >
                <ArrowLeftRight size={14} className="shrink-0" />
                <span className="truncate">
                  {track.matchChannel ? `Źródło: ${track.matchChannel}` : "Zmień źródło audio"}
                  {backend === "youtube" ? " · YouTube" : backend === "audio" ? " · strumień" : ""}
                </span>
              </button>
              <button onClick={() => setQueueOpen(true)} aria-label="Kolejka" className="press p-2">
                <ListMusic size={24} />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center text-white/60">Brak utworu w kolejce</div>
      )}
    </div>
  );
}

/* ------------------------------ Queue ------------------------------ */
export function QueueSheet() {
  const open = useUi((s) => s.queueOpen);
  const setOpen = useUi((s) => s.setQueueOpen);
  const queue = useLib((s) => s.queue);
  const index = useLib((s) => s.index);
  const remove = useLib((s) => s.queueRemove);
  const move = useLib((s) => s.queueMove);
  const status = usePlayer((s) => s.status);
  const cur = queue[index];
  const upcoming = queue.slice(index + 1);

  return (
    <Sheet open={open} onClose={() => setOpen(false)} title="Kolejka odtwarzania" tall z={70}>
      {cur && (
        <>
          <div className="mb-2 mt-1 text-xs font-bold uppercase tracking-wider text-white/50">Teraz odtwarzane</div>
          <div className="flex items-center gap-3 py-1.5">
            <TrackCover track={cur} className="h-12 w-12" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium text-brand">{cur.title}</div>
              <div className="truncate text-[13px] text-white/60">{cur.artist}</div>
            </div>
            {status === "loading" && <Spinner size={16} />}
          </div>
        </>
      )}
      <div className="mb-2 mt-4 text-xs font-bold uppercase tracking-wider text-white/50">Następne ({upcoming.length})</div>
      {upcoming.length === 0 && <div className="py-6 text-center text-sm text-white/50">Brak kolejnych utworów w kolejce.</div>}
      {upcoming.map((t, k) => {
        const i = index + 1 + k;
        return (
          <div key={`${t.id}-${i}`} className="flex items-center gap-2 py-1.5">
            <GripVertical size={16} className="shrink-0 text-white/25" />
            <button onClick={() => startIndex(i)} className="press flex min-w-0 flex-1 items-center gap-3 text-left">
              <TrackCover track={t} className="h-11 w-11" iconSize={16} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px]">{t.title}</div>
                <div className="truncate text-[13px] text-white/60">{t.artist}</div>
              </div>
            </button>
            <button disabled={i === index + 1} onClick={() => move(i, i - 1)} aria-label="W górę" className="press p-1.5 text-white/60 disabled:opacity-20">
              <ArrowUp size={18} />
            </button>
            <button disabled={i === queue.length - 1} onClick={() => move(i, i + 1)} aria-label="W dół" className="press p-1.5 text-white/60 disabled:opacity-20">
              <ArrowDown size={18} />
            </button>
            <button onClick={() => remove(i)} aria-label="Usuń z kolejki" className="press p-1.5 text-white/60">
              <X size={18} />
            </button>
          </div>
        );
      })}
    </Sheet>
  );
}
