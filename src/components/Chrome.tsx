import { Home, Library, Search } from "lucide-react";
import { useUi, type Tab } from "../lib/ui";
import { cn } from "../utils/cn";

export function TabBar() {
  const tab = useUi((s) => s.tab);
  const setTab = useUi((s) => s.setTab);
  const items: { id: Tab; label: string; icon: typeof Home }[] = [
    { id: "home", label: "Start", icon: Home },
    { id: "search", label: "Szukaj", icon: Search },
    { id: "library", label: "Biblioteka", icon: Library },
  ];
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 flex items-start justify-around bg-gradient-to-t from-black via-black/95 to-black/80 backdrop-blur-xl"
      style={{ height: "var(--tabbar-h)", paddingBottom: "var(--sab)" }}
    >
      {items.map(({ id, label, icon: Icon }) => {
        const active = tab === id;
        return (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={cn("flex h-14 flex-1 flex-col items-center justify-center gap-0.5", active ? "text-white" : "text-white/55")}
          >
            <Icon size={25} strokeWidth={active ? 2.5 : 2} />
            <span className="text-[10.5px] font-medium">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}

export function Toasts() {
  const toasts = useUi((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed inset-x-0 z-[200] flex flex-col items-center gap-2 px-4" style={{ top: "calc(var(--sat) + 10px)" }}>
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            "animate-toast max-w-md rounded-xl px-4 py-3 text-center text-[13.5px] font-medium shadow-2xl",
            t.tone === "error" ? "bg-red-600 text-white" : "bg-white text-black"
          )}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}
