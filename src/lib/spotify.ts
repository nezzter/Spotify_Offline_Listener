import type { Track } from "./types";
import { hash } from "./util";

export interface ImportedCollection {
  name: string;
  cover?: string;
  tracks: Track[];
  sourceUrl?: string;
  warning?: string;
  kind: "spotify" | "csv" | "text";
}

export interface SpotifyRef {
  type: "playlist" | "album" | "track" | "artist";
  id: string;
}

export function parseSpotifyUrl(input: string): SpotifyRef | null {
  const s = input.trim();
  let m = s.match(/spotify:(playlist|album|track|artist):([A-Za-z0-9]{10,30})/);
  if (m) return { type: m[1] as SpotifyRef["type"], id: m[2] };
  m = s.match(/open\.spotify\.com\/(?:embed\/)?(?:intl-[a-z-]+\/)?(?:user\/[^/]+\/)?(playlist|album|track|artist)\/([A-Za-z0-9]{10,30})/);
  if (m) return { type: m[1] as SpotifyRef["type"], id: m[2] };
  return null;
}

/* ---- CORS proxies: own serverless function first, then public proxies ---- */
const PROXIES: { name: string; build: (u: string) => string; json?: boolean }[] = [
  { name: "own", build: (u) => `/api/spotify?url=${encodeURIComponent(u)}` },
  { name: "allorigins", build: (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}` },
  { name: "allorigins-get", build: (u) => `https://api.allorigins.win/get?url=${encodeURIComponent(u)}`, json: true },
  { name: "codetabs", build: (u) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}` },
  { name: "thingproxy", build: (u) => `https://thingproxy.freeboard.io/fetch/${u}` },
  { name: "corsproxy", build: (u) => `https://corsproxy.org/?url=${encodeURIComponent(u)}` },
];

async function fetchText(url: string, timeout: number): Promise<string> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.text();
  } finally {
    clearTimeout(t);
  }
}

