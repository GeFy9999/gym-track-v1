import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Search } from "lucide-react";
import { cachedJson } from "../../lib/cachedFetch";
import { getMuscleGroupLabel } from "../../utils/muscleGroupLabel";
import BottomSheet from "../BottomSheet";

type Option = {
  exerciseId: string;
  name: string;
  muscleGroup: string;
  sessions: number;
};

type Props = {
  // Exercises already charted, left out of the list.
  exclude: string[];
  onPick: (exerciseId: string) => void;
  onClose: () => void;
};

const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

// Picks the exercise to add a progress chart for, among those the user has
// lifted a weight on (most done first), with a search.
export default function ChartPickerSheet({ exclude, onPick, onClose }: Props) {
  const { t } = useTranslation();
  const [options, setOptions] = useState<Option[] | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    cachedJson<Option[]>("/profile/chart-options")
      .then(({ data }) => setOptions(data))
      .catch(() => setOptions([]));
  }, []);

  const visible = useMemo(() => {
    if (!options) return [];
    const words = normalize(search).split(/\s+/).filter(Boolean);
    return options.filter((o) => {
      if (exclude.includes(o.exerciseId)) return false;
      const haystack = normalize(
        `${o.name} ${getMuscleGroupLabel(o.muscleGroup, t)}`,
      );
      return words.every((w) => haystack.includes(w));
    });
  }, [options, search, exclude, t]);

  return (
    <BottomSheet title={t("profilePage.charts.pickTitle")} onClose={onClose}>
      {(close) => (
        <>
          <div className="relative mb-3">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("profilePage.charts.searchPlaceholder")}
              className="w-full bg-[#ece7dd] rounded-full pl-10 pr-4 py-3 text-sm text-gray-900 placeholder-gray-400 focus:outline-none"
            />
          </div>

          <div className="max-h-[55vh] overflow-y-auto -mx-4 px-4 md:-mx-6 md:px-6 space-y-2 pb-1">
            {options === null ? (
              [1, 2, 3].map((i) => (
                <div key={i} className="h-14 rounded-2xl bg-[#ece7dd] animate-pulse" />
              ))
            ) : visible.length === 0 ? (
              <p className="text-sm text-gray-500 text-center py-8 px-4">
                {options.length === 0
                  ? t("profilePage.charts.noOptions")
                  : t("profilePage.charts.noResults")}
              </p>
            ) : (
              visible.map((o) => (
                <button
                  key={o.exerciseId}
                  onClick={() => close(() => onPick(o.exerciseId))}
                  className="w-full flex items-center gap-3 bg-[#f7f4ee] rounded-2xl px-4 py-3 text-left active:scale-[0.99] transition-transform"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold uppercase text-gray-900 truncate">
                      {o.name}
                    </p>
                    <p className="text-[11px] font-bold uppercase text-[#c9552c]/80">
                      {getMuscleGroupLabel(o.muscleGroup, t)}
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-gray-500 flex-shrink-0">
                    {o.sessions} {t("exercises.session", { count: o.sessions })}
                  </span>
                </button>
              ))
            )}
          </div>
        </>
      )}
    </BottomSheet>
  );
}
