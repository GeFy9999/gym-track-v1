import { prisma } from "../prisma.js";
import { notifyUsers } from "./liveEvents.js";
import { sendPush } from "./push.js";

// A short piece of news for one user: shown at once in the app if it's
// open (live "notice" event), and as a push notification on their phone.

type Text = { title: string; body: string };

const SOCIAL = {
  fr: {
    friendRequest: (n: string): Text => ({
      title: "Nouvelle demande d'ami 👋",
      body: `${n} veut être ton ami sur GymsTrack.`,
    }),
    friendAccepted: (n: string): Text => ({
      title: "Demande acceptée 🎉",
      body: `${n} a accepté ta demande d'ami.`,
    }),
  },
  en: {
    friendRequest: (n: string): Text => ({
      title: "New friend request 👋",
      body: `${n} wants to be your friend on GymsTrack.`,
    }),
    friendAccepted: (n: string): Text => ({
      title: "Request accepted 🎉",
      body: `${n} accepted your friend request.`,
    }),
  },
};

export type SocialNotice = keyof typeof SOCIAL.fr;

// `to` hears about `fromName`'s action; tapping it opens `url`.
export async function notifySocial(
  to: string,
  kind: SocialNotice,
  fromName: string,
  url: string,
) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: to },
      select: { language: true },
    });
    if (!user) return;
    const text = (user.language === "en" ? SOCIAL.en : SOCIAL.fr)[kind](fromName);
    notifyUsers([to], "notice", { kind, url, ...text });
    await sendPush(to, { ...text, url });
  } catch (err) {
    console.error("[notify] failed", err);
  }
}
