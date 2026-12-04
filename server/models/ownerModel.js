const { query } = require("../config/db");

/**
 * Fetches an owner record including password_hash for authentication checks.
 * Never return the password_hash property in API responses.
 * @param {string} username
 */
async function findOwnerByUsername(username) {
  const result = await query(
    `SELECT id, username, password_hash, created_at
     FROM owners
     WHERE username = $1
     LIMIT 1`,
    [username]
  );
  return result.rows[0] || null;
}

/**
 * Fetches safe owner metadata by primary key (excludes password_hash).
 * @param {number} id
 */
async function findOwnerById(id) {
  const result = await query(
    `SELECT id, username, created_at
     FROM owners
     WHERE id = $1
     LIMIT 1`,
    [id]
  );
  return result.rows[0] || null;
}

/**
 * Counts existing owner accounts (must never exceed 1).
 * @returns {Promise<number>}
 */
async function countOwners() {
  const result = await query("SELECT COUNT(*)::int AS count FROM owners");
  return result.rows[0].count;
}

/**
 * Creates the sole owner account.
 * @param {{ username: string, passwordHash: string }} ownerData
 */
async function createOwner({ username, passwordHash }) {
  const result = await query(
    `INSERT INTO owners (username, password_hash)
     VALUES ($1, $2)
     RETURNING id, username, created_at`,
    [username, passwordHash]
  );
  return result.rows[0];
}

module.exports = {
  findOwnerByUsername,
  findOwnerById,
  countOwners,
  createOwner
};
