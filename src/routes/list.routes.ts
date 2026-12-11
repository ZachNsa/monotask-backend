import express from "express";
import { db } from "../db/index.ts";
import { lists } from "../db/schemas/lists.ts";
import { todos } from "../db/schemas/todos.ts";
import { listMembers } from "../db/schemas/listMembers.ts";
import { users } from "../db/schemas/users.ts";
import { eq, isNull, desc } from "drizzle-orm";
import { scopedWhere, getScope } from "../middleware/scopeMiddleware.ts";

const listRouter = express.Router();

// GET all lists
listRouter.get("/", async (req, res) => {
    try {
        const allLists = await db
            .select()
            .from(lists)
            .where(
                scopedWhere(req, lists.ownerId)
            )
            .orderBy(desc(lists.createdAt));

        return res.status(200).json({
            message: "Lists retrieved successfully",
            data: allLists
        });

    } catch (error) {
        console.error("Error retrieving lists:", error);

        return res.status(500).json({
            message: "Failed to retrieve lists"
        });
    }
});

// Create a list
listRouter.post("/", async (req, res) => {
    try {
        const { userId } = getScope(req);
        const { name, color, icon } = req.body;

        if (typeof name !== "string" || !name.trim()) {
            return res.status(400).json({
                message: "List name is required"
            });
        }

        if (name.trim().length > 100) {
            return res.status(400).json({
                message: "List name cannot exceed 100 characters"
            });
        }

        if (color !== undefined && color !== null &&
            (typeof color !== "string" || color.length > 20)) {
            return res.status(400).json({
                message: "Color must be a string of at most 20 characters"
            });
        }

        if (icon !== undefined && icon !== null &&
            (typeof icon !== "string" || icon.length > 50)) {
            return res.status(400).json({
                message: "Icon must be a string of at most 50 characters"
            });
        }

        const [newList] = await db
            .insert(lists)
            .values({
                ownerId: userId,
                name: name.trim(),
                color: color ?? null,
                icon: icon ?? null
            })
            .returning();

        return res.status(201).json({
            message: "List created successfully",
            data: newList
        });

    } catch (error) {
        console.error("Error creating list:", error);

        return res.status(500).json({
            message: "Failed to create list"
        });
    }
});

// Get all members of a list
listRouter.get("/:listId/members", async (req, res) => {
    try {
        const { listId } = req.params;

        // Check that the list belongs to the logged-in user
        const [list] = await db
            .select()
            .from(lists)
            .where(
                scopedWhere(
                    req,
                    lists.ownerId,
                    eq(lists.id, listId)
                )
            )
            .limit(1);

        if (!list) {
            return res.status(404).json({
                message: "List not found"
            });
        }

        // Retrieve list members
        const members = await db
            .select({
                id: users.id,
                username: users.username,
                email: users.email,
                joinedAt: listMembers.createdAt
            })
            .from(listMembers)
            .innerJoin(users, eq(listMembers.userId, users.id))
            .where(eq(listMembers.listId, listId));

        return res.status(200).json({
            message: "List members retrieved successfully",
            data: members
        });

    } catch (error) {
        console.error("Error retrieving list members:", error);

        return res.status(500).json({
            message: "Failed to retrieve list members"
        });
    }
});

// Add a member to a list
listRouter.post("/:listId/members", async (req, res) => {
    try {
        const { listId } = req.params;
        const { userId } = req.body ?? {};

        // Validate userId
        const uuidPattern =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

        if (typeof userId !== "string" || !uuidPattern.test(userId)) {
            return res.status(400).json({
                message: "A valid userId is required"
            });
        }

        // Check that the list belongs to the logged-in user
        const [list] = await db
            .select()
            .from(lists)
            .where(
                scopedWhere(
                    req,
                    lists.ownerId,
                    eq(lists.id, listId)
                )
            )
            .limit(1);

        if (!list) {
            return res.status(404).json({
                message: "List not found"
            });
        }

        // Prevent adding the list owner as a member
        if (list.ownerId === userId) {
            return res.status(400).json({
                message: "The list owner is already the owner of this list"
            });
        }

        // Check that the user exists
        const [memberUser] = await db
            .select()
            .from(users)
            .where(eq(users.id, userId))
            .limit(1);

        if (!memberUser) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        // Add the user to the list
        const [newMember] = await db
            .insert(listMembers)
            .values({
                listId,
                userId
            })
            .onConflictDoNothing()
            .returning();

        if (!newMember) {
            return res.status(409).json({
                message: "User is already a member of this list"
            });
        }

        return res.status(201).json({
            message: "Member added to list successfully",
            data: {
                id: memberUser.id,
                username: memberUser.username,
                email: memberUser.email,
                joinedAt: newMember.createdAt
            }
        });

    } catch (error) {
        console.error("Error adding list member:", error);

        return res.status(500).json({
            message: "Failed to add member to list"
        });
    }
});

