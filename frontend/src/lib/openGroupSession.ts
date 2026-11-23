import { cachedJson } from "./cachedFetch";
import { offlineAwareFetch } from "./offlineFetch";
import { getLocalOnlySessions, saveLocalSession } from "./localSessions";
import { unmarkExercisesFinished } from "../utils/finishedExercises";

// The id of the open session for this muscle group: the one already going
// (reopening a group marked finished resumes it), or a new one. Works
// offline too: the session is then created on this device under a
// temporary id, and on the server once the connection is back.
export async function openGroupSession(muscleGroup: string): Promise<string> {
  type OpenSession = { id: string; muscleGroup: string; completed: boolean };
  const fromServer = await cachedJson<OpenSession[]>("/sessions/me", {
    cacheKey: "sessions-all",
  })
    .then((r) => r.data)
    .catch(() => [] as OpenSession[]);
  const sessions = [...fromServer, ...(await getLocalOnlySessions())];
  const existing = sessions.find(
    (s) => s.muscleGroup === muscleGroup && !s.completed,
  );

  if (existing) {
    unmarkExercisesFinished(existing.id);
    return existing.id;
  }

  const tempId = `temp-${crypto.randomUUID()}`;
  const result = await offlineAwareFetch(
    "POST",
    "/sessions",
    { muscleGroup },
    "Nouvelle séance",
    { localId: tempId },
  );

  if (result.queued) {
    await saveLocalSession({
      id: tempId,
      muscleGroup,
      completed: false,
      date: new Date().toISOString(),
      sessionExercises: [],
    });
    return tempId;
  }

  if (!result.response.ok) throw new Error("Erreur création session");
  const session = await result.response.json();
  return session.id;
}
