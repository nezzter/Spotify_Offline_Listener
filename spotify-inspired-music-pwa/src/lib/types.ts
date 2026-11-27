export interface Candidate {
  videoId: string;
  title: string;
  channel: string;
  duration: number; // seconds, 0 = unknown
}

export type MatchState = "ok" | "fail" | "pending";

export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  duration?: number; // seconds
  cover?: string;
  videoId?: string;
  matched?: MatchState;
  manual?: boolean;
  alts?: Candidate[];
  matchTitle?: string;
  matchChannel?: string;
  matchDuration?: number;
}

export type PlaylistSource = "user" | "spotify" | "csv" | "text" | "deezer";

export interface Playlist {
  id: string;
  name: string;
  cover?: string;
  source: PlaylistSource;
  sourceUrl?: string;
  createdAt: number;
  tracks: Track[];
}

export type Repeat = "off" | "all" | "one";

export interface Settings {
  engineMode: "auto" | "iframe";
  keepAlive: boolean;
  customInstance: string;
}

export interface BackupFile {
  app: "muzo";
  version: 1;
  exportedAt: string;
  data: {
    playlists: Playlist[];
    liked: Track[];
    history: Track[];
    recentSearches: string[];
    settings: Settings;
  };
}
