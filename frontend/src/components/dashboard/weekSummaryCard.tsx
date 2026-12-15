import { useTranslation } from "react-i18next";
import { useCountUp, useInView } from "../../hooks/useChartReveal";

type Props = {
  completed: number;
  total: number;
};

export default function WeekSummaryCard({ completed, total }: Props) {
  const { t } = useTranslation();
  // The ring fills and the count rolls up once the card is in view.
  const [revealRef, inView] = useInView<HTMLDivElement>();
  const shownCompleted = Math.round(useCountUp(completed, inView));

  const ringRadius = 34;
  const circumference = 2 * Math.PI * ringRadius;
  const pct = total > 0 ? completed / total : 0;
  const ringOffset = inView ? circumference * (1 - pct) : circumference;

  const title =
    completed === 0
      ? t("dashboard.weekSummary.titleStart")
      : completed >= total && total > 0
        ? t("dashboard.weekSummary.titleDone")
        : t("dashboard.weekSummary.titleProgress");

  return (
    <div className="px-page mt-5">
      <div className="bg-[#ece7dd] rounded-2xl p-4 shadow-sm flex items-center gap-4">
        <div ref={revealRef} className="relative w-20 h-20 flex-shrink-0">
          <svg viewBox="0 0 80 80" className="w-20 h-20 -rotate-90">
            <circle
              cx="40"
              cy="40"
              r={ringRadius}
              fill="none"
              stroke="var(--ring-track-soft)"
              strokeWidth="8"
            />
            <circle
              cx="40"
              cy="40"
              r={ringRadius}
              fill="none"
              stroke="#c9552c"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={ringOffset}
              className="transition-[stroke-dashoffset] duration-[900ms] ease-out motion-reduce:transition-none"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-lg font-black text-gray-900 leading-none">
              {shownCompleted}/{total}
            </span>
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-bold text-[#c9552c] uppercase tracking-widest">
            {t("dashboard.weekSummary.label")}
          </p>
          <p className="text-sm font-bold text-gray-900 mt-0.5">{title}</p>
          <p className="text-xs text-gray-500 mt-0.5">
            {t("dashboard.weekSummary.desc", { completed, total })}
          </p>
        </div>
      </div>
    </div>
  );
}
