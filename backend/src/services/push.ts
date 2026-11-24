import { JWT } from "google-auth-library";
import { prisma } from "../prisma.js";

// Push notifications to phones through Firebase Cloud Messaging (HTTP v1
// API), signed with a Firebase service account. Off — every call is a
// no-op — until FIREBASE_SERVICE_ACCOUNT holds that account's JSON key.

type ServiceAccount = { project_id: string; client_email: string; private_key: string };

let account: ServiceAccount | null | undefined;
let client: JWT | null = null;

function serviceAccount(): ServiceAccount | null {
  if (account !== undefined) return account;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return (account = null);
  try {
    const parsed = JSON.parse(raw) as ServiceAccount;
    account =
      parsed.project_id && parsed.client_email && parsed.private_key ? parsed : null;
  } catch {
    console.error("[push] FIREBASE_SERVICE_ACCOUNT isn't valid JSON");
    account = null;
  }
  return account;
}

export const pushEnabled = () => serviceAccount() !== null;

export type PushMessage = {
  title: string;
  body: string;
  // Opened in the app when the notification is tapped (e.g. "/rivals/…").
  url?: string;
};

// Sends to every phone the user is signed in on. Never throws: a failed
// push must not fail what triggered it. Tokens Firebase reports as gone
// (app uninstalled, signed out) are forgotten.
export async function sendPush(userId: string, message: PushMessage) {
  const sa = serviceAccount();
  if (!sa) return;
  try {
    const tokens = await prisma.pushToken.findMany({
      where: { userId },
      select: { token: true },
    });
    if (tokens.length === 0) return;

    client ??= new JWT({
      email: sa.client_email,
      key: sa.private_key,
      scopes: ["https://www.googleapis.com/auth/firebase.messaging"],
    });
    const { token: accessToken } = await client.getAccessToken();
    if (!accessToken) return;

    await Promise.all(
      tokens.map(async ({ token }) => {
        const res = await fetch(
          `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              message: {
                token,
                notification: { title: message.title, body: message.body },
                data: message.url ? { url: message.url } : {},
                android: {
                  priority: "high",
                  notification: { channel_id: "social", sound: "default" },
                },
              },
            }),
          },
        );
        if (res.status === 404 || res.status === 400) {
          const body = await res.text();
          if (body.includes("UNREGISTERED") || body.includes("INVALID_ARGUMENT")) {
            await prisma.pushToken.deleteMany({ where: { token } });
          }
        } else if (!res.ok) {
          console.error("[push] FCM", res.status, await res.text());
        }
      }),
    );
  } catch (err) {
    console.error("[push] send failed", err);
  }
}
