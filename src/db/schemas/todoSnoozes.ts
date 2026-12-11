import { pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import { todos } from "./todos.ts";

// Snooze (owned by J). One row = "this todo is hidden until snoozedUntil".
// Kept in its own table so the todos table (T's) does not need to change.
// Deleting the todo removes its snooze (cascade).
export const todoSnoozes = pgTable("todo_snoozes", {
  todoId: uuid("todo_id")
    .primaryKey()
    .references(() => todos.id, { onDelete: "cascade" }),
  snoozedUntil: timestamp("snoozed_until").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
