import { Router } from "express";
import multer from "multer";
import { randomUUID } from "crypto";
import { mkdirSync } from "fs";
import { unlink } from "fs/promises";
import path from "path";
import os from "os";
import { and, eq } from "drizzle-orm";

import { db } from "../db/index.ts";
import { todos } from "../db/schemas/todos.ts";
import { attachments } from "../db/schemas/myattachmentapischema.ts";
import { getScope } from "../middleware/scopeMiddleware.ts";

const uploadRouter = Router();

const uploadDirectory = path.join(
    os.tmpdir(),
    "uploads",
    "attachments"
);

mkdirSync(uploadDirectory, { recursive: true });

const storage = multer.diskStorage({
    destination: (_req, _file, callback) => {
        callback(null, uploadDirectory);
    },

    filename: (_req, file, callback) => {
        const extension = path.extname(file.originalname);
        callback(null, `${randomUUID()}${extension}`);
    }
});

const upload = multer({
    storage,
    limits: {
        fileSize: 10 * 1024 * 1024
    }
});

// Check that the Todo belongs to the authenticated user.
async function getOwnedTodo(todoId: string, userId: string) {
    const [todo] = await db
        .select({ id: todos.id })
        .from(todos)
        .where(
            and(
                eq(todos.id, todoId),
                eq(todos.userId, userId)
            )
        )
        .limit(1);

    return todo;
}


// GET /api/todos/:id/attachments
// Retrieve attachment metadata for a Todo.
uploadRouter.get("/:id/attachments", async (req, res, next) => {
    try {
        const { userId } = getScope(req);
        const todoId = req.params.id;

        const todo = await getOwnedTodo(todoId, userId);

        if (!todo) {
            return res.status(404).json({
                error: "Todo not found."
            });
        }

        const files = await db
            .select({
                id: attachments.id,
                todoId: attachments.todoId,
                fileName: attachments.fileName,
                fileType: attachments.fileType,
                fileSize: attachments.fileSize,
                createdAt: attachments.createdAt
            })
            .from(attachments)
            .where(eq(attachments.todoId, todoId));

        return res.status(200).json({
            total: files.length,
            attachments: files
        });

    } catch (error) {
        next(error);
    }
});


// POST /api/todos/:id/attachments
// Upload a file and save its metadata.
uploadRouter.post(
    "/:id/attachments",
    upload.single("file"),
    async (req, res, next) => {
        try {
            const { userId } = getScope(req);
const todoId = req.params.id;

if (typeof todoId !== "string") {
    return res.status(400).json({
        error: "Invalid Todo ID."
    });
}

const todo = await getOwnedTodo(todoId, userId);
            if (!todo) {
                if (req.file) {
                    await unlink(req.file.path).catch(() => {});
                }

                return res.status(404).json({
                    error: "Todo not found."
                });
            }

            if (!req.file) {
                return res.status(400).json({
                    error: "Please select a file to upload."
                });
            }

            try {
                const [newAttachment] = await db
                    .insert(attachments)
                    .values({
                        todoId,
                        fileName: req.file.originalname,
                        fileType: req.file.mimetype,
                        fileSize: req.file.size,
                        filePath: req.file.path
                    })
                    .returning({
                        id: attachments.id,
                        todoId: attachments.todoId,
                        fileName: attachments.fileName,
                        fileType: attachments.fileType,
                        fileSize: attachments.fileSize,
                        createdAt: attachments.createdAt
                    });

                return res.status(201).json({
                    message: "Attachment uploaded successfully.",
                    attachment: newAttachment
                });

            } catch (error) {
                await unlink(req.file.path).catch(() => {});
                throw error;
            }

        } catch (error) {
            next(error);
        }
    }
);


// GET /api/todos/:id/attachments/:attachmentId
// Download an attachment.
uploadRouter.get(
    "/:id/attachments/:attachmentId",
    async (req, res, next) => {
        try {
            const { userId } = getScope(req);
            const todoId = req.params.id;
            const attachmentId = Number(req.params.attachmentId);

            if (!Number.isSafeInteger(attachmentId) || attachmentId <= 0) {
                return res.status(400).json({
                    error: "Invalid attachment ID."
                });
            }

            const todo = await getOwnedTodo(todoId, userId);

            if (!todo) {
                return res.status(404).json({
                    error: "Todo not found."
                });
            }

            const [attachment] = await db
                .select()
                .from(attachments)
                .where(
                    and(
                        eq(attachments.id, attachmentId),
                        eq(attachments.todoId, todoId)
                    )
                )
                .limit(1);

            if (!attachment) {
                return res.status(404).json({
                    error: "Attachment not found."
                });
            }

            return res.download(
                attachment.filePath,
                attachment.fileName,
                (error) => {
                    if (error && !res.headersSent) {
                        next(error);
                    }
                }
            );

        } catch (error) {
            next(error);
        }
    }
);


// DELETE /api/todos/:id/attachments/:attachmentId
// Delete the physical file and its database metadata.
uploadRouter.delete(
    "/:id/attachments/:attachmentId",
    async (req, res, next) => {
        try {
            const { userId } = getScope(req);
            const todoId = req.params.id;
            const attachmentId = Number(req.params.attachmentId);

            if (!Number.isSafeInteger(attachmentId) || attachmentId <= 0) {
                return res.status(400).json({
                    error: "Invalid attachment ID."
                });
            }

            const todo = await getOwnedTodo(todoId, userId);

            if (!todo) {
                return res.status(404).json({
                    error: "Todo not found."
                });
            }

            const [attachment] = await db
                .select()
                .from(attachments)
                .where(
                    and(
                        eq(attachments.id, attachmentId),
                        eq(attachments.todoId, todoId)
                    )
                )
                .limit(1);

            if (!attachment) {
                return res.status(404).json({
                    error: "Attachment not found."
                });
            }

            // Remove the database record first.
            await db
                .delete(attachments)
                .where(eq(attachments.id, attachmentId));

            // Then remove the physical file.
            await unlink(attachment.filePath).catch((error: NodeJS.ErrnoException) => {
                if (error.code !== "ENOENT") {
                    console.error("Could not delete attachment file:", error);
                }
            });

            return res.status(200).json({
                message: "Attachment deleted successfully."
            });

        } catch (error) {
            next(error);
        }
    }
);

export default uploadRouter;
