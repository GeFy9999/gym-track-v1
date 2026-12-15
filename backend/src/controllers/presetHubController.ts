import express from "express";
import {
  authMiddleware,
  type AuthRequest,
} from "../middleware/authMiddleware.js";
import { prisma } from "../prisma.js";
import { sendServerError } from "../utils/errorResponse.js";
import {
  GOAL_SCHEMES,
  PRESET_CATALOG,
  findCatalogPreset,
  type CatalogPreset,
} from "../services/presetCatalog.js";
import {
  MAX_PRESETS_PER_USER,
  parseName,
  presetInclude,
  toResponse,
} from "./exercisePresetController.js";

export const presetHubRouter = express.Router();

// A ready-made preset needs at least this many of its exercises in the
// catalog to be offered at all.
const MIN_EXERCISES = 2;

const exerciseSelect = {
  id: true,
  name: true,
  image: true,
  loadingType: true,
  trackingType: true,
  exerciseDbId: true,
  muscleGroup: { select: { name: true } },
} as const;

type HubExercise = {
  id: string;
  name: string;
  image: string | null;
  loadingType: string | null;
  trackingType: string | null;
};

// Every catalog preset's exercises, as rows of this database, in the
// catalog's order. Exercises missing here, or not in the preset's muscle
// group (the catalog moved them), are left out.
async function resolveCatalog(): Promise<Map<string, HubExercise[]>> {
  const dbIds = [...new Set(PRESET_CATALOG.flatMap((p) => p.exerciseDbIds))];
  const rows = await prisma.exercise.findMany({
    where: { exerciseDbId: { in: dbIds }, isCustom: false },
    select: exerciseSelect,
  });
  const byDbId = new Map(rows.map((r) => [r.exerciseDbId!, r]));

  const resolved = new Map<string, HubExercise[]>();
  for (const p of PRESET_CATALOG) {
    const exercises = p.exerciseDbIds
      .map((id) => byDbId.get(id))
      .filter((r) => r !== undefined && r.muscleGroup.name === p.muscleGroup)
      .map((r) => ({
        id: r!.id,
        name: r!.name,
        image: r!.image,
        loadingType: r!.loadingType,
        trackingType: r!.trackingType,
      }));
    if (exercises.length >= MIN_EXERCISES) resolved.set(p.key, exercises);
  }
  return resolved;
}

const toHubItem = (
  p: CatalogPreset,
  exercises: HubExercise[],
  addedPresetId: string | null,
) => ({
  key: p.key,
  muscleGroup: p.muscleGroup,
  goal: p.goal,
  ...(p.scheme ?? GOAL_SCHEMES[p.goal]),
  exercises,
  addedPresetId,
});

// GET /api/preset-hub - the ready-made presets, each with whether (and as
// which of the user's presets) it was already added.
presetHubRouter.get("/", authMiddleware, async (req: AuthRequest, res) => {
  try {
    const [resolved, added] = await Promise.all([
      resolveCatalog(),
      prisma.exercisePreset.findMany({
        where: { userId: req.userId!, sourceKey: { not: null } },
        select: { id: true, sourceKey: true },
      }),
    ]);
    const addedByKey = new Map(added.map((p) => [p.sourceKey!, p.id]));
    return res.status(200).json(
      PRESET_CATALOG.filter((p) => resolved.has(p.key)).map((p) =>
        toHubItem(p, resolved.get(p.key)!, addedByKey.get(p.key) ?? null),
      ),
    );
  } catch (error) {
    return sendServerError(res, error);
  }
});

// POST /api/preset-hub/:key - { name } adds a copy of that ready-made preset
// to the user's presets (named as the app shows it, in their language).
// Adding one already added returns the existing copy.
presetHubRouter.post("/:key", authMiddleware, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const catalog = findCatalogPreset(req.params.key as string);
    if (!catalog) {
      return res.status(404).json({ error: "Preset introuvable" });
    }
    const name = parseName(req.body?.name);
    if (!name) {
      return res.status(400).json({ error: "name requis" });
    }

    const existing = await prisma.exercisePreset.findFirst({
      where: { userId, sourceKey: catalog.key },
      include: presetInclude,
    });
    if (existing) return res.status(200).json(toResponse(existing, userId));

    const count = await prisma.exercisePreset.count({ where: { userId } });
    if (count >= MAX_PRESETS_PER_USER) {
      return res.status(400).json({ error: "Trop de presets" });
    }

    const exercises = (await resolveCatalog()).get(catalog.key);
    if (!exercises) {
      return res.status(404).json({ error: "Preset introuvable" });
    }

    const created = await prisma.exercisePreset.create({
      data: {
        userId,
        muscleGroup: catalog.muscleGroup,
        name,
        sourceKey: catalog.key,
        items: {
          create: exercises.map((ex, order) => ({ exerciseId: ex.id, order })),
        },
      },
      include: presetInclude,
    });
    return res.status(201).json(toResponse(created, userId));
  } catch (error) {
    return sendServerError(res, error);
  }
});

// DELETE /api/preset-hub/:key - takes the added copy back out of the user's
// presets (whatever they changed in it since).
presetHubRouter.delete(
  "/:key",
  authMiddleware,
  async (req: AuthRequest, res) => {
    try {
      const result = await prisma.exercisePreset.deleteMany({
        where: { userId: req.userId!, sourceKey: req.params.key as string },
      });
      if (result.count === 0) {
        return res.status(404).json({ error: "Preset introuvable" });
      }
      return res.status(204).send();
    } catch (error) {
      return sendServerError(res, error);
    }
  },
);
