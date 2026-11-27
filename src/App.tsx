import { useEffect, useRef } from "react";
import { useUi, type Tab, type View } from "./lib/ui";
import { initEngine, restoreSession } from "./lib/engine";
import { loadDynamicInstances } from "./lib/youtube";
import { Home } from "./pages/Home";
import { SearchPage } from "./pages/Search";
import { LibraryPage } from "./pages/Library";
import { SettingsPage } from "./pages/Settings";
import { CollectionRoute, LikedRoute, PlaylistRoute } from "./pages/TracksPage";
import { TabBar, Toasts } from "./components/Chrome";
import { FullPlayer, MiniPlayer, QueueSheet } from "./components/Players";
import { AddToPlaylistSheet, ImportSheet, MatchSheet, TrackMenu } from "./components/Sheets";
import { useLib } from "./lib/store";

function ViewRenderer({ view }: { view: View }) {
  switch (view.type) {
    case "playlist":
      return <PlaylistRoute id={view.id} />;
    case "liked":
      return <LikedRoute />;
    case "settings":
      return <SettingsPage />;
    case "collection":
      return <CollectionRoute view={view} />;
  }
}

function TabPane({ id, root }: { id: Tab; root: React.ReactNode }) {
  const active = useUi((s) => s.tab === id);
  const stack = useUi((s) => s.stacks[id]);
  const hasTrack = useLib((s) => s.queue.length > 0);
  const top = stack[stack.length - 1];
  const scroller = useRef<HTMLDivElement>(null);

  // scroll to top when navigating deeper
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [stack.length]);

  return (
    <div
      ref={scroller}
      className="scroll-y absolute inset-0"
      style={{
        display: active ? "block" : "none",
        paddingBottom: `calc(var(--tabbar-h) + ${hasTrack ? 76 : 12}px)`,
      }}
    >
      {top ? <ViewRenderer key={stack.length + JSON.stringify(top).slice(0, 80)} view={top} /> : root}
    </div>
  );
}

export default function App() {
  const pop = useUi((s) => s.pop);
  const edge = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    initEngine();
    restoreSession();
    loadDynamicInstances();
  }, []);

  return (
    <div
      className="fixed inset-0 overflow-hidden bg-[#121212]"
      onTouchStart={(e) => {
        const t = e.touches[0];
        edge.current = t.clientX < 22 ? { x: t.clientX, y: t.clientY } : null;
      }}
      onTouchEnd={(e) => {
        const s = edge.current;
        edge.current = null;
        if (!s) return;
        const t = e.changedTouches[0];
        const st = useUi.getState();
        if (t.clientX - s.x > 80 && Math.abs(t.clientY - s.y) < 60 && st.stacks[st.tab].length > 0 && !st.fullPlayer) pop();
      }}
    >
      <TabPane id="home" root={<Home />} />
      <TabPane id="search" root={<SearchPage />} />
      <TabPane id="library" root={<LibraryPage />} />

      <MiniPlayer />
      <TabBar />
      <FullPlayer />
      <QueueSheet />
      <ImportSheet />
      <TrackMenu />
      <AddToPlaylistSheet />
      <MatchSheet />
      <Toasts />
    </div>
  );
}
