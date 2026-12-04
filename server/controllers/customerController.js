const AppError = require("../utils/AppError");
const customerModel = require("../models/customerModel");
const {
  parseCustomerId,
  parsePagination,
  validateCustomerPayload
} = require("../utils/customerValidation");

/**
 * Builds consistent pagination metadata.
 */
function buildPagination(page, limit, total) {
  return {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit))
  };
}

/**
 * Resolves optional `status` filter for search (`active` | `archived` | `all`).
 */
function resolveActiveFilter(statusParam) {
  const normalized = String(statusParam || "active").trim().toLowerCase();
  if (normalized === "archived") return false;
  if (normalized === "all") return null;
  return true;
}

/**
 * POST /api/customers
 * Creates a new customer record in PostgreSQL.
 */
async function createCustomerHandler(req, res, next) {
  try {
    const payload = validateCustomerPayload(req.body);
    const customer = await customerModel.createCustomer(payload);

    return res.status(201).json({
      status: "ok",
      message: "Customer added successfully.",
      customer
    });
  } catch (error) {
    if (error && error.code === "23505") {
      return next(
        new AppError("A customer with this name and phone number already exists.", 409)
      );
    }
    return next(error);
  }
}

/**
 * GET /api/customers
 * Lists all active customers with pagination and summary counts.
 */
async function getActiveCustomersHandler(req, res, next) {
  try {
    const { page, limit, offset } = parsePagination(req.query);
    const [{ customers, total }, counts] = await Promise.all([
      customerModel.listCustomers({ isActive: true, limit, offset }),
      customerModel.getCustomerCounts()
    ]);

    return res.status(200).json({
      status: "ok",
      customers,
      pagination: buildPagination(page, limit, total),
      counts
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/customers/archived
 * Lists archived customers with pagination and summary counts.
 */
async function getArchivedCustomersHandler(req, res, next) {
  try {
    const { page, limit, offset } = parsePagination(req.query);
    const [{ customers, total }, counts] = await Promise.all([
      customerModel.listCustomers({ isActive: false, limit, offset }),
      customerModel.getCustomerCounts()
    ]);

    return res.status(200).json({
      status: "ok",
      customers,
      pagination: buildPagination(page, limit, total),
      counts
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/customers/search?q=
 * Searches customers by name, phone number, or customer ID.
 */
async function searchCustomersHandler(req, res, next) {
  try {
    const { page, limit, offset } = parsePagination(req.query);
    const searchTerm = typeof req.query.q === "string" ? req.query.q : "";
    const isActive = resolveActiveFilter(req.query.status);

    const [{ customers, total }, counts] = await Promise.all([
      customerModel.searchCustomers({ searchTerm, isActive, limit, offset }),
      customerModel.getCustomerCounts()
    ]);

    return res.status(200).json({
      status: "ok",
      query: searchTerm.trim(),
      customers,
      pagination: buildPagination(page, limit, total),
      counts
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/customers/:id
 * Retrieves an individual customer profile.
 */
async function getCustomerByIdHandler(req, res, next) {
  try {
    const id = parseCustomerId(req.params.id);
    const customer = await customerModel.findCustomerById(id);
    if (!customer) {
      return next(new AppError("Customer not found.", 404));
    }

    return res.status(200).json({
      status: "ok",
      customer
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * PUT /api/customers/:id
 * Updates editable customer details.
 */
async function updateCustomerHandler(req, res, next) {
  try {
    const id = parseCustomerId(req.params.id);
    const payload = validateCustomerPayload(req.body);
    const customer = await customerModel.updateCustomer(id, payload);

    if (!customer) {
      return next(new AppError("Customer not found.", 404));
    }

    return res.status(200).json({
      status: "ok",
      message: "Customer details updated successfully.",
      customer
    });
  } catch (error) {
    if (error && error.code === "23505") {
      return next(
        new AppError("A customer with this name and phone number already exists.", 409)
      );
    }
    return next(error);
  }
}

/**
 * PATCH /api/customers/:id/archive
 * Soft-archives a customer by setting is_active = false.
 */
async function archiveCustomerHandler(req, res, next) {
  try {
    const id = parseCustomerId(req.params.id);
    const customer = await customerModel.setCustomerActiveStatus(id, false);
    if (!customer) {
      return next(new AppError("Customer not found.", 404));
    }

    return res.status(200).json({
      status: "ok",
      message: "Customer archived successfully.",
      customer
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * PATCH /api/customers/:id/restore
 * Reactivates an archived customer by setting is_active = true.
 */
async function restoreCustomerHandler(req, res, next) {
  try {
    const id = parseCustomerId(req.params.id);
    const customer = await customerModel.setCustomerActiveStatus(id, true);
    if (!customer) {
      return next(new AppError("Customer not found.", 404));
    }

    return res.status(200).json({
      status: "ok",
      message: "Customer restored successfully.",
      customer
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  createCustomerHandler,
  getActiveCustomersHandler,
  getArchivedCustomersHandler,
  searchCustomersHandler,
  getCustomerByIdHandler,
  updateCustomerHandler,
  archiveCustomerHandler,
  restoreCustomerHandler
};
