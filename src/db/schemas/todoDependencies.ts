import {
  pgTable,
  uuid,
  uniqueIndex
} from "drizzle-orm/pg-core";

import { todos } from "./todos.ts";

export const todoDependencies = pgTable(
  "todo_dependencies",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    todoId: uuid("todo_id")
      .notNull()
      .references(() => todos.id, { onDelete: "cascade" }),

    dependsOnId: uuid("depends_on_id")
      .notNull()
      .references(() => todos.id, { onDelete: "cascade" })
  },
  (table) => [
    uniqueIndex("todo_dependency_unique")
      .on(table.todoId, table.dependsOnId)
  ]
);



// Snooze table (J). Re-exported here so schemas/index.ts, which is shared, stays untouched.
export * from "./todoSnoozes.ts";
