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
import { prisma } from "../prisma.js";
import { optionalString } from "../utils/requestBody.js";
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
