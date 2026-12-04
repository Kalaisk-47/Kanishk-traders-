const { Pool } = require("pg");

let poolInstance = null;

/**
 * Builds the pg Pool configuration from environment variables.
 * Throws a descriptive error if DATABASE_URL is missing.
 */
function buildPoolConfig() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString || !connectionString.trim()) {
    throw new Error("DATABASE_URL environment variable is required to connect to PostgreSQL.");
  }

  const useSsl = String(process.env.DB_SSL || "").toLowerCase() === "true";

  return {
    connectionString: connectionString.trim(),
    ssl: useSsl ? { rejectUnauthorized: false } : false,
    max: Number(process.env.DB_POOL_MAX) || 10,
    idleTimeoutMillis: Number(process.env.DB_IDLE_TIMEOUT_MS) || 30000,
    connectionTimeoutMillis: Number(process.env.DB_CONNECT_TIMEOUT_MS) || 5000
  };
}

/**
 * Returns the singleton PostgreSQL connection pool, creating it on first use.
 */
function getPool() {
  if (!poolInstance) {
    const config = buildPoolConfig();
    poolInstance = new Pool(config);

    // Handle unexpected errors on idle clients so the process does not crash unhandled
    poolInstance.on("error", (error) => {
      console.error("Unexpected PostgreSQL idle client error:", error.message);
    });
  }

  return poolInstance;
}

/**
 * Executes a parameterized SQL query against the shared pool.
 * @param {string} text - Parameterized SQL statement
 * @param {Array} [params] - Query parameter values
 */
async function query(text, params = []) {
  const pool = getPool();
  return pool.query(text, params);
}

/**
 * Acquires a dedicated client from the pool for transactional workflows.
 */
async function getClient() {
  const pool = getPool();
  return pool.connect();
}

/**
 * Verifies PostgreSQL connectivity using a lightweight query.
 * @returns {Promise<{ connected: boolean, database: string, serverTime: string }>}
 */
async function testConnection() {
  const result = await query(
    "SELECT current_database() AS database_name, NOW() AS server_time"
  );
  const row = result.rows[0];
  return {
    connected: true,
    database: row.database_name,
    serverTime: row.server_time
  };
}

/**
 * Gracefully closes all connections in the pool.
 */
async function closePool() {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
  }
}

module.exports = {
  getPool,
  query,
  getClient,
  testConnection,
  closePool
};
