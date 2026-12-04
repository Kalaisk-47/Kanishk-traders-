const express = require("express");
const {
  loginOwner,
  logoutOwner,
  getCurrentOwner
} = require("../controllers/authController");
const { authenticateOwner } = require("../middleware/authMiddleware");
const { createLoginRateLimiter } = require("../middleware/rateLimitMiddleware");

/**
 * Builds the authentication router with rate-limited login, logout, and session check.
 * Public owner registration is intentionally excluded.
 */
function createAuthRouter({ loginRateLimiter } = {}) {
  const router = express.Router();
  const limiter = loginRateLimiter || createLoginRateLimiter();

  router.post("/login", limiter, loginOwner);
  router.post("/logout", logoutOwner);
  router.get("/me", authenticateOwner, getCurrentOwner);

  return router;
}

module.exports = createAuthRouter;
