import path from "path";
import { fileURLToPath } from "url";
import { createApiApp } from "../server/createApp.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Vercel Serverless Function entrypoint handling all /api/* routes on production deploys
const app = createApiApp({
  workspaceRoot: path.resolve(__dirname, ".."),
  serverless: true,
});

export default app;
