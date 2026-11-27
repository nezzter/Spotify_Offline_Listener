import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle, ArrowLeftRight, Check, ClipboardPaste, ExternalLink, FileSpreadsheet, Heart, Link2, ListEnd, ListPlus,
  ListStart, Plus, Search as SearchIcon, User, FileText, Trash2,
} from "lucide-react";
import { Sheet, Cover, Spinner, TrackCover } from "./ui";
import { useLib } from "../lib/store";
import { useUi } from "../lib/ui";
import { addToQueue, playNext, reloadCurrent } from "../lib/engine";
import type { Candidate, Track } from "../lib/types";
import { buildQuery, scoreCandidate, startMatching } from "../lib/matcher";
import { parseYoutubeId, searchYoutube } from "../lib/youtube";
import { artistTopByName } from "../lib/catalog";
import { fmtTime, pluralTracks } from "../lib/util";
import { fetchSpotify, parseCsv, parseTextList, type ImportedCollection } from "../lib/spotify";
import { MatchProgress, useMatchProgress } from "./MatchProgress";
import { cn } from "../utils/cn";

/* ------------------------------ Track action menu ------------------------------ */
function MenuItem({ icon, label, onClick, danger }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className={cn("press flex w-full items-center gap-4 py-3 text-left text-[15px]", danger && "text-red-400")}>
      <span className="text-white/70">{icon}</span>
      {label}
    </button>
  );
}

export function TrackMenu() {
  const menu = useUi((s) => s.menuTrack);
  const setMenu = useUi((s) => s.setMenuTrack);
  const ui = useUi.getState;
  const liked = useLib((s) => (menu ? s.liked.some((t) => t.id === menu.track.id) : false));
  const toggleLike = useLib((s) => s.toggleLike);
  const removeFrom = useLib((s) => s.removeTrackFromPlaylist);
  const track = menu?.track;
  const close = () => setMenu(null);

  return (
    <Sheet open={!!menu} onClose={close} z={80}>
      {track && (
        <>
          <div className="mb-2 flex items-center gap-3 border-b border-white/10 pb-3">
            <TrackCover track={track} className="h-14 w-14" />
            <div className="min-w-0">
              <div className="truncate font-semibold">{track.title}</div>
              <div className="truncate text-sm text-white/60">{track.artist}</div>
            </div>
          </div>
          <MenuItem
            icon={<Heart size={22} className={liked ? "fill-brand text-brand" : ""} />}
            label={liked ? "Usuń z Polubionych" : "Dodaj do Polubionych"}
            onClick={() => {
              toggleLike(track);
              ui().toast(liked ? "Usunięto z Polubionych" : "Dodano do Polubionych");
              close();
            }}
          />
          <MenuItem
            icon={<ListPlus size={22} />}
            label="Dodaj do playlisty"
            onClick={() => {
              close();
              ui().setAddToPlaylist([track]);
            }}
          />
          <MenuItem
            icon={<ListStart size={22} />}
            label="Odtwórz jako następny"
            onClick={() => {
              playNext(track);
              ui().toast("Utwór odtworzy się jako następny");
              close();
            }}
          />
          <MenuItem
            icon={<ListEnd size={22} />}
            label="Dodaj do kolejki"
            onClick={() => {
              addToQueue(track);
              ui().toast("Dodano do kolejki");
              close();
            }}
          />
          <MenuItem
            icon={<ArrowLeftRight size={22} />}
            label="Zmień źródło audio"
            onClick={() => {
              close();
              ui().setMatchTrack(track);
            }}
          />
          {track.artist && (
            <MenuItem
              icon={<User size={22} />}
              label="Przejdź do wykonawcy"
              onClick={() => {
                const name = track.artist.split(/[,;&]/)[0].trim();
                close();
                ui().setFullPlayer(false);
                ui().setQueueOpen(false);
                ui().push({ type: "collection", title: name, subtitle: "Popularne utwory", load: () => artistTopByName(name, 50) });
              }}
            />
          )}
          {track.videoId && (
            <MenuItem
              icon={<ExternalLink size={22} />}
              label="Otwórz źródło w YouTube"
              onClick={() => {
                window.open(`https://www.youtube.com/watch?v=${track.videoId}`, "_blank", "noopener");
                close();
              }}
            />
          )}
          {menu?.playlistId && (
            <MenuItem
              danger
              icon={<Trash2 size={22} />}
              label="Usuń z tej playlisty"
              onClick={() => {
                removeFrom(menu.playlistId!, track.id);
                ui().toast("Usunięto z playlisty");
                close();
              }}
            />
          )}
        </>
      )}
    </Sheet>
  );
}

