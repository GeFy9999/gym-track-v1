import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ChevronLeft,
  ChevronDown,
  Dumbbell,
  Crown,
  Check,
  Layers,
  Loader2,
  Pencil,
} from "lucide-react";
import {
  getWeightUnit,
  getRestTimerSeconds,
  getRestTimerEnabled,
  getBarbellModeEnabled,
  getDistanceUnit,
} from "../utils/units";
import { API_URL } from "../lib/api";
import { getDateLocale } from "../i18n";
import { useExerciseHistory } from "../hooks/useExerciseDeltas";
import { useRestTimerContext } from "../contexts/RestTimerContext";
import { useTrackedExercises } from "../hooks/useTrackedExercises";
import { useExerciseNotes } from "../hooks/useExerciseNotes";
import { useSupersetManager } from "../hooks/useSupersetManager";
import { useSessionPresets } from "../hooks/useSessionPresets";
import PresetPickerSheet from "../components/presets/PresetPickerSheet";
import { useToast } from "../hooks/useToast";
import { useIsPro } from "../hooks/useIsPro";
import { getDefaultBarWeight } from "../utils/plates";
import { inferLoadingType, isLoadingType, type LoadingType } from "../utils/loadingType";
import { useExerciseLoadingTypes } from "../hooks/useExerciseLoadingTypes";
import { getTrackingType, type TrackingType } from "../utils/trackingType";
import { useExerciseCardioMetrics } from "../hooks/useExerciseCardioMetrics";
import {
  CARDIO_GROUP,
  defaultCardioMetrics,
  type CardioMetric,
  type ClimbField,
} from "../utils/cardioMetrics";
import type { WarmupSetPlan } from "../utils/warmup";
import PRCelebration from "../components/session/PRCelebration";
import Toast from "../components/Toast";
import TourOverlay from "../components/TourOverlay";
import ExerciseReorderList from "../components/session/ExerciseReorderList";
import ExerciseCard from "../components/session/ExerciseCard";
import AddExercisePanel from "../components/session/AddExercisePanel";
import ExerciseSuggestions from "../components/session/ExerciseSuggestions";
import {
  friendsInSessionEnabled,
  inUnit,
  type FriendRecord,
} from "../components/session/FriendsOnExercise";
import { useLiveEvent } from "../lib/live";
import PresetSuggestion, {
  useSuggestedHubPreset,
} from "../components/session/PresetSuggestion";
import {
  addHubPreset,
  hubPresetName,
  type HubPreset,
} from "../lib/presetHub";
import SupersetModal from "../components/session/SupersetModal";
import NoteModal from "../components/session/NoteModal";
import DeleteExerciseModal from "../components/session/DeleteExerciseModal";
import WarmupModal from "../components/session/WarmupModal";
import { POPULAR_EXERCISES_BY_MUSCLE_GROUP } from "../utils/popularExercises";
import { getMuscleGroupLabel } from "../utils/muscleGroupLabel";
import { offlineAwareFetch } from "../lib/offlineFetch";
import { getOfflineDb } from "../lib/offlineDb";
import {
  isLocalId,
  onSyncQueueChange,
  pendingMutationCount,
  replayPendingMutations,
  resolveLocalId,
} from "../lib/syncQueue";
import { cachedJson } from "../lib/cachedFetch";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import { FullPageSpinner } from "../components/Spinner";
import { markExercisesFinished } from "../utils/finishedExercises";
import { touchWorkoutActivity } from "../lib/activityReminders";
import type {
  SetData,
  SessionExercise,
  SessionData,
  AvailableExercise,
  LastWeight,
} from "../types/session";

const SUPERSET_COLORS = ["#c9552c", "#2b6cb0", "#3a9e6e", "#9333ea", "#c026d3"];

