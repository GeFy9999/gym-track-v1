import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Camera,
  ChevronLeft,
  Crown,
  ImagePlus,
  LineChart,
  Menu,
  MoreHorizontal,
  Plus,
  Swords,
  Trash2,
  Trophy,
  UserMinus,
  X,
} from "lucide-react";
import { API_URL } from "../lib/api";
import { cachedJson, FetchFailedError } from "../lib/cachedFetch";
import { useLiveEvent } from "../lib/live";
import { getDateLocale } from "../i18n";
import { getMuscleGroupLabel } from "../utils/muscleGroupLabel";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import { useToast } from "../hooks/useToast";
import Avatar from "../components/Avatar";
import BottomSheet from "../components/BottomSheet";
import ProfileMenu from "../components/profile/ProfileMenu";
import RecordCard from "../components/profile/RecordCard";
import ChartPickerSheet from "../components/profile/ChartPickerSheet";
import ProgressLineChart from "../components/charts/ProgressLineChart";
import ChallengeSheet from "../components/profile/ChallengeSheet";
import type { RivalrySummary } from "../lib/rivals";
import Toast from "../components/Toast";
import ExpandableCardGrid from "../components/stats/ExpandableCardGrid";

type Profile = {
  id: string;
  name: string;
  avatarUrl: string | null;
  memberSince: string;
  isPro: boolean;
  weightUnit: string;
  stats: { workouts: number; weekStreak: number; records: number };
  records: {
    exerciseId: string;
    name: string;
    muscleGroup: string;
    weight: number;
  }[];
  recordsSource: "tracked" | "heaviest";
  charts: {
    exerciseId: string;
    name: string;
    muscleGroup: string;
    points: { date: string; weight: number }[];
    lockedCount: number;
  }[];
};

const MAX_CHARTS = 6;
// The picture is cut to 320x320 by the server: no need to send more.
const UPLOAD_MAX_SIDE = 1024;

const authHeaders = (json = false) => ({
  Authorization: `Bearer ${localStorage.getItem("token")}`,
  ...(json ? { "Content-Type": "application/json" } : {}),
});

// Profile changes answered by the server with the updated profile.
async function send(method: "POST" | "DELETE", path: string, body?: object) {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: authHeaders(!!body),
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as Profile;
}

// A phone photo can be 10+ MB: scaled down here before it's sent.
function shrinkImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, UPLOAD_MAX_SIDE / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.88));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("unreadable image"));
    };
    img.src = url;
  });
}

// Shown at once from the stored account, before the profile loads.
function storedUser(): { id: string; name: string; isPro: boolean } {
  try {
    const u = JSON.parse(localStorage.getItem("user") ?? "null");
    return { id: u?.id ?? "", name: u?.name ?? "", isPro: !!u?.isPro };
  } catch {
    return { id: "", name: "", isPro: false };
  }
}

