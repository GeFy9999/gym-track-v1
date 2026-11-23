import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Check,
  Dumbbell,
  HeartPulse,
  Play,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { API_URL } from "../lib/api";
import { cachedJson } from "../lib/cachedFetch";
import { openGroupSession } from "../lib/openGroupSession";
import { getMuscleGroupLabel } from "../utils/muscleGroupLabel";
import { CARDIO_GROUP, getMuscleGroupImage } from "../utils/muscleGroupImage";
import { useToast } from "../hooks/useToast";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import type { PresetExercise } from "../hooks/useExercisePresets";
import BottomSheet from "../components/BottomSheet";
import Toast from "../components/Toast";

type Goal = "hypertrophy" | "strength" | "endurance" | "hiit" | "conditioning";

type HubPreset = {
  key: string;
  muscleGroup: string;
  goal: Goal;
  sets: number;
  reps: string;
  restSeconds: number;
  exercises: PresetExercise[];
  // The user's own copy, once added to their presets.
  addedPresetId: string | null;
};

type Filter = "all" | Goal | "added";

const GOALS: Goal[] = [
  "hypertrophy",
  "strength",
  "endurance",
  "hiit",
  "conditioning",
];

// One color per goal, the same in both themes (inline, so the dark theme's
// remapping leaves them alone).
const GOAL_COLORS: Record<Goal, string> = {
  hypertrophy: "#c9552c",
  strength: "#191714",
  endurance: "#3a9e6e",
  hiit: "#2f5d8a",
  conditioning: "#6b4c9a",
};

// Lowercase, no accents: "épaules" matches "epaules".
const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const formatRest = (seconds: number) =>
  seconds === 0
    ? "—"
    : seconds >= 60
    ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
    : `${seconds} s`;

function ExerciseThumb({ exercise }: { exercise: PresetExercise }) {
  const [failed, setFailed] = useState(false);
  const src = failed ? exercise.image : `${API_URL}/exercises/${exercise.id}/thumbnail`;
  if (!src) {
    return (
      <div className="w-11 h-11 rounded-xl bg-[#ece7dd] flex items-center justify-center flex-shrink-0">
        <Dumbbell size={16} className="text-[#c9552c]" />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => (failed ? null : setFailed(true))}
      className="w-11 h-11 rounded-xl object-cover flex-shrink-0 bg-white stay-light"
    />
  );
}

