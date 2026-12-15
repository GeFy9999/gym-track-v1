import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Trophy } from "lucide-react";
import { getWeightUnit } from "../../utils/units";
import RecordCard from "../profile/RecordCard";
import ExpandableCardGrid from "./ExpandableCardGrid";
import { API_URL } from "../../lib/api";

type TrackedExercise = { id: string; exerciseId: string };
type RecordEntry = {
  name: string;
  weight: number;
  exerciseId: string;
  muscleGroup?: string;
};
type ProgressPoint = { week: string; oneRepMax: number };
type ExerciseOneRM = {
  exerciseId: string;
  name: string;
  muscleGroup?: string;
  points: ProgressPoint[];
};

// Fixed made-up numbers shown to non-Pro users instead of their real 1RM
// progress — a CSS blur alone would still let the real values underneath be
// read (devtools, squinting), defeating the gate.
function buildDemoData(translate: (key: string) => string): ExerciseOneRM[] {
  const today = Date.now();
  const week = 7 * 24 * 60 * 60 * 1000;
  const points = (base: number, step: number): ProgressPoint[] =>
    [4, 3, 2, 1, 0].map((weeksAgo, i) => ({
      week: new Date(today - weeksAgo * week).toISOString(),
      oneRepMax: base + i * step,
    }));

  return [
    { exerciseId: "demo-1", name: translate("common.exercise"), points: points(225, 6) },
    { exerciseId: "demo-2", name: translate("common.exercise"), points: points(145, 4) },
  ];
}

export default function EstimatedOneRepMax({ isPro }: { isPro: boolean }) {
  const { t: translate } = useTranslation();
  const navigate = useNavigate();
  const [data, setData] = useState<ExerciseOneRM[]>([]);
  const [loading, setLoading] = useState(isPro);

  useEffect(() => {
    if (!isPro) return;

    const fetchData = async () => {
      const token = localStorage.getItem("token");
      if (!token) {
        setLoading(false);
        return;
      }

      try {
        const [trRes, recRes] = await Promise.all([
          fetch(`${API_URL}/tracked-exercises`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch(`${API_URL}/sessions/me/records`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ]);

        if (!trRes.ok || !recRes.ok) {
          setLoading(false);
          return;
        }

        const tracked: TrackedExercise[] = await trRes.json();
        const records: RecordEntry[] = await recRes.json();
        const byId = new Map(records.map((r) => [r.exerciseId, r]));

        const results = await Promise.all(
          tracked.map(async (t) => {
            const res = await fetch(
              `${API_URL}/sessions/me/progress/${t.exerciseId}`,
              { headers: { Authorization: `Bearer ${token}` } },
            );
            const points: ProgressPoint[] = res.ok ? await res.json() : [];
            return {
              exerciseId: t.exerciseId,
              name: byId.get(t.exerciseId)?.name ?? translate("common.exercise"),
              muscleGroup: byId.get(t.exerciseId)?.muscleGroup,
              points,
            };
          }),
        );

        setData(results);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [isPro]);

  const withData = isPro
    ? data.filter((ex) => ex.points.length > 0)
    : buildDemoData(translate);

  if (!isPro) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {withData.map((ex) => (
          <OneRepMaxCard key={ex.exerciseId} exercise={ex} demo />
        ))}
      </div>
    );
  }

  if (loading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 animate-pulse">
        {[1, 2].map((i) => (
          <div key={i} className="aspect-square bg-[#ece7dd] rounded-[20px] shadow-sm" />
        ))}
      </div>
    );
  }

  if (withData.length === 0) {
    return (
      <div className="border-2 border-dashed border-gray-300 rounded-3xl p-7 text-center">
        <Trophy size={26} strokeWidth={2} className="text-[#c9552c] mx-auto mb-3" />
        <p className="text-sm text-gray-500 leading-relaxed">
          {translate("stats.oneRepMaxEmpty")}
        </p>
      </div>
    );
  }

  return (
    <ExpandableCardGrid>
      {withData.map((ex) => (
        <OneRepMaxCard
          key={ex.exerciseId}
          exercise={ex}
          // The full 1RM chart lives on the exercise's detail page.
          onClick={() => navigate(`/exercise/${ex.exerciseId}`)}
        />
      ))}
    </ExpandableCardGrid>
  );
}

// Current estimated 1RM, with its change since the first week as a pill,
// on the same GIF card as the records. No chart here: the exercise's
// detail page (where the card leads) has the full one.
function OneRepMaxCard({
  exercise,
  onClick,
  demo = false,
}: {
  exercise: ExerciseOneRM;
  onClick?: () => void;
  demo?: boolean;
}) {
  const unit = getWeightUnit();
  const { points } = exercise;
  const current = points[points.length - 1].oneRepMax;
  const diff = Math.round((current - points[0].oneRepMax) * 10) / 10;
  const arrow = diff > 0 ? "\u2191" : diff < 0 ? "\u2193" : "\u2013";

  return (
    <RecordCard
      record={{
        exerciseId: exercise.exerciseId,
        name: exercise.name,
        muscleGroup: exercise.muscleGroup,
        weight: Math.round(current),
      }}
      unit={unit}
      compact
      media={!demo}
      onClick={onClick}
      badge={
        points.length >= 2 ? `${arrow} ${Math.abs(diff)} ${unit}` : undefined
      }
    />
  );
}
