import express from "express";
import {
  authMiddleware,
  type AuthRequest,
} from "../middleware/authMiddleware.js";
import { friendRequestLimiter } from "../middleware/rateLimiters.js";
import {
  acceptRequest,
  findByCode,
  friendsRecords,
  getOrCreateFriendCode,
  listFriends,
  removeRequest,
  requestByCode,
  unfriend,
} from "../services/socialService.js";
import { notifyUsers } from "../services/liveEvents.js";
import { notifySocial } from "../services/notify.js";
import { prisma } from "../prisma.js";
import { sendServerError } from "../utils/errorResponse.js";
import { optionalString } from "../utils/requestBody.js";

export const friendsRouter = express.Router();

const MAX_RECORD_EXERCISES = 50;

const nameOf = async (userId: string) =>
  (await prisma.user.findUnique({ where: { id: userId }, select: { name: true } }))
    ?.name ?? "";

// GET /api/friends - friends, and requests received and sent.
friendsRouter.get("/", authMiddleware, async (req: AuthRequest, res) => {
  try {
    return res.status(200).json(await listFriends(req.userId!));
  } catch (error) {
    return sendServerError(res, error);
  }
});

// GET /api/friends/code - the user's own friend code (made on first ask).
friendsRouter.get("/code", authMiddleware, async (req: AuthRequest, res) => {
  try {
    return res.status(200).json({ code: await getOrCreateFriendCode(req.userId!) });
  } catch (error) {
    return sendServerError(res, error);
  }
});

// GET /api/friends/lookup/:code - who a code belongs to, before sending a
// request (the "add friend" link shows their name and picture).
friendsRouter.get(
  "/lookup/:code",
  authMiddleware,
  friendRequestLimiter,
  async (req: AuthRequest, res) => {
    try {
      const user = await findByCode(req.params.code as string);
      if (!user) return res.status(404).json({ error: "Code introuvable" });
      return res.status(200).json({ ...user, isSelf: user.id === req.userId });
    } catch (error) {
      return sendServerError(res, error);
    }
  },
);

// POST /api/friends/requests - { code }
friendsRouter.post(
  "/requests",
  authMiddleware,
  friendRequestLimiter,
  async (req: AuthRequest, res) => {
    try {
      const code = optionalString(req.body?.code, 32);
      if (!code) return res.status(400).json({ error: "code requis" });
      const result = await requestByCode(req.userId!, code);
      if ("error" in result) {
        const status = {
          not_found: 404,
          self: 400,
          already_friends: 409,
          too_many_friends: 400,
        }[result.error];
        return res.status(status).json({ error: result.error });
      }
      notifyUsers([result.user.id, req.userId!], "friends");
      const me = req.userId!;
      // They hear about it: a new request, or (they had asked us first)
      // that it's a yes.
      void notifySocial(
        result.user.id,
        result.status === "friends" ? "friendAccepted" : "friendRequest",
        await nameOf(me),
        result.status === "friends" ? `/friends/${me}` : "/friends",
      );
      return res.status(result.status === "friends" ? 200 : 201).json(result);
    } catch (error) {
      return sendServerError(res, error);
    }
  },
);

// POST /api/friends/requests/:id/accept
friendsRouter.post(
  "/requests/:id/accept",
  authMiddleware,
  async (req: AuthRequest, res) => {
    try {
      const result = await acceptRequest(req.userId!, req.params.id as string);
      if (!result) return res.status(404).json({ error: "Demande introuvable" });
      if (result === "too_many_friends") {
        return res.status(400).json({ error: "too_many_friends" });
      }
      notifyUsers([result.id, req.userId!], "friends");
      void notifySocial(result.id, "friendAccepted", await nameOf(req.userId!), `/friends/${req.userId!}`);
      return res.status(200).json({ status: "friends", user: result });
    } catch (error) {
      return sendServerError(res, error);
    }
  },
);

// DELETE /api/friends/requests/:id - decline (received) or cancel (sent).
friendsRouter.delete(
  "/requests/:id",
  authMiddleware,
  async (req: AuthRequest, res) => {
    try {
      const removed = await removeRequest(req.userId!, req.params.id as string);
      if (!removed) return res.status(404).json({ error: "Demande introuvable" });
      notifyUsers([req.userId!], "friends");
      return res.status(204).send();
    } catch (error) {
      return sendServerError(res, error);
    }
  },
);

// GET /api/friends/records?exerciseIds=a,b - friends' best weight on each
// of these exercises (a session's exercise cards).
friendsRouter.get("/records", authMiddleware, async (req: AuthRequest, res) => {
  try {
    const raw = optionalString(req.query.exerciseIds, 2000) ?? "";
    const ids = [...new Set(raw.split(",").filter(Boolean))].slice(
      0,
      MAX_RECORD_EXERCISES,
    );
    return res.status(200).json(await friendsRecords(req.userId!, ids));
  } catch (error) {
    return sendServerError(res, error);
  }
});

// DELETE /api/friends/:userId - no longer friends.
friendsRouter.delete("/:userId", authMiddleware, async (req: AuthRequest, res) => {
  try {
    const friendId = req.params.userId as string;
    const removed = await unfriend(req.userId!, friendId);
    if (!removed) return res.status(404).json({ error: "Ami introuvable" });
    notifyUsers([friendId, req.userId!], "friends");
    return res.status(204).send();
  } catch (error) {
    return sendServerError(res, error);
  }
});