/* ------------------------------ Add to playlist ------------------------------ */
export function AddToPlaylistSheet() {
  const tracks = useUi((s) => s.addToPlaylistTrack);
  const setT = useUi((s) => s.setAddToPlaylist);
  const toast = useUi((s) => s.toast);
  const playlists = useLib((s) => s.playlists);
  const create = useLib((s) => s.createPlaylist);
  const addTo = useLib((s) => s.addTracksToPlaylist);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    if (!tracks) {
      setName("");
      setCreating(false);
    }
  }, [tracks]);

  return (
    <Sheet open={!!tracks} onClose={() => setT(null)} title="Dodaj do playlisty" z={85}>
      {tracks && (
        <>
          {creating ? (
            <form
              className="mb-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                create(name || "Nowa playlista", tracks);
                toast(`Utworzono playlistę „${name || "Nowa playlista"}”`);
                setT(null);
              }}
            >
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nazwa playlisty"
                className="min-w-0 flex-1 rounded-lg bg-card2 px-3 py-2.5 outline-none"
              />
              <button className="press rounded-lg bg-brand px-4 font-bold text-black">Utwórz</button>
            </form>
          ) : (
            <button onClick={() => setCreating(true)} className="press mb-1 flex w-full items-center gap-3 py-2.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-md bg-card2">
                <Plus />
              </div>
              <span className="font-semibold">Nowa playlista</span>
            </button>
          )}
          {playlists.map((p) => (
            <button
              key={p.id}
              onClick={() => {
                const n = addTo(p.id, tracks);
                toast(n ? `Dodano do „${p.name}”` : `Już jest w „${p.name}”`);
                setT(null);
              }}
              className="press flex w-full items-center gap-3 py-2 text-left"
            >
              <Cover src={p.cover || p.tracks.find((t) => t.cover)?.cover} seed={p.name} className="h-12 w-12" />
              <div className="min-w-0">
                <div className="truncate font-medium">{p.name}</div>
                <div className="text-xs text-white/50">{pluralTracks(p.tracks.length)}</div>
              </div>
            </button>
          ))}
          {!playlists.length && !creating && <div className="py-4 text-center text-sm text-white/50">Nie masz jeszcze żadnych playlist.</div>}
        </>
      )}
    </Sheet>
  );
}

/* ------------------------------ Change audio source ------------------------------ */
function findTrack(id: string, fallback: Track): Track {
  const s = useLib.getState();
  const all = [...s.queue, ...s.liked, ...s.history, ...s.playlists.flatMap((p) => p.tracks)];
  return all.find((t) => t.id === id) ?? fallback;
}