export default function PresetHub() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isOnline = useOnlineStatus();
  const { toast, closingToast, showToast } = useToast();

  const [presets, setPresets] = useState<HubPreset[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [group, setGroup] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  useEffect(() => {
    cachedJson<HubPreset[]>("/preset-hub")
      .then(({ data }) => setPresets(data))
      .catch((err) => {
        console.error(err);
        setLoadError(true);
      })
      .finally(() => setLoading(false));
  }, []);

  const groupLabel = (p: HubPreset) => getMuscleGroupLabel(p.muscleGroup, t);
  const goalLabel = (g: Goal) => t(`presetsHub.goals.${g}`);
  const presetName = (p: HubPreset) => `${groupLabel(p)} ${goalLabel(p.goal)}`;

  const groups = useMemo(
    () => [...new Set(presets.map((p) => p.muscleGroup))],
    [presets],
  );

  const visible = useMemo(() => {
    const words = normalize(search).split(/\s+/).filter(Boolean);
    return presets.filter((p) => {
      if (filter === "added" && !p.addedPresetId) return false;
      if (filter !== "all" && filter !== "added" && p.goal !== filter) return false;
      if (group && p.muscleGroup !== group) return false;
      if (words.length === 0) return true;
      const haystack = normalize(
        [
          getMuscleGroupLabel(p.muscleGroup, t),
          t(`presetsHub.goals.${p.goal}`),
          ...p.exercises.map((e) => e.name),
        ].join(" "),
      );
      return words.every((w) => haystack.includes(w));
    });
  }, [presets, search, filter, group, t]);

  const openPreset = presets.find((p) => p.key === openKey) ?? null;

  const setAdded = (key: string, addedPresetId: string | null) =>
    setPresets((prev) =>
      prev.map((p) => (p.key === key ? { ...p, addedPresetId } : p)),
    );

  const request = async (method: "POST" | "DELETE", p: HubPreset) => {
    const res = await fetch(`${API_URL}/preset-hub/${encodeURIComponent(p.key)}`, {
      method,
      headers: {
        Authorization: `Bearer ${localStorage.getItem("token")}`,
        ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
      },
      body: method === "POST" ? JSON.stringify({ name: presetName(p) }) : undefined,
    });
    if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`);
    return res;
  };

  // Runs a server action for one preset, one at a time, online only.
  const withBusy = async (p: HubPreset, action: () => Promise<void>) => {
    if (busyKey) return;
    if (!isOnline) {
      showToast(t("offline.needsConnection"));
      return;
    }
    setBusyKey(p.key);
    try {
      await action();
    } catch (err) {
      console.error(err);
      showToast(t("presetsHub.error"));
    } finally {
      setBusyKey(null);
    }
  };

  const addPreset = async (p: HubPreset): Promise<string> => {
    if (p.addedPresetId) return p.addedPresetId;
    const res = await request("POST", p);
    const created: { id: string } = await res.json();
    setAdded(p.key, created.id);
    return created.id;
  };

  const handleAdd = (p: HubPreset) =>
    withBusy(p, async () => {
      await addPreset(p);
      showToast(t("presetsHub.added"));
    });

  const handleRemove = (p: HubPreset) =>
    withBusy(p, async () => {
      await request("DELETE", p);
      setAdded(p.key, null);
      showToast(t("presetsHub.removed"));
    });

  const handleStart = (p: HubPreset) =>
    withBusy(p, async () => {
      const presetId = await addPreset(p);
      const sessionId = await openGroupSession(p.muscleGroup);
      navigate(`/session/${sessionId}`, { state: { applyPresetId: presetId } });
    });

  const chip = (active: boolean) =>
    `flex-shrink-0 text-xs font-bold uppercase tracking-wide px-4 py-2 rounded-full transition-colors shadow-sm ${
      active ? "bg-[#191714] text-white" : "bg-[#ece7dd] text-gray-700"
    }`;

  return (
    <div className="min-h-screen bg-[#faf6f1] pb-28">
      <div className="px-page pt-8 pb-6" style={{ background: "#191714" }}>
        <h1 className="text-[26px] font-black text-white uppercase tracking-wide leading-tight">
          {t("presetsHub.title")}
        </h1>
        <p className="text-xs font-bold text-white/50 uppercase tracking-widest mt-1 mb-4">
          {t("presetsHub.subtitle")}
        </p>
        <div className="relative">
          <Search
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("presetsHub.searchPlaceholder")}
            className="w-full bg-white/10 rounded-full pl-10 pr-4 py-3 text-sm text-white placeholder-white/40 focus:outline-none"
          />
        </div>
      </div>

      <div className="mt-4 px-page overflow-x-auto hide-scrollbar">
        <div className="flex gap-2 pr-5 w-max">
          {(["all", ...GOALS, "added"] as Filter[]).map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={chip(filter === f)}>
              {f === "all"
                ? t("presetsHub.all")
                : f === "added"
                  ? t("presetsHub.mine")
                  : goalLabel(f)}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2 mb-4 px-page overflow-x-auto hide-scrollbar">
        <div className="flex gap-2 pr-5 w-max">
          <button onClick={() => setGroup(null)} className={chip(group === null)}>
            {t("presetsHub.allGroups")}
          </button>
          {groups.map((g) => (
            <button key={g} onClick={() => setGroup(g)} className={chip(group === g)}>
              {getMuscleGroupLabel(g, t)}
            </button>
          ))}
        </div>
      </div>

      <div className="px-page">
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 animate-pulse">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="aspect-square rounded-[28px] bg-[#ece7dd]" />
            ))}
          </div>
        ) : loadError ? (
          <p className="text-sm text-gray-500 text-center py-10">
            {t("presetsHub.loadError")}
          </p>
        ) : visible.length === 0 ? (
          <p className="text-sm text-gray-500 text-center py-10 px-6">
            {filter === "added" ? t("presetsHub.noneAdded") : t("presetsHub.noResults")}
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {visible.map((p) => {
              const color = GOAL_COLORS[p.goal];
              const image = getMuscleGroupImage(p.muscleGroup);
              const added = !!p.addedPresetId;
              return (
                <div
                  key={p.key}
                  role="button"
                  tabIndex={0}
                  onClick={() => setOpenKey(p.key)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") setOpenKey(p.key);
                  }}
                  className="relative aspect-square rounded-[28px] overflow-hidden shadow-md ring-1 ring-white/10 cursor-pointer active:scale-[0.97] transition-transform select-none"
                  style={{ background: color }}
                >
                  {image ? (
                    <img
                      src={image}
                      alt=""
                      className="absolute -right-4 -bottom-3 w-[72%] h-[72%] object-contain opacity-90 pointer-events-none"
                    />
                  ) : p.muscleGroup === CARDIO_GROUP ? (
                    <HeartPulse
                      strokeWidth={1.4}
                      className="absolute -right-3 -bottom-3 w-[62%] h-[62%] text-white/30 pointer-events-none"
                    />
                  ) : null}
                  {/* Keeps the name readable over the illustration. */}
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background: `linear-gradient(to top right, ${color} 20%, ${color}00 70%)`,
                    }}
                  />

                  <span className="absolute top-3.5 left-3.5 max-w-[calc(100%-4.25rem)] truncate text-[10px] font-bold uppercase tracking-wider bg-white/20 text-white px-2.5 py-1 rounded-full">
                    {goalLabel(p.goal)}
                  </span>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (added) handleRemove(p);
                      else handleAdd(p);
                    }}
                    disabled={busyKey === p.key}
                    aria-label={added ? t("presetsHub.remove") : t("presetsHub.add")}
                    className={`absolute top-2.5 right-2.5 w-9 h-9 rounded-full flex items-center justify-center shadow transition-transform active:scale-90 disabled:opacity-60 ${
                      added ? "bg-white/25" : "bg-white stay-light"
                    }`}
                  >
                    {added ? (
                      <Check size={18} strokeWidth={3} className="text-white" />
                    ) : (
                      <Plus size={18} strokeWidth={3} style={{ color }} />
                    )}
                  </button>

                  <div
                    className="absolute left-4 right-4 bottom-3.5"
                    style={{ textShadow: "0 1px 6px rgba(0,0,0,0.25)" }}
                  >
                    <p className="text-lg font-black uppercase leading-[1.1] text-white break-words">
                      {groupLabel(p)}
                    </p>
                    <p className="text-[11px] font-bold uppercase text-white/75 mt-1">
                      {t("presets.exercisesCount", { count: p.exercises.length })}
                    </p>
                    <p className="text-[11px] font-bold uppercase text-white/75">
                      {p.sets > 1 ? `${p.sets} × ${p.reps}` : p.reps}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {openPreset && (
        <BottomSheet
          title={goalLabel(openPreset.goal)}
          subtitle={groupLabel(openPreset)}
          onClose={() => setOpenKey(null)}
        >
          {(close) => {
            const p = openPreset;
            const busy = busyKey === p.key;
            return (
              <>
              <div className="max-h-[52vh] overflow-y-auto -mx-4 px-4 md:-mx-6 md:px-6">
                <p className="text-xs text-gray-500 text-center mb-4 px-2">
                  {t(`presetsHub.goalDesc.${p.goal}`)}
                </p>

                <div className="grid grid-cols-3 gap-2 mb-4">
                  {[
                    [t("presetsHub.sets"), String(p.sets)],
                    [
                      p.muscleGroup === CARDIO_GROUP
                        ? t("presetsHub.duration")
                        : t("presetsHub.reps"),
                      p.reps,
                    ],
                    [t("presetsHub.rest"), formatRest(p.restSeconds)],
                  ].map(([label, value]) => (
                    <div key={label} className="bg-[#ece7dd] rounded-2xl py-2.5 text-center">
                      <p className="text-lg font-black text-gray-900 leading-tight">{value}</p>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                        {label}
                      </p>
                    </div>
                  ))}
                </div>

                <p className="text-xs font-bold text-gray-900 uppercase tracking-widest mb-2 px-1">
                  {t("presets.exercisesCount", { count: p.exercises.length })}
                </p>
                <div className="space-y-2 mb-2">
                  {p.exercises.map((ex, i) => (
                    <div
                      key={ex.id}
                      className="flex items-center gap-3 bg-[#f7f4ee] rounded-2xl px-3 py-2.5"
                    >
                      <span className="w-5 text-xs font-black text-[#c9552c] text-center flex-shrink-0">
                        {i + 1}
                      </span>
                      <ExerciseThumb exercise={ex} />
                      <p className="flex-1 min-w-0 text-sm font-bold uppercase text-gray-900 truncate">
                        {ex.name}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-3">
                <button
                  onClick={() => handleStart(p)}
                  disabled={busy}
                  className="w-full flex items-center justify-center gap-2 bg-[#c9552c] text-white text-sm font-bold uppercase tracking-wide rounded-full py-3.5 mb-2 active:scale-[0.98] transition-transform disabled:opacity-60"
                >
                  <Play size={16} fill="currentColor" />
                  {t("presetsHub.start")}
                </button>
                {p.addedPresetId ? (
                  <button
                    onClick={() => handleRemove(p)}
                    disabled={busy}
                    className="w-full flex items-center justify-center gap-2 bg-[#ece7dd] text-gray-700 text-sm font-bold uppercase tracking-wide rounded-full py-3.5 active:scale-[0.98] transition-transform disabled:opacity-60"
                  >
                    <Trash2 size={16} />
                    {t("presetsHub.remove")}
                  </button>
                ) : (
                  <button
                    onClick={() => handleAdd(p).then(() => close())}
                    disabled={busy}
                    className="w-full flex items-center justify-center gap-2 bg-[#191714] text-white text-sm font-bold uppercase tracking-wide rounded-full py-3.5 active:scale-[0.98] transition-transform disabled:opacity-60"
                  >
                    <Plus size={16} />
                    {t("presetsHub.add")}
                  </button>
                )}
                {p.addedPresetId && (
                  <p className="text-[11px] text-gray-500 text-center mt-3 px-4">
                    {t("presetsHub.addedHint", { group: groupLabel(p) })}
                  </p>
                )}
              </div>
              </>
            );
          }}
        </BottomSheet>
      )}

      {toast && <Toast message={toast} closing={closingToast} />}
    </div>
  );
}
