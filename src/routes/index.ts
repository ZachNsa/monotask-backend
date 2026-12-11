import express from "express";
import { todoRouter } from "./todo.routes.ts";
import { listRouter } from "./list.routes.ts";
import { authMiddleware } from "../middleware/authMiddleware.ts";
import { scopeMiddleware } from "../middleware/scopeMiddleware.ts";
import { authRouter } from "./authRoutes.ts";
import { todoActionsRouter } from "./todoActionsRoutes.ts";
import { todoDependenciesRouter } from "./todoDependenciesRoutes.ts";
import exportImportRouter from "./exportImportRoute.ts";
import timerRouter from "./timerRoute.ts";
import uploadRouter from "./uploaddoc.ts";

export const router = express.Router();

router.get("/health", (_req, res) => {
    return res.json({
        ok: true
    })
});

router.use("/auth", authRouter);

// ---- Everything below requires a logged-in user ----
// authMiddleware checks the token, scopeMiddleware attaches req.scope.
router.use(authMiddleware, scopeMiddleware);

router.get("/protected", (req, res) => {
  res.json({ message: "Authenticated!", user: req.user, scope: req.scope });
});


router.use("/todos", todoActionsRouter);
router.use("/todos", todoDependenciesRouter);

router.use("/todos", exportImportRouter);

// Todo routes
router.use("/todos", todoRouter);
// List routes
router.use("/lists", listRouter);


router.use("/todos", timerRouter);

router.use("/todos", uploadRouter);
// Todo, list, subtask and other routes get mounted here, e.g.
// router.use("/todos", todoRouter);
