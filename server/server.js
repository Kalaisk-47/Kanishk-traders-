require("dotenv").config();

const createApp = require("./app");
const { testConnection, closePool } = require("./config/db");

const app = createApp();
const port = Number(process.env.PORT) || 3000;

/**
 * Starts the HTTP server and runs an initial PostgreSQL connectivity check.
 */
function startServer() {
  const server = app.listen(port, async (error) => {
    if (error) {
      console.error(`Failed to start server on port ${port}: ${error.message}`);
      process.exitCode = 1;
      return;
    }

    console.log(`Kanishk Traders backend running at http://localhost:${port}`);

    try {
      const dbStatus = await testConnection();
      console.log(`PostgreSQL connected (database: ${dbStatus.database}).`);
    } catch (dbError) {
      console.warn(`PostgreSQL connection unavailable on startup: ${dbError.message}`);
    }
  });

  const shutdown = async (signal) => {
    console.log(`Received ${signal}. Shutting down gracefully...`);
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  return server;
}

if (require.main === module) {
  startServer();
}

module.exports = {
  app,
  startServer
};
