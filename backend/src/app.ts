import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { getEnv } from "./config/env.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { apiRouter } from "./routes/index.js";

export function createApp() {
  const env = getEnv();
  const app = express();

  app.use(helmet());
  const allowedOrigins = new Set(
    [
      "https://tanstack-start-app.liquorflow-app.workers.dev",
      "http://localhost:8080",
      "http://localhost:8081",
      "http://localhost:5173",
      "https://localhost",
      "http://localhost",
      "capacitor://localhost",
      ...env.CLIENT_ORIGIN.split(","),
    ]
      .map((origin) => origin.trim())
      .filter(Boolean),
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    }),
  );
  app.use(
    rateLimit({
      windowMs: 60_000,
      max: 300,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );
  app.use(express.json({ limit: "2mb" }));

  app.get("/", (_req, res) => {
    res.json({ service: "LiquorFlow API", status: "ok", health: "/health" });
  });

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use("/api", apiRouter);
  app.use(errorHandler);

  return app;
}
