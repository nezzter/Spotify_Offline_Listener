import { useMemo } from "react";
import { RefreshCw } from "lucide-react";
import { useLib } from "../lib/store";
import { startMatching, useJobs } from "../lib/matcher";
import { ProgressBar, Spinner } from "./ui";

export function useMatchProgress(playlistId: string) {
  const pl = useLib((s) => s.playlists.find((p) => p.id === playlistId));
  const job = useJobs((s) => s.jobs[playlistId]);
  return useMemo(() => {
    const tracks = pl?.tracks ?? [];
    return {
      total: tracks.length,
      matched: tracks.filter((t) => t.videoId).length,
      failed: tracks.filter((t) => t.matched === "fail" && !t.videoId).length,
      running: !!job?.running,
      error: job?.error,
    };
  }, [pl, job]);
}

export function MatchProgress({ playlistId, compact }: { playlistId: string; compact?: boolean }) {
  const p = useMatchProgress(playlistId);
  if (!p.total) return null;
  const complete = p.matched + p.failed >= p.total;
  if (compact) {
    if (!p.running) return null;
    return <ProgressBar value={p.matched + p.failed} total={p.total} className="mt-1.5 h-1" />;
  }
  if (complete && !p.running && !p.failed && !p.error) return null;
  return (
    <div className="mx-4 mb-3 rounded-xl bg-card2 p-3">
      <div className="mb-2 flex items-center justify-between text-sm">
        <span className="font-medium">
          Dopasowano {p.matched} z {p.total} utworów
        </span>
        {p.running ? (
          <Spinner size={16} />
        ) : !complete || p.error ? (
          <button
            onClick={() => startMatching(playlistId)}
            className="press flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold"
          >
            <RefreshCw size={12} /> Dopasuj brakujące
          </button>
        ) : null}
      </div>
      <ProgressBar value={p.matched} total={p.total} />
      {p.failed > 0 && (
        <div className="mt-2 text-xs text-amber-300/90">
          Nie znaleziono {p.failed} utworów — otwórz menu utworu i wybierz „Zmień źródło audio”.
        </div>
      )}
      {p.error && <div className="mt-2 text-xs text-red-300">{p.error}</div>}
      {!p.running && !p.error && p.matched < p.total - p.failed && (
        <div className="mt-2 text-xs text-white/50">Pozostałe utwory zostaną dopasowane przy pierwszym odtworzeniu.</div>
      )}
    </div>
  );
}
