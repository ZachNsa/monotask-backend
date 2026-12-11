import express from "express";
import { getBlockers } from "./todoDependenciesRoutes.ts";
import { subtaskRouter } from "./subtask.routes.ts";
import { db } from "../db/index.ts";
import { todos } from "../db/schemas/todos.ts";
import { lists } from "../db/schemas/lists.ts";
import { getScope } from "../middleware/scopeMiddleware.ts";
import { scopedWhere } from "../middleware/scopeMiddleware.ts";
import { eq, isNull, isNotNull, desc } from "drizzle-orm";

const todoRouter = express.Router();

// Subtask routes
todoRouter.use("/:id/subtasks", subtaskRouter);

// GET all todos
todoRouter.get("/", async (req, res) => {
    try {
        const allTodos = await db
            .select().from(todos).where(
                scopedWhere(req, todos.userId, isNull(todos.deletedAt))
            )
            .orderBy(desc(todos.createdAt));

        return res.status(200).json({
            message: "Todos retrieved successfully",
            data: allTodos
        });

    } catch (error) {
        console.error("Error retrieving todos:", error);

        return res.status(500).json({
            message: "Failed to retrieve todos"
        });
    }
});

// Create a todo
todoRouter.post("/", async (req, res) => {
    try {
        const { userId } = getScope(req);
        const { title, description, listId } = req.body ?? {};

        // Validate title
        if (!title || typeof title !== "string" || !title.trim()) {
            return res.status(400).json({
                message: "Title is required"
            });
        }

        // Validate description
        if (
            description !== undefined &&
            description !== null &&
            typeof description !== "string"
        ) {
            return res.status(400).json({
                message: "Description must be a string or null"
            });
        }

        // Validate listId
        let validatedListId: string | null = null;

        if (listId !== undefined && listId !== null) {
            const uuidPattern =
                /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

            if (
                typeof listId !== "string" ||
                !uuidPattern.test(listId)
            ) {
                return res.status(400).json({
                    message: "Invalid listId"
                });
            }

            // Confirm that the list belongs to the logged-in user
            const [existingList] = await db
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

            if (!existingList) {
                return res.status(404).json({
                    message: "List not found"
                });
            }

            validatedListId = listId;
        }

        // Create todo
        const [newTodo] = await db
            .insert(todos)
            .values({
                userId,
                title: title.trim(),
                description:
                    typeof description === "string"
                        ? description.trim() || null
                        : null,
                listId: validatedListId
            })
            .returning();

        return res.status(201).json({
            message: "Todo created successfully",
            data: newTodo
        });

    } catch (error) {
        console.error("Error creating todo:", error);

        return res.status(500).json({
            message: "Failed to create todo"
        });
    }
});

// GET all deleted todos (Trash)
todoRouter.get("/trash", async (req, res) => {
    try {
        const trashedTodos = await db
            .select()
            .from(todos)
            .where(
                scopedWhere(
                    req,
                    todos.userId,
                    isNotNull(todos.deletedAt)
                )
            )
            .orderBy(desc(todos.deletedAt));

        return res.status(200).json({
            message: "Trash retrieved successfully",
            data: trashedTodos
        });

    } catch (error) {
        console.error("Error retrieving trash:", error);

        return res.status(500).json({
            message: "Failed to retrieve trash"
        });
    }
});

// Get a single todo
todoRouter.get("/:id", async (req, res) => {
    try {
        const { id } = req.params;

        const [todo] = await db
            .select()
            .from(todos)
            .where(
                scopedWhere(
                    req,
                    todos.userId,
                    eq(todos.id, id),
                    isNull(todos.deletedAt)
                )
            )
            .limit(1);

        if (!todo) {
            return res.status(404).json({
                message: "Todo not found"
            });
        }

        return res.status(200).json({
            message: "Todo retrieved successfully",
            data: todo
        });

    } catch (error) {
        console.error("Error retrieving todo:", error);

        return res.status(500).json({
            message: "Failed to retrieve todo"
        });
    }
});

