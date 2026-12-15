import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Dumbbell } from "lucide-react";
import { API_URL } from "../../lib/api";
import { getMuscleGroupLabel } from "../../utils/muscleGroupLabel";

type Props = {
  record: {
    exerciseId: string;
    name: string;
    muscleGroup?: string;
    weight: number;
  };
  unit: string;
  // Small pill in the top-right corner (e.g. a 1RM's change).
  badge?: ReactNode;
  // No click (example cards behind a Pro gate).
  onClick?: () => void;
  // false: not a real exercise (example cards), don't fetch any media.
  media?: boolean;
  // A smaller, square card (Stats).
  compact?: boolean;
};

// A record (profile, Stats): the exercise's animated GIF filling the card,
// with the group, name and weight over it. Falls back to the still
// thumbnail, then an icon, for exercises without media (custom ones).
export default function RecordCard({
  record,
  unit,
  badge,
  onClick,
  media: hasMedia = true,
  compact = false,
}: Props) {
  const { t } = useTranslation();
  const [media, setMedia] = useState<"gif" | "thumbnail" | "none">(
    hasMedia ? "gif" : "none",
  );
  const src =
    media === "none"
      ? null
      : `${API_URL}/exercises/${record.exerciseId}/${media}`;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={`relative w-full ${compact ? "aspect-square rounded-[20px]" : "aspect-[4/5] rounded-[24px]"} overflow-hidden bg-white stay-light shadow-sm text-left active:scale-[0.98] transition-transform disabled:active:scale-100`}
    >
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => setMedia(media === "gif" ? "thumbnail" : "none")}
          className={`absolute inset-x-0 top-0 w-full object-contain ${compact ? "h-[72%]" : "h-[78%]"}`}
        />
      ) : (
        <div className="absolute inset-0 bg-[#ece7dd] flex items-start justify-center pt-8">
          <Dumbbell size={40} className="text-[#c9552c]/40" />
        </div>
      )}

      {/* Keeps the text readable over the animation. */}
      <div className="absolute inset-0 bg-gradient-to-t from-[#191714] via-[#191714]/70 via-40% to-transparent to-72% pointer-events-none" />

      {badge && (
        <span className="absolute top-2.5 right-2.5 text-[10px] font-bold bg-[#191714]/80 text-white px-2 py-1 rounded-full">
          {badge}
        </span>
      )}

      <div className={`absolute inset-x-0 bottom-0 ${compact ? "p-3" : "p-3.5"}`}>
        {record.muscleGroup && (
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#f0874f]">
            {getMuscleGroupLabel(record.muscleGroup, t)}
          </p>
        )}
        <p
          className={`font-bold uppercase text-white leading-tight mt-0.5 line-clamp-2 ${
            compact ? "text-[11px]" : "text-xs"
          }`}
        >
          {record.name}
        </p>
        <p
          className={`font-black text-white leading-none ${
            compact ? "text-xl mt-1" : "text-2xl mt-1.5"
          }`}
        >
          {record.weight}
          <span className="text-xs font-bold text-white/60 ml-1">{unit}</span>
        </p>
      </div>
    </button>
  );
}
