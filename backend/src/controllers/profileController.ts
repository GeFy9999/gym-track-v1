import express from "express";
import {
  authMiddleware,
  type AuthRequest,
} from "../middleware/authMiddleware.js";
import { buildProfile } from "../services/profileService.js";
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
