import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Dumbbell } from "lucide-react";
import { API_URL } from "../../lib/api";
import { formatRest, type HubPreset } from "../../lib/presetHub";
import type { PresetExercise } from "../../hooks/useExercisePresets";
import { getMuscleGroupLabel } from "../../utils/muscleGroupLabel";
import { CARDIO_GROUP } from "../../utils/muscleGroupImage";
import BottomSheet from "../BottomSheet";

function ExerciseThumb({ exercise }: { exercise: PresetExercise }) {
  const [failed, setFailed] = useState(false);
  const src = failed
    ? exercise.image
    : `${API_URL}/exercises/${exercise.id}/thumbnail`;
  if (!src) {
    return (
      <div className="w-11 h-11 rounded-xl bg-[#ece7dd] flex items-center justify-center flex-shrink-0">
        <Dumbbell size={16} className="text-[#c9552c]" />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => (failed ? null : setFailed(true))}
      className="w-11 h-11 rounded-xl object-cover flex-shrink-0 bg-white stay-light"
    />
  );
}

type Props = {
  preset: HubPreset;
  onClose: () => void;
  // The buttons under the details, which differ by screen (start / add on
  // the Presets page, load into the session in a session). Receives
  // `close`, which slides the sheet away.
  actions: (close: (then?: () => void) => void) => ReactNode;
};

// A ready-made preset's details: what the goal means, the scheme, and its
// exercises — the list scrolls, the buttons stay in view.
export default function HubPresetSheet({ preset: p, onClose, actions }: Props) {
  const { t } = useTranslation();

  return (
    <BottomSheet
      title={t(`presetsHub.goals.${p.goal}`)}
      subtitle={getMuscleGroupLabel(p.muscleGroup, t)}
      onClose={onClose}
    >
      {(close) => (
        <>
          <div className="max-h-[52vh] overflow-y-auto -mx-4 px-4 md:-mx-6 md:px-6">
            <p className="text-xs text-gray-500 text-center mb-4 px-2">
              {t(`presetsHub.goalDesc.${p.goal}`)}
            </p>

            <div className="grid grid-cols-3 gap-2 mb-4">
              {[
                [t("presetsHub.sets"), String(p.sets)],
                [
                  p.muscleGroup === CARDIO_GROUP
                    ? t("presetsHub.duration")
                    : t("presetsHub.reps"),
                  p.reps,
                ],
                [t("presetsHub.rest"), formatRest(p.restSeconds)],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="bg-[#ece7dd] rounded-2xl py-2.5 text-center"
                >
                  <p className="text-lg font-black text-gray-900 leading-tight">
                    {value}
                  </p>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                    {label}
                  </p>
                </div>
              ))}
            </div>

            <p className="text-xs font-bold text-gray-900 uppercase tracking-widest mb-2 px-1">
              {t("presets.exercisesCount", { count: p.exercises.length })}
            </p>
            <div className="space-y-2 mb-2">
              {p.exercises.map((ex, i) => (
                <div
                  key={ex.id}
                  className="flex items-center gap-3 bg-[#f7f4ee] rounded-2xl px-3 py-2.5"
                >
                  <span className="w-5 text-xs font-black text-[#c9552c] text-center flex-shrink-0">
                    {i + 1}
                  </span>
                  <ExerciseThumb exercise={ex} />
                  <p className="flex-1 min-w-0 text-sm font-bold uppercase text-gray-900 truncate">
                    {ex.name}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3">{actions(close)}</div>
        </>
      )}
    </BottomSheet>
  );
}
