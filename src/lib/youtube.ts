import type { Candidate } from "./types";
import { useLib } from "./store";

type Kind = "piped" | "invidious";
interface Instance {
  kind: Kind;
  url: string;
}

const PIPED = [
  "https://api.piped.private.coffee",
  "https://pipedapi.ducks.party",
  "https://pipedapi.kavin.rocks",
  "https://pipedapi.leptons.xyz",
  "https://pipedapi.nosebs.ru",
  "https://pipedapi-libre.kavin.rocks",
  "https://piped-api.privacy.com.de",
  "https://api.piped.yt",
  "https://pipedapi.drgns.space",
  "https://pipedapi.owo.si",
  "https://piped-api.codespace.cz",
  "https://pipedapi.reallyaweso.me",
  "https://pipedapi.darkness.services",
  "https://pipedapi.orangenet.cc",
];
const INVIDIOUS = [
  "https://yt.chocolatemoo53.com",
  "https://inv.nadeko.net",
  "https://invidious.nerdvpn.de",
  "https://invidious.tiekoetter.com",
  "https://yewtu.be",
  "https://invidious.privacyredirect.com",
];

/* ---- instance health tracking (persisted so the app remembers what works) ---- */
const HEALTH_KEY = "muzo-instance-health";
let health: Record<string, number> = {};
try {
  health = JSON.parse(localStorage.getItem(HEALTH_KEY) || "{}");
} catch {
  health = {};
}
const saveHealth = () => {
  try {
    localStorage.setItem(HEALTH_KEY, JSON.stringify(health));
  } catch {
    /* ignore */
  }
};
const markOk = (u: string) => {
  health[u] = Math.min(5, (health[u] || 0) + 1);
  saveHealth();
};
const markFail = (u: string) => {
  health[u] = Math.max(-6, (health[u] || 0) - 2);
  saveHealth();
};

let dynamicPiped: string[] = [];
let dynamicInv: string[] = [];
let dynamicLoaded = false;

export async function loadDynamicInstances() {
  if (dynamicLoaded) return;
  dynamicLoaded = true;
  const t = (ms: number) => {
    const c = new AbortController();
    setTimeout(() => c.abort(), ms);
    return c.signal;
  };
  try {
    const r = await fetch("https://piped-instances.kavin.rocks/", { signal: t(6000) });
    const j = await r.json();
    dynamicPiped = (j as any[]).map((x) => x.api_url).filter((u) => typeof u === "string" && u.startsWith("https://"));
  } catch {
    /* optional */
  }
  try {
    const r = await fetch("https://api.invidious.io/instances.json?sort_by=health", { signal: t(6000) });
    const j = await r.json();
    dynamicInv = (j as any[])
      .filter(([, i]) => i && i.api === true && i.type === "https" && i.uri)
      .map(([, i]) => String(i.uri).replace(/\/$/, ""));
  } catch {
    /* optional */
  }
}

function instances(): Instance[] {
  const custom = useLib.getState().settings.customInstance.trim().replace(/\/$/, "");
  const list: Instance[] = [];
  const seen = new Set<string>();
  const add = (kind: Kind, url: string) => {
    const k = kind + url;
    if (seen.has(k)) return;
    seen.add(k);
    list.push({ kind, url });
  };
  if (custom) {
    add("piped", custom);
    add("invidious", custom);
  }
  PIPED.concat(dynamicPiped).forEach((u) => add("piped", u));
  INVIDIOUS.concat(dynamicInv).forEach((u) => add("invidious", u));
  const customFirst = custom ? list.filter((i) => i.url === custom) : [];
  const rest = list
    .filter((i) => i.url !== custom)
    .map((i, idx) => ({ i, idx }))
    .sort((a, b) => (health[b.i.url] || 0) - (health[a.i.url] || 0) || a.idx - b.idx)
    .map((x) => x.i);
  return [...customFirst, ...rest];
}

async function fetchJson(url: string, timeout = 7000): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    let j: any;
    try {
      j = JSON.parse(text);
    } catch {
      throw new Error("Nieprawidłowa odpowiedź");
    }
    if (j && j.error) throw new Error(String(j.message || j.error));
    return j;
  } finally {
    clearTimeout(timer);
  }
}

/** Runs fn on instances with staggered starts; resolves with the first success. */
function hedged<T>(items: Instance[], fn: (i: Instance) => Promise<T>, stagger = 1300, max = 10): Promise<T> {
  const list = items.slice(0, max);
  return new Promise<T>((resolve, reject) => {
    if (!list.length) return reject(new Error("Brak dostępnych instancji"));
    let next = 0,
      active = 0,
      done = false,
      lastErr: unknown;
    const launch = () => {
      if (done || next >= list.length) return;
      const inst = list[next++];
      active++;
      const st = setTimeout(launch, stagger);
      fn(inst)
        .then((v) => {
          if (done) return;
          done = true;
          clearTimeout(st);
          markOk(inst.url);
          resolve(v);
        })
        .catch((e) => {
          lastErr = e;
          markFail(inst.url);
          active--;
          clearTimeout(st);
          if (done) return;
          if (next < list.length) launch();
          else if (active === 0) reject(lastErr instanceof Error ? lastErr : new Error("Błąd instancji"));
        });
    };
    launch();
  });
}