export function MatchSheet() {
  const snap = useUi((s) => s.matchTrack);
  const setMatch = useUi((s) => s.setMatchTrack);
  const toast = useUi((s) => s.toast);
  const patchTrack = useLib((s) => s.patchTrack);
  // subscribe so we re-render after patching
  useLib((s) => s.playlists);
  useLib((s) => s.queue);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [link, setLink] = useState("");
  const lastOpened = useRef("");

  const track = snap ? findTrack(snap.id, snap) : null;

  const run = async (query: string, t: Track) => {
    setLoading(true);
    setErr("");
    const [a, b] = await Promise.allSettled([searchYoutube(query, "music_songs"), searchYoutube(query, "videos")]);
    const merged: Candidate[] = [];
    const seen = new Set<string>();
    for (const r of [a, b]) {
      if (r.status === "fulfilled") for (const c of r.value) if (!seen.has(c.videoId)) (seen.add(c.videoId), merged.push(c));
    }
    if (!merged.length) {
      const reason = a.status === "rejected" ? (a.reason as Error).message : "Brak wyników dla tego zapytania.";
      setErr(reason);
    }
    merged.sort((x, y) => scoreCandidate(y, t) - scoreCandidate(x, t));
    setResults(merged.slice(0, 15));
    setLoading(false);
  };

  useEffect(() => {
    if (snap && lastOpened.current !== snap.id) {
      lastOpened.current = snap.id;
      const t = findTrack(snap.id, snap);
      const query = buildQuery(t);
      setQ(query);
      setResults([]);
      setLink("");
      run(query, t);
    }
    if (!snap) lastOpened.current = "";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap]);

  if (!track) return <Sheet open={false} onClose={() => {}}>{null}</Sheet>;

  const choose = (c: Candidate) => {
    const alts = [c, ...(track.alts || []).filter((a) => a.videoId !== c.videoId)].slice(0, 6);
    patchTrack(track.id, {
      videoId: c.videoId,
      matched: "ok",
      manual: true,
      matchTitle: c.title,
      matchChannel: c.channel,
      matchDuration: c.duration,
      alts,
    });
    const cur = useLib.getState();
    if (cur.queue[cur.index]?.id === track.id) reloadCurrent();
    toast("Zmieniono źródło audio");
    setMatch(null);
  };

  const row = (c: Candidate, key: string) => {
    const active = c.videoId === track.videoId;
    const diff = track.duration && c.duration ? c.duration - track.duration : null;
    return (
      <button key={key} onClick={() => choose(c)} className={cn("press flex w-full items-center gap-3 rounded-lg p-1.5 text-left", active && "bg-white/10")}>
        <img src={`https://i.ytimg.com/vi/${c.videoId}/mqdefault.jpg`} alt="" className="h-12 w-[86px] shrink-0 rounded bg-card2 object-cover" loading="lazy" />
        <div className="min-w-0 flex-1">
          <div className="line-clamp-2 text-[13.5px] font-medium leading-snug">{c.title}</div>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-white/55">
            <span className="truncate">{c.channel}</span>
            {c.duration ? <span className="shrink-0">· {fmtTime(c.duration)}</span> : null}
            {diff !== null && (
              <span className={cn("shrink-0 font-semibold", Math.abs(diff) <= 5 ? "text-brand" : Math.abs(diff) <= 20 ? "text-amber-300" : "text-red-400")}>
                {diff > 0 ? "+" : ""}
                {diff}s
              </span>
            )}
          </div>
        </div>
        {active && <Check size={20} className="shrink-0 text-brand" />}
      </button>
    );
  };

  const onLink = () => {
    const id = parseYoutubeId(link);
    if (!id) return toast("To nie jest poprawny link YouTube", "error");
    choose({ videoId: id, title: "Wybrane ręcznie (link YouTube)", channel: "YouTube", duration: 0 });
  };

  return (
    <Sheet open={!!snap} onClose={() => setMatch(null)} title="Zmień źródło audio" tall z={90}>
      <div className="mb-3 flex items-center gap-3 rounded-xl bg-white/5 p-2.5">
        <TrackCover track={track} className="h-12 w-12" />
        <div className="min-w-0">
          <div className="truncate font-semibold">{track.title}</div>
          <div className="truncate text-sm text-white/60">
            {track.artist}
            {track.duration ? ` · ${fmtTime(track.duration)}` : ""}
          </div>
        </div>
      </div>
      <p className="mb-3 text-xs text-white/50">
        Wybierz właściwą wersję (oryginał zamiast live / remix). Zielony czas oznacza zgodność długości z oryginałem.
      </p>

      {track.alts && track.alts.length > 0 && (
        <>
          <div className="mb-1 text-xs font-bold uppercase tracking-wider text-white/50">Automatyczne dopasowania</div>
          <div className="mb-4 space-y-0.5">{track.alts.map((c) => row(c, "a" + c.videoId))}</div>
        </>
      )}

      <div className="mb-1 text-xs font-bold uppercase tracking-wider text-white/50">Szukaj w YouTube</div>
      <form
        className="mb-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(q, track);
        }}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg bg-card2 px-3">
          <SearchIcon size={16} className="shrink-0 text-white/50" />
          <input value={q} onChange={(e) => setQ(e.target.value)} className="min-w-0 flex-1 bg-transparent py-2.5 outline-none" placeholder="Wykonawca i tytuł" />
        </div>
        <button className="press rounded-lg bg-white px-4 text-sm font-bold text-black">Szukaj</button>
      </form>
      {loading && (
        <div className="flex items-center gap-2 py-4 text-sm text-white/60">
          <Spinner size={16} /> Szukam…
        </div>
      )}
      {err && !loading && (
        <div className="mb-2 flex items-start gap-2 rounded-lg bg-amber-500/15 p-3 text-[13px] text-amber-200">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" /> {err}
        </div>
      )}
      <div className="mb-4 space-y-0.5">{results.map((c) => row(c, "r" + c.videoId))}</div>

      <div className="mb-1 text-xs font-bold uppercase tracking-wider text-white/50">Wklej link YouTube</div>
      <div className="flex gap-2 pb-2">
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg bg-card2 px-3">
          <Link2 size={16} className="shrink-0 text-white/50" />
          <input value={link} onChange={(e) => setLink(e.target.value)} className="min-w-0 flex-1 bg-transparent py-2.5 outline-none" placeholder="https://youtube.com/watch?v=…" />
        </div>
        <button onClick={onLink} className="press rounded-lg bg-white px-4 text-sm font-bold text-black">
          Użyj
        </button>
      </div>
    </Sheet>
  );
}

