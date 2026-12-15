import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  Dumbbell,
  Layers,
  TrendingUp,
  Trophy,
  Crown,
  ChevronRight,
} from "lucide-react";
import { API_URL } from "../lib/api";
import { getPageCache, setPageCache } from "../lib/pageCache";
import { useTrackedExercises } from "../hooks/useTrackedExercises";
import { useIsPro } from "../hooks/useIsPro";
import { getWeightUnit, convertWeight, roundWeight } from "../utils/units";
import { getDateLocale } from "../i18n";
import ProgressLineChart from "../components/charts/ProgressLineChart";
import { ProGateOrContent } from "../components/ProGate";
import { getMuscleGroupLabel } from "../utils/muscleGroupLabel";
import { useToast } from "../hooks/useToast";
import Toast from "../components/Toast";

type Exercise = {
  id: string;
  name: string;
  image: string | null;
  muscleGroup: { id: string; name: string };
};

type ExerciseNote = { id: string; exerciseId: string; note: string };

type HistorySet = {
  weight: number;
  reps: number;
  durationSeconds?: number | null;
  unit: string;
  type: string;
};
type HistoryEntry = {
  sessionId: string;
  date: string;
  muscleGroup: string;
  sets: HistorySet[];
};

type RecordPoint = { weight: number; reps: number; date: string };
type VolumePoint = { weight: number; reps: number; volume: number; date: string };

type ExerciseHistoryResponse = {
  history: HistoryEntry[];
  records: {
    bestWeight: RecordPoint | null;
    bestVolume: VolumePoint | null;
    bestOneRepMax: (RecordPoint & { oneRepMax: number }) | null;
    byReps: { reps: number; weight: number }[];
    volumeOverTime: { date: string; volume: number }[];
    oneRepMaxOverTime: { date: string; oneRepMax: number }[];
    // Heaviest working set per session. Free for the last 90 days; older
    // points are only sent to Pro — a free user gets their count instead.
    weightOverTime: { date: string; weight: number }[];
    weightOverTimeLockedCount?: number;
  };
};

// Fixed, made-up numbers shown behind the blur for non-Pro users — never the
// user's real computed data. A CSS blur alone still lets a determined eye (or
// disabling styles in devtools) read the real values underneath, defeating
// the whole point of gating; rendering fake data closes that gap.
function buildDemoRecords() {
  const today = Date.now();
  const day = 24 * 60 * 60 * 1000;
  return {
    byReps: [
      { reps: 1, weight: 225 },
      { reps: 3, weight: 205 },
      { reps: 5, weight: 190 },
      { reps: 8, weight: 170 },
      { reps: 10, weight: 155 },
    ],
    volumeOverTime: [42, 35, 28, 21, 14, 7, 0].map((daysAgo, i) => ({
      date: new Date(today - daysAgo * day).toISOString(),
      volume: 3200 + i * 260,
    })),
    oneRepMaxOverTime: [42, 35, 28, 21, 14, 7, 0].map((daysAgo, i) => ({
      date: new Date(today - daysAgo * day).toISOString(),
      oneRepMax: 180 + i * 6,
    })),
  };
}

