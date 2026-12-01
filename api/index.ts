import express from "express";
import fs from "fs";
import path from "path";
import { createRepoArtifactsRouter } from "./_repoBackend.ts";

const app = express();
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

const repoRouter = createRepoArtifactsRouter({ rootDir: process.cwd() });

// Support both full /api/repo-artifacts/* and rewritten paths if stripped by edge proxy
app.use("/api/repo-artifacts", repoRouter);
app.use("/repo-artifacts", repoRouter);

app.get(["/api/hero-config", "/hero-config"], (_req, res) => {
  try {
    const publicPath = path.resolve(process.cwd(), "public", "hero-config.json");
    const distPath = path.resolve(process.cwd(), "dist", "hero-config.json");
    const filePath = fs.existsSync(publicPath) ? publicPath : fs.existsSync(distPath) ? distPath : null;
    if (filePath) {
      return res.setHeader("Content-Type", "application/json").send(fs.readFileSync(filePath, "utf-8"));
    }
    return res.status(404).json({ error: "hero-config.json not found" });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Failed to read hero config" });
  }
});

app.use((_req, res) => {
  return res.status(404).json({ error: "API route not found" });
});

export default app;
