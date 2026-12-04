const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

const { hashPassword, verifyPassword } = require("../utils/password");
const { signOwnerToken, verifyOwnerToken } = require("../utils/jwt");
const db = require("../config/db");
const ownerModel = require("../models/ownerModel");

process.env.JWT_SECRET = "test-only-secret-key-at-least-32-chars";
process.env.JWT_EXPIRES_IN = "1h";

function startTestServer(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${port}`
      });
    });
  });
}

test("bcrypt password hashing and verification work", async () => {
  const hash = await hashPassword("StrongShopPass123!");
  assert.notEqual(hash, "StrongShopPass123!");
  assert.equal(await verifyPassword("StrongShopPass123!", hash), true);
  assert.equal(await verifyPassword("WrongPassword", hash), false);
});

test("JWT generation and verification work for owner payload", () => {
  const token = signOwnerToken({ id: 1, username: "kanishk_owner" });
  const decoded = verifyOwnerToken(token);

  assert.equal(decoded.sub, "1");
  assert.equal(decoded.username, "kanishk_owner");
  assert.equal(decoded.role, "owner");
  assert.throws(() => verifyOwnerToken(`${token}tampered`));
});

test("Express app serves index.html, health check, and auth foundation", async () => {
  const originalQuery = db.getPool;
  const originalTestConnection = db.testConnection;

  // Stub db.testConnection for isolated HTTP test
  let dbHealthy = true;
  db.testConnection = async () => {
    if (!dbHealthy) {
      throw new Error("simulated db outage");
    }
    return {
      connected: true,
      database: "kanishk_traders",
      serverTime: "2026-12-04T08:00:00.000Z"
    };
  };

  // Stub owner queries for isolated auth route test
  const passwordHash = await hashPassword("OwnerSecret#2026");
  const fakeOwner = {
    id: 1,
    username: "owner",
    password_hash: passwordHash,
    created_at: "2026-12-04T08:00:00.000Z"
  };

  const originalFindByUsername = ownerModel.findOwnerByUsername;
  const originalFindById = ownerModel.findOwnerById;

  // Clear cached controller/middleware modules so stubs bind if needed, or mutate module exports before require
  ownerModel.findOwnerByUsername = async (username) =>
    username === "owner" ? fakeOwner : null;
  ownerModel.findOwnerById = async (id) =>
    id === 1 ? { id: 1, username: "owner", created_at: fakeOwner.created_at } : null;

  const createApp = require("../app");
  const app = createApp();
  const { server, baseUrl } = await startTestServer(app);

  try {
    // 1. Frontend preserved on /
    const homeRes = await fetch(`${baseUrl}/`);
    assert.equal(homeRes.status, 200);
    const homeHtml = await homeRes.text();
    assert.match(homeHtml, /Customer Ledger \| Golden Grain Rice/);

    // 2. Health check healthy (200)
    const healthOk = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthOk.status, 200);
    const healthOkBody = await healthOk.json();
    assert.equal(healthOkBody.status, "ok");
    assert.equal(healthOkBody.database, "connected");

    // 3. Health check unhealthy (503) without leaking internal errors
    dbHealthy = false;
    const healthFail = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthFail.status, 503);
    const healthFailBody = await healthFail.json();
    assert.equal(healthFailBody.status, "error");
    assert.equal(healthFailBody.database, "disconnected");
    assert.equal(healthFailBody.message, "Database connection failed");

    // 4. Public owner registration must not exist
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "hacker", password: "Password123!" })
    });
    assert.equal(regRes.status, 404);

    // 5. Protected route rejects unauthenticated access
    const meUnauth = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(meUnauth.status, 401);

    // 6. Owner login sets HttpOnly JWT cookie and never exposes password_hash
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "owner", password: "OwnerSecret#2026" })
    });
    assert.equal(loginRes.status, 200);
    const setCookieHeader = loginRes.headers.get("set-cookie") || "";
    assert.match(setCookieHeader, /kanishk_auth_token=/);
    assert.match(setCookieHeader, /HttpOnly/i);
    const cookiePair = setCookieHeader.split(";")[0];

    const loginBody = await loginRes.json();
    assert.equal("token" in loginBody, false);
    assert.equal(loginBody.owner.username, "owner");
    assert.equal("password_hash" in loginBody.owner, false);

    // 7. Protected route succeeds with HttpOnly auth cookie
    const meAuth = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookiePair }
    });
    assert.equal(meAuth.status, 200);
    const meBody = await meAuth.json();
    assert.equal(meBody.owner.id, 1);
    assert.equal(meBody.owner.username, "owner");

    // 8. Wrong password rejected with 401
    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "owner", password: "WrongPassword" })
    });
    assert.equal(badLogin.status, 401);
  } finally {
    db.testConnection = originalTestConnection;
    db.getPool = originalQuery;
    ownerModel.findOwnerByUsername = originalFindByUsername;
    ownerModel.findOwnerById = originalFindById;
    await new Promise((resolve) => server.close(resolve));
  }
});
