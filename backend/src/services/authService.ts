import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import {
  getUserByEmail,
  insertUser,
} from "../repositories/databaseRepository.js";
import { prisma } from "../prisma.js";
import { Resend } from "resend";
import {
  activeLoyaltyDiscountCents,
  computeLoyaltyDiscountCents,
  googlePlayLoyaltyUpgradeProductId,
} from "../utils/loyalty.js";

const resend = new Resend(process.env.RESEND_API_KEY);
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const toPublicUser = (user: {
  id: string;
  email: string;
  name: string;
  recoveryEmail: string | null;
  weightUnit: string;
  distanceUnit: string | null;
  restTimerSeconds: number;
  restTimerEnabled: boolean;
  barbellModeEnabled: boolean;
  language: string;
  authProvider: string;
  isPro: boolean;
  proCurrentPeriodEnd: Date | null;
  proInterval: string | null;
  loyaltyPeriodsPaid: number;
  billingProvider: string;
  emailVerified: boolean;
  hasUsedTrial: boolean;
  proProductId: string | null;
  loyaltyLastRenewalAt: Date | null;
}) => ({
  id: user.id,
  email: user.email,
  name: user.name,
  recoveryEmail: user.recoveryEmail,
  weightUnit: user.weightUnit,
  distanceUnit: user.distanceUnit ?? (user.weightUnit === "kg" ? "km" : "mi"),
  restTimerSeconds: user.restTimerSeconds,
  restTimerEnabled: user.restTimerEnabled,
  barbellModeEnabled: user.barbellModeEnabled,
  language: user.language,
  authProvider: user.authProvider,
  isPro: user.isPro,
  proCurrentPeriodEnd: user.proCurrentPeriodEnd,
  proInterval: user.proInterval,
  loyaltyPeriodsPaid: user.loyaltyPeriodsPaid,
  billingProvider: user.billingProvider,
  emailVerified: user.emailVerified,
  hasUsedTrial: user.hasUsedTrial,
  proProductId: user.proProductId,
  // Google Play only: the cheaper loyalty tier the subscriber has earned
  // but isn't on yet — the app offers to switch to it (see loyalty.ts).
  loyaltyUpgradeProductId: googlePlayLoyaltyUpgradeProductId(user),
  // What they pay less right now (≠ earned on Google Play until the earned
  // tier is activated) — the Profile card's "current" amount.
  loyaltyActiveDiscountCents: activeLoyaltyDiscountCents(user),
  // When the last paid renewal happened — the app times its "activate your
  // discount" phone reminders from it.
  loyaltyLastRenewalAt: user.loyaltyLastRenewalAt,
  loyaltyDiscountCents: computeLoyaltyDiscountCents(
    user.loyaltyPeriodsPaid,
    user.proInterval,
  ),
});

// Signing up never logs in and answers the same whether or not the email is
// already taken — otherwise the form tells anyone which emails have an
// account. The new account is usable once its email is confirmed (login is
// refused until then); for an existing address, its owner gets an email
// instead.
export const register = async (payload: {
  email: string;
  password: string;
  name: string;
  language?: string;
}) => {
  const language = payload.language === "en" ? "en" : "fr";
  // Hashed whatever happens, so both branches take about as long.
  const hashed = await bcrypt.hash(payload.password, 10);

  const existing = await getUserByEmail(payload.email);
  if (existing) {
    if (!existing.emailVerified) {
      // Never confirmed: just send a fresh link (the original password stays).
      await resendVerificationEmail(existing.id);
    } else {
      await sendAccountExistsEmail(existing.email, existing.language);
    }
    return { pending: true as const };
  }

  const verificationToken = crypto.randomUUID();
  const verificationTokenExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);

  const user = await insertUser({
    email: payload.email,
    password: hashed,
    name: payload.name,
    // The client detects the browser's locale and passes it along so a new
    // account starts in the visitor's language instead of always "fr".
    language,
    emailVerified: false,
    verificationToken,
    verificationTokenExpiry,
  });

  await sendVerificationEmail(user.email, language, verificationToken);

  return { pending: true as const };
};

export class EmailNotVerifiedError extends Error {
  constructor() {
    super("Confirme ton courriel avant de te connecter. Vérifie ta boîte de réception.");
  }
}

