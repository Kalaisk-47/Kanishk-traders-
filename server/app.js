const path = require("node:path");
const express = require("express");
const cors = require("cors");

const healthRoutes = require("./routes/healthRoutes");
const createAuthRouter = require("./routes/authRoutes");
const protectedRoutes = require("./routes/protectedRoutes");
const customerRoutes = require("./routes/customerRoutes");
const AppError = require("./utils/AppError");
const { notFoundHandler, errorHandler } = require("./middleware/errorMiddleware");

/**
 * Builds CORS options from the CORS_ORIGIN environment variable.
 * Enables credentials so HttpOnly cookies work across configured origins.
 */
function buildCorsOptions() {
  const rawOrigins = (process.env.CORS_ORIGIN || "").trim();
  if (!rawOrigins) {
    return {
      origin: true,
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"]
    };
  }

  const allowedOrigins = rawOrigins
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    origin(origin, callback) {
      // Allow requests without an Origin header (e.g., curl, same-origin, server-to-server)
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new AppError("CORS origin not allowed.", 403));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"]
  };
}

/**
 * Serves an HTML entry file with consistent error handling.
 */
function sendHtmlFile(filePath, errorMessage) {
  return (req, res, next) => {
    res.sendFile(filePath, (error) => {
      if (error) {
        next(new AppError(errorMessage, 500));
      }
    });
  };
}

/**
 * Creates and configures the Express application instance.
 * @param {{ loginRateLimiter?: import("express").RequestHandler }} [options]
 */
function createApp(options = {}) {
  const app = express();
  const rootDir = path.resolve(__dirname, "..");
  const dashboardEntry = path.join(rootDir, "index.html");
  const loginEntry = path.join(rootDir, "login.html");

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(cors(buildCorsOptions()));
  app.use(express.json({ limit: "100kb" }));

  // Frontend pages
  app.get("/", sendHtmlFile(dashboardEntry, "Unable to load the customer ledger."));
  app.get(["/login", "/login.html"], sendHtmlFile(loginEntry, "Unable to load the login page."));

  // API routes
  app.use("/api", healthRoutes);
  app.use("/api/auth", createAuthRouter({ loginRateLimiter: options.loginRateLimiter }));
  app.use("/api/customers", customerRoutes);
  app.use("/api", protectedRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = createApp;
