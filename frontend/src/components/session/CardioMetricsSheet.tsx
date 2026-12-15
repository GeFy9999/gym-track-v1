import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import {
  CARDIO_METRICS,
  normalizeCardioMetrics,
  type CardioMetric,
} from "../../utils/cardioMetrics";
import BottomSheet from "../BottomSheet";

type Props = {
  exerciseName: string;
  current: CardioMetric[];
  isOverridden: boolean;
  // Distance unit of the account ("km" / "mi"), shown in the options.
  distanceUnit: string;
  onSave: (metrics: CardioMetric[] | null) => void;
  onClose: () => void;
};

// Picks what a cardio exercise's sets log — any mix of a count (punches,
// jumps…), a distance, a time and the pace (from distance and time).
export default function CardioMetricsSheet({
  exerciseName,
  current,
  isOverridden,
  distanceUnit,
  onSave,
  onClose,
}: Props) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<CardioMetric[]>(current);

  const toggle = (metric: CardioMetric) => {
    setSelected((prev) => {
      if (!prev.includes(metric)) return normalizeCardioMetrics([...prev, metric]);
      let next = prev.filter((m) => m !== metric);
      // No pace without both the distance and the time.
      if (metric === "DISTANCE" || metric === "TIME") {
        next = next.filter((m) => m !== "PACE");
      }
      // Something has to be logged.
      return next.length > 0 ? next : prev;
    });
  };

  return (
    <BottomSheet
      title={t("session.cardio.menuTitle")}
      subtitle={exerciseName}
      onClose={onClose}
    >
      {(close) => (
        <>
          <div className="space-y-1">
            {CARDIO_METRICS.map((metric) => {
              const isOn = selected.includes(metric);
              return (
                <button
                  key={metric}
                  onClick={() => toggle(metric)}
                  className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-left transition-colors ${
                    isOn ? "bg-[#c9552c]/10" : "active:bg-gray-50"
                  }`}
                >
                  <span>
                    <span
                      className={`block text-sm font-semibold ${
                        isOn ? "text-[#c9552c]" : "text-gray-800"
                      }`}
                    >
                      {t(`session.cardio.${metric}`, { unit: distanceUnit })}
                    </span>
                    <span className="block text-xs text-gray-400">
                      {t(`session.cardio.${metric}_hint`, { unit: distanceUnit })}
                    </span>
                  </span>
                  <span
                    className={`w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0 ${
                      isOn ? "bg-[#c9552c] text-white" : "border-2 border-gray-200"
                    }`}
                  >
                    {isOn && <Check size={14} strokeWidth={3} />}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            onClick={() => close(() => onSave(selected))}
            className="w-full mt-4 bg-[#c9552c] active:bg-[#b34a25] text-white font-bold uppercase text-sm py-3.5 rounded-full transition-colors"
          >
            {t("session.cardio.apply")}
          </button>

          {isOverridden && (
            <button
              onClick={() => close(() => onSave(null))}
              className="w-full mt-2 px-4 py-3 text-sm font-semibold text-gray-500 active:bg-gray-50 rounded-xl transition-colors"
            >
              {t("session.cardio.reset")}
            </button>
          )}
        </>
      )}
    </BottomSheet>
  );
}