const getSupersetColor = (supersetId: string) => {
  let hash = 0;
  for (const char of supersetId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return SUPERSET_COLORS[hash % SUPERSET_COLORS.length];
};

const currentUserId = () => {
  try {
    return JSON.parse(localStorage.getItem("user") ?? "null")?.id ?? "";
  } catch {
    return "";
  }
};

export default function SessionPage() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  // Opened from History (or an exercise's history): a finished session,
  // shown read-only until "Edit" is tapped — then its weights, reps and
  // sets can be fixed in place, without anything that only makes sense
  // mid-workout (rest timer, PR celebration, adding exercises, finishing).
  const openedReadOnly = searchParams.get("readonly") === "true";
  const [editingPast, setEditingPast] = useState(false);
  const readOnly = openedReadOnly && !editingPast;

  const [session, setSession] = useState<SessionData | null>(null);
  const [exercises, setExercises] = useState<AvailableExercise[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastWeights, setLastWeights] = useState<LastWeight[]>([]);
  const [exerciseDurations, setExerciseDurations] = useState<
    Record<string, number>
  >({});
  const [barWeights, setBarWeights] = useState<Record<string, number>>({});
  const [personalRecords, setPersonalRecords] = useState<
    Record<string, number>
  >({});
  const [prCelebration, setPrCelebration] = useState<{
    exerciseName: string;
    weight: number;
    unit: string;
  } | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [warmupModalFor, setWarmupModalFor] = useState<string | null>(null);
  const [showSetRowTour, setShowSetRowTour] = useState(false);
  const [showFinishChoice, setShowFinishChoice] = useState(false);
  const sessionRef = useRef<SessionData | null>(null);
  const exerciseRefs = useRef<Record<string, HTMLDivElement | null>>({});
  // FLIP animation for the page's main column: positions captured just
  // before a layout change (an exercise removed), then everything that
  // moved glides from where it was instead of jumping there.
  const listRef = useRef<HTMLDivElement>(null);
  const flipRectsRef = useRef<Map<Element, DOMRect> | null>(null);
  const { deltas, lastTimes } = useExerciseHistory(sessionId);
  const restTimer = useRestTimerContext();
  const { isPro } = useIsPro();
  const restTimerEnabled = getRestTimerEnabled();
  // Loading-type inputs (bar + plates, per side, per dumbbell…) are Pro. A
  // lapsed subscription must stop surfacing them immediately even though
  // the stored preference boolean itself is still `true`.
  const loadingTypesEnabled = getBarbellModeEnabled() && isPro;
  const { loadingTypeOverrides, fetchLoadingTypes, saveLoadingType } =
    useExerciseLoadingTypes();
  const { cardioMetricOverrides, fetchCardioMetrics, saveCardioMetrics } =
    useExerciseCardioMetrics();

  const { isTracked, fetchTracked, toggleTracked } = useTrackedExercises();
  const {
    noteModalFor,
    noteDraft,
    setNoteDraft,
    getNote,
    fetchExerciseNotes,
    openNoteModal,
    closeNoteModal,
    saveNote,
  } = useExerciseNotes();

  const loadCachedSession = async () => {
    if (!sessionId) return false;
    const db = await getOfflineDb();
    const cached = await db.get("sessionCache", sessionId);
    if (cached) setSession(cached.data as SessionData);
    return !!cached;
  };

  const fetchSession = async () => {
    if (!sessionId) return;

    // Created offline and synced since: continue on its real id.
    const realId = resolveLocalId(sessionId);
    if (realId !== sessionId) {
      navigate(`/session/${realId}${openedReadOnly ? "?readonly=true" : ""}`, {
        replace: true,
      });
      return;
    }

    try {
      // Still only on this device (created offline): nothing to ask the
      // server yet. Same while edits made offline are waiting to sync —
      // the server's copy doesn't have them, and would make them vanish
      // from the screen until the sync is done.
      if (isLocalId(sessionId) || (await pendingMutationCount()) > 0) {
        if (await loadCachedSession()) {
          replayPendingMutations();
          return;
        }
      }

      const token = localStorage.getItem("token");
      // A hanging request on a bad signal falls back to the cached copy
      // instead of leaving the page on a spinner.
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      const res = await fetch(`${API_URL}/sessions/${sessionId}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      }).finally(() => window.clearTimeout(timeout));
      // Completed sessions past the free plan's 90-day window are Pro-only
      // (reachable e.g. from an exercise's history list) — send the user to
      // the upgrade page rather than falling back to a cached copy below.
      if (res.status === 403) {
        const body = await res.json().catch(() => null);
        if (body?.proRequired) {
          navigate("/upgrade", { replace: true });
          return;
        }
      }
      if (!res.ok) throw new Error("Session introuvable");
      const data = await res.json();
      setSession(data);
    } catch (err) {
      console.error(err);
      // No connection — fall back to whatever we last saw for this session
      // (kept up to date with every local change, see below).
      await loadCachedSession();
    } finally {
      setLoading(false);
    }
  };

  const {
    supersetModalFor,
    supersetSelection,
    openSupersetModal,
    closeSupersetModal,
    toggleSupersetSelection,
    confirmSuperset,
  } = useSupersetManager(session, fetchSession);

  const { toast, closingToast, showToast } = useToast();
  const isOnline = useOnlineStatus();
  const sessionPresets = useSessionPresets(
    session,
    fetchSession,
    t("presets.defaultName"),
  );
  const [showPresetPicker, setShowPresetPicker] = useState(false);
  const suggestedPreset = useSuggestedHubPreset(session?.muscleGroup ?? null);

  // Friends' best weight on each exercise of the session, shown on the
  // cards (setting in Settings). Refreshed live when a friend trains.
  const [friendRecords, setFriendRecords] = useState<
    Record<string, FriendRecord[]>
  >({});
  const exerciseIdsKey = session
    ? [...new Set(session.sessionExercises.map((se) => se.exercise.id))]
        .sort()
        .join(",")
    : "";
  const loadFriendRecords = useCallback(() => {
    if (!exerciseIdsKey || !friendsInSessionEnabled()) return;
    const viewerUnit = getWeightUnit();
    cachedJson<{ exerciseId: string; friends: FriendRecord[] }[]>(
      `/friends/records?exerciseIds=${encodeURIComponent(exerciseIdsKey)}`,
      { cacheKey: "friends-records" },
    )
      .then(({ data }) => {
        const byExercise: Record<string, FriendRecord[]> = {};
        for (const entry of data) {
          // Sorted here, in one unit: friends may log in kg or lb.
          byExercise[entry.exerciseId] = [...entry.friends].sort(
            (a, b) =>
              inUnit(b.weight, b.unit, viewerUnit) -
              inUnit(a.weight, a.unit, viewerUnit),
          );
        }
        setFriendRecords(byExercise);
      })
      .catch(() => {});
  }, [exerciseIdsKey]);
  useEffect(() => {
    loadFriendRecords();
  }, [loadFriendRecords]);
  useLiveEvent("profile", (data) => {
    if (data.userId !== currentUserId()) loadFriendRecords();
  });

  // Opened from the presets hub's "start a workout": load that preset into
  // the session once both are known, then forget it (a reload mustn't
  // apply it again).
  const location = useLocation();
  const presetToApply = useRef<string | null>(
    (location.state as { applyPresetId?: string } | null)?.applyPresetId ??
      null,
  );

  const runPresetAction = async (
    action: () => Promise<unknown>,
    doneMessage: string,
  ) => {
    try {
      await action();
      showToast(doneMessage);
    } catch (err) {
      console.error(err);
      showToast(t("presets.saveError"));
    }
  };

  // The ready-made preset suggested in an empty session: added to the
  // user's presets, then loaded into the session like any of theirs.
  const loadSuggestedPreset = (preset: HubPreset) => {
    if (!isOnline || (session && isLocalId(session.id))) {
      showToast(t("offline.needsConnection"));
      return;
    }
    runPresetAction(
      async () =>
        sessionPresets.switchToNew(await addHubPreset(preset, t)),
      t("presets.switched", { name: hubPresetName(preset, t) }),
    );
  };

  useEffect(() => {
    const id = presetToApply.current;
    if (!id || !session || !sessionPresets.loaded || sessionPresets.busy) return;
    presetToApply.current = null;
    navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: null,
    });
    const preset = sessionPresets.presets.find((p) => p.id === id);
    if (!preset || sessionPresets.activePreset?.id === preset.id) return;
    runPresetAction(
      () => sessionPresets.switchTo(preset),
      t("presets.switched", { name: preset.name }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, sessionPresets.loaded, sessionPresets.presets]);

  // Actions that only make sense against the server (they reshape several
  // records at once): explain instead of failing silently when offline.
  const whenOnline = (action: () => void) => () => {
    if (!isOnline) {
      showToast(t("offline.needsConnection"));
      return;
    }
    action();
  };

  const getExerciseDuration = (sessionExerciseId: string) =>
    exerciseDurations[sessionExerciseId] ?? getRestTimerSeconds();

  // The user's own choice for this exercise wins, then the curated type
  // stored on the exercise, then a guess from its name.
  const getLoadingType = (se: SessionExercise): LoadingType =>
    loadingTypeOverrides[se.exercise.id] ??
    (isLoadingType(se.exercise.loadingType)
      ? se.exercise.loadingType
      : inferLoadingType(se.exercise.name));

  // Bodyweight exercises have no weight to enter by default — unless a Pro
  // user explicitly picked a loading type for it (e.g. added weight on
  // dips), which brings the weight input back.
  const getEffectiveTrackingType = (se: SessionExercise): TrackingType => {
    const tracking = getTrackingType(se.exercise);
    if (
      tracking === "REPS" &&
      loadingTypesEnabled &&
      se.exercise.id in loadingTypeOverrides
    ) {
      return "WEIGHT_REPS";
    }
    return tracking;
  };

  // Cardio exercises logged in reps or time (boxing, running, rowing…) let
  // the user pick what their sets log instead: a count, a distance, a
  // time, the pace. null for any other exercise.
  const getCardioMetrics = (se: SessionExercise): CardioMetric[] | null => {
    const groupName = se.exercise.muscleGroup?.name ?? session?.muscleGroup;
    if (groupName !== CARDIO_GROUP) return null;
    const override = cardioMetricOverrides[se.exercise.id];
    if (override) return override;
    return defaultCardioMetrics(se.exercise.name, getTrackingType(se.exercise));
  };

  const getBarWeight = (sessionExerciseId: string) =>
    barWeights[sessionExerciseId] ?? getDefaultBarWeight(getWeightUnit());

  const fetchPersonalRecords = async () => {
    const token = localStorage.getItem("token");
    if (!token) return;

    try {
      const res = await fetch(`${API_URL}/sessions/me/records`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const records: { exerciseId: string; weight: number }[] =
        await res.json();
      const map: Record<string, number> = {};
      for (const r of records) map[r.exerciseId] = r.weight;
      setPersonalRecords(map);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchExercises = async (muscleGroupName: string) => {
    try {
      // Cached: exercises can still be added to a session offline.
      const { data: all } = await cachedJson<AvailableExercise[]>("/exercises");
      setExercises(
        all.filter(
          (e) =>
            e.muscleGroup.name.toLowerCase() === muscleGroupName.toLowerCase(),
        ),
      );
    } catch (err) {
      console.error(err);
    }
  };

  const fetchLastWeights = async () => {
    const token = localStorage.getItem("token");
    if (!token) return;

    try {
      const res = await fetch(
        `${API_URL}/sessions/me?start=2000-01-01T00:00:00.000Z&end=${new Date().toISOString()}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!res.ok) return;
      const sessions: SessionData[] = await res.json();

      const weightMap = new Map<string, number>();
      for (const s of sessions) {
        for (const se of s.sessionExercises) {
          for (const set of se.sets) {
            const current = weightMap.get(se.exercise.id) || 0;
            if (set.weight > current) {
              weightMap.set(se.exercise.id, set.weight);
            }
          }
        }
      }

      setLastWeights(
        Array.from(weightMap.entries()).map(([exerciseId, weight]) => ({
          exerciseId,
          weight,
        })),
      );
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchSession();
    fetchLastWeights();
    fetchTracked();
    fetchPersonalRecords();
    fetchExerciseNotes();
    fetchLoadingTypes();
    fetchCardioMetrics();
  }, [sessionId]);

  // Once every queued offline write has synced, refetch so temporary
  // (offline-created) set ids get replaced by the server's real ones.
  useEffect(() => {
    return onSyncQueueChange((pending) => {
      if (pending === 0) fetchSession();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  useEffect(() => {
    if (!prCelebration) return;
    const timeout = setTimeout(() => setPrCelebration(null), 4000);
    return () => clearTimeout(timeout);
  }, [prCelebration]);

  useEffect(() => {
    if (session) {
      fetchExercises(session.muscleGroup);
    }
  }, [session?.muscleGroup]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  // The cached copy follows what's on screen — offline edits included — so
  // reopening the session (or the app) without signal shows them.
  useEffect(() => {
    if (!session || readOnly) return;
    getOfflineDb()
      .then((db) =>
        db.put("sessionCache", {
          sessionId: session.id,
          data: session,
          cachedAt: Date.now(),
        }),
      )
      .catch(() => {});
  }, [session, readOnly]);

  useLayoutEffect(() => {
    const before = flipRectsRef.current;
    const list = listRef.current;
    if (!before || !list) return;
    flipRectsRef.current = null;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    for (const el of Array.from(list.children)) {
      const old = before.get(el);
      if (!old) continue;
      const dy = old.top - el.getBoundingClientRect().top;
      if (Math.abs(dy) < 1) continue;
      el.animate(
        [{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }],
        { duration: 350, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
    }
  }, [session]);

  const captureListLayout = () => {
    const list = listRef.current;
    if (!list) return;
    flipRectsRef.current = new Map(
      Array.from(list.children).map((el) => [el, el.getBoundingClientRect()]),
    );
  };

  const saveExerciseOrder = async (order: string[]) => {
    try {
      const token = localStorage.getItem("token");
      await fetch(`${API_URL}/session-exercises/reorder`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ order }),
      });
    } catch (err) {
      console.error(err);
      fetchSession();
    }
  };

  const addExercise = async (exerciseId: string) => {
    if (!session) return;
    sessionPresets.syncAdded(exerciseId);
    const tempId = `temp-${crypto.randomUUID()}`;
    const result = await offlineAwareFetch(
      "POST",
      "/session-exercises",
      { sessionId: session.id, exerciseId },
      "Nouvel exercice",
      { localId: tempId },
    );

    if (result.queued) {
      // Offline: show it right away with a temporary id (rewritten in the
      // queue, then replaced on screen, once it syncs).
      const exercise = exercises.find((e) => e.id === exerciseId);
      if (!exercise) return;
      setSession((prev) =>
        prev
          ? {
              ...prev,
              sessionExercises: [
                ...prev.sessionExercises,
                {
                  id: tempId,
                  exercise: {
                    id: exercise.id,
                    name: exercise.name,
                    image: exercise.image,
                    loadingType: exercise.loadingType,
                    trackingType: exercise.trackingType,
                    isCustom: exercise.isCustom,
                    muscleGroup: exercise.muscleGroup,
                  },
                  sets: [],
                  supersetId: null,
                },
              ],
            }
          : prev,
      );
      return;
    }

    if (!result.response.ok) {
      console.error("Erreur ajout exercice");
      return;
    }
    fetchSession();
  };

  const addSet = async (sessionExerciseId: string, sets: SetData[]) => {
    const lastSet = sets.length > 0 ? sets[sets.length - 1] : null;
    const payload = {
      sessionExerciseId,
      weight: lastSet ? lastSet.weight : 0,
      reps: lastSet ? lastSet.reps : 0,
      unit: lastSet ? lastSet.unit : getWeightUnit(),
      ...(lastSet?.durationSeconds
        ? { durationSeconds: lastSet.durationSeconds }
        : {}),
      ...(lastSet?.distance ? { distance: lastSet.distance } : {}),
      ...(lastSet?.floors ? { floors: lastSet.floors } : {}),
      ...(lastSet?.steps ? { steps: lastSet.steps } : {}),
    };

    const tempId = `temp-${crypto.randomUUID()}`;
    const result = await offlineAwareFetch("POST", "/sets", payload, "Nouveau set", {
      localId: tempId,
    });

    if (result.queued) {
      // No connection — insert locally with a temporary id so the set shows
      // up right away; edits to it are queued under that id, which the sync
      // rewrites to the real one once the create goes through.
      const tempSet: SetData = {
        id: tempId,
        ...payload,
        completed: false,
        type: "normal",
      };
      setSession((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          sessionExercises: prev.sessionExercises.map((se) =>
            se.id === sessionExerciseId
              ? { ...se, sets: [...se.sets, tempSet] }
              : se,
          ),
        };
      });
      setShowSetRowTour(true);
      return;
    }

    if (!result.response.ok) {
      console.error("Erreur ajout set");
      return;
    }
    fetchSession();
    setShowSetRowTour(true);
  };

  const generateWarmup = async (
    sessionExerciseId: string,
    workingWeight: number,
    workingReps: number,
    plan: WarmupSetPlan[],
  ) => {
    setWarmupModalFor(null);
    const unit = getWeightUnit();

    try {
      const token = localStorage.getItem("token");
      for (const step of plan) {
        await fetch(`${API_URL}/sets`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            sessionExerciseId,
            weight: step.weight,
            reps: step.reps,
            unit,
            type: "warmup",
          }),
        });
      }
      await fetch(`${API_URL}/sets`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          sessionExerciseId,
          weight: workingWeight,
          reps: workingReps,
          unit,
        }),
      });
      showToast(t("session.warmupGenerated"));
      fetchSession();
    } catch (err) {
      console.error(err);
    }
  };

  const toggleSetCompleted = (set: SetData, se: SessionExercise) => {
    const nextCompleted = !set.completed;
    if (nextCompleted) touchWorkoutActivity();

    setSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        sessionExercises: prev.sessionExercises.map((s) => ({
          ...s,
          sets: s.sets.map((st) =>
            st.id === set.id ? { ...st, completed: nextCompleted } : st,
          ),
        })),
      };
    });

    // Start the timer synchronously (same click) so browsers still treat
    // sound/vibration triggered later as originating from a user gesture.
    // A drop set chains immediately into the next weight with no rest, so
    // it never starts the timer. In a superset, the exercises are chained
    // with no rest in between: only a set of the chain's last exercise (in
    // the order shown) starts the timer — the rest comes after the round.
    if (
      nextCompleted &&
      restTimerEnabled &&
      !editingPast &&
      set.type !== "dropset"
    ) {
      const group = se.supersetId
        ? (session?.sessionExercises.filter(
            (s) => s.supersetId === se.supersetId,
          ) ?? [])
        : [];
      const isLastOfChain = group[group.length - 1]?.id === se.id;

      if (group.length < 2 || isLastOfChain) {
        restTimer.start(getExerciseDuration(se.id));
      }
    }

    // Superset: auto-advance to the next exercise in the rotation.
    if (nextCompleted && se.supersetId && session) {
      const group = session.sessionExercises.filter(
        (s) => s.supersetId === se.supersetId,
      );
      if (group.length > 1) {
        const idx = group.findIndex((g) => g.id === se.id);
        const next = group[(idx + 1) % group.length];
        requestAnimationFrame(() => {
          exerciseRefs.current[next.id]?.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
        });
      }
    }

    // Warm-up sets don't count toward personal records. And the very first
    // time an exercise is ever logged, there's no prior record to beat, so
    // it shouldn't trigger a celebration — only genuine improvements should.
    if (
      nextCompleted &&
      !editingPast &&
      set.type !== "warmup" &&
      set.weight > 0
    ) {
      const hadPreviousRecord = se.exercise.id in personalRecords;
      const previousBest = personalRecords[se.exercise.id] ?? 0;
      if (set.weight > previousBest) {
        setPersonalRecords((prev) => ({
          ...prev,
          [se.exercise.id]: set.weight,
        }));
        if (hadPreviousRecord) {
          setPrCelebration({
            exerciseName: se.exercise.name,
            weight: set.weight,
            unit: getWeightUnit(),
          });
        }
      }
    }

    // A set created offline still has its temporary id: offlineAwareFetch
    // queues this behind its create, which gives it the real id.
    offlineAwareFetch(
      "PATCH",
      `/sets/${set.id}`,
      { completed: nextCompleted },
      "Set complété",
    ).then((result) => {
      // A queued (offline) request keeps the optimistic update above as-is;
      // a real server error reverts it by refetching the true state.
      if (!result.queued && !result.response.ok) {
        fetchSession();
      }
    });
  };

  const updateSet = async (
    setId: string,
    data: {
      weight?: number;
      reps?: number;
      type?: string;
      durationSeconds?: number;
      distance?: number;
      floors?: number;
      steps?: number;
    },
  ) => {
    // Optimistic update first for instant UI feedback
    setSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        sessionExercises: prev.sessionExercises.map((se) => ({
          ...se,
          sets: se.sets.map((s) => (s.id === setId ? { ...s, ...data } : s)),
        })),
      };
    });

    // Not-yet-synced set: queued behind its create (see toggleSetCompleted).
    const result = await offlineAwareFetch(
      "PATCH",
      `/sets/${setId}`,
      data,
      "Modification set",
    );
    if (!result.queued && !result.response.ok) {
      fetchSession();
    }
  };

  const setLocalWeight = (setId: string, weight: number) => {
    setSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        sessionExercises: prev.sessionExercises.map((s) => ({
          ...s,
          sets: s.sets.map((st) =>
            st.id === setId ? { ...st, weight } : st,
          ),
        })),
      };
    });
  };

  const setLocalDuration = (setId: string, durationSeconds: number) => {
    setSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        sessionExercises: prev.sessionExercises.map((s) => ({
          ...s,
          sets: s.sets.map((st) =>
            st.id === setId ? { ...st, durationSeconds } : st,
          ),
        })),
      };
    });
  };

  const setLocalClimb = (setId: string, field: ClimbField, value: number) => {
    setSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        sessionExercises: prev.sessionExercises.map((s) => ({
          ...s,
          sets: s.sets.map((st) =>
            st.id === setId ? { ...st, [field]: value } : st,
          ),
        })),
      };
    });
  };

  const setLocalDistance = (setId: string, distance: number) => {
    setSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        sessionExercises: prev.sessionExercises.map((s) => ({
          ...s,
          sets: s.sets.map((st) =>
            st.id === setId ? { ...st, distance } : st,
          ),
        })),
      };
    });
  };

  const setLocalReps = (setId: string, reps: number) => {
    setSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        sessionExercises: prev.sessionExercises.map((s) => ({
          ...s,
          sets: s.sets.map((st) => (st.id === setId ? { ...st, reps } : st)),
        })),
      };
    });
  };

  const deleteSet = async (setId: string) => {
    // Optimistic removal first, same pattern as updateSet.
    setSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        sessionExercises: prev.sessionExercises.map((se) => ({
          ...se,
          sets: se.sets.filter((s) => s.id !== setId),
        })),
      };
    });

    // A set added offline: the delete is queued behind its create.
    const result = await offlineAwareFetch(
      "DELETE",
      `/sets/${setId}`,
      undefined,
      "Suppression set",
    );
    // Queued: keep the optimistic removal. Otherwise (success or real
    // error), refetch — either to get the server's confirmed state, or to
    // revert the optimistic removal if the delete actually failed.
    if (!result.queued) {
      fetchSession();
    }
  };

  if (loading) {
    return <FullPageSpinner label={t("session.loading")} />;
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-[#faf6f1] flex items-center justify-center">
        <p className="text-red-400">{t("session.notFound")}</p>
      </div>
    );
  }

  const addedIds = session.sessionExercises.map((se) => se.exercise.id);
  const availableExercises = exercises.filter((e) => !addedIds.includes(e.id));

  const groupPopular = POPULAR_EXERCISES_BY_MUSCLE_GROUP[session.muscleGroup] || [];
  const popularSuggestions = availableExercises
    .filter((ex) =>
      groupPopular.some((p) => ex.name.toLowerCase().includes(p.toLowerCase())),
    )
    .slice(0, 5);
  const suggestions =
    popularSuggestions.length > 0
      ? popularSuggestions
      : availableExercises.slice(0, 5);

  const isEmpty = session.sessionExercises.length === 0;

  const formattedDate = new Date(session.date).toLocaleDateString(
    getDateLocale(),
    { weekday: "long", day: "numeric", month: "long" },
  );
  const capitalizedDate =
    formattedDate.charAt(0).toUpperCase() + formattedDate.slice(1);

  const unit = getWeightUnit();

  const sessionTourSteps = [
    {
      title: t("session.tour.back.title"),
      description: t("session.tour.back.desc"),
      selector: "[data-tour='session-back']",
    },
    {
      title: t("session.tour.addExercise.title"),
      description: t("session.tour.addExercise.desc"),
      selector: "[data-tour='session-add-exercise']",
    },
    {
      title: t("session.tour.reorder.title"),
      description: t("session.tour.reorder.desc"),
      selector: "[data-tour='session-edit-toggle']",
    },
    {
      title: t("session.tour.trophy.title"),
      description: t("session.tour.trophy.desc"),
      selector: "[data-tour='session-trophy']",
    },
    {
      title: t("session.tour.more.title"),
      description: t("session.tour.more.desc"),
      selector: "[data-tour='session-more']",
    },
    ...(loadingTypesEnabled
      ? [
          {
            title: t("session.tour.barMode.title"),
            description: t("session.tour.barMode.desc"),
            selector: "[data-tour='session-loading-chip']",
          },
        ]
      : []),
    ...(restTimerEnabled && isPro
      ? [
          {
            title: t("session.tour.rest.title"),
            description: t("session.tour.rest.desc"),
            selector: "[data-tour='session-rest-chip']",
          },
        ]
      : []),
    {
      title: t("session.tour.warmup.title"),
      description: t("session.tour.warmup.desc"),
      selector: "[data-tour='session-warmup']",
    },
    {
      title: t("session.tour.addSet.title"),
      description: t("session.tour.addSet.desc"),
      selector: "[data-tour='session-add-set']",
    },
    {
      title: t("session.tour.finishExercises.title"),
      description: t("session.tour.finishExercises.desc"),
      selector: "[data-tour='session-finish-exercises']",
    },
  ];

  // Contextual mini-tour that explains a set row's own controls, triggered
  // right after the user adds their first set rather than on page load —
  // there's nothing to point at until a set actually exists.
  const setRowTourSteps = [
    {
      title: t("session.setRowTour.weight.title"),
      description: t("session.setRowTour.weight.desc"),
      selector: "[data-tour='session-set-weight']",
    },
    {
      title: t("session.setRowTour.reps.title"),
      description: t("session.setRowTour.reps.desc"),
      selector: "[data-tour='session-set-reps']",
    },
    {
      title: t("session.setRowTour.type.title"),
      description: t("session.setRowTour.type.desc"),
      selector: "[data-tour='session-set-type']",
    },
    {
      title: t("session.setRowTour.check.title"),
      description: t("session.setRowTour.check.desc"),
      selector: "[data-tour='session-set-check']",
    },
    {
      title: t("session.setRowTour.delete.title"),
      description: t("session.setRowTour.delete.desc"),
      selector: "[data-tour='session-set-delete']",
    },
  ];

  return (
    <div className="min-h-screen bg-[#faf6f1] pb-8">
      <div
        className="flex items-center justify-between gap-3 px-page-focus pt-8 pb-6"
        style={{ background: "#191714" }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            data-tour="session-back"
            onClick={() => navigate(-1)}
            className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center active:bg-white/20 transition-colors flex-shrink-0"
          >
            <ChevronLeft size={16} className="text-white" />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl font-black text-white uppercase tracking-wide leading-tight truncate">
              {getMuscleGroupLabel(session.muscleGroup, t)}
            </h1>
            <p className="text-xs font-bold text-white/50 uppercase tracking-widest mt-0.5">
              {capitalizedDate}
            </p>
          </div>
        </div>

        {openedReadOnly && !isEmpty ? (
          <button
            onClick={() => {
              if (editingPast) showToast(t("session.pastSessionUpdated"));
              setEditingPast((v) => !v);
            }}
            className={`flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide px-3.5 py-2 rounded-full transition-colors flex-shrink-0 ${
              editingPast ? "bg-[#c9552c] text-white" : "bg-white/10 text-white"
            }`}
          >
            {editingPast ? <Check size={12} /> : <Pencil size={12} />}
            {editingPast ? t("session.done") : t("session.edit")}
          </button>
        ) : !readOnly && !isEmpty ? (
          <button
            data-tour="session-edit-toggle"
            onClick={() =>
              isPro
                ? whenOnline(() => setIsEditMode((v) => !v))()
                : navigate("/upgrade")
            }
            className={`flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide px-3.5 py-2 rounded-full transition-colors flex-shrink-0 ${
              isEditMode ? "bg-[#c9552c] text-white" : "bg-white/10 text-white"
            }`}
          >
            {!isPro && <Crown size={12} />}
            {isEditMode ? t("session.done") : t("session.edit")}
          </button>
        ) : (
          <span className="text-[10px] font-bold uppercase tracking-wide bg-[#c9552c]/15 text-[#c9552c] px-3 py-1.5 rounded-full flex-shrink-0 whitespace-nowrap">
            {t("session.exerciseCountBadge", {
              count: session.sessionExercises.length,
            })}
          </span>
        )}
      </div>

      <div ref={listRef} className="px-page-focus pt-5 space-y-4">
        {editingPast && (
          <div className="flex items-center gap-3 bg-[#ece7dd] rounded-2xl px-4 py-3 shadow-sm">
            <Pencil size={14} className="text-[#c9552c] flex-shrink-0" />
            <p className="text-xs font-semibold text-gray-700">
              {t("session.editingPastHint")}
            </p>
          </div>
        )}

        {!readOnly && !editingPast && !isEditMode && (
          <button
            data-tour="session-presets"
            onClick={whenOnline(() => setShowPresetPicker(true))}
            disabled={sessionPresets.busy}
            className="w-full bg-[#191714] rounded-full px-5 py-3.5 flex items-center justify-between gap-3 shadow-sm active:scale-[0.99] transition-transform disabled:opacity-60"
          >
            <span className="flex items-center gap-2 min-w-0 text-sm font-bold uppercase tracking-wide text-white">
              {sessionPresets.busy ? (
                <Loader2 size={16} className="animate-spin flex-shrink-0" />
              ) : (
                <Layers size={16} className="flex-shrink-0" />
              )}
              <span className="flex-shrink-0">{t("presets.button")}</span>
              {sessionPresets.activePreset && (
                <span className="truncate normal-case font-semibold text-[#c9552c]">
                  · {sessionPresets.activePreset.name}
                </span>
              )}
            </span>
            <ChevronDown size={18} className="text-white/60 flex-shrink-0" />
          </button>
        )}

        {!readOnly && !editingPast && !isEditMode && (
          <AddExercisePanel
            muscleGroup={session.muscleGroup}
            availableExercises={availableExercises}
            onAdd={addExercise}
          />
        )}

        {isEmpty && (
          <div className="bg-[#ece7dd] border-2 border-dashed border-[#d6d0c1] rounded-3xl p-8 flex flex-col items-center">
            <div className="w-12 h-12 rounded-full bg-white/60 flex items-center justify-center mb-3">
              <Dumbbell size={20} className="text-[#c9552c]" />
            </div>
            <p className="text-sm font-black text-gray-900 uppercase mb-1">
              {t("session.emptyTitle")}
            </p>
            <p className="text-xs text-gray-500 text-center whitespace-pre-line">
              {t("session.emptyDesc")}
            </p>
          </div>
        )}

        {isEditMode && (
          <ExerciseReorderList
            exercises={session.sessionExercises}
            onReorderLive={(next) =>
              setSession((prev) => (prev ? { ...prev, sessionExercises: next } : prev))
            }
            onDrop={saveExerciseOrder}
          />
        )}

        {!isEditMode &&
          session.sessionExercises.map((se, seIndex) => {
            const cardioMetrics = getCardioMetrics(se);
            // A cardio exercise's own picker replaces the loading type.
            const trackingType: TrackingType = cardioMetrics
              ? cardioMetrics.includes("TIME")
                ? "TIME"
                : "REPS"
              : getEffectiveTrackingType(se);
            // No loading type for a timed exercise. A bodyweight one left
            // on its default shows "Bodyweight" on its chip — picking a
            // loading type there brings the weight input back (added
            // weight, assistance…).
            const loadingType: LoadingType | null =
              !loadingTypesEnabled || cardioMetrics
              ? null
              : trackingType === "TIME"
                ? null
                : trackingType === "REPS"
                  ? "BODYWEIGHT"
                  : getLoadingType(se);
            const barWeight = getBarWeight(se.id);
            const delta = deltas.get(se.exercise.id);
            const lastTime = lastTimes.get(se.exercise.id);
            const supersetGroup = se.supersetId
              ? session.sessionExercises.filter(
                  (s) => s.supersetId === se.supersetId,
                )
              : [];
            const supersetColor = se.supersetId
              ? getSupersetColor(se.supersetId)
              : null;
            const supersetPosition = supersetGroup.findIndex(
              (g) => g.id === se.id,
            );

            return (
              <ExerciseCard
                key={se.id}
                se={se}
                friends={readOnly ? undefined : friendRecords[se.exercise.id]}
                seIndex={seIndex}
                totalExercises={session.sessionExercises.length}
                loadingType={loadingType}
                trackingType={trackingType}
                cardioMetrics={cardioMetrics}
                isCardioMetricsOverridden={
                  se.exercise.id in cardioMetricOverrides
                }
                distanceUnit={getDistanceUnit()}
                onSaveCardioMetrics={(metrics) =>
                  saveCardioMetrics(se.exercise.id, metrics)
                }
                onLocalDistanceChange={setLocalDistance}
                onLocalClimbChange={setLocalClimb}
                onCommitClimb={(setId, field, value) =>
                  updateSet(setId, { [field]: value })
                }
                onCommitDistance={(setId, distance) =>
                  updateSet(setId, { distance })
                }
                barWeight={barWeight}
                unit={unit}
                readOnly={readOnly}
                isPro={isPro}
                isLoadingTypeOverridden={
                  se.exercise.id in loadingTypeOverrides
                }
                restTimerEnabled={restTimerEnabled && !editingPast}
                exerciseDuration={getExerciseDuration(se.id)}
                delta={delta}
                lastTime={lastTime}
                isTracked={isTracked(se.exercise.id)}
                note={getNote(se.exercise.id)}
                supersetColor={supersetColor}
                supersetPosition={supersetPosition}
                supersetGroupLength={supersetGroup.length}
                isRemoving={removingId === se.id}
                animationDelay={seIndex * 80}
                cardRef={(el) => {
                  exerciseRefs.current[se.id] = el;
                }}
                onToggleTracked={() => {
                  const wasTracked = isTracked(se.exercise.id);
                  toggleTracked(se.exercise.id);
                  showToast(
                    wasTracked
                      ? t("session.trackedRemoved")
                      : t("session.trackedAdded"),
                  );
                }}
                onOpenNoteModal={() => openNoteModal(se.exercise.id)}
                onOpenSupersetModal={() =>
                  isPro
                    ? whenOnline(() => openSupersetModal(se))()
                    : navigate("/upgrade")
                }
                onRequestDelete={() => setConfirmDelete(se.id)}
                onSelectLoadingType={(type) =>
                  saveLoadingType(se.exercise.id, type)
                }
                onSelectDuration={(seconds) => {
                  setExerciseDurations((prev) => ({
                    ...prev,
                    [se.id]: seconds,
                  }));
                }}
                onSelectBarWeight={(weight) =>
                  setBarWeights((prev) => ({ ...prev, [se.id]: weight }))
                }
                onSelectSetType={(setId, type) => updateSet(setId, { type })}
                onLocalWeightChange={setLocalWeight}
                onCommitWeight={(setId, weight) =>
                  updateSet(setId, { weight })
                }
                onLocalRepsChange={setLocalReps}
                onCommitReps={(setId, reps) => updateSet(setId, { reps })}
                onLocalDurationChange={setLocalDuration}
                onCommitDuration={(setId, durationSeconds) =>
                  updateSet(setId, { durationSeconds })
                }
                onToggleSetCompleted={(set) => toggleSetCompleted(set, se)}
                onDeleteSet={deleteSet}
                onAddSet={() => addSet(se.id, se.sets)}
                onOpenWarmupModal={() =>
                  isPro
                    ? whenOnline(() => setWarmupModalFor(se.id))()
                    : navigate("/upgrade")
                }
              />
            );
          })}

        {!readOnly && !editingPast && !isEmpty && !isEditMode && (
          <button
            data-tour="session-finish-exercises"
            onClick={() => setShowFinishChoice(true)}
            className="w-full bg-[#191714] active:bg-[#191714]/85 text-white font-bold uppercase text-sm tracking-wide py-4 rounded-2xl transition-colors"
          >
            {t("session.finishExercises")}
          </button>
        )}
      </div>

      {isEmpty && !readOnly && !editingPast && suggestedPreset.preset && (
        <PresetSuggestion
          preset={suggestedPreset.preset}
          busy={sessionPresets.busy}
          onLoad={loadSuggestedPreset}
        />
      )}

      {/* Only when there's no preset to suggest (offline, nothing cached). */}
      {isEmpty &&
        suggestions.length > 0 &&
        !readOnly &&
        !editingPast &&
        suggestedPreset.loaded &&
        !suggestedPreset.preset && (
        <ExerciseSuggestions
          muscleGroup={session.muscleGroup}
          suggestions={suggestions}
          lastWeights={lastWeights}
          unit={unit}
          onAdd={addExercise}
        />
      )}

      {showPresetPicker && (
        <PresetPickerSheet
          muscleGroup={session.muscleGroup}
          presets={sessionPresets.presets}
          activePresetId={sessionPresets.activePreset?.id ?? null}
          onSelect={(preset) =>
            runPresetAction(
              () => sessionPresets.switchTo(preset),
              t("presets.switched", { name: preset.name }),
            )
          }
          onCreate={() =>
            runPresetAction(
              () => sessionPresets.startNewPreset(),
              t("presets.created"),
            )
          }
          onRename={sessionPresets.renamePreset}
          onClose={() => setShowPresetPicker(false)}
        />
      )}

      {confirmDelete && (
        <DeleteExerciseModal
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            const removedId = confirmDelete;
            const removedExerciseId = session.sessionExercises.find(
              (se) => se.id === removedId,
            )?.exercise.id;
            if (removedExerciseId) sessionPresets.syncRemoved(removedExerciseId);
            // Sent right away, alongside the slide-out — the card doesn't
            // wait on the network to leave. Queued when offline.
            const request = offlineAwareFetch(
              "DELETE",
              `/session-exercises/${removedId}`,
              undefined,
              "Suppression exercice",
            );
            setConfirmDelete(null);
            setRemovingId(removedId);
            showToast(t("session.exerciseDeleted"));
            const slidOut = new Promise<void>((resolve) =>
              setTimeout(() => {
                // Drop the card locally as soon as it has slid out, so the
                // rest of the page glides up into its place (see the FLIP
                // effect above) instead of jumping once the server answers.
                captureListLayout();
                setSession((prev) =>
                  prev
                    ? {
                        ...prev,
                        sessionExercises: prev.sessionExercises.filter(
                          (se) => se.id !== removedId,
                        ),
                      }
                    : prev,
                );
                setRemovingId(null);
                resolve();
              }, 300),
            );
            // Then sync with the server (superset unlinking, or bringing
            // the exercise back if the delete actually failed) — never
            // before the card is gone, or a fast answer would yank it out
            // mid-slide.
            Promise.all([
              request.catch((err) => console.error(err)),
              slidOut,
            ]).finally(() => fetchSession());
          }}
        />
      )}

      {showFinishChoice && (
        <div className="fixed inset-0 bg-black/30 flex items-center-safe justify-center overflow-y-auto py-6 z-[60] px-6 animate-fade-in">
          <div className="bg-[#faf6f1] rounded-3xl w-full max-w-sm shadow-2xl animate-scale-in overflow-hidden">
            <div
              className="px-6 pt-8 pb-6 text-center"
              style={{ background: "#191714" }}
            >
              <div className="relative w-14 h-14 mx-auto mb-4">
                <div className="absolute inset-0 rounded-full bg-[#3a9e6e] animate-set-check-ring" />
                <div className="relative w-14 h-14 rounded-full bg-[#3a9e6e] flex items-center justify-center animate-set-check-pop">
                  <Check size={26} className="text-white" strokeWidth={3} />
                </div>
              </div>
              <h2 className="text-xl font-black text-white uppercase tracking-wide">
                {t("session.finishChoice.title", {
                  group: getMuscleGroupLabel(session.muscleGroup, t),
                })}
              </h2>
              <p className="text-sm text-white/50 mt-1">
                {t("session.finishChoice.subtitle")}
              </p>
            </div>

            <div className="px-5 pt-5 pb-6 flex flex-col gap-3">
              <button
                onClick={() => {
                  markExercisesFinished(session.id);
                  navigate("/dashboard", {
                    state: {
                      justFinishedGroup: session.muscleGroup,
                      highlightFinishSession: true,
                    },
                  });
                }}
                className="w-full bg-[#3a9e6e] text-white py-3.5 rounded-full font-bold uppercase tracking-wide text-sm transition-colors active:opacity-90 flex items-center justify-center gap-1.5"
              >
                <Check size={16} strokeWidth={3} />
                {t("session.finishChoice.finishSession")}
              </button>
              <button
                onClick={() => {
                  markExercisesFinished(session.id);
                  navigate("/dashboard", {
                    state: { justFinishedGroup: session.muscleGroup },
                  });
                }}
                className="w-full bg-[#191714] text-white py-3.5 rounded-full font-bold uppercase tracking-wide text-sm transition-colors active:opacity-90"
              >
                {t("session.finishChoice.continue")}
              </button>
              <button
                onClick={() => setShowFinishChoice(false)}
                className="w-full text-gray-500 py-2 font-bold uppercase tracking-wide text-xs active:opacity-70"
              >
                {t("session.finishChoice.back")}
              </button>
            </div>
          </div>
        </div>
      )}

      {prCelebration && (
        <PRCelebration
          exerciseName={prCelebration.exerciseName}
          weight={prCelebration.weight}
          unit={prCelebration.unit}
          onClose={() => setPrCelebration(null)}
        />
      )}

      {supersetModalFor && session && (
        <SupersetModal
          exercises={session.sessionExercises}
          supersetModalFor={supersetModalFor}
          supersetSelection={supersetSelection}
          onToggleSelection={toggleSupersetSelection}
          onClose={closeSupersetModal}
          onConfirm={confirmSuperset}
        />
      )}

      {noteModalFor && session && (
        <NoteModal
          exerciseName={
            session.sessionExercises.find((s) => s.exercise.id === noteModalFor)
              ?.exercise.name
          }
          noteDraft={noteDraft}
          onDraftChange={setNoteDraft}
          onClose={closeNoteModal}
          onSave={saveNote}
        />
      )}

      {warmupModalFor && (
        <WarmupModal
          unit={unit}
          loadingType={(() => {
            const se = session.sessionExercises.find(
              (s) => s.id === warmupModalFor,
            );
            return se && loadingTypesEnabled ? getLoadingType(se) : null;
          })()}
          barWeight={getBarWeight(warmupModalFor)}
          onClose={() => setWarmupModalFor(null)}
          onConfirm={(workingWeight, workingReps, plan) =>
            generateWarmup(warmupModalFor, workingWeight, workingReps, plan)
          }
        />
      )}

      {toast && <Toast message={toast} closing={closingToast} />}

      {!openedReadOnly && !isEmpty && (
        <TourOverlay tourKey="session" steps={sessionTourSteps} />
      )}

      {/* Only once the main page tour is done, so the two never overlap. */}
      {!openedReadOnly && showSetRowTour && localStorage.getItem("tour_session") && (
        <TourOverlay tourKey="session-set-row" steps={setRowTourSteps} />
      )}
    </div>
  );
}
