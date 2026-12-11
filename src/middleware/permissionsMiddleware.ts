import type { Request, Response, NextFunction } from "express";
import { eq } from "drizzle-orm";
import type { AnyPgColumn, AnyPgTable } from "drizzle-orm/pg-core";
import { db } from "../db/index.ts";
import { getScope, scopedWhere } from "./scopeMiddleware.ts";

// What someone might try to do with an item.
export type Action = "read" | "update" | "delete";

declare global {
  namespace Express {
    interface Request {
      // The row that requirePermission loaded and approved.
      resource?: Record<string, unknown>;
    }
  }
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

// THE single place that decides "may this user do this action on this item?".
// Right now the rule is simple: the owner may do everything, nobody else may
// do anything. If the team later adds shared todos or roles (editor/viewer,
// admin), change this function and every route using requirePermission follows.
export function canAccess(
  userId: string,
  ownerId: unknown,
  _action: Action
): boolean {
  return ownerId === userId;
}

export interface PermissionOptions {
  table: AnyPgTable;
  idColumn: AnyPgColumn; // e.g. todos.id
  ownerColumn: AnyPgColumn; // e.g. todos.userId
  ownerKey: string; // the property name on the row, e.g. "userId"
  action: Action;
  param?: string; // name of the URL parameter holding the id (default "id")
}

// Put this on any route that works on ONE existing item, e.g. PATCH /todos/:id.
//
//   router.patch(
//     "/:id",
//     requirePermission({
//       table: todos, idColumn: todos.id, ownerColumn: todos.userId,
//       ownerKey: "userId", action: "update",
//     }),
//     handler
//   );
//
// It loads the item, checks the permission, and puts the row on req.resource.
// Missing items and items owned by someone else get the same 404, so people
// cannot find out which ids exist.
export function requirePermission(options: PermissionOptions) {
  const { table, idColumn, ownerColumn, ownerKey, action } = options;
  const param = options.param ?? "id";

  return async (req: Request, res: Response, next: NextFunction) => {
    const { userId } = getScope(req);
    const id = req.params[param];

    // A malformed id would make the database throw, so treat it as "not found".
    if (typeof id !== "string" || !UUID_PATTERN.test(id)) {
      return res.status(404).json({ error: "Not found" });
    }

    const [row] = await db
      .select()
      .from(table)
      .where(scopedWhere(req, ownerColumn, eq(idColumn, id)))
      .limit(1);

    const item = row as Record<string, unknown> | undefined;

    if (!item || !canAccess(userId, item[ownerKey], action)) {
      return res.status(404).json({ error: "Not found" });
    }

    req.resource = item;
    next();
    return;
  };
}

// Put this right after requirePermission to treat soft-deleted rows as "not found".
// A soft-deleted row is one whose "deletedAt" is filled in (the todos table does this).
export function rejectSoftDeleted(key = "deletedAt") {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.resource && req.resource[key]) {
      return res.status(404).json({ error: "Not found" });
    }
    next();
    return;
  };
}

// Use inside the route handler to read the approved row.
export function getResource<T = Record<string, unknown>>(req: Request): T {
  if (!req.resource) {
    throw new Error("requirePermission must run before this route");
  }
  return req.resource as T;
}



