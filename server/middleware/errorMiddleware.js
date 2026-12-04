const AppError = require("../utils/AppError");

/**
 * Handles unmatched API routes with a standardized 404 response.
 */
function notFoundHandler(req, res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}

/**
 * Maps known technical errors (JSON syntax, JWT, PostgreSQL constraints)
 * to safe HTTP responses without leaking sensitive internal details.
 */
function normalizeError(err) {
  if (err instanceof AppError) {
    return err;
  }

  // Invalid JSON request body
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return new AppError("Invalid JSON payload.", 400);
  }

  // JWT errors
  if (err.name === "TokenExpiredError") {
    return new AppError("Authentication token has expired.", 401);
  }
  if (err.name === "JsonWebTokenError" || err.name === "NotBeforeError") {
    return new AppError("Invalid authentication token.", 401);
  }

  // Common PostgreSQL SQLSTATE codes
  if (err.code === "23505") {
    return new AppError("A conflicting record already exists.", 409);
  }
  if (err.code === "23503") {
    return new AppError("Referenced record does not exist or cannot be removed.", 409);
  }
  if (err.code === "23514" || err.code === "22P02") {
    return new AppError("Invalid input data.", 400);
  }

  return new AppError("Internal server error.", 500);
}

/**
 * Centralized Express error-handling middleware.
 */
function errorHandler(err, req, res, _next) {
  const normalized = normalizeError(err);
  const statusCode = normalized.statusCode || 500;

  if (statusCode >= 500) {
    console.error(`[Error] ${req.method} ${req.originalUrl}:`, err.message);
  }

  res.status(statusCode).json({
    status: "error",
    message: normalized.message
  });
}

module.exports = {
  notFoundHandler,
  errorHandler
};
