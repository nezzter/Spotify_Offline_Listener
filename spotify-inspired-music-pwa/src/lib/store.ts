import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import type { BackupFile, Playlist, PlaylistSource, Repeat, Settings, Track } from "./types";
import { dedupeTracks, uid } from "./util";

/* ---------- Safe, debounced localStorage ---------- */
let pending: Record<string, string> = {};
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  for (const [k, v] of Object.entries(pending)) {
    try {
      localStorage.setItem(k, v);
    } catch {
      window.dispatchEvent(
        new CustomEvent("muzo:toast", {
          detail: "Brak miejsca w pamięci przeglądarki — wyeksportuj kopię zapasową i usuń niepotrzebne playlisty.",
        })
      );
    }
  }
  pending = {};
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
}

const safeStorage: StateStorage = {
  getItem: (name) => {
    try {
      return pending[name] ?? localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    pending[name] = value;
    if (!timer) timer = setTimeout(flush, 500);
  },
  removeItem: (name) => {
    delete pending[name];
    try {
      localStorage.removeItem(name);
    } catch {
      /* ignore */
    }
  },
};

export const DEFAULT_SETTINGS: Settings = { engineMode: "auto", keepAlive: false, customInstance: "" };

interface LibState {
  playlists: Playlist[];
  liked: Track[];
  history: Track[];
  recentSearches: string[];
  queue: Track[];
  original: Track[];
  index: number;
  shuffle: boolean;
  repeat: Repeat;
  contextName: string;
  settings: Settings;

  createPlaylist: (name: string, tracks?: Track[], extra?: { cover?: string; source?: PlaylistSource; sourceUrl?: string }) => string;
  deletePlaylist: (id: string) => void;
  renamePlaylist: (id: string, name: string) => void;
  addTracksToPlaylist: (id: string, tracks: Track[]) => number;
  removeTrackFromPlaylist: (id: string, trackId: string) => void;
  moveTrackInPlaylist: (id: string, from: number, to: number) => void;
  toggleLike: (track: Track) => void;
  pushHistory: (track: Track) => void;
  clearHistory: () => void;
  patchTrack: (trackId: string, patch: Partial<Track>) => void;
  addRecentSearch: (q: string) => void;
  clearRecentSearches: () => void;
  setSettings: (patch: Partial<Settings>) => void;
  setQueueState: (patch: Partial<Pick<LibState, "queue" | "original" | "index" | "shuffle" | "repeat" | "contextName">>) => void;
  queueRemove: (i: number) => void;
  queueMove: (from: number, to: number) => void;
  importBackup: (b: BackupFile, mode: "merge" | "replace") => void;
  wipeAll: () => void;
}

const move = <T,>(arr: T[], from: number, to: number) => {
  if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) return arr;
  const a = arr.slice();
  const [x] = a.splice(from, 1);
  a.splice(to, 0, x);
  return a;
};

export const useLib = create<LibState>()(
  persist(
    (set, get) => ({
      playlists: [],
      liked: [],
      history: [],
      recentSearches: [],
      queue: [],
      original: [],
      index: 0,
      shuffle: false,
      repeat: "off",
      contextName: "",
      settings: DEFAULT_SETTINGS,

      createPlaylist: (name, tracks = [], extra = {}) => {
        const id = uid("pl");
        const pl: Playlist = {
          id,
          name: name.trim() || "Nowa playlista",
          cover: extra.cover,
          source: extra.source ?? "user",
          sourceUrl: extra.sourceUrl,
          createdAt: Date.now(),
          tracks: dedupeTracks(tracks),
        };
        set({ playlists: [pl, ...get().playlists] });
        return id;
      },
      deletePlaylist: (id) => set({ playlists: get().playlists.filter((p) => p.id !== id) }),
      renamePlaylist: (id, name) =>
        set({ playlists: get().playlists.map((p) => (p.id === id ? { ...p, name: name.trim() || p.name } : p)) }),
      addTracksToPlaylist: (id, tracks) => {
        let added = 0;
        set({
          playlists: get().playlists.map((p) => {
            if (p.id !== id) return p;
            const have = new Set(p.tracks.map((t) => t.id));
            const fresh = dedupeTracks(tracks).filter((t) => !have.has(t.id));
            added = fresh.length;
            return { ...p, tracks: [...p.tracks, ...fresh] };
          }),
        });
        return added;
      },
      removeTrackFromPlaylist: (id, trackId) =>
        set({
          playlists: get().playlists.map((p) => (p.id === id ? { ...p, tracks: p.tracks.filter((t) => t.id !== trackId) } : p)),
        }),
      moveTrackInPlaylist: (id, from, to) =>
        set({ playlists: get().playlists.map((p) => (p.id === id ? { ...p, tracks: move(p.tracks, from, to) } : p)) }),
      toggleLike: (track) => {
        const liked = get().liked;
        if (liked.some((t) => t.id === track.id)) set({ liked: liked.filter((t) => t.id !== track.id) });
        else set({ liked: [track, ...liked] });
      },
      pushHistory: (track) => {
        const h = get().history.filter((t) => t.id !== track.id);
        set({ history: [track, ...h].slice(0, 100) });
      },
      clearHistory: () => set({ history: [] }),
      patchTrack: (trackId, patch) => {
        const m = (arr: Track[]) => (arr.some((t) => t.id === trackId) ? arr.map((t) => (t.id === trackId ? { ...t, ...patch } : t)) : arr);
        const s = get();
        set({
          playlists: s.playlists.map((p) => {
            const tracks = m(p.tracks);
            return tracks === p.tracks ? p : { ...p, tracks };
          }),
          liked: m(s.liked),
          history: m(s.history),
          queue: m(s.queue),
          original: m(s.original),
        });
      },
      addRecentSearch: (q) => {
        const v = q.trim();
        if (!v) return;
        set({ recentSearches: [v, ...get().recentSearches.filter((x) => x.toLowerCase() !== v.toLowerCase())].slice(0, 8) });
      },
      clearRecentSearches: () => set({ recentSearches: [] }),
      setSettings: (patch) => set({ settings: { ...get().settings, ...patch } }),
      setQueueState: (patch) => set(patch),
      queueRemove: (i) => {
        const { queue, index } = get();
        if (i === index || i < 0 || i >= queue.length) return;
        set({ queue: queue.filter((_, k) => k !== i), index: i < index ? index - 1 : index });
      },
      queueMove: (from, to) => {
        const { queue, index } = get();
        if (from === index) return;
        let ni = index;
        if (from < index && to >= index) ni--;
        else if (from > index && to <= index) ni++;
        set({ queue: move(queue, from, to), index: ni });
      },
      importBackup: (b, mode) => {
        const d = b.data;
        if (mode === "replace") {
          set({
            playlists: d.playlists ?? [],
            liked: d.liked ?? [],
            history: d.history ?? [],
            recentSearches: d.recentSearches ?? [],
            settings: { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) },
          });
          return;
        }
        const s = get();
        const ids = new Set(s.playlists.map((p) => p.id));
        const likedIds = new Set(s.liked.map((t) => t.id));
        set({
          playlists: [...s.playlists, ...(d.playlists ?? []).filter((p) => !ids.has(p.id))],
          liked: [...s.liked, ...(d.liked ?? []).filter((t) => !likedIds.has(t.id))],
        });
      },
      wipeAll: () =>
        set({
          playlists: [],
          liked: [],
          history: [],
          recentSearches: [],
          queue: [],
          original: [],
          index: 0,
          contextName: "",
        }),
    }),
    {
      name: "muzo-library-v1",
      version: 1,
      storage: createJSONStorage(() => safeStorage),
    }
  )
);
