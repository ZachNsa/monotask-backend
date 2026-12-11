import "dotenv/config";
import express from "express";
import type { Request, Response, NextFunction } from "express";
import { router } from "./routes/index.ts";

const app = express();
app.use(express.json());

app.use("/api", router);

// Catches errors thrown in routes (e.g. database down) so the server doesn't crash.
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

export default app;

app.listen(3000, () => {
    console.log("Listening on port 3000");
});
