import { useLib } from "./store";
import { usePlayer, setPlayer } from "./playerStore";
import { useUi } from "./ui";
import type { Track } from "./types";
import { matchTrack } from "./matcher";
import {
  getCachedStream,
  invalidateStream,
  resetStreamBackoff,
  resolveAudioUrl,
  SearchUnavailableError,
  streamsDisabled,
} from "./youtube";
import { coverOf, shuffle } from "./util";

const MSG_REGION =
  "Ten utwór jest niedostępny w Twoim regionie albo właściciel zablokował jego odtwarzanie poza YouTube. Zmień źródło audio lub pomiń utwór.";
const MSG_OFFLINE = "Brak połączenia z internetem. Odtwarzanie wznowi się po odzyskaniu sieci.";
const MSG_SEARCH =
  "Nie udało się połączyć z wyszukiwarką audio (Piped/Invidious). Spróbuj ponownie za chwilę lub ustaw własną instancję w Ustawieniach.";
const MSG_NOTFOUND = "Nie znaleziono tego utworu w YouTube. Możesz wskazać źródło ręcznie (Zmień źródło audio).";
const MSG_YT = "Nie udało się załadować odtwarzacza YouTube. Sprawdź połączenie z internetem.";

let audio: HTMLAudioElement;
let ytPlayer: any = null;
let ytReadyPromise: Promise<void> | null = null;
let token = 0;
let ytPoll: ReturnType<typeof setInterval> | null = null;
let tapTimer: ReturnType<typeof setTimeout> | null = null;
let msTimer: ReturnType<typeof setInterval> | null = null;
let silentUrl = "";
let loggedHistoryFor = "";
let prefetchedFor = "";
let consecutiveErrors = 0;
let tried = new Set<string>();
let inited = false;
let unlocked = false;

const lib = () => useLib.getState();
const current = (): Track | undefined => lib().queue[lib().index];
const backend = () => usePlayer.getState().backend;

/* ---------------- init ---------------- */
export function initEngine() {
  if (inited) return;
  inited = true;
  audio = document.createElement("audio");
  audio.preload = "auto";
  audio.setAttribute("playsinline", "");
  audio.setAttribute("webkit-playsinline", "");
  audio.style.display = "none";
  document.body.appendChild(audio);

  const host = document.createElement("div");
  host.id = "yt-host-wrap";
  host.style.cssText = "position:fixed;right:0;bottom:0;width:2px;height:2px;overflow:hidden;opacity:0.01;pointer-events:none;z-index:-1";
  host.innerHTML = '<div id="yt-host"></div>';
  document.body.appendChild(host);

  audio.addEventListener("timeupdate", () => {
    if (backend() !== "audio") return;
    setPlayer({ position: audio.currentTime, duration: isFinite(audio.duration) && audio.duration > 0 ? audio.duration : usePlayer.getState().duration });
  });
  audio.addEventListener("durationchange", () => {
    if (backend() !== "audio") return;
    if (isFinite(audio.duration) && audio.duration > 0) setPlayer({ duration: audio.duration });
  });
  audio.addEventListener("playing", () => {
    if (backend() !== "audio") return;
    onPlaying();
  });
  audio.addEventListener("waiting", () => {
    if (backend() === "audio" && !audio.paused) setPlayer({ status: "loading" });
  });
  audio.addEventListener("pause", () => {
    if (backend() !== "audio" || audio.ended) return;
    if (usePlayer.getState().status !== "loading" || audio.readyState >= 3) setPlayer({ status: "paused" });
    syncMediaState();
  });
  audio.addEventListener("play", () => {
    if (backend() !== "audio") return;
    syncMediaState();
  });
  audio.addEventListener("ended", () => {
    if (backend() === "audio") onEnded();
  });
  audio.addEventListener("error", () => {
    if (backend() !== "audio" || !audio.getAttribute("src")) return;
    const t = current();
    if (!t?.videoId) return;
    invalidateStream(t.videoId);
    // fall back to the YouTube iframe player
    playViaYoutube(t, token, true);
  });

  setupMediaSession();
  // warm up the YouTube iframe API so the fallback player starts instantly
  setTimeout(() => ensureYt().catch(() => {}), 1500);
  window.addEventListener("online", () => {
    const p = usePlayer.getState();
    if (p.status === "error" && p.error === MSG_OFFLINE) reloadCurrent();
  });
  // resume iframe playback state after returning to the app
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") syncMediaState();
  });
}

