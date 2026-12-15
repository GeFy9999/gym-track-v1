// Cut-out illustration of each muscle group (frontend/public), keyed by
// MuscleGroup.name and the spelling variants seen in old sessions.
const MUSCLE_GROUP_IMAGES: Record<string, string> = {
  Abdominaux: "/imgAbs-Photoroom.webp",
  "Avant-bras": "/imgAvantBras-Photoroom.webp",
  Biceps: "/imgBiceps-Photoroom.webp",
  Dos: "/imgDos-Photoroom.webp",
  Épaules: "/imgEpaules-Photoroom.webp",
  Epaules: "/imgEpaules-Photoroom.webp",
  Legs: "/imgLegs-Photoroom.webp",
  Chest: "/imgPec3.webp",
  Pectoraux: "/imgPec3.webp",
  Trapèze: "/imgTrapeze-Photoroom.webp",
  Trapeze: "/imgTrapeze-Photoroom.webp",
  Triceps: "/imgTriceps-Photoroom.webp",
};

export function getMuscleGroupImage(name: string): string | null {
  return MUSCLE_GROUP_IMAGES[name] ?? null;
}

// Cardio isn't a muscle: shown with an icon instead of an illustration.
export const CARDIO_GROUP = "Cardio";
