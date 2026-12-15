import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";

type Props = {
  children: ReactNode[];
  // Shown before "See more".
  visible?: number;
  // The grid's columns and gaps.
  gridClassName?: string;
};

const DEFAULT_GRID = "grid grid-cols-2 lg:grid-cols-4 gap-3";

// A grid of cards showing the first few, the rest unrolling under a
// "See more" button (and rolling back up with "See less").
export default function ExpandableCardGrid({
  children,
  visible = 4,
  gridClassName = DEFAULT_GRID,
}: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const first = children.slice(0, visible);
  const rest = children.slice(visible);

  return (
    <div>
      <div className={gridClassName}>{first}</div>

      {rest.length > 0 && (
        <>
          {/* grid-template-rows 0fr -> 1fr animates to the content's
              real height, whatever it is. */}
          <div
            className={`grid transition-[grid-template-rows] duration-300 ease-out ${
              open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
            }`}
            inert={!open}
          >
            <div className="overflow-hidden">
              <div className={`${gridClassName} pt-3`}>{rest}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="w-full mt-3 flex items-center justify-center gap-1 bg-[#ece7dd] rounded-2xl py-3 text-xs font-bold uppercase tracking-wide text-[#c9552c] shadow-sm active:scale-[0.99] transition-transform"
          >
            {open
              ? t("stats.seeLess")
              : t("stats.seeMore", { count: rest.length })}
            <ChevronDown
              size={16}
              className={`transition-transform duration-300 ${open ? "rotate-180" : ""}`}
            />
          </button>
        </>
      )}
    </div>
  );
}
