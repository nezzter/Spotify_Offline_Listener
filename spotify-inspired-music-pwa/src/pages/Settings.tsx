import { useRef, useState } from "react";
import { CheckCircle2, ChevronLeft, Download, Share, Trash2, Upload, XCircle } from "lucide-react";
import { useLib } from "../lib/store";
import { useUi } from "../lib/ui";
import type { BackupFile } from "../lib/types";
import { resetStreamBackoff, resolveAudioUrl, searchYoutube } from "../lib/youtube";
import { Spinner } from "../components/ui";
import { cn } from "../utils/cn";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mx-4 mt-5">
      <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-white/50">{title}</h2>
      <div className="overflow-hidden rounded-xl bg-card">{children}</div>
    </section>
  );
}

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors", on ? "bg-brand" : "bg-white/20")}
    >
      <span className={cn("absolute top-0.5 h-6 w-6 rounded-full bg-white transition-all", on ? "left-[22px]" : "left-0.5")} />
    </button>
  );
}

export function SettingsPage() {
  const pop = useUi((s) => s.pop);
  const toast = useUi((s) => s.toast);
  const settings = useLib((s) => s.settings);
  const setSettings = useLib((s) => s.setSettings);
  const fileRef = useRef<HTMLInputElement>(null);
  const [diag, setDiag] = useState<{ running: boolean; search?: string; stream?: string }>({ running: false });
  const [pendingBackup, setPendingBackup] = useState<BackupFile | null>(null);
  const playlistsCount = useLib((s) => s.playlists.length);
  const likedCount = useLib((s) => s.liked.length);

  const exportBackup = async () => {
    const s = useLib.getState();
    const data: BackupFile = {
      app: "muzo",
      version: 1,
      exportedAt: new Date().toISOString(),
      data: { playlists: s.playlists, liked: s.liked, history: s.history, recentSearches: s.recentSearches, settings: s.settings },
    };
    const json = JSON.stringify(data, null, 2);
    const fname = `muzo-kopia-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([json], fname, { type: "application/json" });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: "Kopia zapasowa Muzo" });
        toast("Kopia zapasowa gotowa — zapisz ją w Plikach");
        return;
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast("Pobrano plik kopii zapasowej");
  };

  const onFile = async (f: File) => {
    try {
      const j = JSON.parse(await f.text());
      if (j?.app !== "muzo" || !j.data || !Array.isArray(j.data.playlists)) throw new Error("bad");
      setPendingBackup(j as BackupFile);
    } catch {
      toast("To nie jest poprawny plik kopii zapasowej Muzo.", "error");
    }
  };

  const runDiag = async () => {
    setDiag({ running: true });
    const t0 = Date.now();
    let search = "";
    try {
      const r = await searchYoutube("queen bohemian rhapsody", "music_songs");
      search = r.length ? `OK (${((Date.now() - t0) / 1000).toFixed(1)} s)` : "Brak wyników";
    } catch (e) {
      search = "Błąd: " + (e as Error).message;
    }
    setDiag({ running: true, search });
    resetStreamBackoff();
    let stream = "";
    try {
      await resolveAudioUrl("fJ9rUzIMcZQ");
      stream = "OK — bezpośredni strumień audio działa";
    } catch {
      stream = "Niedostępny — aplikacja użyje odtwarzacza YouTube (iframe)";
    }
    resetStreamBackoff();
    setDiag({ running: false, search, stream });
  };

  const Row = ({ children, border = true }: { children: React.ReactNode; border?: boolean }) => (
    <div className={cn("flex items-center justify-between gap-4 px-4 py-3.5", border && "border-b border-white/5")}>{children}</div>
  );

  return (
    <div className="pb-10">
      <div className="flex items-center gap-2 px-2" style={{ paddingTop: "calc(var(--sat) + 10px)" }}>
        <button onClick={pop} aria-label="Wstecz" className="press rounded-full p-2">
          <ChevronLeft size={28} />
        </button>
        <h1 className="text-xl font-extrabold">Ustawienia</h1>
      </div>

      <Section title="Kopia zapasowa">
        <div className="p-4 text-[13px] text-white/60">
          Masz {playlistsCount} playlist i {likedCount} polubionych utworów. iOS potrafi wyczyścić dane przeglądarki — regularnie zapisuj kopię w Plikach.
        </div>
        <div className="flex gap-2 px-4 pb-4">
          <button onClick={exportBackup} className="press flex flex-1 items-center justify-center gap-2 rounded-full bg-brand py-3 text-sm font-bold text-black">
            <Download size={17} /> Eksportuj .json
          </button>
          <button onClick={() => fileRef.current?.click()} className="press flex flex-1 items-center justify-center gap-2 rounded-full bg-white/10 py-3 text-sm font-bold">
            <Upload size={17} /> Wgraj kopię
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) onFile(f);
            }}
          />
        </div>
        {pendingBackup && (
          <div className="border-t border-white/5 p-4">
            <div className="mb-3 text-sm">
              Plik zawiera <b>{pendingBackup.data.playlists.length}</b> playlist i <b>{(pendingBackup.data.liked || []).length}</b> polubionych utworów. Co zrobić?
            </div>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  useLib.getState().importBackup(pendingBackup, "merge");
                  setPendingBackup(null);
                  toast("Dołączono dane z kopii zapasowej");
                }}
                className="press rounded-full bg-brand py-2.5 text-sm font-bold text-black"
              >
                Połącz z obecną biblioteką
              </button>
              <button
                onClick={() => {
                  if (window.confirm("Zastąpić całą bibliotekę danymi z pliku?")) {
                    useLib.getState().importBackup(pendingBackup, "replace");
                    setPendingBackup(null);
                    toast("Przywrócono bibliotekę z kopii zapasowej");
                  }
                }}
                className="press rounded-full bg-white/10 py-2.5 text-sm font-bold"
              >
                Zastąp obecną bibliotekę
              </button>
              <button onClick={() => setPendingBackup(null)} className="press py-2 text-sm text-white/60">
                Anuluj
              </button>
            </div>
          </div>
        )}
      </Section>

      <Section title="Odtwarzanie">
        <Row>
          <div className="min-w-0">
            <div className="text-[15px] font-medium">Tryb odtwarzania</div>
            <div className="text-xs text-white/50">
              Auto: strumień audio (działa w tle / na ekranie blokady), a gdy niedostępny — YouTube. „Tylko YouTube” pomija próby pobrania strumienia.
            </div>
          </div>
          <select
            value={settings.engineMode}
            onChange={(e) => setSettings({ engineMode: e.target.value as "auto" | "iframe" })}
            className="rounded-lg bg-card2 px-2 py-2 text-sm outline-none"
          >
            <option value="auto">Auto</option>
            <option value="iframe">Tylko YouTube</option>
          </select>
        </Row>
        <Row>
          <div className="min-w-0">
            <div className="text-[15px] font-medium">Sterowanie z ekranu blokady (YouTube)</div>
            <div className="text-xs text-white/50">Eksperymentalne: cichy dźwięk pomocniczy utrzymuje przyciski Centrum Sterowania w trybie YouTube.</div>
          </div>
          <Toggle on={settings.keepAlive} onChange={(v) => setSettings({ keepAlive: v })} />
        </Row>
        <div className="px-4 py-3.5">
          <div className="text-[15px] font-medium">Własna instancja Piped / Invidious</div>
          <div className="mb-2 text-xs text-white/50">Opcjonalnie — adres API używany w pierwszej kolejności (np. https://pipedapi.twojadomena.pl).</div>
          <input
            value={settings.customInstance}
            onChange={(e) => setSettings({ customInstance: e.target.value })}
            placeholder="https://…"
            autoCapitalize="off"
            autoCorrect="off"
            inputMode="url"
            className="w-full rounded-lg bg-card2 px-3 py-2.5 outline-none"
          />
          <button onClick={runDiag} disabled={diag.running} className="press mt-3 flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold disabled:opacity-60">
            {diag.running && <Spinner size={14} />} Testuj połączenie
          </button>
          {(diag.search || diag.stream) && (
            <div className="mt-3 space-y-1.5 text-[13px]">
              {diag.search && (
                <div className="flex items-start gap-2">
                  {diag.search.startsWith("OK") ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-brand" /> : <XCircle size={16} className="mt-0.5 shrink-0 text-red-400" />}
                  <span>Wyszukiwanie audio: {diag.search}</span>
                </div>
              )}
              {diag.stream && (
                <div className="flex items-start gap-2">
                  {diag.stream.startsWith("OK") ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-brand" /> : <XCircle size={16} className="mt-0.5 shrink-0 text-amber-400" />}
                  <span>Strumień: {diag.stream}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </Section>

      <Section title="Dane">
        <button
          onClick={() => {
            useLib.getState().clearHistory();
            toast("Wyczyszczono historię odtwarzania");
          }}
          className="press flex w-full items-center gap-3 border-b border-white/5 px-4 py-3.5 text-left text-[15px]"
        >
          <Trash2 size={18} className="text-white/60" /> Wyczyść historię odtwarzania
        </button>
        <button
          onClick={() => {
            if (window.confirm("Usunąć wszystkie playlisty, polubione utwory i historię? Tej operacji nie można cofnąć.")) {
              useLib.getState().wipeAll();
              toast("Usunięto wszystkie dane");
            }
          }}
          className="press flex w-full items-center gap-3 px-4 py-3.5 text-left text-[15px] text-red-400"
        >
          <Trash2 size={18} /> Usuń wszystkie dane
        </button>
      </Section>

      <Section title="Instalacja na iPhonie">
        <div className="space-y-2 p-4 text-[13px] leading-relaxed text-white/65">
          <p className="flex items-start gap-2">
            <Share size={16} className="mt-0.5 shrink-0" /> W Safari dotknij „Udostępnij”, potem „Dodaj do ekranu początkowego”. Aplikacja uruchomi się w trybie pełnoekranowym i będzie działać offline (interfejs).
          </p>
          <p>Muzo jest darmowe, bez reklam i płatnych planów. Audio jest dopasowywane z YouTube — dostępność niektórych utworów zależy od regionu.</p>
        </div>
      </Section>
    </div>
  );
}
