import { useState } from "react";
import { Download, Heart, Plus, Settings as SettingsIcon } from "lucide-react";
import { useLib } from "../lib/store";
import { useUi } from "../lib/ui";
import { Cover, Sheet } from "../components/ui";
import { MatchProgress } from "../components/MatchProgress";
import { pluralTracks } from "../lib/util";
import { cn } from "../utils/cn";

type Filter = "all" | "own" | "imported";

export function LibraryPage() {
  const playlists = useLib((s) => s.playlists);
  const liked = useLib((s) => s.liked);
  const create = useLib((s) => s.createPlaylist);
  const push = useUi((s) => s.push);
  const setImport = useUi((s) => s.setImportOpen);
  const toast = useUi((s) => s.toast);
  const [filter, setFilter] = useState<Filter>("all");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");

  const list = playlists.filter((p) => (filter === "all" ? true : filter === "own" ? p.source === "user" : p.source !== "user"));
  const chips: [Filter, string][] = [
    ["all", "Wszystko"],
    ["own", "Własne"],
    ["imported", "Zaimportowane"],
  ];

  return (
    <div className="pb-8">
      <div className="flex items-center justify-between px-4" style={{ paddingTop: "calc(var(--sat) + 14px)" }}>
        <h1 className="text-[26px] font-extrabold">Biblioteka</h1>
        <div className="flex">
          <button onClick={() => setImport(true)} aria-label="Importuj" className="press rounded-full p-2.5">
            <Download size={24} />
          </button>
          <button onClick={() => setCreating(true)} aria-label="Nowa playlista" className="press rounded-full p-2.5">
            <Plus size={26} />
          </button>
          <button onClick={() => push({ type: "settings" })} aria-label="Ustawienia" className="press rounded-full p-2.5">
            <SettingsIcon size={24} />
          </button>
        </div>
      </div>

      <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto px-4">
        {chips.map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} className={cn("press shrink-0 rounded-full px-4 py-1.5 text-[13px] font-semibold", filter === k ? "bg-brand text-black" : "bg-white/10")}>
            {l}
          </button>
        ))}
      </div>

      <div className="mt-3">
        {filter === "all" && (
          <button onClick={() => push({ type: "liked" })} className="press flex w-full items-center gap-3 px-4 py-2 text-left">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-indigo-600 to-blue-200">
              <Heart size={26} fill="white" />
            </div>
            <div>
              <div className="font-semibold">Polubione utwory</div>
              <div className="text-[13px] text-white/55">Playlista · {pluralTracks(liked.length)}</div>
            </div>
          </button>
        )}
        {list.map((p) => (
          <button key={p.id} onClick={() => push({ type: "playlist", id: p.id })} className="press flex w-full items-center gap-3 px-4 py-2 text-left">
            <Cover src={p.cover || p.tracks.find((t) => t.cover)?.cover} seed={p.name} className="h-16 w-16" iconSize={26} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{p.name}</div>
              <div className="truncate text-[13px] text-white/55">
                Playlista · {pluralTracks(p.tracks.length)}
                {p.source === "spotify" && <span className="ml-1.5 font-bold text-brand">· Spotify</span>}
                {p.source === "csv" && <span className="ml-1.5 text-white/40">· CSV</span>}
              </div>
              <MatchProgress playlistId={p.id} compact />
            </div>
          </button>
        ))}
        {!list.length && (
          <div className="px-8 py-14 text-center">
            <div className="mb-1 text-lg font-bold">Tu pojawią się Twoje playlisty</div>
            <p className="mb-5 text-sm text-white/55">Utwórz własną playlistę albo zaimportuj ją ze Spotify.</p>
            <div className="flex justify-center gap-2">
              <button onClick={() => setCreating(true)} className="press rounded-full bg-white px-5 py-2.5 text-sm font-bold text-black">
                Nowa playlista
              </button>
              <button onClick={() => setImport(true)} className="press rounded-full bg-brand px-5 py-2.5 text-sm font-bold text-black">
                Importuj
              </button>
            </div>
          </div>
        )}
      </div>

      <Sheet open={creating} onClose={() => setCreating(false)} title="Nowa playlista" z={65}>
        <form
          className="pb-2"
          onSubmit={(e) => {
            e.preventDefault();
            const id = create(name || "Moja playlista");
            setCreating(false);
            setName("");
            toast("Utworzono playlistę");
            push({ type: "playlist", id });
          }}
        >
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nazwa playlisty"
            className="mb-3 w-full rounded-lg bg-card2 px-3 py-3 outline-none"
          />
          <button className="press w-full rounded-full bg-brand py-3 font-bold text-black">Utwórz</button>
        </form>
      </Sheet>
    </div>
  );
}
