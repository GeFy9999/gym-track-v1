import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Crown, Menu, Trophy } from "lucide-react";
import { cachedJson } from "../lib/cachedFetch";
import { getDateLocale } from "../i18n";
import { getMuscleGroupLabel } from "../utils/muscleGroupLabel";
import ProfileMenu from "../components/profile/ProfileMenu";

type Profile = {
  id: string;
  name: string;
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
};

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

// Shown at once from the stored account, before the profile loads.
function storedUser(): { name: string; isPro: boolean } {
  try {
    const u = JSON.parse(localStorage.getItem("user") ?? "null");
    return { name: u?.name ?? "", isPro: !!u?.isPro };
  } catch {
    return { name: "", isPro: false };
  }
}

export default function ProfilePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [failed, setFailed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const fallback = storedUser();
  const name = profile?.name ?? fallback.name;
  const isPro = profile?.isPro ?? fallback.isPro;
  const initials = initialsOf(name);

  useEffect(() => {
    cachedJson<Profile>("/profile/me")
      .then(({ data }) => setProfile(data))
      .catch((err) => {
        console.error(err);
        setFailed(true);
      });
  }, []);

  const stats = profile
    ? [
        [profile.stats.workouts, t("profilePage.stats.workouts", { count: profile.stats.workouts })],
        [profile.stats.weekStreak, t("profilePage.stats.weekStreak", { count: profile.stats.weekStreak })],
        [profile.stats.records, t("profilePage.stats.records", { count: profile.stats.records })],
      ]
    : null;

  return (
    <div className="min-h-screen bg-[#faf6f1] pb-28">
      <div className="px-page pt-8 pb-14" style={{ background: "#191714" }}>
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold text-white/50 uppercase tracking-widest">
            {t("profilePage.title")}
          </p>
          <button
            onClick={() => setMenuOpen(true)}
            aria-label={t("profilePage.menu.open")}
            className="w-11 h-11 rounded-2xl bg-white/10 flex items-center justify-center active:bg-white/20 transition-colors"
          >
            <Menu size={20} className="text-white" />
          </button>
        </div>

        <div className="flex flex-col items-center text-center mt-2">
          <div className="w-24 h-24 rounded-full bg-[#c9552c] ring-4 ring-white/10 flex items-center justify-center text-3xl font-black text-white">
            {initials}
          </div>
          <h1 className="text-2xl font-black text-white uppercase tracking-wide mt-4 leading-tight break-words max-w-full">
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
          {t("profilePage.myRecords")}
        </p>

        {failed && !profile ? (
          <p className="text-sm text-gray-500 text-center py-8">
            {t("profilePage.loadError")}
          </p>
        ) : !profile ? (
          <div className="grid grid-cols-2 gap-3 animate-pulse">
            {[1, 2].map((i) => (
              <div key={i} className="h-28 rounded-[24px] bg-[#ece7dd]" />
            ))}
          </div>
        ) : profile.records.length === 0 ? (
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
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {profile.records.map((r) => (
                <button
                  key={r.exerciseId}
                  onClick={() => navigate(`/exercise/${r.exerciseId}`)}
                  className="bg-[#ece7dd] rounded-[24px] p-4 text-left shadow-sm active:scale-[0.98] transition-transform flex flex-col min-h-[7.5rem]"
                >
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#c9552c]">
                    {getMuscleGroupLabel(r.muscleGroup, t)}
                  </p>
                  <p className="text-xs font-bold uppercase text-gray-900 leading-tight mt-1 line-clamp-2">
                    {r.name}
                  </p>
                  <p className="mt-auto pt-2 text-2xl font-black text-gray-900 leading-none">
                    {r.weight}
                    <span className="text-xs font-bold text-gray-500 ml-1">
                      {profile.weightUnit}
                    </span>
                  </p>
                </button>
              ))}
            </div>
            <p className="text-[11px] text-gray-500 text-center mt-3 px-6">
              {t("profilePage.recordsHint")}
            </p>
          </>
        )}
      </div>

      {menuOpen && (
        <ProfileMenu
          name={name}
          initials={initials}
          isPro={isPro}
          onClose={() => setMenuOpen(false)}
        />
      )}
    </div>
  );
}
