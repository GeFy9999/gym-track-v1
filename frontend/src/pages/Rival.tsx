import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronLeft, Crown, Dumbbell, MoreHorizontal, Swords } from "lucide-react";
import { API_URL } from "../lib/api";
import { cachedJson, FetchFailedError } from "../lib/cachedFetch";
import { useLiveEvent } from "../lib/live";
import { getDateLocale } from "../i18n";
import { getMuscleGroupLabel } from "../utils/muscleGroupLabel";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import { useToast } from "../hooks/useToast";
import Avatar from "../components/Avatar";
import BottomSheet from "../components/BottomSheet";
import Toast from "../components/Toast";
import { rivalAction, type RivalryDetail } from "../lib/rivals";

function Thumb({ exerciseId }: { exerciseId: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="w-10 h-10 rounded-xl bg-white/70 flex items-center justify-center flex-shrink-0">
        <Dumbbell size={16} className="text-[#c9552c]" />
      </div>
    );
  }
  return (
    <img
      src={`${API_URL}/exercises/${exerciseId}/thumbnail`}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className="w-10 h-10 rounded-xl object-cover bg-white stay-light flex-shrink-0"
    />
  );
}

export default function RivalPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id = "" } = useParams();
  const isOnline = useOnlineStatus();
  const { toast, closingToast, showToast } = useToast();
  const [rivalry, setRivalry] = useState<RivalryDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);

  const load = useCallback(() => {
    cachedJson<RivalryDetail>(`/rivals/${id}`)
      .then(({ data }) => setRivalry(data))
      .catch((err) => {
        if (err instanceof FetchFailedError && err.status === 404) setMissing(true);
      });
  }, [id]);

  useEffect(load, [load]);
  useLiveEvent("rival", (data) => {
    if (data.rivalryId === id) load();
  });
  useLiveEvent("profile", (data) => {
    if (rivalry && (data.userId === rivalry.me.id || data.userId === rivalry.rival.id)) load();
  });
  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  const act = async (action: "accept" | "decline" | "end") => {
    if (busy) return;
    if (!isOnline) {
      showToast(t("offline.needsConnection"));
      return;
    }
    setBusy(true);
    const result = await rivalAction(id, action);
    setBusy(false);
    if (result === "error") showToast(t("rivals.error"));
    else if (result === null) navigate("/rivals", { replace: true });
    else setRivalry(result);
  };

  const back = () =>
    (window.history.state?.idx ?? 0) > 0 ? navigate(-1) : navigate("/rivals");

  if (missing) {
    return (
      <div className="min-h-screen bg-[#faf6f1] flex flex-col items-center justify-center px-8 text-center">
        <p className="text-sm text-gray-600 mb-5">{t("rivals.notFound")}</p>
        <button
          onClick={() => navigate("/rivals", { replace: true })}
          className="bg-[#191714] text-white text-xs font-bold uppercase tracking-wide rounded-full px-5 py-2.5"
        >
          {t("rivals.title")}
        </button>
      </div>
    );
  }

  const r = rivalry;
  const formatDay = (iso: string) =>
    new Date(iso).toLocaleDateString(getDateLocale(), { day: "numeric", month: "long" });

  const status = !r
    ? ""
    : r.status === "pending"
      ? r.awaitingMe
        ? t("rivals.status.challengesYou", { name: r.rival.name })
        : t("rivals.status.waitingFor", { name: r.rival.name })
      : r.status === "active"
        ? r.endsAt
          ? t("rivals.status.endsOn", { date: formatDay(r.endsAt) })
          : t("rivals.status.noEnd")
        : r.score.me > r.score.rival
          ? t("rivals.status.won")
          : r.score.me < r.score.rival
            ? t("rivals.status.lost")
            : t("rivals.status.tie");

  const canOptions = r && (r.status === "active" || (r.status === "pending" && !r.awaitingMe));

  return (
    <div className="min-h-screen bg-[#faf6f1] pb-10">
      <div className="px-page pt-8 pb-8" style={{ background: "#191714" }}>
        <div className="flex items-center justify-between">
          <button
            onClick={back}
            aria-label={t("common.back")}
            className="w-11 h-11 rounded-2xl bg-white/10 flex items-center justify-center active:bg-white/20 transition-colors"
          >
            <ChevronLeft size={20} className="text-white" />
          </button>
          <p className="text-xs font-bold text-white/50 uppercase tracking-widest flex items-center gap-1.5">
            <Swords size={13} /> {t("rivals.challenge")}
          </p>
          <button
            onClick={() => canOptions && setOptionsOpen(true)}
            aria-label={t("rivals.options")}
            className={`w-11 h-11 rounded-2xl bg-white/10 flex items-center justify-center active:bg-white/20 transition-colors ${
              canOptions ? "" : "invisible"
            }`}
          >
            <MoreHorizontal size={20} className="text-white" />
          </button>
        </div>

        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 mt-6">
          {[r?.me, null, r?.rival].map((u, i) =>
            i === 1 ? (
              <div key="score" className="text-center px-1">
                <p className="text-5xl font-black text-white leading-none tabular-nums">
                  {r ? `${r.score.me}:${r.score.rival}` : "–"}
                </p>
                <p className="text-[10px] font-bold uppercase tracking-widest text-white/40 mt-2">
                  {t("rivals.lead")}
                </p>
              </div>
            ) : (
              <div key={i} className="flex flex-col items-center text-center min-w-0">
                <Avatar
                  name={u?.name ?? ""}
                  avatarUrl={u?.avatarUrl}
                  className={`w-20 h-20 text-2xl ring-4 ${
                    r && r.status !== "pending" &&
                    ((i === 0 && r.score.me > r.score.rival) || (i === 2 && r.score.rival > r.score.me))
                      ? "ring-[#c9552c]"
                      : "ring-white/10"
                  }`}
                />
                <p className="text-sm font-black text-white uppercase mt-3 truncate max-w-full">
                  {i === 0 ? t("rivals.you") : u?.name.split(" ")[0]}
                </p>
              </div>
            ),
          )}
        </div>

        {r && (
          <p className="text-center mt-5">
            <span className="inline-block text-[11px] font-bold uppercase tracking-wider bg-white/10 text-white/80 px-3 py-1.5 rounded-full">
              {status}
            </span>
          </p>
        )}

        {r?.status === "pending" && r.awaitingMe && (
          <div className="flex gap-2 mt-5">
            <button
              onClick={() => act("decline")}
              disabled={busy}
              className="flex-1 bg-white/10 text-white text-sm font-bold uppercase tracking-wide rounded-full py-3.5 disabled:opacity-50"
            >
              {t("rivals.decline")}
            </button>
            <button
              onClick={() => act("accept")}
              disabled={busy}
              className="flex-1 bg-[#c9552c] text-white text-sm font-bold uppercase tracking-wide rounded-full py-3.5 disabled:opacity-50"
            >
              {t("rivals.accept")}
            </button>
          </div>
        )}
      </div>

      <div className="px-page pt-6">
        <p className="text-xs font-bold text-gray-900 uppercase tracking-widest mb-3 px-1">
          {t("rivals.common")}
          {r?.exercises && <span className="text-gray-400"> ({r.exercises.length})</span>}
        </p>

        {!r?.exercises ? (
          <div className="space-y-2 animate-pulse">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-28 rounded-[24px] bg-[#ece7dd]" />
            ))}
          </div>
        ) : r.exercises.length === 0 ? (
          <div className="border border-dashed border-[#c9552c]/40 rounded-[24px] px-5 py-7 text-center">
            <Swords size={22} className="text-[#c9552c] mx-auto mb-2" />
            <p className="text-sm text-gray-600">{t("rivals.noCommon", { name: r.rival.name })}</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {r.exercises.map((e) => {
              const total = e.mine + e.theirs || 1;
              const myShare = Math.round((e.mine / total) * 100);
              const mineWins = e.leader === "me";
              const theirsWin = e.leader === "rival";
              return (
                <div key={e.exerciseId} className="bg-[#ece7dd] rounded-[24px] p-3.5 shadow-sm">
                  <div className="flex items-center gap-3">
                    <Thumb exerciseId={e.exerciseId} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold uppercase text-gray-900 truncate">{e.name}</p>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#c9552c]/80">
                        {getMuscleGroupLabel(e.muscleGroup, t)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-end justify-between mt-3 px-1">
                    <p className={`text-2xl font-black leading-none flex items-center gap-1 ${mineWins ? "text-[#c9552c]" : "text-gray-500"}`}>
                      {mineWins && <Crown size={16} />}
                      {e.mine}
                      <span className="text-xs font-bold text-gray-400">{r.unit}</span>
                    </p>
                    <p className={`text-2xl font-black leading-none flex items-center gap-1 ${theirsWin ? "text-[#191714]" : "text-gray-500"}`}>
                      {e.theirs}
                      <span className="text-xs font-bold text-gray-400">{r.unit}</span>
                      {theirsWin && <Crown size={16} />}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 mt-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-[#c9552c] flex-shrink-0">
                      {t("rivals.you")}
                    </span>
                    <div className="flex-1 flex h-2 rounded-full overflow-hidden bg-white/60">
                      <div className="bg-[#c9552c] transition-all duration-500" style={{ width: `${myShare}%` }} />
                      <div className="bg-[#191714] flex-1 transition-all duration-500" />
                    </div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-[#191714] flex-shrink-0 max-w-[30%] truncate">
                      {r.rival.name.split(" ")[0]}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {optionsOpen && r && (
        <BottomSheet title={t("rivals.challengeWith", { name: r.rival.name })} onClose={() => setOptionsOpen(false)}>
          {(close) => (
            <button
              onClick={() => close(() => void act(r.status === "active" ? "end" : "decline"))}
              className="w-full bg-[#ece7dd] text-[#c0392b] text-sm font-bold uppercase tracking-wide rounded-full py-3.5"
            >
              {r.status === "active" ? t("rivals.end") : t("rivals.withdraw")}
            </button>
          )}
        </BottomSheet>
      )}

      {toast && <Toast message={toast} closing={closingToast} />}
    </div>
  );
}
