import express from "express";
import { db } from "../db/index.ts";
import { subtasks } from "../db/schemas/subtasks.ts";
import { todos } from "../db/schemas/todos.ts";
import { eq, asc } from "drizzle-orm";
import { scopedWhere } from "../middleware/scopeMiddleware.ts";

const subtaskRouter = express.Router({
    mergeParams: true
});
const getTodoId = (req: express.Request): string => {
    return (req.params as unknown as { id: string }).id;
};

const findUserTodo = async (req: express.Request) => {
    const todoId = getTodoId(req);

    const [todo] = await db
        .select()
        .from(todos)
        .where(scopedWhere(req, todos.userId, eq(todos.id, todoId)))
        .limit(1);

    return todo;
};

// GET all subtasks for a todo
subtaskRouter.get("/", async (req, res) => {
    const todo = await findUserTodo(req);

    if (!todo) {
        return res.status(404).json({
            message: "Todo not found"
        });
    }

    const todoId = getTodoId(req);

    const result = await db
        .select()
        .from(subtasks)
        .where(eq(subtasks.todoId, todoId))
        .orderBy(asc(subtasks.createdAt));

    return res.status(200).json({
        message: "Subtasks retrieved successfully",
        data: result
    });
});

// Create a subtask
subtaskRouter.post("/", async (req, res) => {
    const todo = await findUserTodo(req);

    if (!todo) {
        return res.status(404).json({
            message: "Todo not found"
        });
    }

    const { title } = req.body;

    if (
        typeof title !== "string" ||
        title.trim().length === 0 ||
        title.trim().length > 255
    ) {
        return res.status(400).json({
            message: "Title is required and must not exceed 255 characters"
        });
    }

    const todoId = getTodoId(req);

    const [newSubtask] = await db
        .insert(subtasks)
        .values({
            todoId,
            title: title.trim()
        })
        .returning();

    return res.status(201).json({
        message: "Subtask created successfully",
        data: newSubtask
    });
});


// Update a subtask
subtaskRouter.patch("/:subtaskId", async (req, res) => {
    const todo = await findUserTodo(req);

    if (!todo) {
        return res.status(404).json({
            message: "Todo not found"
        });
    }

    const todoId = getTodoId(req);
    const subtaskId = req.params.subtaskId;

    const [existingSubtask] = await db
        .select()
        .from(subtasks)
        .where(eq(subtasks.id, subtaskId))
        .limit(1);

    if (!existingSubtask || existingSubtask.todoId !== todoId) {
        return res.status(404).json({
            message: "Subtask not found"
        });
    }

    const { title, completed } = req.body;

    const updateData: {
        title?: string;
        completed?: boolean;
        completedAt?: Date | null;
        updatedAt: Date;
    } = {
        updatedAt: new Date()
    };

    if (title !== undefined) {
        if (
            typeof title !== "string" ||
            title.trim().length === 0 ||
            title.trim().length > 255
        ) {
            return res.status(400).json({
                message: "Title must be a non-empty string of at most 255 characters"
            });
        }

        updateData.title = title.trim();
    }

    if (completed !== undefined) {
        if (typeof completed !== "boolean") {
            return res.status(400).json({
                message: "Completed must be a boolean"
            });
        }

        updateData.completed = completed;
        updateData.completedAt = completed ? new Date() : null;
    }

    if (Object.keys(updateData).length === 1) {
        return res.status(400).json({
            message: "Provide a title or completed value to update"
        });
    }

    const [updatedSubtask] = await db
        .update(subtasks)
        .set(updateData)
        .where(eq(subtasks.id, subtaskId))
        .returning();

    return res.status(200).json({
        message: "Subtask updated successfully",
        data: updatedSubtask
    });
});

// Delete a subtask
subtaskRouter.delete("/:subtaskId", async (req, res) => {
    const todo = await findUserTodo(req);

    if (!todo) {
        return res.status(404).json({
            message: "Todo not found"
        });
    }

    const todoId = getTodoId(req);
    const subtaskId = req.params.subtaskId;

    const [subtask] = await db
        .select()
        .from(subtasks)
        .where(eq(subtasks.id, subtaskId))
        .limit(1);

    if (!subtask || subtask.todoId !== todoId) {
        return res.status(404).json({
            message: "Subtask not found"
        });
    }

    await db
        .delete(subtasks)
        .where(eq(subtasks.id, subtaskId));

    return res.status(200).json({
        message: "Subtask deleted successfully"
    });
});


export { subtaskRouter };
    