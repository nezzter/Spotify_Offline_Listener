import { useEffect, useState, type ReactNode } from "react";
import { Music, X } from "lucide-react";
import { cn } from "../utils/cn";
import { colorFromString, coverOf } from "../lib/util";
import type { Track } from "../lib/types";
import { getDominantColor } from "../lib/color";

export function Cover({
  src,
  seed,
  className,
  round,
  iconSize = 22,
}: {
  src?: string;
  seed: string;
  className?: string;
  round?: boolean;
  iconSize?: number;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const [r, g, b] = colorFromString(seed || "x");
  if (!src || failed) {
    return (
      <div
        className={cn("flex shrink-0 items-center justify-center text-white/70", round ? "rounded-full" : "rounded-md", className)}
        style={{ background: `linear-gradient(135deg, rgb(${r + 30},${g + 30},${b + 30}), rgb(${r},${g},${b}))` }}
      >
        <Music size={iconSize} />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      draggable={false}
      onError={() => setFailed(true)}
      className={cn("shrink-0 bg-card2 object-cover", round ? "rounded-full" : "rounded-md", className)}
    />
  );
}

export function TrackCover({ track, className, iconSize }: { track: Track; className?: string; iconSize?: number }) {
  return <Cover src={coverOf(track)} seed={track.artist + track.title} className={className} iconSize={iconSize} />;
}

export function Sheet({
  open,
  onClose,
  title,
  children,
  z = 60,
  tall,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  z?: number;
  tall?: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 animate-fade" style={{ zIndex: z }}>
      <div className="absolute inset-0 bg-black/70" onClick={onClose} />
      <div
        className={cn(
          "animate-sheet absolute inset-x-0 bottom-0 flex flex-col rounded-t-2xl bg-[#232323] shadow-2xl",
          tall ? "h-[92%]" : "max-h-[88%]"
        )}
        style={{ paddingBottom: "var(--sab)" }}
      >
        <div className="flex shrink-0 items-center justify-between px-4 pb-2 pt-3">
          <div className="mx-auto absolute left-1/2 top-1.5 h-1 w-9 -translate-x-1/2 rounded-full bg-white/25" />
          <div className="min-w-0 flex-1 pt-2 text-base font-bold">{title}</div>
          <button onClick={onClose} aria-label="Zamknij" className="press mt-1 rounded-full bg-white/10 p-1.5">
            <X size={18} />
          </button>
        </div>
        <div className="scroll-y min-h-0 flex-1 px-4 pb-4">{children}</div>
      </div>
    </div>
  );
}

export function Eq() {
  return (
    <div className="flex h-3.5 items-end gap-[2px]">
      {[0, 0.3, 0.15].map((d, i) => (
        <span key={i} className="eq-bar block h-full w-[3px] rounded-sm bg-brand" style={{ animationDelay: `${d}s` }} />
      ))}
    </div>
  );
}

export function Spinner({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cn("inline-block rounded-full border-2 border-white/25 border-t-white", className)}
      style={{ width: size, height: size, animation: "spin 0.8s linear infinite" }}
    />
  );
}

export function ProgressBar({ value, total, className }: { value: number; total: number; className?: string }) {
  const pct = total > 0 ? Math.min(100, (value / total) * 100) : 0;
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-white/15", className)}>
      <div className="h-full rounded-full bg-brand transition-all duration-300" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function useDominant(track: Track | undefined | null): [number, number, number] {
  const url = coverOf(track);
  const seed = track ? track.artist + track.title : "x";
  const [col, setCol] = useState<[number, number, number]>(() => colorFromString(seed));
  useEffect(() => {
    let alive = true;
    getDominantColor(url, seed).then((c) => alive && setCol(c));
    return () => {
      alive = false;
    };
  }, [url, seed]);
  return col;
}

export function useDominantUrl(url: string | undefined, seed: string): [number, number, number] {
  const [col, setCol] = useState<[number, number, number]>(() => colorFromString(seed));
  useEffect(() => {
    let alive = true;
    getDominantColor(url, seed).then((c) => alive && setCol(c));
    return () => {
      alive = false;
    };
  }, [url, seed]);
  return col;
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 mt-6 flex items-center justify-between px-4">
      <h2 className="text-[22px] font-bold tracking-tight">{children}</h2>
      {action}
    </div>
  );
}