export const login = async (payload: { email: string; password: string }) => {
  const user = await getUserByEmail(payload.email);
  if (!user) throw new Error("Email ou mot de passe incorrect");

  const valid = await bcrypt.compare(payload.password, user.password);
  if (!valid) throw new Error("Email ou mot de passe incorrect");
  // Only after the password matched, so this reveals nothing to someone
  // who doesn't already own the account.
  if (!user.emailVerified) throw new EmailNotVerifiedError();

  const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET!, {
    expiresIn: "7d",
  });

  return {
    token,
    user: toPublicUser(user),
  };
};

export const googleLogin = async (credential: string, language?: string) => {
  const ticket = await googleClient.verifyIdToken({
    idToken: credential,
    audience: process.env.GOOGLE_CLIENT_ID!,
  });

  const payload = ticket.getPayload();
  if (!payload || !payload.email) {
    throw new Error("Token Google invalide");
  }

  const email: string = payload.email;
  const name = String(payload.name || email.split("@")[0]);

  let user = await getUserByEmail(email);
  const isNewUser = !user;

  if (!user) {
    const randomPassword = await bcrypt.hash(
      String(payload.sub) + Date.now(),
      10,
    );
    user = await insertUser({
      email,
      password: randomPassword,
      name,
      authProvider: "google",
      language: language === "en" ? "en" : "fr",
      // Google has already verified this address, so skip our own
      // verification email entirely for this signup path.
      emailVerified: true,
    });
  }

  const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET!, {
    expiresIn: "7d",
  });

  return {
    token,
    isNewUser,
    user: toPublicUser(user),
  };
};

export const changePassword = async (
  userId: string,
  currentPassword: string | null,
  newPassword: string,
) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new Error("Utilisateur introuvable");

  if (user.authProvider === "email") {
    if (!currentPassword) throw new Error("Mot de passe actuel requis");
    const valid = await bcrypt.compare(currentPassword, user.password);
    if (!valid) throw new Error("Mot de passe actuel incorrect");
  }

  const hashed = await bcrypt.hash(newPassword, 10);
  await prisma.user.update({
    where: { id: userId },
    data: { password: hashed },
  });
};

export const deleteAccount = async (userId: string) => {
  await prisma.set.deleteMany({
    where: { sessionExercise: { session: { userId } } },
  });
  await prisma.sessionExercise.deleteMany({
    where: { session: { userId } },
  });
  await prisma.session.deleteMany({ where: { userId } });
  await prisma.bodyWeight.deleteMany({ where: { userId } });
  await prisma.schedule.deleteMany({ where: { userId } });
  await prisma.trackedExercise.deleteMany({ where: { userId } });
  await prisma.exerciseNote.deleteMany({ where: { userId } });
  await prisma.exerciseLoadingType.deleteMany({ where: { userId } });
  // Their items go with them (cascade).
  await prisma.exercisePreset.deleteMany({ where: { userId } });
  await prisma.progressPhoto.deleteMany({ where: { userId } });
  // Their custom exercises go too — except one another user still
  // references (possible from before custom exercises were private), which
  // the foreign key's SetNull just detaches from the deleted account.
  await prisma.exercise.deleteMany({
    where: {
      userId,
      sessionExercises: { none: {} },
      trackedBy: { none: {} },
      notes: { none: {} },
      loadingTypeOverrides: { none: {} },
    },
  });
  await prisma.user.delete({ where: { id: userId } });
};

export const updateRecoveryEmail = async (
  userId: string,
  recoveryEmail: string,
) => {
  await prisma.user.update({
    where: { id: userId },
    data: { recoveryEmail },
  });
};

export const updateDistanceUnit = async (userId: string, distanceUnit: string) => {
  await prisma.user.update({ where: { id: userId }, data: { distanceUnit } });
};

export const updateWeightUnit = async (userId: string, weightUnit: string) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new Error("Utilisateur introuvable");

  const currentUnit = user.weightUnit;
  if (currentUnit === weightUnit) return;

  const factor = weightUnit === "kg" ? 0.453592 : 2.20462;

  const sets = await prisma.set.findMany({
    where: { sessionExercise: { session: { userId } } },
  });

  for (const set of sets) {
    await prisma.set.update({
      where: { id: set.id },
      data: { weight: Math.round(set.weight * factor) },
    });
  }

  const weights = await prisma.bodyWeight.findMany({
    where: { userId },
  });

  for (const w of weights) {
    await prisma.bodyWeight.update({
      where: { id: w.id },
      data: { value: Math.round(w.value * factor) },
    });
  }

  await prisma.user.update({
    where: { id: userId },
    data: { weightUnit },
  });
};

