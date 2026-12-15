import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import { API_URL } from "./api";

// Push notifications (Firebase Cloud Messaging) on Android: rival news and
// friend challenges, even with the app closed.
//
// Off unless the build says Firebase is set up (VITE_PUSH_ENABLED=true and
// android/app/google-services.json present): registering without it would
// crash the app.

const TOKEN_KEY = "pushToken";
let initialized = false;

export const pushAvailable = () =>
  Capacitor.isNativePlatform() && import.meta.env.VITE_PUSH_ENABLED === "true";

// Called once signed in. `openUrl` routes a tapped notification inside the
// app ("/rivals/…").
export async function initPush(openUrl: (url: string) => void) {
  if (!pushAvailable() || initialized) return;
  initialized = true;
  try {
    await PushNotifications.createChannel({
      id: "social",
      name: "Amis et rivaux",
      description: "Défis et progrès de tes rivaux",
      importance: 4,
    });

    await PushNotifications.addListener("registration", ({ value }) => {
      void saveToken(value);
    });
    await PushNotifications.addListener("registrationError", (err) => {
      console.error("[push] registration failed", err);
    });
    await PushNotifications.addListener("pushNotificationActionPerformed", (action) => {
      const url = action.notification.data?.url;
      if (typeof url === "string" && url.startsWith("/")) openUrl(url);
    });

    let { receive } = await PushNotifications.checkPermissions();
    if (receive === "prompt" || receive === "prompt-with-rationale") {
      receive = (await PushNotifications.requestPermissions()).receive;
    }
    if (receive === "granted") await PushNotifications.register();
  } catch (err) {
    console.error("[push] init failed", err);
  }
}

async function saveToken(token: string) {
  const auth = localStorage.getItem("token");
  if (!auth) return;
  try {
    const res = await fetch(`${API_URL}/push/token`, {
      method: "POST",
      headers: { Authorization: `Bearer ${auth}`, "Content-Type": "application/json" },
      body: JSON.stringify({ token, platform: Capacitor.getPlatform() }),
    });
    if (res.ok) localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Retried on the next launch (registration fires again).
  }
}

// On sign-out (before the auth token is cleared): this phone stops getting
// that account's pushes.
export async function forgetPushToken() {
  if (!pushAvailable()) return;
  const token = localStorage.getItem(TOKEN_KEY);
  const auth = localStorage.getItem("token");
  localStorage.removeItem(TOKEN_KEY);
  if (!token || !auth) return;
  try {
    await fetch(`${API_URL}/push/token`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${auth}`, "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
      keepalive: true,
    });
  } catch {
    // The server drops dead tokens on its own.
  }
}
