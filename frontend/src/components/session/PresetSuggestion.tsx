import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronRight, HeartPulse, Layers } from "lucide-react";
import {
  GOAL_COLORS,
  fetchHubPresets,
  formatScheme,
  type HubPreset,
} from "../../lib/presetHub";
import { getMuscleGroupLabel } from "../../utils/muscleGroupLabel";
import {
  CARDIO_GROUP,
  getMuscleGroupImage,
} from "../../utils/muscleGroupImage";
import HubPresetSheet from "../presets/HubPresetSheet";

// The ready-made preset suggested for an empty session of this group: one
// the user already added from the hub if any (they picked it), otherwise
// the group's first (hypertrophy; endurance for cardio). `loaded` with no
// preset means there's nothing to suggest (offline with nothing cached, or
// a group the hub doesn't cover).
export function useSuggestedHubPreset(muscleGroup: string | null) {
  const [state, setState] = useState<{
    group: string | null;
    preset: HubPreset | null;
  }>({ group: null, preset: null });

  useEffect(() => {
    if (!muscleGroup) return;
    let active = true;
    fetchHubPresets()
      .then((all) => {
        const ofGroup = all.filter((p) => p.muscleGroup === muscleGroup);
        return ofGroup.find((p) => p.addedPresetId) ?? ofGroup[0] ?? null;
      })
      .catch(() => null)
      .then((preset) => {
        if (active) setState({ group: muscleGroup, preset });
      });
    return () => {
      active = false;
    };
  }, [muscleGroup]);

  return {
    preset: state.group === muscleGroup ? state.preset : null,
    loaded: state.group === muscleGroup,
  };
}

type Props = {
  preset: HubPreset;
  busy: boolean;
  onLoad: (preset: HubPreset) => void;
};

const SHOWN_EXERCISES = 3;

export default function PresetSuggestion({ preset, busy, onLoad }: Props) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const color = GOAL_COLORS[preset.goal];
  const image = getMuscleGroupImage(preset.muscleGroup);
  const hidden = preset.exercises.length - SHOWN_EXERCISES;
  const [showDetails, setShowDetails] = useState(false);
  const seeMore = () =>
    navigate("/presets", { state: { group: preset.muscleGroup } });

  return (
    <div className="px-5 mt-6">
      <p className="text-xs font-bold text-gray-900 uppercase tracking-widest mb-3">
        {t("session.presetSuggestion.title")}
      </p>

      <div
        role="button"
        tabIndex={0}
        onClick={() => setShowDetails(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") setShowDetails(true);
        }}
        className="relative rounded-[28px] overflow-hidden shadow-md ring-1 ring-white/10 p-5 cursor-pointer active:scale-[0.99] transition-transform select-none"
        style={{ background: color }}
      >
        {image ? (
          <img
            src={image}
            alt=""
            className="absolute -right-6 -bottom-4 w-44 h-44 object-contain opacity-90 pointer-events-none"
          />
        ) : preset.muscleGroup === CARDIO_GROUP ? (
          <HeartPulse
            strokeWidth={1.4}
            className="absolute -right-5 -bottom-5 w-40 h-40 text-white/30 pointer-events-none"
          />
        ) : null}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `linear-gradient(to right, ${color} 45%, ${color}00 85%)`,
          }}
        />

        <div className="relative" style={{ textShadow: "0 1px 6px rgba(0,0,0,0.2)" }}>
          <span className="inline-block text-[10px] font-bold uppercase tracking-wider bg-white/20 text-white px-2.5 py-1 rounded-full">
            {t(`presetsHub.goals.${preset.goal}`)}
          </span>
          <p className="text-2xl font-black uppercase leading-tight text-white mt-3">
            {getMuscleGroupLabel(preset.muscleGroup, t)}
          </p>
          <p className="text-[11px] font-bold uppercase text-white/80 mt-0.5">
            {t("presets.exercisesCount", { count: preset.exercises.length })} ·{" "}
            {formatScheme(preset)}
          </p>
          <ul className="mt-3 space-y-0.5 pr-24">
            {preset.exercises.slice(0, SHOWN_EXERCISES).map((ex) => (
              <li key={ex.id} className="text-xs font-semibold text-white/90 truncate">
                {ex.name}
              </li>
            ))}
            {hidden > 0 && (
              <li className="text-xs font-semibold text-white/60">
                {t("session.presetSuggestion.andMore", { count: hidden })}
              </li>
            )}
          </ul>

          <button
            onClick={(e) => {
              e.stopPropagation();
              onLoad(preset);
            }}
            disabled={busy}
            className="mt-4 inline-flex items-center gap-2 bg-white stay-light rounded-full pl-4 pr-5 py-2.5 text-xs font-bold uppercase tracking-wide shadow active:scale-[0.97] transition-transform disabled:opacity-60"
            style={{ color, textShadow: "none" }}
          >
            <Layers size={15} />
            {t("session.presetSuggestion.load")}
          </button>
        </div>
      </div>

      <button
        onClick={seeMore}
        className="w-full mt-3 flex items-center justify-center gap-1 bg-[#ece7dd] rounded-2xl py-3.5 text-xs font-bold uppercase tracking-wide text-[#c9552c] shadow-sm active:scale-[0.99] transition-transform"
      >
        {t("session.presetSuggestion.more")}
        <ChevronRight size={16} />
      </button>

      {showDetails && (
        <HubPresetSheet
          preset={preset}
          onClose={() => setShowDetails(false)}
          actions={(close) => (
            <>
              <button
                onClick={() => close(() => onLoad(preset))}
                disabled={busy}
                className="w-full flex items-center justify-center gap-2 bg-[#c9552c] text-white text-sm font-bold uppercase tracking-wide rounded-full py-3.5 mb-2 active:scale-[0.98] transition-transform disabled:opacity-60"
              >
                <Layers size={16} />
                {t("session.presetSuggestion.load")}
              </button>
              <button
                onClick={() => close(seeMore)}
                className="w-full flex items-center justify-center gap-1 bg-[#ece7dd] text-[#c9552c] text-sm font-bold uppercase tracking-wide rounded-full py-3.5 active:scale-[0.98] transition-transform"
              >
                {t("session.presetSuggestion.more")}
                <ChevronRight size={16} />
              </button>
            </>
          )}
        />
      )}
    </div>
  );
}