// "mer. · octobre 2026" — what follows the day number on a history card.
function formatBandDate(iso: string): string {
  const date = new Date(iso);
  const locale = getDateLocale();
  const weekday = date
    .toLocaleDateString(locale, { weekday: "short" })
    .replace(".", "");
  const monthYear = date.toLocaleDateString(locale, {
    month: "long",
    year: "numeric",
  });
  return `${weekday} · ${monthYear}`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(getDateLocale(), {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function RecordRow({
  icon,
  value,
  label,
  detail,
}: {
  icon: React.ReactNode;
  value: string;
  label: string;
  detail?: string;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm flex items-center gap-3">
      <div className="w-10 h-10 rounded-xl bg-[#c9552c]/10 flex items-center justify-center flex-shrink-0">
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-lg font-black text-gray-900">{value}</p>
        <p className="text-xs text-gray-400">{label}</p>
      </div>
      {detail && (
        <p className="text-xs text-gray-400 flex-shrink-0">{detail}</p>
      )}
    </div>
  );
}

function findCachedExercise(exerciseId: string | undefined): Exercise | null {
  return (
    getPageCache<Exercise[]>("exercises")?.find((e) => e.id === exerciseId) ??
    null
  );
}

function findCachedNote(exerciseId: string | undefined): string {
  return (
    getPageCache<ExerciseNote[]>("exerciseNotes")?.find(
      (n) => n.exerciseId === exerciseId,
    )?.note ?? ""
  );
}

export default function ExerciseDetailPage() {
  const { t } = useTranslation();
  const { exerciseId } = useParams();
  const navigate = useNavigate();
  const { isTracked, fetchTracked, toggleTracked } = useTrackedExercises();
  const { isPro } = useIsPro();
  const { toast, closingToast, showToast } = useToast();

  const [exercise, setExercise] = useState<Exercise | null>(() =>
    findCachedExercise(exerciseId),
  );
  const [note, setNote] = useState<string>(() => findCachedNote(exerciseId));
  const [data, setData] = useState<ExerciseHistoryResponse | null>(
    () =>
      getPageCache<ExerciseHistoryResponse>(`exerciseHistory:${exerciseId}`) ??
      null,
  );
  const [loading, setLoading] = useState(
    () =>
      !findCachedExercise(exerciseId) ||
      getPageCache(`exerciseHistory:${exerciseId}`) === undefined,
  );
  const [trophyPopping, setTrophyPopping] = useState(false);
  const [gifFailed, setGifFailed] = useState(false);

  useEffect(() => {
    setGifFailed(false);
  }, [exerciseId]);

  useEffect(() => {
    if (!exerciseId) return;
    const token = localStorage.getItem("token");

    const fetchData = async () => {
      try {
        const [exRes, notesRes, historyRes] = await Promise.all([
          fetch(`${API_URL}/exercises`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          token
            ? fetch(`${API_URL}/exercise-notes`, {
                headers: { Authorization: `Bearer ${token}` },
              })
            : Promise.resolve(null),
          fetch(`${API_URL}/sessions/me/exercise-history/${exerciseId}`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ]);

        if (exRes.ok) {
          const all: Exercise[] = await exRes.json();
          setPageCache("exercises", all);
          setExercise(all.find((e) => e.id === exerciseId) ?? null);
        }
        if (notesRes && notesRes.ok) {
          const notes: ExerciseNote[] = await notesRes.json();
          setPageCache("exerciseNotes", notes);
          setNote(notes.find((n) => n.exerciseId === exerciseId)?.note ?? "");
        }
        if (historyRes.ok) {
          const history: ExerciseHistoryResponse = await historyRes.json();
          setPageCache(`exerciseHistory:${exerciseId}`, history);
          setData(history);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
    fetchTracked();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exerciseId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#faf6f1] px-page pb-16">
        <div className="pt-6 pb-4 flex items-center gap-3 animate-pulse">
          <div className="w-9 h-9 rounded-full bg-gray-200" />
          <div className="h-6 w-40 bg-gray-200 rounded" />
        </div>
        <div className="h-48 bg-gray-200 rounded-2xl mb-4 animate-pulse" />
        <div className="space-y-2 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 bg-white border border-gray-200 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  if (!exercise || !data) {
    return (
      <div className="min-h-screen bg-[#faf6f1] flex items-center justify-center">
        <p className="text-red-400">{t("exerciseDetail.notFound")}</p>
      </div>
    );
  }

  const { records, history } = data;
  // Sets are stored in whatever unit was active when they were logged. This
  // page always displays in the user's *current* weight unit setting, so
  // every value gets converted from the recorded unit to that one — the
  // profile's lb/kg switch is reflected here even for old data.
  const recordedUnit = history[0]?.sets[0]?.unit ?? "lb";
  const unit = getWeightUnit();
  const conv = (w: number) => roundWeight(convertWeight(w, recordedUnit, unit));

  const convertedHistory = history.map((entry) => ({
    ...entry,
    sets: entry.sets.map((s) => ({ ...s, weight: conv(s.weight), unit })),
  }));
  // Only the latest session (the list comes newest first); the rest is on
  // the History page, linked under it.
  const visibleHistory = convertedHistory.slice(0, 1);

  const demoRecords = buildDemoRecords();

  // The user's real data (the last 90 days of it on the free plan), never
  // the demo series. `?? []` covers an API that doesn't send it yet.
  const weightOverTime = (records.weightOverTime ?? []).map((p) => ({
    date: p.date,
    value: conv(p.weight),
  }));

  const convertedRecords = {
    bestWeight: records.bestWeight
      ? { ...records.bestWeight, weight: conv(records.bestWeight.weight) }
      : null,
    bestVolume: records.bestVolume
      ? {
          ...records.bestVolume,
          weight: conv(records.bestVolume.weight),
          volume: conv(records.bestVolume.volume),
        }
      : null,
    bestOneRepMax: records.bestOneRepMax
      ? {
          ...records.bestOneRepMax,
          weight: conv(records.bestOneRepMax.weight),
          oneRepMax: conv(records.bestOneRepMax.oneRepMax),
        }
      : null,
    byReps: isPro
      ? records.byReps.map((r) => ({ ...r, weight: conv(r.weight) }))
      : demoRecords.byReps,
    volumeOverTime: isPro
      ? records.volumeOverTime.map((p) => ({ ...p, volume: conv(p.volume) }))
      : demoRecords.volumeOverTime,
    oneRepMaxOverTime: isPro
      ? records.oneRepMaxOverTime.map((p) => ({
          ...p,
          oneRepMax: conv(p.oneRepMax),
        }))
      : demoRecords.oneRepMaxOverTime,
  };

  return (
    <div className="min-h-screen bg-[#faf6f1] pb-16">
      <div className="flex items-center justify-between gap-3 px-page pt-6 pb-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => navigate(-1)}
            className="w-9 h-9 rounded-full bg-gray-200 flex items-center justify-center active:bg-gray-300 transition-colors flex-shrink-0"
          >
            <ArrowLeft size={16} className="text-gray-700" />
          </button>
          <h1 className="text-xl font-black text-gray-900 leading-tight truncate">
            {exercise.name}
          </h1>
        </div>
        <button
          onClick={() => {
            const wasTracked = isTracked(exercise.id);
            toggleTracked(exercise.id);
            setTrophyPopping(true);
            showToast(
              wasTracked
                ? t("exerciseDetail.trackedRemoved")
                : t("exerciseDetail.trackedAdded"),
            );
          }}
          onAnimationEnd={() => setTrophyPopping(false)}
          aria-label={t("exerciseDetail.trackAria")}
          className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 transition-colors ${
            isTracked(exercise.id)
              ? "bg-[#c9552c] text-white"
              : "bg-white border border-gray-200 text-gray-400"
          }`}
        >
          <Trophy
            size={18}
            className={trophyPopping ? "animate-trophy-pop" : ""}
          />
        </button>
      </div>

      <div className="px-page space-y-4">
        {!gifFailed ? (
          // The box hugs the GIF's own size (no object-contain letterboxing)
          // so the rounded corners land on the visible image itself, not on
          // an invisible larger frame around it.
          <div className="flex justify-center">
            <img
              src={`${API_URL}/exercises/${exercise.id}/gif`}
              alt=""
              onError={() => setGifFailed(true)}
              className="max-w-full max-h-80 w-auto h-auto rounded-2xl"
            />
          </div>
        ) : exercise.image ? (
          <img
            src={exercise.image}
            alt=""
            className="w-full h-48 object-cover rounded-2xl"
          />
        ) : (
          <div className="w-full h-48 bg-gray-100 rounded-2xl flex items-center justify-center">
            <Dumbbell size={36} className="text-gray-300" />
          </div>
        )}

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold px-3 py-1.5 rounded-full bg-white border border-gray-200 text-gray-700">
            {getMuscleGroupLabel(exercise.muscleGroup.name, t)}
          </span>
        </div>

        {note && (
          <div className="bg-[#c9552c]/5 border border-[#c9552c]/20 rounded-2xl px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-[#c9552c] mb-1">
              {t("exerciseDetail.yourNote")}
            </p>
            <p className="text-sm text-gray-700">{note}</p>
          </div>
        )}

        <div>
          <p className="text-[15px] font-bold text-gray-900 mb-2">
            {t("exerciseDetail.personalRecords")}
          </p>
          <div className="space-y-2">
            {convertedRecords.bestWeight ? (
              <RecordRow
                icon={<Dumbbell size={18} className="text-[#c9552c]" />}
                value={`${convertedRecords.bestWeight.weight} ${unit}`}
                label={t("exerciseDetail.bestWeight")}
                detail={formatDate(convertedRecords.bestWeight.date)}
              />
            ) : (
              <RecordRow
                icon={<Dumbbell size={18} className="text-[#c9552c]" />}
                value={`-- ${unit}`}
                label={t("exerciseDetail.bestWeight")}
              />
            )}
            {convertedRecords.bestVolume ? (
              <RecordRow
                icon={<Layers size={18} className="text-[#c9552c]" />}
                value={`${convertedRecords.bestVolume.weight} ${unit} × ${convertedRecords.bestVolume.reps}`}
                label={t("exerciseDetail.bestVolume", {
                  volume: convertedRecords.bestVolume.volume,
                  unit,
                })}
                detail={formatDate(convertedRecords.bestVolume.date)}
              />
            ) : (
              <RecordRow
                icon={<Layers size={18} className="text-[#c9552c]" />}
                value={`-- ${unit}`}
                label={t("exerciseDetail.bestVolume", { volume: "--", unit })}
              />
            )}
            {convertedRecords.bestOneRepMax ? (
              <RecordRow
                icon={<TrendingUp size={18} className="text-[#c9552c]" />}
                value={t("exerciseDetail.oneRepMaxEstimated", {
                  value: Math.round(convertedRecords.bestOneRepMax.oneRepMax),
                  unit,
                })}
                label={t("exerciseDetail.via", {
                  weight: convertedRecords.bestOneRepMax.weight,
                  unit,
                  reps: convertedRecords.bestOneRepMax.reps,
                })}
                detail={formatDate(convertedRecords.bestOneRepMax.date)}
              />
            ) : (
              <RecordRow
                icon={<TrendingUp size={18} className="text-[#c9552c]" />}
                value={`-- ${unit}`}
                label={t("exerciseDetail.bestOneRepMax")}
              />
            )}
          </div>
        </div>

        <div>
          <p className="text-[15px] font-bold text-gray-900 mb-2 flex items-center gap-1.5">
            {t("exerciseDetail.recordsByReps")}
            {!isPro && <Crown size={13} className="text-gray-400" />}
          </p>
          {convertedRecords.byReps.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-4">
              {t("exerciseDetail.noDataYet")}
            </p>
          ) : (
            <ProGateOrContent isPro={isPro} goProLabel={t("exerciseDetail.goPro")}>
              <div className="space-y-1.5">
                {convertedRecords.byReps.map((r) => (
                  <div
                    key={r.reps}
                    className="flex items-center justify-between text-sm bg-white border border-gray-200 rounded-xl px-3.5 py-2.5"
                  >
                    <span className="text-gray-500">
                      {r.reps} {t("exerciseDetail.rep", { count: r.reps })}
                    </span>
                    <span className="font-bold text-gray-900">
                      {r.weight} {unit}
                    </span>
                  </div>
                ))}
              </div>
            </ProGateOrContent>
          )}
        </div>

        <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm">
          <ProgressLineChart
            title={t("exerciseDetail.weightTitle")}
            subtitle={t("exerciseDetail.heaviestSet", { unit })}
            points={weightOverTime}
            unit={unit}
            locked={
              !isPro && (records.weightOverTimeLockedCount ?? 0) > 0
                ? {
                    count: records.weightOverTimeLockedCount ?? 0,
                    label: t("exerciseDetail.weightFreeLimit"),
                    buttonLabel: "Pro",
                    onUnlock: () => navigate("/upgrade"),
                  }
                : undefined
            }
          />
          {!isPro && (
            <div className="flex items-center gap-1 mt-2">
              <Crown size={11} className="text-[#c9552c]" />
              <span className="text-[10px] text-[#c9552c]">
                {t("exerciseDetail.weightFreeMention")}
              </span>
            </div>
          )}
        </div>

        <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm">
          <ProGateOrContent isPro={isPro} goProLabel={t("exerciseDetail.goPro")}>
            <ProgressLineChart
              title={t("exerciseDetail.volumeTotal")}
              subtitle={t("exerciseDetail.perSession", { unit })}
              unit={unit}
              points={convertedRecords.volumeOverTime.map((p) => ({
                date: p.date,
                value: p.volume,
              }))}
            />
          </ProGateOrContent>
          {!isPro && (
            <div className="flex items-center gap-1 mt-2">
              <Crown size={11} className="text-gray-400" />
              <span className="text-[10px] text-gray-400">{t("exerciseDetail.proFeature")}</span>
            </div>
          )}
        </div>

        <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm">
          <ProGateOrContent isPro={isPro} goProLabel={t("exerciseDetail.goPro")}>
            <ProgressLineChart
              title={t("exerciseDetail.oneRepMaxTitle")}
              subtitle={t("exerciseDetail.bestSet", { unit })}
              unit={unit}
              points={convertedRecords.oneRepMaxOverTime.map((p) => ({
                date: p.date,
                value: p.oneRepMax,
              }))}
            />
          </ProGateOrContent>
          {!isPro && (
            <div className="flex items-center gap-1 mt-2">
              <Crown size={11} className="text-gray-400" />
              <span className="text-[10px] text-gray-400">{t("exerciseDetail.proFeature")}</span>
            </div>
          )}
        </div>

        <div>
          <p className="text-[15px] font-bold text-gray-900 mb-2">
            {t("exerciseDetail.sessionHistory")}
          </p>
          {history.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-4">
              {t("exerciseDetail.noSessionsYet")}
            </p>
          ) : (
            <div className="space-y-2">
              {visibleHistory.map((entry) => (
                <button
                  key={entry.sessionId}
                  onClick={() =>
                    navigate(`/session/${entry.sessionId}?readonly=true`)
                  }
                  className="w-full bg-white rounded-2xl text-left shadow-sm overflow-hidden active:scale-[0.99] transition-all"
                >
                  {/* Same day card as the History page, its date on a dark
                      band across the top. */}
                  <div
                    className="flex items-center gap-3 px-3 py-2.5"
                    style={{ background: "#191714" }}
                  >
                    <p className="flex items-baseline gap-2 min-w-0 uppercase">
                      <span className="text-lg font-black text-white leading-none">
                        {new Date(entry.date).getDate()}
                      </span>
                      <span className="text-xs font-bold text-white/60 tracking-wide truncate">
                        {formatBandDate(entry.date)}
                      </span>
                    </p>
                  </div>
                  {/* Under the band, the History page's session row:
                      muscle group, count, arrow. */}
                  <div className="flex items-center gap-3 px-3 py-2.5">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-gray-900 uppercase truncate">
                        {getMuscleGroupLabel(entry.muscleGroup, t)}
                      </p>
                      <p className="text-xs font-semibold text-gray-400 mt-0.5 uppercase">
                        {entry.sets.length} {t("exerciseDetail.set", { count: entry.sets.length })}
                      </p>
                    </div>
                    <ChevronRight size={18} className="text-[#c9552c] flex-shrink-0" />
                  </div>
                </button>
              ))}
              <button
                onClick={() => navigate("/history")}
                className="w-full flex items-center justify-center gap-1 py-2.5 rounded-2xl bg-[#ece7dd] text-xs font-bold uppercase tracking-wide text-gray-900 active:scale-[0.99] transition-transform"
              >
                {t("exerciseDetail.seeFullHistory")}
                <ChevronRight size={14} className="text-[#c9552c]" />
              </button>
            </div>
          )}
        </div>
      </div>

      {toast && <Toast message={toast} closing={closingToast} />}
    </div>
  );
}
