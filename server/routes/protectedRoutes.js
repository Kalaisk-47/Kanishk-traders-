const express = require("express");
const { authenticateOwner } = require("../middleware/authMiddleware");

const router = express.Router();

/**
 * GET /api/protected
 * Phase 2 demonstration endpoint verifying owner-only access protection.
 */
router.get("/protected", authenticateOwner, (req, res) => {
  return res.status(200).json({
    status: "ok",
    message: "Access granted to protected owner route.",
    owner: req.owner
  });
});

module.exports = router;
