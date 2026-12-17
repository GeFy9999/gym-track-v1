import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import { calendarRouter } from "./controllers/calendarController.js";
import { metaRouter } from "./controllers/metaController.js";
import { exercisesRouter } from "./controllers/exercisesController.js";
import { muscleGroupsRouter } from "./controllers/muscleGroupsController.js";
import { scheduleRouter } from "./controllers/scheduleController.js";
import { sessionsRouter } from "./controllers/sessionsController.js";
import { setsRouter } from "./controllers/setController.js";
import { sessionExercisesRouter } from "./controllers/sessionExerciseController.js";
import { authRouter } from "./controllers/authController.js";
import { bodyWeightRouter } from "./controllers/bodyWeightController.js";
import { trackedExerciseRouter } from "./controllers/trackedExerciseController.js";
import { progressPhotoRouter } from "./controllers/progressPhotoController.js";
import { exerciseNoteRouter } from "./controllers/exerciseNoteController.js";
import { exerciseLoadingTypeRouter } from "./controllers/exerciseLoadingTypeController.js";
import { exerciseCardioMetricsRouter } from "./controllers/exerciseCardioMetricsController.js";
import { exercisePresetRouter } from "./controllers/exercisePresetController.js";
import { presetHubRouter } from "./controllers/presetHubController.js";
import { profileRouter } from "./controllers/profileController.js";
import { friendsRouter } from "./controllers/friendsController.js";
import { usersRouter } from "./controllers/usersController.js";
import { liveRouter } from "./controllers/liveController.js";
import { rivalsRouter } from "./controllers/rivalsController.js";
import { pushRouter } from "./controllers/pushController.js";
import { notifyProfileOnWrite } from "./services/liveEvents.js";
import { emailRouter } from "./controllers/emailController.js";
import { contactRouter } from "./controllers/contactController.js";
import { importRouter } from "./controllers/importController.js";
import {
  stripeRouter,
  stripeWebhookHandler,
} from "./controllers/stripeController.js";
import { revenueCatRouter } from "./controllers/revenueCatController.js";
import { pricingRouter } from "./controllers/pricingController.js";

export const app = express();

// Trust the proxies in front of the app (the load balancer and the node's
// ingress), which all connect from private addresses. req.ip is then the
// visitor's own address, which the rate limits and local prices rely on.
app.set("trust proxy", ["loopback", "linklocal", "uniquelocal"]);

const allowedOrigins = (
  process.env.CORS_ORIGIN || "http://localhost:5173"
).split(",");

app.use(helmet());
// The exercise list (~1400 rows of JSON) is the biggest single response this
// API sends — gzip shrinks that kind of repetitive JSON by 70-80%, directly
// cutting the transfer time that was making the Exercises page feel slow to
// load. GIFs/thumbnails are already-compressed binary formats, so there's
// nothing to gain (or lose) compressing those.
app.use(compression());
app.use(
  cors({
    origin: allowedOrigins,
    // Every authenticated call from the app is cross-origin with an
    // Authorization header, so the browser sends a preflight OPTIONS first.
    // Without this it redoes it on every request (a full extra round trip);
    // browsers cap the value (Chrome: 2 h), which is still plenty.
    maxAge: 86400,
  }),
);

// Stripe needs the raw, unparsed request body to verify the webhook
// signature — must be registered before express.json() below.
app.post(
  "/api/stripe/webhook",
  express.raw({ type: "application/json" }),
  stripeWebhookHandler,
);

app.use(express.json({ limit: "10mb" }));

// Writes that change what a profile shows tell the user's friends, live.
app.use(
  [
    "/api/sets",
    "/api/sessions",
    "/api/session-exercises",
    "/api/tracked-exercises",
    "/api/profile",
  ],
  notifyProfileOnWrite,
);

app.use("/api/calendar", calendarRouter);
app.use("/api", metaRouter);
app.use("/api/exercises", exercisesRouter);
app.use("/api/muscleGroups", muscleGroupsRouter);
app.use("/api/schedule", scheduleRouter);
app.use("/api/sessions", sessionsRouter);
app.use("/api/sets", setsRouter);
app.use("/api/session-exercises", sessionExercisesRouter);
app.use("/api/auth", authRouter);
app.use("/api/body-weight", bodyWeightRouter);
app.use("/api/tracked-exercises", trackedExerciseRouter);
app.use("/api/progress-photos", progressPhotoRouter);
app.use("/api/exercise-notes", exerciseNoteRouter);
app.use("/api/exercise-loading-types", exerciseLoadingTypeRouter);
app.use("/api/exercise-cardio-metrics", exerciseCardioMetricsRouter);
app.use("/api/exercise-presets", exercisePresetRouter);
app.use("/api/preset-hub", presetHubRouter);
app.use("/api/profile", profileRouter);
app.use("/api/friends", friendsRouter);
app.use("/api/users", usersRouter);
app.use("/api/live", liveRouter);
app.use("/api/rivals", rivalsRouter);
app.use("/api/push", pushRouter);
app.use("/api/email", emailRouter);
app.use("/api/contact", contactRouter);
app.use("/api/import", importRouter);
app.use("/api/stripe", stripeRouter);
app.use("/api/revenuecat", revenueCatRouter);
app.use("/api/pricing", pricingRouter);
