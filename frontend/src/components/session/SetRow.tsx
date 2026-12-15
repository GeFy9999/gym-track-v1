import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, SlidersHorizontal, X } from "lucide-react";
import type { SetData } from "../../types/session";
import {
  calculatePlates,
  MIN_WEIGHT,
  MAX_WEIGHT,
  MIN_REPS,
  MAX_REPS,
} from "../../utils/plates";
import { getSetTypeColor, getSetBadgeLabel } from "../../utils/setTypes";
import {
  toDisplayedWeight,
  toTotalWeight,
  type LoadingType,
} from "../../utils/loadingType";
import type { TrackingType } from "../../utils/trackingType";
import {
  formatDistance,
  formatPace,
  toStoredDistance,
  type CardioMetric,
  type ClimbField,
} from "../../utils/cardioMetrics";
import { playSetCompleteSound } from "../../utils/sound";
import { keepScrollOnFocus } from "../../utils/keepScrollOnFocus";
import PlateRow from "./PlateRow";
import SetTypeMenu from "./SetTypeMenu";

const clamp = (n: number, min: number, max: number) =>
  Math.min(Math.max(n, min), max);

const round1 = (n: number) => Math.round(n * 10) / 10;

// A cardio count (punches, jumps, skips…) can run far past a set's reps.
const MAX_COUNT = 99_999;

const WEIGHT_LABEL_KEYS: Record<LoadingType, string> = {
  BARBELL: "session.weightPerSide",
  PLATE_LOADED: "session.weightPerSide",
  DUMBBELL: "session.weightPerDumbbell",
  MACHINE: "session.weightStack",
  CABLE: "session.weightStack",
  BODYWEIGHT: "session.addedWeight",
  ASSISTED: "session.assistance",
};

type Props = {
  set: SetData;
  index: number;
  // null = plain "Weight" input (loading types off / free plan).
  loadingType: LoadingType | null;
  // REPS: bodyweight, no weight input. TIME: a duration instead of both.
  trackingType: TrackingType;
  barWeight: number;
  unit: string;
  readOnly: boolean;
  previousBest: number;
  onSelectType: (type: string) => void;
  onLocalWeightChange: (weight: number) => void;
  onCommitWeight: (weight: number) => void;
  onLocalRepsChange: (reps: number) => void;
  onCommitReps: (reps: number) => void;
  onLocalDurationChange: (seconds: number) => void;
  onCommitDuration: (seconds: number) => void;
  // Cardio exercises: what the user chose to log (null for any other
  // exercise), the distance unit, and the sheet that changes the choice.
  cardioMetrics?: CardioMetric[] | null;
  distanceUnit?: string;
  onLocalDistanceChange?: (distance: number) => void;
  onCommitDistance?: (distance: number) => void;
  onLocalClimbChange?: (field: ClimbField, value: number) => void;
  onCommitClimb?: (field: ClimbField, value: number) => void;
  onOpenCardioMetrics?: () => void;
  onToggleCompleted: () => void;
  onDelete: () => void;
};