// Update a todo
todoRouter.patch("/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const body = req.body ?? {};

        const updates: Partial<typeof todos.$inferInsert> = {
            updatedAt: new Date()
        };

        // Validate and prepare title
        if (body.title !== undefined) {
            if (typeof body.title !== "string" || !body.title.trim()) {
                return res.status(400).json({
                    message: "Title must be a non-empty string"
                });
            }

            updates.title = body.title.trim();
        }

        // Validate and prepare description
        if (body.description !== undefined) {
            if (body.description !== null && typeof body.description !== "string") {
                return res.status(400).json({
                    message: "Description must be a string or null"
                });
            }

            updates.description = body.description?.trim() || null;
        }

        // Validate priority
        if (body.priority !== undefined) {
            if (body.priority !== null && typeof body.priority !== "string") {
                return res.status(400).json({
                    message: "Priority must be a string or null"
                });
            }

            updates.priority = body.priority;
        }

        // Validate tags
        if (body.tags !== undefined) {
            if (!Array.isArray(body.tags) || !body.tags.every((tag: unknown) => typeof tag === "string")) {
                return res.status(400).json({
                    message: "Tags must be an array of strings"
                });
            }

            updates.tags = body.tags;
        }

        // Validate due date
        if (body.dueDate !== undefined) {
            if (body.dueDate === null) {
                updates.dueDate = null;
            } else {
                const dueDate = new Date(body.dueDate);

                if (Number.isNaN(dueDate.getTime())) {
                    return res.status(400).json({
                        message: "Invalid due date"
                    });
                }

                updates.dueDate = dueDate;
            }
        }

        // Ensure at least one field was provided
        if (Object.keys(updates).length === 1) {
            return res.status(400).json({
                message: "Provide at least one field to update"
            });
        }

        const [updatedTodo] = await db
            .update(todos)
            .set(updates)
            .where(
                scopedWhere(
                    req,
                    todos.userId,
                    eq(todos.id, id),
                    isNull(todos.deletedAt)
                )
            )
            .returning();

        if (!updatedTodo) {
            return res.status(404).json({
                message: "Todo not found"
            });
        }

        return res.status(200).json({
            message: "Todo updated successfully",
            data: updatedTodo
        });

    } catch (error) {
        console.error("Error updating todo:", error);

        return res.status(500).json({
            message: "Failed to update todo"
        });
    }
});

// Toggle todo completion

// Toggle todo completion
todoRouter.patch("/:id/toggle", async (req, res) => {
    try {
        const { id } = req.params;

        // Find the todo belonging to the logged-in user
        const [todo] = await db
            .select()
            .from(todos)
            .where(
                scopedWhere(
                    req,
                    todos.userId,
                    eq(todos.id, id),
                    isNull(todos.deletedAt)
                )
            )
            .limit(1);

        if (!todo) {
            return res.status(404).json({
                message: "Todo not found"
            });
        }

        // Reverse the current completion status
        const completed = !todo.completed;

        // Only check dependencies when trying to COMPLETE a todo.
        // Unchecking an already completed todo should still be allowed.
        if (completed) {
            const blockers = await getBlockers(todo.id);

            if (blockers.length > 0) {
                return res.status(409).json({
                    message: "This todo cannot be completed because it has unfinished dependencies.",
                    blockers
                });
            }
        }

        // Update the todo after dependency validation
        const [updatedTodo] = await db
            .update(todos)
            .set({
                completed,
                completedAt: completed ? new Date() : null,
                updatedAt: new Date()
            })
            .where(
                scopedWhere(
                    req,
                    todos.userId,
                    eq(todos.id, id),
                    isNull(todos.deletedAt)
                )
            )
            .returning();

        return res.status(200).json({
            message: "Todo completion status updated successfully",
            data: updatedTodo
        });

    } catch (error) {
        console.error("Error toggling todo:", error);

        return res.status(500).json({
            message: "Failed to update todo completion status"
        });
    }
});

// Delete a todo
todoRouter.delete("/:id", async (req, res) => {
    try {
        const { id } = req.params;

        const [deletedTodo] = await db
            .update(todos)
            .set({
                deletedAt: new Date(),
                updatedAt: new Date()
            })
            .where(
                scopedWhere(
                    req,
                    todos.userId,
                    eq(todos.id, id),
                    isNull(todos.deletedAt)
                )
            )
            .returning();

        if (!deletedTodo) {
            return res.status(404).json({
                message: "Todo not found"
            });
        }

        return res.status(200).json({
            message: "Todo deleted successfully",
            data: deletedTodo
        });

    } catch (error) {
        console.error("Error deleting todo:", error);

        return res.status(500).json({
            message: "Failed to delete todo"
        });
    }
});

export { todoRouter };