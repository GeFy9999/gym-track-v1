import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import i18n from "../i18n";

// Phone reminders that bring people back to their training:
//   - "unfinished": a workout with logged sets that was never finished,
//     a few hours after the last set was validated;
//   - "idle": a nudge after a few days without any workout, then another
//     a few days later.
// All scheduled on the device (no server push needed). Recomputed when the
// Dashboard loads the sessions, every time a set is validated, and when a
// workout is finished, so the reminder always counts from the latest
// activity. Never shown to someone who has never logged a workout.

const UNFINISHED_ID = 7201;
const IDLE_IDS = [7202, 7203];
const ALL_IDS = [UNFINISHED_ID, ...IDLE_IDS];

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const UNFINISHED_AFTER = 3 * HOUR;
const IDLE_AFTER = [3 * DAY, 7 * DAY];

const LAST_ACTIVITY_KEY = "lastWorkoutActivityAt";
const ENABLED_KEY = "activityRemindersEnabled";

// How many message variants each kind has in the translations.
const UNFINISHED_VARIANTS = 2;
const IDLE_VARIANTS = 4;

export type ReminderSession = {
  date: string;
  completed: boolean;
  sessionExercises: { sets: unknown[] }[];
};

export function activityRemindersEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) !== "false";
  } catch {
    return true;
  }
}

export async function setActivityRemindersEnabled(enabled: boolean) {
  try {
    localStorage.setItem(ENABLED_KEY, String(enabled));
  } catch {
    // Private mode: the choice just won't stick.
  }
  if (!enabled) {
    await cancelActivityReminders();
  } else {
    await scheduleFrom(readLastActivity(), false);
  }
}

export async function cancelActivityReminders() {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({
      notifications: ALL_IDS.map((id) => ({ id })),
    });
  } catch {
    // Nothing scheduled, or the plugin isn't available.
  }
}

// From the full session list (Dashboard): works out when the user last
// trained and whether a workout is still open.
export function syncActivityReminders(sessions: ReminderSession[]) {
  const withSets = sessions.filter((s) =>
    s.sessionExercises.some((se) => se.sets.length > 0),
  );
  const fromSessions = withSets.reduce(
    (latest, s) => Math.max(latest, new Date(s.date).getTime()),
    0,
  );
  const last = Math.max(fromSessions, readLastActivity() ?? 0);
  const hasOpen = withSets.some((s) => !s.completed);
  void scheduleFrom(last > 0 ? last : null, hasOpen);
}

// A set was just validated: the workout is open and active right now.
// Debounced — validating a run of sets reschedules only once.
let touchTimer: number | undefined;
export function touchWorkoutActivity() {
  writeLastActivity(Date.now());
  window.clearTimeout(touchTimer);
  touchTimer = window.setTimeout(() => {
    void scheduleFrom(Date.now(), true);
  }, 2000);
}

// The workout was just finished: nothing open any more, and the idle
// countdown starts now.
export function markWorkoutFinished() {
  writeLastActivity(Date.now());
  window.clearTimeout(touchTimer);
  void scheduleFrom(Date.now(), false);
}

function readLastActivity(): number | null {
  try {
    const raw = Number(localStorage.getItem(LAST_ACTIVITY_KEY));
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  } catch {
    return null;
  }
}

function writeLastActivity(at: number) {
  try {
    localStorage.setItem(LAST_ACTIVITY_KEY, String(at));
  } catch {
    // Private mode etc.
  }
}

// Nobody wants a gym reminder at 2 a.m.: anything landing between 22:00
// and 8:00 moves to 9:00 that morning.
function awayFromNight(at: number): number {
  const d = new Date(at);
  const h = d.getHours();
  if (h >= 22) {
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
  } else if (h < 8) {
    d.setHours(9, 0, 0, 0);
  }
  return d.getTime();
}

function pick(prefix: string, variants: number) {
  const n = Math.floor(Math.random() * variants) + 1;
  return {
    title: i18n.t(`reminders.${prefix}${n}Title`),
    body: i18n.t(`reminders.${prefix}${n}Body`),
  };
}

async function scheduleFrom(lastActivity: number | null, hasOpen: boolean) {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await cancelActivityReminders();
    if (!activityRemindersEnabled() || lastActivity === null) return;

    const { display } = await LocalNotifications.checkPermissions();
    // Never prompt from here (it would pop up mid-workout): onboarding and
    // the rest timer already ask.
    if (display !== "granted") return;

    const now = Date.now();
    const soon = now + 60_000;
    const notifications = [];

    if (hasOpen) {
      const at = awayFromNight(lastActivity + UNFINISHED_AFTER);
      if (at > soon) {
        notifications.push({
          id: UNFINISHED_ID,
          ...pick("unfinished", UNFINISHED_VARIANTS),
          schedule: { at: new Date(at) },
        });
      }
    }

    // Counted from the last activity; when they've all gone by already
    // (back after a long break), one gentle nudge a week from now.
    const idleTimes = IDLE_AFTER.map((d) => awayFromNight(lastActivity + d)).filter(
      (at) => at > soon,
    );
    if (idleTimes.length === 0) idleTimes.push(awayFromNight(now + IDLE_AFTER[1]));
    idleTimes.forEach((at, i) => {
      notifications.push({
        id: IDLE_IDS[i],
        ...pick("idle", IDLE_VARIANTS),
        schedule: { at: new Date(at) },
      });
    });

    await LocalNotifications.schedule({ notifications });
  } catch {
    // Best effort: a missed reminder is no big deal.
  }
}
