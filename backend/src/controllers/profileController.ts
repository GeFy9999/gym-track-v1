import express from "express";
import {
  authMiddleware,
  type AuthRequest,
} from "../middleware/authMiddleware.js";
import {
  MAX_CHARTS,
  buildProfile,
  chartOptions,
} from "../services/profileService.js";
import sharp from "sharp";
import { prisma } from "../prisma.js";
import { optionalString } from "../utils/requestBody.js";
import { areFriends } from "../services/socialService.js";
import { sendServerError } from "../utils/errorResponse.js";

export const profileRouter = express.Router();

// GET /api/profile/me - the signed-in user's profile page.
profileRouter.get("/me", authMiddleware, async (req: AuthRequest, res) => {
  try {
    const profile = await buildProfile(req.userId!);
    if (!profile) return res.status(404).json({ error: "Utilisateur introuvable" });
    return res.status(200).json(profile);
  } catch (error) {
    return sendServerError(res, error);
  }
});

// GET /api/profile/chart-options - exercises a progress chart can be added
// for (the ones the user has lifted a weight on).
profileRouter.get(
  "/chart-options",
  authMiddleware,
  async (req: AuthRequest, res) => {
    try {
      return res.status(200).json(await chartOptions(req.userId!));
    } catch (error) {
      return sendServerError(res, error);
    }
  },
);

// POST /api/profile/charts - { exerciseId } adds that exercise's progress
// chart to the profile. Returns the updated profile.
profileRouter.post("/charts", authMiddleware, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const exerciseId = optionalString(req.body?.exerciseId);
    if (!exerciseId) return res.status(400).json({ error: "exerciseId requis" });

    const exercise = await prisma.exercise.findFirst({
      where: { id: exerciseId, OR: [{ isCustom: false }, { userId }] },
      select: { id: true },
    });
    if (!exercise) return res.status(404).json({ error: "Exercice introuvable" });

    const existing = await prisma.profileChart.count({ where: { userId } });
    const already = await prisma.profileChart.findUnique({
      where: { userId_exerciseId: { userId, exerciseId } },
    });
    if (!already) {
      if (existing >= MAX_CHARTS) {
        return res.status(400).json({ error: "Trop de graphiques" });
      }
      await prisma.profileChart.create({ data: { userId, exerciseId } });
    }
    return res.status(already ? 200 : 201).json(await buildProfile(userId));
  } catch (error) {
    return sendServerError(res, error);
  }
});

// DELETE /api/profile/charts/:exerciseId - takes that chart off the profile.
// Returns the updated profile.
profileRouter.delete(
  "/charts/:exerciseId",
  authMiddleware,
  async (req: AuthRequest, res) => {
    try {
      const userId = req.userId!;
      await prisma.profileChart.deleteMany({
        where: { userId, exerciseId: req.params.exerciseId as string },
      });
      return res.status(200).json(await buildProfile(userId));
    } catch (error) {
      return sendServerError(res, error);
    }
  },
);

// Up to ~8 MB of image (the app sends it as base64).
const MAX_AVATAR_BYTES = 8 * 1024 * 1024;
const AVATAR_SIZE = 320;

// POST /api/profile/avatar - { data: base64 or data URL of an image }. Kept
// as a 320x320 WebP; the original is never stored.
profileRouter.post("/avatar", authMiddleware, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const raw = typeof req.body?.data === "string" ? req.body.data : "";
    const base64 = raw.replace(/^data:image\/[a-z+.-]+;base64,/i, "");
    const input = Buffer.from(base64, "base64");
    if (input.length === 0 || input.length > MAX_AVATAR_BYTES) {
      return res.status(400).json({ error: "Image invalide" });
    }
    let data: Uint8Array<ArrayBuffer>;
    try {
      data = await sharp(input, { limitInputPixels: 50_000_000 })
        .rotate() // honours the phone's EXIF orientation
        .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: "cover" })
        .webp({ quality: 82 })
        .toBuffer()
        .then((b) => new Uint8Array(b));
    } catch {
      return res.status(400).json({ error: "Image invalide" });
    }
    await prisma.userAvatar.upsert({
      where: { userId },
      update: { data },
      create: { userId, data },
    });
    return res.status(200).json(await buildProfile(userId));
  } catch (error) {
    return sendServerError(res, error);
  }
});

// DELETE /api/profile/avatar - back to initials.
profileRouter.delete("/avatar", authMiddleware, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    await prisma.userAvatar.deleteMany({ where: { userId } });
    return res.status(200).json(await buildProfile(userId));
  } catch (error) {
    return sendServerError(res, error);
  }
});

// GET /api/profile/:userId - a friend's profile. Anyone else's is "not
// found", whether or not the account exists.
profileRouter.get("/:userId", authMiddleware, async (req: AuthRequest, res) => {
  try {
    const me = req.userId!;
    const userId = req.params.userId as string;
    if (userId !== me && !(await areFriends(me, userId))) {
      return res.status(404).json({ error: "Profil introuvable" });
    }
    const profile = await buildProfile(userId);
    if (!profile) return res.status(404).json({ error: "Profil introuvable" });
    return res.status(200).json(profile);
  } catch (error) {
    return sendServerError(res, error);
  }
});
