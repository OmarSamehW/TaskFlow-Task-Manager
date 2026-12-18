
import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

// Get the current directory
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Locate project folders
const publicFolder = path.join(__dirname, "public");
const databaseFile = path.join(__dirname, "data", "db.json");

// Server port
const PORT = 3000;

// Default database values
const DEFAULT_DATABASE = {
    tasks: [],
    categories: ["Study", "Personal", "Work"]
};

// File types
const contentTypes = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8"
};

// Database write queue
let writeQueue = Promise.resolve();

// Read database
async function readDatabase() {
    try {
        const content = await readFile(databaseFile, "utf8");
        const database = JSON.parse(content);

        if (
            !database ||
            !Array.isArray(database.tasks) ||
            !Array.isArray(database.categories) ||
            database.categories.length === 0
        ) {
            throw new Error("Invalid database structure.");
        }

        return database;

    } catch (error) {
        if (error.code === "ENOENT") {
            await writeDatabase(DEFAULT_DATABASE);
            return structuredClone(DEFAULT_DATABASE);
        }

        throw error;
    }
}

// Write database
function writeDatabase(database) {
    const operation = writeQueue.then(async () => {
        await writeFile(
            databaseFile,
            JSON.stringify(database, null, 4),
            "utf8"
        );
    });

    writeQueue = operation.catch(() => {});
    return operation;
}

// Send JSON response
function sendJSON(res, statusCode, data) {
    res.writeHead(statusCode, {
        "Content-Type": "application/json; charset=utf-8"
    });

    res.end(JSON.stringify(data));
}

// Read incoming JSON request body
async function readRequestBody(req) {
    let body = "";

    for await (const chunk of req) {
        body += chunk;

        if (body.length > 100000) {
            const error = new Error("Request body is too large.");
            error.statusCode = 413;
            throw error;
        }
    }

    try {
        return JSON.parse(body);
    } catch {
        const error = new Error("Invalid JSON request body.");
        error.statusCode = 400;
        throw error;
    }
}

// Validate task information
function validateTask(data, categories) {

    if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data)
    ) {
        return "Invalid task data.";
    }

    if (
        typeof data.title !== "string" ||
        !data.title.trim()
    ) {
        return "Task title is required.";
    }

    if (
        data.description !== undefined &&
        typeof data.description !== "string"
    ) {
        return "Invalid task description.";
    }

    if (
        typeof data.category !== "string" ||
        !categories.includes(data.category)
    ) {
        return "Invalid task category.";
    }

    if (!["Low", "Medium", "High"].includes(data.priority)) {
        return "Priority must be Low, Medium, or High.";
    }

    if (
        typeof data.dueDate !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(data.dueDate)
    ) {
        return "A valid due date is required (YYYY-MM-DD).";
    }

    // Validate date using UTC to avoid timezone differences
    const date = new Date(`${data.dueDate}T00:00:00.000Z`);

    if (
        Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== data.dueDate
    ) {
        return "Invalid due date.";
    }

    // Validate required due time (24-hour HH:MM format)
    if (
        typeof data.dueTime !== "string" ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(data.dueTime)
    ) {
        return "A valid due time is required (HH:MM).";
    }

    return null;
}

