import type { TFunction } from "i18next";
import { API_URL } from "./api";
import { cachedJson } from "./cachedFetch";
import { getMuscleGroupLabel } from "../utils/muscleGroupLabel";
import type {
  ExercisePreset,
  PresetExercise,
} from "../hooks/useExercisePresets";

// The ready-made presets of the presets hub (backend services/
// presetCatalog.ts): shown on the Presets page, and one of them suggested
// in an empty session.

export type Goal =
  | "hypertrophy"
  | "strength"
  | "endurance"
  | "hiit"
  | "conditioning";

export type HubPreset = {
  key: string;
  muscleGroup: string;
  goal: Goal;
  sets: number;
  // A rep range, or a duration for cardio.
  reps: string;
  restSeconds: number;
  exercises: PresetExercise[];
  // The user's own copy, once added to their presets.
  addedPresetId: string | null;
};

export const GOALS: Goal[] = [
  "hypertrophy",
  "strength",
  "endurance",
  "hiit",
  "conditioning",
];

// One color per goal, the same in both themes (set inline, so the dark
// theme's remapping leaves them alone).
export const GOAL_COLORS: Record<Goal, string> = {
  hypertrophy: "#c9552c",
  strength: "#191714",
  endurance: "#3a9e6e",
  hiit: "#2f5d8a",
  conditioning: "#6b4c9a",
};

export const formatRest = (seconds: number) =>
  seconds === 0
    ? "—"
    : seconds >= 60
      ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
      : `${seconds} s`;

// "4 × 8-12", or just "20-30 min" for a single block.
export const formatScheme = (p: HubPreset) =>
  p.sets > 1 ? `${p.sets} × ${p.reps}` : p.reps;

// The name a preset gets in the user's own presets once added, in their
// language: "Pectoraux Hypertrophie".
export const hubPresetName = (p: HubPreset, t: TFunction) =>
  `${getMuscleGroupLabel(p.muscleGroup, t)} ${t(`presetsHub.goals.${p.goal}`)}`;

export const fetchHubPresets = async () =>
  (await cachedJson<HubPreset[]>("/preset-hub")).data;

const hubRequest = (method: "POST" | "DELETE", key: string, body?: object) =>
  fetch(`${API_URL}/preset-hub/${encodeURIComponent(key)}`, {
    method,
    headers: {
      Authorization: `Bearer ${localStorage.getItem("token")}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

// Adds a copy to the user's presets (or returns the copy already added).
export async function addHubPreset(
  p: HubPreset,
  t: TFunction,
): Promise<ExercisePreset> {
  const res = await hubRequest("POST", p.key, { name: hubPresetName(p, t) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function removeHubPreset(p: HubPreset) {
  const res = await hubRequest("DELETE", p.key);
  // Already gone is fine.
  if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`);
}
