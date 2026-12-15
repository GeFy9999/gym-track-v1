import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Swords } from "lucide-react";
import BottomSheet from "../BottomSheet";
import { challengeFriend, type RivalryDetail } from "../../lib/rivals";

type Duration = "none" | "1w" | "2w" | "1m" | "date";
const DAY = 24 * 60 * 60 * 1000;

// "YYYY-MM-DD" in local time, for <input type="date">.
const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Challenges a friend to a rivalry: open-ended, or until a date.
export default function ChallengeSheet({
  friendId,
  friendName,
  onClose,
  onCreated,
}: {
  friendId: string;
  friendName: string;
  onClose: () => void;
  onCreated: (rivalry: RivalryDetail) => void;
}) {
  const { t } = useTranslation();
  const [duration, setDuration] = useState<Duration>("1m");
  const [date, setDate] = useState(() => isoDay(new Date(Date.now() + 14 * DAY)));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const endsAt = (): Date | null => {
    const now = Date.now();
    switch (duration) {
      case "none":
        return null;
      case "1w":
        return new Date(now + 7 * DAY);
      case "2w":
        return new Date(now + 14 * DAY);
      case "1m":
        return new Date(now + 30 * DAY);
      case "date": {
        // The end of the chosen day.
        const [y, m, d] = date.split("-").map(Number);
        return new Date(y!, m! - 1, d!, 23, 59, 59);
      }
    }
  };

  const options: Duration[] = ["none", "1w", "2w", "1m", "date"];

  return (
    <BottomSheet
      title={t("rivals.challengeWith", { name: friendName })}
      onClose={onClose}
    >
      {(close) => (
        <div>
          <p className="text-xs text-gray-500 text-center mb-4 px-4">{t("rivals.challengeHint")}</p>
          <p className="text-[11px] font-bold uppercase tracking-widest text-gray-400 mb-2 px-1">
            {t("rivals.duration")}
          </p>
          <div className="flex flex-wrap gap-2 mb-3">
            {options.map((o) => (
              <button
                key={o}
                onClick={() => setDuration(o)}
                className={`text-xs font-bold uppercase tracking-wide px-4 py-2.5 rounded-full transition-colors ${
                  duration === o ? "bg-[#191714] text-white" : "bg-[#ece7dd] text-gray-700"
                }`}
              >
                {t(`rivals.durations.${o}`)}
              </button>
            ))}
          </div>
          {duration === "date" && (
            <input
              type="date"
              value={date}
              min={isoDay(new Date(Date.now() + DAY))}
              max={isoDay(new Date(Date.now() + 365 * DAY))}
              onChange={(e) => setDate(e.target.value)}
              className="w-full bg-[#ece7dd] rounded-2xl px-4 py-3 text-sm font-bold text-gray-900 mb-3 focus:outline-none"
            />
          )}
          {error && <p className="text-sm text-[#c0392b] text-center mb-3">{error}</p>}
          <button
            onClick={async () => {
              setSending(true);
              setError(null);
              const result = await challengeFriend(friendId, endsAt());
              setSending(false);
              if ("error" in result) {
                setError(t(`rivals.errors.${result.error}`));
                return;
              }
              close(() => onCreated(result));
            }}
            disabled={sending || (duration === "date" && !date)}
            className="w-full flex items-center justify-center gap-2 bg-[#c9552c] text-white text-sm font-bold uppercase tracking-wide rounded-full py-3.5 mt-2 active:scale-[0.98] transition-transform disabled:opacity-60"
          >
            <Swords size={16} /> {t("rivals.launch")}
          </button>
        </div>
      )}
    </BottomSheet>
  );
}