/* ------------------------------ Import playlist ------------------------------ */
type Mode = "spotify" | "csv" | "text";

export function ImportSheet() {
  const open = useUi((s) => s.importOpen);
  const setOpen = useUi((s) => s.setImportOpen);
  const push = useUi((s) => s.push);
  const toast = useUi((s) => s.toast);
  const create = useLib((s) => s.createPlaylist);
  const [mode, setMode] = useState<Mode>("spotify");
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const [createdId, setCreatedId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pl = useLib((s) => s.playlists.find((p) => p.id === createdId));
  const progress = useMatchProgress(createdId ?? "");

  useEffect(() => {
    if (!open) {
      setCreatedId(null);
      setError("");
      setWarning("");
      setStatus("");
      setBusy(false);
    }
  }, [open]);

  const finish = (col: ImportedCollection) => {
    const id = create(col.name, col.tracks, { cover: col.cover, source: col.kind, sourceUrl: col.sourceUrl });
    setWarning(col.warning || "");
    setCreatedId(id);
    startMatching(id);
  };

  const run = async (fn: () => Promise<ImportedCollection>) => {
    setBusy(true);
    setError("");
    setWarning("");
    try {
      finish(await fn());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nie udało się zaimportować.");
    } finally {
      setBusy(false);
      setStatus("");
    }
  };

  const paste = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (t) setUrl(t.trim());
    } catch {
      toast("Nie można odczytać schowka — wklej link ręcznie", "error");
    }
  };

  const tabs: { id: Mode; label: string; icon: React.ReactNode }[] = [
    { id: "spotify", label: "Link Spotify", icon: <Link2 size={15} /> },
    { id: "csv", label: "Plik CSV", icon: <FileSpreadsheet size={15} /> },
    { id: "text", label: "Lista", icon: <FileText size={15} /> },
  ];

  return (
    <Sheet open={open} onClose={() => setOpen(false)} title="Importuj playlistę" tall z={75}>
      {createdId && pl ? (
        <div className="py-2">
          <div className="mb-4 flex items-center gap-3">
            <Cover src={pl.cover || pl.tracks.find((t) => t.cover)?.cover} seed={pl.name} className="h-16 w-16" />
            <div className="min-w-0">
              <div className="truncate text-lg font-bold">{pl.name}</div>
              <div className="text-sm text-white/60">Zaimportowano {pluralTracks(pl.tracks.length)}</div>
            </div>
          </div>
          {warning && <div className="mb-3 rounded-lg bg-amber-500/15 p-3 text-[13px] text-amber-200">{warning}</div>}
          <div className="-mx-4">
            <MatchProgress playlistId={createdId} />
            {!progress.running && progress.matched >= progress.total && (
              <div className="mx-4 mb-3 text-sm text-brand">Wszystkie utwory dopasowane do audio.</div>
            )}
          </div>
          <p className="mb-4 text-xs text-white/50">
            Dopasowywanie audio trwa w tle — możesz zamknąć to okno i od razu słuchać. Nie dopasowane utwory zostaną znalezione przy odtwarzaniu.
          </p>
          <button
            onClick={() => {
              setOpen(false);
              useUi.getState().setTab("library");
              push({ type: "playlist", id: createdId });
            }}
            className="press w-full rounded-full bg-brand py-3 font-bold text-black"
          >
            Otwórz playlistę
          </button>
          <button
            onClick={() => {
              setCreatedId(null);
              setUrl("");
              setText("");
            }}
            className="press mt-2 w-full rounded-full bg-white/10 py-3 font-semibold"
          >
            Importuj kolejną
          </button>
        </div>
      ) : (
        <>
          <div className="mb-4 mt-1 flex gap-2">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setMode(t.id);
                  setError("");
                }}
                className={cn(
                  "press flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 text-[13px] font-semibold",
                  mode === t.id ? "bg-brand text-black" : "bg-white/10"
                )}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>

          {mode === "spotify" && (
            <div>
              <p className="mb-3 text-[13px] text-white/60">
                Wklej link do <b>publicznej</b> playlisty (lub albumu) ze Spotify. Pobierzemy listę utworów bez logowania, a potem automatycznie dopasujemy pełne audio.
              </p>
              <div className="mb-3 flex gap-2">
                <input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://open.spotify.com/playlist/…"
                  autoCapitalize="off"
                  autoCorrect="off"
                  inputMode="url"
                  className="min-w-0 flex-1 rounded-lg bg-card2 px-3 py-3 outline-none"
                />
                <button onClick={paste} aria-label="Wklej" className="press rounded-lg bg-card2 px-3">
                  <ClipboardPaste size={20} />
                </button>
              </div>
              <button
                disabled={busy || !url.trim()}
                onClick={() => run(() => fetchSpotify(url, setStatus))}
                className="press flex w-full items-center justify-center gap-2 rounded-full bg-brand py-3 font-bold text-black disabled:opacity-40"
              >
                {busy ? <Spinner className="!border-black/20 !border-t-black" /> : null}
                {busy ? "Importuję…" : "Importuj ze Spotify"}
              </button>
              {busy && status && <div className="mt-2 text-center text-xs text-white/50">{status}</div>}
            </div>
          )}

          {mode === "csv" && (
            <div>
              <p className="mb-3 text-[13px] text-white/60">
                Wgraj plik <b>.csv</b> wyeksportowany np. z <b>Exportify</b> (kolumny „Track Name” i „Artist Name(s)”). Obsługiwane są też proste pliki „Wykonawca, Tytuł”.
              </p>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.txt,text/csv,text/plain"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  run(async () => parseCsv(await f.text(), f.name));
                }}
              />
              <button
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                className="press flex w-full items-center justify-center gap-2 rounded-full bg-brand py-3 font-bold text-black disabled:opacity-40"
              >
                {busy ? <Spinner className="!border-black/20 !border-t-black" /> : <FileSpreadsheet size={18} />}
                Wybierz plik CSV
              </button>
            </div>
          )}

          {mode === "text" && (
            <div>
              <p className="mb-3 text-[13px] text-white/60">Wklej listę utworów — jeden w wierszu, w formacie „Wykonawca - Tytuł”.</p>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nazwa playlisty (opcjonalnie)"
                className="mb-2 w-full rounded-lg bg-card2 px-3 py-3 outline-none"
              />
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={8}
                placeholder={"Queen - Bohemian Rhapsody\nDaft Punk - Get Lucky\nMata - Patointeligencja"}
                className="mb-3 w-full resize-none rounded-lg bg-card2 px-3 py-3 outline-none"
              />
              <button
                disabled={busy || !text.trim()}
                onClick={() => run(async () => parseTextList(text, name.trim() || "Moja lista"))}
                className="press w-full rounded-full bg-brand py-3 font-bold text-black disabled:opacity-40"
              >
                Utwórz playlistę
              </button>
            </div>
          )}

          {error && (
            <div className="mt-4 flex items-start gap-2 rounded-lg bg-red-500/15 p-3 text-[13px] text-red-200">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <div className="mt-4 text-[11px] text-white/35">
            Spotify chroni strumienie DRM — dlatego audio jest dopasowywane automatycznie z YouTube.
          </div>
        </>
      )}
    </Sheet>
  );
}