export default function SetRow({
  set,
  index,
  loadingType,
  trackingType,
  barWeight,
  unit,
  readOnly,
  previousBest,
  onSelectType,
  onLocalWeightChange,
  onCommitWeight,
  onLocalRepsChange,
  onCommitReps,
  onLocalDurationChange,
  onCommitDuration,
  cardioMetrics = null,
  distanceUnit = "km",
  onLocalDistanceChange,
  onCommitDistance,
  onLocalClimbChange,
  onCommitClimb,
  onOpenCardioMetrics,
  onToggleCompleted,
  onDelete,
}: Props) {
  const { t } = useTranslation();
  // Timed sets: minutes and seconds typed separately, stored as seconds.
  const durationTotal = set.durationSeconds ?? 0;
  const durationMinutes = Math.floor(durationTotal / 60);
  const durationSecs = durationTotal % 60;
  const toSeconds = (minutes: string, seconds: string) => {
    const m = clamp(Number(minutes.replace(/[^0-9]/g, "") || 0), 0, 999);
    // The field shows zero-padded seconds ("05"), so typing appends to it:
    // only the last two digits count.
    const s = clamp(Number(seconds.replace(/[^0-9]/g, "").slice(-2) || 0), 0, 59);
    return m * 60 + s;
  };
  // set.weight always stores the TOTAL load. Barbells and plate-loaded
  // machines are entered per side (that's how they're loaded): the input
  // shows the weight on one side, and the total adds the other side — plus
  // the bar itself for a barbell. An empty input stays 0, not "just the bar".
  const barbell = loadingType === "BARBELL";
  const toDisplayed = (total: number) =>
    toDisplayedWeight(total, loadingType, barWeight);
  const toTotal = (displayed: number) =>
    toTotalWeight(displayed, loadingType, barWeight);
  const displayedWeight = toDisplayed(set.weight);

  const { plates, remainder } = barbell
    ? calculatePlates(displayedWeight, unit)
    : { plates: [], remainder: 0 };

  const [showTypeMenu, setShowTypeMenu] = useState(false);
  // The distance as typed while its field has focus.
  const [distanceDraft, setDistanceDraft] = useState<string | null>(null);
  const [justCompleted, setJustCompleted] = useState(false);
  const [weightGain, setWeightGain] = useState<{ amount: number; key: number } | null>(
    null,
  );
  // Captures the displayed value when editing starts, just to confirm the
  // user actually changed something this edit (avoids re-firing the badge
  // on every blur of an already-correct field).
  const weightOnFocusRef = useRef(0);

  const handleToggleCompleted = () => {
    if (!set.completed) {
      playSetCompleteSound();
      setJustCompleted(true);
      setTimeout(() => setJustCompleted(false), 400);
    }
    onToggleCompleted();
  };

  const weightTile = (
    <div
      data-tour="session-set-weight"
      className="relative flex-1 bg-gray-100 rounded-2xl p-3"
    >
      {weightGain && (
        <span
          key={weightGain.key}
          className="absolute -top-3 left-1/2 -translate-x-1/2 bg-[#3a9e6e] text-white text-xs font-bold rounded-full px-2.5 py-1 shadow-lg whitespace-nowrap animate-weight-gain-pop"
        >
          +{weightGain.amount}
          {unit}
        </span>
      )}
      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1">
        {t(loadingType ? WEIGHT_LABEL_KEYS[loadingType] : "session.weight")}
      </p>
      <div className="flex items-baseline gap-1">
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          // Blank only for a set with no weight yet — "just the empty
          // bar" is a real 0 per side and must show as such.
          value={set.weight === 0 ? "" : displayedWeight}
          placeholder="0"
          onChange={(e) => {
            const val = e.target.value.replace(/[^0-9.]/g, "");
            const num =
              val === "" ? 0 : clamp(Number(val), MIN_WEIGHT, MAX_WEIGHT);
            onLocalWeightChange(toTotal(num));
          }}
          onFocus={(e) => {
            keepScrollOnFocus(e.target);
            e.target.select();
            weightOnFocusRef.current = displayedWeight;
          }}
          onBlur={(e) => {
            const raw =
              e.target.value === ""
                ? 0
                : clamp(Number(e.target.value), MIN_WEIGHT, MAX_WEIGHT);
            onCommitWeight(toTotal(raw));

            // previousBest comes from last time's TOTAL weight for
            // this exercise — convert to the same per-side/total
            // basis the input itself displays before comparing.
            const previousBestDisplayed = toDisplayed(previousBest);
            const changed = raw !== weightOnFocusRef.current;
            const delta = raw - previousBestDisplayed;
            if (changed && previousBestDisplayed > 0 && delta > 0) {
              const amount = Number.isInteger(delta)
                ? delta
                : Math.round(delta * 10) / 10;
              setWeightGain({ amount, key: Date.now() });
              window.setTimeout(() => setWeightGain(null), 1100);
            }
          }}
          disabled={readOnly}
          className="w-full min-w-0 bg-transparent text-3xl font-black text-gray-900 focus:outline-none"
        />
        <span className="text-sm font-bold text-gray-400 flex-shrink-0">
          {unit}
        </span>
      </div>
    </div>
  );

  const tileLabel = (text: string) => (
    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1">
      {text}
    </p>
  );

  // Half a row is too narrow for the full-width fields: the compact tile
  // sizes each field to its digits, a size smaller.
  const minutesText =
    durationMinutes === 0 && durationSecs === 0 ? "" : String(durationMinutes);
  const durationTileFor = (compact: boolean) => (
    <div className="flex-1 bg-gray-100 rounded-2xl p-3">
      {tileLabel(t("session.duration"))}
      <div className={`flex items-baseline ${compact ? "gap-0.5" : "gap-1"}`}>
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          aria-label={t("session.durationMinutes")}
          value={durationMinutes === 0 && durationSecs === 0 ? "" : durationMinutes}
          placeholder="0"
          onChange={(e) =>
            onLocalDurationChange(
              toSeconds(e.target.value, String(durationSecs)),
            )
          }
          onFocus={(e) => {
            keepScrollOnFocus(e.target);
            e.target.select();
          }}
          onBlur={() => onCommitDuration(set.durationSeconds ?? 0)}
          disabled={readOnly}
          style={
            compact
              ? { width: `${Math.max(1, minutesText.length) + 0.3}ch` }
              : undefined
          }
          className={`min-w-0 bg-transparent font-black text-gray-900 focus:outline-none text-right ${
            compact ? "text-xl" : "w-16 text-3xl"
          }`}
        />
        <span
          className={`font-bold text-gray-400 ${
            compact ? "text-xs mr-1.5" : "text-sm mr-3"
          }`}
        >
          min
        </span>
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          aria-label={t("session.durationSeconds")}
          value={durationMinutes === 0 && durationSecs === 0 ? "" : String(durationSecs).padStart(2, "0")}
          placeholder="00"
          onChange={(e) =>
            onLocalDurationChange(
              toSeconds(String(durationMinutes), e.target.value),
            )
          }
          onFocus={(e) => {
            keepScrollOnFocus(e.target);
            e.target.select();
          }}
          onBlur={() => onCommitDuration(set.durationSeconds ?? 0)}
          disabled={readOnly}
          style={compact ? { width: "2.3ch" } : undefined}
          className={`min-w-0 bg-transparent font-black text-gray-900 focus:outline-none text-right ${
            compact ? "text-xl" : "w-12 text-3xl"
          }`}
        />
        <span className={`font-bold text-gray-400 ${compact ? "text-xs" : "text-sm"}`}>
          s
        </span>
      </div>
    </div>
  );

  // Cardio exercises open the "what do I log" sheet from here.
  const bodyweightTile = onOpenCardioMetrics && !readOnly ? (
    <button
      data-tour="session-set-weight"
      onClick={onOpenCardioMetrics}
      className="flex-1 bg-gray-100 active:bg-gray-200 rounded-2xl p-3 flex flex-col text-left transition-colors"
    >
      <span className="flex items-center justify-between gap-1 w-full mb-1">
        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
          {t("session.weight")}
        </span>
        <SlidersHorizontal size={12} className="text-[#c9552c] flex-shrink-0" />
      </span>
      <span className="flex-1 flex items-center text-base font-black uppercase text-gray-900 leading-tight">
        {t("session.bodyweight")}
      </span>
      <span className="text-[10px] font-bold uppercase tracking-wide text-[#c9552c]">
        {t("session.cardio.change")}
      </span>
    </button>
  ) : (
    <div
      data-tour="session-set-weight"
      className="flex-1 bg-gray-100 rounded-2xl p-3 flex flex-col"
    >
      {tileLabel(t("session.weight"))}
      <p className="flex-1 flex items-center text-base font-black uppercase text-gray-900 leading-tight">
        {t("session.bodyweight")}
      </p>
    </div>
  );

  const repsTile = (
    <div data-tour="session-set-reps" className="flex-1 bg-gray-100 rounded-2xl p-3">
      {tileLabel(cardioMetrics ? t("session.cardio.countLabel") : t("session.reps"))}
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        value={set.reps === 0 ? "" : set.reps}
        placeholder="0"
        onChange={(e) => {
          const val = e.target.value.replace(/[^0-9]/g, "");
          const num =
            val === "" ? 0 : clamp(Number(val), MIN_REPS, cardioMetrics ? MAX_COUNT : MAX_REPS);
          onLocalRepsChange(num);
        }}
        onFocus={(e) => {
          keepScrollOnFocus(e.target);
          e.target.select();
        }}
        onBlur={(e) => {
          const num =
            e.target.value === ""
              ? 0
              : clamp(Number(e.target.value), MIN_REPS, cardioMetrics ? MAX_COUNT : MAX_REPS);
          onCommitReps(num);
        }}
        disabled={readOnly}
        className="w-full min-w-0 bg-transparent text-3xl font-black text-gray-900 focus:outline-none"
      />
    </div>
  );

  // Typed as text so "5." or "5,2" survive while typing, in the account's
  // unit; stored in km.
  const parseDistance = (raw: string) => {
    const num = Number(raw.replace(",", ".").replace(/[^0-9.]/g, ""));
    if (!Number.isFinite(num)) return 0;
    const km = toStoredDistance(clamp(num, 0, 1000), distanceUnit);
    return Math.round(clamp(km, 0, 1000) * 1000) / 1000;
  };
  const distanceTile = (
    <div className="flex-1 bg-gray-100 rounded-2xl p-3">
      {tileLabel(t("session.cardio.distanceLabel"))}
      <div className="flex items-baseline gap-1">
        <input
          type="text"
          inputMode="decimal"
          value={
            distanceDraft ??
            ((set.distance ?? 0) > 0
              ? formatDistance(set.distance!, distanceUnit)
              : "")
          }
          placeholder="0"
          onChange={(e) => {
            const raw = e.target.value.replace(/[^0-9.,]/g, "");
            setDistanceDraft(raw);
            onLocalDistanceChange?.(parseDistance(raw));
          }}
          onFocus={(e) => {
            keepScrollOnFocus(e.target);
            e.target.select();
          }}
          onBlur={(e) => {
            setDistanceDraft(null);
            onCommitDistance?.(parseDistance(e.target.value));
          }}
          disabled={readOnly}
          className="w-full min-w-0 bg-transparent text-3xl font-black text-gray-900 focus:outline-none"
        />
        <span className="text-sm font-bold text-gray-400 flex-shrink-0">
          {distanceUnit}
        </span>
      </div>
    </div>
  );

  // Floors or steps climbed: a whole number, like a count.
  const climbTile = (field: ClimbField) => {
    const value = set[field] ?? 0;
    const parse = (raw: string) => {
      const digits = raw.replace(/[^0-9]/g, "");
      return digits === "" ? 0 : clamp(Number(digits), 0, MAX_COUNT);
    };
    return (
      <div className="flex-1 bg-gray-100 rounded-2xl p-3">
        {tileLabel(t(`session.cardio.${field}Label`))}
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={value === 0 ? "" : value}
          placeholder="0"
          onChange={(e) => onLocalClimbChange?.(field, parse(e.target.value))}
          onFocus={(e) => {
            keepScrollOnFocus(e.target);
            e.target.select();
          }}
          onBlur={(e) => onCommitClimb?.(field, parse(e.target.value))}
          disabled={readOnly}
          className="w-full min-w-0 bg-transparent text-3xl font-black text-gray-900 focus:outline-none"
        />
      </div>
    );
  };

  const pace = formatPace(set.durationSeconds, set.distance, distanceUnit);
  const paceTile = (
    <div className="flex-1 bg-gray-100 rounded-2xl p-3">
      {tileLabel(t("session.cardio.paceLabel"))}
      <div className="flex items-baseline gap-1">
        <span
          className={`text-3xl font-black ${pace ? "text-gray-900" : "text-gray-300"}`}
        >
          {pace ?? "–:––"}
        </span>
        <span className="text-sm font-bold text-gray-400 flex-shrink-0">
          /{distanceUnit}
        </span>
      </div>
    </div>
  );

  // What this set shows, laid out two per row (an odd last one spans
  // both). Cardio exercises show what the user picked for them.
  const cardioOnlyCount =
    cardioMetrics?.length === 1 && cardioMetrics[0] === "COUNT";
  const tiles = cardioMetrics && !cardioOnlyCount
    ? cardioMetrics.map((metric, i) =>
        metric === "COUNT"
          ? repsTile
          : metric === "DISTANCE"
            ? distanceTile
            : metric === "TIME"
              ? // Full width only as an odd last tile.
                durationTileFor(
                  !(cardioMetrics.length % 2 === 1 && i === cardioMetrics.length - 1),
                )
              : metric === "FLOORS"
                ? climbTile("floors")
                : metric === "STEPS"
                  ? climbTile("steps")
                  : paceTile,
      )
    : cardioOnlyCount || trackingType === "REPS"
      ? [bodyweightTile, repsTile]
      : trackingType === "TIME"
        ? [durationTileFor(false)]
        : [weightTile, repsTile];

  return (
    <div>
      <div className="flex gap-2 mb-2">
        <button
          data-tour="session-set-type"
          onClick={() => setShowTypeMenu(true)}
          className={`w-11 h-11 self-center rounded-lg flex items-center justify-center text-xs font-bold transition-colors flex-shrink-0 ${getSetTypeColor(
            set.type,
          )}`}
        >
          {getSetBadgeLabel(set.type, index)}
        </button>

        <div className="grid grid-cols-2 gap-3 flex-1">
          {tiles.map((tile, i) =>
            tiles.length % 2 === 1 && i === tiles.length - 1 ? (
              <div key={i} className="col-span-2 flex flex-col">
                {tile}
              </div>
            ) : (
              <div key={i} className="flex flex-col">
                {tile}
              </div>
            ),
          )}
        </div>
        {!readOnly && (
          <div className="flex flex-col gap-1.5 w-11 flex-shrink-0">
            <div className="relative flex-1">
              {justCompleted && (
                <div className="absolute inset-0 rounded-lg bg-[#3a9e6e] animate-set-check-ring" />
              )}
              <button
                data-tour="session-set-check"
                onClick={handleToggleCompleted}
                className={`relative w-full h-full rounded-lg flex items-center justify-center transition-colors ${
                  set.completed
                    ? "bg-[#3a9e6e] text-white"
                    : "bg-gray-900 text-white active:bg-gray-800"
                } ${justCompleted ? "animate-set-check-pop" : ""}`}
              >
                <Check size={16} strokeWidth={3} />
              </button>
            </div>
            <button
              data-tour="session-set-delete"
              onClick={onDelete}
              className="flex-1 rounded-lg bg-gray-100 flex items-center justify-center text-gray-400 active:text-red-500 transition-colors"
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>

      {showTypeMenu && (
        <SetTypeMenu
          currentType={set.type}
          onSelect={onSelectType}
          onClose={() => setShowTypeMenu(false)}
        />
      )}

      {barbell && (plates.length > 0 || remainder > 0) && (
        <div className="mb-2">
          <PlateRow
            plates={plates}
            remainder={remainder}
            totalWeight={round1(set.weight)}
            unit={unit}
          />
        </div>
      )}

      {set.weight > 0 &&
        (loadingType === "PLATE_LOADED" ||
          (barbell && plates.length === 0 && remainder <= 0)) && (
        <p className="mb-2 pl-14 text-xs font-bold text-[#c9552c]">
          {t("session.total", { weight: round1(set.weight), unit })}
        </p>
      )}
    </div>
  );
}
