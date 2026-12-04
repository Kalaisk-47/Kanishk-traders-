const AppError = require("../utils/AppError");
const { verifyOwnerToken } = require("../utils/jwt");
const ownerModel = require("../models/ownerModel");
const { getAuthCookieName, parseCookies } = require("../utils/cookies");

/**
 * Extracts a JWT from the HttpOnly auth cookie, with Bearer header fallback.
 * @param {import("express").Request} req
 * @returns {string | null}
 */
function extractAuthToken(req) {
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[getAuthCookieName()];
  if (cookieToken && cookieToken.trim()) {
    return cookieToken.trim();
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const bearerToken = authHeader.slice(7).trim();
    if (bearerToken) {
      return bearerToken;
    }
  }

  return null;
}

/**
 * Express middleware that authenticates the single shop owner via JWT.
 */
async function authenticateOwner(req, res, next) {
  try {
    const token = extractAuthToken(req);
    if (!token) {
      return next(new AppError("Authentication required.", 401));
    }

    const decoded = verifyOwnerToken(token);
    const ownerId = Number(decoded.sub);

    if (decoded.role !== "owner" || !Number.isInteger(ownerId) || ownerId <= 0) {
      return next(new AppError("Invalid authentication token.", 401));
    }

    const owner = await ownerModel.findOwnerById(ownerId);
    if (!owner) {
      return next(new AppError("Owner account not found.", 401));
    }

    req.owner = owner;
    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  authenticateOwner,
  extractAuthToken
};
