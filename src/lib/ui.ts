import { create } from "zustand";
import type { Track } from "./types";

export type Tab = "home" | "search" | "library";

export type View =
  | { type: "playlist"; id: string }
  | { type: "liked" }
  | { type: "settings" }
  | {
      type: "collection";
      title: string;
      subtitle?: string;
      cover?: string;
      tracks?: Track[];
      load?: () => Promise<Track[]>;
      saveAs?: "deezer" | "mix";
    };

export interface Toast {
  id: number;
  text: string;
  tone?: "info" | "error";
}

interface UiState {
  tab: Tab;
  stacks: Record<Tab, View[]>;
  fullPlayer: boolean;
  queueOpen: boolean;
  importOpen: boolean;
  menuTrack: { track: Track; playlistId?: string } | null;
  addToPlaylistTrack: Track[] | null;
  matchTrack: Track | null;
  toasts: Toast[];
  setTab: (t: Tab) => void;
  push: (v: View) => void;
  pop: () => void;
  setFullPlayer: (b: boolean) => void;
  setQueueOpen: (b: boolean) => void;
  setImportOpen: (b: boolean) => void;
  setMenuTrack: (m: UiState["menuTrack"]) => void;
  setAddToPlaylist: (t: Track[] | null) => void;
  setMatchTrack: (t: Track | null) => void;
  toast: (text: string, tone?: "info" | "error") => void;
}

let tid = 1;

export const useUi = create<UiState>((set, get) => ({
  tab: "home",
  stacks: { home: [], search: [], library: [] },
  fullPlayer: false,
  queueOpen: false,
  importOpen: false,
  menuTrack: null,
  addToPlaylistTrack: null,
  matchTrack: null,
  toasts: [],
  setTab: (t) => {
    if (get().tab === t) {
      // tapping the active tab pops to root
      set({ stacks: { ...get().stacks, [t]: [] } });
    }
    set({ tab: t });
  },
  push: (v) => {
    const { tab, stacks } = get();
    set({ stacks: { ...stacks, [tab]: [...stacks[tab], v] } });
  },
  pop: () => {
    const { tab, stacks } = get();
    set({ stacks: { ...stacks, [tab]: stacks[tab].slice(0, -1) } });
  },
  setFullPlayer: (b) => set({ fullPlayer: b }),
  setQueueOpen: (b) => set({ queueOpen: b }),
  setImportOpen: (b) => set({ importOpen: b }),
  setMenuTrack: (m) => set({ menuTrack: m }),
  setAddToPlaylist: (t) => set({ addToPlaylistTrack: t }),
  setMatchTrack: (t) => set({ matchTrack: t }),
  toast: (text, tone = "info") => {
    const id = tid++;
    set({ toasts: [...get().toasts, { id, text, tone }] });
    setTimeout(() => set({ toasts: get().toasts.filter((x) => x.id !== id) }), tone === "error" ? 5000 : 2800);
  },
}));

if (typeof window !== "undefined") {
  window.addEventListener("muzo:toast", (e) => useUi.getState().toast(String((e as CustomEvent).detail), "error"));
}
