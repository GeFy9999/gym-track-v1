// Ready-made presets shown in the app's presets hub, one per muscle group
// and training goal, built from the most common exercises of each group.
// Exercises are listed by ExerciseDB id (Exercise.exerciseDbId), which —
// unlike the row ids — is the same on every database the catalog is
// imported into. An id missing from the catalog is just skipped.
//
// Names and descriptions are translated by the app (presetsHub.* keys) from
// `muscleGroup` and `goal`; the key is stable and stored on the presets
// users add (ExercisePreset.sourceKey), so never rename one.

export type PresetGoal =
  | "hypertrophy"
  | "strength"
  | "endurance"
  // Cardio only.
  | "hiit"
  | "conditioning";

export type PresetScheme = { sets: number; reps: string; restSeconds: number };

export type CatalogPreset = {
  key: string;
  muscleGroup: string;
  goal: PresetGoal;
  exerciseDbIds: string[];
  // Overrides the goal's usual scheme (cardio is done for a time, not reps).
  scheme?: PresetScheme;
};

// Suggested scheme for each goal, shown on the cards. "reps" is free text:
// a rep range, or a duration for cardio.
export const GOAL_SCHEMES: Record<PresetGoal, PresetScheme> = {
  hypertrophy: { sets: 4, reps: "8-12", restSeconds: 90 },
  strength: { sets: 5, reps: "3-5", restSeconds: 180 },
  endurance: { sets: 3, reps: "15-20", restSeconds: 45 },
  hiit: { sets: 8, reps: "30 s", restSeconds: 30 },
  conditioning: { sets: 4, reps: "3 min", restSeconds: 60 },
};

const preset = (
  key: string,
  muscleGroup: string,
  goal: PresetGoal,
  exerciseDbIds: string[],
  scheme?: PresetScheme,
): CatalogPreset => ({
  key,
  muscleGroup,
  goal,
  exerciseDbIds,
  ...(scheme ? { scheme } : {}),
});

