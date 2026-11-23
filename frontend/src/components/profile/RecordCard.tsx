import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Dumbbell } from "lucide-react";
import { API_URL } from "../../lib/api";
import { getMuscleGroupLabel } from "../../utils/muscleGroupLabel";

type Props = {
  record: {
    exerciseId: string;
    name: string;
    muscleGroup: string;
    weight: number;
  };
  unit: string;
  onClick: () => void;
};

// A record on the profile: the exercise's animated GIF filling the card,
// with the group, name and best weight over it. Falls back to the still
// thumbnail, then an icon, for exercises without media (custom ones).
export default function RecordCard({ record, unit, onClick }: Props) {
  const { t } = useTranslation();
  const [media, setMedia] = useState<"gif" | "thumbnail" | "none">("gif");
  const src =
    media === "none"
      ? null
      : `${API_URL}/exercises/${record.exerciseId}/${media}`;

  return (
    <button
      onClick={onClick}
      className="relative aspect-[4/5] rounded-[24px] overflow-hidden bg-white stay-light shadow-sm text-left active:scale-[0.98] transition-transform"
    >
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => setMedia(media === "gif" ? "thumbnail" : "none")}
          className="absolute inset-x-0 top-0 w-full h-[78%] object-contain"
        />
      ) : (
        <div className="absolute inset-0 bg-[#ece7dd] flex items-start justify-center pt-8">
          <Dumbbell size={40} className="text-[#c9552c]/40" />
        </div>
      )}

      {/* Keeps the text readable over the animation. */}
      <div className="absolute inset-0 bg-gradient-to-t from-[#191714] via-[#191714]/70 via-40% to-transparent to-72% pointer-events-none" />

      <div className="absolute inset-x-0 bottom-0 p-3.5">
        <p className="text-[10px] font-bold uppercase tracking-wider text-[#f0874f]">
          {getMuscleGroupLabel(record.muscleGroup, t)}
        </p>
        <p className="text-xs font-bold uppercase text-white leading-tight mt-0.5 line-clamp-2">
          {record.name}
        </p>
        <p className="text-2xl font-black text-white leading-none mt-1.5">
          {record.weight}
          <span className="text-xs font-bold text-white/60 ml-1">{unit}</span>
        </p>
      </div>
    </button>
  );
}
