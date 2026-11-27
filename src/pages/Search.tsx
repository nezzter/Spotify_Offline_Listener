import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Search as SearchIcon, X } from "lucide-react";
import { useLib } from "../lib/store";
import { useUi } from "../lib/ui";
import { playTracks } from "../lib/engine";
import {
  artistTop, chartPlaylists, playlistTracks, searchArtists, searchPlaylists, searchTracks,
  type ArtistHit, type PlaylistHit,
} from "../lib/catalog";
import type { Track } from "../lib/types";
import { Cover, SectionTitle, Spinner } from "../components/ui";
import { TrackRow } from "../components/TrackRow";
import { cn } from "../utils/cn";

type Seg = "all" | "tracks" | "artists" | "playlists";

export function SearchPage() {
  const [q, setQ] = useState("");
  const [seg, setSeg] = useState<Seg>("all");
  const [tracks, setTracks] = useState<Track[]>([]);
  const [artists, setArtists] = useState<ArtistHit[]>([]);
  const [pls, setPls] = useState<PlaylistHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [browse, setBrowse] = useState<PlaylistHit[]>([]);
  const reqId = useRef(0);
  const recent = useLib((s) => s.recentSearches);
  const addRecent = useLib((s) => s.addRecentSearch);
  const clearRecent = useLib((s) => s.clearRecentSearches);
  const push = useUi((s) => s.push);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    chartPlaylists(12).then(setBrowse).catch(() => {});
  }, []);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) {
      setTracks([]);
      setArtists([]);
      setPls([]);
      setErr("");
      setLoading(false);
      return;
    }
    const id = ++reqId.current;
    setLoading(true);
    const t = setTimeout(async () => {
      const [a, b, c] = await Promise.allSettled([searchTracks(query, 30), searchArtists(query, 12), searchPlaylists(query, 12)]);
      if (id !== reqId.current) return;
      setTracks(a.status === "fulfilled" ? a.value : []);
      setArtists(b.status === "fulfilled" ? b.value : []);
      setPls(c.status === "fulfilled" ? c.value : []);
      if (a.status === "rejected" && b.status === "rejected" && c.status === "rejected") {
        setErr(navigator.onLine ? "Wyszukiwarka jest chwilowo niedostępna. Spróbuj ponownie za chwilę." : "Brak połączenia z internetem.");
      } else setErr("");
      setLoading(false);
    }, 380);
    return () => clearTimeout(t);
  }, [q]);

  const openArtist = (a: ArtistHit) => {
    addRecent(q);
    push({ type: "collection", title: a.name, subtitle: "Wykonawca", cover: a.picture, load: () => artistTop(a.id, 50) });
  };
  const openPlaylist = (p: PlaylistHit) => {
    addRecent(q);
    push({ type: "collection", title: p.title, subtitle: p.author, cover: p.cover, saveAs: "deezer", load: () => playlistTracks(p.id) });
  };

  const hasQuery = q.trim().length >= 2;
  const none = hasQuery && !loading && !err && !tracks.length && !artists.length && !pls.length;
  const showTracks = seg === "all" || seg === "tracks";
  const showArtists = seg === "all" || seg === "artists";
  const showPls = seg === "all" || seg === "playlists";
  const trackList = seg === "all" ? tracks.slice(0, 8) : tracks;

  const segs: [Seg, string][] = [
    ["all", "Wszystko"],
    ["tracks", "Utwory"],
    ["artists", "Wykonawcy"],
    ["playlists", "Playlisty"],
  ];

  return (
    <div className="pb-8">
      <div className="sticky top-0 z-10 bg-[#121212] px-4 pb-2" style={{ paddingTop: "calc(var(--sat) + 12px)" }}>
        <h1 className="mb-3 text-[26px] font-extrabold">Szukaj</h1>
        <div className="flex items-center gap-2 rounded-lg bg-white px-3 text-black">
          <SearchIcon size={20} />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                addRecent(q);
                inputRef.current?.blur();
              }
            }}
            enterKeyHint="search"
            autoCapitalize="off"
            autoCorrect="off"
            placeholder="Co chcesz dziś posłuchać?"
            className="min-w-0 flex-1 bg-transparent py-3 font-medium outline-none placeholder:text-black/50"
          />
          {q && (
            <button onClick={() => setQ("")} aria-label="Wyczyść">
              <X size={20} />
            </button>
          )}
        </div>
        {hasQuery && (
          <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
            {segs.map(([k, label]) => (
              <button
                key={k}
                onClick={() => setSeg(k)}
                className={cn("press shrink-0 rounded-full px-4 py-1.5 text-[13px] font-semibold", seg === k ? "bg-brand text-black" : "bg-white/10")}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {!hasQuery && (
        <>
          {recent.length > 0 && (
            <>
              <SectionTitle
                action={
                  <button onClick={clearRecent} className="text-xs font-semibold text-white/60">
                    Wyczyść
                  </button>
                }
              >
                Ostatnie wyszukiwania
              </SectionTitle>
              <div className="flex flex-wrap gap-2 px-4">
                {recent.map((r) => (
                  <button key={r} onClick={() => setQ(r)} className="press rounded-full bg-white/10 px-3.5 py-1.5 text-sm">
                    {r}
                  </button>
                ))}
              </div>
            </>
          )}
          {browse.length > 0 && (
            <>
              <SectionTitle>Przeglądaj playlisty</SectionTitle>
              <div className="grid grid-cols-2 gap-3 px-4">
                {browse.map((p) => (
                  <button key={p.id} onClick={() => openPlaylist(p)} className="press text-left">
                    <Cover src={p.cover} seed={p.title} className="aspect-square w-full" iconSize={36} />
                    <div className="mt-1.5 truncate text-sm font-semibold">{p.title}</div>
                    <div className="truncate text-xs text-white/50">{p.author}</div>
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {loading && (
        <div className="flex justify-center py-8">
          <Spinner size={26} />
        </div>
      )}
      {err && (
        <div className="mx-4 mt-4 flex items-start gap-2 rounded-xl bg-red-500/15 p-4 text-sm text-red-200">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" /> {err}
        </div>
      )}
      {none && <div className="px-8 py-12 text-center text-white/50">Brak wyników dla „{q}”.</div>}

      {hasQuery && !err && (
        <>
          {showTracks && tracks.length > 0 && (
            <>
              {seg === "all" && <SectionTitle>Utwory</SectionTitle>}
              <div className={seg === "all" ? "" : "mt-2"}>
                {trackList.map((t, i) => (
                  <TrackRow
                    key={t.id}
                    track={t}
                    onPlay={() => {
                      addRecent(q);
                      playTracks(tracks, i, `Wyniki: ${q.trim()}`);
                    }}
                  />
                ))}
              </div>
              {seg === "all" && tracks.length > 8 && (
                <button onClick={() => setSeg("tracks")} className="press mx-4 mt-2 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold">
                  Pokaż wszystkie utwory
                </button>
              )}
            </>
          )}
          {showArtists && artists.length > 0 && (
            <>
              {seg === "all" && <SectionTitle>Wykonawcy</SectionTitle>}
              {seg === "all" ? (
                <div className="no-scrollbar flex gap-4 overflow-x-auto px-4">
                  {artists.map((a) => (
                    <button key={a.id} onClick={() => openArtist(a)} className="press w-[104px] shrink-0 text-center">
                      <Cover src={a.picture} seed={a.name} round className="h-[104px] w-[104px]" iconSize={30} />
                      <div className="mt-2 truncate text-[13px] font-semibold">{a.name}</div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="mt-2">
                  {artists.map((a) => (
                    <button key={a.id} onClick={() => openArtist(a)} className="press flex w-full items-center gap-3 px-4 py-2 text-left">
                      <Cover src={a.picture} seed={a.name} round className="h-14 w-14" />
                      <div>
                        <div className="font-semibold">{a.name}</div>
                        <div className="text-xs text-white/50">Wykonawca</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          {showPls && pls.length > 0 && (
            <>
              {seg === "all" && <SectionTitle>Playlisty</SectionTitle>}
              <div className={cn("px-4", seg === "all" ? "no-scrollbar flex gap-3 overflow-x-auto" : "mt-2 grid grid-cols-2 gap-3")}>
                {pls.map((p) => (
                  <button key={p.id} onClick={() => openPlaylist(p)} className={cn("press text-left", seg === "all" && "w-[140px] shrink-0")}>
                    <Cover src={p.cover} seed={p.title} className={seg === "all" ? "h-[140px] w-[140px]" : "aspect-square w-full"} iconSize={36} />
                    <div className="mt-1.5 truncate text-sm font-semibold">{p.title}</div>
                    <div className="truncate text-xs text-white/50">
                      {p.count ? `${p.count} utworów` : ""} {p.author ? `· ${p.author}` : ""}
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