/* ---------------- helpers ---------------- */
function makeSilentUrl() {
  if (silentUrl) return silentUrl;
  const rate = 8000, n = rate; // 1 s
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + n, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  w(36, "data"); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  silentUrl = URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
  return silentUrl;
}

function keepAlive(on: boolean) {
  if (!lib().settings.keepAlive) return;
  if (on) {
    audio.loop = true;
    if (audio.getAttribute("src") !== silentUrl) audio.src = makeSilentUrl();
    audio.play().catch(() => {});
  } else {
    audio.pause();
  }
}

function clearTimers() {
  if (tapTimer) clearTimeout(tapTimer);
  tapTimer = null;
  if (ytPoll) clearInterval(ytPoll);
  ytPoll = null;
}

function onPlaying() {
  if (tapTimer) clearTimeout(tapTimer);
  tapTimer = null;
  consecutiveErrors = 0;
  setPlayer({ status: "playing", error: undefined, needsTap: false });
  syncMediaState();
  const t = current();
  if (t && loggedHistoryFor !== t.id + ":" + token) {
    loggedHistoryFor = t.id + ":" + token;
    lib().pushHistory(t);
  }
  if (t && prefetchedFor !== t.id) {
    prefetchedFor = t.id;
    prefetchNext();
  }
}

async function prefetchNext() {
  const { queue, index, repeat } = lib();
  let ni = index + 1;
  if (ni >= queue.length) {
    if (repeat === "all") ni = 0;
    else return;
  }
  const nt = queue[ni];
  if (!nt || ni === index) return;
  try {
    let vid = nt.videoId;
    if (!vid) {
      const patch = await matchTrack(nt);
      lib().patchTrack(nt.id, patch);
      vid = patch.videoId;
    }
    if (vid && lib().settings.engineMode === "auto" && !streamsDisabled()) await resolveAudioUrl(vid);
  } catch {
    /* prefetch is best-effort */
  }
}

/* ---------------- YouTube iframe ---------------- */
function ensureYt(): Promise<void> {
  if (ytReadyPromise) return ytReadyPromise;
  ytReadyPromise = new Promise<void>((resolve, reject) => {
    const w = window as any;
    const create = () => {
      try {
        ytPlayer = new w.YT.Player("yt-host", {
          height: "2",
          width: "2",
          playerVars: { playsinline: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, iv_load_policy: 3, origin: location.origin },
          events: {
            onReady: () => resolve(),
            onStateChange: onYtState,
            onError: onYtError,
          },
        });
      } catch (e) {
        reject(e);
      }
    };
    if (w.YT && w.YT.Player) return create();
    const prev = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      prev?.();
      create();
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.onerror = () => reject(new Error("yt-script"));
    document.head.appendChild(s);
    setTimeout(() => reject(new Error("yt-timeout")), 15000);
  }).catch((e) => {
    ytReadyPromise = null;
    throw e;
  });
  return ytReadyPromise;
}

function onYtState(e: { data: number }) {
  if (backend() !== "youtube") return;
  const st = e.data;
  if (st === 1) {
    setPlayer({ duration: ytPlayer.getDuration?.() || usePlayer.getState().duration });
    onPlaying();
  } else if (st === 2) {
    setPlayer({ status: "paused" });
    syncMediaState();
  } else if (st === 3) {
    setPlayer({ status: "loading" });
  } else if (st === 0) {
    onEnded();
  }
}

function onYtError(e: { data: number }) {
  if (backend() !== "youtube") return;
  const t = current();
  if (!t) return;
  handleUnavailable(t, e.data === 2 || e.data === 5 ? MSG_YT : MSG_REGION);
}

