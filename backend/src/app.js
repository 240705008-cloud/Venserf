import express from "express";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import apiRouter from "./routes/api.js";
import { ApiError } from "./lib/supabase.js";

const frontendDist = fileURLToPath(new URL("../../frontend/dist/", import.meta.url));

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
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

