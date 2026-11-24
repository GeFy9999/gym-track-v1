import express from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { openLiveStream } from "../services/liveEvents.js";

export const liveRouter = express.Router();

// GET /api/live - the signed-in user's stream of live updates (SSE).
liveRouter.get("/", authMiddleware, openLiveStream);