async function playViaYoutube(t: Track, my: number, autoplay: boolean) {
  if (my !== token || !t.videoId) return;
  try {
    await ensureYt();
  } catch {
    if (my !== token) return;
    failWith(navigator.onLine ? MSG_YT : MSG_OFFLINE, false);
    return;
  }
  if (my !== token) return;
  setPlayer({ backend: "youtube", status: "loading", needsTap: false });
  audio.loop = false;
  if (audio.getAttribute("src")) {
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  }
  keepAlive(true);
  clearTimers();
  try {
    if (autoplay) ytPlayer.loadVideoById({ videoId: t.videoId, startSeconds: 0 });
    else ytPlayer.cueVideoById({ videoId: t.videoId, startSeconds: 0 });
  } catch {
    failWith(MSG_YT, false);
    return;
  }
  ytPoll = setInterval(() => {
    if (backend() !== "youtube" || !ytPlayer?.getCurrentTime) return;
    const dur = ytPlayer.getDuration?.() || 0;
    setPlayer({ position: ytPlayer.getCurrentTime() || 0, duration: dur || usePlayer.getState().duration });
  }, 500);
  if (autoplay) {
    tapTimer = setTimeout(() => {
      if (my === token && usePlayer.getState().status === "loading") {
        // iOS blocked autoplay without a fresh user gesture -> ask for a tap
        setPlayer({ status: "paused", needsTap: true });
      }
    }, 5000);
  } else setPlayer({ status: "paused" });
}

/* ---------------- loading a track ---------------- */
/** iOS only allows play() after a user gesture. load() starts synchronously inside the tap,
 *  so we "unlock" the shared <audio> element here; later async play() calls are then allowed. */
function unlockAudio() {
  if (unlocked) return;
  unlocked = true;
  try {
    audio.loop = false;
    audio.src = makeSilentUrl();
    audio.play().catch(() => {
      unlocked = false;
    });
  } catch {
    unlocked = false;
  }
}

async function load(track: Track, autoplay = true) {
  if (autoplay) unlockAudio();
  const my = ++token;
  clearTimers();
  try {
    ytPlayer?.stopVideo?.();
  } catch {
    /* ignore */
  }
  setPlayer({ status: "loading", error: undefined, position: 0, duration: track.duration || 0, needsTap: false });
  updateMediaMetadata(track);

  if (!navigator.onLine) return failWith(MSG_OFFLINE, false);

  try {
    let t = track;
    if (!t.videoId) {
      const patch = await matchTrack(t);
      if (my !== token) return;
      lib().patchTrack(t.id, patch);
      if (!patch.videoId) return failWith(MSG_NOTFOUND, true);
      t = { ...t, ...patch };
    }
    tried.add(t.videoId!);
    await playVideo(t, my, autoplay);
  } catch (e) {
    if (my !== token) return;
    if (e instanceof SearchUnavailableError) failWith(MSG_SEARCH, false);
    else failWith(navigator.onLine ? MSG_SEARCH : MSG_OFFLINE, false);
  }
}

async function playVideo(t: Track, my: number, autoplay: boolean) {
  const useStreams = lib().settings.engineMode === "auto" && !streamsDisabled();
  let stream = useStreams ? getCachedStream(t.videoId!) : null;
  if (useStreams && !stream) {
    try {
      stream = await resolveAudioUrl(t.videoId!);
    } catch {
      stream = null;
    }
    if (my !== token) return;
  }
  if (stream) {
    setPlayer({ backend: "audio" });
    audio.loop = false;
    audio.src = stream.url;
    if (autoplay) {
      try {
        await audio.play();
      } catch (e: any) {
        if (my !== token) return;
        if (e?.name === "NotAllowedError") setPlayer({ status: "paused", needsTap: true });
        // other errors are handled by the <audio> 'error' event (fallback to iframe)
      }
    } else setPlayer({ status: "paused" });
    return;
  }
  await playViaYoutube(t, my, autoplay);
}

function failWith(message: string, canSkip: boolean) {
  clearTimers();
  setPlayer({ status: "error", error: message, needsTap: false });
  syncMediaState();
  consecutiveErrors++;
  if (canSkip) {
    useUi.getState().toast(message, "error");
    const my = token;
    if (consecutiveErrors < 4) {
      setTimeout(() => {
        if (my === token && usePlayer.getState().status === "error") next(true);
      }, 2500);
    }
  }
}

