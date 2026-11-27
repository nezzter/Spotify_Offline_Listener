import { create } from "zustand";
import type { Candidate, Track } from "./types";
import { useLib } from "./store";
import { enrichTrack } from "./catalog";
import { SearchUnavailableError, searchYoutube } from "./youtube";
import { norm } from "./util";

const BAD_WORDS = [
  "live", "remix", "cover", "karaoke", "instrumental", "sped up", "slowed", "reverb", "8d", "nightcore",
  "reaction", "tutorial", "mashup", "acoustic", "lesson", "parody", "bass boosted", "fanmade", "concert", "tribute",
  "lyric video", "medley", "extended", "1 hour", "loop",
];

export function cleanTitle(t: string) {
  return t
    .replace(/\((?:feat|ft|with|prod)[^)]*\)/gi, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\s-\s.*?(remaster|version|edit|mix|from|soundtrack|mono|stereo).*$/i, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildQuery(t: Track) {
  const artists = t.artist.split(/[,;&]/).map((a) => a.trim()).filter(Boolean).slice(0, 2).join(" ");
  return `${artists} ${cleanTitle(t.title)}`.trim();
}

export function scoreCandidate(c: Candidate, t: Track): number {
  const ctitle = norm(c.title);
  const cchan = norm(c.channel);
  const wantTitle = norm(cleanTitle(t.title));
  const wantFull = norm(t.title + " " + (t.album || ""));
  let s = 0;

  if (t.duration && c.duration) {
    const d = Math.abs(t.duration - c.duration);
    s += d <= 3 ? 50 : d <= 8 ? 35 : d <= 15 ? 15 : d <= 30 ? -15 : d <= 90 ? -50 : -90;
  } else if (c.duration > 900) s -= 40;

  const words = wantTitle.split(" ").filter((w) => w.length > 1);
  if (words.length) {
    const hit = words.filter((w) => ctitle.includes(w)).length;
    s += (hit / words.length) * 40;
  }
  const artistWords = norm(t.artist.split(/[,;&]/)[0]).split(" ").filter((w) => w.length > 1);
  if (artistWords.length) {
    const hay = ctitle + " " + cchan;
    const hit = artistWords.filter((w) => hay.includes(w)).length;
    s += (hit / artistWords.length) * 25;
  }
  for (const w of BAD_WORDS) {
    const re = new RegExp(`(^| )${w}( |$)`);
    if (re.test(ctitle) && !re.test(wantFull)) s -= 40;
  }
  if (/topic$/.test(cchan) || cchan.includes("- topic")) s += 20;
  if (ctitle.includes("official audio")) s += 15;
  if (ctitle.includes("official video") || ctitle.includes("official music video")) s += 5;
  if (cchan.includes("vevo")) s += 8;
  return s;
}

export class NoResultsError extends Error {}

export async function matchTrack(t: Track): Promise<Partial<Track>> {
  const patch: Partial<Track> = {};
  let work = t;
  if (!t.cover || !t.duration || !t.album) {
    const meta = await enrichTrack(t.title, t.artist).catch(() => null);
    if (meta) {
      if (!t.cover && meta.cover) patch.cover = meta.cover;
      if (!t.album && meta.album) patch.album = meta.album;
      if (!t.duration && meta.duration) patch.duration = meta.duration;
      work = { ...t, ...patch };
    }
  }
  const q = buildQuery(work);
  let cands = await searchYoutube(q, "music_songs");
  let ranked = cands.map((c) => ({ c, s: scoreCandidate(c, work) })).sort((a, b) => b.s - a.s);
  if (!ranked.length || ranked[0].s < 45) {
    try {
      const more = await searchYoutube(q + " audio", "videos");
      const seen = new Set(cands.map((c) => c.videoId));
      cands = cands.concat(more.filter((m) => !seen.has(m.videoId)));
      ranked = cands.map((c) => ({ c, s: scoreCandidate(c, work) })).sort((a, b) => b.s - a.s);
    } catch (e) {
      if (!ranked.length) throw e;
    }
  }
  if (!ranked.length) {
    return { ...patch, matched: "fail" };
  }
  const best = ranked[0].c;
  return {
    ...patch,
    videoId: best.videoId,
    matched: "ok",
    manual: false,
    alts: ranked.slice(0, 5).map((r) => r.c),
    matchTitle: best.title,
    matchChannel: best.channel,
    matchDuration: best.duration,
  };
}

/* ---------------- Background matching jobs with progress ---------------- */
export interface Job {
  total: number;
  done: number;
  failed: number;
  running: boolean;
  error?: string;
}

export const useJobs = create<{ jobs: Record<string, Job> }>(() => ({ jobs: {} }));
const setJob = (id: string, p: Partial<Job>) =>
  useJobs.setState((s) => ({ jobs: { ...s.jobs, [id]: { ...(s.jobs[id] || { total: 0, done: 0, failed: 0, running: false }), ...p } } }));

export function startMatching(playlistId: string) {
  const pl = useLib.getState().playlists.find((p) => p.id === playlistId);
  if (!pl) return;
  if (useJobs.getState().jobs[playlistId]?.running) return;
  const todo = pl.tracks.filter((t) => !t.videoId && t.matched !== "fail").map((t) => t.id);
  const total = pl.tracks.length;
  const already = pl.tracks.filter((t) => t.videoId).length;
  const failedBefore = pl.tracks.filter((t) => t.matched === "fail").length;
  if (!todo.length) {
    setJob(playlistId, { total, done: already, failed: failedBefore, running: false, error: undefined });
    return;
  }
  setJob(playlistId, { total, done: already, failed: failedBefore, running: true, error: undefined });

  let cursor = 0;
  let netErrors = 0;
  let aborted = false;
  let done = already;
  let failed = failedBefore;

  const worker = async () => {
    while (!aborted) {
      const id = todo[cursor++];
      if (!id) return;
      const cur = useLib.getState().playlists.find((p) => p.id === playlistId);
      if (!cur) {
        aborted = true;
        return;
      }
      const track = cur.tracks.find((t) => t.id === id);
      if (!track || track.videoId) continue;
      try {
        const patch = await matchTrack(track);
        netErrors = 0;
        useLib.getState().patchTrack(id, patch);
        if (patch.videoId) done++;
        else failed++;
      } catch (e) {
        if (e instanceof SearchUnavailableError) {
          netErrors++;
          if (netErrors >= 4) {
            aborted = true;
            setJob(playlistId, { error: e.message });
            return;
          }
          todo.push(id); // retry later
          await new Promise((r) => setTimeout(r, 1500));
        } else {
          failed++;
        }
      }
      setJob(playlistId, { done, failed });
    }
  };
  Promise.all([worker(), worker(), worker()]).then(() => setJob(playlistId, { running: false, done, failed }));
}
