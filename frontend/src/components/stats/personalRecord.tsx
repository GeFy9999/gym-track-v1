import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getWeightUnit } from "../../utils/units";
import RecordCard from "../profile/RecordCard";
import ExpandableCardGrid from "./ExpandableCardGrid";
import { API_URL } from "../../lib/api";
import { getPageCache, setPageCache } from "../../lib/pageCache";

type Record = {
  name: string;
  weight: number;
  exerciseId: string;
  muscleGroup?: string;
};

export default function PersonalRecordCards() {
  const navigate = useNavigate();
  const [records, setRecords] = useState<Record[]>(
    () => getPageCache<Record[]>("trackedRecords") ?? [],
  );
  const [loading, setLoading] = useState(
    () => getPageCache("trackedRecords") === undefined,
  );

  useEffect(() => {
    const fetchRecords = async () => {
      const token = localStorage.getItem("token");
      if (!token) {
        setLoading(false);
        return;
      }

      const [recRes, trRes] = await Promise.all([
        fetch(`${API_URL}/sessions/me/records`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/tracked-exercises`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (recRes.ok && trRes.ok) {
        const allRecords = await recRes.json();
        const tracked = await trRes.json();
        const trackedIds = tracked.map(
          (t: { exerciseId: string }) => t.exerciseId,
        );

        const trackedRecords = allRecords.filter((r: Record) =>
          trackedIds.includes(r.exerciseId),
        );
        setPageCache("trackedRecords", trackedRecords);
        setRecords(trackedRecords);
      }
      setLoading(false);
    };
    fetchRecords();
  }, []);

  if (loading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 animate-pulse">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="aspect-square bg-[#ece7dd] rounded-[20px] shadow-sm" />
        ))}
      </div>
    );
  }

  if (records.length === 0) {
    const placeholders = ["Bench Press", "Squat", "Deadlift", "Rowing"];
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {placeholders.map((name) => (
          <div
            key={name}
            className="aspect-square bg-[#ece7dd] rounded-[20px] p-3 shadow-sm flex flex-col justify-end"
          >
            <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">
              {name}
            </p>
            <div className="flex items-baseline gap-1.5">
              <div className="h-2.5 w-14 rounded-full bg-gray-400/40" />
              <span className="text-xs font-bold text-gray-400 uppercase">
                {getWeightUnit()}
              </span>
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <ExpandableCardGrid>
      {records.map((r) => (
        // Opens the exercise's detail page (history, records by reps, charts).
        <RecordCard
          key={r.exerciseId}
          compact
          record={{ ...r, weight: Math.round(r.weight) }}
          unit={getWeightUnit()}
          onClick={() => navigate(`/exercise/${r.exerciseId}`)}
        />
      ))}
    </ExpandableCardGrid>
  );
}