/** Current video is blocked/unavailable: try next candidate, otherwise report. */
function handleUnavailable(t: Track, message: string) {
  const alt = (t.alts || []).find((a) => !tried.has(a.videoId));
  if (alt) {
    const patch: Partial<Track> = {
      videoId: alt.videoId,
      matched: "ok",
      matchTitle: alt.title,
      matchChannel: alt.channel,
      matchDuration: alt.duration,
    };
    lib().patchTrack(t.id, patch);
    useUi.getState().toast("Źródło niedostępne — próbuję alternatywnego dopasowania…");
    load({ ...t, ...patch }, true);
    return;
  }
  failWith(message, true);
}

/* ---------------- transport ---------------- */
function onEnded() {
  const { repeat } = lib();
  if (repeat === "one") {
    seek(0);
    resume();
    return;
  }
  next(true);
}

function resume() {
  if (backend() === "audio") audio.play().catch(() => setPlayer({ status: "paused", needsTap: true }));
  else if (backend() === "youtube") {
    try {
      ytPlayer.playVideo();
    } catch {
      /* ignore */
    }
  }
}

function pausePlayback() {
  if (backend() === "audio") audio.pause();
  else if (backend() === "youtube") {
    try {
      ytPlayer.pauseVideo();
    } catch {
      /* ignore */
    }
  }
}

export function toggle() {
  const p = usePlayer.getState();
  const t = current();
  if (!t) return;
  if (p.status === "idle" || p.status === "error" || !p.backend) {
    consecutiveErrors = 0;
    tried = new Set();
    resetStreamBackoff();
    load(t, true);
    return;
  }
  if (p.status === "playing" || (p.status === "loading" && !p.needsTap)) {
    pausePlayback();
    setPlayer({ status: "paused" });
  } else {
    setPlayer({ needsTap: false });
    resume();
  }
}

export function seek(sec: number) {
  const dur = usePlayer.getState().duration;
  const s = Math.max(0, dur ? Math.min(sec, dur) : sec);
  if (backend() === "audio") audio.currentTime = s;
  else if (backend() === "youtube") {
    try {
      ytPlayer.seekTo(s, true);
    } catch {
      /* ignore */
    }
  }
  setPlayer({ position: s });
  updatePositionState();
}

export function next(auto = false) {
  const { queue, index, repeat } = lib();
  if (!queue.length) return;
  let i = index + 1;
  if (i >= queue.length) {
    if (repeat === "all" || !auto) i = 0;
    else {
      // end of the queue
      pausePlayback();
      clearTimers();
      setPlayer({ status: "paused", position: 0 });
      lib().setQueueState({ index: 0 });
      const first = lib().queue[0];
      if (first) updateMediaMetadata(first);
      setPlayer({ backend: null });
      return;
    }
  }
  startIndex(i);
}

export function prev() {
  const { queue, index, repeat } = lib();
  if (!queue.length) return;
  if (usePlayer.getState().position > 3 || (index === 0 && repeat !== "all")) {
    seek(0);
    return;
  }
  startIndex(index === 0 ? queue.length - 1 : index - 1);
}

export function startIndex(i: number) {
  const q = lib().queue;
  if (!q[i]) return;
  lib().setQueueState({ index: i });
  tried = new Set();
  load(q[i], true);
}

export function reloadCurrent() {
  const t = current();
  if (!t) return;
  tried = new Set();
  load(t, true);
}

export function playTracks(tracks: Track[], startAt = 0, contextName = "") {
  if (!tracks.length) return;
  const start = tracks[startAt] ?? tracks[0];
  let queue = tracks;
  let index = startAt;
  if (lib().shuffle) {
    queue = [start, ...shuffle(tracks.filter((t) => t !== start))];
    index = 0;
  }
  lib().setQueueState({ queue, original: tracks, index, contextName });
  consecutiveErrors = 0;
  tried = new Set();
  resetStreamBackoff();
  load(queue[index], true);
}

export function playShuffled(tracks: Track[], contextName = "") {
  if (!tracks.length) return;
  lib().setQueueState({ shuffle: true });
  playTracks(tracks, Math.floor(Math.random() * tracks.length), contextName);
}

export function playSingle(track: Track) {
  playTracks([track], 0, "");
}

