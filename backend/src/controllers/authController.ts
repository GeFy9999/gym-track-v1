import express from "express";
import {
  register,
  login,
  googleLogin,
  changePassword,
  deleteAccount,
  updateRecoveryEmail,
  updateWeightUnit,
  updateDistanceUnit,
  updateRestTimer,
  updateRestTimerEnabled,
  updateBarbellModeEnabled,
  updateLanguage,
  setReferralSource,
  REFERRAL_SOURCES,
  forgotPassword,
  resetPassword,
  getMe,
  verifyEmail,
  resendVerificationEmail,
  resendVerificationEmailByAddress,
  EmailNotVerifiedError,
} from "../services/authService.js";
import {
  authMiddleware,
  type AuthRequest,
} from "../middleware/authMiddleware.js";
import {
  authLimiter,
  passwordResetLimiter,
} from "../middleware/rateLimiters.js";
import { sendServerError } from "../utils/errorResponse.js";

export const authRouter = express.Router();

// JSON bodies can carry objects where a string is expected; passed into a
// Prisma `where`, `{ "not": "" }` would act as a query operator instead of a
// value. Every credential/token field must be checked to be a plain string.
const isString = (v: unknown): v is string => typeof v === "string";

// POST /api/auth/register
authRouter.post("/register", authLimiter, async (req, res) => {
  try {
    const { email, password, name, language } = req.body;
    if (!email) return res.status(400).json({ error: "Email requis" });
    if (!password)
      return res.status(400).json({ error: "Mot de passe requis" });
    if (!name) return res.status(400).json({ error: "Nom requis" });
    if (!isString(email) || !isString(password) || !isString(name)) {
      return res.status(400).json({ error: "Requête invalide" });
    }

    const result = await register({ email, password, name, language });
    return res.status(201).json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return res.status(400).json({ error: message });
  }
});

// POST /api/auth/login
authRouter.post("/login", authLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email) return res.status(400).json({ error: "Email requis" });
    if (!password)
      return res.status(400).json({ error: "Mot de passe requis" });
    if (!isString(email) || !isString(password)) {
      return res.status(400).json({ error: "Requête invalide" });
    }

    const result = await login({ email, password });
    return res.status(200).json(result);
  } catch (error) {
    if (error instanceof EmailNotVerifiedError) {
      return res
        .status(403)
        .json({ error: error.message, emailNotVerified: true });
    }
    const message = error instanceof Error ? error.message : String(error);
    return res.status(400).json({ error: message });
  }
});

// POST /api/auth/google
authRouter.post("/google", authLimiter, async (req, res) => {
  try {
    const { credential, language } = req.body;
    if (!credential)
      return res.status(400).json({ error: "Token Google requis" });
    if (!isString(credential)) {
      return res.status(400).json({ error: "Requête invalide" });
    }

    const result = await googleLogin(credential, language);
    return res.status(200).json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return res.status(400).json({ error: message });
  }
});

