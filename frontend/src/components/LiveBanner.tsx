import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Swords, X } from "lucide-react";
import { useLiveEvent } from "../lib/live";

type Banner = { id: number; title: string; body: string; url: string };

const SHOW_MS = 6000;

// Rival news while the app is open (the same words as the push
// notification, which Android only shows with the app in the background):
// slides in at the top, tap to open the rivalry.
export default function LiveBanner() {
  const navigate = useNavigate();
  const [banner, setBanner] = useState<Banner | null>(null);
  const [leaving, setLeaving] = useState(false);

  useLiveEvent("rival", (data) => {
    if (typeof data.title !== "string" || typeof data.body !== "string") return;
    setLeaving(false);
    setBanner({
      id: Date.now(),
      title: data.title,
      body: data.body,
      url: `/rivals/${String(data.rivalryId)}`,
    });
  });

  useEffect(() => {
    if (!banner) return;
    const leave = window.setTimeout(() => setLeaving(true), SHOW_MS);
    const remove = window.setTimeout(() => setBanner(null), SHOW_MS + 300);
    return () => {
      window.clearTimeout(leave);
      window.clearTimeout(remove);
    };
  }, [banner]);

  if (!banner) return null;

  return (
    <div
      className="fixed inset-x-0 top-0 z-[70] px-3 pointer-events-none"
      style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}
    >
      <div
        className={`pointer-events-auto max-w-md mx-auto flex items-center gap-3 bg-[#191714] text-white rounded-2xl pl-3 pr-2 py-3 shadow-2xl ring-1 ring-white/10 transition-all duration-300 ${
          leaving ? "opacity-0 -translate-y-4" : "animate-slide-up"
        }`}
      >
        <button
          onClick={() => {
            setBanner(null);
            navigate(banner.url);
          }}
          className="flex-1 min-w-0 flex items-center gap-3 text-left"
        >
          <div className="w-10 h-10 rounded-xl bg-[#c9552c] flex items-center justify-center flex-shrink-0">
            <Swords size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-black truncate">{banner.title}</p>
            <p className="text-xs text-white/75 line-clamp-2">{banner.body}</p>
          </div>
        </button>
        <button
          onClick={() => setBanner(null)}
          aria-label="Fermer"
          className="w-8 h-8 rounded-full flex items-center justify-center text-white/50 flex-shrink-0"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
