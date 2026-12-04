require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const { getClient, closePool } = require("../config/db");

/**
 * Executes server/sql/init.sql to create the required Phase 1 tables,
 * constraints, indexes, and triggers in PostgreSQL.
 */
async function initDatabase() {
  const sqlPath = path.join(__dirname, "..", "sql", "init.sql");
  const sql = fs.readFileSync(sqlPath, "utf8");
  const client = await getClient();

  try {
    await client.query(sql);
    console.log("Database schema initialized successfully.");
  } finally {
    client.release();
    await closePool();
  }
}

initDatabase().catch((error) => {
  console.error("Failed to initialize database schema:", error.message);
  process.exitCode = 1;
});
