// Free users only get the last 90 days of history (sessions, the weight
// chart of an exercise, the charts on their profile).
export const FREE_HISTORY_DAYS = 90;

export const freeHistoryCutoff = () =>
  new Date(Date.now() - FREE_HISTORY_DAYS * 24 * 60 * 60 * 1000);
