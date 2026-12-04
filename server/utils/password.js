const bcrypt = require("bcrypt");

const MIN_SALT_ROUNDS = 10;
const DEFAULT_SALT_ROUNDS = 12;

/**
 * Resolves the configured bcrypt salt rounds, enforcing a safe minimum.
 */
function getSaltRounds() {
  const configured = Number(process.env.BCRYPT_SALT_ROUNDS);
  if (Number.isInteger(configured) && configured >= MIN_SALT_ROUNDS) {
    return configured;
  }
  return DEFAULT_SALT_ROUNDS;
}

/**
 * Hashes a plain-text password using bcrypt.
 * @param {string} plainPassword
 * @returns {Promise<string>}
 */
async function hashPassword(plainPassword) {
  if (typeof plainPassword !== "string" || plainPassword.length === 0) {
    throw new Error("Password must be a non-empty string.");
  }
  return bcrypt.hash(plainPassword, getSaltRounds());
}

/**
 * Verifies a plain-text password against a stored bcrypt hash.
 * @param {string} plainPassword
 * @param {string} passwordHash
 * @returns {Promise<boolean>}
 */
async function verifyPassword(plainPassword, passwordHash) {
  if (typeof plainPassword !== "string" || typeof passwordHash !== "string" || !passwordHash) {
    return false;
  }
  return bcrypt.compare(plainPassword, passwordHash);
}

module.exports = {
  hashPassword,
  verifyPassword,
  getSaltRounds
};
