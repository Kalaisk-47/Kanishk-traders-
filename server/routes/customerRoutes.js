const express = require("express");
const { authenticateOwner } = require("../middleware/authMiddleware");
const {
  createCustomerHandler,
  getActiveCustomersHandler,
  getArchivedCustomersHandler,
  searchCustomersHandler,
  getCustomerByIdHandler,
  updateCustomerHandler,
  archiveCustomerHandler,
  restoreCustomerHandler
} = require("../controllers/customerController");

const router = express.Router();

// Protect all customer endpoints with owner authentication
router.use(authenticateOwner);

// Static sub-routes must precede parameter routes (`:id`)
router.get("/search", searchCustomersHandler);
router.get("/archived", getArchivedCustomersHandler);

router.get("/", getActiveCustomersHandler);
router.post("/", createCustomerHandler);
router.get("/:id", getCustomerByIdHandler);
router.put("/:id", updateCustomerHandler);
router.patch("/:id/archive", archiveCustomerHandler);
router.patch("/:id/restore", restoreCustomerHandler);

module.exports = router;
