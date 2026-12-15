import i18n from "../i18n";
import { formatDuration, getDistanceUnit } from "./units";
import { formatDistance } from "./cardioMetrics";

// What a set of an exercise records, which decides the set inputs:
// - WEIGHT_REPS: weight × reps (the default)
// - REPS: bodyweight, reps only — no weight to enter
// - TIME: a duration (treadmill, bike, stairs, running…), no weight or reps
export type TrackingType = "WEIGHT_REPS" | "REPS" | "TIME";

const test = (name: string, pattern: RegExp) => pattern.test(name);

// Custom exercises have no catalog value (Exercise.trackingType), so their
// name is the only hint — English and French words. Built-in exercises are
// classified from the ExerciseDB catalog server-side and never guessed.
export function inferTrackingType(exerciseName: string): TrackingType {
  const name = exerciseName.toLowerCase();

  if (
    test(
      name,
      /treadmill|tapis|bike|v[ée]lo|cycling|elliptic|stair|escalier|stepmill|rowing machine|rameur|ergometer|ergom[eè]tre|skierg|\brun(ning)?\b|course|jogging|\bwalk(ing)?\b|marche|jump rope|corde [àa] sauter/,
    )
  ) {
    return "TIME";
  }

  // Static holds — plank / "planche", wall sit / "chaise", L-sit, dead
  // hang… — but not their moving variants (shoulder taps, hip lifts…).
  if (
    !test(name, /weighted|lest[ée]/) &&
    test(
      name,
      /plank|planche|gainage|wall sit|chaise|\bhold\b|maintien|\bhang\b|suspension|l-sit|hollow|isom[ée]tri/,
    ) &&
    !test(
      name,
      /pike|rotation|jack|tap|touch|raise|lift|push[- ]?up|pompe|march|alternat|extension|bend|mont[ée]e|lev[ée]e/,
    )
  ) {
    return "TIME";
  }

  if (
    !test(name, /weighted|lest[ée]/) &&
    test(
      name,
      /push[- ]?up|pull[- ]?up|chin[- ]?up|\bdips?\b|crunch|sit[- ]?up|burpee|muscle[- ]?up|leg raise|knee raise|air squat|pompe|traction|abdo/,
    )
  ) {
    return "REPS";
  }

  return "WEIGHT_REPS";
}

export function getTrackingType(exercise: {
  name: string;
  trackingType?: string | null;
  isCustom?: boolean;
}): TrackingType {
  if (exercise.trackingType === "REPS" || exercise.trackingType === "TIME") {
    return exercise.trackingType;
  }
  return exercise.isCustom ? inferTrackingType(exercise.name) : "WEIGHT_REPS";
}

/**
 * One set in a few characters, whatever the exercise records: "5 km ·
 * 25:00" for a cardio distance, "12:30" for a timed set, "12 reps" for
 * bodyweight, "100 kg × 8" otherwise.
 */
export function formatSetValue(
  set: {
    weight: number;
    reps: number;
    unit: string;
    durationSeconds?: number | null;
    distance?: number | null;
    floors?: number | null;
    steps?: number | null;
  },
): string {
  if ((set.distance ?? 0) > 0) {
    const unit = getDistanceUnit();
    const distance = `${formatDistance(set.distance!, unit)} ${unit}`;
    return (set.durationSeconds ?? 0) > 0
      ? `${distance} · ${formatDuration(set.durationSeconds!)}`
      : distance;
  }
  const climb = formatClimb(set);
  if (climb) {
    return (set.durationSeconds ?? 0) > 0
      ? `${climb} · ${formatDuration(set.durationSeconds!)}`
      : climb;
  }
  if ((set.durationSeconds ?? 0) > 0) return formatDuration(set.durationSeconds!);
  if (set.weight <= 0) return `${set.reps} reps`;
  return `${set.weight} ${set.unit} × ${set.reps}`;
}

/** Floors and steps climbed on a stair machine: "40 étages · 600 marches". */
export function formatClimb(set: {
  floors?: number | null;
  steps?: number | null;
}): string {
  const parts: string[] = [];
  if ((set.floors ?? 0) > 0) {
    parts.push(i18n.t("session.cardio.floorsValue", { count: set.floors! }));
  }
  if ((set.steps ?? 0) > 0) {
    parts.push(i18n.t("session.cardio.stepsValue", { count: set.steps! }));
  }
  return parts.join(" · ");
}

/** Whether a set holds anything worth counting (summaries, history…). */
export const hasSetData = (s: {
  weight: number;
  reps: number;
  durationSeconds?: number | null;
  distance?: number | null;
  floors?: number | null;
  steps?: number | null;
}) =>
  s.weight > 0 ||
  s.reps > 0 ||
  (s.durationSeconds ?? 0) > 0 ||
  (s.distance ?? 0) > 0 ||
  (s.floors ?? 0) > 0 ||
  (s.steps ?? 0) > 0;
