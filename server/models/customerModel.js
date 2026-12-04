const { query } = require("../config/db");
const {
  escapeLikePattern,
  extractSearchId,
  normalizePhone
} = require("../utils/customerValidation");

const CUSTOMER_COLUMNS = `
  id,
  customer_name,
  phone_number,
  address,
  is_active,
  created_at,
  updated_at
`;

/**
 * Inserts a new customer record into PostgreSQL.
 */
async function createCustomer({ customer_name, phone_number, address }) {
  const result = await query(
    `INSERT INTO customers (customer_name, phone_number, address)
     VALUES ($1, $2, $3)
     RETURNING ${CUSTOMER_COLUMNS}`,
    [customer_name, phone_number, address]
  );
  return result.rows[0];
}

/**
 * Returns active/archived customer summary counts.
 */
async function getCustomerCounts() {
  const result = await query(
    `SELECT
       COUNT(*) FILTER (WHERE is_active = TRUE)::int AS active_count,
       COUNT(*) FILTER (WHERE is_active = FALSE)::int AS archived_count
     FROM customers`
  );
  return {
    activeCount: result.rows[0].active_count,
    archivedCount: result.rows[0].archived_count
  };
}

/**
 * Lists customers filtered by active status with pagination.
 */
async function listCustomers({ isActive = true, limit = 20, offset = 0 }) {
  const [rowsResult, countResult] = await Promise.all([
    query(
      `SELECT ${CUSTOMER_COLUMNS}
       FROM customers
       WHERE is_active = $1
       ORDER BY id DESC
       LIMIT $2 OFFSET $3`,
      [isActive, limit, offset]
    ),
    query(
      `SELECT COUNT(*)::int AS total
       FROM customers
       WHERE is_active = $1`,
      [isActive]
    )
  ]);

  return {
    customers: rowsResult.rows,
    total: countResult.rows[0].total
  };
}

/**
 * Searches customers by partial name, phone number, or customer ID.
 */
async function searchCustomers({ searchTerm, isActive = true, limit = 20, offset = 0 }) {
  const trimmed = String(searchTerm || "").trim();
  if (!trimmed) {
    if (typeof isActive === "boolean") {
      return listCustomers({ isActive, limit, offset });
    }
    const [rowsResult, countResult] = await Promise.all([
      query(
        `SELECT ${CUSTOMER_COLUMNS}
         FROM customers
         ORDER BY id DESC
         LIMIT $1 OFFSET $2`,
        [limit, offset]
      ),
      query(`SELECT COUNT(*)::int AS total FROM customers`)
    ]);
    return {
      customers: rowsResult.rows,
      total: countResult.rows[0].total
    };
  }

  const likePattern = `%${escapeLikePattern(trimmed)}%`;
  const normalizedTerm = normalizePhone(trimmed);
  const normalizedLike = normalizedTerm
    ? `%${escapeLikePattern(normalizedTerm)}%`
    : likePattern;
  const numericId = extractSearchId(trimmed);

  const conditions = [
    `customer_name ILIKE $1 ESCAPE '\\'`,
    `phone_number ILIKE $1 ESCAPE '\\'`,
    `regexp_replace(phone_number, '[\\s\\-()]', '', 'g') ILIKE $2 ESCAPE '\\'`
  ];
  const params = [likePattern, normalizedLike];

  if (numericId !== null) {
    params.push(numericId);
    conditions.push(`id = $${params.length}`);
  }

  let whereClause = `(${conditions.join(" OR ")})`;
  if (typeof isActive === "boolean") {
    params.push(isActive);
    whereClause = `is_active = $${params.length} AND ${whereClause}`;
  }

  const countParams = [...params];
  const limitParamIndex = params.length + 1;
  const offsetParamIndex = params.length + 2;

  const [rowsResult, countResult] = await Promise.all([
    query(
      `SELECT ${CUSTOMER_COLUMNS}
       FROM customers
       WHERE ${whereClause}
       ORDER BY id DESC
       LIMIT $${limitParamIndex} OFFSET $${offsetParamIndex}`,
      [...params, limit, offset]
    ),
    query(
      `SELECT COUNT(*)::int AS total
       FROM customers
       WHERE ${whereClause}`,
      countParams
    )
  ]);

  return {
    customers: rowsResult.rows,
    total: countResult.rows[0].total
  };
}

/**
 * Fetches a single customer profile by primary key.
 */
async function findCustomerById(id) {
  const result = await query(
    `SELECT ${CUSTOMER_COLUMNS}
     FROM customers
     WHERE id = $1
     LIMIT 1`,
    [id]
  );
  return result.rows[0] || null;
}

/**
 * Updates editable customer fields and refreshes updated_at.
 */
async function updateCustomer(id, { customer_name, phone_number, address }) {
  const result = await query(
    `UPDATE customers
     SET customer_name = $1,
         phone_number = $2,
         address = $3,
         updated_at = NOW()
     WHERE id = $4
     RETURNING ${CUSTOMER_COLUMNS}`,
    [customer_name, phone_number, address, id]
  );
  return result.rows[0] || null;
}

/**
 * Archives (is_active = false) or restores (is_active = true) a customer.
 */
async function setCustomerActiveStatus(id, isActive) {
  const result = await query(
    `UPDATE customers
     SET is_active = $1,
         updated_at = NOW()
     WHERE id = $2
     RETURNING ${CUSTOMER_COLUMNS}`,
    [isActive, id]
  );
  return result.rows[0] || null;
}

module.exports = {
  createCustomer,
  getCustomerCounts,
  listCustomers,
  searchCustomers,
  findCustomerById,
  updateCustomer,
  setCustomerActiveStatus
};
