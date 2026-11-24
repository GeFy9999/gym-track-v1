import express from "express";
import {
  authMiddleware,
  type AuthRequest,
} from "../middleware/authMiddleware.js";
import { prisma } from "../prisma.js";
import { sendServerError } from "../utils/errorResponse.js";
import { optionalString } from "../utils/requestBody.js";

export const pushRouter = express.Router();

// POST /api/push/token - { token, platform } this phone's FCM token, for
// the signed-in user (a token moves to whoever signs in on that phone).
pushRouter.post("/token", authMiddleware, async (req: AuthRequest, res) => {
  try {
    const token = optionalString(req.body?.token, 4096);
    const platform = optionalString(req.body?.platform, 20) ?? "android";
    if (!token) return res.status(400).json({ error: "token requis" });
    await prisma.pushToken.upsert({
      where: { token },
      update: { userId: req.userId!, platform },
      create: { token, userId: req.userId!, platform },
    });
    return res.status(204).send();
  } catch (error) {
    return sendServerError(res, error);
  }
});

// DELETE /api/push/token - { token } on sign-out: no more pushes there.
pushRouter.delete("/token", authMiddleware, async (req: AuthRequest, res) => {
  try {
    const token = optionalString(req.body?.token, 4096);
    if (!token) return res.status(400).json({ error: "token requis" });
    await prisma.pushToken.deleteMany({ where: { token, userId: req.userId! } });
    return res.status(204).send();
  } catch (error) {
    return sendServerError(res, error);
  }
});
