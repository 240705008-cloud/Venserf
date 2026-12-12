import express from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import apiRouter from "./routes/api.js";
import { ApiError } from "./lib/supabase.js";

const frontendDist = fileURLToPath(new URL("../../frontend/dist/", import.meta.url));

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  const allowedOrigins = new Set(
    (process.env.FRONTEND_ORIGINS ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  );
  const proxyHops = Number(process.env.TRUST_PROXY_HOPS);
  if (Number.isInteger(proxyHops) && proxyHops > 0) {
    app.set("trust proxy", proxyHops);
  }
  app.use("/api", cors({
    origin(origin, callback) {
      callback(null, !origin || allowedOrigins.has(origin));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type"],
    maxAge: 600,
  }));
  app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  }));
  app.use("/api", rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Terlalu banyak permintaan. Silakan coba lagi sebentar." },
  }));
  app.use(express.json({ limit: "64kb" }));
  app.use("/api", apiRouter);
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Endpoint API tidak ditemukan." });
  });

  if (process.env.NODE_ENV === "production" && existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
  }

  app.use((error, _req, res, _next) => {
    if (error instanceof ApiError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    if (error instanceof SyntaxError && "body" in error) {
      res.status(400).json({ error: "Format JSON request tidak valid." });
      return;
    }
    console.error("Kesalahan API:", error);
    res.status(500).json({ error: "Terjadi kesalahan internal pada server." });
  });

  return app;
}

