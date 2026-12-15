import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronRight } from "lucide-react";
import Avatar from "../Avatar";
import BottomSheet from "../BottomSheet";

export type FriendRecord = {
  id: string;
  name: string;
  avatarUrl: string | null;
  weight: number;
  unit: string;
};

const KG_PER_LB = 0.45359237;

// A friend's weight in the viewer's unit, to the nearest half.
export function inUnit(weight: number, from: string, to: string) {
  if (from === to) return weight;
  const converted = to === "kg" ? weight * KG_PER_LB : weight / KG_PER_LB;
  return Math.round(converted * 2) / 2;
}

const SHOWN_AVATARS = 3;

// On a session's exercise card: the friends who did this exercise, the
// strongest one's best weight at a glance, everyone's in a sheet on tap.
export default function FriendsOnExercise({
  exerciseName,
  friends,
  unit,
}: {
  exerciseName: string;
  friends: FriendRecord[];
  unit: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (friends.length === 0) return null;

  const top = friends[0]!;
  const others = friends.length - 1;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 inline-flex items-center gap-2 bg-white/10 rounded-full pl-1 pr-3 py-1 active:bg-white/20 transition-colors max-w-full"
      >
        <span className="flex -space-x-2 flex-shrink-0">
          {friends.slice(0, SHOWN_AVATARS).map((f) => (
            <Avatar
              key={f.id}
              name={f.name}
              avatarUrl={f.avatarUrl}
              className="w-7 h-7 text-[10px] ring-2 ring-[#191714]"
            />
          ))}
        </span>
        <span className="text-xs text-white/90 truncate">
          <span className="font-bold">{top.name.split(" ")[0]}</span>
          {" · "}
          <span className="font-black text-white">
            {inUnit(top.weight, top.unit, unit)} {unit}
          </span>
          {others > 0 && <span className="text-white/60"> +{others}</span>}
        </span>
        <ChevronRight size={14} className="text-white/50 flex-shrink-0" />
      </button>

      {open && (
        <BottomSheet
          title={t("session.friends.title")}
          subtitle={exerciseName}
          onClose={() => setOpen(false)}
        >
          {() => (
            <div className="max-h-[55vh] overflow-y-auto -mx-4 px-4 md:-mx-6 md:px-6 space-y-2 pb-1">
              {friends.map((f, i) => (
                <div
                  key={f.id}
                  className="flex items-center gap-3 bg-[#f7f4ee] rounded-2xl px-3.5 py-3"
                >
                  <span className="w-5 text-xs font-black text-[#c9552c] text-center flex-shrink-0">
                    {i + 1}
                  </span>
                  <Avatar name={f.name} avatarUrl={f.avatarUrl} className="w-10 h-10 text-xs" />
                  <p className="flex-1 min-w-0 text-sm font-bold uppercase text-gray-900 truncate">
                    {f.name}
                  </p>
                  <p className="text-lg font-black text-gray-900 flex-shrink-0">
                    {inUnit(f.weight, f.unit, unit)}
                    <span className="text-xs font-bold text-gray-500 ml-1">{unit}</span>
                  </p>
                </div>
              ))}
              <p className="text-[11px] text-gray-500 text-center pt-2">
                {t("session.friends.hint")}
              </p>
            </div>
          )}
        </BottomSheet>
      )}
    </>
  );
}

const SETTING_KEY = "friendsInSession";

export function friendsInSessionEnabled(): boolean {
  try {
    return localStorage.getItem(SETTING_KEY) !== "false";
  } catch {
    return true;
  }
}

export function setFriendsInSessionEnabled(enabled: boolean) {
  try {
    localStorage.setItem(SETTING_KEY, String(enabled));
  } catch {
    // Private mode: just for this visit.
  }
}
