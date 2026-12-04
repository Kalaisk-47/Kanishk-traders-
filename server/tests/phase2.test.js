const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");

const { hashPassword } = require("../utils/password");
const ownerModel = require("../models/ownerModel");
const createApp = require("../app");
const { createLoginRateLimiter } = require("../middleware/rateLimitMiddleware");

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

test("Phase 2 owner authentication, HttpOnly cookies, logout, expiry, and protected routes", async () => {
  const passwordHash = await hashPassword("RiceShop#2026");
  const fakeOwner = {
    id: 1,
    username: "owner",
    password_hash: passwordHash,
    created_at: "2026-12-04T08:00:00.000Z"
  };

  const originalFindByUsername = ownerModel.findOwnerByUsername;
  const originalFindById = ownerModel.findOwnerById;

  ownerModel.findOwnerByUsername = async (username) =>
    username === "owner" ? fakeOwner : null;
  ownerModel.findOwnerById = async (id) =>
    id === 1 ? { id: 1, username: "owner", created_at: fakeOwner.created_at } : null;

  const app = createApp({
    loginRateLimiter: createLoginRateLimiter({ windowMs: 60000, maxAttempts: 20 })
  });
  const { server, baseUrl } = await startTestServer(app);

  try {
    // 1. Login page & dashboard HTML routes serve properly
    const loginPageRes = await fetch(`${baseUrl}/login`);
    assert.equal(loginPageRes.status, 200);
    const loginHtml = await loginPageRes.text();
    assert.match(loginHtml, /Owner Sign In \| Kanishk Traders/);
    assert.match(loginHtml, /credentials:\s*"include"/);
    assert.match(loginHtml, /toggle-password/);

    const dashboardPageRes = await fetch(`${baseUrl}/`);
    assert.equal(dashboardPageRes.status, 200);
    const dashboardHtml = await dashboardPageRes.text();
    assert.match(dashboardHtml, /\/api\/auth\/me/);
    assert.match(dashboardHtml, /credentials:\s*"include"/);
    assert.match(dashboardHtml, /\/api\/auth\/logout/);

    // 2. Scenario 4: Empty login fields rejected with 400
    for (const payload of [
      {},
      { username: "", password: "" },
      { username: "   ", password: "RiceShop#2026" },
      { username: "owner", password: "" }
    ]) {
      const emptyRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      assert.equal(emptyRes.status, 400);
    }

    // 3. Scenario 3: Incorrect username rejected with generic 401
    const wrongUserRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "not_the_owner", password: "RiceShop#2026" })
    });
    assert.equal(wrongUserRes.status, 401);
    const wrongUserBody = await wrongUserRes.json();
    assert.equal(wrongUserBody.message, "Invalid username or password.");

    // 4. Scenario 2: Incorrect password rejected with exact same generic 401
    const wrongPassRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "owner", password: "WrongPassword123" })
    });
    assert.equal(wrongPassRes.status, 401);
    const wrongPassBody = await wrongPassRes.json();
    assert.equal(wrongPassBody.message, "Invalid username or password.");

    // 5. Scenario 5: Accessing protected routes without logging in returns 401
    const unauthMe = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(unauthMe.status, 401);
    const unauthProtected = await fetch(`${baseUrl}/api/protected`);
    assert.equal(unauthProtected.status, 401);

    // 6. Scenario 1: Correct username and password sets HttpOnly cookie
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000"
      },
      body: JSON.stringify({ username: "owner", password: "RiceShop#2026" })
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.headers.get("access-control-allow-credentials"), "true");

    const setCookie = loginRes.headers.get("set-cookie") || "";
    assert.match(setCookie, /kanishk_auth_token=/);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);
    const authCookie = setCookie.split(";")[0];

    const loginBody = await loginRes.json();
    assert.equal(loginBody.status, "ok");
    assert.equal(loginBody.owner.username, "owner");
    assert.equal("password_hash" in loginBody.owner, false);
    assert.equal("token" in loginBody, false);

    // 7. Scenario 6: Accessing protected routes after logging in succeeds
    const authMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: authCookie }
    });
    assert.equal(authMe.status, 200);
    const authMeBody = await authMe.json();
    assert.equal(authMeBody.owner.username, "owner");

    const authProtected = await fetch(`${baseUrl}/api/protected`, {
      headers: { Cookie: authCookie }
    });
    assert.equal(authProtected.status, 200);
    const authProtectedBody = await authProtected.json();
    assert.equal(authProtectedBody.status, "ok");
    assert.equal(authProtectedBody.owner.id, 1);

    // 8. Scenario 7 & 8: Logging out clears the cookie and subsequent requests fail with 401
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: { Cookie: authCookie }
    });
    assert.equal(logoutRes.status, 200);
    const clearCookieHeader = logoutRes.headers.get("set-cookie") || "";
    assert.match(clearCookieHeader, /kanishk_auth_token=;/);
    assert.match(clearCookieHeader, /Expires=Thu, 01 Jan 1970/i);

    const postLogoutMe = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(postLogoutMe.status, 401);
    const postLogoutProtected = await fetch(`${baseUrl}/api/protected`);
    assert.equal(postLogoutProtected.status, 401);

    // 9. Scenario 9: Expired session token rejected with 401
    const expiredToken = jwt.sign(
      { sub: "1", username: "owner", role: "owner" },
      process.env.JWT_SECRET,
      { expiresIn: -10 }
    );
    const expiredMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: `kanishk_auth_token=${expiredToken}` }
    });
    assert.equal(expiredMe.status, 401);
    const expiredMeBody = await expiredMe.json();
    assert.equal(expiredMeBody.message, "Authentication token has expired.");

    const expiredProtected = await fetch(`${baseUrl}/api/protected`, {
      headers: { Cookie: `kanishk_auth_token=${expiredToken}` }
    });
    assert.equal(expiredProtected.status, 401);
  } finally {
    ownerModel.findOwnerByUsername = originalFindByUsername;
    ownerModel.findOwnerById = originalFindById;
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Login rate limiter blocks excessive login attempts with HTTP 429", async () => {
  const passwordHash = await hashPassword("RiceShop#2026");
  const originalFindByUsername = ownerModel.findOwnerByUsername;
  ownerModel.findOwnerByUsername = async () => ({
    id: 1,
    username: "owner",
    password_hash: passwordHash,
    created_at: "2026-12-04T08:00:00.000Z"
  });

  const app = createApp({
    loginRateLimiter: createLoginRateLimiter({ windowMs: 60000, maxAttempts: 3 })
  });
  const { server, baseUrl } = await startTestServer(app);

  try {
    for (let i = 0; i < 3; i += 1) {
      const attempt = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "owner", password: "wrong" })
      });
      assert.equal(attempt.status, 401);
    }

    const blocked = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "owner", password: "RiceShop#2026" })
    });
    assert.equal(blocked.status, 429);
    assert.ok(blocked.headers.get("retry-after"));
    const blockedBody = await blocked.json();
    assert.match(blockedBody.message, /Too many login attempts/i);
  } finally {
    ownerModel.findOwnerByUsername = originalFindByUsername;
    await new Promise((resolve) => server.close(resolve));
  }
});