export function toggleShuffle() {
  const { shuffle: on, queue, index, original } = lib();
  const cur = queue[index];
  if (!on) {
    const rest = shuffle(queue.filter((_, i) => i !== index));
    lib().setQueueState({ shuffle: true, queue: cur ? [cur, ...rest] : rest, index: 0 });
  } else {
    const idx = original.findIndex((t) => t.id === cur?.id);
    if (idx >= 0) lib().setQueueState({ shuffle: false, queue: original, index: idx });
    else lib().setQueueState({ shuffle: false });
  }
}

export function cycleRepeat() {
  const r = lib().repeat;
  lib().setQueueState({ repeat: r === "off" ? "all" : r === "all" ? "one" : "off" });
}

export function playNext(track: Track) {
  const { queue, index, original } = lib();
  if (!queue.length) return playSingle(track);
  const q = queue.slice();
  q.splice(index + 1, 0, track);
  const cur = queue[index];
  const o = original.slice();
  const oi = o.findIndex((t) => t.id === cur?.id);
  o.splice(oi >= 0 ? oi + 1 : o.length, 0, track);
  lib().setQueueState({ queue: q, original: o });
}

export function addToQueue(track: Track) {
  const { queue, original } = lib();
  if (!queue.length) return playSingle(track);
  lib().setQueueState({ queue: [...queue, track], original: [...original, track] });
}

/* ---------------- Media Session (lock screen / Control Center) ---------------- */
function setupMediaSession() {
  if (!("mediaSession" in navigator)) return;
  const ms = navigator.mediaSession;
  const set = (a: MediaSessionAction, h: MediaSessionActionHandler | null) => {
    try {
      ms.setActionHandler(a, h);
    } catch {
      /* unsupported */
    }
  };
  set("play", () => {
    const p = usePlayer.getState();
    if (p.status === "idle" || p.status === "error") toggle();
    else {
      setPlayer({ needsTap: false });
      resume();
    }
  });
  set("pause", () => {
    pausePlayback();
    setPlayer({ status: "paused" });
  });
  set("previoustrack", () => prev());
  set("nexttrack", () => next(false));
  set("seekto", (d) => {
    if (typeof d.seekTime === "number") seek(d.seekTime);
  });
  set("seekbackward", (d) => seek(usePlayer.getState().position - (d.seekOffset || 10)));
  set("seekforward", (d) => seek(usePlayer.getState().position + (d.seekOffset || 10)));
  set("stop", () => {
    pausePlayback();
    setPlayer({ status: "paused" });
  });
  if (msTimer) clearInterval(msTimer);
  msTimer = setInterval(updatePositionState, 1000);
}

function updateMediaMetadata(t: Track) {
  if (!("mediaSession" in navigator) || typeof MediaMetadata === "undefined") return;
  const cover = coverOf(t);
  navigator.mediaSession.metadata = new MediaMetadata({
    title: t.title,
    artist: t.artist,
    album: t.album || "Muzo",
    artwork: cover
      ? [96, 192, 256, 384, 512].map((s) => ({ src: cover, sizes: `${s}x${s}`, type: "image/jpeg" }))
      : [{ src: new URL("icons/icon-512.png", location.href).href, sizes: "512x512", type: "image/png" }],
  });
}

function syncMediaState() {
  if (!("mediaSession" in navigator)) return;
  const st = usePlayer.getState().status;
  navigator.mediaSession.playbackState = st === "playing" || st === "loading" ? "playing" : st === "idle" ? "none" : "paused";
}

function updatePositionState() {
  if (!("mediaSession" in navigator) || !navigator.mediaSession.setPositionState) return;
  const { duration, position, status } = usePlayer.getState();
  if (!duration || !isFinite(duration) || status === "idle") return;
  try {
    navigator.mediaSession.setPositionState({ duration, position: Math.min(position, duration), playbackRate: 1 });
  } catch {
    /* ignore */
  }
}

/* Restore metadata for the persisted queue after the app is reopened. */
export function restoreSession() {
  const t = current();
  if (t) {
    updateMediaMetadata(t);
    setPlayer({ duration: t.duration || 0, position: 0, status: "idle" });
  }
}
