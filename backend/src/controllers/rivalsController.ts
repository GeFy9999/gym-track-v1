import express from "express";
import {
  authMiddleware,
  type AuthRequest,
} from "../middleware/authMiddleware.js";
import {
  acceptRivalry,
  createRivalry,
  declineRivalry,
  endRivalry,
  listRivalries,
  rivalryDetail,
} from "../services/rivalService.js";
import { sendServerError } from "../utils/errorResponse.js";
import { optionalString } from "../utils/requestBody.js";

export const rivalsRouter = express.Router();

// GET /api/rivals - my rivalries: pending, active, and ended this month.
rivalsRouter.get("/", authMiddleware, async (req: AuthRequest, res) => {
  try {
    return res.status(200).json(await listRivalries(req.userId!));
  } catch (error) {
    return sendServerError(res, error);
  }
});

// POST /api/rivals - { friendId, endsAt?: ISO date | null } challenges a
// friend (null / missing: no end date).
rivalsRouter.post("/", authMiddleware, async (req: AuthRequest, res) => {
  try {
    const friendId = optionalString(req.body?.friendId);
    if (!friendId) return res.status(400).json({ error: "friendId requis" });
    let endsAt: Date | null = null;
    if (req.body?.endsAt != null) {
      endsAt = new Date(String(req.body.endsAt));
      if (Number.isNaN(endsAt.getTime())) {
        return res.status(400).json({ error: "invalid_end" });
      }
    }
    const result = await createRivalry(req.userId!, friendId, endsAt);
    if ("error" in result) {
      const status = { not_friends: 404, already: 409, invalid_end: 400 }[result.error];
      return res.status(status).json({ error: result.error });
    }
    return res.status(201).json(await rivalryDetail(req.userId!, result.id));
  } catch (error) {
    return sendServerError(res, error);
  }
});

// GET /api/rivals/:id - one rivalry, with the exercises both do.
rivalsRouter.get("/:id", authMiddleware, async (req: AuthRequest, res) => {
  try {
    const detail = await rivalryDetail(req.userId!, req.params.id as string);
    if (!detail) return res.status(404).json({ error: "Défi introuvable" });
    return res.status(200).json(detail);
  } catch (error) {
    return sendServerError(res, error);
  }
});

const action =
  (run: (userId: string, id: string) => Promise<boolean>) =>
  async (req: AuthRequest, res: express.Response) => {
    try {
      const id = req.params.id as string;
      if (!(await run(req.userId!, id))) {
        return res.status(404).json({ error: "Défi introuvable" });
      }
      const detail = await rivalryDetail(req.userId!, id);
      return detail ? res.status(200).json(detail) : res.status(204).send();
    } catch (error) {
      return sendServerError(res, error);
    }
  };

// POST /api/rivals/:id/accept - the challenged friend says yes.
rivalsRouter.post("/:id/accept", authMiddleware, action(acceptRivalry));
// POST /api/rivals/:id/decline - declined, or withdrawn by the challenger.
rivalsRouter.post("/:id/decline", authMiddleware, action(declineRivalry));
// POST /api/rivals/:id/end - ended early by either of them.
rivalsRouter.post("/:id/end", authMiddleware, action(endRivalry));