async function fetchEmbedHtml(embedUrl: string, onStatus?: (s: string) => void): Promise<string> {
  let last: unknown;
  for (const p of PROXIES) {
    try {
      onStatus?.(`Pobieram dane playlisty (${p.name})…`);
      let text = await fetchText(p.build(embedUrl), 12000);
      if (p.json) text = JSON.parse(text).contents || "";
      if (text.includes("__NEXT_DATA__")) return text;
      throw new Error("Brak danych w odpowiedzi");
    } catch (e) {
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error("proxy");
}

function parseEmbed(html: string, ref: SpotifyRef): { name: string; cover?: string; tracks: Track[] } {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error("Nie znaleziono danych playlisty.");
  const data = JSON.parse(m[1]);
  const entity = data?.props?.pageProps?.state?.data?.entity;
  if (!entity) throw new Error("Playlista jest prywatna lub niedostępna.");
  const cover: string | undefined = entity.coverArt?.sources?.[0]?.url || entity.visualIdentity?.image?.[0]?.url;
  const name: string = entity.name || entity.title || "Zaimportowana playlista";
  const list: any[] = Array.isArray(entity.trackList) ? entity.trackList : [];
  const albumName = ref.type === "album" ? name : undefined;
  let tracks: Track[] = list
    .filter((t) => t && t.title)
    .map((t) => ({
      id: `sp:${String(t.uri || "").split(":").pop() || hash(t.title + t.subtitle)}`,
      title: String(t.title),
      artist: String(t.subtitle || "").replace(/\u00a0/g, " ").trim(),
      album: albumName,
      duration: t.duration ? Math.round(t.duration / 1000) : undefined,
      cover: ref.type === "album" ? cover : undefined,
    }));
  if (!tracks.length && ref.type === "track") {
    const artist = Array.isArray(entity.artists) ? entity.artists.map((a: any) => a.name).join(", ") : entity.subtitle || "";
    tracks = [
      {
        id: `sp:${ref.id}`,
        title: name,
        artist,
        duration: entity.duration ? Math.round(entity.duration / 1000) : undefined,
        cover,
      },
    ];
  }
  return { name, cover, tracks };
}

async function oembedName(url: string): Promise<string | null> {
  try {
    const t = await fetchText(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`, 8000);
    return JSON.parse(t).title || null;
  } catch {
    return null;
  }
}

export async function fetchSpotify(input: string, onStatus?: (s: string) => void): Promise<ImportedCollection> {
  const ref = parseSpotifyUrl(input);
  if (!ref) throw new Error("To nie wygląda na link Spotify. Użyj np. https://open.spotify.com/playlist/…");
  if (!navigator.onLine) throw new Error("Brak połączenia z internetem.");
  const canonical = `https://open.spotify.com/${ref.type}/${ref.id}`;
  let html: string;
  try {
    html = await fetchEmbedHtml(`https://open.spotify.com/embed/${ref.type}/${ref.id}`, onStatus);
  } catch {
    const nm = await oembedName(canonical);
    throw new Error(
      (nm ? `Znaleziono „${nm}”, ale nie` : "Nie") +
        " udało się pobrać listy utworów (serwery pośredniczące są niedostępne lub playlista jest prywatna). Spróbuj ponownie lub zaimportuj plik CSV z Exportify / wklej listę tekstową."
    );
  }
  const parsed = parseEmbed(html, ref);
  if (!parsed.tracks.length) throw new Error("Playlista jest pusta albo prywatna — Spotify nie udostępnia jej utworów bez logowania.");
  return {
    ...parsed,
    kind: "spotify",
    sourceUrl: canonical,
    warning:
      parsed.tracks.length >= 100 && ref.type === "playlist"
        ? "Spotify bez logowania udostępnia maksymalnie ~100 pierwszych utworów. Dla dłuższych playlist użyj eksportu CSV (Exportify)."
        : undefined,
  };
}

/* ---------------- CSV ---------------- */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let q = false;
  const src = text.replace(/^\uFEFF/, "");
  // detect delimiter from the first line
  const first = src.split(/\r?\n/)[0] || "";
  const delim = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ";" : first.includes("\t") && !first.includes(",") ? "\t" : ",";
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) {
      row.push(cur);
      cur = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cur);
      cur = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cur += c;
  }
  row.push(cur);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

function parseDuration(v: string, header: string): number | undefined {
  const s = v.trim();
  if (!s) return undefined;
  if (s.includes(":")) {
    const p = s.split(":").map(Number);
    if (p.some(isNaN)) return undefined;
    return p.reduce((a, b) => a * 60 + b, 0);
  }
  const n = Number(s);
  if (isNaN(n)) return undefined;
  if (/ms|milli/i.test(header) || n > 20000) return Math.round(n / 1000);
  return Math.round(n);
}

export function parseCsv(text: string, fileName = "Import CSV"): ImportedCollection {
  const rows = parseCsvRows(text);
  if (rows.length < 1) throw new Error("Plik CSV jest pusty.");
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const find = (re: RegExp) => header.findIndex((h) => re.test(h));
  let iTitle = find(/^(track name|track|title|song|song name|name|nazwa utworu|tytuł|tytul)$/);
  if (iTitle < 0) iTitle = find(/track name|title|song/);
  const iArtist = find(/artist|wykonawc/);
  const iAlbum = find(/^album( name)?$/);
  const iDur = find(/duration|czas/);
  const iImg = find(/image|cover|okładk/);
  const iUri = find(/track uri|spotify.*(id|uri)|^uri$/);
  const hasHeader = iTitle >= 0 && iArtist >= 0;
  const body = hasHeader ? rows.slice(1) : rows;
  const tracks: Track[] = [];
  for (const r of body) {
    let title: string, artist: string;
    if (hasHeader) {
      title = (r[iTitle] || "").trim();
      artist = (r[iArtist] || "").replace(/\s*;\s*/g, ", ").trim();
    } else {
      artist = (r[0] || "").trim();
      title = (r[1] || "").trim();
    }
    if (!title) continue;
    const uri = iUri >= 0 ? (r[iUri] || "").trim() : "";
    const spId = uri.split(":").pop();
    tracks.push({
      id: spId && spId.length >= 10 ? `sp:${spId}` : `tx:${hash(artist + "|" + title)}`,
      title,
      artist,
      album: iAlbum >= 0 ? (r[iAlbum] || "").trim() || undefined : undefined,
      duration: iDur >= 0 ? parseDuration(r[iDur] || "", header[iDur]) : undefined,
      cover: iImg >= 0 ? (r[iImg] || "").trim() || undefined : undefined,
    });
  }
  if (!tracks.length) throw new Error("Nie znaleziono utworów w pliku. Oczekiwane kolumny: „Track Name” i „Artist Name(s)”.");
  const seen = new Set<string>();
  const uniq = tracks.filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true)));
  return { name: fileName.replace(/\.[^.]+$/, "") || "Import CSV", tracks: uniq, kind: "csv", cover: uniq.find((t) => t.cover)?.cover };
}

/* ---------------- Plain text "Artist - Title" ---------------- */
export function parseTextList(text: string, name = "Moja lista"): ImportedCollection {
  const tracks: Track[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s*(\d+[.)]\s*|[-*•]\s*)/, "").trim();
    if (!line) continue;
    const m = line.match(/^(.+?)\s+[-–—]\s+(.+)$/) || line.match(/^(.+?)\s*[:\t]\s*(.+)$/);
    const artist = m ? m[1].trim() : "";
    const title = m ? m[2].trim() : line;
    const id = `tx:${hash(artist.toLowerCase() + "|" + title.toLowerCase())}`;
    if (seen.has(id)) continue;
    seen.add(id);
    tracks.push({ id, title, artist });
  }
  if (!tracks.length) throw new Error("Wklej listę w formacie „Wykonawca - Tytuł”, jeden utwór w wierszu.");
  return { name, tracks, kind: "text" };
}