export class SearchUnavailableError extends Error {
  constructor() {
    super("Nie udało się połączyć z żadną instancją Piped/Invidious. Sprawdź internet albo ustaw własną instancję w Ustawieniach.");
    this.name = "SearchUnavailableError";
  }
}

/* ---------------- Search ---------------- */
export type SearchFilter = "music_songs" | "videos";

export async function searchYoutube(query: string, filter: SearchFilter = "music_songs"): Promise<Candidate[]> {
  if (!navigator.onLine) throw new SearchUnavailableError();
  await loadDynamicInstances();
  const q = encodeURIComponent(query);
  try {
    return await hedged(instances(), async (inst) => {
      if (inst.kind === "piped") {
        const j = await fetchJson(`${inst.url}/search?q=${q}&filter=${filter}`);
        const items = (j.items || []) as any[];
        const out: Candidate[] = [];
        for (const it of items) {
          if (it.type !== "stream" || typeof it.url !== "string") continue;
          const m = it.url.match(/[?&]v=([\w-]{11})/);
          if (!m || it.duration < 0 || it.isShort) continue;
          out.push({ videoId: m[1], title: it.title, channel: it.uploaderName || "", duration: it.duration || 0 });
        }
        if (!out.length && items.length === 0 && !Array.isArray(j.items)) throw new Error("empty");
        return out;
      }
      const j = await fetchJson(`${inst.url}/api/v1/search?q=${q}&type=video`);
      if (!Array.isArray(j)) throw new Error("bad");
      return j
        .filter((v: any) => v.type === "video" && v.videoId && !v.liveNow)
        .map((v: any): Candidate => ({ videoId: v.videoId, title: v.title, channel: v.author || "", duration: v.lengthSeconds || 0 }));
    });
  } catch {
    throw new SearchUnavailableError();
  }
}

/* ---------------- Audio stream resolving ---------------- */
export interface Stream {
  url: string;
  mime: string;
}

const streamCache = new Map<string, { s: Stream; t: number }>();
const inflight = new Map<string, Promise<Stream>>();
const TTL = 20 * 60 * 1000;

export function getCachedStream(videoId: string): Stream | null {
  const c = streamCache.get(videoId);
  if (c && Date.now() - c.t < TTL) return c.s;
  streamCache.delete(videoId);
  return null;
}
export function invalidateStream(videoId: string) {
  streamCache.delete(videoId);
}

let failStreak = 0;
let disabledUntil = 0;
export function streamsDisabled() {
  return Date.now() < disabledUntil;
}
export function resetStreamBackoff() {
  failStreak = 0;
  disabledUntil = 0;
}

function canWebm() {
  try {
    return document.createElement("audio").canPlayType('audio/webm; codecs="opus"') !== "";
  } catch {
    return false;
  }
}

function pickBest<T extends { mime: string; bitrate: number }>(list: T[]): T | null {
  const mp4 = list.filter((x) => /mp4|aac|m4a/i.test(x.mime));
  const pool = mp4.length ? mp4 : canWebm() ? list : [];
  if (!pool.length) return null;
  // prefer ~128kbps+ but not the heaviest to start fast
  const sorted = pool.slice().sort((a, b) => b.bitrate - a.bitrate);
  return sorted.find((x) => x.bitrate <= 192000) || sorted[sorted.length - 1];
}

export function resolveAudioUrl(videoId: string): Promise<Stream> {
  const cached = getCachedStream(videoId);
  if (cached) return Promise.resolve(cached);
  const running = inflight.get(videoId);
  if (running) return running;

  const job = (async () => {
    await loadDynamicInstances();
    try {
      const s = await Promise.race([
        hedged(
          instances(),
          async (inst): Promise<Stream> => {
            if (inst.kind === "piped") {
              const j = await fetchJson(`${inst.url}/streams/${videoId}`, 9000);
              const list = ((j.audioStreams || []) as any[])
                .filter((a) => a.url && !a.videoOnly)
                .map((a) => ({ url: a.url as string, mime: String(a.mimeType || a.format || ""), bitrate: Number(a.bitrate) || 0 }));
              const best = pickBest(list);
              if (!best) throw new Error("no audio");
              return { url: best.url, mime: best.mime };
            }
            const j = await fetchJson(`${inst.url}/api/v1/videos/${videoId}?local=true`, 9000);
            const list = ((j.adaptiveFormats || []) as any[])
              .filter((f) => String(f.type || "").startsWith("audio/") && f.url)
              .map((f) => ({
                url: String(f.url).startsWith("/") ? inst.url + f.url : (f.url as string),
                mime: String(f.type),
                bitrate: Number(f.bitrate) || 0,
              }));
            const best = pickBest(list);
            if (!best) throw new Error("no audio");
            return { url: best.url, mime: best.mime };
          },
          2200,
          8
        ),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), 14000)),
      ]);
      failStreak = 0;
      streamCache.set(videoId, { s, t: Date.now() });
      return s;
    } catch (e) {
      failStreak++;
      if (failStreak >= 2) disabledUntil = Date.now() + 5 * 60 * 1000;
      throw e;
    }
  })().finally(() => inflight.delete(videoId));
  inflight.set(videoId, job);
  return job;
}

export function parseYoutubeId(input: string): string | null {
  const s = input.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = s.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|music\.youtube\.com\/watch\?v=)([\w-]{11})/);
  return m ? m[1] : null;
}
