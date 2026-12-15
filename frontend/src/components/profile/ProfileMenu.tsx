import { useEffect, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Camera,
  ChevronRight,
  Crown,
  FileText,
  Scale,
  Settings,
  Shield,
  Swords,
  Upload,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import Avatar from "../Avatar";

type Item = {
  to: string;
  labelKey: string;
  icon: ComponentType<{ size?: number; className?: string }>;
  // A count in a bubble (friend requests waiting).
  count?: number;
};

type Props = {
  name: string;
  avatarUrl: string | null;
  isPro: boolean;
  incomingRequests: number;
  awaitingChallenges: number;
  onClose: () => void;
};

const SLIDE_MS = 300;
// Drag the panel this far to the right and let go to close it.
const DRAG_THRESHOLD = 70;

// The pages that aren't in the bottom nav, in a panel sliding in from the
// right of the Profile page.
export default function ProfileMenu({
  name,
  avatarUrl,
  isPro,
  incomingRequests,
  awaitingChallenges,
  onClose,
}: Props) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);

  // Mounted off-screen, then slid in on the next frame.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const close = (then?: () => void) => {
    setShown(false);
    setDrag(0);
    window.setTimeout(() => {
      onClose();
      then?.();
    }, SLIDE_MS);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePointerDown = (e: React.PointerEvent) => {
    const startX = e.clientX;
    const pointerId = e.pointerId;
    let moved = 0;
    setDragging(true);
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      moved = Math.max(0, ev.clientX - startX);
      setDrag(moved);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      setDragging(false);
      if (moved > DRAG_THRESHOLD) close();
      else setDrag(0);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const sections: { titleKey: string; items: Item[] }[] = [
    {
      titleKey: "profilePage.menu.social",
      items: [
        {
          to: "/friends",
          labelKey: "profilePage.menu.friends",
          icon: Users,
          count: incomingRequests,
        },
        { to: "/friends?add=1", labelKey: "profilePage.menu.addFriend", icon: UserPlus },
        {
          to: "/rivals",
          labelKey: "profilePage.menu.rivals",
          icon: Swords,
          count: awaitingChallenges,
        },
      ],
    },
    {
      titleKey: "profilePage.menu.account",
      items: [
        { to: "/settings", labelKey: "profilePage.menu.settings", icon: Settings },
        {
          to: "/upgrade",
          labelKey: isPro ? "profilePage.menu.subscription" : "profilePage.menu.goPro",
          icon: Crown,
        },
      ],
    },
    {
      titleKey: "profilePage.menu.training",
      items: [
        { to: "/progression", labelKey: "profilePage.menu.progressPhotos", icon: Camera },
        { to: "/import", labelKey: "profilePage.menu.import", icon: Upload },
      ],
    },
    {
      titleKey: "profilePage.menu.about",
      items: [
        { to: "/privacy", labelKey: "profilePage.menu.privacy", icon: Shield },
        { to: "/terms", labelKey: "profilePage.menu.terms", icon: FileText },
        { to: "/legal", labelKey: "profilePage.menu.legal", icon: Scale },
      ],
    },
  ];

  return createPortal(
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true">
      <div
        className="absolute inset-0 bg-black/40 transition-opacity"
        style={{ opacity: shown ? 1 : 0, transitionDuration: `${SLIDE_MS}ms` }}
        onClick={() => close()}
      />
      <div
        onPointerDown={handlePointerDown}
        className="absolute top-0 right-0 h-full w-[62%] min-w-[260px] max-w-[340px] bg-[#faf6f1] shadow-2xl rounded-l-[28px] flex flex-col touch-pan-y"
        style={{
          transform: shown ? `translateX(${drag}px)` : "translateX(100%)",
          transition: dragging ? "none" : `transform ${SLIDE_MS}ms ease-out`,
          paddingTop: "max(1.5rem, env(safe-area-inset-top))",
          paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))",
        }}
      >
        <div className="flex items-center gap-3 px-5 pb-5">
          <Avatar name={name} avatarUrl={avatarUrl} />
          <p className="flex-1 min-w-0 text-sm font-black uppercase text-gray-900 truncate">
            {name}
          </p>
          <button
            onClick={() => close()}
            aria-label={t("profilePage.menu.close")}
            className="w-9 h-9 rounded-full bg-[#ece7dd] flex items-center justify-center flex-shrink-0 active:scale-95 transition-transform"
          >
            <X size={16} className="text-gray-700" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 space-y-5">
          {sections.map((section) => (
            <div key={section.titleKey}>
              <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 px-2 mb-1.5">
                {t(section.titleKey)}
              </p>
              <div className="bg-[#ece7dd] rounded-2xl overflow-hidden">
                {section.items.map(({ to, labelKey, icon: Icon, count }, i) => (
                  <button
                    key={to}
                    onClick={() => close(() => navigate(to))}
                    className={`w-full flex items-center gap-3 px-3 py-3 text-left active:bg-black/5 transition-colors ${
                      i > 0 ? "border-t border-black/5" : ""
                    }`}
                  >
                    <div className="icon-tile w-8 h-8 rounded-xl bg-white/60 flex items-center justify-center flex-shrink-0">
                      <Icon size={15} className="text-[#c9552c]" />
                    </div>
                    <span className="flex-1 min-w-0 text-[13px] font-bold uppercase text-gray-900 leading-tight">
                      {t(labelKey)}
                    </span>
                    {!!count && (
                      <span className="min-w-5 h-5 px-1.5 rounded-full bg-[#c9552c] text-white text-[10px] font-black flex items-center justify-center flex-shrink-0">
                        {count}
                      </span>
                    )}
                    <ChevronRight size={14} className="text-gray-400 flex-shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </nav>
      </div>
    </div>,
    document.body,
  );
}
