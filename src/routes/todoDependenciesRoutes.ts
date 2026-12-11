import express from "express";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "../db/index.ts";
import { todoDependencies, todos } from "../db/schemas/index.ts";
import type { Todo } from "../db/schemas/index.ts";
import { getScope, scopedWhere } from "../middleware/scopeMiddleware.ts";
import {
  getResource,
  isUuid,
  rejectSoftDeleted,
  requirePermission,
} from "../middleware/permissionsMiddleware.ts";

// ---------------------------------------------------------------------------
// Helpers (the dependency logic)
// ---------------------------------------------------------------------------

// One rule: "todoId waits for dependsOnId".
interface Edge {
  todoId: string;
  dependsOnId: string;
}

// Would adding "todoId waits for dependsOnId" create a loop?
// A loop exists if, starting from dependsOnId and following "waits for" links,
// we can get back to todoId (A waits on B, B waits on C, C waits on A).
// Pure function: no database, easy to test.
export function wouldCreateCycle(
  edges: Edge[],
  todoId: string,
  dependsOnId: string
): boolean {
  if (todoId === dependsOnId) return true;

  const waitsFor = new Map<string, string[]>();
  for (const edge of edges) {
    const list = waitsFor.get(edge.todoId);
    if (list) list.push(edge.dependsOnId);
    else waitsFor.set(edge.todoId, [edge.dependsOnId]);
  }

  const seen = new Set<string>();
  const stack: string[] = [dependsOnId];

  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined) break;
    if (current === todoId) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const next of waitsFor.get(current) ?? []) stack.push(next);
  }
  return false;
}

// Every dependency rule that belongs to this user's todos.
async function loadUserEdges(userId: string): Promise<Edge[]> {
  return db
    .select({
      todoId: todoDependencies.todoId,
      dependsOnId: todoDependencies.dependsOnId,
    })
    .from(todoDependencies)
    .innerJoin(todos, eq(todos.id, todoDependencies.todoId))
    .where(eq(todos.userId, userId));
}

// The todos that still block this one (not completed, not deleted).
// T can call this in the "toggle complete" route:
//   import { getBlockers } from "./todoDependenciesRoutes.ts";
//   const blockers = await getBlockers(todo.id);
//   if (blockers.length > 0) return res.status(409).json({ error: "Blocked", blockers });
export async function getBlockers(todoId: string) {
  return db
    .select({ id: todos.id, title: todos.title })
    .from(todoDependencies)
    .innerJoin(todos, eq(todos.id, todoDependencies.dependsOnId))
    .where(
      and(
        eq(todoDependencies.todoId, todoId),
        eq(todos.completed, false),
        isNull(todos.deletedAt)
      )
    );
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

// Todo dependencies (owned by J): "todo B cannot be done until todo A is done".
// Mounted at /api/todos.
export const todoDependenciesRouter = express.Router();

const guard = (action: "read" | "update") =>
  requirePermission({
    table: todos,
    idColumn: todos.id,
    ownerColumn: todos.userId,
    ownerKey: "userId",
    action,
  });

// GET /api/todos/:id/dependencies : what this todo is waiting on
todoDependenciesRouter.get(
  "/:id/dependencies",
  guard("read"),
  rejectSoftDeleted(),
  async (req, res) => {
    const todo = getResource<Todo>(req);

    const rows = await db
      .select({ id: todos.id, title: todos.title, completed: todos.completed })
      .from(todoDependencies)
      .innerJoin(todos, eq(todos.id, todoDependencies.dependsOnId))
      .where(and(eq(todoDependencies.todoId, todo.id), isNull(todos.deletedAt)));

    return res.json({
      dependencies: rows,
      blocked: rows.some((row) => !row.completed),
    });
  }
);

// POST /api/todos/:id/dependencies   body: { "dependsOnId": "<todo id>" }
todoDependenciesRouter.post(
  "/:id/dependencies",
  guard("update"),
  rejectSoftDeleted(),
  async (req, res) => {
    const todo = getResource<Todo>(req);
    const { userId } = getScope(req);

    const dependsOnId: unknown = req.body?.dependsOnId;
    if (!isUuid(dependsOnId)) {
      return res.status(400).json({ error: "dependsOnId must be a todo id" });
    }
    if (dependsOnId === todo.id) {
      return res.status(400).json({ error: "A todo cannot depend on itself" });
    }

    // The other todo must also be mine and not deleted.
    const [target] = await db
      .select({ id: todos.id })
      .from(todos)
      .where(
        scopedWhere(req, todos.userId, eq(todos.id, dependsOnId), isNull(todos.deletedAt))
      )
      .limit(1);
    if (!target) {
      return res.status(404).json({ error: "Todo to depend on not found" });
    }

    const edges = await loadUserEdges(userId);

    if (edges.some((e) => e.todoId === todo.id && e.dependsOnId === dependsOnId)) {
      return res.status(409).json({ error: "This dependency already exists" });
    }
    if (wouldCreateCycle(edges, todo.id, dependsOnId)) {
      return res
        .status(409)
        .json({ error: "That would create a circular dependency" });
    }

    await db
      .insert(todoDependencies)
      .values({ todoId: todo.id, dependsOnId })
      .onConflictDoNothing();

    return res.status(201).json({ dependency: { todoId: todo.id, dependsOnId } });
  }
);

// DELETE /api/todos/:id/dependencies/:dependsOnId
todoDependenciesRouter.delete(
  "/:id/dependencies/:dependsOnId",
  guard("update"),
  rejectSoftDeleted(),
  async (req, res) => {
    const todo = getResource<Todo>(req);
    const dependsOnId = req.params.dependsOnId;

    if (!isUuid(dependsOnId)) {
      return res.status(404).json({ error: "Not found" });
    }

    const removed = await db
      .delete(todoDependencies)
      .where(
        and(
          eq(todoDependencies.todoId, todo.id),
          eq(todoDependencies.dependsOnId, dependsOnId)
        )
      )
      .returning();

    if (removed.length === 0) {
      return res.status(404).json({ error: "Dependency not found" });
    }
    return res.status(204).end();
  }
);
