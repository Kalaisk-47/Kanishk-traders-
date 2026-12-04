const AppError = require("../utils/AppError");

const DEFAULT_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_MAX_ATTEMPTS = 10;

/**
 * Resolves a positive integer from an explicit option, env var, or fallback.
 */
function resolvePositiveInt(value, envName, fallback) {
  if (Number.isInteger(value) && value > 0) {
    return value;
  }
  const fromEnv = Number(process.env[envName]);
  if (Number.isInteger(fromEnv) && fromEnv > 0) {
    return fromEnv;
  }
  return fallback;
}

/**
 * Extracts a normalized client identifier for per-IP rate limiting.
 */
function getClientKey(req) {
  return req.ip || req.socket?.remoteAddress || "unknown";
}

/**
 * Creates an in-memory sliding/fixed-window rate limiter for login attempts.
 * Automatically purges expired entries to prevent unbounded memory growth.
 *
 * @param {{ windowMs?: number, maxAttempts?: number }} [options]
 */
function createLoginRateLimiter(options = {}) {
  const attempts = new Map();

  function sweepExpired(now) {
    for (const [key, entry] of attempts.entries()) {
      if (entry.resetAt <= now) {
        attempts.delete(key);
      }
    }
  }

  return function loginRateLimiter(req, res, next) {
    const windowMs = resolvePositiveInt(
      options.windowMs,
      "LOGIN_RATE_LIMIT_WINDOW_MS",
      DEFAULT_WINDOW_MS
    );
    const maxAttempts = resolvePositiveInt(
      options.maxAttempts,
      "LOGIN_RATE_LIMIT_MAX",
      DEFAULT_MAX_ATTEMPTS
    );

    const now = Date.now();
    if (attempts.size > 500) {
      sweepExpired(now);
    }

    const key = getClientKey(req);
    let record = attempts.get(key);

    if (!record || record.resetAt <= now) {
      record = { count: 0, resetAt: now + windowMs };
      attempts.set(key, record);
    }

    record.count += 1;
    const remaining = Math.max(0, maxAttempts - record.count);
    const retryAfterSeconds = Math.max(1, Math.ceil((record.resetAt - now) / 1000));

    res.setHeader("X-RateLimit-Limit", String(maxAttempts));
    res.setHeader("X-RateLimit-Remaining", String(remaining));

    if (record.count > maxAttempts) {
      res.setHeader("Retry-After", String(retryAfterSeconds));
      return next(
        new AppError("Too many login attempts. Please wait a few minutes and try again.", 429)
      );
    }

    return next();
  };
}

module.exports = {
  createLoginRateLimiter
};
