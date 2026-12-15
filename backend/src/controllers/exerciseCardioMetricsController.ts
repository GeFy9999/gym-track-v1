import express from "express";
import {
  authMiddleware,
  type AuthRequest,
} from "../middleware/authMiddleware.js";
import { prisma } from "../prisma.js";
import { sendServerError } from "../utils/errorResponse.js";

export const exerciseCardioMetricsRouter = express.Router();

// What a cardio set can log: a count (reps, punches…), a distance, a time,
// the pace worked out from the last two, and floors and steps climbed.
export const CARDIO_METRICS = [
  "COUNT",
  "DISTANCE",
  "TIME",
  "PACE",
  "FLOORS",
  "STEPS",
] as const;
type CardioMetric = (typeof CARDIO_METRICS)[number];

const isCardioMetric = (v: unknown): v is CardioMetric =>
  CARDIO_METRICS.includes(v as CardioMetric);

// Stored in a fixed order, without duplicates; PACE brings the distance and
// the time it is worked out from.
export function normalizeMetrics(input: unknown): CardioMetric[] | null {
  if (!Array.isArray(input) || !input.every(isCardioMetric)) return null;
  const chosen = new Set<CardioMetric>(input);
  if (chosen.has("PACE")) {
    chosen.add("DISTANCE");
    chosen.add("TIME");
  }
  const metrics = CARDIO_METRICS.filter((m) => chosen.has(m));
  return metrics.length > 0 ? metrics : null;
}

const parse = (stored: string) =>
  stored.split(",").filter(isCardioMetric);

// GET /api/exercise-cardio-metrics - the user's own per-exercise choices
exerciseCardioMetricsRouter.get(
  "/",
  authMiddleware,
  async (req: AuthRequest, res) => {
    try {
      const rows = await prisma.exerciseCardioMetrics.findMany({
        where: { userId: req.userId! },
        select: { exerciseId: true, metrics: true },
      });
      return res
        .status(200)
        .json(rows.map((r) => ({ exerciseId: r.exerciseId, metrics: parse(r.metrics) })));
    } catch (error) {
      return sendServerError(res, error);
    }
  },
);

// PUT /api/exercise-cardio-metrics - sets (or, with metrics: null, resets
// to the default) what the user logs for one exercise.
exerciseCardioMetricsRouter.put(
  "/",
  authMiddleware,
  async (req: AuthRequest, res) => {
    try {
      const userId = req.userId!;
      const { exerciseId, metrics } = req.body ?? {};

      if (typeof exerciseId !== "string" || !exerciseId) {
        return res.status(400).json({ error: "exerciseId requis" });
      }

      const exercise = await prisma.exercise.findUnique({
        where: { id: exerciseId },
      });
      if (!exercise) {
        return res.status(404).json({ error: "Exercice introuvable" });
      }

      if (metrics === null) {
        await prisma.exerciseCardioMetrics.deleteMany({
          where: { userId, exerciseId },
        });
        return res.status(200).json({ exerciseId, metrics: null });
      }

      const normalized = normalizeMetrics(metrics);
      if (!normalized) {
        return res.status(400).json({ error: "metrics invalide" });
      }

      const stored = normalized.join(",");
      await prisma.exerciseCardioMetrics.upsert({
        where: { userId_exerciseId: { userId, exerciseId } },
        create: { userId, exerciseId, metrics: stored },
        update: { metrics: stored },
      });
      return res.status(200).json({ exerciseId, metrics: normalized });
    } catch (error) {
      return sendServerError(res, error);
    }
  },
);