// Get a single list
listRouter.get("/:listId", async (req, res) => {
    try {
        const { listId } = req.params;

        const [list] = await db
            .select()
            .from(lists)
            .where(
                scopedWhere(
                    req,
                    lists.ownerId,
                    eq(lists.id, listId)
                )
            )
            .limit(1);

        if (!list) {
            return res.status(404).json({
                message: "List not found"
            });
        }

        return res.status(200).json({
            message: "List retrieved successfully",
            data: list
        });

    } catch (error) {
        console.error("Error retrieving list:", error);

        return res.status(500).json({
            message: "Failed to retrieve list"
        });
    }
});

// Update a list
listRouter.patch("/:listId", async (req, res) => {
    try {
        const { listId } = req.params;
        const { name, color, icon } = req.body ?? {};

        const updates: Partial<typeof lists.$inferInsert> = {
            updatedAt: new Date()
        };

        // Validate and update name
        if (name !== undefined) {
            if (typeof name !== "string" || !name.trim()) {
                return res.status(400).json({
                    message: "List name must be a non-empty string"
                });
            }

            if (name.trim().length > 100) {
                return res.status(400).json({
                    message: "List name cannot exceed 100 characters"
                });
            }

            updates.name = name.trim();
        }

        // Validate and update color
        if (color !== undefined) {
            if (color !== null &&
                (typeof color !== "string" || color.length > 20)) {
                return res.status(400).json({
                    message: "Color must be a string of at most 20 characters or null"
                });
            }

            updates.color = color;
        }

        // Validate and update icon
        if (icon !== undefined) {
            if (icon !== null &&
                (typeof icon !== "string" || icon.length > 50)) {
                return res.status(400).json({
                    message: "Icon must be a string of at most 50 characters or null"
                });
            }

            updates.icon = icon;
        }

        if (Object.keys(updates).length === 1) {
            return res.status(400).json({
                message: "Provide at least one field to update"
            });
        }

        const [updatedList] = await db
            .update(lists)
            .set(updates)
            .where(
                scopedWhere(
                    req,
                    lists.ownerId,
                    eq(lists.id, listId)
                )
            )
            .returning();

        if (!updatedList) {
            return res.status(404).json({
                message: "List not found"
            });
        }

        return res.status(200).json({
            message: "List updated successfully",
            data: updatedList
        });

    } catch (error) {
        console.error("Error updating list:", error);

        return res.status(500).json({
            message: "Failed to update list"
        });
    }
});

// Delete a list
listRouter.delete("/:listId", async (req, res) => {
    try {
        const { listId } = req.params;

        const [deletedList] = await db
            .delete(lists)
            .where(
                scopedWhere(
                    req,
                    lists.ownerId,
                    eq(lists.id, listId)
                )
            )
            .returning();

        if (!deletedList) {
            return res.status(404).json({
                message: "List not found"
            });
        }

        return res.status(200).json({
            message: "List deleted successfully",
            data: deletedList
        });

    } catch (error) {
        console.error("Error deleting list:", error);

        return res.status(500).json({
            message: "Failed to delete list"
        });
    }
});

// Get all todos in a specific list
listRouter.get("/:listId/todos", async (req, res) => {
    try {
        const { listId } = req.params;

        // Check that the list belongs to the logged-in user
        const [list] = await db
            .select()
            .from(lists)
            .where(
                scopedWhere(
                    req,
                    lists.ownerId,
                    eq(lists.id, listId)
                )
            )
            .limit(1);

        if (!list) {
            return res.status(404).json({
                message: "List not found"
            });
        }

        // Retrieve todos in the list
        const listTodos = await db
            .select()
            .from(todos)
            .where(
                scopedWhere(
                    req,
                    todos.userId,
                    eq(todos.listId, listId),
                    isNull(todos.deletedAt)
                )
            )
            .orderBy(desc(todos.createdAt));

        return res.status(200).json({
            message: "Todos in list retrieved successfully",
            data: listTodos
        });

    } catch (error) {
        console.error("Error retrieving todos in list:", error);

        return res.status(500).json({
            message: "Failed to retrieve todos in list"
        });
    }
});

export { listRouter };
