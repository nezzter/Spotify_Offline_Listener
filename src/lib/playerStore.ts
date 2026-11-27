import { create } from "zustand";

export type PlayerStatus = "idle" | "loading" | "playing" | "paused" | "error";

interface PlayerState {
  status: PlayerStatus;
  position: number;
  duration: number;
  error?: string;
  backend: "audio" | "youtube" | null;
  needsTap: boolean;
}

export const usePlayer = create<PlayerState>(() => ({
  status: "idle",
  position: 0,
  duration: 0,
  error: undefined,
  backend: null,
  needsTap: false,
}));

export const setPlayer = (p: Partial<PlayerState>) => usePlayer.setState(p);
