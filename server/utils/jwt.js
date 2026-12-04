const jwt = require("jsonwebtoken");

const MIN_SECRET_LENGTH = 16;
const DEFAULT_EXPIRES_IN = "7d";
const DURATION_UNITS_MS = {
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000
};

/**
 * Converts a JWT duration string (e.g., "7d", "12h", "30m", "60s") or numeric
 * seconds into milliseconds for cookie maxAge alignment.
 * @param {string | number} duration
 * @returns {number}
 */
function parseDurationToMs(duration) {
  if (typeof duration === "number" && Number.isFinite(duration) && duration > 0) {
    return duration * 1000;
  }

  const trimmed = String(duration || DEFAULT_EXPIRES_IN).trim();
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed) * 1000;
  }

  const match = /^(\d+)([smhd])$/i.exec(trimmed);
  if (!match) {
    return 7 * 24 * 60 * 60 * 1000;
  }

  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  return value * DURATION_UNITS_MS[unit];
}

/**
 * Reads and validates JWT_SECRET from environment variables.
 */
function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length < MIN_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET environment variable must be set and at least ${MIN_SECRET_LENGTH} characters long.`
    );
  }
  return secret.trim();
}

/**
 * Generates a signed JWT for the authenticated owner.
 * @param {{ id: number, username: string }} owner
 * @returns {string}
 */
function signOwnerToken(owner) {
  if (!owner || !owner.id || !owner.username) {
    throw new Error("Valid owner payload (id, username) is required to sign a JWT.");
  }

  const expiresIn = (process.env.JWT_EXPIRES_IN || DEFAULT_EXPIRES_IN).trim();

  return jwt.sign(
    {
      sub: String(owner.id),
      username: owner.username,
      role: "owner"
    },
    getJwtSecret(),
    { expiresIn }
  );
}

/**
 * Verifies an owner JWT and returns its decoded payload.
 * @param {string} token
 * @returns {{ sub: string, username: string, role: string, iat: number, exp: number }}
 */
function verifyOwnerToken(token) {
  if (!token || typeof token !== "string") {
    throw new Error("JWT token must be a non-empty string.");
  }
  return jwt.verify(token, getJwtSecret());
}

module.exports = {
  signOwnerToken,
  verifyOwnerToken,
  parseDurationToMs
};