export const PRESET_CATALOG: CatalogPreset[] = [
  // Chest
  preset("chest-hypertrophy", "Chest", "hypertrophy", [
    "0025", // Barbell Bench Press
    "0314", // Dumbbell Incline Bench Press
    "0577", // Seated Machine Chest Press
    "0596", // Seated Machine Chest Fly
    "1270", // Upward Cable Crossover
    "0251", // Chest Dip
  ]),
  preset("chest-strength", "Chest", "strength", [
    "0025", // Barbell Bench Press
    "0047", // Barbell Incline Bench Press
    "0289", // Dumbbell Bench Press
    "0033", // Barbell Decline Bench Press
    "0251", // Chest Dip
  ]),
  preset("chest-endurance", "Chest", "endurance", [
    "0662", // Push-Up
    "0289", // Dumbbell Bench Press
    "0308", // Dumbbell Fly
    "1269", // Upright Cable Crossover
    "0577", // Seated Machine Chest Press
  ]),

  // Back
  preset("back-hypertrophy", "Dos", "hypertrophy", [
    "0198", // Wide-Grip Cable Lat Pulldown
    "0861", // Seated Cable Row With V-Handle
    "0027", // Barbell Bent-Over Row
    "0293", // Dumbbell Bent Over Row
    "0606", // Chest-Supported T-Bar Row
    "0237", // Straight-Arm Cable Rope Pulldown
  ]),
  preset("back-strength", "Dos", "strength", [
    "0032", // Barbell Deadlift
    "0841", // Weighted Pull-Up
    "0027", // Barbell Bent-Over Row
    "0606", // Chest-Supported T-Bar Row
    "0818", // Neutral-Grip Lat Pulldown
  ]),
  preset("back-endurance", "Dos", "endurance", [
    "0652", // Overhand Pull-Up
    "2300", // Bent-Knee Inverted Row
    "0150", // Cable Wide-Grip Lat Pulldown
    "0218", // Wide-Grip Seated Cable Row
    "0489", // 45-Degree Back Extension
  ]),

  // Legs
  preset("legs-hypertrophy", "Legs", "hypertrophy", [
    "1436", // Barbell High-Bar Back Squat
    "0739", // 45-Degree Sled Leg Press
    "0085", // Barbell Romanian Deadlift
    "0585", // Seated Machine Leg Extension
    "0586", // Lying Machine Leg Curl
    "0111", // Barbell Standing Calf Raise
  ]),
  preset("legs-strength", "Legs", "strength", [
    "1435", // Barbell Low-Bar Back Squat
    "0811", // Trap Bar Deadlift
    "0029", // Barbell Clean-Grip Front Squat
    "0058", // Barbell Hip Thrust
    "0743", // Hack Squat
  ]),
  preset("legs-endurance", "Legs", "endurance", [
    "1460", // Bodyweight Walking Lunge
    "1760", // Dumbbell Goblet Squat
    "0431", // Dumbbell Step-Up
    "0549", // Two-Hand Kettlebell Swing
    "0599", // Seated Machine Leg Curl
    "1373", // Bodyweight Standing Calf Raise
  ]),

  // Shoulders
  preset("shoulders-hypertrophy", "Épaules", "hypertrophy", [
    "0426", // Dumbbell Standing Overhead Press
    "0334", // Dumbbell Lateral Raise
    "0178", // Dual-Cable Lateral Raise
    "0310", // Dumbbell Front Raise
    "0378", // Dumbbell Seated Bent-Over Rear-Delt Raise
    "0203", // Cable Rope Face Pull
  ]),
  preset("shoulders-strength", "Épaules", "strength", [
    "0091", // Seated Barbell Overhead Press
    "0774", // Smith Standing Overhead Press
    "2137", // Dumbbell Seated Arnold Press With Back Support
    "0123", // Barbell Wide-Grip Upright Row
  ]),
  preset("shoulders-endurance", "Épaules", "endurance", [
    "0587", // Plate-Loaded Seated Shoulder Press
    "0334", // Dumbbell Lateral Raise
    "0584", // Seated Machine Lateral Raise
    "0246", // Cable Upright Row
    "0203", // Cable Rope Face Pull
  ]),

  // Biceps
  preset("biceps-hypertrophy", "Biceps", "hypertrophy", [
    "0031", // Barbell Curl
    "0315", // Dumbbell Incline Biceps Curl
    "0313", // Dumbbell Alternating Hammer Curl
    "1614", // Machine Preacher Curl
    "0868", // Standing Cable Curl
  ]),
  preset("biceps-strength", "Biceps", "strength", [
    "0031", // Barbell Curl
    "0447", // EZ-Bar Standing Curl
    "0070", // Barbell Preacher Curl
    "0312", // Dumbbell Simultaneous Hammer Curl
  ]),
  preset("biceps-endurance", "Biceps", "endurance", [
    "0868", // Standing Cable Curl
    "0165", // Cable Rope Hammer Curl
    "0297", // Dumbbell Concentration Curl
    "0318", // Dumbbell Alternating Incline Curl
  ]),

  // Triceps
  preset("triceps-hypertrophy", "Triceps", "hypertrophy", [
    "0200", // Cable Rope Triceps Pushdown
    "0060", // Barbell Skull Crusher
    "1722", // Leaning Cable Overhead Triceps Extension
    "0389", // Dumbbell Seated Overhead Triceps Extension
    "1741", // Dumbbell Bent-Over Kickback
  ]),
  preset("triceps-strength", "Triceps", "strength", [
    "0030", // Barbell Close-Grip Bench Press
    "1755", // Weighted Parallel-Bar Triceps Dip
    "0052", // Barbell JM Press
    "0060", // Barbell Skull Crusher
  ]),
  preset("triceps-endurance", "Triceps", "endurance", [
    "0201", // Cable Bar Triceps Pushdown
    "1399", // Bench Dip With Legs Extended
    "0283", // Diamond Push-Up
    "0860", // Single-Arm Cable Triceps Kickback
  ]),

  // Traps
  preset("traps-hypertrophy", "Trapèze", "hypertrophy", [
    "0095", // Barbell Shrug
    "0406", // Dumbbell Shrug
    "0220", // Cable Shrug
    "0304", // Dumbbell Chest-Supported Incline Shrug
  ]),
  preset("traps-strength", "Trapèze", "strength", [
    "0095", // Barbell Shrug
    "0604", // Standing Lever Shrug
    "0767", // Smith Shrug
  ]),
  preset("traps-endurance", "Trapèze", "endurance", [
    "0406", // Dumbbell Shrug
    "0220", // Cable Shrug
    "0548", // Kettlebell Sumo High Pull
    "0688", // Scapular Pull-Up
  ]),

  // Forearms
  preset("forearms-hypertrophy", "Avant-bras", "hypertrophy", [
    "0125", // Seated Barbell Wrist Curl
    "0385", // Dumbbell Seated Reverse Wrist Curl
    "0247", // Seated Cable Wrist Curl
    "0859", // Standing Wrist Roller
  ]),
  preset("forearms-strength", "Avant-bras", "strength", [
    "0125", // Seated Barbell Wrist Curl
    "0210", // Seated Cable Reverse Wrist Curl
    "0455", // Barbell Seated Finger Curl
    "0854", // Single-Hand Weight Plate Pinch Hold
  ]),
  preset("forearms-endurance", "Avant-bras", "endurance", [
    "0401", // Dumbbell Seated Wrist Curl
    "0385", // Dumbbell Seated Reverse Wrist Curl
    "0859", // Standing Wrist Roller
    "2288", // Seated Machine Grip Squeeze
  ]),

  // Abs
  preset("abs-hypertrophy", "Abdominaux", "hypertrophy", [
    "0212", // Seated Cable Crunch
    "0472", // Hanging Bent-Knee Raise
    "0857", // Kneeling Ab Wheel Rollout
    "0277", // Decline Crunch
    "0846", // Weighted Russian Twist With Feet Anchored
  ]),
  preset("abs-strength", "Abdominaux", "strength", [
    "0475", // Hanging Straight Leg Raise
    "0175", // Kneeling Cable Crunch
    "0282", // Decline Sit-Up
    "2135", // Weighted Forearm Plank
  ]),
  preset("abs-endurance", "Abdominaux", "endurance", [
    "0003", // Bicycle Crunch
    "0872", // Reverse Crunch
    "3699", // Plank Shoulder Tap
    "2466", // Cross-Body Mountain Climber
    "0687", // Feet-Supported Russian Twist
  ]),

  // Cardio
  preset(
    "cardio-endurance",
    "Cardio",
    "endurance",
    [
      "0684", // Treadmill Running
      "3666", // Incline Treadmill Walking
      "0798", // Upright Stationary Cycling
      "2141", // Elliptical Cross Trainer
      "2311", // Stepmill Stair Climbing
    ],
    { sets: 1, reps: "20-30 min", restSeconds: 0 },
  ),
  preset("cardio-hiit", "Cardio", "hiit", [
    "2331", // Air Bike
    "2612", // Two-Foot Jump Rope
    "1160", // Burpee Without Push-Up
    "0630", // Mountain Climber
    "0128", // Battle Rope Alternating Waves
    "3223", // Star Jump
  ]),
  preset("cardio-conditioning", "Cardio", "conditioning", [
    "2142", // Ski Ergometer
    "2139", // Seated Upper-Body Ergometer
    "2138", // Seated Indoor Cycling
    "2140", // Lateral Wave Elliptical Trainer
    "3885", // Double-Under Jump Rope
  ]),
];

export const findCatalogPreset = (key: string) =>
  PRESET_CATALOG.find((p) => p.key === key);
