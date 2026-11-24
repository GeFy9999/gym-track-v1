import express from "express";
import { prisma } from "../prisma.js";
import { sendServerError } from "../utils/errorResponse.js";

export const usersRouter = express.Router();

// GET /api/users/:id/avatar - a profile picture. Unauthenticated: loaded by
// plain <img> tags, which can't send the auth header; the URL holds the
// user's id (only ever shown to them and their friends) and a version, so
// it can be cached for good.
usersRouter.get("/:id/avatar", async (req, res) => {
  try {
    const avatar = await prisma.userAvatar.findUnique({
      where: { userId: req.params.id as string },
      select: { data: true },
    });
    if (!avatar) return res.status(404).json({ error: "Aucune photo" });
    res.setHeader("Content-Type", "image/webp");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    return res.status(200).send(Buffer.from(avatar.data));
  } catch (error) {
    return sendServerError(res, error);
  }
});
