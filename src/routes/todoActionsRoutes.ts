import express from "express";
import { asc, desc, eq, gt, lt, isNotNull, isNull } from "drizzle-orm";
import { db } from "../db/index.ts";
import { todos, todoSnoozes } from "../db/schemas/index.ts";
import type { Todo } from "../db/schemas/index.ts";
import { scopedWhere } from "../middleware/scopeMiddleware.ts";
import {
  getResource,
  rejectSoftDeleted,
  requirePermission,
} from "../middleware/permissionsMiddleware.ts";

// Archive and snooze (owned by J). Mounted at /api/todos.
export const todoActionsRouter = express.Router();

// Loads the todo in :id, only if it is mine.
const mine = requirePermission({
  table: todos,
  idColumn: todos.id,
  ownerColumn: todos.userId,
  ownerKey: "userId",
  action: "update",
});

// GET /api/todos/archived  : my archived todos, newest first
todoActionsRouter.get("/archived", async (req, res) => {
  const rows = await db
    .select()
    .from(todos)
    .where(
      scopedWhere(req, todos.userId, isNotNull(todos.archivedAt), isNull(todos.deletedAt))
    )
    .orderBy(desc(todos.archivedAt));
  return res.json({ todos: rows });
});


// GET /api/todos/overdue : my overdue, incomplete, active todos
todoActionsRouter.get("/overdue", async (req, res) => {
  try {
    const now = new Date();

    const rows = await db
      .select()
      .from(todos)
      .where(
        scopedWhere(
          req,
          todos.userId,
          lt(todos.dueDate, now),
          eq(todos.completed, false),
          isNull(todos.archivedAt),
          isNull(todos.deletedAt)
        )
      )
      .orderBy(asc(todos.dueDate));

    return res.status(200).json({
      message: "Overdue todos retrieved successfully",
      total: rows.length,
      todos: rows
    });

  } catch (error) {
    console.error("Error retrieving overdue todos:", error);

    return res.status(500).json({
      message: "Failed to retrieve overdue todos"
    });
  }
});


// GET /api/todos/snoozed  : my todos that are snoozed right now, waking soonest first
todoActionsRouter.get("/snoozed", async (req, res) => {
  const rows = await db
    .select({ todo: todos, snoozedUntil: todoSnoozes.snoozedUntil })
    .from(todoSnoozes)
    .innerJoin(todos, eq(todos.id, todoSnoozes.todoId))
    .where(
      scopedWhere(req, todos.userId, gt(todoSnoozes.snoozedUntil, new Date()), isNull(todos.deletedAt))
    )
    .orderBy(asc(todoSnoozes.snoozedUntil));
  return res.json({ todos: rows.map((r) => ({ ...r.todo, snoozedUntil: r.snoozedUntil })) });
});

// POST /api/todos/:id/archive
todoActionsRouter.post("/:id/archive", mine, rejectSoftDeleted(), async (req, res) => {
  const todo = getResource<Todo>(req);
  const now = new Date();
  const [updated] = await db
    .update(todos)
    .set({ archivedAt: todo.archivedAt ?? now, updatedAt: now })
    .where(eq(todos.id, todo.id))
    .returning();
  return res.json({ todo: updated });
});

// POST /api/todos/:id/unarchive
todoActionsRouter.post("/:id/unarchive", mine, rejectSoftDeleted(), async (req, res) => {
  const todo = getResource<Todo>(req);
  const [updated] = await db
    .update(todos)
    .set({ archivedAt: null, updatedAt: new Date() })
    .where(eq(todos.id, todo.id))
    .returning();
  return res.json({ todo: updated });
});

// POST /api/todos/:id/snooze   body: { "until": "2026-12-20T09:00:00Z" }
todoActionsRouter.post("/:id/snooze", mine, rejectSoftDeleted(), async (req, res) => {
  const todo = getResource<Todo>(req);

  const raw: unknown = req.body?.until;
  const until = typeof raw === "string" ? new Date(raw) : null;

  if (!until || Number.isNaN(until.getTime())) {
    return res
      .status(400)
      .json({ error: 'until must be a valid date, e.g. "2026-12-20T09:00:00Z"' });
  }
  if (until.getTime() <= Date.now()) {
    return res.status(400).json({ error: "until must be in the future" });
  }

  await db
    .insert(todoSnoozes)
    .values({ todoId: todo.id, snoozedUntil: until })
    .onConflictDoUpdate({ target: todoSnoozes.todoId, set: { snoozedUntil: until } });

  return res.json({ todo: { ...todo, snoozedUntil: until } });
});

// POST /api/todos/:id/unsnooze
todoActionsRouter.post("/:id/unsnooze", mine, rejectSoftDeleted(), async (req, res) => {
  const todo = getResource<Todo>(req);
  await db.delete(todoSnoozes).where(eq(todoSnoozes.todoId, todo.id));
  return res.json({ todo: { ...todo, snoozedUntil: null } });
});
