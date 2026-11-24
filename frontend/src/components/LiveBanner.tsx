import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Swords, UserPlus, X } from "lucide-react";
import { useLiveEvent } from "../lib/live";

type Banner = {
  id: number;
  title: string;
  body: string;
  url: string;
  icon: "rival" | "friend";
};

const SHOW_MS = 5000;

// News while the app is open — a rival passing you, a challenge, a friend
// request or its answer (the same words as the push notification, which
// Android only shows with the app in the background): a small card that
// slides up just above the bottom nav. Tap to open what it's about.
export default function LiveBanner() {
  const navigate = useNavigate();
  const [banner, setBanner] = useState<Banner | null>(null);
  const [leaving, setLeaving] = useState(false);

  const show = (data: Record<string, unknown>, icon: Banner["icon"], url: string) => {
    if (typeof data.title !== "string" || typeof data.body !== "string") return;
    setLeaving(false);
    setBanner({ id: Date.now(), title: data.title, body: data.body, url, icon });
  };

  useLiveEvent("rival", (data) => show(data, "rival", `/rivals/${String(data.rivalryId)}`));
  useLiveEvent("notice", (data) =>
    show(data, "friend", typeof data.url === "string" ? data.url : "/friends"),
  );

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
  const Icon = banner.icon === "rival" ? Swords : UserPlus;

  return (
    <div
      className="fixed inset-x-0 z-[70] px-3 pointer-events-none"
      style={{
        // Just above the bottom nav (0 when it's hidden), clear of the
        // phone's gesture bar.
        bottom:
          "calc(var(--bottom-nav-height, 0px) + max(0.75rem, env(safe-area-inset-bottom)))",
      }}
    >
      <div
        key={banner.id}
        className={`pointer-events-auto max-w-sm mx-auto flex items-center gap-2.5 bg-[#191714] text-white rounded-2xl pl-2.5 pr-1.5 py-2 shadow-2xl ring-1 ring-white/10 transition-all duration-300 ${
          leaving ? "opacity-0 translate-y-3" : "animate-slide-up"
        }`}
      >
        <button
          onClick={() => {
            setBanner(null);
            navigate(banner.url);
          }}
          className="flex-1 min-w-0 flex items-center gap-2.5 text-left"
        >
          <div className="w-8 h-8 rounded-xl bg-[#c9552c] flex items-center justify-center flex-shrink-0">
            <Icon size={15} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black truncate">{banner.title}</p>
            <p className="text-[11px] text-white/75 line-clamp-2 leading-snug">{banner.body}</p>
          </div>
        </button>
        <button
          onClick={() => setBanner(null)}
          aria-label="Fermer"
          className="w-7 h-7 rounded-full flex items-center justify-center text-white/50 flex-shrink-0"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
