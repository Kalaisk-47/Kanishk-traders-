const AppError = require("./AppError");

const MAX_PG_INT4 = 2147483647;
const MAX_NAME_LENGTH = 120;
const MAX_PHONE_LENGTH = 24;
const MAX_ADDRESS_LENGTH = 500;
const DEFAULT_PAGE_LIMIT = 20;
const MAX_PAGE_LIMIT = 100;

/**
 * Validates and parses a positive 32-bit integer customer ID.
 * @param {string | number} rawId
 * @returns {number}
 */
function parseCustomerId(rawId) {
  const value = String(rawId || "").trim();
  if (!/^\d+$/.test(value)) {
    throw new AppError("Invalid customer ID.", 400);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > MAX_PG_INT4) {
    throw new AppError("Invalid customer ID.", 400);
  }
  return parsed;
}

/**
 * Parses pagination query parameters (`page` and `limit`) safely.
 * @param {Record<string, any>} query
 * @returns {{ page: number, limit: number, offset: number }}
 */
function parsePagination(query = {}) {
  const rawPage = query.page !== undefined ? Number(query.page) : 1;
  const rawLimit = query.limit !== undefined ? Number(query.limit) : DEFAULT_PAGE_LIMIT;

  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;
  const limit = Number.isInteger(rawLimit) && rawLimit >= 1
    ? Math.min(rawLimit, MAX_PAGE_LIMIT)
    : DEFAULT_PAGE_LIMIT;

  return {
    page,
    limit,
    offset: (page - 1) * limit
  };
}

/**
 * Strips formatting spaces, dashes, and parentheses from a phone number.
 * @param {string} phone
 * @returns {string}
 */
function normalizePhone(phone) {
  return String(phone || "").trim().replace(/[\s\-()]/g, "");
}

/**
 * Validates and normalizes incoming customer create/update payloads.
 * @param {any} body
 * @returns {{ customer_name: string, phone_number: string, address: string | null }}
 */
function validateCustomerPayload(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new AppError("Customer details are required.", 400);
  }

  const rawName = body.customer_name;
  const rawPhone = body.phone_number;
  const rawAddress = body.address;

  if (typeof rawName !== "string" || !rawName.trim()) {
    throw new AppError("Customer name is required.", 400);
  }

  const customerName = rawName.trim().replace(/\s+/g, " ");
  if (customerName.length < 2) {
    throw new AppError("Customer name must be at least 2 characters.", 400);
  }
  if (customerName.length > MAX_NAME_LENGTH) {
    throw new AppError(`Customer name cannot exceed ${MAX_NAME_LENGTH} characters.`, 400);
  }

  if (typeof rawPhone !== "string" || !rawPhone.trim()) {
    throw new AppError("Phone number is required.", 400);
  }

  const phoneNumber = rawPhone.trim().replace(/\s+/g, " ");
  if (phoneNumber.length > MAX_PHONE_LENGTH) {
    throw new AppError(`Phone number cannot exceed ${MAX_PHONE_LENGTH} characters.`, 400);
  }

  if (!/^\+?[\d\s\-()]+$/.test(phoneNumber)) {
    throw new AppError(
      "Phone number can only contain digits, spaces, +, -, and parentheses.",
      400
    );
  }

  const digitsOnly = phoneNumber.replace(/\D/g, "");
  if (digitsOnly.length < 7 || digitsOnly.length > 15) {
    throw new AppError("Please enter a valid phone number (7 to 15 digits).", 400);
  }

  let address = null;
  if (rawAddress !== undefined && rawAddress !== null) {
    if (typeof rawAddress !== "string") {
      throw new AppError("Address must be a text value.", 400);
    }
    const trimmedAddress = rawAddress.trim();
    if (trimmedAddress.length > MAX_ADDRESS_LENGTH) {
      throw new AppError(`Address cannot exceed ${MAX_ADDRESS_LENGTH} characters.`, 400);
    }
    address = trimmedAddress || null;
  }

  return {
    customer_name: customerName,
    phone_number: phoneNumber,
    address
  };
}

/**
 * Escapes LIKE/ILIKE wildcard characters (`\`, `%`, `_`).
 * @param {string} value
 * @returns {string}
 */
function escapeLikePattern(value) {
  return String(value || "").replace(/[\\%_]/g, "\\$&");
}

/**
 * Attempts to parse a search query as a customer ID (supports "12" or "#12").
 * @param {string} rawQuery
 * @returns {number | null}
 */
function extractSearchId(rawQuery) {
  const cleaned = String(rawQuery || "").trim().replace(/^#/, "");
  if (!/^\d+$/.test(cleaned)) {
    return null;
  }
  const parsed = Number(cleaned);
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > MAX_PG_INT4) {
    return null;
  }
  return parsed;
}

module.exports = {
  parseCustomerId,
  parsePagination,
  normalizePhone,
  validateCustomerPayload,
  escapeLikePattern,
  extractSearchId
};
