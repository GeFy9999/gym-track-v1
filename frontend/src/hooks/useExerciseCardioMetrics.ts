import { useState } from "react";
import { API_URL } from "../lib/api";
import {
  isCardioMetric,
  normalizeCardioMetrics,
  type CardioMetric,
} from "../utils/cardioMetrics";

// The user's own per-exercise choice of what a cardio set logs
// (exerciseId → metrics), replacing the exercise's default inputs.
export function useExerciseCardioMetrics() {
  const [overrides, setOverrides] = useState<Record<string, CardioMetric[]>>({});

  const fetchCardioMetrics = async () => {
    const token = localStorage.getItem("token");
    if (!token) return;

    try {
      const res = await fetch(`${API_URL}/exercise-cardio-metrics`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const rows: { exerciseId: string; metrics: unknown[] }[] = await res.json();
      const next: Record<string, CardioMetric[]> = {};
      for (const row of rows) {
        const metrics = row.metrics.filter(isCardioMetric);
        if (metrics.length > 0) next[row.exerciseId] = metrics;
      }
      setOverrides(next);
    } catch (err) {
      console.error(err);
    }
  };

  // null resets the exercise back to its default inputs.
  const saveCardioMetrics = async (
    exerciseId: string,
    metrics: CardioMetric[] | null,
  ) => {
    const token = localStorage.getItem("token");
    if (!token) return;

    const normalized = metrics ? normalizeCardioMetrics(metrics) : null;
    const previous = overrides;
    setOverrides((prev) => {
      const next = { ...prev };
      if (normalized && normalized.length > 0) next[exerciseId] = normalized;
      else delete next[exerciseId];
      return next;
    });

    try {
      const res = await fetch(`${API_URL}/exercise-cardio-metrics`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ exerciseId, metrics: normalized }),
      });
      if (!res.ok) throw new Error("Échec de l'enregistrement");
    } catch (err) {
      console.error(err);
      setOverrides(previous);
    }
  };

  return {
    cardioMetricOverrides: overrides,
    fetchCardioMetrics,
    saveCardioMetrics,
  };
}