// POST /api/auth/change-password
authRouter.post(
  "/change-password",
  authMiddleware,
  async (req: AuthRequest, res) => {
    try {
      const userId = req.userId!;
      const { currentPassword, newPassword } = req.body;

      if (!isString(currentPassword) || !isString(newPassword) || !currentPassword || !newPassword) {
        return res
          .status(400)
          .json({ error: "Les deux mots de passe sont requis" });
      }

      if (newPassword.length < 8) {
        return res.status(400).json({
          error: "Le nouveau mot de passe doit contenir au moins 8 caractères",
        });
      }

      await changePassword(userId, currentPassword, newPassword);
      return res.status(200).json({ message: "Mot de passe modifié" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return res.status(400).json({ error: message });
    }
  },
);

// DELETE /api/auth/delete-account
authRouter.delete(
  "/delete-account",
  authMiddleware,
  async (req: AuthRequest, res) => {
    try {
      const userId = req.userId!;
      await deleteAccount(userId);
      return res.status(200).json({ message: "Compte supprimé" });
    } catch (error) {
      return sendServerError(res, error);
    }
  },
);

// PATCH /api/auth/recovery-email
authRouter.patch(
  "/recovery-email",
  authMiddleware,
  async (req: AuthRequest, res) => {
    try {
      const userId = req.userId!;
      const { recoveryEmail } = req.body;

      if (!recoveryEmail || !isString(recoveryEmail)) {
        return res.status(400).json({ error: "Courriel requis" });
      }

      await updateRecoveryEmail(userId, recoveryEmail);
      return res
        .status(200)
        .json({ message: "Courriel de récupération mis à jour" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return res.status(400).json({ error: message });
    }
  },
);

// PATCH /api/auth/weight-unit
authRouter.patch(
  "/weight-unit",
  authMiddleware,
  async (req: AuthRequest, res) => {
    try {
      const userId = req.userId!;
      const { weightUnit } = req.body;

      if (!weightUnit || !["lb", "kg"].includes(weightUnit)) {
        return res.status(400).json({ error: "Unité invalide (lb ou kg)" });
      }

      await updateWeightUnit(userId, weightUnit);
      return res.status(200).json({ message: "Unité mise à jour" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return res.status(400).json({ error: message });
    }
  },
);

// PATCH /api/auth/distance-unit - km or miles, for cardio distances
authRouter.patch(
  "/distance-unit",
  authMiddleware,
  async (req: AuthRequest, res) => {
    try {
      const { distanceUnit } = req.body ?? {};
      if (!["km", "mi"].includes(distanceUnit)) {
        return res.status(400).json({ error: "Unité invalide (km ou mi)" });
      }
      await updateDistanceUnit(req.userId!, distanceUnit);
      return res.status(200).json({ message: "Unité mise à jour" });
    } catch (error) {
      return sendServerError(res, error);
    }
  },
);

// PATCH /api/auth/rest-timer
authRouter.patch(
  "/rest-timer",
  authMiddleware,
  async (req: AuthRequest, res) => {
    try {
      const userId = req.userId!;
      const { restTimerSeconds } = req.body;

      if (
        typeof restTimerSeconds !== "number" ||
        restTimerSeconds < 5 ||
        restTimerSeconds > 600
      ) {
        return res
          .status(400)
          .json({ error: "Durée invalide (entre 5 et 600 secondes)" });
      }

      await updateRestTimer(userId, restTimerSeconds);
      return res.status(200).json({ message: "Timer de repos mis à jour" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return res.status(400).json({ error: message });
    }
  },
);

// PATCH /api/auth/rest-timer-enabled
authRouter.patch(
  "/rest-timer-enabled",
  authMiddleware,
  async (req: AuthRequest, res) => {
    try {
      const userId = req.userId!;
      const { restTimerEnabled } = req.body;

      if (typeof restTimerEnabled !== "boolean") {
        return res.status(400).json({ error: "Valeur booléenne requise" });
      }

      await updateRestTimerEnabled(userId, restTimerEnabled);
      return res.status(200).json({ message: "Préférence mise à jour" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return res.status(400).json({ error: message });
    }
  },
);

// PATCH /api/auth/barbell-mode-enabled
authRouter.patch(
  "/barbell-mode-enabled",
  authMiddleware,
  async (req: AuthRequest, res) => {
    try {
      const userId = req.userId!;
      const { barbellModeEnabled } = req.body;

      if (typeof barbellModeEnabled !== "boolean") {
        return res.status(400).json({ error: "Valeur booléenne requise" });
      }

      await updateBarbellModeEnabled(userId, barbellModeEnabled);
      return res.status(200).json({ message: "Préférence mise à jour" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return res.status(400).json({ error: message });
    }
  },
);

// PATCH /api/auth/referral-source
authRouter.patch(
  "/referral-source",
  authMiddleware,
  async (req: AuthRequest, res) => {
    try {
      const userId = req.userId!;
      const { referralSource } = req.body;

      if (!(REFERRAL_SOURCES as readonly unknown[]).includes(referralSource)) {
        return res.status(400).json({ error: "Source invalide" });
      }

      await setReferralSource(userId, referralSource);
      return res.status(200).json({ message: "Source enregistrée" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return res.status(400).json({ error: message });
    }
  },
);

// PATCH /api/auth/language
authRouter.patch(
  "/language",
  authMiddleware,
  async (req: AuthRequest, res) => {
    try {
      const userId = req.userId!;
      const { language } = req.body;

      if (!language || !["fr", "en"].includes(language)) {
        return res.status(400).json({ error: "Langue invalide (fr ou en)" });
      }

      await updateLanguage(userId, language);
      return res.status(200).json({ message: "Langue mise à jour" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return res.status(400).json({ error: message });
    }
  },
);

// GET /api/auth/me
authRouter.get("/me", authMiddleware, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const user = await getMe(userId);
    return res.status(200).json({ user });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return res.status(400).json({ error: message });
  }
});

// POST /api/auth/forgot-password
authRouter.post("/forgot-password", passwordResetLimiter, async (req, res) => {
  try {
    const { email } = req.body;
    if (!email || !isString(email))
      return res.status(400).json({ error: "Courriel requis" });

    await forgotPassword(email);
    return res.status(200).json({ message: "Courriel envoyé" });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return res.status(400).json({ error: message });
  }
});

// POST /api/auth/reset-password
authRouter.post("/reset-password", passwordResetLimiter, async (req, res) => {
  try {
    const { token, newPassword } = req.body;
    if (!isString(token) || !isString(newPassword) || !token || !newPassword) {
      return res.status(400).json({ error: "Token et mot de passe requis" });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({
        error: "Le nouveau mot de passe doit contenir au moins 8 caractères",
      });
    }

    await resetPassword(token, newPassword);
    return res.status(200).json({ message: "Mot de passe réinitialisé" });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return res.status(400).json({ error: message });
  }
});

// POST /api/auth/verify-email
authRouter.post("/verify-email", async (req, res) => {
  try {
    const { token } = req.body;
    if (!token || !isString(token))
      return res.status(400).json({ error: "Token requis" });

    const result = await verifyEmail(token);
    return res.status(200).json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return res.status(400).json({ error: message });
  }
});

// POST /api/auth/resend-verification-email — no session needed (signup
// doesn't log in anymore). Always answers the same, like forgot-password.
authRouter.post(
  "/resend-verification-email",
  passwordResetLimiter,
  async (req, res) => {
    try {
      const { email } = req.body ?? {};
      if (!email || !isString(email))
        return res.status(400).json({ error: "Courriel requis" });

      await resendVerificationEmailByAddress(email);
      return res.status(200).json({ message: "Courriel envoyé" });
    } catch (error) {
      return sendServerError(res, error);
    }
  },
);

// POST /api/auth/resend-verification
authRouter.post(
  "/resend-verification",
  passwordResetLimiter,
  authMiddleware,
  async (req: AuthRequest, res) => {
    try {
      const userId = req.userId!;
      await resendVerificationEmail(userId);
      return res.status(200).json({ message: "Courriel envoyé" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return res.status(400).json({ error: message });
    }
  },
);
