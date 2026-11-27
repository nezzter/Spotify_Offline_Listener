import { useEffect, useMemo, useState } from "react";
import { Download, Heart, Settings as SettingsIcon, Sparkles } from "lucide-react";
import { useLib } from "../lib/store";
import { useUi } from "../lib/ui";
import { playTracks } from "../lib/engine";
import { artistTopByName, chartPlaylists, chartTracks, playlistTracks, type PlaylistHit } from "../lib/catalog";
import type { Track } from "../lib/types";
import { Cover, SectionTitle, TrackCover } from "../components/ui";
import { TrackRow } from "../components/TrackRow";
import { dedupeTracks, shuffle, trackKey } from "../lib/util";

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return "Dobrej nocy";
  if (h < 12) return "Dzień dobry";
  if (h < 18) return "Miłego dnia";
  return "Dobry wieczór";
}

function HCard({ cover, seed, title, subtitle, onClick, round }: { cover?: string; seed: string; title: string; subtitle?: string; onClick: () => void; round?: boolean }) {
  return (
    <button onClick={onClick} className="press w-[140px] shrink-0 text-left">
      <Cover src={cover} seed={seed} round={round} className="h-[140px] w-[140px] shadow-lg" iconSize={36} />
      <div className="mt-2 truncate text-[14px] font-semibold">{title}</div>
      {subtitle && <div className="line-clamp-2 text-xs text-white/55">{subtitle}</div>}
    </button>
  );
}

