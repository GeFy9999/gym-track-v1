import type { TrackingType } from "./trackingType";

// What a cardio set can log, chosen per exercise in place of the default
// (body weight + count, or a duration):
// - COUNT: a number — reps, punches, jumps… (stored in Set.reps)
// - DISTANCE: km or miles, from the account's unit (Set.distance)
// - TIME: a duration (Set.durationSeconds)
// - PACE: time per km/mile, worked out from distance and time
// - FLOORS, STEPS: floors and steps climbed (Set.floors / Set.steps)
export const CARDIO_METRICS = [
  "COUNT",
  "DISTANCE",
  "TIME",
  "PACE",
  "FLOORS",
  "STEPS",
] as const;

// Set fields of the whole-number counts other than COUNT (Set.reps).
export type ClimbField = "floors" | "steps";
export type CardioMetric = (typeof CARDIO_METRICS)[number];

export const CARDIO_GROUP = "Cardio";

export const isCardioMetric = (v: unknown): v is CardioMetric =>
  CARDIO_METRICS.includes(v as CardioMetric);

// Fixed order, no duplicates; PACE needs both the distance and the time.
export function normalizeCardioMetrics(metrics: CardioMetric[]): CardioMetric[] {
  const chosen = new Set(metrics);
  if (chosen.has("PACE")) {
    chosen.add("DISTANCE");
    chosen.add("TIME");
  }
  return CARDIO_METRICS.filter((m) => chosen.has(m));
}

// What each kind of cardio exercise logs before the user picks anything,
// from its name (English catalog names and French custom ones). First
// match wins, so the specific kinds come before the broad ones: an
// "Elliptical Cross Trainer" isn't a boxing cross, an upper-body
// ergometer has no distance, a running drill is done on the spot.
const DEFAULTS_BY_NAME: [RegExp, CardioMetric[]][] = [
  // Elliptical, bikes: distance and time on the console.
  [/elliptic|elliptique|cycling|\bbike\b|v[ée]lo/, ["DISTANCE", "TIME"]],
  // Upper-body ergometer: arms only, just time.
  [/upper[- ]body ergometer|erg(om[eè]tre)? (à|a) bras/, ["TIME"]],
  // Boxing: punches thrown over a round.
  [/\bjab\b|\bcross\b|uppercut|\bhook\b|crochet|\bdirect\b|box(e|ing)|punch|\bcoups?\b|shadow/, ["TIME", "COUNT"]],
  // Jump rope: jumps over a time.
  [/jump rope|skipping|corde [àa] sauter|double[- ]under/, ["TIME", "COUNT"]],
  // Running drills, on the spot or over a few metres: time.
  [/drill|in place|sur place|short[- ]stride|front[- ]kick run|[ée]ducatif/, ["TIME"]],
  // Running, walking, rowing, ski erg: distance, time and pace.
  [/\brun(ning)?\b|\bjog(ging)?\b|course|treadmill|tapis|\bwalk(ing)?\b|\bmarche\b|rowing|rameur|ergometer|ergom[eè]tre|skierg/, ["DISTANCE", "TIME", "PACE"]],
  // Stair machines: time, floors and steps climbed.
  [/stair|stepmill|step machine|escalier/, ["TIME", "FLOORS", "STEPS"]],
  // Battle ropes: time.
  [/battle rope|corde ondulatoire/, ["TIME"]],
  // Interval moves: as many as possible over a time.
  [/mountain climber|grimpeur|high knees|mont[ée]es? de genoux|quick feet|shuffle|ski steps|bear crawl/, ["TIME", "COUNT"]],
];

// What a cardio exercise logs before the user picks anything; null for one
// loaded with a weight (dumbbell burpees…), which keeps weight × reps.
export function defaultCardioMetrics(
  exerciseName: string,
  trackingType: TrackingType,
): CardioMetric[] | null {
  const name = exerciseName.toLowerCase();
  for (const [pattern, metrics] of DEFAULTS_BY_NAME) {
    if (pattern.test(name)) return metrics;
  }
  if (trackingType === "TIME") return ["TIME"];
  if (trackingType === "REPS") return ["COUNT"];
  return null;
}

// Distances are stored in km and shown in the account's unit (km or mi).
const KM_PER_MI = 1.609344;

export const toDisplayDistance = (km: number, unit: string) =>
  unit === "mi" ? km / KM_PER_MI : km;

export const toStoredDistance = (value: number, unit: string) =>
  unit === "mi" ? value * KM_PER_MI : value;

// Pace in M:SS per km/mile, or null without both a distance and a time.
export function formatPace(
  durationSeconds: number | null | undefined,
  distanceKm: number | null | undefined,
  unit: string,
): string | null {
  if (!durationSeconds || !distanceKm || distanceKm <= 0) return null;
  const perUnit = Math.round(
    durationSeconds / toDisplayDistance(distanceKm, unit),
  );
  const minutes = Math.floor(perUnit / 60);
  const seconds = perUnit % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

// A stored distance (km) in the given unit: up to two decimals, no
// trailing zeros.
export const formatDistance = (km: number, unit: string) =>
  String(Math.round(toDisplayDistance(km, unit) * 100) / 100);
