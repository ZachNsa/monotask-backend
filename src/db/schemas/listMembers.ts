import {
    pgTable,
    uuid,
    timestamp,
    unique
} from "drizzle-orm/pg-core";

import { lists } from "./lists.ts";
import { users } from "./users.ts";

export const listMembers = pgTable(
    "list_members",
    {
        id: uuid("id").primaryKey().defaultRandom(),
        listId: uuid("list_id")
            .notNull()
            .references(() => lists.id, { onDelete: "cascade" }),
        userId: uuid("user_id")
            .notNull()
            .references(() => users.id, { onDelete: "cascade" }),
        createdAt: timestamp("created_at").notNull().defaultNow()
    },
    (table) => [
        unique("list_members_list_user_unique").on(
            table.listId,
            table.userId
        )
    ]
);

export type ListMember = typeof listMembers.$inferSelect;
export type NewListMember = typeof listMembers.$inferInsert;