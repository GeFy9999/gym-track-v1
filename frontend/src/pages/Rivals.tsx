import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, ChevronLeft, ChevronRight, Swords, X } from "lucide-react";
import { cachedJson } from "../lib/cachedFetch";
import { useLiveEvent } from "../lib/live";
import { rivalAction, type RivalrySummary } from "../lib/rivals";
import { getDateLocale } from "../i18n";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import { useToast } from "../hooks/useToast";
import Avatar from "../components/Avatar";
import Toast from "../components/Toast";

export default function RivalsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isOnline = useOnlineStatus();
  const { toast, closingToast, showToast } = useToast();
  const [list, setList] = useState<RivalrySummary[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(() => {
    cachedJson<RivalrySummary[]>("/rivals")
      .then(({ data }) => setList(data))
      .catch(() => setList((prev) => prev ?? []));
  }, []);
  useEffect(load, [load]);
  useLiveEvent("rival", load);
  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  const answer = async (id: string, accept: boolean) => {
    if (busyId) return;
    if (!isOnline) {
      showToast(t("offline.needsConnection"));
      return;
    }
    setBusyId(id);
    const result = await rivalAction(id, accept ? "accept" : "decline");
    setBusyId(null);
    if (result === "error") showToast(t("rivals.error"));
    else if (accept && result) navigate(`/rivals/${id}`);
    load();
  };

  const formatDay = (iso: string) =>
    new Date(iso).toLocaleDateString(getDateLocale(), { day: "numeric", month: "short" });

  const sections: { key: string; title: string; items: RivalrySummary[] }[] = list
    ? [
        { key: "awaiting", title: t("rivals.toAccept"), items: list.filter((r) => r.awaitingMe) },
        { key: "active", title: t("rivals.active"), items: list.filter((r) => r.status === "active") },
        {
          key: "sent",
          title: t("rivals.sent"),
          items: list.filter((r) => r.status === "pending" && !r.awaitingMe),
        },
        { key: "ended", title: t("rivals.ended"), items: list.filter((r) => r.status === "ended") },
      ].filter((s) => s.items.length > 0)
    : [];

  const subtitle = (r: RivalrySummary) => {
    if (r.status === "pending") {
      return r.awaitingMe
        ? t("rivals.status.challengesYou", { name: r.rival.name.split(" ")[0] })
        : t("rivals.status.waitingFor", { name: r.rival.name.split(" ")[0] });
    }
    if (r.status === "active") {
      return r.endsAt ? t("rivals.status.endsOn", { date: formatDay(r.endsAt) }) : t("rivals.status.noEnd");
    }
    return r.score.me > r.score.rival
      ? t("rivals.status.won")
      : r.score.me < r.score.rival
        ? t("rivals.status.lost")
        : t("rivals.status.tie");
  };

  return (
    <div className="min-h-screen bg-[#faf6f1] pb-10">
      <div className="flex items-center gap-3 px-page pt-8 pb-6" style={{ background: "#191714" }}>
        <button
          onClick={() => ((window.history.state?.idx ?? 0) > 0 ? navigate(-1) : navigate("/profil"))}
          aria-label={t("common.back")}
          className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center active:bg-white/20 transition-colors flex-shrink-0"
        >
          <ChevronLeft size={16} className="text-white" />
        </button>
        <div>
          <h1 className="text-[26px] font-black text-white uppercase tracking-wide leading-tight">
            {t("rivals.title")}
          </h1>
          <p className="text-xs font-bold text-white/50 uppercase tracking-widest mt-1">
            {t("rivals.subtitle")}
          </p>
        </div>
      </div>

      <div className="px-page pt-5 space-y-7">
        {!list ? (
          <div className="space-y-2 animate-pulse">
            {[1, 2].map((i) => (
              <div key={i} className="h-20 rounded-[24px] bg-[#ece7dd]" />
            ))}
          </div>
        ) : sections.length === 0 ? (
          <div className="border border-dashed border-[#c9552c]/40 rounded-[24px] px-5 py-8 text-center">
            <Swords size={26} className="text-[#c9552c] mx-auto mb-3" />
            <p className="text-sm text-gray-600 mb-4">{t("rivals.empty")}</p>
            <button
              onClick={() => navigate("/friends")}
              className="bg-[#191714] text-white text-xs font-bold uppercase tracking-wide rounded-full px-5 py-2.5"
            >
              {t("social.myFriends")}
            </button>
          </div>
        ) : (
          sections.map((section) => (
            <div key={section.key}>
              <p className="text-xs font-bold text-gray-900 uppercase tracking-widest mb-3 px-1">
                {section.title}
              </p>
              <div className="space-y-2">
                {section.items.map((r) => (
                  <div
                    key={r.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => navigate(`/rivals/${r.id}`)}
                    onKeyDown={(e) => e.key === "Enter" && navigate(`/rivals/${r.id}`)}
                    className={`flex items-center gap-3 rounded-[24px] px-3.5 py-3 shadow-sm cursor-pointer active:scale-[0.99] transition-transform ${
                      r.status === "active" ? "bg-[#191714] text-white" : "bg-[#ece7dd] text-gray-900"
                    }`}
                  >
                    <div className="flex -space-x-3 flex-shrink-0">
                      <Avatar name={r.me.name} avatarUrl={r.me.avatarUrl} className="w-10 h-10 text-xs ring-2 ring-[#faf6f1]" />
                      <Avatar name={r.rival.name} avatarUrl={r.rival.avatarUrl} className="w-10 h-10 text-xs ring-2 ring-[#faf6f1]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold uppercase truncate">
                        {t("rivals.vs", { name: r.rival.name })}
                      </p>
                      <p className={`text-xs truncate ${r.status === "active" ? "text-white/60" : "text-gray-500"}`}>
                        {subtitle(r)}
                      </p>
                    </div>
                    {r.awaitingMe ? (
                      <div className="flex gap-1.5 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => answer(r.id, false)}
                          disabled={busyId === r.id}
                          aria-label={t("rivals.decline")}
                          className="w-9 h-9 rounded-full bg-white/70 flex items-center justify-center text-gray-600 disabled:opacity-50"
                        >
                          <X size={16} />
                        </button>
                        <button
                          onClick={() => answer(r.id, true)}
                          disabled={busyId === r.id}
                          aria-label={t("rivals.accept")}
                          className="w-9 h-9 rounded-full bg-[#c9552c] flex items-center justify-center text-white disabled:opacity-50"
                        >
                          <Check size={16} strokeWidth={3} />
                        </button>
                      </div>
                    ) : (
                      <>
                        {r.status !== "pending" && (
                          <p className="text-xl font-black tabular-nums flex-shrink-0">
                            {r.score.me}:{r.score.rival}
                          </p>
                        )}
                        <ChevronRight size={16} className="text-[#c9552c] flex-shrink-0" />
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>

      {toast && <Toast message={toast} closing={closingToast} />}
    </div>
  );
}