// Handle API requests
async function handleAPI(req, res, url) {

    const pathname = url.pathname;
    const method = req.method;

    // Health check
    if (pathname === "/api/health" && method === "GET") {
        return sendJSON(res, 200, {
            status: "OK",
            message: "TaskFlow server is running"
        });
    }

    // Get all tasks
    if (pathname === "/api/tasks" && method === "GET") {
        const database = await readDatabase();

        return sendJSON(res, 200, database.tasks);
    }

    // Create a task
    if (pathname === "/api/tasks" && method === "POST") {

        const database = await readDatabase();
        const data = await readRequestBody(req);

        const validationError = validateTask(
            data,
            database.categories
        );

        if (validationError) {
            return sendJSON(res, 400, {
                error: validationError
            });
        }

        const task = {
            id: randomUUID(),
            title: data.title.trim(),
            description: (data.description || "").trim(),
            category: data.category,
            priority: data.priority,
            dueDate: data.dueDate,
            dueTime: data.dueTime,
            completed: false,
            createdAt: new Date().toISOString()
        };

        database.tasks.push(task);

        await writeDatabase(database);

        return sendJSON(res, 201, task);
    }

    // Get, update or delete one task
    const taskMatch = pathname.match(
        /^\/api\/tasks\/([^/]+)$/
    );

    if (taskMatch) {

        const taskId = taskMatch[1];
        const database = await readDatabase();

        const taskIndex = database.tasks.findIndex(
            task => task.id === taskId
        );

        if (taskIndex === -1) {
            return sendJSON(res, 404, {
                error: "Task not found."
            });
        }

        // Get one task
        if (method === "GET") {
            return sendJSON(
                res,
                200,
                database.tasks[taskIndex]
            );
        }

        // Update a task
        if (method === "PUT") {

            const data = await readRequestBody(req);

            const validationError = validateTask(
                data,
                database.categories
            );

            if (validationError) {
                return sendJSON(res, 400, {
                    error: validationError
                });
            }

            // Update task information and completion status
            database.tasks[taskIndex] = {
                ...database.tasks[taskIndex],

                title: data.title.trim(),
                description: (data.description || "").trim(),
                category: data.category,
                priority: data.priority,
                dueDate: data.dueDate,
                dueTime: data.dueTime,

                // Preserve the existing status if not provided
                completed: typeof data.completed === "boolean"
                    ? data.completed
                    : database.tasks[taskIndex].completed
            };

            await writeDatabase(database);

            return sendJSON(
                res,
                200,
                database.tasks[taskIndex]
            );
        }

        // Delete a task
        if (method === "DELETE") {

            const deletedTask = database.tasks.splice(
                taskIndex,
                1
            )[0];

            await writeDatabase(database);

            return sendJSON(res, 200, deletedTask);
        }
    }

    // Get all categories
    if (pathname === "/api/categories" && method === "GET") {

        const database = await readDatabase();

        return sendJSON(res, 200, database.categories);
    }

    // Add a category
    if (pathname === "/api/categories" && method === "POST") {

        const database = await readDatabase();
        const data = await readRequestBody(req);

        if (
            !data ||
            typeof data.name !== "string" ||
            !data.name.trim()
        ) {
            return sendJSON(res, 400, {
                error: "Category name is required."
            });
        }

        const name = data.name.trim();

        if (
            database.categories.some(
                category => category.toLowerCase() === name.toLowerCase()
            )
        ) {
            return sendJSON(res, 409, {
                error: "This category already exists."
            });
        }

        database.categories.push(name);

        await writeDatabase(database);

        return sendJSON(res, 201, {
            name
        });
    }

    // Delete a category
    const categoryMatch = pathname.match(
        /^\/api\/categories\/([^/]+)$/
    );

    if (categoryMatch && method === "DELETE") {

        let categoryName;

        try {
            categoryName = decodeURIComponent(categoryMatch[1]);
        } catch {
            return sendJSON(res, 400, {
                error: "Invalid category name."
            });
        }

        const database = await readDatabase();

        if (!database.categories.includes(categoryName)) {
            return sendJSON(res, 404, {
                error: "Category not found."
            });
        }

        if (
            database.tasks.some(
                task => task.category === categoryName
            )
        ) {
            return sendJSON(res, 409, {
                error: "This category is assigned to tasks."
            });
        }

        if (database.categories.length <= 1) {
            return sendJSON(res, 400, {
                error: "At least one category must remain."
            });
        }

        database.categories = database.categories.filter(
            category => category !== categoryName
        );

        await writeDatabase(database);

        return sendJSON(res, 200, {
            message: "Category deleted successfully."
        });
    }

    // Unknown API endpoint
    return sendJSON(res, 404, {
        error: "API endpoint not found."
    });
}

// Create the HTTP server
const server = createServer(async (req, res) => {

    const url = new URL(
        req.url,
        `http://localhost:${PORT}`
    );

    try {

        // Handle API requests
        if (url.pathname.startsWith("/api/")) {

            if (
                req.method !== "GET" &&
                req.method !== "POST" &&
                req.method !== "PUT" &&
                req.method !== "DELETE"
            ) {
                return sendJSON(res, 405, {
                    error: "Method not allowed."
                });
            }

            await handleAPI(req, res, url);
            return;
        }

        // Only allow GET and HEAD for frontend files
        if (
            req.method !== "GET" &&
            req.method !== "HEAD"
        ) {
            res.writeHead(405);
            res.end("Method Not Allowed");
            return;
        }

        // Locate requested frontend file
        let requestedPath;

        try {
            requestedPath = decodeURIComponent(url.pathname);
        } catch {
            res.writeHead(400);
            res.end("Bad Request");
            return;
        }

        if (requestedPath === "/") {
            requestedPath = "/index.html";
        }

        const filePath = path.resolve(
            publicFolder,
            "." + requestedPath
        );

        // Prevent access outside public folder
        if (
            filePath !== publicFolder &&
            !filePath.startsWith(publicFolder + path.sep)
        ) {
            res.writeHead(403);
            res.end("Forbidden");
            return;
        }

        // Read requested frontend file
        const content = await readFile(filePath);

        const extension = path.extname(filePath);

        const contentType =
            contentTypes[extension] ||
            "application/octet-stream";

        // Send file to browser
        res.writeHead(200, {
            "Content-Type": contentType
        });

        if (req.method === "HEAD") {
            res.end();
        } else {
            res.end(content);
        }

    } catch (error) {

        console.error(error);

        if (error.statusCode) {
            return sendJSON(res, error.statusCode, {
                error: error.message
            });
        }

        if (error.code === "ENOENT") {
            res.writeHead(404);
            res.end("404 - File Not Found");
        } else {
            sendJSON(res, 500, {
                error: "Internal Server Error"
            });
        }
    }
});

// Start the server
server.listen(PORT, "0.0.0.0", () => {

    console.log(
        `TaskFlow is running at http://localhost:${PORT}`
    );

});
