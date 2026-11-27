import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Check, ChevronLeft, Heart, Minus, Pause, Pencil, Play, Plus, Shuffle, Trash2, AlertTriangle } from "lucide-react";
import type { Track } from "../lib/types";
import { useLib } from "../lib/store";
import { usePlayer } from "../lib/playerStore";
import { useUi, type View } from "../lib/ui";
import { playShuffled, playTracks, toggle } from "../lib/engine";
import { startMatching } from "../lib/matcher";
import { Cover, Spinner, useDominantUrl } from "../components/ui";
import { TrackRow } from "../components/TrackRow";
import { MatchProgress } from "../components/MatchProgress";
import { pluralTracks } from "../lib/util";
import { cn } from "../utils/cn";

interface Props {
  title: string;
  subtitle?: string;
  cover?: string;
  tracks: Track[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  playlistId?: string;
  isLiked?: boolean;
  onSave?: () => void;
  saved?: boolean;
  badge?: string;
}

export function TracksPage(p: Props) {
  const pop = useUi((s) => s.pop);
  const toast = useUi((s) => s.toast);
  const status = usePlayer((s) => s.status);
  const contextName = useLib((s) => s.contextName);
  const moveTrack = useLib((s) => s.moveTrackInPlaylist);
  const removeTrack = useLib((s) => s.removeTrackFromPlaylist);
  const toggleLike = useLib((s) => s.toggleLike);
  const rename = useLib((s) => s.renamePlaylist);
  const del = useLib((s) => s.deletePlaylist);
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(p.title);
  useEffect(() => setName(p.title), [p.title]);

  const editable = !!p.playlistId || !!p.isLiked;
  const cover = p.cover || p.tracks.find((t) => t.cover)?.cover;
  const [r, g, b] = useDominantUrl(cover, p.title);
  const thisPlaying = contextName === p.title && (status === "playing" || status === "loading");

  const playAt = (i: number) => playTracks(p.tracks, i, p.title);

  return (
    <div className="min-h-full pb-6">
      <div style={{ background: `linear-gradient(180deg, rgb(${r},${g},${b}) 0%, #121212 100%)` }} className="relative px-4 pb-4">
        <button
          onClick={pop}
          aria-label="Wstecz"
          className="press absolute left-2 flex h-10 w-10 items-center justify-center rounded-full bg-black/30"
          style={{ top: "calc(var(--sat) + 8px)" }}
        >
          <ChevronLeft size={26} />
        </button>
        <div style={{ paddingTop: "calc(var(--sat) + 56px)" }} className="flex justify-center">
          {p.isLiked ? (
            <div className="flex h-[200px] w-[200px] items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-blue-200 shadow-2xl">
              <Heart size={80} fill="white" />
            </div>
          ) : (
            <Cover src={cover} seed={p.title} className="h-[200px] w-[200px] shadow-[0_16px_40px_rgba(0,0,0,0.5)]" iconSize={64} />
          )}
        </div>
        {edit && p.playlistId ? (
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => p.playlistId && rename(p.playlistId, name)}
            className="mt-4 w-full rounded-lg bg-black/30 px-3 py-2 text-2xl font-extrabold outline-none"
          />
        ) : (
          <h1 className="mt-4 text-[26px] font-extrabold leading-tight">{p.title}</h1>
        )}
        <div className="mt-1 text-[13px] text-white/65">
          {p.badge && <span className="mr-1.5 rounded bg-brand/20 px-1.5 py-0.5 text-[11px] font-bold text-brand">{p.badge}</span>}
          {p.subtitle ? `${p.subtitle} · ` : ""}
          {pluralTracks(p.tracks.length)}
        </div>

        <div className="mt-4 flex items-center gap-3">
          {editable && p.tracks.length > 0 && (
            <button
              onClick={() => setEdit((e) => !e)}
              aria-label="Edytuj"
              className={cn("press flex h-10 w-10 items-center justify-center rounded-full", edit ? "bg-brand text-black" : "bg-white/10")}
            >
              {edit ? <Check size={20} /> : <Pencil size={18} />}
            </button>
          )}
          {p.onSave && (
            <button
              onClick={p.onSave}
              disabled={p.saved || p.tracks.length === 0}
              className="press flex h-10 items-center gap-1.5 rounded-full bg-white/10 px-4 text-sm font-semibold disabled:opacity-50"
            >
              {p.saved ? <Check size={16} /> : <Plus size={16} />}
              {p.saved ? "Zapisano" : "Zapisz w bibliotece"}
            </button>
          )}
          <div className="flex-1" />
          <button
            onClick={() => playShuffled(p.tracks, p.title)}
            disabled={!p.tracks.length}
            aria-label="Losowo"
            className="press flex h-10 w-10 items-center justify-center text-white/80 disabled:opacity-30"
          >
            <Shuffle size={26} />
          </button>
          <button
            onClick={() => (thisPlaying ? toggle() : playAt(0))}
            disabled={!p.tracks.length}
            aria-label="Odtwarzaj"
            className="press flex h-14 w-14 items-center justify-center rounded-full bg-brand text-black disabled:opacity-40"
          >
            {thisPlaying ? <Pause size={28} fill="black" /> : <Play size={28} fill="black" className="ml-1" />}
          </button>
        </div>
      </div>

      {p.playlistId && <MatchProgress playlistId={p.playlistId} />}
      {p.loading && (
        <div className="flex justify-center py-10">
          <Spinner size={28} />
        </div>
      )}
      {p.error && !p.loading && (
        <div className="mx-4 mt-2 rounded-xl bg-red-500/15 p-4 text-sm text-red-200">
          <div className="flex items-start gap-2">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" /> {p.error}
          </div>
          {p.onRetry && (
            <button onClick={p.onRetry} className="press mt-3 rounded-full bg-white/15 px-4 py-1.5 text-xs font-semibold">
              Spróbuj ponownie
            </button>
          )}
        </div>
      )}
      {!p.loading && !p.error && p.tracks.length === 0 && (
        <div className="px-8 py-12 text-center text-sm text-white/50">
          Ta lista jest pusta. Dodaj utwory z wyszukiwarki, wybierając „Dodaj do playlisty” w menu utworu.
        </div>
      )}

      <div className="mt-1">
        {p.tracks.map((t, i) => (
          <TrackRow
            key={`${t.id}-${i}`}
            track={t}
            playlistId={p.playlistId}
            onPlay={edit ? undefined : () => playAt(i)}
            right={
              edit ? (
                <div className="flex items-center">
                  <button
                    disabled={i === 0 || !p.playlistId}
                    onClick={() => p.playlistId && moveTrack(p.playlistId, i, i - 1)}
                    className="press p-2 text-white/70 disabled:opacity-20"
                    aria-label="W górę"
                  >
                    <ArrowUp size={18} />
                  </button>
                  <button
                    disabled={i === p.tracks.length - 1 || !p.playlistId}
                    onClick={() => p.playlistId && moveTrack(p.playlistId, i, i + 1)}
                    className="press p-2 text-white/70 disabled:opacity-20"
                    aria-label="W dół"
                  >
                    <ArrowDown size={18} />
                  </button>
                  <button
                    onClick={() => (p.isLiked ? toggleLike(t) : p.playlistId && removeTrack(p.playlistId, t.id))}
                    className="press p-2 text-red-400"
                    aria-label="Usuń"
                  >
                    <Minus size={20} />
                  </button>
                </div>
              ) : undefined
            }
          />
        ))}
      </div>

      {edit && p.playlistId && (
        <div className="px-4 pt-6">
          <button
            onClick={() => {
              if (window.confirm(`Usunąć playlistę „${p.title}”?`)) {
                del(p.playlistId!);
                toast("Usunięto playlistę");
                pop();
              }
            }}
            className="press flex w-full items-center justify-center gap-2 rounded-full bg-red-500/15 py-3 font-semibold text-red-300"
          >
            <Trash2 size={18} /> Usuń playlistę
          </button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ route wrappers ------------------------------ */
export function PlaylistRoute({ id }: { id: string }) {
  const pl = useLib((s) => s.playlists.find((p) => p.id === id));
  const pop = useUi((s) => s.pop);
  useEffect(() => {
    if (!pl) pop();
  }, [pl, pop]);
  if (!pl) return null;
  const badge = pl.source === "spotify" ? "Spotify" : pl.source === "csv" ? "CSV" : pl.source === "deezer" ? "Katalog" : undefined;
  return (
    <TracksPage
      title={pl.name}
      subtitle="Playlista"
      cover={pl.cover}
      tracks={pl.tracks}
      playlistId={pl.id}
      badge={badge}
    />
  );
}

export function LikedRoute() {
  const liked = useLib((s) => s.liked);
  return <TracksPage title="Polubione utwory" subtitle="Playlista" tracks={liked} isLiked />;
}

export function CollectionRoute({ view }: { view: Extract<View, { type: "collection" }> }) {
  const [tracks, setTracks] = useState<Track[]>(view.tracks ?? []);
  const [loading, setLoading] = useState(!view.tracks && !!view.load);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const create = useLib((s) => s.createPlaylist);
  const toast = useUi((s) => s.toast);

  useEffect(() => {
    if (view.tracks || !view.load) return;
    let alive = true;
    setLoading(true);
    setError(null);
    view
      .load()
      .then((t) => {
        if (!alive) return;
        setTracks(t);
        if (!t.length) setError("Nie znaleziono utworów.");
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Nie udało się pobrać utworów."))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const save = () => {
    const id = create(view.title, tracks, { cover: view.cover || tracks.find((t) => t.cover)?.cover, source: "deezer" });
    startMatching(id);
    setSaved(true);
    toast("Zapisano w bibliotece — dopasowuję audio w tle");
  };

  return (
    <TracksPage
      title={view.title}
      subtitle={view.subtitle}
      cover={view.cover}
      tracks={tracks}
      loading={loading}
      error={error}
      onRetry={() => setAttempt((a) => a + 1)}
      onSave={view.saveAs ? save : undefined}
      saved={saved}
    />
  );
}