// The signed-in user's profile (/profil) or a friend's (/friends/:userId):
// the same page, read-only for a friend. Both follow live updates.
export default function ProfilePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { userId: friendId } = useParams();
  const isMe = !friendId;
  const me = storedUser();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [failed, setFailed] = useState(false);
  const [notFriend, setNotFriend] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [photoSheet, setPhotoSheet] = useState(false);
  const [friendSheet, setFriendSheet] = useState(false);
  const [pickingChart, setPickingChart] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [incomingRequests, setIncomingRequests] = useState(0);
  const [rivalries, setRivalries] = useState<RivalrySummary[]>([]);
  const [challenging, setChallenging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const isOnline = useOnlineStatus();
  const { toast, closingToast, showToast } = useToast();

  const name = profile?.name ?? (isMe ? me.name : "");
  const isPro = profile?.isPro ?? (isMe ? me.isPro : false);
  const shownId = friendId ?? me.id;

  const load = useCallback(() => {
    cachedJson<Profile>(isMe ? "/profile/me" : `/profile/${friendId}`)
      .then(({ data }) => {
        setProfile(data);
        setFailed(false);
      })
      .catch((err) => {
        if (err instanceof FetchFailedError && err.status === 404) setNotFriend(true);
        else setFailed(true);
      });
  }, [isMe, friendId]);

  const loadRequests = useCallback(() => {
    if (isMe) {
      cachedJson<{ incoming: unknown[] }>("/friends")
        .then(({ data }) => setIncomingRequests(data.incoming.length))
        .catch(() => {});
    }
    cachedJson<RivalrySummary[]>("/rivals")
      .then(({ data }) => setRivalries(data))
      .catch(() => {});
  }, [isMe]);

  useEffect(() => {
    setProfile(null);
    setNotFriend(false);
    load();
    loadRequests();
  }, [load, loadRequests]);

  // Live: refreshed as soon as this person's data changes…
  useLiveEvent("profile", (data) => {
    if (data.userId === shownId) load();
  });
  useLiveEvent("rival", () => loadRequests());
  useLiveEvent("friends", () => {
    loadRequests();
    if (!isMe) load(); // unfriended: the page closes itself below
  });
  // …and when the app comes back to the foreground (the live connection
  // sleeps in the background).
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        load();
        loadRequests();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load, loadRequests]);

  const needsConnection = () => {
    if (isOnline) return false;
    showToast(t("offline.needsConnection"));
    return true;
  };

  const run = async (action: () => Promise<Profile | void>) => {
    try {
      const updated = await action();
      if (updated) setProfile(updated);
    } catch (err) {
      console.error(err);
      showToast(t("profilePage.charts.error"));
    }
  };

  const addChart = (exerciseId: string) =>
    !needsConnection() && run(() => send("POST", "/profile/charts", { exerciseId }));

  const removeChart = async (exerciseId: string) => {
    if (needsConnection() || removing) return;
    setRemoving(exerciseId);
    await run(() => send("DELETE", `/profile/charts/${encodeURIComponent(exerciseId)}`));
    setRemoving(null);
  };

  const uploadPhoto = async (file: File | undefined) => {
    if (!file || needsConnection()) return;
    setUploading(true);
    await run(async () => send("POST", "/profile/avatar", { data: await shrinkImage(file) }));
    setUploading(false);
  };

  const removePhoto = () =>
    !needsConnection() && run(() => send("DELETE", "/profile/avatar"));

  const unfriend = async () => {
    if (needsConnection() || !friendId) return;
    try {
      const res = await fetch(`${API_URL}/friends/${encodeURIComponent(friendId)}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`);
      navigate("/friends", { replace: true });
    } catch (err) {
      console.error(err);
      showToast(t("profilePage.charts.error"));
    }
  };

  if (notFriend) {
    return (
      <div className="min-h-screen bg-[#faf6f1] flex flex-col items-center justify-center px-8 text-center">
        <p className="text-sm text-gray-600 mb-5">{t("social.profileUnavailable")}</p>
        <button
          onClick={() => navigate("/friends", { replace: true })}
          className="bg-[#191714] text-white text-xs font-bold uppercase tracking-wide rounded-full px-5 py-2.5"
        >
          {t("social.myFriends")}
        </button>
      </div>
    );
  }

  const stats = profile
    ? [
        [profile.stats.workouts, t("profilePage.stats.workouts", { count: profile.stats.workouts })],
        [profile.stats.weekStreak, t("profilePage.stats.weekStreak", { count: profile.stats.weekStreak })],
        [profile.stats.records, t("profilePage.stats.records", { count: profile.stats.records })],
      ]
    : null;

  const showCharts = profile && (isMe || profile.charts.length > 0);
  // With this friend: the rivalry going on, if any.
  const rivalryWithFriend = isMe
    ? null
    : rivalries.find((r) => r.rival.id === friendId && r.status !== "ended") ?? null;
  const awaitingChallenges = rivalries.filter((r) => r.awaitingMe).length;

  return (
    <div className="min-h-screen bg-[#faf6f1] pb-28">
      <div className="px-page pt-8 pb-14" style={{ background: "#191714" }}>
        <div className="flex items-center justify-between">
          {isMe ? (
            <p className="text-xs font-bold text-white/50 uppercase tracking-widest">
              {t("profilePage.title")}
            </p>
          ) : (
            <button
              onClick={() =>
                (window.history.state?.idx ?? 0) > 0 ? navigate(-1) : navigate("/friends")
              }
              aria-label={t("common.back")}
              className="w-11 h-11 rounded-2xl bg-white/10 flex items-center justify-center active:bg-white/20 transition-colors"
            >
              <ChevronLeft size={20} className="text-white" />
            </button>
          )}
          <button
            onClick={() => (isMe ? setMenuOpen(true) : setFriendSheet(true))}
            aria-label={isMe ? t("profilePage.menu.open") : t("social.friendOptions")}
            className="relative w-11 h-11 rounded-2xl bg-white/10 flex items-center justify-center active:bg-white/20 transition-colors"
          >
            {isMe ? (
              <Menu size={20} className="text-white" />
            ) : (
              <MoreHorizontal size={20} className="text-white" />
            )}
            {isMe && incomingRequests + awaitingChallenges > 0 && (
              <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-[#c9552c] text-white text-[10px] font-black flex items-center justify-center ring-2 ring-[#191714]">
                {incomingRequests + awaitingChallenges}
              </span>
            )}
          </button>
        </div>

        <div className="flex flex-col items-center text-center mt-2">
          <div className="relative">
            <Avatar
              name={name}
              avatarUrl={profile?.avatarUrl}
              className={`w-24 h-24 text-3xl ring-4 ring-white/10 ${uploading ? "opacity-50" : ""}`}
            />
            {isMe && (
              <button
                onClick={() => (profile?.avatarUrl ? setPhotoSheet(true) : fileInput.current?.click())}
                disabled={uploading}
                aria-label={t("social.changePhoto")}
                className="absolute -bottom-1 -right-1 w-9 h-9 rounded-full bg-white stay-light flex items-center justify-center shadow ring-4 ring-[#191714] active:scale-95 transition-transform"
              >
                <Camera size={16} className="text-[#191714]" />
              </button>
            )}
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                void uploadPhoto(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
          <h1 className="text-2xl font-black text-white uppercase tracking-wide mt-4 leading-tight break-words max-w-full min-h-8">
            {name}
          </h1>
          <div className="flex items-center gap-2 mt-1.5 flex-wrap justify-center">
            {profile && (
              <p className="text-xs font-bold text-white/50 uppercase tracking-wider">
                {t("profilePage.memberSince", {
                  date: new Date(profile.memberSince).toLocaleDateString(
                    getDateLocale(),
                    { month: "long", year: "numeric" },
                  ),
                })}
              </p>
            )}
            {isPro && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#c9552c] bg-[#c9552c]/15 px-2 py-0.5 rounded-full">
                <Crown size={10} /> Pro
              </span>
            )}
          </div>
          {!isMe && profile && (
            <button
              onClick={() =>
                rivalryWithFriend
                  ? navigate(`/rivals/${rivalryWithFriend.id}`)
                  : !needsConnection() && setChallenging(true)
              }
              className="mt-4 inline-flex items-center gap-2 bg-[#c9552c] text-white text-xs font-bold uppercase tracking-wide rounded-full px-5 py-2.5 active:scale-[0.97] transition-transform"
            >
              <Swords size={15} />
              {rivalryWithFriend
                ? rivalryWithFriend.status === "active"
                  ? t("rivals.seeOurs", {
                      score: `${rivalryWithFriend.score.me}:${rivalryWithFriend.score.rival}`,
                    })
                  : t("rivals.seePending")
                : t("rivals.challengeCta")}
            </button>
          )}
        </div>
      </div>

      {/* Stats, overlapping the header. */}
      <div className="px-page -mt-9">
        <div className="bg-[#ece7dd] rounded-[24px] shadow-sm grid grid-cols-3 py-4">
          {stats
            ? stats.map(([value, label], i) => (
                <div
                  key={i}
                  className={`text-center px-2 ${i > 0 ? "border-l border-black/10" : ""}`}
                >
                  <p className="text-2xl font-black text-gray-900 leading-none">{value}</p>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500 mt-1.5 leading-tight">
                    {label}
                  </p>
                </div>
              ))
            : [0, 1, 2].map((i) => (
                <div key={i} className="flex flex-col items-center gap-2 animate-pulse">
                  <div className="h-6 w-8 bg-black/10 rounded" />
                  <div className="h-2.5 w-14 bg-black/10 rounded" />
                </div>
              ))}
        </div>
      </div>

      <div className="px-page mt-7">
        <p className="text-xs font-bold text-gray-900 uppercase tracking-widest mb-3 px-1">
          {isMe ? t("profilePage.myRecords") : t("social.records")}
        </p>

        {failed && !profile ? (
          <p className="text-sm text-gray-500 text-center py-8">
            {t("profilePage.loadError")}
          </p>
        ) : !profile ? (
          <div className="grid grid-cols-2 gap-3 animate-pulse">
            {[1, 2].map((i) => (
              <div key={i} className="aspect-[4/5] rounded-[24px] bg-[#ece7dd]" />
            ))}
          </div>
        ) : profile.records.length === 0 ? (
          isMe ? (
            <div className="border border-dashed border-[#c9552c]/40 rounded-[24px] px-5 py-6 text-center">
              <Trophy size={22} className="text-[#c9552c] mx-auto mb-2" />
              <p className="text-sm text-gray-600 mb-4">{t("profilePage.noRecords")}</p>
              <button
                onClick={() => navigate("/exercises")}
                className="bg-[#191714] text-white text-xs font-bold uppercase tracking-wide rounded-full px-5 py-2.5 active:scale-[0.97] transition-transform"
              >
                {t("profilePage.noRecordsCta")}
              </button>
            </div>
          ) : (
            <p className="text-sm text-gray-500 text-center py-6">
              {t("social.noRecordsYet", { name })}
            </p>
          )
        ) : (
          <>
            <ExpandableCardGrid gridClassName="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {profile.records.map((r) => (
                <RecordCard
                  key={r.exerciseId}
                  record={r}
                  unit={profile.weightUnit}
                  // A friend's exercise page would show our own data.
                  onClick={isMe ? () => navigate(`/exercise/${r.exerciseId}`) : undefined}
                />
              ))}
            </ExpandableCardGrid>
            {isMe && (
              <p className="text-[11px] text-gray-500 text-center mt-3 px-6">
                {profile.recordsSource === "tracked"
                  ? t("profilePage.recordsHint")
                  : t("profilePage.recordsHintHeaviest")}
              </p>
            )}
          </>
        )}
      </div>

      {showCharts && profile && (
        <div className="px-page mt-8">
          <div className="flex items-center justify-between mb-3 px-1">
            <p className="text-xs font-bold text-gray-900 uppercase tracking-widest">
              {isMe ? t("profilePage.charts.title") : t("social.charts")}
            </p>
            {isMe && profile.charts.length > 0 && profile.charts.length < MAX_CHARTS && (
              <button
                onClick={() => !needsConnection() && setPickingChart(true)}
                className="flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-[#c9552c]"
              >
                <Plus size={14} /> {t("profilePage.charts.add")}
              </button>
            )}
          </div>

          {profile.charts.length === 0 ? (
            <div className="border border-dashed border-[#c9552c]/40 rounded-[24px] px-5 py-6 text-center">
              <LineChart size={22} className="text-[#c9552c] mx-auto mb-2" />
              <p className="text-sm text-gray-600 mb-4">{t("profilePage.charts.empty")}</p>
              <button
                onClick={() => !needsConnection() && setPickingChart(true)}
                className="bg-[#191714] text-white text-xs font-bold uppercase tracking-wide rounded-full px-5 py-2.5 active:scale-[0.97] transition-transform"
              >
                {t("profilePage.charts.addFirst")}
              </button>
            </div>
          ) : (
            <div className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-3">
              {profile.charts.map((c) => (
                <div
                  key={c.exerciseId}
                  className="bg-white border border-gray-200 rounded-[24px] p-4 shadow-sm"
                >
                  <div className="flex items-center justify-between mb-2 min-h-6">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#c9552c]">
                      {getMuscleGroupLabel(c.muscleGroup, t)}
                    </p>
                    {isMe && (
                      <button
                        onClick={() => removeChart(c.exerciseId)}
                        disabled={removing === c.exerciseId}
                        aria-label={t("profilePage.charts.remove")}
                        className="w-7 h-7 -mr-1 -mt-1 rounded-full flex items-center justify-center text-gray-400 active:bg-black/5 disabled:opacity-50"
                      >
                        <X size={15} />
                      </button>
                    )}
                  </div>
                  <ProgressLineChart
                    title={c.name}
                    subtitle={t("exerciseDetail.heaviestSet", { unit: profile.weightUnit })}
                    unit={profile.weightUnit}
                    points={c.points.map((p) => ({ date: p.date, value: p.weight }))}
                    locked={
                      c.lockedCount > 0
                        ? {
                            count: c.lockedCount,
                            label: t("exerciseDetail.weightFreeLimit"),
                            buttonLabel: "Pro",
                            onUnlock: () => navigate("/upgrade"),
                          }
                        : undefined
                    }
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {pickingChart && profile && (
        <ChartPickerSheet
          exclude={profile.charts.map((c) => c.exerciseId)}
          onPick={addChart}
          onClose={() => setPickingChart(false)}
        />
      )}

      {photoSheet && (
        <BottomSheet title={t("social.photoTitle")} onClose={() => setPhotoSheet(false)}>
          {(close) => (
            <div className="space-y-2">
              <button
                onClick={() => close(() => fileInput.current?.click())}
                className="w-full flex items-center justify-center gap-2 bg-[#191714] text-white text-sm font-bold uppercase tracking-wide rounded-full py-3.5"
              >
                <ImagePlus size={16} /> {t("social.changePhoto")}
              </button>
              <button
                onClick={() => close(() => void removePhoto())}
                className="w-full flex items-center justify-center gap-2 bg-[#ece7dd] text-gray-700 text-sm font-bold uppercase tracking-wide rounded-full py-3.5"
              >
                <Trash2 size={16} /> {t("social.removePhoto")}
              </button>
            </div>
          )}
        </BottomSheet>
      )}

      {challenging && profile && friendId && (
        <ChallengeSheet
          friendId={friendId}
          friendName={profile.name}
          onClose={() => setChallenging(false)}
          onCreated={(r) => navigate(`/rivals/${r.id}`)}
        />
      )}

      {friendSheet && (
        <BottomSheet title={name} onClose={() => setFriendSheet(false)}>
          {(close) => (
            <button
              onClick={() => close(() => void unfriend())}
              className="w-full flex items-center justify-center gap-2 bg-[#ece7dd] text-[#c0392b] text-sm font-bold uppercase tracking-wide rounded-full py-3.5"
            >
              <UserMinus size={16} /> {t("social.unfriend")}
            </button>
          )}
        </BottomSheet>
      )}

      {toast && <Toast message={toast} closing={closingToast} />}

      {menuOpen && (
        <ProfileMenu
          name={name}
          avatarUrl={profile?.avatarUrl ?? null}
          isPro={isPro}
          incomingRequests={incomingRequests}
          awaitingChallenges={awaitingChallenges}
          onClose={() => setMenuOpen(false)}
        />
      )}
    </div>
  );
}