export const updateRestTimer = async (
  userId: string,
  restTimerSeconds: number,
) => {
  await prisma.user.update({
    where: { id: userId },
    data: { restTimerSeconds },
  });
};

export const updateRestTimerEnabled = async (
  userId: string,
  restTimerEnabled: boolean,
) => {
  await prisma.user.update({
    where: { id: userId },
    data: { restTimerEnabled },
  });
};

export const REFERRAL_SOURCES = [
  "google_play",
  "tiktok",
  "youtube",
  "instagram",
  "google_search",
  "friend",
  "other",
] as const;

// Only the first answer counts: a later questionnaire (new device,
// reinstall) never overwrites it.
export const setReferralSource = async (userId: string, source: string) => {
  await prisma.user.updateMany({
    where: { id: userId, referralSource: null },
    data: { referralSource: source },
  });
};

export const updateLanguage = async (userId: string, language: string) => {
  await prisma.user.update({
    where: { id: userId },
    data: { language },
  });
};

export const updateBarbellModeEnabled = async (
  userId: string,
  barbellModeEnabled: boolean,
) => {
  await prisma.user.update({
    where: { id: userId },
    data: { barbellModeEnabled },
  });
};

export const getMe = async (userId: string) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new Error("Utilisateur introuvable");

  return toPublicUser(user);
};

// There's no HTTP request context for this email (it's sent from an async
// background flow, not a page render), so the language can't come from a
// browser header — it has to come from the user's saved DB preference.
const RESET_EMAIL_CONTENT = {
  fr: {
    subject: "Réinitialiser ton mot de passe — GymsTrack",
    heading: "Réinitialisation du mot de passe",
    body: "Clique sur le lien ci-dessous pour réinitialiser ton mot de passe :",
    button: "Réinitialiser mon mot de passe",
    expiry: "Ce lien expire dans 1 heure.",
    ignore: "Si tu n'as pas demandé cette réinitialisation, ignore ce courriel.",
  },
  en: {
    subject: "Reset your password — GymsTrack",
    heading: "Password reset",
    body: "Click the link below to reset your password:",
    button: "Reset my password",
    expiry: "This link expires in 1 hour.",
    ignore: "If you didn't request this reset, just ignore this email.",
  },
} as const;

export const forgotPassword = async (email: string) => {
  const user = await getUserByEmail(email);
  // Deliberately silent no-op for an unknown email — responding differently
  // here would let an attacker enumerate which emails have an account.
  if (!user) return;

  const token = crypto.randomUUID();
  const expiry = new Date(Date.now() + 60 * 60 * 1000);

  await prisma.user.update({
    where: { id: user.id },
    data: { resetToken: token, resetTokenExpiry: expiry },
  });

  const resetUrl = `${process.env.FRONTEND_URL}/reset-password?token=${token}`;
  const content = RESET_EMAIL_CONTENT[user.language === "en" ? "en" : "fr"];

  await resend.emails.send({
    from: "GymsTrack <noreply@gymstrack.com>",
    to: email,
    subject: content.subject,
    html: `
      <h2>${content.heading}</h2>
      <p>${content.body}</p>
      <a href="${resetUrl}" style="display:inline-block;background:#f97316;color:white;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold;">
        ${content.button}
      </a>
      <p style="color:#888;margin-top:16px;">${content.expiry}</p>
      <p style="color:#888;">${content.ignore}</p>
    `,
  });
};

export const resetPassword = async (token: string, newPassword: string) => {
  if (typeof token !== "string" || typeof newPassword !== "string" || !token) {
    throw new Error("Lien expiré ou invalide");
  }
  const user = await prisma.user.findFirst({
    where: {
      resetToken: token,
      resetTokenExpiry: { gt: new Date() },
    },
  });

  if (!user) throw new Error("Lien expiré ou invalide");

  const samePassword = await bcrypt.compare(newPassword, user.password);
  if (samePassword)
    throw new Error("Le nouveau mot de passe doit être différent de l'ancien");

  const hashed = await bcrypt.hash(newPassword, 10);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      password: hashed,
      resetToken: null,
      resetTokenExpiry: null,
    },
  });
};

