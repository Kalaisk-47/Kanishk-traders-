const { testConnection } = require("../config/db");

/**
 * GET /api/health
 * Confirms that the Express backend is running and PostgreSQL is reachable.
 */
async function getHealth(req, res) {
  try {
    const dbStatus = await testConnection();

    return res.status(200).json({
      status: "ok",
      service: "kanishk-traders-api",
      database: "connected",
      timestamp: dbStatus.serverTime
    });
  } catch (error) {
    console.error("Health check database failure:", error.message);

    return res.status(503).json({
      status: "error",
      service: "kanishk-traders-api",
      database: "disconnected",
      message: "Database connection failed"
    });
  }
}

module.exports = {
  getHealth
};
