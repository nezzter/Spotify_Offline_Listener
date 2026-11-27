import type { Track } from "./types";
import { norm } from "./util";

/* ---------------- Deezer (public API, JSONP => no CORS problems) ---------------- */
let jsonpCounter = 0;
let lastDeezer = 0;

async function throttle() {
  const now = Date.now();
  const wait = Math.max(0, lastDeezer + 220 - now);
  lastDeezer = now + wait;
  if (wait) await new Promise((r) => setTimeout(r, wait));
}

export async function deezer<T = any>(path: string, timeout = 9000): Promise<T> {
  await throttle();
  return new Promise<T>((resolve, reject) => {
    const cb = `__dz${Date.now().toString(36)}${jsonpCounter++}`;
    const script = document.createElement("script");
    const w = window as any;
    const cleanup = () => {
      clearTimeout(t);
      delete w[cb];
      script.remove();
    };
    const t = setTimeout(() => {
      cleanup();
      reject(new Error("Przekroczono czas oczekiwania na katalog muzyczny."));
    }, timeout);
    w[cb] = (data: any) => {
      cleanup();
      if (data && data.error) reject(new Error(data.error.message || "Błąd katalogu muzycznego."));
      else resolve(data as T);
    };
    script.onerror = () => {
      cleanup();
      reject(new Error("Nie udało się połączyć z katalogiem muzycznym (brak sieci?)."));
    };
    script.src = `https://api.deezer.com/${path}${path.includes("?") ? "&" : "?"}output=jsonp&callback=${cb}`;
    document.head.appendChild(script);
  });
}

export interface ArtistHit {
  id: number;
  name: string;
  picture?: string;
  fans?: number;
}
export interface PlaylistHit {
  id: number;
  title: string;
  cover?: string;
  count: number;
  author?: string;
}

export function dzTrack(d: any): Track | null {
  if (!d || !d.id || !d.title) return null;
  const cover = d.album?.cover_big || d.album?.cover_medium || d.album?.cover;
  return {
    id: `dz:${d.id}`,
    title: d.title,
    artist: d.artist?.name || "Nieznany wykonawca",
    album: d.album?.title,
    duration: d.duration || undefined,
    cover: cover || undefined,
  };
}

const mapTracks = (data: any[] | undefined): Track[] => (data || []).map(dzTrack).filter(Boolean) as Track[];

export async function searchTracks(q: string, limit = 30): Promise<Track[]> {
  try {
    const r = await deezer<any>(`search?q=${encodeURIComponent(q)}&limit=${limit}`);
    return mapTracks(r.data);
  } catch (e) {
    return itunesSearch(q, limit).catch(() => {
      throw e;
    });
  }
}

export async function searchArtists(q: string, limit = 12): Promise<ArtistHit[]> {
  const r = await deezer<any>(`search/artist?q=${encodeURIComponent(q)}&limit=${limit}`);
  return (r.data || []).map((a: any) => ({
    id: a.id,
    name: a.name,
    picture: a.picture_big || a.picture_medium,
    fans: a.nb_fan,
  }));
}

export async function searchPlaylists(q: string, limit = 12): Promise<PlaylistHit[]> {
  const r = await deezer<any>(`search/playlist?q=${encodeURIComponent(q)}&limit=${limit}`);
  return (r.data || [])
    .filter((p: any) => p && p.id)
    .map((p: any) => ({
      id: p.id,
      title: p.title,
      cover: p.picture_big || p.picture_medium,
      count: p.nb_tracks || 0,
      author: p.user?.name,
    }));
}

export async function artistTop(id: number, limit = 50): Promise<Track[]> {
  const r = await deezer<any>(`artist/${id}/top?limit=${limit}`);
  return mapTracks(r.data);
}

export async function artistTopByName(name: string, limit = 30): Promise<Track[]> {
  const arts = await searchArtists(name, 3);
  const hit = arts.find((a) => norm(a.name) === norm(name)) || arts[0];
  if (!hit) return [];
  return artistTop(hit.id, limit);
}

export async function artistPictureByName(name: string): Promise<string | undefined> {
  try {
    const arts = await searchArtists(name, 3);
    return (arts.find((a) => norm(a.name) === norm(name)) || arts[0])?.picture;
  } catch {
    return undefined;
  }
}

export async function playlistTracks(id: number): Promise<Track[]> {
  const r = await deezer<any>(`playlist/${id}/tracks?limit=200`);
  return mapTracks(r.data);
}

export async function chartTracks(limit = 20): Promise<Track[]> {
  const r = await deezer<any>(`chart/0/tracks?limit=${limit}`);
  return mapTracks(r.data);
}

export async function chartPlaylists(limit = 10): Promise<PlaylistHit[]> {
  const r = await deezer<any>(`chart/0/playlists?limit=${limit}`);
  return (r.data || []).map((p: any) => ({
    id: p.id,
    title: p.title,
    cover: p.picture_big || p.picture_medium,
    count: p.nb_tracks || 0,
    author: p.user?.name,
  }));
}

/* Find clean metadata (cover, album, duration) for a title/artist pair. */
export async function enrichTrack(title: string, artist: string): Promise<Pick<Track, "cover" | "album" | "duration"> | null> {
  const first = artist.split(/[,;&]/)[0].trim();
  const clean = title.replace(/\(.*?\)|\[.*?\]/g, " ").replace(/\s-\s.*$/, "").trim() || title;
  const q = `artist:"${first.replace(/"/g, "")}" track:"${clean.replace(/"/g, "")}"`;
  let res: any;
  try {
    res = await deezer<any>(`search?q=${encodeURIComponent(q)}&limit=5`);
  } catch {
    return null;
  }
  let list: any[] = res?.data || [];
  if (!list.length) {
    try {
      res = await deezer<any>(`search?q=${encodeURIComponent(`${first} ${clean}`)}&limit=5`);
      list = res?.data || [];
    } catch {
      return null;
    }
  }
  const nt = norm(clean);
  const hit =
    list.find((d) => norm(d.title).startsWith(nt) || nt.startsWith(norm(d.title))) ||
    list.find((d) => norm(d.artist?.name || "") === norm(first));
  if (!hit) return null;
  return {
    cover: hit.album?.cover_big || hit.album?.cover_medium,
    album: hit.album?.title,
    duration: hit.duration || undefined,
  };
}

/* ---------------- iTunes fallback ---------------- */
export async function itunesSearch(q: string, limit = 30): Promise<Track[]> {
  const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=${limit}`);
  if (!res.ok) throw new Error("iTunes search failed");
  const j = await res.json();
  return (j.results || [])
    .filter((r: any) => r.trackId && r.trackName)
    .map(
      (r: any): Track => ({
        id: `it:${r.trackId}`,
        title: r.trackName,
        artist: r.artistName,
        album: r.collectionName,
        duration: r.trackTimeMillis ? Math.round(r.trackTimeMillis / 1000) : undefined,
        cover: r.artworkUrl100 ? String(r.artworkUrl100).replace("100x100bb", "600x600bb") : undefined,
      })
    );
}
