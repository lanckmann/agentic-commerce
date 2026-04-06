/**
 * Static Routes Module
 * Single Responsibility: Static file serving and SPA fallback
 */

import { Express, Request, Response } from "express";
import express from "express";
import path from "path";

export function setupStaticRoutes(app: Express): void {
  const publicPath = path.resolve(process.cwd(), "public");
  app.use(express.static(publicPath));

  app.get("/login", (_req: Request, res: Response) => {
    const loginPath = path.join(publicPath, "login.html");
    res.sendFile(loginPath, (err) => {
      if (err) {
        res.status(404).json({ error: "Login page not found" });
      }
    });
  });

  const frontendDistPath = path.resolve(process.cwd(), "frontend", "dist");
  app.use(express.static(frontendDistPath));
  app.get("{*path}", (_req: Request, res: Response) => {
    const indexPath = path.join(frontendDistPath, "index.html");
    res.sendFile(indexPath, (err) => {
      if (err) {
        res.status(404).json({ error: "Frontend not built. Run: cd frontend && npm run build" });
      }
    });
  });
}
