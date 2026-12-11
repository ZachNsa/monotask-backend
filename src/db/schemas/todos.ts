import { users } from "./users.ts";
import { lists } from "./lists.ts";
import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  timestamp,
} from "drizzle-orm/pg-core";

export const todos = pgTable("todos", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  listId: uuid("list_id").references(() => lists.id, { onDelete: "set null" }),
  assigneeId: uuid("assignee_id").references(() => users.id),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  completed: boolean("completed").notNull().default(false),
  completedAt: timestamp("completed_at"),
  priority: varchar("priority", { length: 20 }),
  tags: text("tags").array().notNull().default([]),
  dueDate: timestamp("due_date"),
  recurrence: text("recurrence"),
  archivedAt: timestamp("archived_at"),
  deletedAt: timestamp("deleted_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Types inferred from the database schema
export type Todo = typeof todos.$inferSelect;
export type NewTodo = typeof todos.$inferInsert;