export function Home() {
  const playlists = useLib((s) => s.playlists);
  const liked = useLib((s) => s.liked);
  const history = useLib((s) => s.history);
  const push = useUi((s) => s.push);
  const setImport = useUi((s) => s.setImportOpen);
  const [chart, setChart] = useState<Track[]>([]);
  const [chartPl, setChartPl] = useState<PlaylistHit[]>([]);
  const [chartErr, setChartErr] = useState(false);

  useEffect(() => {
    let alive = true;
    chartTracks(15)
      .then((t) => alive && setChart(t))
      .catch(() => alive && setChartErr(true));
    chartPlaylists(10)
      .then((t) => alive && setChartPl(t))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const mixes = useMemo(() => {
    const count = new Map<string, { n: number; track: Track }>();
    for (const t of [...history, ...liked]) {
      const a = t.artist.split(/[,;&]/)[0].trim();
      if (!a) continue;
      const e = count.get(a);
      if (e) e.n++;
      else count.set(a, { n: 1, track: t });
    }
    return [...count.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 6);
  }, [history, liked]);

  const openMix = (artist: string) => {
    const lib = useLib.getState();
    const own = [...lib.liked, ...lib.history, ...lib.playlists.flatMap((p) => p.tracks)].filter((t) => t.artist.toLowerCase().includes(artist.toLowerCase()));
    push({
      type: "collection",
      title: `Miks: ${artist}`,
      subtitle: "Na podstawie Twojej historii",
      saveAs: "mix",
      load: async () => {
        const top = await artistTopByName(artist, 30).catch(() => [] as Track[]);
        const seen = new Set<string>();
        const merged = dedupeTracks([...shuffle(own), ...shuffle(top)]).filter((t) => {
          const k = trackKey(t);
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        if (!merged.length) throw new Error("Nie udało się zbudować miksu. Sprawdź połączenie z internetem.");
        return merged;
      },
    });
  };

  const quick = [
    { key: "liked", title: "Polubione utwory", onClick: () => push({ type: "liked" }), liked: true as const },
    ...playlists.slice(0, 5).map((p) => ({
      key: p.id,
      title: p.name,
      cover: p.cover || p.tracks.find((t) => t.cover)?.cover,
      onClick: () => push({ type: "playlist", id: p.id }),
      liked: false as const,
    })),
  ];

  const recent = history.slice(0, 15);
  const empty = !playlists.length && !liked.length && !history.length;

  return (
    <div className="pb-8" style={{ background: "linear-gradient(180deg, #1f3a2a 0%, #121212 260px)" }}>
      <div className="flex items-center justify-between px-4" style={{ paddingTop: "calc(var(--sat) + 14px)" }}>
        <h1 className="text-[26px] font-extrabold">{greeting()}</h1>
        <div className="flex gap-1">
          <button onClick={() => setImport(true)} aria-label="Importuj" className="press rounded-full p-2.5">
            <Download size={24} />
          </button>
          <button onClick={() => push({ type: "settings" })} aria-label="Ustawienia" className="press rounded-full p-2.5">
            <SettingsIcon size={24} />
          </button>
        </div>
      </div>

      {empty && (
        <div className="mx-4 mt-4 rounded-2xl bg-gradient-to-br from-brand/30 to-card2 p-5">
          <div className="mb-1 flex items-center gap-2 text-lg font-extrabold">
            <Sparkles size={20} className="text-brand" /> Zacznij od swojej muzyki
          </div>
          <p className="mb-4 text-sm text-white/70">
            Wklej link do publicznej playlisty Spotify albo wgraj plik CSV — dopasujemy pełne utwory i zagrają bez reklam.
          </p>
          <button onClick={() => setImport(true)} className="press rounded-full bg-brand px-6 py-3 font-bold text-black">
            Importuj playlistę
          </button>
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-2 px-4">
        {quick.map((q) => (
          <button key={q.key} onClick={q.onClick} className="press flex h-14 items-center overflow-hidden rounded-md bg-white/10 text-left">
            {q.liked ? (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center bg-gradient-to-br from-indigo-600 to-blue-200">
                <Heart size={22} fill="white" />
              </div>
            ) : (
              <Cover src={(q as { cover?: string }).cover} seed={q.title} className="h-14 w-14 !rounded-none" iconSize={20} />
            )}
            <span className="line-clamp-2 flex-1 px-2.5 text-[13px] font-bold leading-tight">{q.title}</span>
          </button>
        ))}
      </div>

      {recent.length > 0 && (
        <>
          <SectionTitle>Ostatnio odtwarzane</SectionTitle>
          <div className="no-scrollbar flex gap-3 overflow-x-auto px-4">
            {recent.map((t) => (
              <button key={t.id} onClick={() => playTracks(recent, recent.indexOf(t), "Ostatnio odtwarzane")} className="press w-[130px] shrink-0 text-left">
                <TrackCover track={t} className="h-[130px] w-[130px] shadow-lg" iconSize={32} />
                <div className="mt-2 truncate text-[13.5px] font-semibold">{t.title}</div>
                <div className="truncate text-xs text-white/55">{t.artist}</div>
              </button>
            ))}
          </div>
        </>
      )}

      {mixes.length > 0 && (
        <>
          <SectionTitle>Miksy dla Ciebie</SectionTitle>
          <div className="no-scrollbar flex gap-3 overflow-x-auto px-4">
            {mixes.map(([artist, e]) => (
              <HCard key={artist} cover={e.track.cover} seed={artist} title={`Miks: ${artist}`} subtitle={`Na podstawie historii odtwarzania`} onClick={() => openMix(artist)} />
            ))}
          </div>
        </>
      )}

      {playlists.length > 0 && (
        <>
          <SectionTitle>Twoje playlisty</SectionTitle>
          <div className="no-scrollbar flex gap-3 overflow-x-auto px-4">
            {playlists.map((p) => (
              <HCard
                key={p.id}
                cover={p.cover || p.tracks.find((t) => t.cover)?.cover}
                seed={p.name}
                title={p.name}
                subtitle={`${p.tracks.length} utworów`}
                onClick={() => push({ type: "playlist", id: p.id })}
              />
            ))}
          </div>
        </>
      )}

      {chartPl.length > 0 && (
        <>
          <SectionTitle>Popularne playlisty</SectionTitle>
          <div className="no-scrollbar flex gap-3 overflow-x-auto px-4">
            {chartPl.map((p) => (
              <HCard
                key={p.id}
                cover={p.cover}
                seed={p.title}
                title={p.title}
                subtitle={p.count ? `${p.count} utworów` : p.author}
                onClick={() => push({ type: "collection", title: p.title, subtitle: p.author, cover: p.cover, saveAs: "deezer", load: () => playlistTracks(p.id) })}
              />
            ))}
          </div>
        </>
      )}

      {chart.length > 0 && (
        <>
          <SectionTitle>Na topie teraz</SectionTitle>
          {chart.slice(0, 10).map((t, i) => (
            <TrackRow key={t.id} track={t} onPlay={() => playTracks(chart, i, "Na topie teraz")} />
          ))}
        </>
      )}
      {chartErr && !chart.length && <div className="px-4 pt-6 text-center text-xs text-white/40">Nie udało się pobrać popularnych utworów (sprawdź połączenie z internetem).</div>}
    </div>
  );
}