const VERIFICATION_EMAIL_CONTENT = {
  fr: {
    subject: "Confirme ton adresse courriel — GymsTrack",
    heading: "Bienvenue sur GymsTrack !",
    body: "Clique sur le bouton ci-dessous pour confirmer ton adresse courriel et activer ton compte :",
    button: "Confirmer mon courriel",
    expiry: "Ce lien expire dans 24 heures.",
    ignore: "Si tu n'as pas créé de compte GymsTrack, ignore ce courriel.",
  },
  en: {
    subject: "Confirm your email — GymsTrack",
    heading: "Welcome to GymsTrack!",
    body: "Click the button below to confirm your email address and activate your account:",
    button: "Confirm my email",
    expiry: "This link expires in 24 hours.",
    ignore: "If you didn't create a GymsTrack account, just ignore this email.",
  },
} as const;

const ACCOUNT_EXISTS_EMAIL_CONTENT = {
  fr: {
    subject: "Tu as déjà un compte — GymsTrack",
    heading: "Tu as déjà un compte GymsTrack",
    body: "Quelqu'un (probablement toi) a essayé de créer un compte avec cette adresse, mais elle est déjà utilisée. Connecte-toi avec ton mot de passe, ou réinitialise-le si tu l'as oublié.",
    button: "Réinitialiser mon mot de passe",
    ignore: "Si ce n'était pas toi, ignore ce courriel : ton compte n'a pas été modifié.",
  },
  en: {
    subject: "You already have an account — GymsTrack",
    heading: "You already have a GymsTrack account",
    body: "Someone (probably you) tried to sign up with this address, but it's already in use. Log in with your password, or reset it if you forgot it.",
    button: "Reset my password",
    ignore: "If this wasn't you, just ignore this email — your account hasn't changed.",
  },
} as const;

const sendAccountExistsEmail = async (email: string, language: string) => {
  const content = ACCOUNT_EXISTS_EMAIL_CONTENT[language === "en" ? "en" : "fr"];
  const resetUrl = `${process.env.FRONTEND_URL}/forgot-password`;

  await resend.emails.send({
    from: "GymsTrack <noreply@gymstrack.com>",
    to: email,
    subject: content.subject,
    html: `
      <h2>${content.heading}</h2>
      <p>${content.body}</p>
      <a href="${resetUrl}" style="display:inline-block;background:#f97316;color:white;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold;">
        ${content.button}
      </a>
      <p style="color:#888;margin-top:16px;">${content.ignore}</p>
    `,
  });
};

const sendVerificationEmail = async (
  email: string,
  language: string,
  verificationToken: string,
) => {
  const verifyUrl = `${process.env.FRONTEND_URL}/verify-email?token=${verificationToken}`;
  const content = VERIFICATION_EMAIL_CONTENT[language === "en" ? "en" : "fr"];

  await resend.emails.send({
    from: "GymsTrack <noreply@gymstrack.com>",
    to: email,
    subject: content.subject,
    html: `
      <h2>${content.heading}</h2>
      <p>${content.body}</p>
      <a href="${verifyUrl}" style="display:inline-block;background:#f97316;color:white;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold;">
        ${content.button}
      </a>
      <p style="color:#888;margin-top:16px;">${content.expiry}</p>
      <p style="color:#888;">${content.ignore}</p>
    `,
  });
};

export const verifyEmail = async (token: string) => {
  if (typeof token !== "string" || !token) {
    throw new Error("Lien expiré ou invalide");
  }
  const user = await prisma.user.findFirst({
    where: {
      verificationToken: token,
      verificationTokenExpiry: { gt: new Date() },
    },
  });

  if (!user) throw new Error("Lien expiré ou invalide");

  // Confirms the address only — it doesn't log in: the link may be opened
  // anywhere (another device, a browser instead of the app), and whoever
  // holds it shouldn't get a session. The user goes back to the app and
  // signs in there.
  await prisma.user.update({
    where: { id: user.id },
    data: {
      emailVerified: true,
      verificationToken: null,
      verificationTokenExpiry: null,
    },
  });

  return { verified: true as const };
};

// "Didn't get the email?" from the login / pending screens, where there's no
// session yet. Silent whatever the address, like forgot-password.
export const resendVerificationEmailByAddress = async (email: string) => {
  const user = await getUserByEmail(email);
  if (!user || user.emailVerified) return;
  await resendVerificationEmail(user.id);
};

export const resendVerificationEmail = async (userId: string) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new Error("Utilisateur introuvable");
  if (user.emailVerified) return;

  const verificationToken = crypto.randomUUID();
  const verificationTokenExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);

  await prisma.user.update({
    where: { id: user.id },
    data: { verificationToken, verificationTokenExpiry },
  });

  await sendVerificationEmail(user.email, user.language, verificationToken);
};
