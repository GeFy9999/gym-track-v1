import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Share2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { API_URL } from "../lib/api";
import { cachedJson } from "../lib/cachedFetch";
import { useLiveEvent } from "../lib/live";
import { friendLink, formatFriendCode, sendFriendRequest } from "../lib/social";
import { getDateLocale } from "../i18n";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import { useToast } from "../hooks/useToast";
import Avatar from "../components/Avatar";
import Toast from "../components/Toast";

type PublicUser = { id: string; name: string; avatarUrl: string | null };
type FriendsData = {
  friends: (PublicUser & { since: string; lastWorkoutAt: string | null })[];
  incoming: { id: string; createdAt: string; user: PublicUser }[];
  outgoing: { id: string; createdAt: string; user: PublicUser }[];
};

const DAY = 24 * 60 * 60 * 1000;

export default function FriendsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const isOnline = useOnlineStatus();
  const { toast, closingToast, showToast } = useToast();
  const [data, setData] = useState<FriendsData | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const addInput = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    cachedJson<FriendsData>("/friends")
      .then(({ data }) => setData(data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
    cachedJson<{ code: string }>("/friends/code")
      .then(({ data }) => setCode(data.code))
      .catch(() => {});
  }, [load]);

  // From the menu's "Add a friend": straight to the code field.
  useEffect(() => {
    if (params.get("add")) {
      addInput.current?.scrollIntoView({ block: "center" });
      addInput.current?.focus();
    }
  }, [params]);

  useLiveEvent("friends", load);
  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  const needsConnection = () => {
    if (isOnline) return false;
    showToast(t("offline.needsConnection"));
    return true;
  };

  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(done);
    } catch {
      showToast(t("social.copyFailed"));
    }
  };

  const share = async () => {
    if (!code) return;
    const text = t("social.shareText", {
      code: formatFriendCode(code),
      link: friendLink(code),
    });
    if (navigator.share) {
      try {
        await navigator.share({ title: "GymsTrack", text });
        return;
      } catch {
        // Cancelled, or not allowed here: fall back to copying.
      }
    }
    await copy(text, t("social.linkCopied"));
  };

  const submit = async () => {
    const value = input.trim();
    if (!value || sending || needsConnection()) return;
    setSending(true);
    const result = await sendFriendRequest(value);
    setSending(false);
    if (result.ok) {
      setInput("");
      showToast(
        result.status === "friends"
          ? t("social.nowFriends", { name: result.user.name })
          : t("social.requestSent", { name: result.user.name }),
      );
      load();
    } else {
      showToast(t(`social.errors.${result.error}`));
    }
  };

  const answer = async (requestId: string, accept: boolean) => {
    if (busyId || needsConnection()) return;
    setBusyId(requestId);
    try {
      const res = await fetch(
        `${API_URL}/friends/requests/${requestId}${accept ? "/accept" : ""}`,
        {
          method: accept ? "POST" : "DELETE",
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        },
      );
      if (!res.ok && res.status !== 404) {
        const body = await res.json().catch(() => null);
        showToast(t(`social.errors.${body?.error ?? "generic"}`));
      }
    } catch {
      showToast(t("social.errors.generic"));
    } finally {
      setBusyId(null);
      load();
    }
  };

  const lastWorkout = (iso: string | null) => {
    if (!iso) return t("social.noWorkoutYet");
    const days = Math.floor((Date.now() - new Date(iso).getTime()) / DAY);
    if (days <= 0) return t("social.lastWorkoutToday");
    return t("social.lastWorkout", {
      when: new Intl.RelativeTimeFormat(getDateLocale(), { numeric: "auto" }).format(
        -days,
        "day",
      ),
    });
  };

  return (
    <div className="min-h-screen bg-[#faf6f1] pb-10">
      <div className="flex items-center gap-3 px-page pt-8 pb-6" style={{ background: "#191714" }}>
        <button
          onClick={() =>
            (window.history.state?.idx ?? 0) > 0 ? navigate(-1) : navigate("/profil")
          }
          aria-label={t("common.back")}
          className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center active:bg-white/20 transition-colors flex-shrink-0"
        >
          <ChevronLeft size={16} className="text-white" />
        </button>
        <div>
          <h1 className="text-[26px] font-black text-white uppercase tracking-wide leading-tight">
            {t("social.myFriends")}
          </h1>
          <p className="text-xs font-bold text-white/50 uppercase tracking-widest mt-1">
            {data
              ? t("social.friendCount", { count: data.friends.length })
              : " "}
          </p>
        </div>
      </div>

      <div className="px-page pt-5 space-y-7">
        {/* My code */}
        <div
          className="rounded-[28px] p-5 shadow-md text-white"
          style={{ background: "linear-gradient(135deg, #c9552c 0%, #a8431f 100%)" }}
        >
          <p className="text-[11px] font-bold uppercase tracking-widest text-white/75">
            {t("social.myCode")}
          </p>
          <p className="text-[34px] font-black tracking-[0.12em] leading-tight mt-1 min-h-[2.75rem]">
            {code ? formatFriendCode(code) : ""}
          </p>
          <p className="text-xs text-white/80 mt-1 mb-4">{t("social.myCodeHint")}</p>
          <div className="flex gap-2">
            <button
              onClick={() => code && copy(formatFriendCode(code), t("social.codeCopied"))}
              disabled={!code}
              className="flex-1 flex items-center justify-center gap-2 bg-white/20 rounded-full py-3 text-xs font-bold uppercase tracking-wide active:bg-white/30 transition-colors disabled:opacity-50"
            >
              <Copy size={15} /> {t("social.copy")}
            </button>
            <button
              onClick={share}
              disabled={!code}
              className="flex-1 flex items-center justify-center gap-2 bg-white stay-light text-[#c9552c] rounded-full py-3 text-xs font-bold uppercase tracking-wide active:scale-[0.98] transition-transform disabled:opacity-50"
            >
              <Share2 size={15} /> {t("social.share")}
            </button>
          </div>
        </div>

        {/* Add by code */}
        <div>
          <p className="text-xs font-bold text-gray-900 uppercase tracking-widest mb-3 px-1">
            {t("social.addFriend")}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            className="flex gap-2"
          >
            <input
              ref={addInput}
              value={input}
              onChange={(e) => setInput(e.target.value.toUpperCase())}
              placeholder={t("social.codePlaceholder")}
              maxLength={12}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              className="flex-1 min-w-0 bg-[#ece7dd] rounded-full px-5 py-3.5 text-base font-bold tracking-widest text-gray-900 placeholder-gray-400 placeholder:font-normal placeholder:tracking-normal focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || sending}
              className="flex items-center gap-1.5 bg-[#191714] text-white rounded-full px-5 text-xs font-bold uppercase tracking-wide active:scale-[0.97] transition-transform disabled:opacity-40"
            >
              <UserPlus size={15} /> {t("social.send")}
            </button>
          </form>
        </div>

        {/* Requests received */}
        {data && data.incoming.length > 0 && (
          <div>
            <p className="text-xs font-bold text-gray-900 uppercase tracking-widest mb-3 px-1">
              {t("social.requests")}{" "}
              <span className="text-[#c9552c]">({data.incoming.length})</span>
            </p>
            <div className="space-y-2">
              {data.incoming.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center gap-3 bg-[#ece7dd] rounded-2xl px-3.5 py-3 shadow-sm"
                >
                  <Avatar name={r.user.name} avatarUrl={r.user.avatarUrl} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold uppercase text-gray-900 truncate">
                      {r.user.name}
                    </p>
                    <p className="text-xs text-gray-500">{t("social.wantsToBeFriends")}</p>
                  </div>
                  <button
                    onClick={() => answer(r.id, false)}
                    disabled={busyId === r.id}
                    aria-label={t("social.decline")}
                    className="w-10 h-10 rounded-full bg-white/70 flex items-center justify-center text-gray-600 active:scale-95 transition-transform disabled:opacity-50"
                  >
                    <X size={18} />
                  </button>
                  <button
                    onClick={() => answer(r.id, true)}
                    disabled={busyId === r.id}
                    aria-label={t("social.accept")}
                    className="w-10 h-10 rounded-full bg-[#3a9e6e] flex items-center justify-center text-white active:scale-95 transition-transform disabled:opacity-50"
                  >
                    <Check size={18} strokeWidth={3} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Friends */}
        <div>
          <p className="text-xs font-bold text-gray-900 uppercase tracking-widest mb-3 px-1">
            {t("social.myFriends")}
          </p>
          {!data ? (
            <div className="space-y-2 animate-pulse">
              {[1, 2].map((i) => (
                <div key={i} className="h-[4.25rem] rounded-2xl bg-[#ece7dd]" />
              ))}
            </div>
          ) : data.friends.length === 0 ? (
            <div className="border border-dashed border-[#c9552c]/40 rounded-[24px] px-5 py-7 text-center">
              <Users size={24} className="text-[#c9552c] mx-auto mb-2" />
              <p className="text-sm text-gray-600">{t("social.noFriends")}</p>
            </div>
          ) : (
            <div className="space-y-2">
              {data.friends.map((f) => (
                <button
                  key={f.id}
                  onClick={() => navigate(`/friends/${f.id}`)}
                  className="w-full flex items-center gap-3 bg-[#ece7dd] rounded-2xl px-3.5 py-3 shadow-sm text-left active:scale-[0.99] transition-transform"
                >
                  <Avatar name={f.name} avatarUrl={f.avatarUrl} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold uppercase text-gray-900 truncate">{f.name}</p>
                    <p className="text-xs text-gray-500 truncate">{lastWorkout(f.lastWorkoutAt)}</p>
                  </div>
                  <ChevronRight size={16} className="text-[#c9552c] flex-shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Requests sent */}
        {data && data.outgoing.length > 0 && (
          <div>
            <p className="text-xs font-bold text-gray-900 uppercase tracking-widest mb-3 px-1">
              {t("social.pending")}
            </p>
            <div className="space-y-2">
              {data.outgoing.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center gap-3 bg-[#ece7dd]/60 rounded-2xl px-3.5 py-3"
                >
                  <Avatar name={r.user.name} avatarUrl={r.user.avatarUrl} className="w-9 h-9 text-xs" />
                  <p className="flex-1 min-w-0 text-sm font-bold uppercase text-gray-700 truncate">
                    {r.user.name}
                  </p>
                  <button
                    onClick={() => answer(r.id, false)}
                    disabled={busyId === r.id}
                    className="text-[11px] font-bold uppercase tracking-wide text-gray-500 bg-white/70 rounded-full px-3 py-1.5 disabled:opacity-50"
                  >
                    {t("social.cancel")}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {toast && <Toast message={toast} closing={closingToast} />}
    </div>
  );
}
